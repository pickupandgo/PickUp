import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState } from 'react-native';
import { noteTabPress, useTabRefresh } from '../src/hooks/useTabRefresh';

let hook: ReturnType<typeof useTabRefresh>;
let tree: Renderer.ReactTestRenderer;
function Harness() { hook = useTabRefresh('WalletTab'); return null; }
const refresh = jest.fn();
function tap(ready = true) {
  noteTabPress('WalletTab');
  return hook.schedule(refresh, ready);
}
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  act(() => { tree = Renderer.create(<Harness />); });
});
afterEach(() => {
  hook.cancel();
  act(() => tree.unmount());
  jest.useRealTimers();
});
test('first load, failed reload and return from recharge are immediate', () => {
  tap()();
  tap(false)();
  hook.schedule(refresh, true)();
  expect(refresh).toHaveBeenCalledTimes(3);
});
test('rapid tab switches cancel warm refresh, staying loads once', () => {
  tap()();
  const blur = tap();
  jest.advanceTimersByTime(180);
  blur();
  jest.advanceTimersByTime(1000);
  expect(refresh).toHaveBeenCalledTimes(1);
  tap();
  const active = jest.mocked(AppState.addEventListener).mock.calls.filter(([event]) => event === 'change').slice(-1)[0][1];
  active('active');
  jest.advanceTimersByTime(501);
  expect(refresh).toHaveBeenCalledTimes(2);
});
test('background pauses the timer and manual refresh supersedes it', () => {
  tap()();
  tap();
  const change = jest.mocked(AppState.addEventListener).mock.calls.filter(([event]) => event === 'change').slice(-1)[0][1];
  change('background');
  jest.advanceTimersByTime(1000);
  expect(refresh).toHaveBeenCalledTimes(1);
  change('active');
  jest.advanceTimersByTime(501);
  expect(refresh).toHaveBeenCalledTimes(2);
  tap();
  hook.cancel();
  jest.advanceTimersByTime(1000);
  expect(refresh).toHaveBeenCalledTimes(2);
});
