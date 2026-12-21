import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Pressable, Text } from 'react-native';
import { RecoveryBoundary } from '../src/components/RecoveryBoundary';

jest.mock('react-native', () => Object.defineProperties({}, {
  ...Object.getOwnPropertyDescriptors(jest.requireActual('react-native')),
  Pressable: { value: 'Pressable' },
}));

test('a render failure offers an explicit remount without exposing the exception', async () => {
  let broken = true;
  function Child() {
    if (broken) throw new Error('private diagnostic');
    return <Text>Recovered</Text>;
  }
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  let tree!: Renderer.ReactTestRenderer;
  try {
    await act(async () => { tree = Renderer.create(<RecoveryBoundary><Child /></RecoveryBoundary>); });
    expect(JSON.stringify(tree.toJSON())).not.toContain('private diagnostic');
    broken = false;
    await act(async () => { tree.root.findByType(Pressable).props.onPress(); });
    expect(tree.root.findByType(Text).props.children).toBe('Recovered');
  } finally {
    await act(async () => tree?.unmount());
    log.mockRestore();
  }
});
