import React from 'react';
import { Pressable, Text, View } from 'react-native';

export class RecoveryBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 28, backgroundColor: 'white' }}>
        <Text accessibilityRole="alert" style={{ color: '#101828', fontSize: 20, fontWeight: '600' }}>
          Could not display this screen
        </Text>
        <Text style={{ marginVertical: 16, color: '#475467', lineHeight: 21 }}>
          Reopen the app screen to check your trip or payment status before trying an action again.
        </Text>
        <Pressable accessibilityRole="button" onPress={() => this.setState({ failed: false })}
          style={{ alignItems: 'center', backgroundColor: '#007E52', padding: 16, borderRadius: 10 }}>
          <Text style={{ color: 'white', fontWeight: '600' }}>Reload screen</Text>
        </Pressable>
      </View>
    );
  }
}
