import { TripsService } from './trips.service';
import { loadConfig } from '../config/engine-config';

jest.mock('../prisma/locks', () => ({ lockBooking: jest.fn() }));

describe('temporary controlled test cancellation', () => {
  let service: TripsService, bundle: any, tx: any, outbox: any;
  const setup = (pairs?: string[]) => {
    bundle = {
      booking: { id: 'booking', customerSubject: 'customer' },
      trip: {
        id: 'trip',
        bookingId: 'booking',
        driverSubject: 'driver',
        status: 'DROP_PROGRESS',
      },
      stops: [{ id: 'stop', status: 'ARRIVED' }],
    };
    tx = {
      engineTrip: {
        update: jest.fn(({ data }) => Object.assign(bundle.trip, data)),
      },
      engineBooking: {
        update: jest.fn(({ data }) => Object.assign(bundle.booking, data)),
      },
      engineStop: { updateMany: jest.fn() },
    };
    outbox = {
      supersedePendingCommands: jest.fn(),
      enqueue: jest.fn().mockResolvedValue('event'),
    };
    service = new TripsService(
      {
        runInTransaction: (work: (tx: any) => Promise<unknown>) => work(tx),
      } as any,
      outbox,
      {} as any,
      { markAvailable: jest.fn() } as any,
      { testCancellationPairs: pairs } as any,
    );
    jest
      .spyOn(service as any, 'locate')
      .mockResolvedValue({ bookingId: 'booking' });
    jest.spyOn(service as any, 'loadIn').mockImplementation(() => bundle);
    jest.spyOn(service as any, 'load').mockImplementation(() => bundle);
    jest.spyOn(service as any, 'reported').mockResolvedValue({ changed: true });
  };
  it.each([
    undefined,
    [],
    ['another-customer:driver'],
    ['customer:another-driver'],
  ])(
    'denies missing or nonmatching test allowlists before any write',
    async (pairs) => {
      setup(pairs);
      await expect(
        service.cancelTrip('trip', 'driver', 'test cancellation', true),
      ).rejects.toThrow('not enabled');
      expect(tx.engineTrip.update).not.toHaveBeenCalled();
      expect(outbox.enqueue).not.toHaveBeenCalled();
    },
  );
  it('uses the existing cancellation/outbox path for the exact assigned test pair', async () => {
    setup(['customer:driver']);
    await service.cancelTrip('trip', 'driver', 'test cancellation', true);
    expect(bundle.trip.status).toBe('CANCELLED');
    expect(bundle.booking.status).toBe('CANCELLED');
    expect(outbox.enqueue).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ kind: 'CANCEL', mode: 'EVENT' }),
    );
  });
  it('does not let the customer use the driver-only test override', async () => {
    setup(['customer:driver']);
    await expect(
      service.cancelTrip('trip', 'customer', 'test cancellation', true),
    ).rejects.toThrow('not enabled');
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });
  it('keeps normal after-pickup cancellation restricted even for test pairs', async () => {
    setup(['customer:driver']);
    await expect(
      service.cancelTrip('trip', 'driver', 'normal cancellation'),
    ).rejects.toThrow();
    expect(tx.engineTrip.update).not.toHaveBeenCalled();
  });
  it('never reopens a completed trip and keeps repeated cancellation idempotent', async () => {
    setup(['customer:driver']);
    bundle.trip.status = 'COMPLETED';
    await expect(
      service.cancelTrip('trip', 'driver', 'test cancellation', true),
    ).rejects.toThrow();
    bundle.trip.status = 'CANCELLED';
    await service.cancelTrip('trip', 'driver', 'test cancellation', true);
    expect(tx.engineTrip.update).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });
  it('defaults configuration to disabled and rejects malformed/wildcard pairs', () => {
    const base = {
      DATABASE_URL: 'postgresql://test:test@localhost/test',
      AUTH_ISSUER: 'https://issuer.example',
      AUTH_AUDIENCE: 'test',
      PAYMENT_BACKEND_URL: 'https://backend.example',
      PAYMENT_BACKEND_INTERNAL_API_KEY: 'a'.repeat(32),
    };
    expect(loadConfig(base).testCancellationPairs).toEqual([]);
    expect(
      loadConfig({ ...base, TEST_CANCELLATION_PAIRS: 'customer:driver' })
        .testCancellationPairs,
    ).toEqual(['customer:driver']);
    expect(() =>
      loadConfig({ ...base, TEST_CANCELLATION_PAIRS: '*:driver' }),
    ).toThrow('TEST_CANCELLATION_PAIRS');
  });
});
