'use strict';

const assert = require('node:assert/strict');
const { photo } = require('./photo.cjs');

module.exports = async function registerAndOnboard({ check, back, request, subjects, tokens, ready, mint }) {
  const gateway = 'https://127.0.0.1:3443';
  const root = '/v1/drivers/me/onboarding';
  const reason = 'Synthetic evidence verified by the joint validation fixture';
  const uuid = /^[0-9a-f-]{36}$/;
  let driverId;
  let applicationId;
  let vehicleId;

  await ready();
  await mint();

  async function sign(name, subject, phoneNumber) {
    tokens[name] = (await request(gateway, 'POST', '/__test/token', {
      body: { subject, phoneNumber },
    })).token;
  }

  await check('register and update a fresh Customer through the authenticated API', async () => {
    subjects.customer = 'ci_registered_customer';
    await sign('customer', subjects.customer, '+15555559031');
    const created = await back('POST', '/v1/customers/me', 'customer', {}, 201);
    assert.match(created.customerId, uuid);
    const profile = await back('PATCH', '/v1/customers/me', 'customer', { name: 'Synthetic Customer' });
    assert.equal(profile.customerId, created.customerId);
    assert.equal(profile.name, 'Synthetic Customer');
    const loaded = await back('GET', '/v1/customers/me', 'customer');
    assert.equal(loaded.customerId, created.customerId);
    await back('GET', root, 'customer', undefined, 403);
  });

  await check('register a fresh Driver and verify both profiles on one verified sign-in', async () => {
    subjects.driver = 'ci_registered_driver';
    await sign('driver', subjects.driver, '+15555559032');
    const driver = await back('POST', '/v1/drivers/me', 'driver', {}, 201);
    assert.match(driver.driverId, uuid);
    assert.equal(driver.approvalStatus, 'PENDING');
    driverId = driver.driverId;
    await back('GET', '/v1/customers/me', 'driver', undefined, 403);
    const customer = await back('POST', '/v1/customers/me', 'driver', {}, 201);
    assert.match(customer.customerId, uuid);
    assert.equal(customer.phone, driver.phone);
    assert.equal((await back('GET', '/v1/customers/me', 'driver')).customerId, customer.customerId);
    assert.equal((await back('POST', '/v1/drivers/me', 'driver', {})).driverId, driverId);
    const wallet = await back('GET', '/v1/wallet', 'driver');
    assert.match(wallet.walletId, uuid);
    assert.equal(wallet.balancePaise, 0);
  });

  await check('ADMIN cannot self-register either profile', async () => {
    await sign('admin', subjects.admin, '+15555550100');
    for (const path of ['/v1/customers/me', '/v1/drivers/me']) {
      const rejected = await back('POST', path, 'admin', {}, 409);
      assert.equal(rejected.error.code, 'ACCOUNT_ROLE_CONFLICT');
    }
  });

  await check('create KYC and a supported vehicle under the restricted Backend login', async () => {
    await back('PATCH', root + '/profile', 'driver', {
      profileVersion: 2,
      name: 'Synthetic Contract Driver',
      dateOfBirth: '1990-01-01',
      email: 'synthetic-joint@example.test',
      residentialAddress: '42 Synthetic Road',
      city: 'Test City',
      state: 'Test State',
      pinCode: '342001',
    });
    const application = await back('POST', root + '/kyc', 'driver', {}, 201);
    assert.match(application.id, uuid);
    applicationId = application.id;
    const vehicle = await back('POST', root + '/vehicles', 'driver', {
      category: 'MINI_TRUCK',
      registrationNumber: 'RJ19QA5432',
      makeModel: 'Synthetic Mini Truck',
    }, 201);
    assert.match(vehicle.id, uuid);
    vehicleId = vehicle.id;
    const denied = await back('PATCH', '/v1/admin/onboarding/drivers/' + driverId + '/decision',
      'admin', { decision: 'APPROVE', reason }, 409);
    assert.ok(denied.error.code);
  });

  async function upload(parentPath, kind, documentType) {
    const bytes = photo();
    const docs = parentPath + '/documents';
    const planned = await back('POST', docs, 'driver', {
      documentType, contentType: 'image/png', sizeBytes: bytes.length,
    }, 201);
    assert.match(planned.document.id, uuid);
    const signed = new URL(planned.upload.url);
    assert.equal(signed.origin, 'https://172.29.63.5:9000');
    assert.ok(signed.pathname.startsWith('/mr-proof-ci/onboarding/'));
    const uploaded = await fetch(signed, {
      method: 'PUT', headers: planned.upload.headers, body: bytes,
      redirect: 'error', signal: AbortSignal.timeout(5000),
    });
    assert.equal(uploaded.status, 200);
    const verified = await back('POST', docs + '/' + planned.document.id + '/complete', 'driver', {}, 201);
    assert.equal(verified.status, 'QUARANTINED');
    await back('PATCH', '/v1/admin/onboarding/documents/' + kind + '/' + planned.document.id + '/review',
      'driver', { decision: 'VERIFIED', reason }, 403);
    await back('GET', root + '/documents/' + kind + '/' + planned.document.id + '/preview',
      'pending', undefined, 404);
    return planned.document.id;
  }

  await check('upload, scan, submit, and independently approve the synthetic KYC document', async () => {
    assert.match(applicationId, uuid);
    const path = root + '/kyc/' + applicationId;
    const ids = [];
    for (const type of ['IDENTITY', 'LICENSE']) ids.push(await upload(path, 'KYC', type));
    await back('POST', path + '/submit', 'driver', {}, 201);
    for (const id of ids) await back('PATCH', '/v1/admin/onboarding/documents/KYC/' + id + '/review',
      'admin', { decision: 'VERIFIED', reason });
    await back('PATCH', '/v1/admin/onboarding/kyc/' + applicationId + '/verify',
      'admin', { checklist: { FACE_MATCH: true, NAME_MATCH: true }, reason, legalName: 'Synthetic Contract Driver' });
  });

  await check('verify vehicle evidence and require separate final Driver approval', async () => {
    assert.match(vehicleId, uuid);
    const path = root + '/vehicles/' + vehicleId;
    const ids = [];
    for (const type of ['RC', 'INSURANCE']) ids.push(await upload(path, 'VEHICLE', type));
    await back('POST', path + '/submit', 'driver', {}, 201);
    for (const id of ids) await back('PATCH', '/v1/admin/onboarding/documents/VEHICLE/' + id + '/review',
      'admin', { decision: 'VERIFIED', reason });
    await back('PATCH', '/v1/admin/onboarding/vehicles/' + vehicleId + '/review',
      'admin', { decision: 'VERIFIED', reason });
    const reviewed = await back('GET', root, 'driver');
    assert.equal(reviewed.eligible, false);
    assert.equal(reviewed.profile.detailsComplete, true);
    assert.equal(reviewed.profile.ageEligible, true);
    assert.equal(reviewed.activeVehicle.status, 'VERIFIED');
    await back('PATCH', '/v1/admin/onboarding/drivers/' + driverId + '/decision',
      'admin', { decision: 'APPROVE', reason });
    assert.equal((await back('GET', root, 'driver')).eligible, true);
  });

  return { driverId };
};
