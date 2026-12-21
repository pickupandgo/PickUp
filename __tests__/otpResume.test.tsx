import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {TextInput} from 'react-native';
import {UnifiedAuthScreen} from '../src/screens/auth/UnifiedAuthScreen';

const mockActive = jest.fn();
jest.mock('../src/services/auth/AuthService', () => ({
  AuthService: {getInstance: () => ({hasActiveSession: mockActive, getRemainingCooldown: () => 45})},
  formatToE164: (phone: string) => '+91' + phone,
  usePhoneCooldown: () => ({cooldownRemaining: 45, isCoolingDown: true}),
}));
jest.mock('react-native-safe-area-context', () => ({SafeAreaView: 'SafeAreaView'}));
test.each([false, true])('cooldown allows entry only with a pending SMS (%s)', async active => {
  mockActive.mockReturnValue(active);
  const send = jest.fn();
  const navigate = jest.fn();
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<UnifiedAuthScreen navigation={{navigate}} onSendOtp={send} />);
  });
  await act(async () => tree.root.findByType(TextInput).props.onChangeText('9000000000'));
  const button = tree.root.findAll(n => n.props.accessibilityRole === 'button' && typeof n.props.onPress === 'function')[0];
  expect(button.props.disabled).toBe(!active);
  await act(async () => button.props.onPress());
  expect(send).not.toHaveBeenCalled();
  expect(navigate).toHaveBeenCalledTimes(active ? 1 : 0);
  if (active) expect(navigate).toHaveBeenCalledWith('OTPVerification', expect.objectContaining({phone: '+919000000000'}));
  await act(async () => tree.unmount());
});
