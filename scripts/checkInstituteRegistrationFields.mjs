/**
 * Regression check for the institute registration fields added in the
 * Step 1 / 4 / 6 / 7 changes.
 *
 * Run: node scripts/checkInstituteRegistrationFields.mjs
 *
 * Walks a draft through the approval transform and onto the public
 * Institute document, so a field that the form collects but the transform
 * drops (or the model rejects) shows up here rather than as an empty
 * listing after an institute is approved.
 */
import { fileURLToPath, pathToFileURL } from "node:url";

/** Imports a module relative to this script's directory. */
const importHere = (relativePath) =>
  import(pathToFileURL(fileURLToPath(new URL(relativePath, import.meta.url))).href);

const { default: Institute } = await importHere("../src/models/Institute.js");
const { default: InstituteDraft } = await importHere("../src/models/InstituteDraft.js");
const { buildInstituteUpdateFromDraft } = await importHere(
  "../src/utils/instituteTransform.js"
);
const { mergeLearningExperience } = await importHere(
  "../src/controllers/instituteDraft.controller.js"
);
const { default: mongoose } = await importHere("../node_modules/mongoose/index.js");

let failed = false;

const check = (label, condition, detail) => {
  if (condition) {
    console.log(`PASS ${label}`);
  } else {
    failed = true;
    console.error(`FAIL ${label}${detail ? ` - ${detail}` : ""}`);
  }
};

/* ------------------------------------------------------------------ */
/* 1. The draft model keeps the new fields                             */
/* ------------------------------------------------------------------ */

const draft = new InstituteDraft({
  owner: new mongoose.Types.ObjectId(),
  step1InstituteInfo: {
    instituteName: "Test Academy",
    about: "A test institute",
    establishedYear: 2020,
    // Multiple types, including a free-form one.
    instituteType: ["Coaching Institute", "Training Center", "School"],
    ownerName: "Primary Owner",
    additionalOwners: [
      { name: "Second Owner", designation: "Director", phone: "9876543210" },
    ],
    branches: [
      {
        branchName: "Patna Branch",
        address: "12 Test Street",
        city: "Patna",
        area: "Boring Road",
        contactPhone: "9876543211",
        contactEmail: "patna@example.com",
      },
    ],
  },
  step7Facilities: {
    facilities: ["Wi-Fi", "Library"],
    safetySecurity: ["CCTV Surveillance", "Fire Extinguisher"],
  },
  step6LearningExperience: {
    liveClasses: true,
    mockTests: false,
    // A custom option the owner added to a group.
    peerMentoring: true,
    customFeatures: [{ group: "Support & Mentorship", key: "peerMentoring", label: "Peer Mentoring" }],
  },
});

const syncErr = draft.validateSync();
check("the draft model accepts the new step 1 / 6 / 7 fields", !syncErr,
  syncErr ? Object.keys(syncErr.errors).join(", ") : "");
check("instituteType is stored as an array",
  Array.isArray(draft.step1InstituteInfo.instituteType) &&
  draft.step1InstituteInfo.instituteType.length === 3);
check("the branch is stored", draft.step1InstituteInfo.branches?.length === 1);
check("the safety measures are stored", draft.step7Facilities.safetySecurity?.length === 2);

/* ------------------------------------------------------------------ */
/* 2. A legacy draft with a single-string instituteType still reads     */
/* ------------------------------------------------------------------ */

const legacyDraft = new InstituteDraft({
  owner: new mongoose.Types.ObjectId(),
  step1InstituteInfo: {
    instituteName: "Legacy Academy",
    establishedYear: 2019,
    instituteType: "Coaching Institute",
  },
});
check("a legacy single-string instituteType reads back as an array",
  Array.isArray(legacyDraft.step1InstituteInfo.instituteType) &&
  legacyDraft.step1InstituteInfo.instituteType.length === 1);

/* ------------------------------------------------------------------ */
/* 3. The transform carries the fields onto the public institute       */
/* ------------------------------------------------------------------ */

const { $set, $unset } = buildInstituteUpdateFromDraft(draft);

check("the transform sets instituteTypes",
  Array.isArray($set.instituteTypes) && $set.instituteTypes.length === 3,
  JSON.stringify($set.instituteTypes));
check("the transform sets ownerName", $set.ownerName === "Primary Owner");
check("the transform sets the co-owners",
  Array.isArray($set.additionalOwners) && $set.additionalOwners.length === 1);
check("the transform sets the branches",
  Array.isArray($set.branches) && $set.branches.length === 1 &&
  $set.branches[0].branchName === "Patna Branch");
check("the transform derives the branch count", $set.totalBranches === 1);
check("the transform sets the safety measures",
  Array.isArray($set.safetySecurity) && $set.safetySecurity.length === 2);
check("the transform sets the ticked learning features",
  $set.learningExperience?.liveClasses === true);
check("the transform leaves unticked features off",
  $set.learningExperience?.mockTests === undefined);
check("the transform sets a ticked custom learning feature",
  $set.learningExperience?.peerMentoring === true);
check("the transform keeps the custom feature labels",
  $set.customLearningFeatures?.[0]?.label === "Peer Mentoring");

// A legacy draft must still produce a usable instituteTypes array.
const legacySet = buildInstituteUpdateFromDraft(legacyDraft).$set;
check("a legacy single type becomes a one-element array",
  Array.isArray(legacySet.instituteTypes) && legacySet.instituteTypes.length === 1,
  JSON.stringify(legacySet.instituteTypes));

/* ------------------------------------------------------------------ */
/* 4. The public Institute model accepts everything the transform sets  */
/* ------------------------------------------------------------------ */
const institute = new Institute({
  name: $set.name,
  establishedYear: $set.establishedYear,
  instituteTypes: $set.instituteTypes,
  ownerName: $set.ownerName,
  additionalOwners: $set.additionalOwners,
  branches: $set.branches,
  totalBranches: $set.totalBranches,
  safetySecurity: $set.safetySecurity,
  learningExperience: $set.learningExperience,
  customLearningFeatures: $set.customLearningFeatures,
  facilityList: $set.facilityList,
  academicInfo: $set.academicInfo,
  transparency: $set.transparency,
  location: $set.location,
  createdBy: draft.owner,
});

const instErr = institute.validateSync();
check("the public Institute model accepts the transformed fields", !instErr,
  instErr ? JSON.stringify(Object.keys(instErr.errors)) : "");
check("the institute keeps the institute types",
  institute.instituteTypes?.length === 3);
check("the institute keeps the branches",
  institute.branches?.[0]?.branchName === "Patna Branch");
check("the institute keeps the safety measures",
  institute.safetySecurity?.length === 2);
check("the institute keeps the learning features",
  institute.learningExperience?.liveClasses === true);

/* ------------------------------------------------------------------ */
/* 5. The draft save path merges a custom feature correctly            */
/* ------------------------------------------------------------------ */

// Saving the draft again must keep the custom feature and its flag.
const saved = new InstituteDraft({
  owner: new mongoose.Types.ObjectId(),
  step6LearningExperience: {
    liveClasses: true,
    peerMentoring: true,
    customFeatures: [{ group: "Support & Mentorship", key: "peerMentoring", label: "Peer Mentoring" }],
  },
});

const merged = mergeLearningExperience(
  saved.step6LearningExperience,
  {
    liveClasses: true,
    peerMentoring: true,
    customFeatures: [{ group: "Support & Mentorship", key: "peerMentoring", label: "Peer Mentoring" }],
  }
);
check("re-saving the draft keeps the predefined flags", merged.liveClasses === true,
  JSON.stringify(merged));
check("re-saving the draft keeps the custom flag", merged.peerMentoring === true,
  JSON.stringify(merged));

// Removing the custom option must drop its flag too.
const afterRemoval = mergeLearningExperience(saved.step6LearningExperience, {
  liveClasses: true,
  customFeatures: [],
});
check("removing a custom option drops its flag",
  afterRemoval.peerMentoring === undefined,
  JSON.stringify(afterRemoval));
check("removing a custom option keeps the predefined flags",
  afterRemoval.liveClasses === true);

process.exit(failed ? 1 : 0);
