import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, AppState } from 'react-native';
import {
  SettingsNote,
  SettingsPage,
  SettingsSection,
  SettingsToggleRow,
} from '../../components/account/SettingsLayout';
import { SettingsRow } from '../../components/molecules/SettingsRow';
import { SecondaryButton } from '../../components/atoms/SecondaryButton';
import { floatingPanel } from '../../services/tracking/FloatingPanel';
import { colors } from '../../theme';
import type { AccountScreenProps } from '../../types/navigation';

export function FloatingWindowScreen({
  navigation,
}: AccountScreenProps<'FloatingWindow'>) {
  const [state, setState] = useState<Awaited<
    ReturnType<typeof floatingPanel.status>
  > | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const available = floatingPanel.isAvailable();

  const refresh = useCallback(async () => {
    if (!available) return;
    try {
      const current = await floatingPanel.status();
      if (!current.permission && current.enabled) await floatingPanel.enable(false);
      setState({ ...current, enabled: current.enabled && current.permission });
      setError(null);
    } catch {
      setError('Could not read floating window settings.');
    }
  }, [available]);

  useEffect(() => {
    void refresh();
    const app = AppState.addEventListener('change', next => {
      if (next === 'active') void refresh();
    });
    return () => app.remove();
  }, [refresh]);

  const requestPermission = () =>
    Alert.alert(
      'Floating window permission',
      'Allow MultipleRide Partner to display the trip panel over other apps while you are online. After granting access, turn on the switch here.',
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Open Android settings',
          onPress: () => {
            floatingPanel
              .permission()
              .catch(() =>
                setError('Could not open Android overlay settings.'),
              );
          },
        },
      ],
    );

  const change = async (enabled: boolean) => {
    if (busy || !state) return;
    if (enabled && !state.permission) {
      requestPermission();
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await floatingPanel.enable(enabled);
      await refresh();
    } catch {
      setError('Could not update the floating window.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsPage title="Floating window" onBack={navigation.goBack}>
      {!available ? (
        <SettingsNote>
          The floating window is unavailable on this device.
        </SettingsNote>
      ) : state ? (
        <>
          <SettingsSection title="On the road">
            <SettingsToggleRow
              label="Enable floating window"
              description="See trip updates over other apps while online."
              value={state.enabled}
              disabled={busy}
              onChange={value => void change(value)}
              last
            />
          </SettingsSection>
          <SettingsSection title="Android permission">
            <SettingsRow
              compact
              mint
              last
              label="Display over other apps"
              iconName="picture_in_picture_alt"
              value={state.permission ? 'Allowed' : 'Not allowed'}
              onPress={requestPermission}
            />
          </SettingsSection>
          <SettingsNote>
            The panel hides when the phone is locked, when you go offline, or
            when you sign out.
          </SettingsNote>
        </>
      ) : !error ? (
        <ActivityIndicator
          color={colors.homeGreen}
          accessibilityLabel="Loading floating window settings"
        />
      ) : null}
      {error && (
        <>
          <SettingsNote error>{error}</SettingsNote>
          <SecondaryButton label="Retry" onPress={() => void refresh()} />
        </>
      )}
    </SettingsPage>
  );
}
