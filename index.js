import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
/**
 * @format
 */

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

// The system displays the generic notification payload; private details remain in the server inbox.
try {
  setBackgroundMessageHandler(getMessaging(), async () => {});
} catch {
  console.warn('MultipleRide could not initialize background notifications.');
}

AppRegistry.registerComponent(appName, () => App);
