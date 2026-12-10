import { Alert, Linking } from 'react-native';
import { DRIVER_PRIVACY_EMAIL } from '../config/legal';
import {
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
  SUPPORT_PHONE_LABEL,
} from '../config/support';

/** Opens a dialer/composer for the user's action; does not call or send automatically. */
export async function openSupportContact(channel: 'call' | 'email') {
  const url =
    channel === 'call'
      ? `tel:${SUPPORT_PHONE}`
      : `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
          'MultipleRide Driver support',
        )}`;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      'Could not open contact app',
      `Contact support at ${
        channel === 'call' ? SUPPORT_PHONE_LABEL : SUPPORT_EMAIL
      }.`,
    );
  }
}
export async function openPrivacyContact() {
  const subject = encodeURIComponent('MultipleRide Partner privacy enquiry');
  try {
    await Linking.openURL(`mailto:${DRIVER_PRIVACY_EMAIL}?subject=${subject}`);
  } catch {
    Alert.alert('Could not open email', `Contact privacy support at ${DRIVER_PRIVACY_EMAIL}.`);
  }
}

export async function openDeviceSettings() {
  try {
    await Linking.openSettings();
  } catch {
    Alert.alert(
      'Could not open settings',
      'Open your phone Settings, then Apps, then MultipleRide Partner.',
    );
  }
}
