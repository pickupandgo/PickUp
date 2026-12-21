import { TrackingService, recoverTrackedTrip, type TrackingDependencies } from '../src/services/tracking/TrackingService';
import type { ActiveTrip } from '../src/types/trip';

jest.mock('../src/services/trip/TripController', () => ({ TripController: {} }));
jest.mock('../src/services/trip/TripService', () => ({ TripService: {} }));
jest.mock('../src/services/tracking/TrackingAdapter', () => ({ TrackingAdapter: {} }));
const trip = (status = 'IN_TRANSIT') => ({ id: 'trip-a', status: status === 'COMPLETED' ? 'completed' : 'in_transit', engineStatus: status } as ActiveTrip);
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
function setup() {
  let notify: (value: ActiveTrip | null) => void = () => {};
  const configure = jest.fn(async (_enabled: boolean, _tripId: string | null) => {}), recover = jest.fn(async (): Promise<ActiveTrip | null> => null);
  const apply = jest.fn((value: ActiveTrip | null) => notify(value));
  const deps: TrackingDependencies = { configure, recover, subscribe: listener => { notify = listener; return jest.fn(); }, apply };
  return { service: new TrackingService(deps), configure, recover, apply, notify: (v: ActiveTrip | null) => notify(v) };
}
beforeEach(() => jest.useFakeTimers());
it('restores explicit Online preference and detaches React without stopping native sharing', async () => {
  const configure = jest.fn(async () => {});
  const saveOnline = jest.fn(async () => {});
  const availability = jest.fn(async () => {});
  const service = new TrackingService({ configure, recover: async () => null, apply: () => {},
    subscribe: () => () => {}, loadOnline: async () => true, saveOnline, availability });
  service.startSession(); await settle();
  expect(service.getOnline()).toBe(true);
  expect(configure).toHaveBeenLastCalledWith(true, null);
  configure.mockClear();
  service.detachSession(); await settle();
  expect(configure).not.toHaveBeenCalled();
  expect(saveOnline).not.toHaveBeenCalled();
  expect(availability).not.toHaveBeenCalled();
});
it('keeps failed Offline pending and never re-advertises after failed persistence', async () => {
  const availability = jest.fn(async () => {}), saveOnline = jest.fn(async () => {});
  const service = new TrackingService({ configure: async () => {}, recover: async () => null, apply: () => {},
    subscribe: () => () => {}, loadOnline: async () => true, saveOnline, availability });
  service.startSession(); await settle();
  availability.mockRejectedValueOnce(new Error('network'));
  await expect(service.setOnline(false)).rejects.toThrow('network');
  expect(service.getOnline()).toBe(true);
  saveOnline.mockRejectedValueOnce(new Error('storage'));
  await expect(service.setOnline(false)).rejects.toThrow('storage');
  expect(availability).toHaveBeenLastCalledWith(false);
  expect(service.getOnline()).toBe(false);
  expect(service.getOfflinePending()).toBe(true);
  service.detachSession();
});
it('keeps the Driver Offline while native startup is pending and rolls back a failed start', async () => {
  const configure = jest.fn(async (_enabled: boolean, _tripId: string | null) => {});
  const availability = jest.fn(async () => {}), saveOnline = jest.fn(async () => {});
  const service = new TrackingService({ configure, recover: async () => null, apply: () => {},
    subscribe: () => () => {}, loadOnline: async () => false, saveOnline, availability });
  service.startSession(); await settle();

  let failStart!: (error: Error) => void;
  configure.mockImplementationOnce(() => new Promise((_resolve, reject) => { failStart = reject; }));
  const goingOnline = service.setOnline(true);
  await settle();
  expect(configure).toHaveBeenLastCalledWith(true, null);
  expect(service.getOnline()).toBe(false);
  failStart(new Error('location subscription failed'));
  await expect(goingOnline).rejects.toThrow('location subscription failed');
  expect(saveOnline).toHaveBeenLastCalledWith(false);
  expect(availability).toHaveBeenLastCalledWith(false);
  expect(service.getOnline()).toBe(false);

  await service.setOnline(true);
  expect(service.getOnline()).toBe(true);
  await service.stopSession();
});
it('stops native sharing on logout when saving the Offline preference fails', async () => {
  const configure = jest.fn(async () => {});
  const service = new TrackingService({ configure, recover: async () => null, apply: () => {},
    subscribe: () => () => {}, loadOnline: async () => true,
    saveOnline: async () => { throw new Error('storage'); } });
  service.startSession(); await settle();
  await expect(service.logout()).rejects.toThrow('storage');
  expect(configure).toHaveBeenLastCalledWith(false, null);
  expect(service.getOnline()).toBe(false);
});
afterEach(() => { jest.clearAllTimers(); jest.useRealTimers(); });
it('checks for an active trip every 15 seconds while signed in, even while Offline', async () => {
  const h = setup(); h.service.startSession(); await settle();
  expect(h.service.getOnline()).toBe(false);
  expect(h.recover).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(14_999); await settle();
  expect(h.recover).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(1); await settle();
  expect(h.recover).toHaveBeenCalledTimes(2);
  await h.service.stopSession();
  jest.advanceTimersByTime(15_000); await settle();
  expect(h.recover).toHaveBeenCalledTimes(2);
});
it('has one publisher through acceptance, navigation-equivalent subscriptions and all trip stages', async () => {
  const h = setup(); h.service.startSession(); h.service.startSession(); await settle();
  await h.service.setOnline(true); h.notify(trip('DRIVER_ASSIGNED')); await settle();
  for (const state of ['DRIVER_ARRIVED', 'PICKUP_VERIFIED', 'IN_TRANSIT', 'DROP_PROGRESS']) { h.notify(trip(state)); await settle(); }
  expect(h.configure.mock.calls.filter(([enabled, id]) => enabled && id === 'trip-a')).toHaveLength(1);
  await h.service.setOnline(false);
  expect(h.configure).toHaveBeenLastCalledWith(true, 'trip-a');
  h.notify(trip('COMPLETED')); await settle();
  expect(h.configure).toHaveBeenLastCalledWith(false, null);
  await h.service.stopSession();
});
it('retains active sharing through a failed recovery and recovers an existing trip at startup', async () => {
  const h = setup(); h.recover.mockResolvedValueOnce(trip()); h.service.startSession(); await settle();
  expect(h.configure).toHaveBeenLastCalledWith(true, 'trip-a');
  h.recover.mockRejectedValueOnce(new Error('offline')); await h.service.recover();
  expect(h.configure).toHaveBeenLastCalledWith(true, 'trip-a');
  await h.service.stopSession(); expect(h.configure).toHaveBeenLastCalledWith(false, null);
});
it('does not apply a recovery response after signout or after a newer trip event', async () => {
  const h = setup(); let resolve!: (v: ActiveTrip | null) => void;
  h.recover.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  h.service.startSession(); h.notify(trip()); await settle(); resolve(null); await settle();
  expect(h.configure).toHaveBeenLastCalledWith(true, 'trip-a');
  await h.service.stopSession();
});
it('ignores a startup recovery that finishes after signout', async () => {
  const h = setup(); let resolve!: (v: ActiveTrip | null) => void;
  h.recover.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  h.service.startSession(); await h.service.stopSession();
  resolve(trip()); await settle();
  expect(h.configure).toHaveBeenLastCalledWith(false, null);
});

it('restores a cancellation from the known trip when the active index becomes empty', async () => {
  const cancelled = { ...trip(), status: 'cancelled', engineStatus: 'CANCELLED' } as ActiveTrip;
  const service = { getActiveTrip: jest.fn(async () => null), getTripById: jest.fn(async () => cancelled) };
  expect(await recoverTrackedTrip(service, () => trip())).toBe(cancelled);
  expect(service.getTripById).toHaveBeenCalledWith('trip-a');
  service.getTripById.mockClear();
  expect(await recoverTrackedTrip(service, () => cancelled)).toBeNull();
  expect(service.getTripById).not.toHaveBeenCalled();
});

it('authoritative empty recovery retires subscribed trip state as well as native tracking', async () => {
  const h = setup(); h.recover.mockResolvedValueOnce(trip()); h.service.startSession(); await settle();
  h.recover.mockResolvedValueOnce(null); await h.service.recover(); await settle();
  expect(h.apply).toHaveBeenLastCalledWith(null);
  expect(h.configure).toHaveBeenLastCalledWith(false, null);
  await h.service.stopSession();
});

it('keeps DELIVERED resumable until the engine confirms COMPLETED', async () => {
  const h = setup(); h.service.startSession(); await settle();
  h.notify(trip('DELIVERED')); await settle();
  expect(h.configure).toHaveBeenLastCalledWith(true, 'trip-a');
  h.notify(trip('COMPLETED')); await settle();
  expect(h.configure).toHaveBeenLastCalledWith(false, null);
  await h.service.stopSession();
});

it('an old-session finally cannot clear a new-session recovery', async () => {
  const h = setup(); let oldResolve!: (value: ActiveTrip | null) => void;
  let newResolve!: (value: ActiveTrip | null) => void;
  h.recover.mockReturnValueOnce(new Promise(resolve => { oldResolve = resolve; }));
  h.service.startSession(); await settle(); await h.service.stopSession();
  h.recover.mockReturnValueOnce(new Promise(resolve => { newResolve = resolve; }));
  h.service.startSession(); await settle(); oldResolve(trip()); await settle();
  h.service.recover(); expect(h.recover).toHaveBeenCalledTimes(2);
  newResolve({ ...trip(), id: 'trip-b' }); await settle();
  expect(h.configure).toHaveBeenLastCalledWith(true, 'trip-b');
  await h.service.stopSession();
});

it('holds a restored Online preference unconfirmed until Engine responds and follows remote Offline', async () => {
  let answer!: (online: boolean) => void;
  const readAvailability = jest.fn(() => new Promise<boolean>(resolve => { answer = resolve; }));
  const configure = jest.fn(async () => {});
  const saveOnline = jest.fn(async () => {});
  const service = new TrackingService({ configure, saveOnline, readAvailability, identity: () => 'partner',
    recover: async () => null, apply: () => {}, subscribe: () => () => {}, loadOnline: async () => true });
  service.startSession(); await settle(); await settle();
  expect(service.getUnconfirmed()).toBe(true);
  answer(true); await settle();
  expect(service.getUnconfirmed()).toBe(false);
  expect(service.getOnline()).toBe(true);
  const pending = service.recover(); await settle();
  answer(false); await pending;
  expect(service.getOnline()).toBe(false);
  expect(saveOnline).toHaveBeenCalledWith(false);
  expect(configure).toHaveBeenLastCalledWith(false, null);
  await service.stopSession();
});

it('ignores a late availability result after explicit Offline and never polls Offline presence', async () => {
  let resolve!: (available: boolean) => void;
  const readAvailability = jest.fn(() => new Promise<boolean>(yes => { resolve = yes; }));
  const service = new TrackingService({ configure: async () => {}, readAvailability, identity: () => 'partner',
    recover: async () => null, apply: () => {}, subscribe: () => () => {} });
  service.startSession(); await settle();
  await service.setOnline(true);
  const pending = service.recover(); await settle();
  await service.setOnline(false);
  resolve(true); await pending; await service.recover();
  expect(readAvailability).toHaveBeenCalledTimes(1);
  expect(service.getOnline()).toBe(false);
  await service.stopSession();
});

it('blocks queued Online commands across a Driver session change', async () => {
  const availability = jest.fn(async () => {});
  const service = new TrackingService({ configure: async () => {}, availability,
    recover: async () => null, apply: () => {}, subscribe: () => () => {} });
  service.startSession();
  const old = service.setOnline(true);
  service.detachSession(); service.startSession();
  await expect(old).rejects.toThrow('session changed');
  expect(availability).not.toHaveBeenCalled();
  await service.stopSession();
});

it('does not advertise a failed presence read as an online confirmation', async () => {
  const readAvailability = jest.fn(async () => true);
  const service = new TrackingService({ configure: async () => {}, readAvailability, identity: () => 'partner',
    recover: async () => null, apply: () => {}, subscribe: () => () => {} });
  service.startSession(); await settle(); await service.setOnline(true);
  readAvailability.mockRejectedValueOnce(new Error('network'));
  await service.recover(); expect(service.getUnconfirmed()).toBe(true);
  await service.recover(); expect(service.getUnconfirmed()).toBe(false);
  await service.stopSession();
});

it('stops idle GPS after a lost Offline response, then retries when the engine recovers', async () => {
  const configure = jest.fn(async (_enabled: boolean, _tripId: string | null) => {});
  const availability = jest.fn(async (_online: boolean) => {});
  const saveOnline = jest.fn(async (_online: boolean) => {});
  const service = new TrackingService({ configure, availability, saveOnline,
    recover: async () => null, apply: () => {}, subscribe: () => () => {} });
  service.startSession(); await settle(); await service.setOnline(true);
  availability.mockRejectedValueOnce(new Error('network'));
  await expect(service.setOnline(false)).rejects.toThrow('network');
  expect(service.getOfflinePending()).toBe(true);
  expect(configure).toHaveBeenLastCalledWith(false, null);
  expect(saveOnline).toHaveBeenLastCalledWith(false);
  await service.recover();
  expect(service.getOnline()).toBe(false);
  expect(service.getOfflinePending()).toBe(false);
  expect(availability.mock.calls).toEqual([[true],[false],[false]]);
  await service.stopSession();
});

it('continues tracking an active trip while Offline is pending', async () => {
  let notify!: (value: ActiveTrip | null) => void;
  const configure = jest.fn(async (_enabled: boolean, _tripId: string | null) => {});
  const service = new TrackingService({ configure, availability: async () => { throw new Error('network'); },
    loadOnline: async () => true, recover: async () => trip(), apply: value => notify(value),
    subscribe: listener => { notify = listener; return () => {}; } });
  service.startSession(); await settle(); await settle();
  await expect(service.setOnline(false)).rejects.toThrow('network');
  expect(configure).toHaveBeenLastCalledWith(true, 'trip-a');
  notify(null); await settle();
  expect(configure).toHaveBeenLastCalledWith(false, null);
  await service.stopSession();
});

it('reconciles a restored online preference to Offline when precise access was revoked', async () => {
  const configure = jest.fn(async (_on: boolean, _id: string | null) => {});
  const availability = jest.fn(async (_on: boolean) => {});
  const service = new TrackingService({ configure, availability, hasPreciseLocation: async () => false,
    loadOnline: async () => true, recover: async () => null, apply: () => {}, subscribe: () => () => {} });
  service.startSession();
  await service.recover();
  await service.recover();
  expect(availability.mock.calls).toEqual([[false]]);
  expect(configure).not.toHaveBeenCalledWith(true, null);
  expect(service.getOnline()).toBe(false);
  expect(service.getOfflinePending()).toBe(false);
  await service.stopSession();
});

it('pauses GPS without cancelling a trip, then restarts tracking after regrant', async () => {
  let allowed = false;
  let notify!: (value: ActiveTrip | null) => void;
  const availability = jest.fn(async (_on: boolean) => {});
  const configure = jest.fn(async (_on: boolean, _id: string | null) => {});
  const service = new TrackingService({ configure, availability, hasPreciseLocation: async () => allowed,
    loadOnline: async () => true, recover: async () => trip(), apply: value => notify(value),
    subscribe: listener => { notify = listener; return () => {}; } });
  service.startSession();
  await service.recover();
  expect(configure).toHaveBeenLastCalledWith(false, null);
  allowed = true;
  await service.recover();
  expect(configure).toHaveBeenLastCalledWith(true, 'trip-a');
  expect(availability).not.toHaveBeenCalled();
  await service.stopSession();
});
