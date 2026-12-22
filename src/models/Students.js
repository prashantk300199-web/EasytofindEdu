import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const STUDENT_STATUS = {
  PENDING: "pending",
  VERIFIED: "verified",
  BLOCKED: "blocked",
};

const studentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      required: false,  // Not required for Google sign-ups
      trim: true,
      maxlength: 15,
      default: '',
    },
    password: {
      type: String,
      required: false,  // Password not required - optional for Google OAuth users
      validate: {
        validator: function(v) {
          // Skip validation if no password provided (Google OAuth users)
          if (!v) return true;
          return v.length >= 6;
        },
        message: 'Password must be at least 6 characters long'
      },
      select: false,
    },
    googleId: {
      type: String,
      sparse: true,
      unique: true,
    },
    authProvider: {
      type: String,
      enum: ['local', 'google'],
      default: 'local',
    },
    gender: {
      type: String,
      enum: ["male", "female", "other", ""],
      default: "",
    },
    lastQualification: {
      type: String,
      trim: true,
      default: "",
      // e.g. "class_10th", "class_12th", "bachelor", "master"
      index: true, // Index for career guidance queries
    },
    status: {
      type: String,
      enum: Object.values(STUDENT_STATUS),
      default: STUDENT_STATUS.PENDING,
    },

    // Profile
    profilePhoto: {
      url: { type: String, default: "" },
      publicId: { type: String, default: "" },
    },
    dateOfBirth: {
      type: Date,
    },
    bio: {
      type: String,
      default: "",
      maxlength: 500,
    },

    // Address
    address: {
      line1: { type: String, default: "" },
      line2: { type: String, default: "" },
      city: { type: String, default: "" },
      state: { type: String, default: "" },
      pincode: { type: String, default: "" },
      country: { type: String, default: "India" },
    },

    // Wallet system
    wallet: {
      coins: {
        type: Number,
        default: 0,
      },
      transactions: [{
        type: {
          type: String,
          enum: ['credit', 'debit'],
        },
        amount: Number,
        description: String,
        timestamp: {
          type: Date,
          default: Date.now,
        },
      }],
    },

    // Referral system
    referralCode: {
      type: String,
      unique: true,
      sparse: true,
    },
    referredBy: {
      type: String,
      default: '',
    },
    referralRewardsGiven: {
      type: Boolean,
      default: false,
    },

    // Academic background
    academicDetails: {
      schoolName: { type: String, default: "" },
      boardOrUniversity: { type: String, default: "" },
      passingYear: { type: String, default: "" },
      percentage: { type: String, default: "" },
    },

    // Interests / preferred subjects
    preferredSubjects: [{ type: String, trim: true }],

    // Enrolled batches (reference)
    enrolledBatches: [
      { type: mongoose.Schema.Types.ObjectId, ref: "Batch" },
    ],

    // ============= CAREER GUIDANCE MODULE (NON-BREAKING) =============
    // All career guidance fields grouped under this object
    // Existing code unaffected - backward compatible
    careerGuidance: {
      answers: {type:mongoose.Schema.Types.Mixed,select:false},
      profileCompletionPercentage:Number,
      recommendedNodes:[{nodeId:mongoose.Schema.Types.ObjectId,matchScore:Number,generatedAt:Date}],
      lastRecommendationGeneratedAt:Date,
      // Profile reference
      profileId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "StudentCareerProfile",
        default: null,
      },

      // Stream selection (PCM, PCB, Commerce, Arts, etc)
      stream: {
        type: String,
        default: "",
        index: true,
      },

      // Preferences from questionnaire
      preferences: {
        relocationWilling: {
          type: String,
          enum: ["yes", "no", "maybe", ""],
          default: "",
        },
        preferredCities: [String],
        financialCapacity: {
          type: String,
          enum: ["low", "lower_middle", "middle", "upper_middle", "high", ""],
          default: "",
        },
        budget: {
          // Display string from the UI (e.g. "₹1 Lakh – ₹5 Lakh").
          // financialCapacity is the coarse enum version; budget keeps the
          // human label so the AI can mention it back if helpful.
          type: String,
          default: "",
        },
        timeframe: {
          type: String,
          enum: ["immediate", "short_term", "medium_term", "long_term", ""],
          default: "",
        },
        careerGoal: {
          type: String,
          default: "",
        },
        expertiseSubject: {
          type: String,
          default: "",
        },
        // Multi-value interests selected in the career-guidance wizard
        // ("Technology & Programming", "Healthcare & Medicine", ...).
        // Distinct from expertiseSubject which is the single strongest
        // subject from academicDetails.
        interests: [{ type: String, trim: true }],
        skills: [{ type: String, trim: true }],
        workStyle: { type: String, default: "" },
        workEnvironment: { type: String, default: "" },
        priorities: [{ type: String, trim: true }],
        hostelNeeded: { type: String, default: "" },
        scholarshipLoan: { type: String, default: "" },
      },

      // Saved paths & tracking
      savedPaths: [
        {
          nodeId: mongoose.Schema.Types.ObjectId,
          savedAt: Date,
          notes:String,
          status: {
            type: String,
            enum: ["interested", "exploring", "decided", "pursuing"],
          },
        },
      ],

      // Questionnaire completion status
      questionnaireCompletedAt: Date,
      isQuestionnaireCompleted: {
        type: Boolean,
        default: false,
      },

      // Last activity in career guidance module
      lastActivityAt: Date,
    },
    wishlist: [
      { type: mongoose.Schema.Types.ObjectId, ref: "Hostel" },
    ],
  },
  { timestamps: true }
);

// Hash password before save
studentSchema.pre("save", async function (next) {
  // Skip password hashing for Google OAuth users
  if (!this.password || !this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

// Compare password
studentSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

// Strip password from JSON responses
studentSchema.methods.toJSON = function () {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

const Student = mongoose.model("Student", studentSchema);
export default Student;