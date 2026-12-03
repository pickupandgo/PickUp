import React from 'react';
import { Text, Pressable } from 'react-native';
import { env } from '../../config/env';
import { colors, typography } from '../../theme';

export function TestCancellationButton({
  onPress,
  disabled = false,
}: {
  onPress: () => void;
  disabled?: boolean;
}) {
  if (!env.ENABLE_TEST_CANCELLATION) return null;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Test cancel trip"
      accessibilityState={{ disabled }}
      accessibilityHint="Internal test accounts only. Does not issue a refund."
      style={{
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: '#E8AAA7',
        backgroundColor: '#FFF1F0',
        borderRadius: 10,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text
        style={{
          ...typography.labelSm,
          color: colors.error,
          fontWeight: '600',
        }}
      >
        Test: Cancel trip
      </Text>
    </Pressable>
  );
}
