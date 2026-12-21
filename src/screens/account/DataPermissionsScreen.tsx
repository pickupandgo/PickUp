import React, { useState } from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import Icon from '../../components/atoms/Icon';
import {
  SettingsNote,
  SettingsPage,
  SettingsSection,
} from '../../components/account/SettingsLayout';
import { SettingsRow } from '../../components/molecules/SettingsRow';
import { colors, typography } from '../../theme';
import type {
  AccountScreenProps,
  RootScreenProps,
} from '../../types/navigation';

const permissions = [
  {
    title: 'Location',
    icon: 'location_on',
    text: 'Precise location is shared with our trip service while you are online or on an active trip, including when the app is minimized or the screen is locked. Your assigned customer can see your location during their delivery. Tracking stops when you sign out or go offline with no active trip.',
  },
  {
    title: 'Camera and document uploads',
    icon: 'photo_camera',
    text: 'Used to capture verification documents and delivery photos.',
  },
  {
    title: 'Floating window (optional)',
    icon: 'picture_in_picture_alt',
    text: 'Show the trip panel over other apps while online. Manage this separately in Settings → Floating window.',
  },
  {
    title: 'Notifications',
    icon: 'notifications_none',
    text: 'Used for trip requests, trip updates and account alerts.',
  },
];

export function DataPermissionsScreen({
  navigation,
}: AccountScreenProps<'DataPermissions'> | RootScreenProps<'DataPermissions'>) {
  const [error, setError] = useState(false);
  return (
    <SettingsPage title="Data and permissions" onBack={navigation.goBack}>
      <SettingsSection title="How Partner uses permissions">
        {permissions.map(({ title, icon, text }, index) => (
          <View
            key={title}
            style={[
              styles.row,
              index < permissions.length - 1 && styles.divider,
            ]}
          >
            <View style={styles.icon}>
              <Icon name={icon} size={20} color={colors.homeGreen} />
            </View>
            <View style={styles.copy}>
              <Text style={styles.title}>{title}</Text>
              <SettingsNote>{text}</SettingsNote>
            </View>
          </View>
        ))}
      </SettingsSection>
      <SettingsSection title="Manage device access">
        <SettingsRow
          compact
          last
          label={
            Platform.OS === 'android'
              ? 'Open Android app settings'
              : 'Open app settings'
          }
          iconName="settings"
          onPress={() => {
            setError(false);
            Linking.openSettings().catch(() => setError(true));
          }}
        />
      </SettingsSection>
      {error && (
        <SettingsNote error>
          Could not open app settings. Open Settings on your device and select
          MultipleRide Partner.
        </SettingsNote>
      )}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.homeBorder,
  },
  icon: {
    height: 34,
    width: 34,
    borderRadius: 9,
    backgroundColor: colors.homeMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  title: { ...typography.bodyMd, fontWeight: '500', color: colors.primary },
});
