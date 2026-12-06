export const cashbackStatuses = ['received', 'under_review', 'approved', 'paid', 'not_eligible'];

export const cashbackLimits = { institute: 17000, hostel: 4000 };

export function cashbackSummary(lead) {
  const summary = { institute: lead.cashback?.institute ?? { status: 'received' } };
  if (lead.hostelInterest || lead.cashback?.hostel) {
    summary.hostel = lead.cashback?.hostel ?? { status: 'received' };
  }
  return summary;
}
