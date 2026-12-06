const starterDescriptions = new Map([
  ['btech', 'A Bachelor of Technology is an undergraduate engineering degree. Students develop a foundation in mathematics, science, and engineering, then study subjects in their chosen branch through coursework, laboratory work, and projects.'],
  ['be', 'A Bachelor of Engineering is an undergraduate degree focused on applying mathematics, science, and engineering principles to practical problems. Branch-specific subjects, laboratory work, and design projects develop technical skills.'],
  ['bcom', 'A Bachelor of Commerce is an undergraduate degree that introduces accounting, business, economics, and finance. Students learn how organizations manage money and operations and can build a foundation for further study or roles in commerce.'],
  ['bba', 'A Bachelor of Business Administration introduces core business areas such as management, marketing, finance, and operations. Students learn how organizations make decisions and apply business concepts through assignments, case studies, and projects.'],
  ['bca', 'A Bachelor of Computer Applications introduces programming, databases, computer networks, and software development. Students practice building and testing applications and learn the foundations needed for further computing study.'],
  ['mba', 'A Master of Business Administration develops skills in management, strategy, finance, marketing, and operations. Students apply these ideas to business decisions through case studies, projects, and work in their chosen specialization.'],
  ['mca', 'A Master of Computer Applications develops advanced knowledge of software design, programming, databases, and computing systems. The degree typically emphasizes applying these concepts through practical work and projects.'],
  ['mbbs', 'The Bachelor of Medicine and Bachelor of Surgery is an undergraduate medical degree. It combines foundational medical sciences with clinical learning, where students study disease, diagnosis, treatment, and patient care under supervision.'],
  ['bsc', 'A Bachelor of Science develops a grounding in scientific principles, quantitative reasoning, and methods of investigation. Coursework and practical work vary by the science discipline selected.'],
  ['ba', 'A Bachelor of Arts develops skills in reading, critical analysis, writing, and research. Students explore subjects in the humanities or social sciences, with the exact curriculum shaped by the selected discipline.'],
]);

export function getStandardDescription(course) {
  const name = course?.courseName?.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, '');
  return course?.standardDescription?.trim() || starterDescriptions.get(name) || '';
}
