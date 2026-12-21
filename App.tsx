import React from 'react';
import { RecoveryBoundary } from './src/components/RecoveryBoundary';
import { StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { RootNavigator } from './src/navigation/RootNavigator';
import { I18nProvider } from './src/i18n';
import { StartupExperience } from './src/components/startup/StartupExperience';
import { NotificationRuntime } from './src/components/notifications/NotificationRuntime';
import { useServiceReadiness } from './src/services/serviceReadiness';

function App(): React.JSX.Element {
  useServiceReadiness();
  const [startupReady, setStartupReady] = React.useState(false);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <I18nProvider>
        <SafeAreaProvider>
          <NotificationRuntime />
          <StartupExperience ready={startupReady}>
            <NavigationContainer>
              <StatusBar barStyle="dark-content" />
              <RootNavigator onReadyChange={setStartupReady} />
            </NavigationContainer>
          </StartupExperience>
        </SafeAreaProvider>
      </I18nProvider>
    </GestureHandlerRootView>
  );
}

export default function DriverApp() {
  return <RecoveryBoundary><App /></RecoveryBoundary>;
}
