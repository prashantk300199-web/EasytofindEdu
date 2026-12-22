import { hideInstituteOfferDetails } from '../utils/instituteOffer.js';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import Institute from '../models/Institute.js';
import Inquiry from '../models/Inquiry.js';
import FeeStructure from '../models/FeeStructure.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import asyncHandler from '../utils/asyncHandler.js';

const amounts = [
  'registrationFee',
  'admissionFee',
  'courseFee',
  'monthlyFee',
  'quarterlyFee',
  'materialFee',
  'kitFee',
  'examFee',
  'certificationFee',
  'otherCharges',
  'totalPayableAmount',
];
const hasAmount = (value) => value != null && String(value).trim() !== '';
const hasFees = (row) => row && amounts.some((key) => hasAmount(row[key]));

// Keep the course catalogue public. Explicitly select its fields so new prices
// added to the private schema cannot appear by accident.
export function publicInstitute(doc) {
  const inst = doc.toObject ? doc.toObject() : { ...doc };
  const {
    courseFees = [],
    transparency = {},
    createdBy,
    feeIncludesGst,
    feeStructures,
    fees,
    ...rest
  } = inst;
  const courses = (courseFees ?? []).filter(Boolean);
  const { feeClarity, refundPolicy, ...policies } = transparency ?? {};
  return {
    ...hideInstituteOfferDetails({ ...rest, transparency: policies }),
    hasFeeDetails: courses.some(hasFees) || !!feeClarity || !!refundPolicy,
    courseFees: courses.map(
      ({ courseId, courseName, category, duration, mode, eligibility, description }) => ({
        courseId,
        courseName,
        category,
        duration,
        mode,
        eligibility,
        description,
      }),
    ),
  };
}

// Use the built-in unique _id index for simultaneous requests, including on
// deployments with automatic creation of secondary indexes disabled.
function feeKey(req) {
  if (req.student.status !== 'verified') throw new ApiError(403, 'Verify your student account first.');
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw new ApiError(400, 'Invalid institute.');
  const institute = new mongoose.Types.ObjectId(req.params.id);
  const student = req.student._id;
  const digest = createHash('sha256').update(['fee-access', student, institute].join(':')).digest('hex');
  return {
    _id: new mongoose.Types.ObjectId(digest.slice(0, 24)),
    student,
    institute,
    source: 'institute-fees',
  };
}

export const requireFeeAccess = asyncHandler(async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  if (!(await Inquiry.exists(feeKey(req))))
    throw new ApiError(403, 'Request fees from the institute page first.');
  next();
});

export const requestFees = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const key = feeKey(req);
  if (req.body?.shareContact !== true)
    throw new ApiError(400, 'Confirm sharing your contact details to request fees.');
  const institute = await Institute.findOne({ _id: key.institute, isApproved: true, isActive: true })
    .select('name courseFees transparency feeIncludesGst')
    .lean();
  if (!institute) throw new ApiError(404, 'Institute unavailable.');
  const { name, phone, email } = req.student;
  const courseFees = (institute.courseFees ?? []).filter(hasFees);
  const structures = await FeeStructure.find({ institute: key.institute }).populate('course', 'name').lean();
  const { feeClarity, refundPolicy } = institute.transparency ?? {};
  if (!courseFees.length && !structures.length && !feeClarity && !refundPolicy)
    throw new ApiError(404, 'No fees published yet.');
  // Never accept identity, institute name or status from the browser.
  await Inquiry.updateOne(
    key,
    {
      $setOnInsert: {
        fullName: name,
        contactNumber: phone || '',
        email,
        lookingFor: 'Institute',
        instituteName: institute.name,
        status: 'pending',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { upsert: true, timestamps: false, setDefaultsOnInsert: true },
  );
  return res
    .status(200)
    .json(
      new ApiResponse(200, 'Fee request saved.', {
        courseFees,
        structures,
        feeClarity,
        refundPolicy,
        feeIncludesGst: institute.feeIncludesGst,
      }),
    );
});
