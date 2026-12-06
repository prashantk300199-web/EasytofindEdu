import { cashbackLimits, cashbackStatuses, cashbackSummary } from '../utils/cashback.js';
import mongoose from 'mongoose';
import Institute from '../models/Institute.js';
import InstituteDraft from '../models/InstituteDraft.js';
import Batch from '../models/Batch.js';
import FeeStructure from '../models/FeeStructure.js';
import InstituteOfferEnrollment from '../models/InstituteOfferEnrollment.js';
import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import { normalizeOfferPhone } from '../utils/instituteOffer.js';

const saveInstituteLead = enrolled => asyncHandler(async (req, res) => {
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
    alternatePhone: alternate || '', consentAt: new Date(),
    ...(enrolled
      ? { offerEnrolled: true, hostelInterest: hostelInterest === true }
      : { detailsRequestedAt: new Date() }),
  };
  const update = enrolled ? { $set: fields } : { $set: fields, $setOnInsert: { offerEnrolled: false } };
  try {
    await InstituteOfferEnrollment.updateOne(key, update, { upsert: true, runValidators: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    await InstituteOfferEnrollment.updateOne(key, { $set: fields }, { runValidators: true });
  }
  res.set('Cache-Control', 'private, no-store').status(201).json({ data: { submitted: true, enrolled } });
});

export const startInstituteOffer = saveInstituteLead(true);
export const requestInstituteDetails = saveInstituteLead(false);

export const getInstituteOffer = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Institute not found.');
  const lead = await InstituteOfferEnrollment.findOne({ institute: req.params.id, student: req.student._id })
    .select('cashback hostelInterest offerEnrolled detailsRequestedAt').lean();
  if (!lead) return res.json({ data: { enrolled: false } });
  const enrolled = lead.offerEnrolled !== false;
  // Legacy enrollments already included an institute-details request.
  if (lead.offerEnrolled === true && !lead.detailsRequestedAt) {
    return res.json({ data: { enrolled, cashback: cashbackSummary(lead) } });
  }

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
    enrolled,
    ...(enrolled && { cashback: cashbackSummary(lead) }),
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
    InstituteOfferEnrollment.find().select('name email phone alternatePhone hostelInterest institute createdAt consentAt cashback offerEnrolled detailsRequestedAt')
      .populate('institute', 'name').sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 25).limit(25).lean(),
    InstituteOfferEnrollment.countDocuments(),
  ]);
  res.set('Cache-Control', 'no-store').json({ data: leads.map(lead => ({ ...lead, ...(lead.offerEnrolled !== false && { cashback: cashbackSummary(lead) }) })), total });
});

export const listStudentCashback = asyncHandler(async (req, res) => {
  const filter = { student: req.student._id, offerEnrolled: { $ne: false } };
  const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const [leads, total] = await Promise.all([
    InstituteOfferEnrollment.find(filter).select('institute cashback hostelInterest createdAt')
      .populate('institute', 'name').sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 25).limit(25).lean(),
    InstituteOfferEnrollment.countDocuments(filter),
  ]);
  res.set('Cache-Control', 'private, no-store').json({
    total, data: leads.map(lead => ({
      _id: lead._id, institute: lead.institute, createdAt: lead.createdAt, cashback: cashbackSummary(lead),
    })),
  });
});

const transitions = {
  received: ['under_review'],
  under_review: ['approved', 'not_eligible'],
  approved: ['under_review', 'paid'],
  not_eligible: ['under_review'],
  paid: [],
};

export const updateCashback = asyncHandler(async (req, res) => {
  const { leadId } = req.params;
  const { kind, status, amount } = req.body;
  if (!mongoose.isValidObjectId(leadId) || !Object.hasOwn(cashbackLimits, kind) || !cashbackStatuses.includes(status)) {
    throw new ApiError(400, 'Select a valid cashback type and status.');
  }
  const lead = await InstituteOfferEnrollment.findOne({ _id: leadId, offerEnrolled: { $ne: false } }).select('cashback hostelInterest').lean();
  if (!lead) throw new ApiError(404, 'Enrollment not found.');
  const claim = cashbackSummary(lead)[kind];
  if (!claim) throw new ApiError(400, 'This enrollment has no hostel cashback request.');
  if (!transitions[claim.status].includes(status)) throw new ApiError(409, 'That status change is no longer available.');
  const approvedAmount = status === 'paid' ? claim.amount : amount;
  if (['approved', 'paid'].includes(status)
    && (!Number.isSafeInteger(approvedAmount) || approvedAmount < 1 || approvedAmount > cashbackLimits[kind])) {
    throw new ApiError(400, 'Enter a valid cashback amount within the offer limit.');
  }
  const path = 'cashback.' + kind;
  const filter = {
    _id: leadId, offerEnrolled: { $ne: false }, [path + '.status']: lead.cashback?.[kind]?.status ?? { $exists: false },
    ...(kind === 'hostel' && !lead.cashback?.hostel ? { hostelInterest: true } : {}),
  };
  if (claim.updatedAt) filter[path + '.updatedAt'] = claim.updatedAt;
  const next = { status, updatedAt: new Date() };
  if (status === 'approved' || status === 'paid') next.amount = approvedAmount;
  const result = await InstituteOfferEnrollment.updateOne(filter, { $set: { [path]: next } }, { runValidators: true });
  if (!result.matchedCount) throw new ApiError(409, 'This claim changed. Refresh the list and try again.');
  res.set('Cache-Control', 'no-store').json({ data: next });
});
