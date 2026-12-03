import React from 'react';
import {
  Pressable,
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
} from 'react-native';
import {
  colors,
  typography,
  borderRadius,
  spacing,
  shadows,
} from '../../theme';
import Icon from './Icon';

export interface PrimaryButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly compact?: boolean;
  readonly iconName?: string;
  readonly style?: ViewStyle;
  readonly testID?: string;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = ({
  label,
  onPress,
  disabled = false,
  loading = false,
  compact = false,
  iconName,
  style,
  testID,
}) => {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.container,
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
        compact && styles.compact,
        compact && isDisabled && styles.compactDisabled,
        iconName && styles.iconRow,
        style,
      ]}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled }}
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator color={colors.onPrimary} size="small" />
      ) : (
        <>
          {iconName && (
            <Icon
              name={iconName}
              size={19}
              color={isDisabled ? colors.outline : colors.onPrimary}
            />
          )}
          <Text
            style={[
              styles.label,
              compact && styles.compactLabel,
              iconName && styles.iconLabel,
              isDisabled && styles.labelDisabled,
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.primary,
    paddingVertical: spacing.gutter,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: spacing.rowHeightMd,
    ...shadows.md,
  },
  disabled: {
    backgroundColor: colors.outlineVariant,
  },
  compact: {
    minHeight: 44,
    paddingVertical: 9,
    elevation: 0,
    shadowOpacity: 0,
  },
  compactDisabled: { backgroundColor: '#E0E4EB' },
  compactLabel: { ...typography.bodyMd, fontWeight: '600' },
  iconRow: { flexDirection: 'row', gap: 8 },
  iconLabel: { flexShrink: 1 },
  pressed: {
    opacity: 0.88,
  },
  label: {
    ...typography.headlineSm,
    color: colors.onPrimary,
    textAlign: 'center',
  },
  labelDisabled: {
    color: colors.outline,
  },
});

export default PrimaryButton;
