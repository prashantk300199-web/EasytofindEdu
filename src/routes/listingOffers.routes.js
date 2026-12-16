import { Router } from 'express';
import mongoose from 'mongoose';
import Joi from 'joi';
import Offer from '../models/Offer.js';
import Hostel from '../models/Hostel.js';
import Institute from '../models/Institute.js';
import College from '../models/college.model.js';
import { HOSTEL_STATUS } from '../constants/enums.js';
import { authenticateOwner, authenticateInstituteOwner, authenticateCollegeOwner } from '../middlewares/auth.js';
import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';

const offers = Router();
const listingTypes = [
  ['hostel', Hostel, 'owner', authenticateOwner, { status: HOSTEL_STATUS.APPROVED }],
  ['institute', Institute, 'createdBy', authenticateInstituteOwner, { isApproved: true, isActive: true }],
  ['college', College, 'createdBy', authenticateCollegeOwner, { isApproved: { $ne: false }, isActive: { $ne: false } }],
];
const fields = 'title description discountType discountValue validFrom validTill isActive';
const offerInput = Joi.object({
  title: Joi.string().trim().max(100).required(),
  description: Joi.string().trim().max(500).allow('').required(),
  discountType: Joi.string().valid('percentage', 'flat').required(),
  discountValue: Joi.number().positive().when('discountType', { is: 'percentage', then: Joi.number().max(100) }).required(),
  validFrom: Joi.date().iso().required(),
  validTill: Joi.date().iso().greater(Joi.ref('validFrom')).required(),
  isActive: Joi.boolean().required(),
});

function validateId(id) {
  if (!mongoose.isObjectIdOrHexString(id)) throw new ApiError(404, 'Listing or offer not found.');
}

for (const [kind, Listing, ownerField, authenticate, publicFilter] of listingTypes) {
  const ownerId = req => (kind === 'hostel' ? req.user : req.owner)._id;
  const base = `/${kind}`;

  offers.get(`${base}/mine`, authenticate, asyncHandler(async (req, res) => {
    const listings = await Listing.find({ [ownerField]: ownerId(req) }).select('name').sort('name').lean();
    res.json({ data: listings });
  }));

  offers.get(`${base}/:listingId`, asyncHandler(async (req, res) => {
    const { listingId } = req.params;
    validateId(listingId);
    if (!await Listing.exists({ _id: listingId, ...publicFilter })) throw new ApiError(404, 'Listing not found.');
    const now = new Date();
    const data = await Offer.find({
      [kind]: listingId, isActive: true, validFrom: { $lte: now }, validTill: { $gt: now },
    }).select(fields).sort({ createdAt: -1 }).lean();
    res.json({ data });
  }));

  const ownedListing = asyncHandler(async (req, res, next) => {
    const { listingId } = req.params;
    validateId(listingId);
    if (!await Listing.exists({ _id: listingId, [ownerField]: ownerId(req) })) {
      throw new ApiError(404, 'Listing not found.');
    }
    next();
  });

  const ownerOffers = `${base}/:listingId/manage`;
  offers.get(ownerOffers, authenticate, ownedListing, asyncHandler(async (req, res) => {
    const data = await Offer.find({ [kind]: req.params.listingId }).select(fields).sort({ createdAt: -1 }).lean();
    res.json({ data });
  }));

  const save = asyncHandler(async (req, res) => {
    const { listingId, offerId } = req.params;
    const { value, error } = offerInput.validate(req.body, { convert: true });
    if (error) throw new ApiError(400, error.details[0].message);
    if (!offerId) {
      await Offer.create({ ...value, [kind]: listingId, listingOnly: true, createdBy: ownerId(req) });
      return res.status(201).json({ message: 'Offer added.' });
    }
    validateId(offerId);
    const updated = await Offer.updateOne({ _id: offerId, [kind]: listingId }, { $set: value }, { runValidators: true });
    if (!updated.matchedCount) throw new ApiError(404, 'Offer not found.');
    res.json({ message: 'Offer updated.' });
  });
  offers.post(ownerOffers, authenticate, ownedListing, save);
  offers.put(`${ownerOffers}/:offerId`, authenticate, ownedListing, save);
}

export default offers;
