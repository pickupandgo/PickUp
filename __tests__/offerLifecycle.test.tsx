import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { NewTripOfferScreen } from '../src/screens/trip/NewTripOfferScreen';
import { EngineApiError } from '../src/services/engine/engineClient';
import { IncomingOffers } from '../src/services/trip/IncomingOffers';
import type { ActiveTrip, TripOffer } from '../src/types/trip';

let mockInbox: IncomingOffers;
let driverId: string;
const fetchOffers = jest.fn<Promise<TripOffer[]>, [string]>();
const accept = jest.fn<Promise<ActiveTrip>, [string]>();
const decline = jest.fn<Promise<void>, [string]>();

jest.mock('../src/services/trip/incomingOfferRuntime', () => ({
  get incomingOffers() { return mockInbox; },
}));
jest.mock('../src/components/organisms/TripOfferSheet', () => ({ TripOfferSheet: 'OfferSheet' }));
jest.mock('../src/components/atoms/Icon', () => 'Icon');
jest.mock('../src/location', () => ({ useDriverLocation: () => ({ currentLocation: null }) }));

const offer = (expiresAt = Date.now() + 60_000): TripOffer => ({
  id: 'ride-a', dispatchOfferId: 'offer-a', expiresAt, estimatedEarning: 100, currency: 'INR',
  pickupStop: { id: 'pickup', type: 'pickup', status: 'current', label: 'Pickup', address: 'Test pickup', latitude: 26.2, longitude: 73 },
  dropStops: [], totalDistanceKm: 1, loadType: 'other', vehicleType: 'Mini Truck',
});
const assigned = { id: 'confirmed-trip', rideId: 'ride-a' } as ActiveTrip;
const deferredTrip = () => {
  let resolve!: (trip: ActiveTrip) => void;
  const promise = new Promise<ActiveTrip>(done => { resolve = done; });
  return { promise, resolve };
};
let view: Renderer.ReactTestRenderer | undefined;
const sheet = () => view!.root.findByType('OfferSheet' as never).props;
const setup = async (value = offer(), serverOffers = [value]) => {
  const navigation = { navigate: jest.fn(), popToTop: jest.fn() };
  fetchOffers.mockResolvedValue(serverOffers);
  await mockInbox.refresh();
  await act(async () => {
    view = Renderer.create(<NewTripOfferScreen navigation={navigation as never}
      route={{ params: { offer: value, driverId } } as never} />);
  });
  return navigation;
};
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-11-07T10:00:00Z'));
  driverId = 'driver-a';
  accept.mockReset();
  fetchOffers.mockReset();
  decline.mockReset();
  mockInbox = new IncomingOffers({
    uid: () => driverId, now: () => Date.now(), fetch: fetchOffers,
    availability: async () => {}, accept, decline,
  });
  mockInbox.start(driverId);
});
afterEach(async () => {
  if (view) await act(() => view?.unmount());
  view = undefined;
  jest.useRealTimers();
});

test('duplicate taps wait for one confirmed acceptance even across the deadline', async () => {
  const pending = deferredTrip();
  accept.mockReturnValue(pending.promise);
  const navigation = await setup(offer(Date.now() + 1000));
  await act(async () => { sheet().onAccept(); sheet().onAccept(); });
  expect(accept).toHaveBeenCalledTimes(1);
  expect(sheet().busy).toBe(true);
  expect(navigation.navigate).not.toHaveBeenCalled();
  await act(() => { jest.setSystemTime(Date.now() + 2000); mockInbox.expire(); });
  expect(sheet().busy).toBe(true);
  await act(async () => pending.resolve(assigned));
  expect(navigation.navigate.mock.calls).toEqual([['ActiveTrip', { tripId: assigned.id }]]);
});

test.each([0, -1])('stale or missing route deadline %s cannot expose offer actions', async deadline => {
  await setup(offer(deadline));
  expect(view!.root.findAllByType('OfferSheet' as never)).toHaveLength(0);
  expect(view!.root.findAllByType(Text).some(node => /No pending request/.test(String(node.props.children)))).toBe(true);
  expect(accept).not.toHaveBeenCalled();
  expect(decline).not.toHaveBeenCalled();
});

test('wall clock expiry blocks a tap when the timer has not ticked', async () => {
  await setup();
  jest.setSystemTime(Date.now() + 120_000);
  await act(async () => sheet().onAccept());
  expect(accept).not.toHaveBeenCalled();
  expect(view!.root.findAllByType('OfferSheet' as never)).toHaveLength(0);
});

test('a timed-out acceptance leaves an actionable error and does not navigate or resubmit', async () => {
  accept.mockRejectedValue(new EngineApiError('TIMEOUT', 'timeout', 0));
  const navigation = await setup();
  await act(async () => sheet().onAccept());
  expect(accept).toHaveBeenCalledTimes(1);
  expect(sheet()).toMatchObject({ busy: false, error: expect.stringContaining('Unable to confirm') });
  expect(navigation.navigate).not.toHaveBeenCalled();
});

test('a declined offer disappears only after the server confirms the decline', async () => {
  decline.mockRejectedValueOnce(new EngineApiError('NETWORK_ERROR', 'offline', 0)).mockResolvedValueOnce(undefined);
  const navigation = await setup();
  await act(async () => sheet().onDecline());
  expect(sheet().error).toBeTruthy();
  await act(async () => sheet().onDecline());
  expect(view!.root.findAllByType('OfferSheet' as never)).toHaveLength(0);
  expect(decline).toHaveBeenCalledTimes(2);
  expect(navigation.navigate).not.toHaveBeenCalled();
});

test.each([409, 422])('server conflict or ineligibility (%s) never becomes an accepted UI', async status => {
  accept.mockRejectedValue(new EngineApiError('OFFER_UNAVAILABLE', 'Offer is unavailable', status));
  const navigation = await setup();
  await act(async () => sheet().onAccept());
  expect(sheet().error).toBeTruthy();
  expect(navigation.navigate).not.toHaveBeenCalled();
});

test('a late acceptance cannot navigate a new account', async () => {
  const pending = deferredTrip();
  accept.mockReturnValue(pending.promise);
  const navigation = await setup();
  await act(async () => sheet().onAccept());
  await act(async () => {
    driverId = 'driver-b';
    mockInbox.start(driverId);
    pending.resolve(assigned);
  });
  expect(navigation.navigate).not.toHaveBeenCalled();
});
