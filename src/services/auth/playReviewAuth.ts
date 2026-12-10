import { getApp, getApps, initializeApp } from '@react-native-firebase/app';
import { getAuth, signInWithPhoneNumber, signOut } from '@react-native-firebase/auth';
import Config from 'react-native-config';

const name = 'multiple-ride-play-review';
const projectId = Config.PLAY_REVIEW_FIREBASE_PROJECT_ID?.trim();
const appId = Config.PLAY_REVIEW_FIREBASE_APP_ID?.trim();
const apiKey = Config.PLAY_REVIEW_FIREBASE_API_KEY?.trim();
const uid = Config.PLAY_REVIEW_FIREBASE_UID?.trim();
const senderId = appId?.match(/^1:(\d+):android:[a-f\d]+$/i)?.[1];

export const playReviewConfigured = Boolean(projectId && appId && apiKey && uid && senderId);

let pendingApp: ReturnType<typeof initializeApp> | undefined;

async function reviewAuth() {
  if (!projectId || !appId || !apiKey || !uid || !senderId) {
    throw new Error('Reviewer sign-in is unavailable.');
  }
  const live = getApp().options;
  const liveSenderId = live.messagingSenderId || live.appId?.split(':')[1];
  // The review identity must never be issued by the production Firebase project.
  if (live.projectId === projectId || liveSenderId === senderId || live.apiKey === apiKey) {
    throw new Error('Reviewer sign-in is unavailable.');
  }
  const existing = getApps().find(app => app.name === name);
  if (!existing && !pendingApp) {
    pendingApp = initializeApp({
      projectId,
      appId,
      apiKey,
      messagingSenderId: senderId,
      // React Native Firebase requires both options on secondary apps, even for Auth only.
      databaseURL: '',
      storageBucket: '',
    }, { name })
      .catch(error => {
        pendingApp = undefined;
        throw error;
      });
  }
  const app = existing ?? await pendingApp;
  if (!app || app.options.projectId !== projectId || app.options.appId !== appId || app.options.apiKey !== apiKey) {
    throw new Error('Reviewer sign-in is unavailable.');
  }
  return getAuth(app);
}

export function isReviewPhone(digits: string) {
  // NANPA reserves these numbers for fictional use. Requests cannot send to real subscribers.
  return /^65055501\d\d$/.test(digits);
}

export async function requestReviewCode(digits: string) {
  if (!isReviewPhone(digits)) throw new Error('Enter the test number from Play Console.');
  const phoneNumber = `+1${digits}`;
  const auth = await reviewAuth();
  if (auth.currentUser) await signOut(auth);
  const confirmation = await signInWithPhoneNumber(auth, phoneNumber);
  return async (code: string) => {
    if (!/^\d{6}$/.test(code)) throw new Error('Enter the six-digit verification code.');
    const { user } = await confirmation.confirm(code);
    if (user.uid !== uid || user.phoneNumber !== phoneNumber) {
      await signOut(auth);
      throw new Error('This account cannot access the review demo.');
    }
  };
}

export async function signOutOfReview() {
  const auth = await reviewAuth();
  if (auth.currentUser) await signOut(auth);
}
