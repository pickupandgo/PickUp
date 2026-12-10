import { Alert, Linking } from 'react-native';
import { DRIVER_PRIVACY_EMAIL } from '../config/legal';

const subject = 'MultipleRide Partner account deletion request';
const body = [
  'I want to delete my MultipleRide Partner (Driver) account and its associated data.',
  '',
  'Registered phone number or email:',
  '',
  'Please tell me how to verify ownership and confirm the outcome.',
].join('\n');

async function openDeletionEmail(): Promise<void> {
  const url = `mailto:${DRIVER_PRIVACY_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert(
      'Could not open email',
      `Send your account deletion request to ${DRIVER_PRIVACY_EMAIL}. Include your registered phone number or email so support can verify your account.`,
    );
  }
}

export function showDriverAccountDeletionRequest(): void {
  Alert.alert(
    'Delete account',
    'Open an email draft to request deletion of your MultipleRide Partner account and associated data. Add your registered phone number or email and send the message. Support verifies your identity before processing the request.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Continue by email', onPress: () => void openDeletionEmail() },
    ],
  );
}
