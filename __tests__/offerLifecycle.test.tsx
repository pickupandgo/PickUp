import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState, Text } from 'react-native';
import { TripOfferSheet } from '../src/components/organisms/TripOfferSheet';
import { NewTripOfferScreen } from '../src/screens/trip/NewTripOfferScreen';
import { incomingOffers } from '../src/services/trip/incomingOfferRuntime';
import type { ActiveTrip, TripOffer } from '../src/types/trip';

let mockUid = 'driver-a';
const mockAccept = jest.fn<Promise<ActiveTrip>, [string]>();
const mockFetch = jest.fn<Promise<TripOffer[]>, [string]>();
const mockDecline = jest.fn<Promise<void>, [string]>();

jest.mock('../src/services/trip/incomingOfferRuntime', () => {
  const { IncomingOffers } = jest.requireActual('../src/services/trip/IncomingOffers');
  return { incomingOffers: new IncomingOffers({
    uid: () => mockUid,
    availability: async () => {},
    fetch: (uid: string) => mockFetch(uid),
    accept: (id: string) => mockAccept(id),
    decline: (id: string) => mockDecline(id),
    now: () => Date.now(),
  }) };
});
jest.mock('../src/components/organisms/TripOfferSheet', () => ({ TripOfferSheet: 'OfferSheet' }));
jest.mock('../src/location', () => ({ useDriverLocation: () => ({ currentLocation: null }) }));

const offer = (id: string): TripOffer => ({
  id, offerId: `${id}-attempt`, expiresAt: Date.now() + 60_000, estimatedEarning: 100, currency: 'INR',
  pickupStop: { id: 'pickup', type: 'pickup', status: 'current', label: 'Pickup', address: 'Test pickup', latitude: 26.2, longitude: 73 },
  dropStops: [], totalDistanceKm: 1, loadType: 'other', vehicleType: 'MINI_TRUCK',
});

let view: Renderer.ReactTestRenderer | undefined;
const render = async () => {
  const navigation = { navigate: jest.fn(), popToTop: jest.fn() };
  await act(async () => {
    view = Renderer.create(<NewTripOfferScreen navigation={navigation as never}
      route={{ params: { offer: offer('route-only'), driverId: 'driver-a' } } as never} />);
  });
  return { root: view!.root, navigation };
};

const originalAppState = AppState.currentState;
beforeEach(() => {
  jest.resetAllMocks();
  AppState.currentState = 'active';
  mockUid = 'driver-a';
  mockFetch.mockResolvedValue([]);
  incomingOffers.reset();
  incomingOffers.setForeground(true);
  incomingOffers.start(mockUid);
});
afterEach(async () => {
  await act(async () => view?.unmount());
  view = undefined;
  AppState.currentState = originalAppState;
});

test('a legacy route cannot present or act on an offer supplied by route params', async () => {
  const { root, navigation } = await render();
  expect(root.findAllByType(TripOfferSheet)).toHaveLength(0);
  expect(root.findAllByType(Text).some(node => node.props.children === 'No pending request. New requests appear above your tabs.')).toBe(true);
  expect(mockAccept).not.toHaveBeenCalled();
  expect(navigation.navigate).not.toHaveBeenCalled();
});

test('the compatibility route uses the live inbox and navigates once after confirmation', async () => {
  const live = offer('live');
  mockFetch.mockResolvedValue([live]);
  await incomingOffers.refresh();
  const { root, navigation } = await render();
  const sheet = root.findByType(TripOfferSheet);
  expect(sheet.props.offer).toBe(live);
  let resolve!: (trip: ActiveTrip) => void;
  mockAccept.mockReturnValue(new Promise(done => { resolve = done; }));
  await act(async () => { sheet.props.onAccept(); sheet.props.onAccept(); });
  expect(mockAccept.mock.calls).toEqual([['live']]);
  expect(navigation.navigate).not.toHaveBeenCalled();

  await act(async () => { resolve({ id: 'confirmed-trip' } as ActiveTrip); });
  expect(navigation.navigate.mock.calls).toEqual([['ActiveTrip', { tripId: 'confirmed-trip' }]]);
});
