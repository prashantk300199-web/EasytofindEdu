import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  institute: { type: mongoose.Schema.Types.ObjectId, ref: 'Institute', required: true },
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  name: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  alternatePhone: String,
  hostelInterest: { type: Boolean, default: false },
  consentAt: { type: Date, required: true },
}, { timestamps: true });

schema.index({ institute: 1, student: 1 }, { unique: true });
schema.index({ createdAt: -1, _id: -1 });
export default mongoose.model('InstituteOfferEnrollment', schema);
