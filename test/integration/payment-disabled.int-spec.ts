import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PayoutExecutionService } from '../../src/payouts/payout-execution.service';
import { PayoutSchedulerService } from '../../src/payouts/payout-scheduler.service';
import { DisabledRazorpayGateway } from '../../src/razorpay/disabled-razorpay.gateway';
import { RazorpayGateway } from '../../src/razorpay/razorpay.gateway';
import { MerchantSettlementsService } from '../../src/settlements/merchant-settlements.service';
import {
  bearer,
  createAdmin,
  createCustomer,
  createDriver,
  createFeeRule,
  createPricingVersion,
  idempotencyKey,
  type TestAdmin,
} from '../helpers/fixtures';
import {
  advanceTrip,
  assignDriver,
  bookedTrip,
  collect,
  engine,
  fundWallet,
  setStopStatus,
  setTripStatus,
  TO_IN_TRANSIT,
} from '../helpers/flows';
import { createHistoricalEligibleDriver } from '../helpers/onboarding-fixtures';
import { createTestApp, type TestContext } from '../helpers/test-app';

const category = 'MINI_TRUCK';
const disabled = 'PAYMENT_PROVIDER_DISABLED';

describe('Cash-only production configuration', () => {
  let ctx: TestContext;
  let admin: TestAdmin;
  let blockedFetch: jest.SpiedFunction<typeof fetch>;

  beforeAll(async () => {
    blockedFetch = jest.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('Outbound HTTP must never be attempted in this suite');
    });
    ctx = await createTestApp({
      configOverrides: {
        NODE_ENV: 'production',
        RAZORPAY_ENABLED: 'false',
        RAZORPAY_KEY_ID: '',
        RAZORPAY_KEY_SECRET: '',
        RAZORPAY_WEBHOOK_SECRET: '',
        RAZORPAY_WEBHOOK_SECRET_PREVIOUS: '',
        RAZORPAYX_ACCOUNT_NUMBER: '',
        RAZORPAYX_WEBHOOK_SECRET: '',
        COLLECTION_LINK_PROVIDER: 'disabled',
        SETTLEMENT_PROVIDER: 'disabled',
        REFUND_PROVIDER: 'disabled',
        PAYOUT_PROVIDER: 'disabled',
        DATABASE_POOL_MAX: '5',
      },
    });
    admin = await createAdmin(ctx);
    await createPricingVersion(ctx.prisma);
    await createFeeRule(ctx.prisma, { category, value: '10' });
  });

  afterAll(async () => {
    try {
      if (ctx) {
        await ctx.close();
      }
      expect(blockedFetch).not.toHaveBeenCalled();
    } finally {
      blockedFetch.mockRestore();
    }
  });

  it('boots without real gateways and declines provider mutations', async () => {
    expect(ctx.app.get(RazorpayGateway)).toBeInstanceOf(DisabledRazorpayGateway);
    expect(ctx.app.get(MerchantSettlementsService).enabled).toBe(false);
    await expect(ctx.app.get(PayoutSchedulerService).tick()).resolves.toBeNull();
    await expect(ctx.app.get(PayoutExecutionService).submit(randomUUID())).rejects.toMatchObject({
      code: disabled,
    });
    const driver = await createDriver(ctx);
    const customer = await createCustomer(ctx);
    const id = randomUUID();
    const verify = {
      razorpayOrderId: 'order_e2eDisabled',
      razorpayPaymentId: 'pay_e2eDisabled',
      razorpaySignature: 'a'.repeat(64),
    };
    const counts = () =>
      Promise.all([
        ctx.prisma.payment.count(),
        ctx.prisma.paymentEvent.count(),
        ctx.prisma.payoutEvent.count(),
        ctx.prisma.paymentCollection.count(),
        ctx.prisma.paymentRefund.count(),
        ctx.prisma.paymentSettlement.count(),
        ctx.prisma.driverBankAccount.count(),
        ctx.prisma.payoutBatch.count(),
        ctx.prisma.driverPayout.count(),
        ctx.prisma.driverWalletTransaction.count(),
      ]);
    const before = await counts();
    const cases = [
      ['/v1/webhooks/razorpay', '', { event: 'payment.captured' }],
      ['/v1/webhooks/razorpayx', '', { event: 'payout.processed' }],
      ['/v1/wallet/topups', driver.token, { amountPaise: 100 }],
      [`/v1/wallet/topups/${id}/verify`, driver.token, verify],
      [`/v1/bookings/${id}/payment`, customer.token, undefined],
      [`/v1/bookings/${id}/payment/verify`, customer.token, verify],
      [`/v1/admin/payments/${id}/sync`, admin.token, undefined],
      ['/v1/admin/settlements/sync', admin.token, {}],
      [
        '/v1/admin/refunds',
        admin.token,
        {
          bookingId: id,
          sourcePaymentId: randomUUID(),
          kind: 'PROVIDER',
          reason: 'Synthetic provider refund',
        },
      ],
      ['/v1/bank-account/change-requests', driver.token, undefined],
      [`/v1/admin/bank-accounts/${id}/validations`, admin.token, undefined],
      ['/v1/admin/payout-schedule/run', admin.token, undefined],
      ['/v1/admin/payout-batches', admin.token, {}],
      [`/v1/admin/payout-batches/${id}/execute`, admin.token, undefined],
      [`/v1/admin/payouts/${id}/sync`, admin.token, undefined],
    ] as const;
    for (const [route, token, body] of cases) {
      let call = request(ctx.server).post(route).set('Idempotency-Key', idempotencyKey());
      if (token) call = call.set(bearer(token));
      if (body) call = call.send(body);
      const result = await call.expect(503);
      expect(result.body.error.code).toBe(disabled);
    }
    expect(await counts()).toEqual(before);
  });

  it('quotes and registers an unsurcharged fare, then settles multiple cash drops exactly once', async () => {
    const customer = await createCustomer(ctx);
    const driver = await createHistoricalEligibleDriver(ctx, { vehicleCategory: category });
    const pickup = { latitude: 26.2389, longitude: 73.0243 };
    const quoted = await request(ctx.server)
      .post('/v1/fare/quotes')
      .set(bearer(customer.token))
      .send({
        pickup,
        drops: [pickup, { latitude: 26.255, longitude: 73.034 }],
        vehicleCategory: category,
        weightKg: 1,
      })
      .expect(201);
    expect(quoted.body.customerPlatformFeePaise).toBe(0);
    expect(quoted.body.payablePaise).toBe(quoted.body.deliveryFarePaise);

    const bookingRequest = {
      externalRef: `ENG-${randomUUID()}`,
      customerSubject: customer.subject,
      quoteId: quoted.body.quoteId as string,
      paymentMethod: 'PAY_AT_DELIVERY',
    };
    const created = await engine(ctx)
      .post('/v1/internal/bookings')
      .send(bookingRequest)
      .expect(201);
    const bookingId = created.body.bookingId as string;
    expect(created.body.payablePaise).toBe(quoted.body.payablePaise);
    const replay = await engine(ctx).post('/v1/internal/bookings').send(bookingRequest).expect(200);
    expect(replay.body.bookingId).toBe(bookingId);

    const tripId = await assignDriver(ctx, bookingId, driver);
    const initialWallet = 50_000;
    await fundWallet(ctx, admin, driver.driverId, initialWallet);
    await advanceTrip(ctx, tripId, TO_IN_TRANSIT);
    const stops = await ctx.prisma.bookingStop.findMany({
      where: { bookingId },
      orderBy: { sequence: 'asc' },
    });
    expect(stops).toHaveLength(2);
    for (const stop of stops) {
      await setStopStatus(ctx, tripId, stop.sequence, 'ARRIVED').expect(200);
      const obligation = { amountPaise: Number(stop.payablePaise), stopSequence: stop.sequence };
      const refused = await collect(ctx, driver, tripId, {
        ...obligation,
        method: 'ONLINE_QR',
      }).expect(503);
      expect(refused.body.error.code).toBe(disabled);
      expect(await ctx.prisma.paymentCollection.count({ where: { bookingStopId: stop.id } })).toBe(
        0,
      );

      const key = idempotencyKey();
      const cash = { ...obligation, method: 'CASH' } as const;
      const duplicates = await Promise.all([
        collect(ctx, driver, tripId, cash, key).expect(201),
        collect(ctx, driver, tripId, cash, key).expect(201),
      ]);
      expect(new Set(duplicates.map((response) => response.body.collectionId)).size).toBe(1);
      await setStopStatus(ctx, tripId, stop.sequence, 'DELIVERED').expect(200);
      if (stop.sequence === 1) {
        const partial = await engine(ctx).get(`/v1/internal/bookings/${bookingId}`).expect(200);
        expect(partial.body.bookingPaymentStatus ?? partial.body.paymentStatus).toBe(
          'PARTIALLY_PAID',
        );
      }
    }
    await Promise.all([
      setTripStatus(ctx, tripId, 'COMPLETED').expect(200),
      setTripStatus(ctx, tripId, 'COMPLETED').expect(200),
    ]);
    const earning = await ctx.prisma.driverEarning.findUniqueOrThrow({ where: { bookingId } });
    const totalPaise = BigInt(created.body.payablePaise as number);
    const commission = (totalPaise + 5n) / 10n;
    expect(earning).toMatchObject({
      grossAmountPaise: totalPaise,
      platformFeePaise: commission,
      netAmountPaise: totalPaise - commission,
      status: 'SETTLED_IN_CASH',
      payoutAmountPaise: 0n,
    });
    const debits = await ctx.prisma.driverWalletTransaction.findMany({
      where: { wallet: { driverId: driver.driverId }, type: 'CASH_RIDE_FEE' },
    });
    expect(debits).toHaveLength(2);
    expect(debits.reduce((total, entry) => total + entry.amountPaise, 0n)).toBe(commission);
    expect(
      await ctx.prisma.driverWallet.findUnique({ where: { driverId: driver.driverId } }),
    ).toMatchObject({ balancePaise: BigInt(initialWallet) - commission });
    expect(await ctx.prisma.driverEarning.count({ where: { bookingId } })).toBe(1);
  });

  it('keeps outstanding online records readable and leaves their balances and provider state intact', async () => {
    const enabled = await createTestApp();
    try {
      const driver = await createHistoricalEligibleDriver(enabled, { vehicleCategory: category });
      const customer = await createCustomer(enabled);
      const pendingTopUp = await request(enabled.server)
        .post('/v1/wallet/topups')
        .set(bearer(driver.token))
        .set('Idempotency-Key', idempotencyKey())
        .send({ amountPaise: 20_000 })
        .expect(201);
      expect(pendingTopUp.body.checkout).not.toBeNull();
      const { tripId, bookingId } = await bookedTrip(enabled, customer, driver, {
        paymentMethod: 'PAY_AT_PICKUP',
        farePaise: 20_000,
        category,
      });
      await setTripStatus(enabled, tripId, 'DRIVER_ARRIVED').expect(200);
      const qr = await collect(enabled, driver, tripId, {
        method: 'ONLINE_QR',
        amountPaise: 20_000,
      }).expect(201);
      expect(qr.body.qr.url).toBeTruthy();
      const collectionId = qr.body.collectionId as string;
      const paymentId = pendingTopUp.body.paymentId as string;
      const snapshot = () =>
        Promise.all([
          ctx.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } }),
          ctx.prisma.paymentCollection.findUniqueOrThrow({ where: { id: collectionId } }),
          ctx.prisma.driverWallet.findUnique({ where: { driverId: driver.driverId } }),
        ]);
      const before = await snapshot();
      const disabledDriver = {
        ...driver,
        token: ctx.tokens.sign(driver.subject, { phoneNumber: driver.phone }),
      };
      const topUp = await request(ctx.server)
        .get(`/v1/wallet/topups/${paymentId}`)
        .set(bearer(disabledDriver.token))
        .expect(200);
      expect(topUp.body).toMatchObject({ status: 'PENDING', checkout: null });
      const pendingQr = await request(ctx.server)
        .get(`/v1/trips/${tripId}/collections/${collectionId}`)
        .set(bearer(disabledDriver.token))
        .expect(200);
      expect(pendingQr.body).toMatchObject({ status: 'PENDING', qr: { url: null } });
      const sync = await request(ctx.server)
        .post(`/v1/admin/collections/${collectionId}/sync`)
        .set(bearer(admin.token))
        .expect(503);
      expect(sync.body.error.code).toBe(disabled);
      const cash = await collect(ctx, disabledDriver, tripId, {
        method: 'CASH',
        amountPaise: 20_000,
      }).expect(503);
      expect(cash.body.error.code).toBe(disabled);
      await engine(ctx)
        .post(`/v1/internal/bookings/${bookingId}/cancel`)
        .send({ reason: 'Synthetic cancellation with an outstanding collection' })
        .expect(200);
      expect(await snapshot()).toEqual(before);
      expect(await ctx.prisma.paymentCollection.count({ where: { bookingId } })).toBe(1);
    } finally {
      await enabled.close();
    }
  });

  it('retains the frozen charges and commission basis when redeeming an earlier surcharged quote', async () => {
    const oldPricing = await createTestApp({
      configOverrides: { FARE_CUSTOMER_PLATFORM_FEE_BPS: '1000' },
    });
    try {
      const customer = await createCustomer(oldPricing);
      const pickup = { latitude: 26.2389, longitude: 73.0243 };
      const response = await request(oldPricing.server)
        .post('/v1/fare/quotes')
        .set(bearer(customer.token))
        .send({ pickup, drops: [pickup], vehicleCategory: category, weightKg: 1 })
        .expect(201);
      const quoteId = response.body.quoteId as string;
      const before = await ctx.prisma.fareQuote.findUniqueOrThrow({ where: { id: quoteId } });
      expect(before.customerPlatformFeePaise).toBeGreaterThan(0n);

      const registered = await engine(ctx)
        .post('/v1/internal/bookings')
        .send({
          externalRef: `ENG-${randomUUID()}`,
          customerSubject: customer.subject,
          quoteId,
          paymentMethod: 'PAY_AT_PICKUP',
        })
        .expect(201);
      expect(registered.body.payablePaise).toBe(Number(before.payablePaise));
      expect(registered.body.platformFeePaise).toBe(Number((before.farePaise + 5n) / 10n));
      const after = await ctx.prisma.fareQuote.findUniqueOrThrow({ where: { id: quoteId } });
      expect(after.redeemedAt).toEqual(expect.any(Date));
      expect({ ...after, redeemedAt: null }).toEqual(before);
    } finally {
      await oldPricing.close();
    }
  });
});
