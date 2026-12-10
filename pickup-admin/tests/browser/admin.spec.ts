/** Synthetic Firebase/API responses are intercepted inside each browser context.
 * Fixture tokens and decisions are NEVER sent to Firebase or staging. */
import { test, expect, type Page } from '@playwright/test';
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd());
const id = '11111111-1111-4111-8111-111111111111';
function fixture() {
  const doc = { id, documentType: 'IDENTITY_PROOF', version: 1, contentType: 'image/png', sizeBytes: 100,
    status: 'VERIFIED', rejectionReason: null, uploadedAt: '2026-10-01', scannedAt: '2026-10-01', reviewedAt: null, createdAt: '2026-10-01' };
  return { id, profileName: 'Synthetic Driver Fixture', legalName: null, approvalStatus: 'PENDING',
    createdAt: '2026-10-01', updatedAt: '2026-10-01', user: { phone: '+910000000000', status: 'ACTIVE' },
    email: null, dateOfBirth: null, gender: null, residentialAddress: null, city: null, state: null, pinCode: null,
    drivingLicenseLast4: null, licenceExpiresOn: null, licenceVehicleClasses: [],
    profile: { detailsComplete: true, ageEligible: true, minimumAge: 18, missingFields: [] },
    kycApplications: [{ id, provider: 'MANUAL_ADMIN_VERIFICATION', status: 'IN_REVIEW', rejectionReason: null,
      policyVersion: 'FIXTURE_POLICY', createdAt: '2026-10-01', updatedAt: '2026-10-01', expiresAt: null,
      verifiedAt: null, reviewedAt: null, verificationChecklist: null, documents: [doc] }],
    vehicles: [{ id, category: 'TWO_WHEELER', registrationNumber: 'TEST0001', makeModel: 'Synthetic Fixture',
      status: 'SUBMITTED', active: false, rejectionReason: null, verifiedAt: null, reviewedAt: null,
      createdAt: '2026-10-01', updatedAt: '2026-10-01', documents: [{ ...doc, documentType: 'REGISTRATION_CERTIFICATE' }] }],
    auditTrail: [], vehicleChangeRequests: [],
    reviewPolicy: { enabled: true, version: 'FIXTURE_POLICY', checklist: ['DOCUMENT_READABLE'],
      requiredKycDocuments: ['IDENTITY_PROOF'], requiredVehicleDocumentsByCategory: { TWO_WHEELER: ['REGISTRATION_CERTIFICATE'] } } };
}
async function authenticated(page: Page, data: ReturnType<typeof fixture>, denied = false,
  mutation?: (path: string, body: Record<string, unknown>) => number) {
  const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!key) throw new Error('Local Firebase public configuration required');
  const now = Math.floor(Date.now() / 1000);
  const token = [Buffer.from('{"alg":"none"}').toString('base64url'),
    Buffer.from(JSON.stringify({ sub: 'fixture-admin', user_id: 'fixture-admin', aud: 'multipleride-customer',
      iss: 'https://securetoken.google.com/multipleride-customer', iat: now, exp: now + 3600,
      auth_time: now, firebase: { sign_in_provider: 'phone', identities: {} } })).toString('base64url'), 'fixture'].join('.');
  await page.addInitScript(({ key, token }) => {
    if (!sessionStorage.getItem('fixture-initialized')) {
      sessionStorage.setItem('fixture-initialized', 'true');
      sessionStorage.setItem('firebase:authUser:' + key + ':[DEFAULT]', JSON.stringify({
        uid: 'fixture-admin', emailVerified: false, isAnonymous: false, providerData: [],
        stsTokenManager: { refreshToken: 'fixture-refresh', accessToken: token, expirationTime: Date.now() + 3600000 },
        createdAt: String(Date.now()), lastLoginAt: String(Date.now()), apiKey: key, appName: '[DEFAULT]' }));
    }
  }, { key, token });
  await page.route('https://identitytoolkit.googleapis.com/**', route => route.fulfill({ json: {
    users: [{ localId: 'fixture-admin', phoneNumber: '+910000000001',
      providerUserInfo: [{ providerId: 'phone', rawId: '+910000000001' }] }] } }));
  await page.route('https://securetoken.googleapis.com/**', route => route.abort());
  await page.route('**/api/backend/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/backend', '');
    if (path === '/admin/session') return route.fulfill({ status: denied ? 403 : 200,
      json: denied ? {} : { userId: 'fixture-admin', role: 'ADMIN', authenticatedAt: null, signInProvider: 'phone' } });
    if (denied) throw new Error('Protected API called after session rejection');
    if (request.method() === 'PATCH') {
      const status = mutation?.(path, request.postDataJSON()) ?? 200;
      return route.fulfill({ status, json: status === 200 ? {} : { code: 'KYC_INVALID_STATE' } });
    }
    if (path.endsWith('/download')) return route.fulfill({ json: {
      url: 'https://fixture-bucket.s3.ap-south-1.amazonaws.com/synthetic.png?fixture=true', expiresInSeconds: 60 } });
    return route.fulfill({ json: path.endsWith('/drivers') ? [data] : data });
  });
  await page.route('https://fixture-bucket.s3.ap-south-1.amazonaws.com/**', route => route.fulfill({
    contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJ1sAAAAASUVORK5CYII=', 'base64') }));
}
async function confirm(page: Page, title: string) {
  const dialog = page.getByRole('dialog', { name: title });
  await dialog.getByLabel('Review reason (required)').fill('Reviewed synthetic evidence');
  await dialog.getByLabel('I reviewed the current evidence').check();
  await dialog.getByRole('button', { name: 'Confirm ' + title }).click();
  return dialog;
}
test('unauthenticated route uses original-styled OTP login and validates phone', async ({ page }) => {
  await page.goto('/drivers'); await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Admin Sign In' })).toBeVisible();
  await page.getByLabel('Phone Number').fill('invalid');
  await page.getByRole('button', { name: 'Send Verification Code' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Enter a valid phone number' }))
    .toHaveText('Enter a valid phone number including country code.');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('backend denial blocks a restored Firebase identity', async ({ page }) => {
  await authenticated(page, fixture(), true); await page.goto('/drivers');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Drivers', exact: true })).toHaveCount(0);
});
test('restored authorized identity sees queue; logout removes access', async ({ page }) => {
  await authenticated(page, fixture()); await page.goto('/drivers');
  await expect(page.getByRole('cell', { name: 'Synthetic Driver Fixture' })).toBeVisible();
  await page.getByRole('button', { name: 'Admin profile menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign Out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/drivers'); await expect(page).toHaveURL(/\/login$/);
});

test('Partner deletion records a verified inbox case and requires a separate confirmation', async ({ page }) => {
  await authenticated(page, fixture());
  const deletion = `/api/backend/admin/onboarding/drivers/${id}/deletion`;
  const writes: Record<string, unknown>[] = [];
  let state: { inboxReference: string; completedAt: string | null } | null = null;
  await page.route(/\/admin\/onboarding\/drivers\/[^/]+\/deletion(?:\/fulfill)?$/, async route => {
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON();
      writes.push(body);
      if (new URL(request.url()).pathname === deletion) {
        state = { inboxReference: body.inboxReference, completedAt: null };
      } else if (state) {
        state.completedAt = new Date().toISOString();
      }
    }
    await route.fulfill({ json: { hasCustomerAccount: true, request: state } });
  });

  await page.goto(`/drivers/${id}`);
  await expect(page.getByText('The Customer account will keep the same sign-in and its data.')).toBeVisible();
  await page.getByLabel('Inbox case reference').fill('M02-test-inbox');
  const record = page.getByRole('button', { name: 'Record verified request' });
  await expect(record).toBeDisabled();
  await page.getByLabel('I verified ownership and confirmed Partner account deletion with the requester.').check();
  await record.click();
  await page.getByRole('button', { name: 'Delete Partner account' }).click();
  expect(writes).toEqual([{ inboxReference: 'M02-test-inbox', ownershipVerified: true }]);
  await page.getByRole('dialog', { name: 'Confirm Partner account deletion' })
    .getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(page.getByText(/Partner account deletion completed on/)).toBeVisible();
  expect(writes[1]).toEqual({ confirmed: true });
});

test('Bank Approvals uses the existing admin session and refreshes the reviewed account', async ({ page }) => {
  await authenticated(page, fixture());
  let approved = false;
  const account = '/api/backend/admin/bank-accounts';
  const verificationId = '22222222-2222-4222-8222-222222222222';
  await page.route(/\/api\/backend\/admin\/bank-accounts(?:[/?]|$)/, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const summary = {
      bankAccountId: id, accountHolderName: 'Synthetic Bank Holder', ifsc: 'TEST0001234',
      accountNumberLast4: '1234', status: approved ? 'VERIFIED' : 'PENDING_VERIFICATION', statusReason: null,
    };
    const detail = {
      ...summary, driverLegalName: 'Synthetic Bank Holder',
      changeRequest: { stepUpAuthTime: '2026-12-09T10:00:00Z' },
      validations: [{ validationId: verificationId, status: 'COMPLETED', accountStatus: 'ACTIVE',
        registeredName: 'Synthetic Bank Holder', comparedName: 'Synthetic Bank Holder', nameMatchResult: 'MATCH',
        failureReason: null, createdAt: '2026-12-09T10:00:00Z' }],
    };
    if (request.method() === 'POST') {
      expect(url.pathname).toBe(account + '/' + id + '/approve');
      expect(request.postDataJSON()).toEqual({ verificationId });
      expect(approved).toBe(false);
      approved = true;
      return route.fulfill({ json: { ...detail, status: 'VERIFIED' } });
    }
    if (url.pathname === account) {
      return route.fulfill({ json: url.searchParams.get('status') === summary.status ? [summary] : [] });
    }
    expect(url.pathname).toBe(account + '/' + id);
    return route.fulfill({ json: detail });
  });
  await page.goto('/drivers');
  await page.getByRole('link', { name: 'Bank Approvals' }).click();
  await expect(page.getByRole('heading', { name: 'Bank Approvals' })).toBeVisible();
  await page.getByRole('button', { name: /Synthetic Bank Holder/ }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Approve bank account' }).click();
  await expect(page.getByText('Bank account approved.')).toBeVisible();
  await expect(page.getByText('No accounts in this status.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve bank account' })).toHaveCount(0);
  expect(approved).toBe(true);
});
test('Driver Payouts shows bank review, failure reason and provider refresh', async ({ page }) => {
  await authenticated(page, fixture());
  const now = '2026-12-09T10:00:00.000Z';
  const batch = { batchId: id, cycleKey: '2026-W50', origin: 'ADMIN', cutoffAt: now,
    status: 'EXECUTING', payoutCount: 1, totalAmountPaise: 25740, createdAt: now };
  let payout = { payoutId: id, driverId: id, bankAccountId: id, amountPaise: 25740,
    status: 'SUBMITTED', providerPayoutId: 'pout_fixture', providerStatus: 'processing',
    utr: null as string | null, failureReason: null as string | null };
  let refreshed = 0;
  await page.route('**/api/backend/admin/payout*/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/refresh-status')) {
      expect(route.request().method()).toBe('POST');
      refreshed++;
      payout = { ...payout, status: 'REVERSED', providerStatus: 'reversed',
        utr: 'TESTUTR0001', failureReason: 'Returned by bank' };
      return route.fulfill({ json: { payout, outcome: 'APPLIED' } });
    }
    expect(route.request().method()).toBe('GET');
    expect(path).toBe('/api/backend/admin/payout-batches/' + id);
    return route.fulfill({ json: { ...batch, status: refreshed ? 'COMPLETED' : batch.status, payouts: [payout] } });
  });
  await page.route('**/api/backend/admin/payout-batches', route => route.fulfill({ json: [batch] }));
  await page.route('**/api/backend/admin/bank-accounts/' + id, route => route.fulfill({ json: {
    driverLegalName: 'Synthetic Driver', accountHolderName: 'Synthetic Driver', accountNumberLast4: '1234',
    status: refreshed ? 'SUSPENDED' : 'VERIFIED',
  } }));
  await page.goto('/drivers');
  await page.getByRole('link', { name: 'Driver Payouts' }).click();
  await page.getByRole('button', { name: /2026-W50/ }).click();
  await expect(page.getByRole('cell', { name: '₹257.40' })).toBeVisible();
  await page.getByRole('button', { name: 'View payout for driver 11111111' }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Refresh provider status' }).click();
  await expect(page.getByRole('cell', { name: 'Reversed' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'TESTUTR0001' })).toBeVisible();
  await expect(page.getByText('Returned by bank')).toBeVisible();
  await expect(page.getByText('Suspended', { exact: true })).toBeVisible();
  expect(refreshed).toBe(1);
});
test('KYC verification requires policy checklist, legal name, reason and confirmation', async ({ page }) => {
  const data = fixture(); let submitted = 0;
  await authenticated(page, data, false, (path, body) => {
    expect(path).toBe('/admin/onboarding/kyc/' + id + '/verify');
    expect(body).toEqual({ legalName: 'Synthetic Driver Fixture', reason: 'Reviewed synthetic evidence',
      checklist: { DOCUMENT_READABLE: true } }); data.kycApplications[0].status = 'VERIFIED'; submitted++; return 200;
  });
  await page.goto('/kyc/' + id + '?driverId=' + id);
  await page.getByRole('button', { name: 'Verify KYC', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Verify KYC' });
  await expect(dialog.getByRole('button', { name: 'Confirm Verify KYC' })).toBeDisabled();
  await dialog.getByLabel('Verified legal name').fill('Synthetic Driver Fixture');
  await dialog.getByLabel('Document Readable', { exact: true }).check();
  await confirm(page, 'Verify KYC'); await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Verify KYC', exact: true })).toBeDisabled(); expect(submitted).toBe(1);
});
test('review reason retains focus while typing and preserves modal keyboard controls', async ({ page }) => {
  let submitted = 0;
  await authenticated(page, fixture(), false, () => { submitted++; return 200; });
  await page.goto('/kyc/' + id + '?driverId=' + id);
  const trigger = page.getByRole('button', { name: 'Request correction', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Request correction', exact: true });
  const reason = dialog.getByLabel('Review reason (required)');
  await reason.click();
  await reason.pressSequentially('Reviewed synthetic evidence', { delay: 20 });
  await expect(reason).toHaveValue('Reviewed synthetic evidence');
  await expect(reason).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Confirm Request correction' })).toBeDisabled();
  expect(submitted).toBe(0);

  const close = dialog.getByRole('button', { name: 'Close dialog' });
  await close.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(dialog).toHaveCount(0);
  expect(submitted).toBe(0);
});

test('individual verification requires inspected private clean evidence', async ({ page }) => {
  const data = fixture(); data.kycApplications[0].documents[0].status = 'QUARANTINED'; let submitted = 0;
  await authenticated(page, data, false, (path, body) => {
    expect(path).toBe('/admin/onboarding/documents/KYC/' + id + '/review'); expect(body.decision).toBe('VERIFIED');
    data.kycApplications[0].documents[0].status = 'VERIFIED'; submitted++; return 200;
  });
  await page.goto('/kyc/' + id + '?driverId=' + id);
  await expect(page.getByRole('button', { name: 'Verify KYC', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Verify document', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByRole('button', { name: 'I have inspected this evidence' }).click();
  await page.getByRole('button', { name: 'Verify document', exact: true }).click();
  const dialog = await confirm(page, 'Verify document'); await expect(dialog).toHaveCount(0); expect(submitted).toBe(1);
});
test('vehicle review refreshes server state', async ({ page }) => {
  const data = fixture(); let submitted = 0;
  await authenticated(page, data, false, (path, body) => {
    expect(path).toBe('/admin/onboarding/vehicles/' + id + '/review'); expect(body.decision).toBe('VERIFIED');
    data.vehicles[0].status = 'VERIFIED'; data.vehicles[0].active = true; submitted++; return 200;
  });
  await page.goto('/vehicles/' + id + '?driverId=' + id);
  await page.getByRole('button', { name: 'Verify vehicle', exact: true }).click();
  const dialog = await confirm(page, 'Verify vehicle'); await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Verify vehicle', exact: true })).toBeDisabled(); expect(submitted).toBe(1);
});
test('final approval is blocked until prerequisites pass', async ({ page }) => {
  await authenticated(page, fixture()); await page.goto('/drivers/' + id);
  await expect(page.getByRole('button', { name: 'Approve driver', exact: true })).toBeDisabled();
});
test('final approval sends one audited decision and refreshes backend status', async ({ page }) => {
  const data = fixture(); data.kycApplications[0].status = 'VERIFIED'; data.vehicles[0].status = 'VERIFIED'; data.vehicles[0].active = true;
  let submitted = 0;
  await authenticated(page, data, false, (path, body) => {
    expect(path).toBe('/admin/onboarding/drivers/' + id + '/decision'); expect(body.decision).toBe('APPROVE');
    data.approvalStatus = 'APPROVED'; submitted++; return 200;
  });
  await page.goto('/drivers/' + id);
  await page.getByRole('button', { name: 'Approve driver', exact: true }).click();
  const dialog = await confirm(page, 'Approve driver'); await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Approve driver', exact: true })).toBeDisabled(); expect(submitted).toBe(1);
});
test('409 leaves action unsuccessful and requires a new confirmation', async ({ page }) => {
  let submitted = 0;
  await authenticated(page, fixture(), false, () => { submitted++; return 409; });
  await page.goto('/kyc/' + id + '?driverId=' + id);
  await page.getByRole('button', { name: 'Request correction', exact: true }).click();
  const dialog = await confirm(page, 'Request correction');
  await expect(dialog.getByRole('alert')).toContainText('record changed');
  await expect(dialog.getByRole('button', { name: 'Confirm Request correction' })).toBeDisabled(); expect(submitted).toBe(1);
});
test('unconnected modules do not display mock live records', async ({ page }) => {
  await authenticated(page, fixture()); await page.goto('/customers');
  await expect(page.getByText('This module is not connected to live backend APIs.', { exact: false })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
});
