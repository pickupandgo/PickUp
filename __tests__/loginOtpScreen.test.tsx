import React from 'react';
import Renderer, {act} from 'react-test-renderer';
import {StyleSheet, TextInput} from 'react-native';
import {OTPVerificationScreen} from '../src/screens/auth/OTPVerificationScreen';

jest.mock('../src/services/auth/AuthService', () => ({
  usePhoneCooldown: () => ({cooldownRemaining: 0, isCoolingDown: false}),
}));
jest.mock('../src/components/molecules/AppHeader', () => ({AppHeader: () => null}));
jest.mock('../src/components/atoms/PrimaryButton', () => ({PrimaryButton: () => null}));
jest.mock('react-native-safe-area-context', () => ({SafeAreaView: 'SafeAreaView'}));

const verify = jest.fn();
const resend = jest.fn();
let tree: Renderer.ReactTestRenderer;
const input = () => tree.root.findByType(TextInput);
beforeEach(async () => {
  jest.resetAllMocks();
  verify.mockResolvedValue(true);
  await act(async () => {
    tree = Renderer.create(<OTPVerificationScreen
      navigation={{goBack: jest.fn()} as any}
      route={{params:{phone:'+919000000000'}} as any}
      onVerifyOtp={verify} onResendOtp={resend}
    />);
  });
});
afterEach(async () => {await act(async () => tree.unmount());});

test('one native autofill target, numeric input, visible spam help and one verification', async () => {
  expect(StyleSheet.flatten(input().props.style).opacity).toBe(0);
  expect(input().props.autoFocus).toBe(true);
  expect(input().props.autoComplete).toMatch(/^(sms-otp|one-time-code)$/);
  expect(input().props.importantForAutofill).toBe('yes');
  expect(JSON.stringify(tree.toJSON())).toContain('Spam & blocked');
  await act(async () => input().props.onChangeText('02'));
  expect(verify).not.toHaveBeenCalled();
  await act(async () => {
    input().props.onChangeText('012 345');
    input().props.onChangeText('012 345');
  });
  expect(verify).toHaveBeenCalledTimes(1);
  expect(verify).toHaveBeenCalledWith('012345');
});
test('rejects excess digits and allows manual correction after invalid code', async () => {
  verify.mockResolvedValueOnce(false);
  await act(async () => input().props.onChangeText('12345678'));
  expect(verify).not.toHaveBeenCalled();
  await act(async () => input().props.onChangeText('123456'));
  expect(input().props.editable).toBe(true);
  await act(async () => input().props.onChangeText('12345'));
  await act(async () => input().props.onChangeText('123457'));
  expect(verify).toHaveBeenLastCalledWith('123457');
});
test('resending blocks verification and duplicate resends and clears old digits', async () => {
  let finish!: () => void;
  resend.mockReturnValue(new Promise<void>(resolve => {finish = resolve;}));
  const button = tree.root.findAll(node => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function')[0];
  await act(async () => {
    input().props.onChangeText('123');
    void button.props.onPress();
    void button.props.onPress();
    input().props.onChangeText('123456');
  });
  expect(input().props.editable).toBe(false);
  expect(resend).toHaveBeenCalledTimes(1);
  expect(verify).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(input().props.value).toBe('');
});

test('rapid native edits keep leading and repeated digits without selecting on focus', async () => {
  expect(input().props.selectTextOnFocus).toBe(false);
  const change = input().props.onChangeText;
  await act(async () => {
    for (const prefix of ['0', '00', '001', '0011', '00112', '001122']) change(prefix);
  });
  expect(input().props.value).toBe('001122');
  expect(verify).toHaveBeenCalledTimes(1);
  expect(verify).toHaveBeenCalledWith('001122');
});
