import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import {
  SettingsPage,
  SettingsSection,
  SettingsNote,
} from '../../components/account/SettingsLayout';
import { SettingsRow } from '../../components/molecules/SettingsRow';
import { NotificationPreferences } from '../../components/notifications/NotificationPreferences';
import { enablePushAlerts } from '../../components/notifications/NotificationRuntime';
import { pushState } from '../../services/notifications/notifications';
import { openDeviceSettings } from '../../services/supportContact';
import type { RootScreenProps } from '../../types/navigation';

export function NotificationSettingsScreen({
  navigation,
}: RootScreenProps<'NotificationSettings'>) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const mounted = useRef(false);
  const push = useSyncExternalStore(pushState.subscribe, pushState.getSnapshot);
  const hasPermissionPrompt =
    Platform.OS === 'android' && Number(Platform.Version) >= 33;

  useEffect(() => {
    mounted.current = true;
    let revision = 0;
    const check = () => {
      if (!hasPermissionPrompt) return;
      const request = ++revision;
      PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      )
        .then(value => {
          if (mounted.current && revision === request) {
            setAllowed(value);
            if (value) setMessage(null);
          }
        })
        .catch(() => {
          if (mounted.current && revision === request) setAllowed(null);
        });
    };
    check();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') check();
    });
    return () => {
      mounted.current = false;
      revision += 1;
      subscription.remove();
    };
  }, [hasPermissionPrompt]);

  const enable = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const granted = await enablePushAlerts();
      if (mounted.current) {
        setAllowed(granted);
        if (!granted)
          setMessage('Open device settings to allow notifications.');
      }
    } catch {
      if (mounted.current) setMessage('Could not enable alerts. Try again.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <SettingsPage title="Notification settings" onBack={navigation.goBack}>
      <SettingsSection title="On this device">
        <SettingsRow
          compact
          mint
          label="Device notifications"
          iconName="notifications_none"
          value={
            allowed === null ? undefined : allowed ? 'Allowed' : 'Not allowed'
          }
          subtitle="Manage alert access in your phone settings"
          last={allowed !== false && !push.error}
          onPress={() => void openDeviceSettings()}
        />
        {(allowed === false || push.error) && (
          <SettingsRow
            compact
            last
            label={
              busy
                ? 'Checking alerts…'
                : allowed === false
                ? 'Enable push alerts'
                : 'Retry alert setup'
            }
            iconName="notifications_active"
            onPress={busy ? undefined : () => void enable()}
          />
        )}
      </SettingsSection>
      {message && <SettingsNote>{message}</SettingsNote>}
      {push.error && <SettingsNote error>{push.error}</SettingsNote>}
      <NotificationPreferences />
    </SettingsPage>
  );
}
