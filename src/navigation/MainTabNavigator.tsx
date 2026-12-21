import React, { useEffect, useState } from 'react';
import { noteTabPress } from '../hooks/useTabRefresh';
import { TrackingService } from '../services/tracking/TrackingService';
import type { BottomTabBarButtonProps } from '@react-navigation/bottom-tabs';
import { AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { NotificationBanner } from '../components/notifications/NotificationRuntime';
import Icon from '../components/atoms/Icon';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MainTabParamList } from '../types/navigation';
import { colors, typography } from '../theme';
import { HomeStack } from './stacks/HomeStack';
import { TripsStack } from './stacks/TripsStack';
import { EarningsStack } from './stacks/EarningsStack';
import { WalletStack } from './stacks/WalletStack';
import { AccountStack } from './stacks/AccountStack';
import { useI18n } from '../i18n';
import { IncomingTripOffer } from '../components/trips/IncomingTripOffer';
import { incomingOffers } from '../services/trip/incomingOfferRuntime';
import { TripController } from '../services/trip/TripController';

// Keep Android press feedback local to the tab without animating a borderless
// ripple over the incoming screen while it lays out and fetches data.
function renderAndroidTab({
  android_ripple: _ripple, href: _href, hoverEffect: _hover,
  pressColor: _color, pressOpacity: _opacity, style, ...props
}: BottomTabBarButtonProps) {
  return (
    <Pressable
      {...props}
      style={({ pressed }) => [style, pressed && styles.tabPressed]}
    />
  );
}

const Tab = createBottomTabNavigator<MainTabParamList>();

const TRIP_SCREENS_WITHOUT_TABS = new Set([
  'ActiveTrip',
  'ActiveTripChat',
  'CollectPayment',
  'DeliveryProofCamera',
  'DeliveryProofPreview',
  'TripCompleted',
  'CancellationReason',
  'CancellationProcessing',
  'CancellationResult',
]);

const TAB_ICONS: Record<keyof MainTabParamList, string> = {
  HomeTab: 'home',
  TripsTab: 'calendar_today',
  EarningsTab: 'payments',
  WalletTab: 'account_balance_wallet',
  AccountTab: 'person_outline',
};

const TAB_LABEL_KEYS: Record<keyof MainTabParamList, string> = {
  HomeTab: 'tab.home',
  TripsTab: 'tab.trips',
  EarningsTab: 'tab.earnings',
  WalletTab: 'tab.wallet',
  AccountTab: 'tab.account',
};

type TabVisual = { name: keyof MainTabParamList; focused: boolean };
const tabTint = ({ name, focused }: TabVisual) =>
  focused ? (name === 'EarningsTab' ? colors.homeGreen : colors.primary) : colors.homeMuted;
const TabIcon = React.memo((props: TabVisual) => (
  <Icon name={TAB_ICONS[props.name]} color={tabTint(props)} style={styles.tabIcon} />
));
const TabLabel = React.memo((props: TabVisual & { label: string }) => (
  <View style={styles.labelWrap}>
    <Text style={[styles.tabLabel, { color: tabTint(props) }]}>{props.label}</Text>
    <View style={[styles.indicator, !props.focused && styles.indicatorHidden]} />
  </View>
));

// Create one unfocused stack per quiet interval. Screen data remains focus-driven.
// Stop warming as soon as the driver leaves Home or an offer needs attention.
const warmOrder: (keyof MainTabParamList)[] = ['TripsTab', 'EarningsTab', 'WalletTab', 'AccountTab'];
function useWarmTabs() {
  const [count, setCount] = useState(0);
  const stopped = React.useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'android' || stopped.current || count === warmOrder.length) return;
    const timer = setTimeout(() => {
      if (stopped.current || AppState.currentState !== 'active' ||
          TripController.getInstance().getTrip() || incomingOffers.getSnapshot().offer) return;
      setCount(count + 1);
    }, count === 0 ? 1500 : 600);
    return () => clearTimeout(timer);
  }, [count]);
  return { count, stopped };
}

export const MainTabNavigator: React.FC = () => {
  const warm = useWarmTabs();
  const [offerHeight, setOfferHeight] = useState(0);
  useEffect(() => {
    const tracking = TrackingService.getInstance();
    tracking.startSession();
    return () => {
      tracking.detachSession();
      incomingOffers.reset();
      TripController.getInstance().resetSession();
    };
  }, []);
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.container}>
      <Tab.Navigator
        screenListeners={({ route, navigation }) => ({
          blur: () => { warm.stopped.current = true; },
          tabPress: () => {
            warm.stopped.current = true;
            if (!navigation.isFocused()) noteTabPress(route.name);
          },
        })}
        screenOptions={({ route }) => ({
          headerShown: false,
          lazy: !warmOrder.slice(0, warm.count).includes(route.name),
          tabBarButton: Platform.OS === 'android' ? renderAndroidTab : undefined,
          tabBarIcon: ({ focused }) => <TabIcon name={route.name} focused={focused} />,
          tabBarLabel: ({ focused }) => (
            <TabLabel name={route.name} focused={focused} label={t(TAB_LABEL_KEYS[route.name])} />
          ),
          tabBarAccessibilityLabel: t(TAB_LABEL_KEYS[route.name]),
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.outline,
          tabBarLabelStyle: styles.tabLabel,
          // Preserve the existing 56dp content area. BottomTabBar applies the live
          // bottom inset as padding itself; the custom total height must include it.
          tabBarStyle: [styles.tabBar, { height: 56 + insets.bottom }],
          tabBarItemStyle: styles.tabItem,
          tabBarHideOnKeyboard: true,
          sceneStyle: { paddingBottom: offerHeight },
        })}
      >
        <Tab.Screen
          name="HomeTab"
          component={HomeStack}
          options={({ route }) =>
            TRIP_SCREENS_WITHOUT_TABS.has(
              getFocusedRouteNameFromRoute(route) ?? '',
            )
              ? { tabBarStyle: styles.hiddenTabBar }
              : {}
          }
        />
        <Tab.Screen name="TripsTab" component={TripsStack} />
        <Tab.Screen
          name="EarningsTab"
          component={EarningsStack}
          options={({ route }) =>
            getFocusedRouteNameFromRoute(route) === 'BankAccountLink'
              ? { tabBarStyle: styles.hiddenTabBar }
              : {}
          }
        />
        <Tab.Screen name="WalletTab" component={WalletStack} />
        <Tab.Screen
          name="AccountTab"
          component={AccountStack}
          options={{ popToTopOnBlur: false }}
        />
      </Tab.Navigator>
      <NotificationBanner />
      <IncomingTripOffer onHeight={setOfferHeight} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  tabPressed: { backgroundColor: '#E8F4EE' },
  tabIcon: {
    fontSize: 22,
  },
  tabLabel: {
    ...typography.labelSm,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '400',
  },
  tabBar: {
    borderTopWidth: 1,
    borderTopColor: colors.homeBorder,
    backgroundColor: colors.surfaceContainerLowest,
    elevation: 0,
    shadowOpacity: 0,
  },
  tabItem: { paddingTop: 4, paddingBottom: 2 },
  hiddenTabBar: { display: 'none' },
  labelWrap: { alignItems: 'center', gap: 3 },
  indicator: {
    width: 17,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.homeTabIndicator,
  },
  indicatorHidden: { opacity: 0 },
});

export default MainTabNavigator;
