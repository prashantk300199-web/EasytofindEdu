import mongoose from 'mongoose';

const trainerSchema = new mongoose.Schema({
  id: String,
  name: String,
  qualification: String,
  experience: String,
  specialization: String,
  industryExperience: String,
  certifications: String,
  achievements: String,
  bio: String,
  photoFile: String,
  photoPreview: String
}, { _id: false });

const courseSchema = new mongoose.Schema({
  id: String,
  courseName: String,
  // Accept both shapes so older drafts that wrote `name` still load.
  name: String,
  courseCode: String,
  // Free-form category — either a value from the predefined list
  // (Engineering, Medical, etc.) or a custom string the owner typed.
  // Never reduced to the literal "Other".
  category: String,
  duration: String,
  durationType: String,
  mode: String,
  level: String,
  eligibility: String,
  // Total fees for the course, kept as a string so the owner can
  // type / edit without losing the value during partial input.
  totalFees: String,
  seats: String,
  syllabus: String,
  description: String,
  masterCourseId: String,
  descriptionReview: {
    status: { type: String, enum: ['pending', 'approved', 'changes_requested'] },
    approvedDescription: String,
    feedback: String,
  },
  certificationAvailable: Boolean,
  certificateAuthority: String,
  trialAvailable: Boolean,
  practicalTraining: Boolean,
  // Min/Max age fields were removed from the UI; they remain here
  // (Mixed) as read-only legacy fields so older drafts still load.
  // They are no longer required, validated, or displayed.
  minAge: mongoose.Schema.Types.Mixed,
  maxAge: mongoose.Schema.Types.Mixed,
  entranceExamRequired: Boolean,
  entranceExamName: String,
  outcomes: String,
  skills: String,
  // Per-course fee structure. Different courses at the same institute
  // can have different fees, so each course carries its own breakdown
  // (registration / admission / course / monthly / quarterly /
  // material / kit / exam / certification / other / total) plus an
  // explicit feeIncludesGst boolean. Older drafts stored these on
  // step9Fees; we still read that for backward compat (see the
  // transform) but new entries land here.
  fees: {
    registrationFee: String,
    admissionFee: String,
    courseFee: String,
    monthlyFee: String,
    quarterlyFee: String,
    materialFee: String,
    kitFee: String,
    examFee: String,
    certificationFee: String,
    otherCharges: String,
    totalPayableAmount: String,
    feeIncludesGst: { type: Boolean, default: false }
  }
}, { _id: false, strict: false });

const batchSchema = new mongoose.Schema({
  id: String,
  batchName: String,
  courseId: String,
  courseName: String,
  startDate: String,
  endDate: String,
  daysOfWeek: [String],
  classTiming: String,
  classDuration: String,
  classesPerWeek: Number,
  batchSize: Number,
  seatsAvailable: Number,
  scheduleType: String, // Weekday/Weekend
  timeSlot: String, // Morning/Afternoon/Evening
  mode: String, // Online/Offline/Hybrid
  trialAvailable: Boolean,
  status: String // Upcoming/Ongoing/Full/Closed
}, { _id: false });

const resultSchema = new mongoose.Schema({
  id: String,
  exam: String,
  year: String,
  studentsAppeared: Number,
  qualified: Number,
  selected: Number,
  highestRank: String,
  topScores: String,
  selectionPercentage: Number,
  airStateRank: String,
  supportingDocFile: String,
  supportingDocPreview: String
}, { _id: false });

// Step 6: Learning Experience.
//
// `strict: false` matters here: the owner can add a custom option to any
// group, and the flag for it is stored flat under its own key. With the
// default strict mode Mongoose silently drops those unknown keys, so a
// ticked custom option would never reach the transform.
const learningExperienceSchema = new mongoose.Schema({
  liveClasses: Boolean,
  recordedClasses: Boolean,
  practicalTraining: Boolean,
  liveProjects: Boolean,
  assignments: Boolean,
  tests: Boolean,
  mockTests: Boolean,
  doubtSessions: Boolean,
  personalMentorship: Boolean,
  oneToOneClasses: Boolean,
  studyMaterial: Boolean,
  workshops: Boolean,
  events: Boolean,
  competitions: Boolean,
  performanceOpportunities: Boolean,
  communityAccess: Boolean,
  learningPlatform: Boolean,
  mobileApp: Boolean,
  webPortal: Boolean,
  onlineTests: Boolean,
  whatsappSupport: Boolean,
  technicalSupport: Boolean,
  // Custom options the owner added to a learning-experience group.
  // Each entry is { group, key, label }; the flag for it is stored
  // flat on step6LearningExperience under the same `key`.
  customFeatures: [mongoose.Schema.Types.Mixed]
}, { _id: false, strict: false });

const instituteDraftSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InstituteOwner',
    required: true,
    index: true
  },

  // Registration status
  status: {
    type: String,
    enum: ['draft', 'submitted', 'approved', 'rejected'],
    default: 'draft'
  },

  currentStep: {
    type: Number,
    default: 1,
    min: 1,
    max: 15
  },

  completionPercentage: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },

  lastSavedAt: {
    type: Date,
    default: Date.now
  },

  // Step 1: Institute Information
  step1InstituteInfo: {
    instituteName: String,
    // Multiple institute types. Older drafts stored a single string;
    // an array path still reads that value back as a one-element array.
    instituteType: [String],
    establishedYear: Number,
    registrationNumber: String,
    logoFile: String,
    logoPreview: String,
    coverImageFile: String,
    coverImagePreview: String,
    about: String,
    // Owner of the institute, plus optional co-owners / partners.
    ownerName: String,
    additionalOwners: [mongoose.Schema.Types.Mixed],
    // Branches. Only the details that differ from the main institute.
    branches: [mongoose.Schema.Types.Mixed],
    totalBranches: Number,
    totalStudents: Number,
    websiteUrl: String,
    awards: String,
    achievements: String
  },

  // Step 2: Category Selection
  step2Category: {
    primaryCategory: String,
    subcategories: [String],
    categorySpecificData: mongoose.Schema.Types.Mixed
  },

  // Step 3: Location & Contact
  step3LocationContact: {
    state: String,
    city: String,
    area: String,
    subarea: String,
    fullAddress: String,
    landmark: String,
    pincode: String,
    googleMapsLink: String,
    // Lat / long are OPTIONAL — owners can complete registration
    // without picking a map location. Stored as strings so an empty
    // value remains distinguishable from 0 / 0 (which is not the
    // same as "no map selection").
    latitude: String,
    longitude: String,
    phone: String,
    alternatePhone: String,
    email: String,
    whatsapp: String
  },

  // Step 4: Courses/Programs
  step4Courses: {
    courses: [courseSchema]
  },

  // Step 5: Batches & Schedule
  step5Batches: {
    batches: [batchSchema]
  },

  // Step 6: Learning Experience
  step6LearningExperience: learningExperienceSchema,

  // Step 7: Facilities
  step7Facilities: {
    facilities: [String],
    // Safety & security measures the institute has in place.
    safetySecurity: [String],
    otherFacilities: String
  },

  // Step 8: Faculty/Trainers
  step8Faculty: {
    totalFaculty: Number,
    trainerStudentRatio: String,
    teachingMethod: [String],
    studentSupport: String,
    doubtSupport: Boolean,
    oneToOneMentoring: Boolean,
    trainers: [trainerSchema]
  },

  // Step 9: Fees & Scholarships
  step9Fees: {
    registrationFee: String,
    admissionFee: String,
    courseFee: String,
    monthlyFee: String,
    quarterlyFee: String,
    materialFee: String,
    kitFee: String,
    examFee: String,
    certificationFee: String,
    otherCharges: String,
    totalPayableAmount: String,
    // Whether the listed fee amount already includes GST. Boolean so the
    // UI and downstream consumers can render "incl. GST" / "+ GST"
    // unambiguously without inferring from the amount. Older drafts
    // pre-dating this field simply have it as undefined.
    feeIncludesGst: { type: Boolean, default: false },
    scholarshipAvailable: Boolean,
    scholarshipDetails: String,
    installmentAvailable: Boolean,
    installmentSchedule: String,
    emiProvider: String,
    refundPolicy: String,
    cancellationPolicy: String
  },

  // Step 10: Admission/Enrollment
  step10Admission: {
    admissionType: String,
    admissionProcess: String,
    admissionStartDate: String,
    admissionEndDate: String,
    nextBatchStartDate: String,
    registrationDeadline: String,
    applicationLink: String,
    applicationFee: String,
    requiredDocuments: String,
    admissionContactPerson: String,
    admissionContactNumber: String,
    walkInAvailable: Boolean,
    demoAvailable: Boolean
  },

  // Step 11: Career & Outcomes
  step11Career: {
    placementAssistance: Boolean,
    jobAssistance: Boolean,
    internshipAssistance: Boolean,
    freelancingSupport: Boolean,
    businessSupport: Boolean,
    careerCounselling: Boolean,
    industryConnections: Boolean,
    portfolioDevelopment: Boolean,
    certification: Boolean,
    performanceOpportunities: Boolean,
    competitionOpportunities: Boolean,
    furtherEducationGuidance: Boolean,
    topRecruiters: String,
    industryPartners: String,
    averagePackage: String,
    highestPackage: String,
    placementRate: Number,
    careerOutcomes: String
  },

  // Step 12: Results & Achievements
  step12Results: {
    results: [resultSchema],
    awards: String,
    competitionWins: String,
    studentAchievements: String,
    successStories: String,
    certifications: String,
    careerOutcomes: String
  },

  // Step 13: Gallery & Online Presence
  step13Gallery: {
    galleryFiles: [String],
    achievementPhotos: [String],
    galleryPreviews: [String],
    videoUrl: String,
    website: String,
    instagram: String,
    facebook: String,
    linkedin: String,
    youtube: String
  },

  // Step 14: Verification
  step14Verification: {
    ownerName: String,
    designation: String,
    idProofFile: String,
    idProofPreview: String,
    registrationDocFile: String,
    registrationDocPreview: String,
    gstNumber: String,
    panNumber: String,
    accreditation: String,
    affiliation: String,
    certificationAuthority: String,
    governmentRecognition: String,
    licenseNumber: String,
    addressProofFile: String,
    addressProofPreview: String
  },

  // Verification Workflow Fields
  verificationStatus: {
    type: String,
    enum: ['draft', 'submitted', 'under_review', 'changes_requested', 'verified', 'rejected', 'suspended'],
    default: 'draft'
  },
  verifiedAt: Date,
  verifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin'
  },
  adminFeedback: String,
  rejectionReason: String,
  suspensionReason: String,
  verificationHistory: [{
    action: String,
    status: String,
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin'
    },
    adminName: String,
    reason: String,
    timestamp: {
      type: Date,
      default: Date.now
    }
  }]

}, {
  timestamps: true,
  optimisticConcurrency: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Index for faster queries
instituteDraftSchema.index({ owner: 1, status: 1 });
instituteDraftSchema.index({ lastSavedAt: -1 });

// Method to update last saved timestamp
instituteDraftSchema.methods.updateLastSaved = function() {
  this.lastSavedAt = new Date();
  return this.save();
};

// Method to calculate completion percentage
instituteDraftSchema.methods.calculateCompletion = function() {
  let completedSteps = 0;
  const totalSteps = 14;

  // Check each step for completion
  if (this.step1InstituteInfo?.instituteName) completedSteps++;
  if (this.step2Category?.primaryCategory) completedSteps++;
  if (this.step3LocationContact?.fullAddress) completedSteps++;
  if (this.step4Courses?.courses?.length > 0) completedSteps++;
  if (this.step5Batches?.batches?.length > 0) completedSteps++;
  if (this.step6LearningExperience) completedSteps++;
  if (this.step7Facilities?.facilities?.length > 0) completedSteps++;
  if (this.step8Faculty?.totalFaculty) completedSteps++;
  if (this.step9Fees?.totalPayableAmount || this.step9Fees?.courseFee) completedSteps++;
  if (this.step10Admission?.admissionType) completedSteps++;
  if (this.step11Career) completedSteps++;
  if (this.step12Results) completedSteps++;
  if (this.step13Gallery?.galleryPreviews?.length > 0 || this.step13Gallery?.website) completedSteps++;
  if (this.step14Verification?.ownerName && this.step14Verification?.designation) completedSteps++;

  this.completionPercentage = Math.round((completedSteps / totalSteps) * 100);
  return this.completionPercentage;
};

export default mongoose.model('InstituteDraft', instituteDraftSchema);
