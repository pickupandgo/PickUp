/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Platform, Text } from 'react-native';
import App from '../App';
import { env } from '../src/config/env';

test('renders correctly', async () => {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(<App />);
  });
  await ReactTestRenderer.act(() => renderer.unmount());
});

test('an iOS release with missing services never opens the demo flow', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.replaceProperty(
    globalThis as typeof globalThis & { __DEV__: boolean },
    '__DEV__',
    false,
  );
  jest.replaceProperty(env, 'API_BASE_URL', undefined);
  jest.replaceProperty(env, 'PAYMENTS_API_BASE_URL', undefined);
  let renderer: ReactTestRenderer.ReactTestRenderer | undefined;
  try {
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<App />);
    });
    expect(
      renderer!.root.findAllByType(Text).map(node => node.props.children),
    ).toContain('Service unavailable');
  } finally {
    if (renderer) await ReactTestRenderer.act(() => renderer?.unmount());
    jest.restoreAllMocks();
  }
});
