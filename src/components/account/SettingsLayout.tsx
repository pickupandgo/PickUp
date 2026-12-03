import React from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, typography } from '../../theme';
import { AppHeader } from '../molecules/AppHeader';
import { AccountGroup } from './AccountLayout';

export function SettingsPage({
  title,
  onBack,
  children,
  testID,
}: {
  title: string;
  onBack: () => void;
  children: React.ReactNode;
  testID?: string;
}) {
  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={styles.screen}
      testID={testID}
    >
      <AppHeader
        title={title}
        titleAlign="left"
        showDivider
        onBackPress={onBack}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function SettingsSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">
        {title}
      </Text>
      <AccountGroup>{children}</AccountGroup>
    </View>
  );
}

export function SettingsNote({
  children,
  error = false,
}: {
  children: React.ReactNode;
  error?: boolean;
}) {
  return (
    <Text
      style={[styles.note, error && styles.error]}
      accessibilityRole={error ? 'alert' : undefined}
    >
      {children}
    </Text>
  );
}

export function SettingsToggleRow({
  label,
  description,
  value,
  disabled,
  last,
  onChange,
}: {
  label: string;
  description?: string;
  value: boolean;
  disabled: boolean;
  last?: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <View style={[styles.toggleRow, !last && styles.divider]}>
      <View style={styles.toggleCopy}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {description && <Text style={styles.note}>{description}</Text>}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colors.homeGreen }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surfaceContainerLow },
  content: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    padding: spacing.containerPadding,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  section: { gap: 8 },
  heading: {
    ...typography.labelSm,
    color: colors.onSurfaceVariant,
    marginLeft: 2,
  },
  note: { ...typography.labelSm, color: colors.onSurfaceVariant },
  error: { color: colors.error },
  toggleRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.homeBorder,
  },
  toggleCopy: { flex: 1, minWidth: 0, gap: 4 },
  toggleLabel: {
    ...typography.bodyMd,
    fontWeight: '500',
    color: colors.primary,
  },
});
