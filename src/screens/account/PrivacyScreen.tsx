import React from 'react';
import {
  SettingsPage,
  SettingsSection,
} from '../../components/account/SettingsLayout';
import { SettingsRow } from '../../components/molecules/SettingsRow';
import { legalLinks } from '../../config/legal';
import type { AccountScreenProps } from '../../types/navigation';

interface PrivacyScreenProps {
  readonly route?: AccountScreenProps<'Privacy'>['route'];
  readonly navigation: {
    goBack(): void;
    navigate(screen: 'DataPermissions'): void;
    navigate(screen: 'HelpSupport', params: { topic: 'privacy' }): void;
    navigate(
      screen: 'LegalInformation',
      params: { document: 'privacy' | 'terms' },
    ): void;
  };
}

export function PrivacyScreen({ navigation }: PrivacyScreenProps) {
  return (
    <SettingsPage title="Privacy & permissions" onBack={navigation.goBack}>
      <SettingsSection title="Device and data">
        <SettingsRow
          compact
          mint
          label="Data and permissions"
          iconName="shield"
          subtitle="Location, camera and notification access"
          onPress={() => navigation.navigate('DataPermissions')}
        />
        <SettingsRow
          compact
          last
          label="Privacy support"
          iconName="shield_person"
          subtitle="Ask about your data or account removal"
          onPress={() =>
            navigation.navigate('HelpSupport', { topic: 'privacy' })
          }
        />
      </SettingsSection>
      <SettingsSection title="Policies">
        <SettingsRow
          compact
          label="Privacy policy"
          iconName="policy"
          onPress={() =>
            navigation.navigate('LegalInformation', { document: 'privacy' })
          }
        />
        <SettingsRow
          compact
          last
          label="Terms of service"
          iconName="description"
          value={legalLinks.terms ? undefined : 'Unavailable'}
          onPress={() =>
            navigation.navigate('LegalInformation', { document: 'terms' })
          }
        />
      </SettingsSection>
    </SettingsPage>
  );
}
