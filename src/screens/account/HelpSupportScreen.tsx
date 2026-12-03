import React from 'react';
import {
  SettingsNote,
  SettingsPage,
  SettingsSection,
} from '../../components/account/SettingsLayout';
import { SettingsRow } from '../../components/molecules/SettingsRow';
import { SupportContactPanel } from '../../components/account/SupportContactPanel';
import { SUPPORT_EMAIL } from '../../config/support';
import { openSupportContact } from '../../services/supportContact';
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
              subtitle={SUPPORT_EMAIL}
              iconName="mail_outline"
              onPress={() => void openSupportContact('email')}
            />
            <SettingsRow
              compact
              last
              label="Privacy Policy"
              iconName="policy"
              onPress={() =>
                navigation.navigate('LegalInformation', { document: 'privacy' })
              }
            />
          </SettingsSection>
          <SettingsNote>
            For questions about your data or account removal, contact support or
            follow the published Privacy Policy. In-app account removal is
            currently unavailable.
          </SettingsNote>
        </>
      ) : (
        <SupportContactPanel />
      )}
    </SettingsPage>
  );
}
