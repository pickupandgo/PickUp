import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient, ApiError } from '../src/services/apiTransport';
import { allowedProxyQuery, allowedProxyRoute } from '../src/services/proxyPolicy';
import { approvalBlockers, canVerifyKyc, cleanEvidence, latestEvidence, requiredEvidenceVerified } from '../src/services/reviewRules';
import type { DriverDetails, Evidence } from '../src/types/onboarding';

function session() {
  const refreshes: (boolean | undefined)[] = [];
  let invalidations = 0;
  return { refreshes, get invalidations() { return invalidations; },
    async getToken(force?: boolean) { refreshes.push(force); return force ? 'refreshed.fixture.token' : 'fixture.token'; },
    async invalidate() { invalidations++; } };
}
const ok = (value: unknown) => Response.json(value);
test('current Firebase token attached, no caching or cookies', async () => {
  const auth = session();
  const client = createApiClient(auth, async (url, options) => {
    assert.equal(url, '/api/backend/admin/session');
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer fixture.token');
    assert.equal(options?.cache, 'no-store'); assert.equal(options?.credentials, 'omit');
    return ok({ role: 'ADMIN' });
  });
  assert.deepEqual(await client('/admin/session'), { role: 'ADMIN' });
});
test('GET 401 refreshes exactly once', async () => {
  const auth = session(); let calls = 0;
  const client = createApiClient(auth, async () => ++calls === 1 ? new Response('', { status: 401 }) : ok({}));
  await client('/admin/session');
  assert.equal(calls, 2); assert.deepEqual(auth.refreshes, [false, true]);
});
test('repeated 401 ends session; never loops', async () => {
  const auth = session(); let calls = 0;
  const client = createApiClient(auth, async () => { calls++; return new Response('', { status: 401 }); });
  await assert.rejects(client('/admin/session'), (error: unknown) => error instanceof ApiError && error.status === 401);
  assert.equal(calls, 2); assert.equal(auth.invalidations, 1);
});
test('403 ends authorization without refresh', async () => {
  const auth = session();
  const client = createApiClient(auth, async () => new Response('', { status: 403 }));
  await assert.rejects(client('/admin/session'));
  assert.deepEqual(auth.refreshes, [false]); assert.equal(auth.invalidations, 1);
});
test('PATCH never replayed on 401', async () => {
  const auth = session(); let calls = 0;
  const client = createApiClient(auth, async () => { calls++; return new Response('', { status: 401 }); });
  await assert.rejects(client('/admin/onboarding/drivers/fixture/decision', { method: 'PATCH', body: '{}' }));
  assert.equal(calls, 1); assert.equal(auth.invalidations, 1);
});
test('409 surfaced as conflict without optimistic success or retries', async () => {
  const auth = session(); let calls = 0;
  const client = createApiClient(auth, async () => { calls++; return Response.json({ error: { code: 'KYC_INVALID_STATE' } }, { status: 409 }); });
  await assert.rejects(client('/admin/onboarding/kyc/fixture/review', { method: 'PATCH' }),
    (error: unknown) => error instanceof ApiError && error.status === 409 && error.code === 'KYC_INVALID_STATE');
  assert.equal(calls, 1); assert.equal(auth.invalidations, 0);
});
test('network failure does not replay mutations or claim success', async () => {
  let calls = 0;
  const client = createApiClient(session(), async () => { calls++; throw new Error('sensitive upstream details'); });
  await assert.rejects(client('/admin/onboarding/drivers/fixture/decision', { method: 'PATCH' }),
    (error: unknown) => error instanceof ApiError && !error.message.includes('sensitive') && error.message.includes('Refresh'));
  assert.equal(calls, 1);
});
test('arbitrary upstream text and HTML not reflected', async () => {
  const client = createApiClient(session(), async () => new Response('secret-provider-details', { status: 500 }));
  await assert.rejects(client('/admin/session'), (error: unknown) => error instanceof Error && !error.message.includes('secret'));
});
test('missing or expired Firebase session fails closed', async () => {
  let sent = false, invalidated = false;
  const client = createApiClient({ getToken: async () => { throw new Error('expired'); }, invalidate: async () => { invalidated = true; } },
    async () => { sent = true; return ok({}); });
  await assert.rejects(client('/admin/session')); assert.equal(sent, false); assert.equal(invalidated, true);
});
test('API client disallows internal/customer APIs', async () => {
  const client = createApiClient(session(), async () => { throw new Error('must not send'); });
  await assert.rejects(client('/internal/drivers/id/eligibility'));
  await assert.rejects(client('/admin/../customers'));
});
const id = '11111111-1111-4111-8111-111111111111';
test('proxy accepts only explicit admin contract methods', () => {
  for (const path of ['admin/session', 'admin/onboarding/drivers', 'admin/onboarding/drivers/' + id,
    'admin/onboarding/documents/KYC/' + id + '/download']) assert.equal(allowedProxyRoute('GET', path), true);
  for (const path of ['admin/onboarding/drivers/' + id + '/decision', 'admin/onboarding/vehicles/' + id + '/review',
    'admin/onboarding/kyc/' + id + '/verify']) assert.equal(allowedProxyRoute('PATCH', path), true);
});
test('proxy rejects internal, provisioning, finance and arbitrary methods', () => {
  for (const path of ['internal/drivers/' + id + '/eligibility', 'admin/users', 'admin/onboarding/../../wallet',
    'https://attacker.example/admin/session', 'admin/onboarding/documents/KYC/not-uuid/download']) {
    assert.equal(allowedProxyRoute('GET', path), false); assert.equal(allowedProxyRoute('PATCH', path), false);
  }
  assert.equal(allowedProxyRoute('POST', 'admin/onboarding/drivers/' + id + '/decision'), false);
});
test('Partner deletion exposes only status, verified intake and fulfillment', () => {
  const path = 'admin/onboarding/drivers/11111111-1111-4111-8111-111111111111/deletion';
  assert.equal(allowedProxyRoute('GET', path), true);
  assert.equal(allowedProxyRoute('POST', path), true);
  assert.equal(allowedProxyRoute('POST', path + '/fulfill'), true);
  assert.equal(allowedProxyRoute('GET', path + '/fulfill'), false);
  assert.equal(allowedProxyRoute('DELETE', path), false);
  assert.equal(allowedProxyQuery(path, new URLSearchParams('limit=10')), false);
});

test('bank review permits the exact list, detail and supported decisions', () => {
  const account = 'admin/bank-accounts/' + id;
  assert.equal(allowedProxyRoute('GET', 'admin/bank-accounts'), true);
  assert.equal(allowedProxyRoute('GET', account), true);
  for (const action of ['approve', 'reject', 'validations', 'validations/' + id + '/refresh']) {
    assert.equal(allowedProxyRoute('POST', account + '/' + action), true);
    assert.equal(allowedProxyRoute('GET', account + '/' + action), false);
    assert.equal(allowedProxyRoute('PATCH', account + '/' + action), false);
  }
  assert.equal(allowedProxyRoute('POST', account + '/suspend'), false);
  assert.equal(allowedProxyRoute('POST', 'admin/payout-batches'), false);
  assert.equal(allowedProxyQuery('admin/bank-accounts', new URLSearchParams('status=PENDING_VERIFICATION')), true);
  assert.equal(allowedProxyQuery('admin/bank-accounts', new URLSearchParams('status=UNKNOWN')), false);
  assert.equal(allowedProxyQuery('admin/bank-accounts', new URLSearchParams('status=VERIFIED&status=REJECTED')), false);
  assert.equal(allowedProxyQuery(account, new URLSearchParams('status=VERIFIED')), false);
});
test('bank approval proxy rejects simulation actions', () => {
  const path = 'admin/bank-accounts/' + id + '/simulation/';
  assert.equal(allowedProxyRoute('POST', path + 'validate'), false);
  assert.equal(allowedProxyRoute('POST', path + 'payout'), false);
});
test('payout review allows batch reads and refresh with no transfer actions', async () => {
  const batch = 'admin/payout-batches/' + id;
  const payout = 'admin/payouts/' + id;
  const refresh = payout + '/refresh-status';
  const auth = session();
  const requests: string[] = [];
  const client = createApiClient(auth, async (input, options) => {
    requests.push(options?.method + ' ' + input);
    return Response.json({});
  });
  assert.equal(allowedProxyRoute('GET', 'admin/payout-batches'), true);
  assert.equal(allowedProxyRoute('GET', batch), true);
  assert.equal(allowedProxyRoute('GET', 'admin/payout-batches/not-a-uuid'), false);
  assert.equal(allowedProxyRoute('POST', refresh), true);
  assert.equal(allowedProxyRoute('GET', refresh), false);
  assert.equal(allowedProxyQuery(batch, new URLSearchParams('limit=1')), false);
  for (const path of [batch + '/execute', payout + '/sync', 'admin/payout-batches', 'admin/payout-schedule/run']) {
    assert.equal(allowedProxyRoute('POST', path), false);
    await assert.rejects(client('/' + path, { method: 'POST' }));
  }
  await client('/' + batch);
  await client('/' + refresh, { method: 'POST', body: '{}' });
  assert.deepEqual(requests, ['GET /api/backend/' + batch, 'POST /api/backend/' + refresh]);
});
test('bank approval uses the shared admin token and sends a decision only once', async () => {
  const auth = session();
  let calls = 0;
  const path = '/admin/bank-accounts/' + id + '/approve';
  const body = JSON.stringify({ verificationId: id });
  const client = createApiClient(auth, async (url, options) => {
    calls++;
    assert.equal(url, '/api/backend' + path);
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer fixture.token');
    assert.equal(options?.body, body);
    return new Response('', { status: 401 });
  });
  await assert.rejects(client(path, { method: 'POST', body }), (error: unknown) => error instanceof ApiError && error.status === 401);
  assert.equal(calls, 1);
  assert.equal(auth.invalidations, 1);
});
function evidence(overrides: Partial<Evidence> = {}): Evidence {
  return { id, documentType: 'IDENTITY_PROOF', version: 1, contentType: 'image/png', sizeBytes: 100,
    status: 'VERIFIED', rejectionReason: null, uploadedAt: '2026-10-01', scannedAt: '2026-10-01',
    reviewedAt: '2026-10-01', createdAt: '2026-10-01', ...overrides };
}
function driver(): DriverDetails {
  return {
    id, profileName: 'Synthetic fixture', legalName: null, approvalStatus: 'PENDING', createdAt: '', updatedAt: '',
    user: { phone: null, status: 'ACTIVE' }, email: null, dateOfBirth: null, gender: null, residentialAddress: null,
    city: null, state: null, pinCode: null, drivingLicenseLast4: null, licenceExpiresOn: null, licenceVehicleClasses: [],
    profile: { detailsComplete: true, missingFields: [], ageEligible: true, minimumAge: 18 },
    kycApplications: [{ id, provider: 'MANUAL_ADMIN_VERIFICATION', status: 'VERIFIED', rejectionReason: null,
      policyVersion: 'TEST_POLICY', createdAt: '', updatedAt: '', expiresAt: null, verifiedAt: '2026-10-01',
      reviewedAt: '', verificationChecklist: {}, documents: [evidence()] }],
    vehicles: [{ id, category: 'TWO_WHEELER', registrationNumber: 'TEST0001', makeModel: 'Synthetic',
      status: 'VERIFIED', active: true, rejectionReason: null, createdAt: '', updatedAt: '', verifiedAt: '', reviewedAt: '',
      documents: [evidence({ documentType: 'REGISTRATION_CERTIFICATE' })] }],
    auditTrail: [], vehicleChangeRequests: [], reviewPolicy: { enabled: true, version: 'TEST_POLICY',
      checklist: ['DOCUMENT_READABLE'], requiredKycDocuments: ['IDENTITY_PROOF'],
      requiredVehicleDocumentsByCategory: { TWO_WHEELER: ['REGISTRATION_CERTIFICATE'] } },
  };
}
test('only latest document version can satisfy required evidence', () => {
  const documents = [evidence(), evidence({ id: 'replacement', version: 2, status: 'PENDING_UPLOAD', scannedAt: null })];
  assert.equal(latestEvidence(documents)[0].id, 'replacement');
  assert.equal(requiredEvidenceVerified(['IDENTITY_PROOF'], documents), false);
});
test('missing policy and empty evidence never qualify', () => {
  assert.equal(requiredEvidenceVerified(undefined, [evidence()]), false);
  assert.equal(requiredEvidenceVerified([], []), false);
  assert.equal(requiredEvidenceVerified(['LICENSE'], [evidence()]), false);
});
test('unscanned, rejected and malicious evidence cannot be previewed or verified', () => {
  for (const status of ['REJECTED', 'PENDING_UPLOAD', 'MALICIOUS', 'SCAN_FAILED']) assert.equal(cleanEvidence(evidence({ status })), false);
  assert.equal(cleanEvidence(evidence({ scannedAt: null })), false);
});
test('manual verification requires current policy, state, provider and individual reviews', () => {
  const data = driver(); const app = data.kycApplications[0]; app.status = 'IN_REVIEW';
  assert.equal(canVerifyKyc(data, app), true);
  data.reviewPolicy.enabled = false; assert.equal(canVerifyKyc(data, app), false);
  data.reviewPolicy.enabled = true; app.policyVersion = 'OLD'; assert.equal(canVerifyKyc(data, app), false);
  app.policyVersion = 'TEST_POLICY'; app.provider = 'FUTURE_PROVIDER'; assert.equal(canVerifyKyc(data, app), false);
  app.provider = 'MANUAL_ADMIN_VERIFICATION'; app.documents[0].status = 'QUARANTINED'; assert.equal(canVerifyKyc(data, app), false);
});
test('approval guidance rejects suspension, inactive user, expired KYC and unverified vehicle', () => {
  assert.deepEqual(approvalBlockers(driver()), []);
  const suspended = driver(); suspended.approvalStatus = 'SUSPENDED'; assert.ok(approvalBlockers(suspended).length);
  const inactive = driver(); inactive.user.status = 'SUSPENDED'; assert.ok(approvalBlockers(inactive).length);
  const expired = driver(); expired.kycApplications[0].expiresAt = '2000-01-01'; assert.ok(approvalBlockers(expired).length);
  const unverified = driver(); unverified.vehicles[0].status = 'DRAFT'; assert.ok(approvalBlockers(unverified).length);
});
test('approval guidance rejects multiple active vehicles and absent category policy', () => {
  const multiple = driver(); multiple.vehicles.push({ ...multiple.vehicles[0], id: 'duplicate' });
  assert.ok(approvalBlockers(multiple).length);
  const missing = driver(); missing.reviewPolicy.requiredVehicleDocumentsByCategory = {};
  assert.ok(approvalBlockers(missing).length);
});

test('pricing card transport allows only the active rate card read', async () => {
  assert.equal(allowedProxyRoute('GET', 'admin/pricing-versions/current'), true);
  assert.equal(allowedProxyRoute('POST', 'admin/pricing-versions'), false);
  assert.equal(allowedProxyRoute('POST', 'admin/pricing-versions/current'), false);
  assert.equal(allowedProxyQuery('admin/pricing-versions/current', new URLSearchParams('limit=2')), false);
  const client = createApiClient(session(), async () => ok({ model: 'ROUTE_SLAB_V2' }));
  assert.deepEqual(await client('/admin/pricing-versions/current'), { model: 'ROUTE_SLAB_V2' });
  await assert.rejects(client('/admin/pricing-versions/current', { method: 'POST' }));
});
