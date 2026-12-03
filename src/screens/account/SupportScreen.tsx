import React from 'react';
import { SettingsPage } from '../../components/account/SettingsLayout';
import { SupportContactPanel } from '../../components/account/SupportContactPanel';
import type { RootScreenProps } from '../../types/navigation';

export function SupportScreen({ navigation }: RootScreenProps<'Support'>) {
  return (
    <SettingsPage title="Help & support" onBack={navigation.goBack}>
      <SupportContactPanel />
    </SettingsPage>
  );
}
