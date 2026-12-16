import { generateListingCopy } from './aiPet.service.js';

export function listingFacts(kind, data) {
  if (kind === 'hostel') {
    return {
      location: data.address?.city,
      area: data.address?.area,
      type: data.hostel_type,
      roomTypes: (data.rooms || []).map(room => room.room_type || room.type),
      mealTypes: (data.meal_plans || []).map(plan => plan.meal_type || plan.type),
      facilities: Object.keys(data).filter(key => /amenities|security|cleaning|utilities/.test(key))
        .map(key => [key, data[key]]),
    };
  }
  if (kind === 'institute') {
    return {
      location: data.step3LocationContact?.city,
      type: data.step1InstituteInfo?.instituteType,
      category: data.step2Category?.primaryCategory,
      courses: (data.step4Courses?.courses || []).map(({ courseName, name, mode, duration }) => ({ name: courseName || name, mode, duration })),
      batchModes: (data.step5Batches?.batches || []).map(batch => batch.mode).filter(Boolean),
      learningFeatures: Object.keys(data.step6LearningExperience?.toObject?.() ?? data.step6LearningExperience ?? {})
        .filter(key => data.step6LearningExperience?.[key] === true),
      facultyCount: data.step8Faculty?.totalFaculty,
      placementAssistance: data.step11Career?.placementAssistance,
      facilities: data.step7Facilities?.facilities,
    };
  }
  return {
    location: data.step2Location?.city,
    type: data.step1BasicInfo?.institutionType,
    ownership: data.step1BasicInfo?.ownershipType,
    university: data.step3Affiliation?.affiliatedUniversity,
    courses: (data.step4Courses?.courses || []).map(({ courseName, name, duration, degreeType }) => ({ name: courseName || name, duration, degreeType })),
    facilities: data.step6Facilities,
    hostelAvailable: data.step7Hostel?.isAvailable,
    placementAssistance: data.step8Placements?.placementAssistance,
    internships: data.step8Placements?.internshipOpportunities,
    scholarshipCount: data.step9Scholarships?.scholarships?.length,
  };
}

function safeFacts(value, depth = 0) {
  if (depth > 4 || value == null) return undefined;
  if (typeof value === 'string') {
    return value.replace(/https?:\/\/\S+|\b\S+@\S+|\+?\d[\d .()-]{7,}\d|\b[A-Z]{5}\d{4}[A-Z]\b/gi, '').trim().slice(0, 100) || undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 12).map(item => safeFacts(item, depth + 1)).filter(item => item != null);
  const record = value.toObject?.() ?? value;
  return Object.fromEntries(Object.entries(record).filter(([key]) =>
    !/phone|mail|address|owner|contact|proof|document|file|url|preview|^_/i.test(key)
  ).map(([key, item]) => [key, safeFacts(item, depth + 1)]));
}

export async function generateListingDescription(kind, data) {
  const facts = safeFacts(listingFacts(kind, data));
  try {
    const text = await generateListingCopy(kind, facts);
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean && clean.length <= 400 && !/@|https?:|\+?\d[\d .()-]{7,}\d/.test(clean)) return clean;
  } catch (error) {
    console.warn('[listing-description] AI unavailable for', kind, error.status ?? error.name);
  }
  const place = typeof facts.location === 'string' ? ` in ${facts.location}` : '';
  const courses = Array.isArray(facts.courses) ? facts.courses.map(course => course.name).filter(Boolean).slice(0, 3) : [];
  const offering = courses.length ? ` Courses include ${courses.join(', ')}.` : '';
  return kind === 'hostel'
    ? `Student accommodation${place}. Explore the available rooms and facilities in the listing.`
    : `${kind === 'college' ? 'College' : 'Institute'}${place}.${offering}`;
}
