import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { TextInput, FlatList } from 'react-native';
import { CancellationProcessingScreen } from '../src/screens/trip/CancellationProcessingScreen';
import { CancellationReasonScreen } from '../src/screens/trip/CancellationReasonScreen';
import { CancellationResultScreen } from '../src/screens/trip/CancellationResultScreen';
import { TestCancellationButton } from '../src/components/molecules/TestCancellationButton';
import { PrimaryButton } from '../src/components/atoms/PrimaryButton';
import { env } from '../src/config/env';

let mockUid = 'driver';
const mockCancel = jest.fn(), mockClear = jest.fn();
jest.mock('../src/services/engine/dispatch', () => ({ getCurrentDriverId: () => mockUid }));
jest.mock('../src/services/trip/TripController', () => ({ TripController: { getInstance: () => ({ cancelTrip: mockCancel, clearTrip: mockClear }) } }));
jest.mock('../src/services/trip/tripErrors', () => ({ describeTripError: () => 'Server refused cancellation' }));
jest.mock('../src/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
jest.mock('../src/config/env', () => ({ env: { ENABLE_TEST_CANCELLATION: true } }));
jest.mock('../src/components/atoms/Icon', () => 'Icon');
let view: Renderer.ReactTestRenderer;
const navigation = { navigate: jest.fn(), replace: jest.fn(), popToTop: jest.fn(), goBack: jest.fn() };
const route = { params: { tripId: 'trip', reason: 'Photo verification stuck', testOnly: true } };
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
beforeEach(() => { jest.clearAllMocks(); mockUid = 'driver'; Object.assign(env, { ENABLE_TEST_CANCELLATION: true }); });
afterEach(async () => { if (view) await act(async () => view.unmount()); jest.useRealTimers(); });

test('waits for the actual response instead of simulating a two-second success', async () => {
  jest.useFakeTimers(); let resolve!: (value: unknown) => void;
  mockCancel.mockReturnValue(new Promise(yes => { resolve = yes; }));
  await act(async () => { view = Renderer.create(<CancellationProcessingScreen navigation={navigation as never} route={route as never} />); await settle(); });
  await act(async () => { jest.advanceTimersByTime(5000); await settle(); });
  expect(navigation.replace).not.toHaveBeenCalled();
  expect(mockCancel).toHaveBeenCalledWith('trip', 'Photo verification stuck', true);
  await act(async () => { resolve({ trip: { id: 'trip', engineStatus: 'CANCELLED' }, paymentSync: 'PENDING' }); await settle(); });
  expect(navigation.replace).toHaveBeenCalledWith('CancellationResult', expect.objectContaining({ success: true, syncPending: true }));
});
test('a refused cancellation never clears the trip or reports success', async () => {
  mockCancel.mockRejectedValue({ code: 'TEST_CANCELLATION_DISABLED' });
  await act(async () => { view = Renderer.create(<CancellationProcessingScreen navigation={navigation as never} route={route as never} />); await settle(); });
  expect(navigation.replace).toHaveBeenCalledWith('CancellationResult', expect.objectContaining({ success: false, message: expect.stringContaining('not enabled') }));
  expect(mockClear).not.toHaveBeenCalled();
});
test('a late response cannot navigate a different signed-in account', async () => {
  let resolve!: (value: unknown) => void; mockCancel.mockReturnValue(new Promise(yes => { resolve = yes; }));
  await act(async () => { view = Renderer.create(<CancellationProcessingScreen navigation={navigation as never} route={route as never} />); await settle(); });
  mockUid = 'another-driver';
  await act(async () => { resolve({ trip: { id: 'trip', engineStatus: 'CANCELLED' } }); await settle(); });
  expect(navigation.replace).not.toHaveBeenCalled();
});
test('Other sends the entered explanation, not the placeholder reason id', async () => {
  await act(async () => { view = Renderer.create(<CancellationReasonScreen navigation={navigation as never} route={route as never} />); });
  await act(async () => { const list = view.root.findByType(FlatList); list.props.renderItem({ item: list.props.data.find((item: { id: string }) => item.id === 'other') }).props.onPress(); });
  expect(view.root.findByType(PrimaryButton).props.disabled).toBe(true);
  await act(async () => view.root.findByType(TextInput).props.onChangeText('  Photo verification stuck  '));
  await act(async () => view.root.findByType(PrimaryButton).props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('CancellationProcessing', expect.objectContaining({ reason: 'Photo verification stuck', testOnly: true }));
});
test('failed result leaves active state intact; success clears only its exact trip', async () => {
  await act(async () => { view = Renderer.create(<CancellationResultScreen navigation={navigation as never} route={{ params: { tripId: 'trip', success: false } } as never} />); });
  await act(async () => view.root.findByType(PrimaryButton).props.onPress()); expect(mockClear).not.toHaveBeenCalled();
  await act(async () => view.update(<CancellationResultScreen navigation={navigation as never} route={{ params: { tripId: 'trip', success: true } } as never} />));
  await act(async () => view.root.findByType(PrimaryButton).props.onPress()); expect(mockClear).toHaveBeenCalledWith('trip');
});
test('test-only button is hidden when the build flag is off', async () => {
  Object.assign(env, { ENABLE_TEST_CANCELLATION: false });
  await act(async () => { view = Renderer.create(<TestCancellationButton onPress={jest.fn()} />); });
  expect(view.toJSON()).toBeNull();
});
