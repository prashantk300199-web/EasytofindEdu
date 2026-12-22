import { generateListingDescription } from '../services/listingDescription.service.js';
import mongoose from 'mongoose';
import { prepareCourseDescriptions } from '../services/courseDescription.service.js';
import Institute from '../models/Institute.js';
import { buildInstituteUpdateFromDraft } from '../utils/instituteTransform.js';
import InstituteDraft from '../models/InstituteDraft.js';
import { uploadOnCloudinary } from '../config/cloudinary.js';

/**
 * Merges a saved learning-experience block with the incoming one.
 *
 * A custom feature's flag is stored flat under its own key, alongside the
 * predefined ones. When the owner removes a custom option, its flag has to
 * go too - otherwise the draft keeps a stale flag for a feature that no
 * longer exists.
 *
 * The saved draft holds a Mongoose subdocument, and spreading one
 * directly yields its internals rather than the feature flags, so both
 * sides are normalised to plain objects first.
 *
 * @param {object} previous - The learning-experience block already saved.
 * @param {object} incoming - The block the client just sent.
 * @returns {object} The merged block.
 */
export const mergeLearningExperience = (previous, incoming) => {
  const toPlain = (value) =>
    (value && typeof value.toObject === 'function' ? value.toObject() : value) || {};

  const prev = toPlain(previous);
  const next = toPlain(incoming);

  const previousCustom = Array.isArray(prev.customFeatures) ? prev.customFeatures : [];
  const nextCustom = Array.isArray(next.customFeatures) ? next.customFeatures : [];
  const removedKeys = previousCustom
    .map((f) => f && f.key)
    .filter((key) => key && !nextCustom.some((f) => f && f.key === key));

  const merged = { ...prev, ...next };
  removedKeys.forEach((key) => delete merged[key]);
  return merged;
};

// Get draft for logged-in owner (any status — owner must be able to
// re-open and edit a submitted/changes_requested application).
export const getDraft = async (req, res) => {
  try {
    const ownerId = req.owner._id;

    let draft = await InstituteDraft.findOne({ owner: ownerId }).sort({ lastSavedAt: -1 });

    if (!draft) {
      // A first visit can issue concurrent reads. Persist only on save or upload.
      draft = new InstituteDraft({
        owner: ownerId,
        status: 'draft',
        currentStep: 1,
        completionPercentage: 0
      });
    }

    res.status(200).json({
      success: true,
      data: draft
    });
  } catch (error) {
    console.error('Get draft error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve draft',
      error: error.message
    });
  }
};

// Save draft (manual save or auto-save). Works for any status so the
// owner can keep editing a submitted or changes_requested application.
export const saveDraft = async (req, res) => {
  try {
    const ownerId = req.owner._id;
    const {
      currentStep,
      step1InstituteInfo,
      step2Category,
      step3LocationContact,
      step4Courses,
      step5Batches,
      step6LearningExperience,
      step7Facilities,
      step8Faculty,
      step9Fees,
      step10Admission,
      step11Career,
      step12Results,
      step13Gallery,
      step14Verification
    } = req.body;

    let draft = await InstituteDraft.findOne({ owner: ownerId }).sort({ lastSavedAt: -1 });

    if (!draft) {
      draft = new InstituteDraft({ owner: ownerId, status: 'draft' });
    }

    if (step4Courses || step5Batches || step9Fees || step10Admission) {
      if (draft.verificationStatus !== 'verified' ||
          !await Institute.exists({ createdBy: ownerId, isActive: true, isApproved: true })) {
        return res.status(403).json({ success: false, message: 'Admin approval is required before managing courses and batches.' });
      }
    }
    if (currentStep) draft.currentStep = currentStep;
    if (step1InstituteInfo) draft.step1InstituteInfo = { ...draft.step1InstituteInfo, ...step1InstituteInfo };
    if (step2Category) {
      const values = step2Category.primaryCategories ?? [step2Category.primaryCategory];
      if (!Array.isArray(values) || !values.length || values.length > 50 ||
          values.some(value => typeof value !== 'string' || !value.trim() || value.length > 150)) {
        return res.status(400).json({ success: false, message: 'Choose at least one valid category.' });
      }
      const primaryCategories = [...new Set(values.map(value => value.trim()))];
      draft.step2Category = { ...step2Category, primaryCategory: primaryCategories[0], primaryCategories };
    }
    if (step3LocationContact) draft.step3LocationContact = { ...draft.step3LocationContact, ...step3LocationContact };
    if (step4Courses && Array.isArray(step4Courses.courses)) {
      draft.step4Courses.courses = await prepareCourseDescriptions(draft, step4Courses.courses);
    }
    if (step5Batches) {
      const courses = draft.step4Courses?.courses || [];
      if (!Array.isArray(step5Batches.batches) || step5Batches.batches.some(batch =>
          !batch?.courseId || !courses.some(course => course.id === batch.courseId))) {
        return res.status(400).json({ success: false, message: 'Link each batch to one of your saved courses.' });
      }
      draft.step5Batches = step5Batches;
    }
    if (step6LearningExperience) {
      draft.step6LearningExperience = mergeLearningExperience(
        draft.step6LearningExperience,
        step6LearningExperience
      );
    }
    if (step7Facilities) draft.step7Facilities = { ...draft.step7Facilities, ...step7Facilities };
    if (step8Faculty) draft.step8Faculty = { ...draft.step8Faculty, ...step8Faculty };
    if (step9Fees) draft.step9Fees = { ...draft.step9Fees, ...step9Fees };
    if (step10Admission) draft.step10Admission = { ...draft.step10Admission, ...step10Admission };
    if (step11Career) draft.step11Career = { ...draft.step11Career, ...step11Career };
    if (step12Results) draft.step12Results = { ...draft.step12Results, ...step12Results };
    if (step13Gallery) {
      const { achievementPhotos, ...gallery } = step13Gallery;
      if (achievementPhotos !== undefined) {
        if (!Array.isArray(achievementPhotos) || achievementPhotos.length > 12 ||
          achievementPhotos.some(url => typeof url !== 'string' || !/^https:\/\/res\.cloudinary\.com\//i.test(url))) {
          return res.status(400).json({ success: false, message: 'Upload up to 12 achievement photos before saving.' });
        }
        gallery.achievementPhotos = achievementPhotos;
      }
      draft.step13Gallery = { ...(draft.step13Gallery?.toObject?.() ?? draft.step13Gallery), ...gallery };
    }
    if (step14Verification) draft.step14Verification = { ...draft.step14Verification, ...step14Verification };

    // Calculate completion percentage
    if (draft.verificationStatus === 'verified') draft.completionPercentage = 100;
    else draft.calculateCompletion();

    // Update last saved timestamp
    draft.lastSavedAt = new Date();

    await draft.save();

    res.status(200).json({
      success: true,
      message: 'Draft saved successfully',
      data: {
        currentStep: draft.currentStep,
        completionPercentage: draft.completionPercentage,
        lastSavedAt: draft.lastSavedAt,
        ...(step4Courses && { step4Courses: draft.step4Courses })
      }
    });
  } catch (error) {
    if (error.name === 'VersionError') {
      return res.status(409).json({ success: false, message: 'The registration changed during editing. Reload before saving again.' });
    }
    console.error('Save draft error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to save draft',
      error: error.message
    });
  }
};

// Upload file for draft (images, documents)
export const uploadDraftFile = async (req, res) => {
  try {
    const ownerId = req.owner._id;
    const { fieldName, stepNumber } = req.body;

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded'
      });
    }

    const achievementUpload = Number(stepNumber) === 13 && fieldName === 'achievementPhotos';
    if (achievementUpload && (!/^image\/(jpeg|png|webp|gif)$/.test(req.file.mimetype) || req.file.size > 5 * 1024 * 1024)) {
      return res.status(400).json({ success: false, message: 'Choose an image under 5 MB.' });
    }

    // Upload to Cloudinary
    const result = await uploadOnCloudinary(req.file, {
      folder: `institute-drafts/${ownerId}`,
      resource_type: achievementUpload ? 'image' : 'auto',
    });

    // Store file URL based on step and field
    const fileUrl = result.url;
    if (!fileUrl) {
      console.error('[institute-draft.upload] Cloudinary returned no URL for owner', ownerId);
      return res.status(502).json({
        success: false,
        message: 'File storage service returned no URL. Please try again.',
      });
    }
    if (achievementUpload) {
      return res.status(200).json({ success: true, data: { url: fileUrl } });
    }
    const stepKey = `step${stepNumber}`;

    // Get or create draft. Works for any status so the owner can keep
    // editing after submission.
    let draft = await InstituteDraft.findOne({ owner: ownerId }).sort({ lastSavedAt: -1 });
    if (!draft) {
      draft = new InstituteDraft({ owner: ownerId, status: 'draft' });
    }

    if (!draft[stepKey]) {
      draft[stepKey] = {};
    }

    draft[stepKey][fieldName] = fileUrl;
    draft.lastSavedAt = new Date();

    await draft.save();

    res.status(200).json({
      success: true,
      message: 'File uploaded successfully',
      data: {
        url: fileUrl,
        fieldName,
        stepNumber
      }
    });
  } catch (error) {
    console.error('Upload draft file error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to upload file',
      error: error.message
    });
  }
};

// Submit draft for verification (final submission, or resubmit after
// the owner edits a submitted / changes_requested application).
export const submitDraft = async (req, res) => {
  try {
    const ownerId = req.owner._id;

    // Find the owner's most recent draft for submission or publication.
    const draft = await InstituteDraft.findOne({ owner: ownerId }).sort({ lastSavedAt: -1 });

    if (!draft) {
      return res.status(404).json({
        success: false,
        message: 'No draft found to submit'
      });
    }

    if (draft.verificationStatus === 'verified') {
      const session = await mongoose.startSession();
      let listing;
      try {
        listing = await session.withTransaction(async () => {
          const current = await InstituteDraft.findOne({
            _id: draft._id, owner: ownerId, verificationStatus: 'verified'
          }).session(session);
          if (!current) return null;

          const update = buildInstituteUpdateFromDraft(current);
          // Preserve moderation state when publishing owner edits.
          delete update.$set.isActive;
          delete update.$set.isApproved;
          delete update.$set.directorName;
          return Institute.findOneAndUpdate(
            { createdBy: ownerId, isActive: true, isApproved: true },
            update,
            { runValidators: true, session }
          );
        });
      } finally {
        await session.endSession();
      }
      if (!listing) {
        return res.status(409).json({
          success: false,
          message: 'There is no active verified listing to update. Please contact support.'
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Institute changes published successfully.',
        data: draft
      });
    }

    // Rejected and suspended applications cannot be resubmitted.
    if (
      draft.verificationStatus === 'rejected' ||
      draft.verificationStatus === 'suspended'
    ) {
      return res.status(400).json({
        success: false,
        message: `Application cannot be resubmitted while status is "${draft.verificationStatus}"`
      });
    }

    // Validate required fields
    if (!draft.step1InstituteInfo?.instituteName) {
      return res.status(400).json({
        success: false,
        message: 'Institute name is required'
      });
    }

    if (!draft.step14Verification?.ownerName || !draft.step14Verification?.designation) {
      return res.status(400).json({
        success: false,
        message: 'Representative name and designation are required'
      });
    }

    draft.step1InstituteInfo.about = await generateListingDescription('institute', draft);

    // Update status to submitted (or re-submitted)
    draft.status = 'submitted';
    draft.verificationStatus = 'submitted';
    draft.submittedAt = new Date();
    draft.currentStep = 14;
    draft.completionPercentage = 100;
    draft.lastSavedAt = new Date();

    // Clear admin feedback on resubmission
    if (draft.adminFeedback) {
      draft.adminFeedback = '';
    }

    // Add to verification history
    if (!draft.verificationHistory) {
      draft.verificationHistory = [];
    }

    const isResubmission = draft.verificationHistory.some(
      (h) => h.action === 'submitted' || h.action === 'resubmitted'
    );

    draft.verificationHistory.push({
      action: isResubmission ? 'resubmitted' : 'submitted',
      status: 'submitted',
      timestamp: new Date()
    });

    await draft.save();

    res.status(200).json({
      success: true,
      message: isResubmission
        ? 'Application resubmitted successfully. Your updates will be reviewed by our team.'
        : 'Registration submitted successfully. Your institute will be reviewed by our team.',
      data: draft
    });
  } catch (error) {
    console.error('Submit draft error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit registration',
      error: error.message
    });
  }
};

// Delete draft
export const deleteDraft = async (req, res) => {
  try {
    const ownerId = req.owner._id;

    const draft = await InstituteDraft.findOneAndDelete({
      owner: ownerId,
      status: 'draft'
    });

    if (!draft) {
      return res.status(404).json({
        success: false,
        message: 'No draft found to delete'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Draft deleted successfully'
    });
  } catch (error) {
    console.error('Delete draft error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete draft',
      error: error.message
    });
  }
};

// Get draft status for dashboard
export const getDraftStatus = async (req, res) => {
  try {
    const ownerId = req.owner._id;

    // Find the most recent institute draft/submission for this owner (any status)
    const draft = await InstituteDraft.findOne({
      owner: ownerId
    })
    .sort({ updatedAt: -1, lastSavedAt: -1 })
    .select('_id currentStep completionPercentage lastSavedAt submittedAt status verificationStatus step1InstituteInfo adminFeedback rejectionReason verifiedAt verifiedBy');

    res.status(200).json({
      success: true,
      data: draft || null
    });
  } catch (error) {
    console.error('Get draft status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get draft status',
      error: error.message
    });
  }
};
