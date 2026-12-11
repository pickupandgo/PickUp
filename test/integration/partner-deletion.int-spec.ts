import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client';
import { bearer, createAdmin, createCustomer, createDriver } from '../helpers/fixtures';
import { createTestApp, type TestContext } from '../helpers/test-app';
import { TEST_INTERNAL_API_KEY } from '../helpers/test-config';
import { restrictedDatabaseUrl, TEST_DATABASE_URL } from '../setup/test-database';

describe('Partner deletion', () => {
  const owner = new PrismaClient({
    adapter: new PrismaPg({ connectionString: TEST_DATABASE_URL }),
  });
  let ctx: TestContext;
  let key = '';
  let denyObjectRemoval = true;
  const objects = new Set(['version-1', 'version-2']);
  const s3 = createServer((req, res) => {
    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'application/xml');
      res.end(`<ListVersionsResult><IsTruncated>false</IsTruncated>${[...objects]
        .map((version) => `<Version><Key>${key}</Key><VersionId>${version}</VersionId></Version>`)
        .join('')}
        <Version><Key>${key}-other</Key><VersionId>unrelated</VersionId></Version></ListVersionsResult>`);
      return;
    }
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (
      req.method !== 'DELETE' ||
      url.pathname !== '/test-partner-documents/' + key ||
      denyObjectRemoval
    ) {
      res
        .writeHead(403, { 'Content-Type': 'application/xml' })
        .end('<Error><Code>AccessDenied</Code></Error>');
      return;
    }
    objects.delete(url.searchParams.get('versionId') ?? '');
    res.writeHead(204).end();
  });

  beforeAll(async () => {
    await new Promise<void>((resolve) => s3.listen(0, '127.0.0.1', resolve));
    ctx = await createTestApp({
      databaseUrl: restrictedDatabaseUrl(),
      configOverrides: {
        DOCUMENT_STORAGE_PROVIDER: 's3',
        DOCUMENT_STORAGE_REGION: 'ap-south-1',
        DOCUMENT_STORAGE_BUCKET: 'test-partner-documents',
        DOCUMENT_STORAGE_FORCE_PATH_STYLE: 'true',
        DOCUMENT_STORAGE_ENDPOINT: `http://127.0.0.1:${(s3.address() as AddressInfo).port}`,
        DOCUMENT_STORAGE_ACCESS_KEY_ID: 'synthetic-access-key',
        DOCUMENT_STORAGE_SECRET_ACCESS_KEY: 'synthetic-storage-secret-key',
      },
    });
  });

  afterAll(async () => {
    await ctx?.close();
    await owner.$disconnect();
    await new Promise<void>((resolve) => s3.close(() => resolve()));
  });

  it('accepts an idempotent request from the signed-in owner and exposes its completion only to that owner', async () => {
    const fixtures = { prisma: owner, tokens: ctx.tokens };
    const admin = await createAdmin(fixtures);
    const partner = await createDriver(fixtures);
    const other = await createDriver(fixtures);
    const customer = await createCustomer(fixtures);
    const call = request(ctx.server);
    const path = '/v1/drivers/me/deletion';
    const adminPath = `/v1/admin/onboarding/drivers/${partner.driverId}/deletion`;
    const pending = '/v1/admin/onboarding/drivers?deletionPending=true';
    const partnerAuth = bearer(partner.token);
    const adminAuth = bearer(admin.token);
    await call.get(path).expect(401);
    await call.get(path).set(partnerAuth).expect(200, { request: null });
    await call.post(path).set(partnerAuth).send({ confirmed: false }).expect(400);
    await call.post(path).set(bearer(customer.token)).send({ confirmed: true }).expect(403);
    await call.post(path).set(partnerAuth).send({ confirmed: true, driverId: other.driverId }).expect(400);
    await call.get(pending).set(partnerAuth).expect(403);

    const submit = () => call.post(path).set(partnerAuth).send({ confirmed: true }).expect(200);
    const [first, retry] = await Promise.all([submit(), submit()]);
    const receipt = first.body.request;
    expect(receipt).toMatchObject({ reference: expect.stringMatching(/^APP-/), state: 'REQUESTED' });
    expect(retry.body).toEqual(first.body);
    await call.get(path).set(bearer(other.token)).expect(200, { request: null });
    await call.get(path).set(bearer(customer.token)).expect(404);
    await call.get(adminPath).set(adminAuth).expect(200).expect(res => {
      expect(res.body.request).toMatchObject({ source: 'APP', inboxReference: receipt.reference });
    });
    await call.get(pending).set(adminAuth).expect(200).expect(res => {
      expect(res.body.map((entry: { id: string }) => entry.id)).toContain(partner.driverId);
    });
    await call.get('/v1/drivers/me').set(partnerAuth).expect(200);

    await call.post(`${adminPath}/fulfill`).set(adminAuth).send({ confirmed: true }).expect(200);
    await call.get('/v1/drivers/me').set(partnerAuth).expect(403);
    await call.get(path).set(partnerAuth).expect(200, { request: { ...receipt, state: 'COMPLETED' } });
    await call.get(pending).set(adminAuth).expect(200).expect(res => {
      expect(res.body.map((entry: { id: string }) => entry.id)).not.toContain(partner.driverId);
    });
  });

  it('processes a verified Partner request, retries document cleanup and preserves the same Customer login', async () => {
    const fixtures = { prisma: owner, tokens: ctx.tokens };
    const admin = await createAdmin(fixtures);
    const partner = await createDriver(fixtures);
    await owner.driver.update({
      where: { id: partner.driverId },
      data: { email: 'm02-partner@example.invalid' },
    });
    const customer = await owner.customer.create({
      data: { userId: partner.userId, name: 'Shared customer' },
    });
    const wallet = await owner.driverWallet.create({
      data: { driverId: partner.driverId, balancePaise: 100n },
    });
    const driverPath = `/v1/admin/onboarding/drivers/${partner.driverId}`;
    const deletionPath = driverPath + '/deletion';
    const call = request(ctx.server);
    const inboxReference = process.env.PARTNER_TEST_INBOX_REFERENCE ?? 'M02-disposable-partner';
    const kyc = await owner.kycApplication.create({
      data: {
        driverId: partner.driverId,
        provider: 'MANUAL_ADMIN_VERIFICATION',
        status: 'VERIFIED',
      },
    });
    key = `onboarding/kyc/${partner.driverId}/${kyc.id}/proof`;
    await owner.kycDocument.create({
      data: {
        applicationId: kyc.id,
        documentType: 'TEST_ID',
        storageKey: key,
        contentType: 'image/png',
        sizeBytes: 100,
      },
    });
    await owner.deviceToken.createMany({
      data: [
        { userId: partner.userId, token: 'partner-deletion-driver-token', role: 'DRIVER' },
        { userId: partner.userId, token: 'partner-deletion-customer-token', role: 'CUSTOMER' },
      ],
    });
    await call.get('/v1/drivers/me').set(bearer(partner.token)).expect(200);
    await call.get('/v1/customers/me').set(bearer(partner.token)).expect(200);
    await call
      .post(deletionPath)
      .set(bearer(partner.token))
      .send({ inboxReference, ownershipVerified: true })
      .expect(403);
    await call
      .post(deletionPath)
      .set(bearer(admin.token))
      .send({ inboxReference, ownershipVerified: false })
      .expect(400);
    await call
      .post(`${deletionPath}/fulfill`)
      .set(bearer(admin.token))
      .send({ confirmed: true })
      .expect(409);
    await call
      .post(deletionPath)
      .set(bearer(admin.token))
      .send({ inboxReference, ownershipVerified: true })
      .expect(200)
      .expect((response) =>
        expect(response.body).toMatchObject({
          hasCustomerAccount: true,
          request: { inboxReference, completedAt: null },
        }),
      );
    const fulfill = () =>
      call.post(`${deletionPath}/fulfill`).set(bearer(admin.token)).send({ confirmed: true });
    await fulfill().expect(409);
    await call.get('/v1/drivers/me').set(bearer(partner.token)).expect(200);

    await owner.driverWallet.update({ where: { id: wallet.id }, data: { balancePaise: 0n } });
    await fulfill()
      .expect(200)
      .expect((response) => {
        expect(response.body.request.purgeAfter).toBeTruthy();
        expect(response.body.request.completedAt).toBeNull();
      });
    await call.get('/v1/drivers/me').set(bearer(partner.token)).expect(403);
    await call
      .get(`/v1/internal/drivers/by-subject/${partner.subject}/eligibility`)
      .set('x-internal-api-key', TEST_INTERNAL_API_KEY)
      .expect(404);
    // Advance only the disposable case deadline. The live implementation waits for signed uploads to expire.
    await owner.partnerDeletionCase.update({
      where: { driverId: partner.driverId },
      data: { purgeAfter: new Date(Date.now() - 1000) },
    });
    await fulfill().expect(503);
    expect(await owner.kycApplication.count({ where: { driverId: partner.driverId } })).toBe(1);
    expect(
      (await owner.partnerDeletionCase.findUniqueOrThrow({ where: { driverId: partner.driverId } }))
        .completedAt,
    ).toBeNull();
    denyObjectRemoval = false;
    const completed = await fulfill().expect(200);
    expect(completed.body.request.completedAt).toBeTruthy();
    expect(objects.size).toBe(0);
    expect(await owner.kycApplication.count({ where: { driverId: partner.driverId } })).toBe(0);
    expect(
      (await owner.driver.findUniqueOrThrow({ where: { id: partner.driverId } })).legalName,
    ).toBeNull();
    expect(
      await owner.deviceToken.count({ where: { userId: partner.userId, role: 'DRIVER' } }),
    ).toBe(0);
    expect(
      await owner.deviceToken.count({ where: { userId: partner.userId, role: 'CUSTOMER' } }),
    ).toBe(1);
    await call
      .get(driverPath)
      .set(bearer(admin.token))
      .expect(200)
      .expect((response) => expect(response.body.partnerDeletedAt).toBeTruthy());

    const nextToken = ctx.tokens.sign(partner.subject, {
      phoneNumber: partner.phone,
      email: 'm02-partner@example.invalid',
      emailVerified: true,
    });
    expect(nextToken).not.toBe(partner.token);
    await call.get('/v1/drivers/me').set(bearer(nextToken)).expect(403);
    await call
      .post('/v1/drivers/me')
      .set(bearer(nextToken))
      .send({ name: 'Attempted restoration' })
      .expect(403);
    for (const token of [partner.token, nextToken]) {
      await call
        .get('/v1/customers/me')
        .set(bearer(token))
        .expect(200)
        .expect((response) =>
          expect(response.body).toMatchObject({ customerId: customer.id, name: 'Shared customer' }),
        );
    }
    await call
      .post('/v1/customers/me')
      .set(bearer(nextToken))
      .expect(200)
      .expect((response) => expect(response.body.customerId).toBe(customer.id));
    await fulfill()
      .expect(200)
      .expect((response) =>
        expect(response.body.request.completedAt).toBe(completed.body.request.completedAt),
      );
    expect(
      await owner.adminAction.count({
        where: { targetId: partner.driverId, action: 'PARTNER_DELETION_COMPLETED' },
      }),
    ).toBe(1);
  });

  it('closes a Partner-only identity without enabling a new Customer profile', async () => {
    const fixtures = { prisma: owner, tokens: ctx.tokens };
    const admin = await createAdmin(fixtures);
    const partner = await createDriver(fixtures);
    const url = `/v1/admin/onboarding/drivers/${partner.driverId}/deletion`;
    const call = request(ctx.server);
    await call
      .post(url)
      .set(bearer(admin.token))
      .send({ inboxReference: 'M02-partner-only', ownershipVerified: true })
      .expect(200);
    await call
      .post(url + '/fulfill')
      .set(bearer(admin.token))
      .send({ confirmed: true })
      .expect(200)
      .expect((response) => expect(response.body.request.completedAt).toBeTruthy());
    await call.get('/v1/drivers/me').set(bearer(partner.token)).expect(403);
    await call.post('/v1/customers/me').set(bearer(partner.token)).expect(403);
  });
});
