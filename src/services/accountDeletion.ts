import { getAuth } from '@react-native-firebase/auth';
import { partnerProfileService } from './profile/PartnerProfileService';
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

const email = { text: 'Continue by email', onPress: () => void openDeletionEmail() };
const cancel = { text: 'Cancel', style: 'cancel' as const };
const busy = new Set<string>();

async function review(uid: string, action: 'status' | 'submit') {
  const current = () => getAuth().currentUser?.uid === uid;
  if (!current() || busy.has(uid)) return;
  busy.add(uid);
  try {
    const receipt = await partnerProfileService.deletion(uid, action);
    if (!current()) return;
    if (receipt) {
      const status = receipt.state === 'COMPLETED'
        ? 'Partner account deleted'
        : receipt.state === 'PROCESSING' ? 'Deletion in progress' : 'Deletion requested';
      Alert.alert(status, [
        receipt.state === 'REQUESTED' ? 'Your request is waiting for review. You do not need to submit it again.' : '',
        'Your Customer account is unaffected.',
        'Reference: ' + receipt.reference,
      ].filter(Boolean).join('\n\n'));
      return;
    }
    Alert.alert(
      'Request Partner deletion?',
      'After review, you will lose Partner access and your associated data will be deleted. Some records may be retained for legal, financial or security reasons. Open trips and balances must be resolved first. Your Customer account will stay active.',
      [cancel, { text: 'Send request', style: 'destructive', onPress: () => void review(uid, 'submit') }],
    );
  } catch {
    if (current()) Alert.alert(
      'Could not confirm request status',
      'Check the status again before sending another request. You can also contact support by email.',
      [cancel, email, { text: 'Check status', onPress: () => void review(uid, 'status') }],
    );
  } finally {
    busy.delete(uid);
  }
}

export function showDriverAccountDeletionRequest(): void {
  const uid = getAuth().currentUser?.uid;
  Alert.alert(
    'Delete account',
    'Request deletion of your MultipleRide Partner account and associated data or check an existing request. This does not delete your Customer account. If using email, add your registered phone number or email and send the draft.',
    [cancel, email, ...(uid ? [{ text: 'Review request', onPress: () => void review(uid, 'status') }] : [])],
  );
}
