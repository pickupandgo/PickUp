import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { borderRadius, colors, spacing, typography } from '../../theme';
import { SupportContactPanel } from '../account/SupportContactPanel';
import Icon from '../atoms/Icon';

type Action = { label: string; onPress: () => void };

type Props = {
  title: string;
  message: string;
  loading?: boolean;
  primary?: Action;
  secondary?: Action;
  showSupport?: boolean;
};

export function DriverAccountStatus({
  title, message, loading = false, primary, secondary, showSupport = false,
}: Props) {
  const [supportOpen, setSupportOpen] = useState(false);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.badge}>
            {loading ? (
              <ActivityIndicator
                size="small"
                color={colors.info}
                accessibilityRole="progressbar"
                accessibilityLabel="Checking account"
              />
            ) : <Icon name="info_outline" size={22} color={colors.info} />}
          </View>
          <Text style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite">
            {title}
          </Text>
          <Text style={styles.message}>{message}</Text>
          {primary && (
            <Pressable accessibilityRole="button" onPress={primary.onPress} style={styles.primary}>
              <Text style={styles.primaryLabel}>{primary.label}</Text>
            </Pressable>
          )}
          {secondary && (
            <Pressable accessibilityRole="button" onPress={secondary.onPress} style={styles.secondary}>
              <Text style={styles.secondaryLabel}>{secondary.label}</Text>
            </Pressable>
          )}
        </View>
        {showSupport && (
          <View style={styles.support}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: supportOpen }}
              onPress={() => setSupportOpen(open => !open)}
              style={styles.supportToggle}
            >
              <Text style={styles.secondaryLabel}>Help & account options</Text>
              <Icon name={supportOpen ? 'expand_less' : 'expand_more'} size={18} color={colors.secondary} />
            </Pressable>
            {supportOpen && <SupportContactPanel showAccountDeletion />}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    backgroundColor: colors.surfaceContainerLowest,
    borderColor: colors.homeBorder,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    padding: spacing.xl,
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.full,
    backgroundColor: colors.startupArchitecture,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    ...typography.headlineMd,
    color: colors.primary,
    textAlign: 'center',
  },
  message: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
    marginTop: spacing.sm,
    textAlign: 'center',
  },
  primary: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    backgroundColor: colors.info,
    borderRadius: borderRadius.md,
    marginTop: spacing.xl,
    padding: spacing.sm,
  },
  primaryLabel: { ...typography.bodyMd, fontWeight: '600', color: colors.onPrimary },
  secondary: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.md },
  secondaryLabel: { ...typography.bodyMd, fontWeight: '600', color: colors.secondary },
  support: { width: '100%', maxWidth: 380, marginTop: spacing.sm },
  supportToggle: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
});
