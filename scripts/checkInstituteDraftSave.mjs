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

const clientSrc = await import("node:fs").then((fs) =>
  fs.readFileSync(
    fileURLToPath(
      new URL(
        "../../easytofindedu-web/src/pages/InstituteRegistrationNew.tsx",
        import.meta.url
      )
    ),
    "utf8"
  )
);

// The client builds its draft payload. The API reads fixed names
// (step5Batches, step6LearningExperience, ...) that do not follow the
// step numbers, so the client must map each step to the right name.
const mappingMatch = clientSrc.match(
  /STEP_FIELD_NAMES[^=]*=\s*\{([\s\S]*?)\n\};/
);
check(
  "the client declares a step -> API field mapping",
  !!mappingMatch,
  "no STEP_FIELD_NAMES mapping found in InstituteRegistrationNew.tsx"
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

  const wrongName = entries.filter(([, name]) => !API_FIELDS.includes(name));
  check(
    "every name in the mapping is one the API reads",
    wrongName.length === 0,
    wrongName.map(([, name]) => name).join(", ")
  );

  const duplicates = entries
    .map(([, name]) => name)
    .filter((name, i, all) => all.indexOf(name) !== i);
  check(
    "no two steps share a field name",
    duplicates.length === 0,
    duplicates.join(", ")
  );

  // The client's own step order (the components it renders) has to match
  // the mapping, or a step's data lands under another step's name.
  const stepComponents = [...clientSrc.matchAll(/case (\d+): return <(\w+)/g)].map((m) => [
    Number(m[1]),
    m[2],
  ]);
  const EXPECTED = {
    1: "Step1InstituteInfo",
    2: "Step2Category",
    3: "Step3LocationContact",
    4: "Step4Courses",
    5: "Step5Batches",
    6: "Step6LearningExperience",
    7: "Step7Facilities",
    8: "Step8Faculty",
    9: "Step9FeesScholarships",
    10: "Step10Admission",
    11: "Step11Career",
    12: "Step12Results",
    13: "Step13Gallery",
    14: "Step14Verification",
  };
  const mismatchedSteps = stepComponents.filter(
    ([step, component]) => EXPECTED[step] && EXPECTED[step] !== component
  );
  check(
    "the client renders the step components in the expected order",
    mismatchedSteps.length === 0,
    mismatchedSteps.map(([s, c]) => `step ${s} -> ${c}`).join(", ")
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
