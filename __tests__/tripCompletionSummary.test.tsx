import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { TripCompletedScreen } from '../src/screens/trip/TripCompletedScreen';
import type { ActiveTrip } from '../src/types/trip';
import type { TripHistoryRecord } from '../src/types/tripHistory';
import { historyTrip, uuid } from '../__fixtures__/tripHistory';

jest.mock('../src/components/atoms/Icon', () => 'Icon');
let mockTrip: ActiveTrip | null = null;
let mockRecord: TripHistoryRecord | null = null;
jest.mock('../src/hooks/useActiveTrip', () => ({
  useLiveTrip: () => mockTrip,
  useTripResource: () => ({ status: 'ready', error: null, trip: mockTrip }),
}));
jest.mock('../src/hooks/useTripHistory', () => ({ useTripHistory: () => ({ items: mockRecord ? [mockRecord] : [], financeLoading: false }) }));
jest.mock('../src/hooks/useCollectableTrips', () => ({ useCollectableTrips: () => [] }));
jest.mock('../src/services/trip/TripController', () => ({ TripController: { getInstance: () => ({ clearTrip: jest.fn() }) } }));
let view: Renderer.ReactTestRenderer;
const props = { route: { params: { tripId: uuid(1) } }, navigation: { popToTop: jest.fn(), getParent: jest.fn() } } as unknown as React.ComponentProps<typeof TripCompletedScreen>;
const text = () => view.root.findAllByType(Text).map(node => node.props.children).flat(Infinity).join(' ');
beforeEach(() => { mockTrip = null; mockRecord = null; });
afterEach(async () => { if (view) await act(() => view.unmount()); });
test('missing trip never renders sample data or a successful completion', async () => {
  await act(() => { view = Renderer.create(<TripCompletedScreen {...props} />); });
  expect(text()).toContain('Completion has not been confirmed');
  expect(text()).not.toContain('₹'); expect(text()).not.toContain('Trip Completed!');
});
test('DELIVERED is not COMPLETED and customer fare is not Partner earnings', async () => {
  mockTrip = { id: uuid(1), status: 'drop_verified', engineStatus: 'DELIVERED', estimatedEarning: 99999, stops: [] } as unknown as ActiveTrip;
  await act(() => { view = Renderer.create(<TripCompletedScreen {...props} />); });
  expect(text()).toContain('Completion has not been confirmed');
  expect(text()).not.toContain('99999'); expect(text()).not.toContain('Trip Completed!');
});
test('an authenticated history record restores the confirmed summary after the live trip is cleared', async () => {
  mockRecord = historyTrip({ weight: 10 });
  await act(() => { view = Renderer.create(<TripCompletedScreen {...props} />); });
  expect(text()).toContain('Trip Completed!'); expect(text()).toContain('10 kg');
  expect(text()).toContain('Backend pickup address'); expect(text()).toContain('Backend second drop');
  expect(text()).toContain('Model and registration were not recorded'); expect(text()).toContain('Earnings unavailable');
});
test('confirmed passenger completion has no cargo weight or delivery photo section', async () => {
  mockRecord = historyTrip({ vehicleType: 'PASSENGER_AUTO', weight: 0, stops: [{ id: uuid(6), sequence: 1, location: { address: 'Destination' }, status: 'DELIVERED' }] });
  await act(() => { view = Renderer.create(<TripCompletedScreen {...props} />); });
  expect(text()).toContain('Trip Completed!');
  expect(text()).toContain('Passenger Auto Rickshaw');
  expect(text()).not.toContain('Weight');
  expect(text()).not.toContain('Delivery evidence');
});
test('a completed record for a different trip cannot restore the requested summary', async () => {
  mockRecord = historyTrip({ id: uuid(99) });
  await act(() => { view = Renderer.create(<TripCompletedScreen {...props} />); });
  expect(text()).toContain('Completion has not been confirmed');
  expect(text()).not.toContain('Backend pickup address'); expect(text()).not.toContain('Trip Completed!');
});
