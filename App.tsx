import React from 'react';
import { Platform, StatusBar, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { RootNavigator } from './src/navigation/RootNavigator';
import { I18nProvider } from './src/i18n';
import { StartupExperience } from './src/components/startup/StartupExperience';
import { NotificationRuntime } from './src/components/notifications/NotificationRuntime';
import { env } from './src/config/env';
import { engineBaseUrl } from './src/services/engine/engineClient';
import { colors, spacing, typography } from './src/theme';

function App(): React.JSX.Element {
  const [startupReady, setStartupReady] = React.useState(false);
  if (
    Platform.OS === 'ios' &&
    !__DEV__ &&
    (!engineBaseUrl(env.API_BASE_URL) || !env.PAYMENTS_API_BASE_URL)
  ) {
    return (
      <View style={styles.unavailable}>
        <Text accessibilityRole="header" style={styles.title}>
          Service unavailable
        </Text>
        <Text style={styles.message}>
          This build is missing its service configuration.
        </Text>
      </View>
    );
  }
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

const styles = StyleSheet.create({
  unavailable: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.lg,
    backgroundColor: colors.surface,
  },
  title: {
    ...typography.headlineMd,
    color: colors.onSurface,
    textAlign: 'center',
  },
  message: {
    ...typography.bodyMd,
    color: colors.onSurfaceVariant,
    textAlign: 'center',
  },
});

export default App;
