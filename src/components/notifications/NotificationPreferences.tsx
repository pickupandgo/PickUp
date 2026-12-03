import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import {
  SettingsNote,
  SettingsSection,
  SettingsToggleRow,
} from '../account/SettingsLayout';
import { SecondaryButton } from '../atoms/SecondaryButton';
import {
  notificationPreferences,
  type NotificationPreferences as Preferences,
} from '../../services/notifications/NotificationApi';
import { colors } from '../../theme';

const groups: ReadonlyArray<{
  title: string;
  options: ReadonlyArray<[keyof Preferences, string]>;
}> = [
  {
    title: 'Trips',
    options: [
      ['tripRequests', 'Trip requests'],
      ['tripUpdates', 'Trip updates'],
    ],
  },
  {
    title: 'Account and wallet',
    options: [
      ['walletPayments', 'Wallet and payments'],
      ['verification', 'Document verification'],
      ['announcements', 'Account announcements'],
    ],
  },
  { title: 'Sound', options: [['soundEnabled', 'Notification sounds']] },
];

export function NotificationPreferences() {
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const mounted = useRef(false);
  const saving = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    notificationPreferences()
      .then(value => {
        if (active) setPrefs(value);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [retry]);

  const save = async (key: keyof Preferences, value: boolean) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setSaveError(false);
    try {
      const confirmed = await notificationPreferences({ [key]: value });
      if (mounted.current) setPrefs(confirmed);
    } catch {
      if (mounted.current) setSaveError(true);
    } finally {
      saving.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  if (loadError)
    return (
      <>
        <SettingsNote error>
          Could not load notification preferences.
        </SettingsNote>
        <SecondaryButton
          label="Retry"
          onPress={() => {
            setLoadError(false);
            setRetry(value => value + 1);
          }}
        />
      </>
    );

  if (!prefs)
    return (
      <ActivityIndicator
        color={colors.homeGreen}
        accessibilityLabel="Loading notification preferences"
      />
    );

  return (
    <>
      {groups.map(({ title, options }) => (
        <SettingsSection key={title} title={title}>
          {options.map(([key, label], index) => (
            <SettingsToggleRow
              key={key}
              label={label}
              value={prefs[key]}
              disabled={busy}
              last={index === options.length - 1}
              onChange={value => void save(key, value)}
            />
          ))}
        </SettingsSection>
      ))}
      {saveError && (
        <SettingsNote error>Your change was not saved. Try again.</SettingsNote>
      )}
      <SettingsNote>
        These switches control optional push alerts. Important account and
        security notices still come through, and updates remain in your inbox.
      </SettingsNote>
    </>
  );
}
