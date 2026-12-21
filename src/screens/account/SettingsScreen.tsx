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
  const hi = locale === 'hi';
  const floatingWindowAvailable = floatingPanel.isAvailable();
  return (
    <SettingsPage title={hi ? 'सेटिंग्स' : 'Settings'} onBack={navigation.goBack} testID={testID}>
      <SettingsSection title={hi ? 'ऐप की पसंद' : 'App preferences'}>
        <SettingsRow
          label={hi ? 'भाषा' : 'Language'}
          value={locale === 'hi' ? 'Hindi' : 'English'}
          iconName="language"
          compact
          onPress={() => navigation.navigate('LanguageSelection')}
        />
        <SettingsRow
          label={hi ? 'नोटिफ़िकेशन सेटिंग्स' : 'Notification settings'}
          subtitle={hi ? 'ट्रिप, वॉलेट और अकाउंट की सूचनाएँ' : 'Trip, wallet and account alerts'}
          iconName="notifications_none"
          compact
          mint
          last
          onPress={() => navigation.navigate('NotificationSettings')}
        />
      </SettingsSection>
      {floatingWindowAvailable && (
        <SettingsSection title={hi ? 'ड्राइविंग' : 'On the road'}>
          <SettingsRow
            label={hi ? 'फ़्लोटिंग विंडो' : 'Floating window'}
            subtitle={hi ? 'दूसरे ऐप्स के ऊपर ट्रिप अपडेट' : 'Trip updates over other apps'}
            iconName="picture_in_picture_alt"
            compact
            last
            onPress={() => navigation.navigate('FloatingWindow')}
          />
        </SettingsSection>
      )}
      <SettingsSection title={hi ? 'गोपनीयता और कानूनी जानकारी' : 'Privacy and legal'}>
        <SettingsRow
          label={hi ? 'गोपनीयता और अनुमतियाँ' : 'Privacy & permissions'}
          subtitle={hi ? 'डिवाइस एक्सेस, नीतियाँ और डेटा अनुरोध' : 'Device access, policies and data requests'}
          iconName="shield"
          compact
          onPress={() => navigation.navigate('Privacy')}
        />
        <SettingsRow
          label={hi ? 'अकाउंट हटाएँ' : 'Delete account'}
          subtitle={hi ? 'पार्टनर अकाउंट और डेटा हटाने का अनुरोध करें' : 'Request deletion of your Partner account and data'}
          iconName="delete_outline"
          compact
          last
          onPress={showDriverAccountDeletionRequest}
        />
      </SettingsSection>
      <SettingsSection title={hi ? 'मदद' : 'Help'}>
        <SettingsRow
          label={hi ? 'मदद और सहायता' : 'Help & support'}
          subtitle={hi ? 'पार्टनर सहायता टीम से संपर्क करें' : 'Contact the Partner support team'}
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
