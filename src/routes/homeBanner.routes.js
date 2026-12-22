import { Router } from 'express';
import Joi from 'joi';
import mongoose from 'mongoose';
import { authenticateAdmin } from '../middlewares/auth.js';
import HomeBanner from '../models/HomeBanner.js';
import asyncHandler from '../utils/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import ApiError from '../utils/ApiError.js';

const router = Router();
const image = Joi.string()
  .max(1000)
  .pattern(/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/[\w.,/-]+\.(?:png|jpe?g|webp)$/i)
  .allow('')
  .default('');
const validation = Joi.object({
  title: Joi.string().trim().max(90).required(),
  description: Joi.string().trim().max(150).allow('').default(''),
  button: Joi.string().trim().max(32).required(),
  destination: Joi.string()
    .trim()
    .max(500)
    .pattern(/^\/(?!\/)[^\s\\\u0000-\u001f]*$/)
    .required()
    .messages({ 'string.pattern.base': 'Choose an EasyToFindEdu page starting with a single /.' }),
  image,
  mobileImage: image,
  theme: Joi.string().valid('teal', 'navy', 'gold').default('teal'),
  enabled: Joi.boolean().strict().required(),
  startsAt: Joi.date().iso().required(),
  endsAt: Joi.date()
    .iso()
    .greater(Joi.ref('startsAt'))
    .required()
    .messages({ 'date.greater': 'End time must be after start time.' }),
});
const fields = 'title description button destination image mobileImage theme startsAt endsAt updatedAt';
const sort = { startsAt: -1, updatedAt: -1, _id: -1 };
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
router.get(
  '/current',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const banner = await HomeBanner.findOne({ enabled: true, startsAt: { $lte: now }, endsAt: { $gt: now } })
      .sort(sort)
      .select(fields)
      .lean();
    res.json(new ApiResponse(200, 'Homepage placement', { banner }));
  }),
);
router.use(authenticateAdmin);
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const banners = await HomeBanner.find()
      .select(fields + ' enabled')
      .sort(sort)
      .lean();
    res.json(new ApiResponse(200, 'Homepage banners', { banners }));
  }),
);
const save = asyncHandler(async (req, res) => {
  const { value, error } = validation.validate(req.body);
  if (error) throw new ApiError(400, error.message);
  if (value.mobileImage && !value.image)
    throw new ApiError(400, 'Add desktop artwork before mobile artwork.');
  if (value.enabled && value.endsAt <= new Date())
    throw new ApiError(400, 'Choose a future end time before publishing.');
  const data = { ...value, updatedBy: req.admin._id };
  const { id } = req.params;
  if (id && !mongoose.isObjectIdOrHexString(id)) throw new ApiError(400, 'Invalid banner ID.');
  const banner = id
    ? await HomeBanner.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true })
    : await HomeBanner.create(data);
  if (!banner) throw new ApiError(404, 'Banner no longer exists.');
  const status = id ? 200 : 201;
  res.status(status).json(new ApiResponse(status, 'Banner saved', { banner }));
});
router.post('/', save);
router.put('/:id', save);
export default router;
