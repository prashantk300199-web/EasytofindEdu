import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    title: { type: String, required: true, maxlength: 90 },
    description: { type: String, maxlength: 150, default: '' },
    button: { type: String, required: true, maxlength: 32 },
    destination: { type: String, required: true, maxlength: 500 },
    image: { type: String, default: '' },
    mobileImage: { type: String, default: '' },
    theme: { type: String, enum: ['teal', 'navy', 'gold'], default: 'teal' },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    enabled: { type: Boolean, default: false },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
  },
  { timestamps: true },
);
schema.index({ enabled: 1, startsAt: -1, endsAt: 1 });
export default mongoose.model('HomeBanner', schema);
