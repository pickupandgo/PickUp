import React from 'react';
import {
  SettingsPage,
  SettingsSection,
} from '../../components/account/SettingsLayout';
import { SettingsRow } from '../../components/molecules/SettingsRow';
import { useI18n } from '../../i18n';
import { showDriverAccountDeletionRequest } from '../../services/accountDeletion';
import { floatingPanel } from '../../services/tracking/FloatingPanel';
import type { AccountScreenProps } from '../../types/navigation';

export interface SettingsScreenProps {
  navigation: AccountScreenProps<'Settings'>['navigation'];
  testID?: string;
}

export function SettingsScreen({ navigation, testID }: SettingsScreenProps) {
  const { locale } = useI18n();
  const floatingWindowAvailable = floatingPanel.isAvailable();
  return (
    <SettingsPage title="Settings" onBack={navigation.goBack} testID={testID}>
      <SettingsSection title="App preferences">
        <SettingsRow
          label="Language"
          value={locale === 'hi' ? 'Hindi' : 'English'}
          iconName="language"
          compact
          onPress={() => navigation.navigate('LanguageSelection')}
        />
        <SettingsRow
          label="Notification settings"
          subtitle="Trip, wallet and account alerts"
          iconName="notifications_none"
          compact
          mint
          last
          onPress={() => navigation.navigate('NotificationSettings')}
        />
      </SettingsSection>
      {floatingWindowAvailable && (
        <SettingsSection title="On the road">
          <SettingsRow
            label="Floating window"
            subtitle="Trip updates over other apps"
            iconName="picture_in_picture_alt"
            compact
            last
            onPress={() => navigation.navigate('FloatingWindow')}
          />
        </SettingsSection>
      )}
      <SettingsSection title="Privacy and legal">
        <SettingsRow
          label="Privacy & permissions"
          subtitle="Device access, policies and data requests"
          iconName="shield"
          compact
          onPress={() => navigation.navigate('Privacy')}
        />
        <SettingsRow
          label="Delete account"
          subtitle="Request deletion of your Partner account and data"
          iconName="delete_outline"
          compact
          last
          onPress={showDriverAccountDeletionRequest}
        />
      </SettingsSection>
      <SettingsSection title="Help">
        <SettingsRow
          label="Help & support"
          subtitle="Contact the Partner support team"
          iconName="headset_mic"
          compact
          last
          onPress={() => navigation.navigate('Support')}
        />
      </SettingsSection>
    </SettingsPage>
  );
}

export default SettingsScreen;
