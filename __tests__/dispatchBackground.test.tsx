import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState } from 'react-native';
import { useIncomingDriverDispatch } from '../src/hooks/useIncomingDriverDispatch';
import { incomingOffers } from '../src/services/trip/incomingOfferRuntime';

jest.mock('../src/services/engine/dispatch', () => ({ getCurrentDriverId: () => 'qa' }));
jest.mock('../src/services/trip/incomingOfferRuntime', () => ({
  incomingOffers: { start: jest.fn(), stop: jest.fn(), expire: jest.fn(), refresh: jest.fn() },
}));

function Inbox() {
  useIncomingDriverDispatch({ enabled: true });
  return null;
}

test('offer polling sleeps in background and resumes once, without losing the inbox', async () => {
  jest.useFakeTimers();
  let view!: Renderer.ReactTestRenderer;
  try {
    await act(async () => { view = Renderer.create(<Inbox />); });
    const change = jest.mocked(AppState.addEventListener).mock.calls.filter(([key]) => key === 'change').slice(-1)[0][1];
    change('active');
    const count = () => jest.mocked(incomingOffers.expire).mock.calls.length;
    const initial = count();
    change('background');
    jest.advanceTimersByTime(60000);
    expect(count()).toBe(initial);
    expect(incomingOffers.stop).not.toHaveBeenCalled();
    change('active');
    change('active');
    jest.advanceTimersByTime(6000);
    expect(count()).toBe(initial + 4);
    await act(async () => view.unmount());
    jest.advanceTimersByTime(6000);
    expect(count()).toBe(initial + 4);
    expect(incomingOffers.stop).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});
