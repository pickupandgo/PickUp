const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const readRoutes = [
  /^admin\/session$/,
  /^admin\/onboarding\/drivers$/,
  new RegExp('^admin/onboarding/drivers/' + uuid + '$', 'i'),
  new RegExp('^admin/onboarding/documents/(KYC|VEHICLE)/' + uuid + '/download$', 'i'),
];
const writeRoutes = [
  new RegExp('^admin/onboarding/documents/(KYC|VEHICLE)/' + uuid + '/review$', 'i'),
  new RegExp('^admin/onboarding/kyc/' + uuid + '/(review|verify)$', 'i'),
  new RegExp('^admin/onboarding/vehicles/' + uuid + '/review$', 'i'),
  new RegExp('^admin/onboarding/drivers/' + uuid + '/decision$', 'i'),
];
export function allowedProxyRoute(method: string, path: string) {
  return (method === 'GET' ? readRoutes : method === 'PATCH' ? writeRoutes : []).some(rule => rule.test(path));
}
