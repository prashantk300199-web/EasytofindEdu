import mongoose from "mongoose";

const inquirySchema = new mongoose.Schema(
  {
    source: {type:String,enum:['general','institute-fees'],default:'general'},
    student: {type:mongoose.Schema.Types.ObjectId,ref:'Student'},
    institute: {type:mongoose.Schema.Types.ObjectId,ref:'Institute'},
    instituteName: String,
    email: String,
    fullName: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
    },
    contactNumber: {
      type: String,
      required: function() { return this.source !== "institute-fees" },
      trim: true,
    },
    lookingFor: {
      type: String,
      required: [true, "Looking For is required"],
      enum: ["Hostel", "Institute", "College"],
    },
    
    // Conditional fields (optional in schema level, validated in logic if needed)
    // Hostel
    budget: String,
    bedType: String,
    area: String,
    state: String,
    
    // Institute
    courseType: String,
    otherSkill: String,
    
    // College
    stream: String,

    status: {
      type: String,
      enum: ["pending", "contacted", "closed"],
      default: "pending",
    },
    adminNote: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

const Inquiry = mongoose.model("Inquiry", inquirySchema);
export default Inquiry;
