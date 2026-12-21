import React from 'react';
import {
  SettingsPage,
  SettingsSection,
} from '../../components/account/SettingsLayout';
import { SettingsRow } from '../../components/molecules/SettingsRow';
import { SupportContactPanel } from '../../components/account/SupportContactPanel';
import { DRIVER_PRIVACY_EMAIL } from '../../config/legal';
import { showDriverAccountDeletionRequest } from '../../services/accountDeletion';
import { openPrivacyContact } from '../../services/supportContact';
import type { AccountScreenProps } from '../../types/navigation';

interface HelpSupportScreenProps {
  readonly route: AccountScreenProps<'HelpSupport'>['route'];
  readonly navigation: {
    goBack(): void;
    navigate(screen: 'LegalInformation', params: { document: 'privacy' }): void;
  };
}

export function HelpSupportScreen({
  navigation,
  route,
}: HelpSupportScreenProps) {
  const privacy = route.params?.topic === 'privacy';
  return (
    <SettingsPage
      title={privacy ? 'Privacy support' : 'Help & support'}
      onBack={navigation.goBack}
    >
      {privacy ? (
        <>
          <SettingsSection title="Your data">
            <SettingsRow
              compact
              mint
              label="Email privacy support"
              subtitle={DRIVER_PRIVACY_EMAIL}
              iconName="mail_outline"
              onPress={() => void openPrivacyContact()}
            />
            <SettingsRow
              compact
              label="Privacy Policy"
              iconName="policy"
              onPress={() =>
                navigation.navigate('LegalInformation', { document: 'privacy' })
              }
            />
            <SettingsRow
              compact
              last
              label="Delete account"
              subtitle="Request Partner deletion or check status"
              iconName="delete_outline"
              onPress={showDriverAccountDeletionRequest}
            />
          </SettingsSection>
        </>
      ) : (
        <SupportContactPanel />
      )}
    </SettingsPage>
  );
}
