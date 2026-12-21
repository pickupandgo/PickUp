import React from 'react';
import { Alert, View, Text, Pressable, StyleSheet } from 'react-native';
import Icon from '../atoms/Icon';
import { colors, spacing, typography, borderRadius } from '../../theme';
import { SUPPORT_EMAIL, SUPPORT_PHONE_LABEL } from '../../config/support';
import { openSupportContact } from '../../services/supportContact';
import { showDriverAccountDeletionRequest } from '../../services/accountDeletion';
import { legalLinks, openApprovedLink } from '../../config/legal';
import { AccountGroup, AccountMenuRow } from './AccountLayout';

export function SupportContactPanel({ showAccountDeletion = false }: { showAccountDeletion?: boolean } = {}) {
  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Partner support</Text>
      {(['call', 'email'] as const).map(channel => (
        <Pressable
          key={channel}
          style={styles.card}
          accessibilityRole="button"
          accessibilityLabel={
            channel === 'call' ? 'Call support' : 'Email support'
          }
          onPress={() => void openSupportContact(channel)}
        >
          <View style={styles.icon}>
            <Icon
              name={channel === 'call' ? 'call' : 'mail'}
              size={24}
              color={colors.primary}
            />
          </View>
          <View style={styles.copy}>
            <Text style={styles.label}>
              {channel === 'call' ? 'Call support' : 'Email support'}
            </Text>
            <Text selectable style={styles.body}>
              {channel === 'call' ? SUPPORT_PHONE_LABEL : SUPPORT_EMAIL}
            </Text>
          </View>
          <Icon name="arrow_outward" size={18} color={colors.primary} />
        </Pressable>
      ))}
      {legalLinks.support && (
        <AccountGroup>
          <AccountMenuRow
            title="Support website"
            icon="language"
            last
            onPress={() => {
              openApprovedLink(legalLinks.support).catch(error =>
                Alert.alert('Could not open support', error.message),
              );
            }}
          />
        </AccountGroup>
      )}
      {showAccountDeletion && (
        <AccountGroup>
          <AccountMenuRow
            title="Privacy policy"
            subtitle="How we use and retain your data"
            icon="policy"
            onPress={() => {
              openApprovedLink(legalLinks.privacy).catch(error =>
                Alert.alert('Could not open privacy policy', error.message),
              );
            }}
          />
          <AccountMenuRow
            title="Delete account"
            subtitle="Request deletion of your Partner account and data"
            icon="delete_outline"
            last
            onPress={showDriverAccountDeletionRequest}
          />
        </AccountGroup>
      )}
      <Text style={styles.body}>
        Keep OTPs, passwords and bank PINs private.
      </Text>
    </View>
  );
}
const styles = StyleSheet.create({
  panel: { gap: spacing.gutter },
  title: { ...typography.labelSm, color: colors.onSurfaceVariant },
  body: { ...typography.labelSm, color: colors.onSurfaceVariant },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.gutter,
    padding: spacing.gutter,
    borderWidth: 1,
    borderColor: colors.homeBorder,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surface,
  },
  icon: {
    padding: 8,
    borderRadius: 10,
    backgroundColor: colors.homeMint,
  },
  copy: { flex: 1, gap: 4 },
  label: { ...typography.bodyMd, fontWeight: '500', color: colors.primary },
});
