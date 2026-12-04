/**
 * Verifies the institute admin update path against a real MongoDB.
 *
 * The admin panel edits an institute with `PUT /admin/institutes/:id`,
 * which assigns the whole payload onto the document. The new fields
 * (institute types, owners, branches, safety measures) are arrays of
 * sub-documents, so this checks they survive the save - and that editing
 * one field does not wipe the others.
 *
 * Run: npm i -D mongodb-memory-server && node scripts/checkInstituteAdminUpdate.mjs
 *
 * mongodb-memory-server is not a dependency of this project (it downloads
 * a MongoDB binary, which would slow down every install), so this script
 * skips itself when the package is not present.
 */
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

let MongoMemoryServer;
try {
  ({ MongoMemoryServer } = await import("mongodb-memory-server"));
} catch {
  console.log(
    "SKIP: mongodb-memory-server is not installed.\n" +
      "      npm i -D mongodb-memory-server && node scripts/checkInstituteAdminUpdate.mjs"
  );
  process.exit(0);
}

const mongoose = require("mongoose");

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

const mongod = await MongoMemoryServer.create();
await mongoose.connect(mongod.getUri("etf-inst"));
await Institute.syncIndexes();

let failed = false;
const check = (label, condition, detail) => {
  if (condition) {
    console.log(`PASS ${label}`);
  } else {
    failed = true;
    console.error(`FAIL ${label}${detail ? ` - ${detail}` : ""}`);
  }
};

/* ---- 1. A draft becomes an institute ---- */

const draft = new InstituteDraft({
  owner: new mongoose.Types.ObjectId(),
  step1InstituteInfo: {
    instituteName: "Test Academy",
    about: "A test institute",
    establishedYear: 2020,
    instituteType: ["Coaching Institute", "School"],
    ownerName: "Primary Owner",
    additionalOwners: [{ name: "Second Owner", designation: "Director", phone: "9876543210" }],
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
  step7Facilities: { facilities: ["Wi-Fi"], safetySecurity: ["CCTV Surveillance", "Fire Extinguisher"] },
  step6LearningExperience: {
    liveClasses: true,
    peerMentoring: true,
    customFeatures: [{ group: "Support & Mentorship", key: "peerMentoring", label: "Peer Mentoring" }],
  },
});

const { $set } = buildInstituteUpdateFromDraft(draft);
const institute = await Institute.create({ ...$set, createdBy: draft.owner });

check("the institute is created with its types", institute.instituteTypes?.length === 2);
check("the institute is created with its owner", institute.ownerName === "Primary Owner");
check("the institute is created with its co-owners",
  institute.additionalOwners?.length === 1 &&
  institute.additionalOwners[0].name === "Second Owner");
check("the institute is created with its branches",
  institute.branches?.length === 1 &&
  institute.branches[0].branchName === "Patna Branch");
check("the institute is created with its safety measures",
  institute.safetySecurity?.length === 2);
check("the institute is created with its learning features",
  institute.learningExperience?.liveClasses === true &&
  institute.learningExperience?.peerMentoring === true);
check("the institute is created with the custom feature labels",
  institute.customLearningFeatures?.[0]?.label === "Peer Mentoring");

/* ---- 2. The admin update path ---- */

// This mirrors updateInstituteService: deep-merge the nested objects,
// then assign the remaining top-level fields.
const adminPayload = {
  name: institute.name,
  establishedYear: institute.establishedYear,
  directorName: 'Head "quoted" & <b>bold</b>',
  about: institute.about,
  totalBranches: institute.totalBranches,
  instituteTypes: institute.instituteTypes,
  ownerName: institute.ownerName,
  additionalOwners: institute.additionalOwners.map((o) => o.toObject()),
  branches: institute.branches.map((b) => b.toObject()),
  safetySecurity: institute.safetySecurity,
};

const nestedFields = ['location', 'facilities', 'academicInfo', 'transparency'];
for (const field of nestedFields) {
  if (adminPayload[field] && typeof adminPayload[field] === 'object') {
    const current = institute[field]
      ? (institute[field].toObject ? institute[field].toObject() : institute[field])
      : {};
    institute[field] = { ...current, ...adminPayload[field] };
    delete adminPayload[field];
  }
}
Object.assign(institute, adminPayload);
await institute.save();

const reread = await Institute.findById(institute._id);
check("the admin update keeps the institute types", reread.instituteTypes?.length === 2);
check("the admin update keeps the co-owners",
  reread.additionalOwners?.length === 1 &&
  reread.additionalOwners[0].name === "Second Owner");
check("the admin update keeps the branches",
  reread.branches?.length === 1 &&
  reread.branches[0].branchName === "Patna Branch");
check("the admin update keeps the safety measures", reread.safetySecurity?.length === 2);
check("the admin update keeps the learning features",
  reread.learningExperience?.liveClasses === true);
check("the admin update stores a director name with special characters",
  reread.directorName === 'Head "quoted" & <b>bold</b>', reread.directorName);

/* ---- 3. A branch can be added and removed by the admin ---- */

const branches = reread.branches.map((b) => b.toObject());
branches.push({
  branchName: "Gaya Branch",
  address: "9 Station Road",
  city: "Gaya",
  area: "",
  contactPhone: "",
  contactEmail: "",
});
reread.branches = branches;
await reread.save();

const afterAdd = await Institute.findById(institute._id);
check("a branch added by the admin is saved", afterAdd.branches?.length === 2);

afterAdd.branches = afterAdd.branches.filter((b) => b.branchName !== "Gaya Branch");
await afterAdd.save();
const afterRemove = await Institute.findById(institute._id);
check("a branch removed by the admin is gone", afterRemove.branches?.length === 1);

/* ---- 4. The draft save path keeps custom learning features ---- */

const savedDraft = new InstituteDraft({
  owner: draft.owner,
  step6LearningExperience: {
    liveClasses: true,
    peerMentoring: true,
    customFeatures: [{ group: "Support & Mentorship", key: "peerMentoring", label: "Peer Mentoring" }],
  },
});
await savedDraft.save();

const reloaded = await InstituteDraft.findById(savedDraft._id);
const merged = mergeLearningExperience(reloaded.step6LearningExperience, {
  liveClasses: true,
  peerMentoring: true,
  customFeatures: [{ group: "Support & Mentorship", key: "peerMentoring", label: "Peer Mentoring" }],
});
check("a reloaded draft keeps the custom feature flag", merged.peerMentoring === true,
  JSON.stringify(merged));
check("a reloaded draft keeps the predefined flag", merged.liveClasses === true);

await mongoose.disconnect();
await mongod.stop();
process.exit(failed ? 1 : 0);
