const publicCourseFields = ['courseId', 'courseName', 'category', 'duration', 'mode', 'eligibility', 'description'];

export function normalizeOfferPhone(value) {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/[\s()+-]/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return '+91' + digits;
  if (/^91[6-9]\d{9}$/.test(digits)) return '+' + digits;
  return null;
}

export function hideInstituteOfferDetails(record) {
  const result = record.toObject?.() ?? { ...record };
  const {
    websiteUrl, contact, phone, email, alternatePhone, whatsapp, contactPhone, contactEmail,
    feeIncludesGst, courseFees, createdBy, branches, additionalOwners, transparency,
    feeStructures, batchStartDate, startDate, offerContact, offerBatches, ...publicFields
  } = result;
  if (Array.isArray(courseFees)) {
    publicFields.courseFees = courseFees.map(course => Object.fromEntries(
      publicCourseFields.filter(key => course[key] != null).map(key => [key, course[key]])
    ));
  }
  if (branches) publicFields.branches = branches.map(({ branchName, address, city, area }) => ({ branchName, address, city, area }));
  if (additionalOwners) publicFields.additionalOwners = additionalOwners.map(({ name, designation }) => ({ name, designation }));
  if (transparency) {
    const { feeClarity, refundPolicy, termsAndConditions, ...publicPolicies } = transparency;
    publicFields.transparency = publicPolicies;
  }
  if (Array.isArray(publicFields.batches)) {
    publicFields.batches = publicFields.batches.map(({ batchName, courseName, timing }) => ({ batchName, courseName, timing }));
  }
  return { ...publicFields, offerUnlockRequired: true };
}
