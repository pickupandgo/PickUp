import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { useCollectableTrips } from '../src/hooks/useCollectableTrips';

const mockList = jest.fn();
jest.mock('../src/services/payments', () => ({ getPaymentsApi: () => ({ listActiveTrips: mockList }) }));
jest.mock('../src/services/payments/collectionFlow', () => ({ isCollectable: () => true }));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (fn: () => void) => require('react').useEffect(fn, [fn]),
}));

test('collection polling pauses, ignores stale responses and hides invalid payment prompts', async () => {
  jest.useFakeTimers();
  const prev = AppState.currentState;
  AppState.currentState = 'active';
  let change!: (state: AppStateStatus) => void;
  const remove = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
    change = fn as typeof change;
    return { remove };
  });
  let resolve!: (v: unknown[]) => void;
  mockList.mockReturnValueOnce(new Promise(done => { resolve = done; }))
    .mockResolvedValueOnce([{ tripId: 'current' }]).mockRejectedValueOnce(new Error('offline'));
  let ids: string[] = [];
  function Screen() {
    ids = useCollectableTrips({pollIntervalMs: 1000}).map(t => t.tripId);
    return null;
  }
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(async () => { tree = Renderer.create(<Screen />); });
    await act(async () => { jest.advanceTimersByTime(3000); change('background'); jest.advanceTimersByTime(3000); });
    expect(mockList).toHaveBeenCalledTimes(1);
    await act(async () => { change('active'); });
    await act(async () => { resolve([{ tripId: 'previous' }]); });
    expect(ids).toEqual(['current']);
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(ids).toEqual([]);
  } finally {
    await act(async () => { tree?.unmount(); });
    AppState.currentState = prev;
    jest.restoreAllMocks();
    jest.useRealTimers();
  }
  expect(remove).toHaveBeenCalled();
});
