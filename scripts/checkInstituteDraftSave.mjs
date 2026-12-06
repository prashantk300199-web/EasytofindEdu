/**
 * Regression check for the institute draft save path.
 *
 * Run: node scripts/checkInstituteDraftSave.mjs
 *
 * Two things can silently drop a step's data on the way to the server:
 *
 * 1. The client sends the step under the wrong field name. The API
 *    reads fixed names (step5Batches, step6LearningExperience, ...), so
 *    a mismatched name means the step is simply ignored.
 * 2. The server merges the incoming step onto the saved one. If the
 *    saved step is a Mongoose subdocument, spreading it yields its
 *    internals rather than its data, so the merge starts from scratch.
 *
 * This exercises both.
 */
import { fileURLToPath, pathToFileURL } from "node:url";

const importHere = (relativePath) =>
  import(pathToFileURL(fileURLToPath(new URL(relativePath, import.meta.url))).href);

const { default: InstituteDraft } = await importHere("../src/models/InstituteDraft.js");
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
/* 1. The field names the API reads                                    */
/* ------------------------------------------------------------------ */

const API_FIELDS = [
  "step1InstituteInfo",
  "step2Category",
  "step3LocationContact",
  "step4Courses",
  "step5Batches",
  "step6LearningExperience",
  "step7Facilities",
  "step8Faculty",
  "step9Fees",
  "step10Admission",
  "step11Career",
  "step12Results",
  "step13Gallery",
  "step14Verification",
];

// Read the field names the controller destructures from the request body.
const controllerSrc = await import("node:fs").then((fs) =>
  fs.readFileSync(
    fileURLToPath(new URL("../src/controllers/instituteDraft.controller.js", import.meta.url)),
    "utf8"
  )
);
const destructured = [
  ...controllerSrc.matchAll(/^\s*(step\d+\w+),?\s*$/gm),
].map((m) => m[1]);
check(
  "the controller reads every step field",
  API_FIELDS.every((f) => destructured.includes(f)),
  `missing: ${API_FIELDS.filter((f) => !destructured.includes(f)).join(", ")}`
);

/* ------------------------------------------------------------------ */
/* 2. The client sends every step under the name the API reads         */
/* ------------------------------------------------------------------ */

// The client builds its draft payload. The API reads fixed names
// (step5Batches, step6LearningExperience, ...) that do not follow the
// step numbers, so the client must map each step to the right name.
//
// InstituteRegistration.tsx is the page the /institute-owner/register
// route renders. (InstituteRegistrationNew.tsx is a newer copy of the
// same flow that nothing imports - it is not routed.)
const clientSrc = await import("node:fs").then((fs) =>
  fs.readFileSync(
    fileURLToPath(
      new URL(
        "../../easytofindedu-web/src/pages/InstituteRegistration.tsx",
        import.meta.url
      )
    ),
    "utf8"
  )
);

// The live page builds its key as `step${step}${getStepFieldName(step)}`.
const mappingMatch = clientSrc.match(
  /getStepFieldName[\s\S]*?const fieldNames[^=]*=\s*\{([\s\S]*?)\n\s*\};/
);
check(
  "the client declares a step -> API field mapping",
  !!mappingMatch,
  "no getStepFieldName mapping found in InstituteRegistration.tsx"
);

if (mappingMatch) {
  const entries = [...mappingMatch[1].matchAll(/(\d+):\s*'(\w+)'/g)].map((m) => [
    Number(m[1]),
    m[2],
  ]);

  check(
    "the mapping covers every step",
    entries.length === API_FIELDS.length,
    `covers ${entries.length} of ${API_FIELDS.length}`
  );

  // The client builds the key as `step${step}${suffix}`, so it only
  // reaches the API's field name when the suffix matches.
  const wrongName = entries.filter(([step, suffix]) => {
    const wanted = API_FIELDS.find((f) => f.startsWith(`step${step}`));
    return !wanted || wanted !== `step${step}${suffix}`;
  });
  check(
    "every step maps to the field name the API reads",
    wrongName.length === 0,
    wrongName.map(([s, n]) => `step ${s} -> ${n}`).join(", ")
  );

  const duplicates = entries
    .map(([, name]) => name)
    .filter((name, i, all) => all.indexOf(name) !== i);
  check(
    "no two steps share a field name",
    duplicates.length === 0,
    duplicates.join(", ")
  );
}

/* ------------------------------------------------------------------ */
/* 3. The merge keeps the fields already saved                         */
/* ------------------------------------------------------------------ */

let MongoMemoryServer;
try {
  ({ MongoMemoryServer } = await import("mongodb-memory-server"));
} catch {
  console.log(
    "SKIP: the database part needs mongodb-memory-server.\n" +
      "      npm i -D mongodb-memory-server && node scripts/checkInstituteDraftSave.mjs"
  );
  process.exit(failed ? 1 : 0);
}

const mongod = await MongoMemoryServer.create();
await mongoose.connect(mongod.getUri("etf-draft"));

const draft = new InstituteDraft({
  owner: new mongoose.Types.ObjectId(),
  step1InstituteInfo: {
    instituteName: "Test Academy",
    instituteType: ["Coaching Institute"],
    ownerName: "Primary Owner",
  },
});
await draft.save();

// This is how the controller merges an incoming step onto the saved one.
const saved = await InstituteDraft.findById(draft._id);
const mergedStep1 = { ...saved.step1InstituteInfo, ...{ ownerName: "Updated Owner" } };

check(
  "merging step 1 keeps the fields that were not re-sent",
  mergedStep1.instituteName === "Test Academy" &&
    mergedStep1.instituteType?.[0] === "Coaching Institute",
  JSON.stringify(mergedStep1)
);
check(
  "merging step 1 applies the field that was re-sent",
  mergedStep1.ownerName === "Updated Owner"
);

/* ------------------------------------------------------------------ */
/* 4. The live flow saves one step at a time                            */
/* ------------------------------------------------------------------ */

// The live page posts a single step per request. The controller merges
// that step onto the saved draft and leaves the other steps alone, so
// saving step 6 must not disturb step 1 or step 7.
const { mergeLearningExperience: mergeStep6 } = await importHere(
  "../src/controllers/instituteDraft.controller.js"
);

const oneStepAtATime = new InstituteDraft({
  owner: new mongoose.Types.ObjectId(),
  step7Facilities: { facilities: ["Wi-Fi"], safetySecurity: ["CCTV Surveillance"] },
});
await oneStepAtATime.save();

// Step 1 arrives. The live page sends the whole step, so the types come
// in with it - and they have to survive the later steps.
const afterStep1 = await InstituteDraft.findById(oneStepAtATime._id);
afterStep1.step1InstituteInfo = {
  ...afterStep1.step1InstituteInfo,
  instituteName: "Test Academy",
  instituteType: ["Coaching Institute", "School"],
  ownerName: "Updated Owner",
};
await afterStep1.save();

// Step 6 arrives.
const afterStep6 = await InstituteDraft.findById(oneStepAtATime._id);
afterStep6.step6LearningExperience = mergeStep6(afterStep6.step6LearningExperience, {
  liveClasses: true,
  peerMentoring: true,
  customFeatures: [
    { group: "Support & Mentorship", key: "peerMentoring", label: "Peer Mentoring" },
  ],
});
await afterStep6.save();

// Step 7 arrives.
const afterStep7 = await InstituteDraft.findById(oneStepAtATime._id);
afterStep7.step7Facilities = {
  ...afterStep7.step7Facilities,
  safetySecurity: ["CCTV Surveillance", "Fire Extinguisher"],
};
await afterStep7.save();

const final = await InstituteDraft.findById(oneStepAtATime._id);
check(
  "saving step 6 keeps step 1",
  final.step1InstituteInfo?.ownerName === "Updated Owner",
  JSON.stringify(final.step1InstituteInfo)
);
check(
  "saving step 7 keeps step 6's custom feature",
  final.step6LearningExperience?.peerMentoring === true,
  JSON.stringify(final.step6LearningExperience)
);
check(
  "saving step 7 keeps its own earlier fields",
  final.step7Facilities?.facilities?.[0] === "Wi-Fi" &&
    final.step7Facilities?.safetySecurity?.length === 2,
  JSON.stringify(final.step7Facilities)
);
check(
  "saving step 6 keeps step 1's institute types",
  final.step1InstituteInfo?.instituteType?.length === 2 &&
    final.step1InstituteInfo.instituteType[0] === "Coaching Institute" &&
    final.step1InstituteInfo.instituteType[1] === "School",
  JSON.stringify(final.step1InstituteInfo)
);

// Step 6 holds a custom learning feature. Spreading a Mongoose
// subdocument yields its internals, not the data - so the merge must be
// done on a plain object.
const saved6 = await InstituteDraft.findById(draft._id);
saved6.step6LearningExperience = {
  liveClasses: true,
  peerMentoring: true,
  customFeatures: [
    { group: "Support & Mentorship", key: "peerMentoring", label: "Peer Mentoring" },
  ],
};
await saved6.save();

const reloaded = await InstituteDraft.findById(draft._id);
const rawSpread = { ...reloaded.step6LearningExperience };
check(
  "spreading the step 6 subdocument does NOT yield its data (so the merge must normalise it first)",
  rawSpread.liveClasses !== true,
  JSON.stringify(rawSpread)
);

const normalised = {
  ...(typeof reloaded.step6LearningExperience.toObject === "function"
    ? reloaded.step6LearningExperience.toObject()
    : reloaded.step6LearningExperience),
};
check(
  "normalising the step 6 subdocument to a plain object yields its data",
  normalised.liveClasses === true && normalised.peerMentoring === true,
  JSON.stringify(normalised)
);

await mongoose.disconnect();
await mongod.stop();

process.exit(failed ? 1 : 0);
