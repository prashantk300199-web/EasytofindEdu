import mongoose from 'mongoose';
import Institute from '../models/Institute.js';
import InstituteDraft from '../models/InstituteDraft.js';
import Batch from '../models/Batch.js';
import FeeStructure from '../models/FeeStructure.js';
import InstituteOfferEnrollment from '../models/InstituteOfferEnrollment.js';
import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import { normalizeOfferPhone } from '../utils/instituteOffer.js';

export const startInstituteOffer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Institute not found.');
  const { phone, alternatePhone, consent, hostelInterest } = req.body;
  const primary = normalizeOfferPhone(phone || req.student.phone);
  const alternate = normalizeOfferPhone(alternatePhone);
  if (!primary || (alternatePhone && !alternate) || alternate === primary || consent !== true) {
    throw new ApiError(400, 'Enter a valid Indian mobile number and consent to follow-up. An alternate number is optional and must be different.');
  }
  if (!await Institute.exists({ _id: id, isApproved: true, isActive: true })) {
    throw new ApiError(404, 'Institute not found.');
  }
  const key = { institute: id, student: req.student._id };
  const fields = {
    name: req.student.name, email: req.student.email, phone: primary,
    alternatePhone: alternate || '', consentAt: new Date(), hostelInterest: hostelInterest === true,
  };
  try {
    await InstituteOfferEnrollment.updateOne(key, { $set: fields }, { upsert: true, runValidators: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    await InstituteOfferEnrollment.updateOne(key, { $set: fields }, { runValidators: true });
  }
  res.set('Cache-Control', 'private, no-store').status(201).json({ data: { enrolled: true } });
});

export const getInstituteOffer = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Institute not found.');
  const lead = await InstituteOfferEnrollment.exists({ institute: req.params.id, student: req.student._id });
  if (!lead) return res.json({ data: { enrolled: false } });

  const institute = await Institute.findOne({ _id: req.params.id, isApproved: true, isActive: true }).lean();
  if (!institute) throw new ApiError(404, 'Institute not found.');
  const [draft, batches, feeStructures] = await Promise.all([
    institute.createdBy && (!institute.offerContact || !institute.offerBatches) ? InstituteDraft.findOne({ owner: institute.createdBy, verificationStatus: 'verified' })
      .sort('-lastSavedAt').select('step3LocationContact step5Batches').lean() : null,
    Batch.find({ institute: institute._id, isActive: true }).select('batchName startDate').lean(),
    FeeStructure.find({ institute: institute._id }).populate('course', 'name').lean(),
  ]);
  const contact = institute.offerContact ?? draft?.step3LocationContact ?? institute.contact;
  const draftBatches = (institute.offerBatches ?? draft?.step5Batches?.batches ?? [])
    .filter(batch => !['Closed', 'Full'].includes(batch.status))
    .map(({ batchName, startDate }) => ({ batchName, startDate }));
  return res.json({ data: {
    enrolled: true,
    details: {
      websiteUrl: institute.websiteUrl,
      transparency: institute.transparency,
      courseFees: institute.courseFees,
      feeIncludesGst: institute.feeIncludesGst,
      branches: institute.branches,
      additionalOwners: institute.additionalOwners,
      contact: contact && {
        phone: contact.phone, alternatePhone: contact.alternatePhone, email: contact.email, whatsapp: contact.whatsapp,
      },
    },
    batches: [...draftBatches, ...batches],
    feeStructures,
  } });
});

export const listInstituteOfferLeads = asyncHandler(async (req, res) => {
  const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const [leads, total] = await Promise.all([
    InstituteOfferEnrollment.find().select('name email phone alternatePhone hostelInterest institute createdAt consentAt')
      .populate('institute', 'name').sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 25).limit(25).lean(),
    InstituteOfferEnrollment.countDocuments(),
  ]);
  res.set('Cache-Control', 'no-store').json({ data: leads, total });
});
