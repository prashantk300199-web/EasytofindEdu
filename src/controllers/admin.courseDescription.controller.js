import mongoose from 'mongoose';
import { getStandardDescription } from '../utils/courseDescriptionTemplates.js';
import InstituteDraft from '../models/InstituteDraft.js';
import CollegeCourse from '../models/collegeCourse.model.js';
import Institute from '../models/Institute.js';
import asyncHandler from '../utils/asyncHandler.js';

const pending = 'step4Courses.courses.descriptionReview.status';

export const listCourseDescriptions = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const [result] = await InstituteDraft.aggregate([
    { $match: { [pending]: 'pending' } },
    { $unwind: '$step4Courses.courses' },
    { $match: { [pending]: 'pending' } },
    { $sort: { updatedAt: -1, _id: 1, 'step4Courses.courses.id': 1 } },
    { $facet: {
      rows: [
        { $skip: (page - 1) * 20 }, { $limit: 20 },
        { $project: { instituteName: '$step1InstituteInfo.instituteName', course: '$step4Courses.courses' } },
      ],
      totals: [{ $count: 'count' }],
    } },
  ]);
  const masters = await CollegeCourse.find({
    _id: { $in: result.rows.map(row => row.course.masterCourseId).filter(Boolean) },
  }).select('courseName standardDescription').lean();
  const templates = new Map(masters.map(master => [String(master._id), getStandardDescription(master)]));
  res.json({
    data: result.rows.map(row => ({ ...row, standardDescription: templates.get(row.course.masterCourseId) })),
    total: result.totals[0]?.count || 0,
  });
});

export const reviewCourseDescription = asyncHandler(async (req, res) => {
  const { id, courseId } = req.params;
  const { action, description, feedback } = req.body;
  const approved = action === 'approve' || action === 'template';
  if ((!approved && action !== 'request_changes') || typeof description !== 'string'
    || (!approved && (typeof feedback !== 'string' || !feedback.trim() || feedback.length > 1500))) {
    return res.status(400).json({ message: 'Choose a review action and provide feedback when requesting changes.' });
  }

  const draft = await InstituteDraft.findById(id).select('owner verificationStatus step4Courses');
  const course = draft?.step4Courses?.courses?.find(item => item.id === courseId);
  if (!course || course.descriptionReview?.status !== 'pending' || course.description !== description) {
    return res.status(409).json({ message: 'The suggestion changed. Reload the queue and review it again.' });
  }
  if (action === 'template' && !(course.masterCourseId && await CollegeCourse.exists({ _id: course.masterCourseId }))) {
    return res.status(400).json({ message: 'This suggestion needs a linked master course to become a template.' });
  }

  const review = approved
    ? { status: 'approved', approvedDescription: description }
    : { status: 'changes_requested', approvedDescription: course.descriptionReview.approvedDescription, feedback: feedback.trim() };
  const session = await mongoose.startSession();
  try {
    const applied = await session.withTransaction(async () => {
      const updated = await InstituteDraft.updateOne({
        _id: id,
        verificationStatus: draft.verificationStatus,
        'step4Courses.courses': { $elemMatch: { id: courseId, description, 'descriptionReview.status': 'pending' } },
      }, {
        $set: { 'step4Courses.courses.$.descriptionReview': review },
        $inc: { __v: 1 },
      }, { session });
      if (!updated.matchedCount) return false;

      if (approved && draft.verificationStatus === 'verified') {
        await Institute.updateOne(
          { createdBy: draft.owner, isActive: true, isApproved: true, 'courseFees.courseId': courseId },
          { $set: { 'courseFees.$.description': description } },
          { session }
        );
      }
      if (action === 'template') {
        const result = await CollegeCourse.updateOne(
          { _id: course.masterCourseId }, { $set: { standardDescription: description } }, { session }
        );
        if (!result.matchedCount) throw new Error('Linked master course is no longer available.');
      }
      return true;
    });
    if (!applied) return res.status(409).json({ message: 'The suggestion has changed.' });
    return res.json({ success: true });
  } finally {
    await session.endSession();
  }
});
