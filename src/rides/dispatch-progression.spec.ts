import { DriversService } from '../drivers/drivers.service';
import { RidesService } from './rides.service';
import { rideView } from './ride-views';

function setup() {
  const booking: any = {
    id: '00000000-0000-4000-8000-000000000001',
    customerSubject: 'customer',
    status: 'OPEN',
    vehicleCategory: 'MINI_TRUCK',
    pickupLatitude: 1,
    pickupLongitude: 2,
    searchExhaustedAt: null,
    nextDispatchAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    payablePaise: 100n,
    weightGrams: 10000,
    distanceMeters: 100,
  };
  const offers: any[] = [];
  const trips: any[] = [];
  const categories: Record<string, string | null> = {
    near: 'TWO_WHEELER',
    first: 'MINI_TRUCK',
    second: 'MINI_TRUCK',
  };
  let fail = false;
  const backend = {
    call: jest.fn().mockResolvedValue({ kind: 'OK' }),
    getDriverEligibilityForSubject: jest.fn((id: string) =>
      Promise.resolve(
        fail
          ? { kind: 'UNAVAILABLE' }
          : {
              kind: 'OK',
              value: {
                eligible: true,
                vehicleCategory: categories[id],
              },
            },
      ),
    ),
  };
  const tx: any = {
    $queryRaw: jest.fn(() => Promise.resolve([{ id: booking.id }])),
    engineBooking: {
      updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
      findUniqueOrThrow: jest.fn(() => Promise.resolve({ ...booking })),
      findUnique: jest.fn(() =>
        Promise.resolve({
          ...booking,
          stops: [],
          offers: [...offers].reverse(),
          trips: [...trips].reverse(),
        }),
      ),
      findMany: jest.fn(() =>
        Promise.resolve(
          booking.status === 'OPEN' &&
            !booking.searchExhaustedAt &&
            (!booking.nextDispatchAt || booking.nextDispatchAt <= new Date()) &&
            !offers.some(
              (o) => o.status === 'REQUESTED' && o.expiresAt > new Date(),
            )
            ? [booking]
            : [],
        ),
      ),
      update: jest.fn(({ data }: any) => {
        Object.assign(booking, data);
        return Promise.resolve(booking);
      }),
    },
    engineOffer: {
      updateMany: jest.fn(({ where, data }: any) => {
        offers
          .filter(
            (o) =>
              o.status === 'REQUESTED' && o.expiresAt <= where.expiresAt.lte,
          )
          .forEach((o) => Object.assign(o, data));
        return Promise.resolve({ count: 1 });
      }),
      findMany: jest.fn(({ where }: any) =>
        Promise.resolve(
          where.status
            ? [...offers]
                .reverse()
                .filter((o) => where.status.in.includes(o.status))
            : [...offers].reverse(),
        ),
      ),
      findFirst: jest.fn(({ where }: any) =>
        Promise.resolve(
          [...offers].reverse().find((offer) => {
            if (
              where.driverSubject &&
              offer.driverSubject !== where.driverSubject
            )
              return false;
            return typeof where.status === 'string'
              ? offer.status === where.status
              : where.status.in.includes(offer.status);
          }) ?? null,
        ),
      ),
      count: jest.fn(() => Promise.resolve(offers.length)),
      create: jest.fn(({ data }: any) => {
        const offer = { ...data, status: 'REQUESTED', createdAt: new Date() };
        offers.push(offer);
        return Promise.resolve(offer);
      }),
      update: jest.fn(({ where, data }: any) => {
        const offer = offers.find((o) => o.id === where.id);
        Object.assign(offer, data);
        return Promise.resolve(offer);
      }),
    },
    engineTrip: {
      findMany: jest.fn(() => Promise.resolve([])),
      findFirst: jest.fn(() => Promise.resolve(null)),
      create: jest.fn(({ data }: any) => {
        const trip = { ...data, status: 'ASSIGNED', createdAt: new Date() };
        trips.push(trip);
        return Promise.resolve(trip);
      }),
    },
  };
  let queue: Promise<unknown> = Promise.resolve();
  const prisma = {
    ...tx,
    runInTransaction: jest.fn((work: any) => {
      const result = queue.then(() => work(tx));
      queue = result.catch(() => undefined);
      return result;
    }),
  };
  const positions = [
    {
      subject: 'near',
      latitude: 1.0001,
      longitude: 2,
      capturedAt: BigInt(Date.now()),
    },
    {
      subject: 'first',
      latitude: 1.001,
      longitude: 2,
      capturedAt: BigInt(Date.now()),
    },
    {
      subject: 'second',
      latitude: 1.002,
      longitude: 2,
      capturedAt: BigInt(Date.now()),
    },
  ];
  const drivers = new DriversService(
    prisma as never,
    backend as never,
    {
      fresh: (id?: string) =>
        Promise.resolve(
          positions
            .filter((p) => !id || p.subject === id)
            .map((p) => ({ ...p, receivedAt: new Date(), accuracy: 5 })),
        ),
    } as never,
  );
  for (const id of ['near', 'first', 'second']) {
    drivers.markAvailable(id);
    // Client-supplied labels must not override the backend category.
    drivers.updateVehicleType(id, 'Mini Truck');
  }
  const outbox = {
    enqueue: jest.fn(() => Promise.resolve('outbox')),
    findPending: jest.fn(() => Promise.resolve(null)),
    flushBooking: jest.fn(() => Promise.resolve({ status: 'DELIVERED' })),
  };
  const createService = () =>
    new RidesService(
      prisma as never,
      backend as never,
      outbox as never,
      drivers,
      { viewForBooking: jest.fn(() => Promise.resolve(null)) } as never,
      { dispatch: { offerTtlSeconds: 15, pollIntervalMs: 0 } } as never,
    );
  return {
    service: createService(),
    restart: createService,
    drivers,
    booking,
    offers,
    trips,
    categories,
    tx,
    fail: () => {
      fail = true;
    },
    recover: () => {
      fail = false;
    },
  };
}

it('restricts road preview to a current offer and routes the frozen stops in order', async () => {
  const h = setup();
  await h.service['dispatch'](h.booking);
  const stops = [
    { latitude: 1.1, longitude: 2 },
    { latitude: 1.2, longitude: 2 },
  ];
  h.offers[0].booking = { ...h.booking, stops };
  const call = jest.fn().mockResolvedValue({
    kind: 'OK',
    body: {
      distanceMeters: 1200,
      durationSeconds: 120,
      encodedPolyline: 'hidden',
    },
  });
  Object.assign(h.service['backend'], { call });
  await expect(
    h.service.offerRoadRoute('second', h.booking.id),
  ).rejects.toThrow();
  expect(call).not.toHaveBeenCalled();
  const result = await h.service.offerRoadRoute('first', h.booking.id);
  expect(result.offerId).toBe(h.offers[0].id);
  expect(call.mock.calls[0][0].body.origin).toEqual({
    latitude: 1.001,
    longitude: 2,
  });
  expect(result.routes.delivery).toEqual({
    distanceMeters: 1200,
    durationSeconds: 120,
  });
  expect(call.mock.calls[1][0].body).toEqual({
    origin: { latitude: 1, longitude: 2 },
    waypoints: [stops[0]],
    destination: stops[1],
  });
  await expect(
    h.service.offerRoadRoute('first', h.booking.id),
  ).rejects.toThrow();
  expect(call).toHaveBeenCalledTimes(2);
});

it('notifies only once after a new offer and keeps it available if push fails', async () => {
  const h = setup();
  const call = jest.fn().mockRejectedValue(new Error('offline'));
  Object.assign(h.service['backend'], { call });
  await h.service['dispatch'](h.booking);
  await h.service['dispatch'](h.booking);
  expect(call).toHaveBeenCalledTimes(1);
  expect(call.mock.calls[0][0].body).toEqual({
    driverSubject: 'first',
    offerId: h.offers[0].id,
    expiresAt: h.offers[0].expiresAt.toISOString(),
  });
  expect(h.offers[0].status).toBe('REQUESTED');
});

it('skips a nearer incompatible vehicle even when its local label claims Mini Truck', async () => {
  const h = setup();
  await h.service['dispatch'](h.booking);
  expect(h.offers.map((o) => o.driverSubject)).toEqual(['first']);
});

it('skips the booking owner and refuses self-acceptance on a shared account', async () => {
  const h = setup();
  h.booking.customerSubject = 'first';
  await h.service['dispatch'](h.booking);
  expect(h.offers.map((offer) => offer.driverSubject)).toEqual(['second']);
  await expect(
    h.service.acceptRide('first', h.booking.id),
  ).rejects.toMatchObject({
    response: expect.objectContaining({ code: 'SELF_ASSIGNMENT' }),
  });
  expect(h.trips).toHaveLength(0);
});

it('expires the first offer and offers the next candidate from the server sweep without a POST', async () => {
  const h = setup();
  await h.service['dispatch'](h.booking);
  h.offers[0].expiresAt = new Date(Date.now() - 1);
  await h.service.progressDispatch();
  expect(h.offers.map((o) => [o.driverSubject, o.status])).toEqual([
    ['first', 'EXPIRED'],
    ['second', 'REQUESTED'],
  ]);
  expect(h.booking.searchExhaustedAt).toBeNull();
});

it('tries another driver immediately and re-offers at three minutes after a restart', async () => {
  jest.useFakeTimers();
  try {
    const h = setup();
    await h.service['dispatch'](h.booking);
    const rejectedAt = Date.now();
    const ride = await h.service.rejectRide('first', h.booking.id);
    expect(ride).toMatchObject({
      status: 'REQUESTED',
      searchStatus: 'OFFERED',
      offerRequestedAt: h.offers[1].createdAt.toISOString(),
      offerExpiresAt: h.offers[1].expiresAt.toISOString(),
    });
    expect(h.offers.map((o) => [o.driverSubject, o.status])).toEqual([
      ['first', 'REJECTED'],
      ['second', 'REQUESTED'],
    ]);
    expect(Number.isFinite(Date.parse(ride.serverTime))).toBe(true);
    jest.setSystemTime(rejectedAt + 15_000);
    await h.service.progressDispatch();
    expect(h.booking.searchExhaustedAt).toBeNull();
    expect(h.booking.nextDispatchAt).toEqual(new Date(rejectedAt + 180_000));
    expect(
      rideView(
        {
          booking: h.booking,
          stops: [],
          offers: [...h.offers].reverse(),
          trip: null,
        },
        new Date(),
      ),
    ).toMatchObject({ status: 'REQUESTED', searchStatus: 'SEARCHING' });

    const restarted = h.restart();
    jest.setSystemTime(rejectedAt + 179_999);
    h.drivers.markAvailable('first');
    await restarted.progressDispatch();
    await restarted['dispatch'](h.booking); // An explicit customer retry cannot skip the cooldown.
    expect(h.offers).toHaveLength(2);

    jest.setSystemTime(rejectedAt + 180_000);
    await Promise.all([
      restarted.progressDispatch(),
      restarted['dispatch'](h.booking),
    ]);
    expect(h.offers.map((o) => [o.driverSubject, o.status])).toEqual([
      ['first', 'REJECTED'],
      ['second', 'EXPIRED'],
      ['first', 'REQUESTED'],
    ]);
    expect(h.offers[2].id).not.toBe(h.offers[0].id);
    expect(h.booking.nextDispatchAt).toBeNull();

    await restarted.rejectRide('first', h.booking.id);
    expect(h.booking.nextDispatchAt).toEqual(new Date(rejectedAt + 360_000));
  } finally {
    jest.useRealTimers();
  }
});

it('reports exhaustion when the attempts timed out without an explicit rejection', async () => {
  const h = setup();
  await h.service['dispatch'](h.booking);
  h.offers[0].expiresAt = new Date(Date.now() - 1);
  await h.service.progressDispatch();
  h.offers[1].expiresAt = new Date(Date.now() - 1);
  await h.service.progressDispatch();
  expect(h.booking.searchExhaustedAt).toBeInstanceOf(Date);
  expect(h.booking.nextDispatchAt).toBeNull();
  expect(
    rideView(
      {
        booking: h.booking,
        stops: [],
        offers: [...h.offers].reverse(),
        trip: null,
      },
      new Date(),
    ),
  ).toMatchObject({ status: 'REJECTED', searchStatus: 'EXHAUSTED' });
});

it('does not re-offer a cancelled booking when its rejection cooldown ends', async () => {
  jest.useFakeTimers();
  try {
    const h = setup();
    h.drivers.markUnavailable('second');
    await h.service['dispatch'](h.booking);
    const rejectedAt = Date.now();
    await h.service.rejectRide('first', h.booking.id);
    expect(h.booking.nextDispatchAt).toEqual(new Date(rejectedAt + 180_000));
    h.booking.status = 'CANCELLED';

    jest.setSystemTime(rejectedAt + 180_000);
    h.drivers.markAvailable('first');
    await h.restart().progressDispatch();
    expect(h.offers).toHaveLength(1);
  } finally {
    jest.useRealTimers();
  }
});

it('does not classify a backend eligibility outage as exhausted search', async () => {
  const h = setup();
  h.fail();
  await h.service.progressDispatch();
  expect(h.offers).toHaveLength(0);
  expect(h.booking.searchExhaustedAt).toBeNull();
});

it('moves to the next driver if the first goes Offline during eligibility', async () => {
  const h = setup();
  const check = h.drivers.requireEligibleForNewWork.bind(h.drivers);
  jest
    .spyOn(h.drivers, 'requireEligibleForNewWork')
    .mockImplementation(async (...args) => {
      const result = await check(...args);
      if (args[0] === 'first')
        await h.drivers.updateAvailability('first', false);
      return result;
    });
  await h.service['dispatch'](h.booking);
  expect(h.offers.map((o) => o.driverSubject)).toEqual(['second']);
});

it('hides and refuses an outstanding offer after going Offline', async () => {
  const h = setup();
  await h.service['dispatch'](h.booking);
  await h.drivers.updateAvailability('first', false);
  await expect(
    h.service.findPendingForDriver('first', 'first'),
  ).resolves.toEqual([]);
  await expect(h.service.acceptRide('first', h.booking.id)).rejects.toThrow(
    'Driver is no longer available',
  );
  expect(h.trips).toHaveLength(0);
});

it('refuses an offer expiring during eligibility verification', async () => {
  jest.useFakeTimers();
  try {
    const h = setup();
    await h.service['dispatch'](h.booking);
    const check = h.drivers.requireEligibleForNewWork.bind(h.drivers);
    jest
      .spyOn(h.drivers, 'requireEligibleForNewWork')
      .mockImplementationOnce(async (...args) => {
        const result = await check(...args);
        jest.setSystemTime(h.offers[0].expiresAt);
        return result;
      });
    await expect(h.service.acceptRide('first', h.booking.id)).rejects.toThrow(
      'This offer has expired',
    );
    expect(h.trips).toHaveLength(0);
  } finally {
    jest.useRealTimers();
  }
});

it('rejects revoked or wrong-category eligibility at accept time', async () => {
  const h = setup();
  await h.service['dispatch'](h.booking);
  h.categories.first = 'TWO_WHEELER';
  await expect(h.service.acceptRide('first', h.booking.id)).rejects.toThrow();
  expect(h.trips).toHaveLength(0);
});

it('serializes concurrent dispatch and concurrent accepts into one offer and trip', async () => {
  const h = setup();
  await Promise.all([
    h.service['dispatch'](h.booking),
    h.service['dispatch'](h.booking),
  ]);
  expect(h.offers).toHaveLength(1);
  const result = await Promise.allSettled([
    h.service.acceptRide('first', h.booking.id),
    h.service.acceptRide('second', h.booking.id),
  ]);
  expect(h.trips).toHaveLength(1);
  expect(h.trips[0].driverSubject).toBe('first');
  expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
});

it('fails closed on an older eligibility response missing a verified category', async () => {
  const h = setup();
  h.categories.first = null;
  await expect(
    h.drivers.requireEligibleForNewWork('first', 'MINI_TRUCK'),
  ).rejects.toThrow();
});

it('retries after an eligibility outage rather than exhausting drivers removed only by that outage', async () => {
  const h = setup();
  h.fail();
  await h.service.progressDispatch();
  expect(h.drivers.findById('first').isAvailable).toBe(true);
  expect(h.booking.searchExhaustedAt).toBeNull();
});

it('resumes search after the eligibility service recovers', async () => {
  const h = setup();
  h.fail();
  await h.service.progressDispatch();
  h.recover();
  await h.service.progressDispatch();
  expect(h.offers.map((o) => o.driverSubject)).toEqual(['first']);
});

it('blocks revoked eligibility before creating an assignment', async () => {
  const h = setup();
  await h.service['dispatch'](h.booking);
  jest
    .spyOn(h.drivers, 'checkEligibility')
    .mockResolvedValue({ kind: 'INELIGIBLE' });
  await expect(h.service.acceptRide('first', h.booking.id)).rejects.toThrow();
  expect(h.trips).toHaveLength(0);
});

it('starts a server scan on bootstrap so an expired persisted offer progresses after restart', async () => {
  const h = setup();
  await h.service['dispatch'](h.booking);
  h.offers[0].expiresAt = new Date(Date.now() - 1);
  Object.assign(h.service['config'].dispatch, { pollIntervalMs: 1000 });
  try {
    h.service.onApplicationBootstrap();
    await h.service.progressDispatch();
    expect(h.offers[1].driverSubject).toBe('second');
  } finally {
    await h.service.onModuleDestroy();
  }
});
