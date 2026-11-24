// Presentation only. Never clears evidence, approves an incident, or enables a grant.
export function reviewNeedsAttention(entry, order) {
  if (entry.state === 'reviewed') return false;
  if (!order.testCreditedAt || entry.code !== 'observation') return true;
  if (!Array.isArray(order.observation?.issues)) return true;
  if (order.observation?.status !== 'Paid' || order.observation.issues.length !== 0) return true;
  return !expectedProgress(entry.facts);
}

function expectedProgress(facts) {
  if (!facts || !Array.isArray(facts.issues) || facts.issues.length === 0) return false;
  const allowed = progressIssues(facts.status);
  return facts.issues.every(issue => allowed.includes(issue));
}

function progressIssues(status) {
  if (status === 'Pending') return ['non_exact_paid_status', 'non_exact_paid_amount', 'unconfirmed'];
  if (status === 'Paid') return ['awaiting_independent_paid_recheck'];
  return [];
}
