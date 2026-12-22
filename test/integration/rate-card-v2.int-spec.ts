import { readFileSync } from 'node:fs';
import request from 'supertest';
import { RoutingService } from '../../src/routing/routing.service';
import {
  bearer,
  createAdmin,
  createCustomer,
  createFeeRule,
  type TestCustomer,
} from '../helpers/fixtures';
import { engine } from '../helpers/flows';
import { createTestApp, type TestContext } from '../helpers/test-app';

describe('new rate card through authenticated quote and booking APIs', () => {
  let ctx: TestContext;
  let customer: TestCustomer;
  const pickup = { latitude: 26.24, longitude: 73.02 };
  const drops = [
    { latitude: 26.25, longitude: 73.03 },
    { latitude: 26.26, longitude: 73.05 },
    { latitude: 26.28, longitude: 73.06 },
  ];
  let distances: jest.SpyInstance;
  beforeAll(async () => {
    ctx = await createTestApp({ configOverrides: { FARE_CUSTOMER_PLATFORM_FEE_BPS: '1000' } });
    const admin = await createAdmin(ctx);
    customer = await createCustomer(ctx);
    await createFeeRule(ctx.prisma, { category: null });
    distances = jest
      .spyOn(ctx.app.get(RoutingService), 'fareLegDistances')
      .mockResolvedValue([3000, 4000, 2000]);
    await request(ctx.server)
      .post('/v1/admin/pricing-versions')
      .set(bearer(admin.token))
      .send({
        model: 'ROUTE_SLAB_V2',
        code: 'RATE-CARD-V2-TEST',
        config: JSON.parse(readFileSync('pricing/multiple-ride-rate-card-v2.json', 'utf8')),
        reason: 'Isolated rate card integration test',
      })
      .expect(201);
  });
  afterAll(async () => {
    await ctx?.close();
  });
  const quote = (vehicleCategory: string, weightKg: number, selectedDrops = drops) =>
    request(ctx.server)
      .post('/v1/fare/quotes')
      .set(bearer(customer.token))
      .send({ pickup, drops: selectedDrops, vehicleCategory, weightKg });

  it('uses trusted road distances, charges the base once, adds existing fee, persists exact amounts', async () => {
    const result = await quote('TWO_WHEELER', 10).expect(201);
    expect(result.body).toMatchObject({
      distanceMeters: 9000,
      deliveryFarePaise: 7800,
      customerPlatformFeePaise: 780,
      payablePaise: 8580,
      taxPaise: 0,
    });
    expect(result.body.drops.map((stop: { payablePaise: number }) => stop.payablePaise)).toEqual([
      3135, 3685, 1760,
    ]);
    const registered = await engine(ctx)
      .post('/v1/internal/bookings')
      .send({
        externalRef: 'RATE-CARD-GOODS-TEST',
        customerSubject: customer.subject,
        quoteId: result.body.quoteId,
        paymentMethod: 'PAY_AT_DELIVERY',
      })
      .expect(201);
    const frozen = await ctx.prisma.booking.findUniqueOrThrow({
      where: { id: registered.body.bookingId },
      include: { stops: { orderBy: { sequence: 'asc' } } },
    });
    expect(frozen.finalFareMinor).toBe(8580n);
    expect(frozen.stops.map((stop) => stop.payablePaise)).toEqual([3135n, 3685n, 1760n]);
  });
  it('persists a single-destination passenger fare with zero goods weight', async () => {
    distances.mockResolvedValueOnce([8000]);
    const result = await quote('PASSENGER_AUTO', 0, [drops[0]!]).expect(201);
    expect(result.body).toMatchObject({
      weightKg: 0,
      deliveryFarePaise: 13580,
      taxPaise: 0,
      customerPlatformFeePaise: 1358,
      payablePaise: 14938,
    });
    await engine(ctx)
      .post('/v1/internal/bookings')
      .send({
        externalRef: 'RATE-CARD-PASSENGER-TEST',
        customerSubject: customer.subject,
        quoteId: result.body.quoteId,
        paymentMethod: 'PAY_AT_DELIVERY',
      })
      .expect(201);
  });
  it('rejects passenger multi-drop and goods weight in a passenger booking', async () => {
    await quote('PASSENGER_AUTO', 0).expect(400);
    await quote('PASSENGER_BIKE', 1, [drops[0]!]).expect(400);
  });
});
