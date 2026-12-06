import mongoose from 'mongoose';
import { cashbackStatuses } from '../utils/cashback.js';

const claim = new mongoose.Schema({
  status: { type: String, enum: cashbackStatuses, required: true },
  amount: { type: Number, min: 1 },
  updatedAt: Date,
}, { _id: false });

const schema = new mongoose.Schema({
  institute: { type: mongoose.Schema.Types.ObjectId, ref: 'Institute', required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  name: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  alternatePhone: String,
  offerEnrolled: Boolean,
  detailsRequestedAt: Date,
  hostelInterest: { type: Boolean, default: false },
  cashback: { institute: claim, hostel: claim },
  consentAt: { type: Date, required: true },
}, { timestamps: true });

schema.index({ institute: 1, student: 1 }, { unique: true });
schema.index({ createdAt: -1, _id: -1 });
schema.index({ student: 1, createdAt: -1, _id: -1 });
export default mongoose.model('InstituteOfferEnrollment', schema);
