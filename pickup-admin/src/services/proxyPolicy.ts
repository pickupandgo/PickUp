const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const bankUuid = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const bankAccount = 'admin/bank-accounts/' + bankUuid;
export const bankAccountStatusLabels = {
  PENDING_VERIFICATION: 'Pending verification',
  VERIFIED: 'Approved',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
} as const;

const readRoutes = [
  /^admin\/session$/,
  /^admin\/pricing-versions\/current$/,
  /^admin\/bank-accounts$/,
  new RegExp('^' + bankAccount + '$', 'i'),
  /^admin\/payout-batches$/,
  new RegExp('^admin/payout-batches/' + bankUuid + '$', 'i'),
  /^admin\/onboarding\/drivers$/,
  new RegExp('^admin/onboarding/drivers/' + uuid + '$', 'i'),
  new RegExp('^admin/onboarding/drivers/' + uuid + '/deletion$', 'i'),
  new RegExp('^admin/onboarding/documents/(KYC|VEHICLE)/' + uuid + '/download$', 'i'),
];
const writeRoutes = [
  new RegExp('^admin/onboarding/documents/(KYC|VEHICLE)/' + uuid + '/review$', 'i'),
  new RegExp('^admin/onboarding/kyc/' + uuid + '/(review|verify)$', 'i'),
  new RegExp('^admin/onboarding/vehicles/' + uuid + '/review$', 'i'),
  new RegExp('^admin/onboarding/drivers/' + uuid + '/decision$', 'i'),
];
const financeReviewRoutes = [
  new RegExp('^' + bankAccount + '/(approve|reject|validations)$', 'i'),
  new RegExp('^' + bankAccount + '/validations/' + bankUuid + '/refresh$', 'i'),
  new RegExp('^admin/payouts/' + bankUuid + '/refresh-status$', 'i'),
];
const writeDeletionRoute = new RegExp('^admin/onboarding/drivers/' + uuid + '/deletion(/fulfill)?$', 'i');
export function allowedProxyRoute(method: string, path: string) {
  const routes = { GET: readRoutes, PATCH: writeRoutes, POST: [...financeReviewRoutes, writeDeletionRoute] };
  return Object.hasOwn(routes, method) && routes[method as keyof typeof routes].some(rule => rule.test(path));
}

export function allowedProxyQuery(path: string, query: URLSearchParams) {
  if (path === 'admin/pricing-versions/current') return query.size === 0;
  if (path === 'admin/bank-accounts') {
    const status = query.get('status');
    return query.size === 0 || (query.size === 1 && status !== null && Object.hasOwn(bankAccountStatusLabels, status));
  }
  if (path.toLowerCase().startsWith('admin/bank-accounts/')) return query.size === 0;
  if (/^admin\/(payout-batches|payouts)(\/|$)/i.test(path)) return query.size === 0;
  if (writeDeletionRoute.test(path)) return query.size === 0;
  return [...query.keys()].every(key => ['limit', 'approvalStatus'].includes(key));
}
