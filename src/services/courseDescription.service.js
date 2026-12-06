import { getStandardDescription } from '../utils/courseDescriptionTemplates.js';
import mongoose from 'mongoose';
import CollegeCourse from '../models/collegeCourse.model.js';
import Institute from '../models/Institute.js';

export async function prepareCourseDescriptions(draft, incoming) {
  const oldCourses = draft.step4Courses?.courses || [];
  const previous = new Map(oldCourses.map(course => [course.id, course]));
  const legacy = oldCourses.filter(course => !course.id);
  const ids = new Set();
  const masterIds = incoming.map(course => course?.masterCourseId).filter(id => mongoose.isValidObjectId(id));
  const masterCourses = masterIds.length ? await CollegeCourse.find({ _id: { $in: masterIds } })
    .select('courseName standardDescription').lean() : [];
  const masters = new Map(masterCourses.map(course => [String(course._id), course]));
  const listing = draft.verificationStatus === 'verified'
    ? await Institute.findOne({ createdBy: draft.owner }).select('courseFees').lean()
    : null;
  return incoming.map(course => {
    if (!course || typeof course !== 'object') throw new Error('Invalid course');
    const id = String(course.id || new mongoose.Types.ObjectId());
    if (ids.has(id)) throw new Error('Course IDs must be unique');
    ids.add(id);
    const master = masters.get(String(course.masterCourseId));
    const masterCourseId = master ? String(course.masterCourseId) : undefined;
    const description = String(course.description ?? '').trim();
    if (description.length > 3000) throw new Error('Course descriptions must be 3000 characters or fewer');
    const old = previous.get(id) ?? legacy.find(item =>
      (item.courseName || item.name) === (course.courseName || course.name));
    const unchanged = old && (old.masterCourseId || undefined) === masterCourseId
      && (old.description || '').trim() === description;
    const publicCourse = listing?.courseFees?.find(item => item.courseId === id)
      ?? (old && listing?.courseFees?.find(item => item.courseName === (old.courseName || old.name)));
    const previousApproved = old?.descriptionReview?.approvedDescription
      ?? publicCourse?.description ?? '';
    let descriptionReview;
    if (unchanged && old.descriptionReview?.status) {
      descriptionReview = old.descriptionReview;
    } else if (!description || description === getStandardDescription(master) || description === previousApproved) {
      descriptionReview = { status: 'approved', approvedDescription: description };
    } else {
      descriptionReview = { status: 'pending', approvedDescription: previousApproved };
    }
    return { ...course, id, masterCourseId, description, descriptionReview };
  });
}
