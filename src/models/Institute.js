import mongoose from 'mongoose';

const facilitySchema = new mongoose.Schema({
  smartClass: Boolean,
  wifiCampus: Boolean,
  biometricAttendance: Boolean,
  cctv: Boolean,
  library: Boolean,
  hostel: Boolean,
  canteen: Boolean,
  parking: Boolean,
  acClassroom: Boolean,
  generatorBackup: Boolean,
  doubtFaculty: Boolean,
  recordedLecture: Boolean,
  testSeries: Boolean,
  mockTest: Boolean,
  parentMonitoring: Boolean,
  firstAidKit: Boolean,
  studentSupport: Boolean,
  careerCounseling: Boolean,
  digitalBoard: Boolean,
  appAccess: Boolean,
}, { _id: false });

const locationSchema = new mongoose.Schema({
  state: { type: String, default: "Bihar" },
  // Support either a DB reference (ObjectId) or a plain name string when city/area/subarea
  city: { type: mongoose.Schema.Types.ObjectId, ref: 'City' },
  cityName: { type: String },
  area: { type: mongoose.Schema.Types.ObjectId, ref: 'Area' },
  areaName: { type: String },
  subarea: { type: mongoose.Schema.Types.ObjectId, ref: 'SubArea' },
  subareaName: { type: String },
  fullAddress: String,
  landmark: String,
  // Google Maps coordinates — both optional. Stored as numbers when
  // the owner provided them; left undefined when they didn't. Don't
  // infer (0, 0) when missing.
  latitude: { type: Number },
  longitude: { type: Number },
  distanceFromLandmarks: [{
    landmarkName: String,
    distanceInKm: Number
  }]
}, { _id: false });

const transparencySchema = new mongoose.Schema({
  admissionProcess: String,
  feeClarity: String,
  refundPolicy: String,
  termsAndConditions: String,
  codeOfConduct: String,
  grievanceSystem: String
}, { _id: false });

const academicSchema = new mongoose.Schema({
  studentFacultyRatio: String,
  teachingMethodology: String,
  mockTestFrequency: String,
  remedialClasses: Boolean,
  parentTeacherMeeting: Boolean,
  dropoutRate: Number,
  residentialProgram: Boolean
}, { _id: false });

// An owner of the institute. The first one is the primary owner; the rest
// are co-owners / partners. `ownerName` on the institute is the plain-text
// primary owner taken from step 1 of the registration.
const additionalOwnerSchema = new mongoose.Schema({
  name: String,
  designation: String,
  phone: String
}, { _id: false });

// A branch of the institute. Only the details that differ from the main
// institute are stored here - the name, description, type, owner and
// images are shared by every branch.
const branchSchema = new mongoose.Schema({
  branchName: String,
  address: String,
  city: String,
  area: String,
  contactPhone: String,
  contactEmail: String
}, { _id: false });

const instituteSchema = new mongoose.Schema({
  name: { type: String, required: true },
  logo: {
    publicId: String,
    url: String
  },
  coverImage: {
    publicId: String,
    url: String
  },
  // Additive — gallery block on the public detail page reads this.
  // Populated from step13Gallery.galleryFiles by the approval transform.
  galleryImages: [{
    publicId: String,
    url: String
  }],
  establishedYear: { type: Number, required: true },
  directorName: String,
  websiteUrl: String,
  offerContact: {
    phone: String,
    alternatePhone: String,
    email: String,
    whatsapp: String,
  },
  offerBatches: {
    type: [{ batchName: String, startDate: String, status: String }],
    default: undefined,
  },
  totalBranches: Number,
  about: String,
  achievementPhotos: [String],
  avgFacultyExperience: Number,

  // Institute type(s). An institute can be more than one thing at once
  // (e.g. "Coaching Institute" and "Training Center"), so this is a
  // list of free-form strings. `category` below is the separate
  // primary-category field used for browsing.
  instituteTypes: { type: [String], default: [] },

  // Owner of the institute, plus any co-owners / partners.
  ownerName: String,
  additionalOwners: { type: [additionalOwnerSchema], default: [] },

  // Branches of the institute. Only branch-specific details live here.
  branches: { type: [branchSchema], default: [] },

  // Safety & security measures the institute has in place. Free-form
  // strings so the list can grow without a schema change.
  safetySecurity: { type: [String], default: [] },

  // Learning-experience features the owner ticked. Free-form keys so the
  // owner can add custom options to any group; `customLearningFeatures`
  // holds the labels for the ones they added themselves.
  learningExperience: { type: mongoose.Schema.Types.Mixed, default: {} },
  customLearningFeatures: {
    type: [{
      group: String,
      key: String,
      label: String
    }],
    default: []
  },

  location: locationSchema,
  facilities: facilitySchema,
  // Additive — preserves custom facility strings (e.g. "Dance Studio")
  // that don't map to the booleans object above.
  facilityList: [String],
  academicInfo: academicSchema,
  transparency: transparencySchema,
  
  comparisonMetrics: {
    academicScore: { type: Number, default: 0 },
    facultyScore: { type: Number, default: 0 },
    infrastructureScore: { type: Number, default: 0 },
    transparencyScore: { type: Number, default: 0 },
    careerOutcomesScore: { type: Number, default: 0 },
    overallScore: { type: Number, default: 0 }
  },

  // Top-level category the institute belongs to (e.g. "Medical Coaching",
  // "Engineering Coaching"). Optional; existing records without this
  // field remain readable.
  category: { type: String, trim: true, default: '' },

  // Target examinations / programs the institute prepares students for.
  // Stored as an array of free-form strings so it works for predefined
  // examinations (e.g. "NEET UG", "JEE Main") and custom ones.
  categories: [String],
  batchSchedule: [{ _id: false, batchName: String, courseName: String, startDate: String,
    classTiming: String, mode: String, status: String }],
  subcategories: { type: [String], default: [] },

  // Per-course category values, surfaced from the embedded course list.
  courseCategories: { type: [String], default: [] },

  // Per-course fee structure (one entry per course the institute
  // offers). Each entry carries the full fee breakdown plus the
  // explicit feeIncludesGst boolean. Older records without this
  // field are still readable; downstream pages just render nothing.
  courseFees: [{
    courseId: String,
    courseName: String,
    category: String,
    duration: String,
    mode: String,
    eligibility: String,
    description: String,
    registrationFee: { type: String, default: '' },
    admissionFee: { type: String, default: '' },
    courseFee: { type: String, default: '' },
    monthlyFee: { type: String, default: '' },
    quarterlyFee: { type: String, default: '' },
    materialFee: { type: String, default: '' },
    kitFee: { type: String, default: '' },
    examFee: { type: String, default: '' },
    certificationFee: { type: String, default: '' },
    otherCharges: { type: String, default: '' },
    totalPayableAmount: { type: String, default: '' },
    feeIncludesGst: { type: Boolean, default: false }
  }],

  // Whether the listed fee amount already includes GST. Boolean so the
  // UI and downstream consumers can render "incl. GST" / "+ GST"
  // unambiguously without inferring from the amount. Optional for
  // older records; new per-course fees carry the canonical
  // `courseFees[].feeIncludesGst` flag.
  feeIncludesGst: { type: Boolean, default: false },

  courses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'InstituteOwner' },

  isActive: { type: Boolean, default: true },
  isApproved: { type: Boolean, default: false },
  rejectionReason: { type: String }
}, { 
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

instituteSchema.virtual('instituteAge').get(function () {
  return new Date().getFullYear() - this.establishedYear;
});

export default mongoose.model('Institute', instituteSchema);
