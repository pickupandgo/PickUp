import React, { useState } from 'react';
import {
  SettingsNote,
  SettingsPage,
  SettingsSection,
} from '../../components/account/SettingsLayout';
import { SettingsRow } from '../../components/molecules/SettingsRow';
import { legalLinks, openApprovedLink } from '../../config/legal';
import type {
  AccountScreenProps,
  RootScreenProps,
} from '../../types/navigation';

export function LegalInformationScreen({
  navigation,
  route,
}:
  | AccountScreenProps<'LegalInformation'>
  | RootScreenProps<'LegalInformation'>) {
  const privacy = route.params.document === 'privacy';
  const title = privacy ? 'Privacy policy' : 'Terms of service';
  const url = privacy ? legalLinks.privacy : legalLinks.terms;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = async () => {
    if (busy || !url) return;
    setBusy(true);
    setError(null);
    try {
      await openApprovedLink(url);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Could not open this document. Try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsPage title={title} onBack={navigation.goBack}>
      {url ? (
        <SettingsSection title="Published document">
          <SettingsRow
            compact
            mint
            last
            label={privacy ? 'View Privacy Policy' : 'View Terms of Service'}
            subtitle={busy ? 'Opening…' : 'Opens in your browser'}
            iconName={privacy ? 'policy' : 'description'}
            onPress={busy ? undefined : () => void open()}
          />
        </SettingsSection>
      ) : (
        <SettingsNote>
          {title} is currently unavailable in the app.
        </SettingsNote>
      )}
      {error && <SettingsNote error>{error}</SettingsNote>}
    </SettingsPage>
  );
}
