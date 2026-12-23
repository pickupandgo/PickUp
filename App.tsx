import { ChatNotifications } from './src/state/ChatNotifications';
import TripRouteDetailsScreen from './src/screens/logistics/TripRouteDetailsScreen';
import { usePushNotifications } from './src/hooks/usePushNotifications';
import type { RemoteMessage } from '@react-native-firebase/messaging';
import { useChatPrivacy, useChatTripPrivacy } from './src/hooks/useChatPrivacy';
import { pushNavigationRef, flushPendingPush } from './src/services/pushNavigation';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, View, Text, StyleSheet, Pressable, FlatList, StatusBar } from 'react-native';

import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { BookingProvider, useBooking } from './src/state/BookingContext';
import { SessionProvider, useSession } from './src/state/SessionContext';
import { colors, spacing, typography, borderRadius } from './src/theme';
import ErrorBoundary from './src/components/common/ErrorBoundary';
import BrandedSplash from './src/components/splash/BrandedSplash';

import ActiveTripChatScreen from './src/screens/support/ActiveTripChatScreen';
import HelpScreen from './src/screens/support/HelpScreen';
import SupportChatScreen from './src/screens/support/SupportChatScreen';
import ActiveTripTrackingScreen from './src/screens/tracking/ActiveTripTrackingScreen';
import AddressSearchScreen from './src/screens/booking/AddressSearchScreen';
import AssignmentFailedScreen from './src/screens/support/AssignmentFailedScreen';
import CallDriverScreen from './src/screens/support/CallDriverScreen';
import CancellationChargeConfirmationScreen from './src/screens/support/CancellationChargeConfirmationScreen';
import CancellationConfirmationScreen from './src/screens/support/CancellationConfirmationScreen';
import CancellationReasonScreen from './src/screens/support/CancellationReasonScreen';
import CancellationResultScreen from './src/screens/support/CancellationResultScreen';
import ChangeProfilePhotoScreen from './src/screens/profile/ChangeProfilePhotoScreen';
import CreateProfileScreen from './src/screens/profile/CreateProfileScreen';
import CurrentDropDetailsScreen from './src/screens/logistics/CurrentDropDetailsScreen';
import CustomerLiveTrackingScreen from './src/screens/tracking/CustomerLiveTrackingScreen';
import DigitalReceiptScreen from './src/screens/payment/DigitalReceiptScreen';
import DriverRatingScreen from './src/screens/support/DriverRatingScreen';
import DropCompletedStateScreen from './src/screens/logistics/DropCompletedStateScreen';
import DropOtpVerificationScreen from './src/screens/logistics/DropOtpVerificationScreen';
import EditProfileScreen from './src/screens/profile/EditProfileScreen';
import EmptyStateScreen from './src/screens/support/EmptyStateScreen';
import ErrorScreen from './src/screens/support/ErrorScreen';
import FinalDeliverySummaryScreen from './src/screens/logistics/FinalDeliverySummaryScreen';
import FindingDriverScreen from './src/screens/tracking/FindingDriverScreen';
import GoodsDetailsScreen from './src/screens/logistics/GoodsDetailsScreen';
import HistoricalTripDetailScreen from './src/screens/profile/HistoricalTripDetailScreen';
import HomeScreen from './src/screens/home/HomeScreen';
import LiveTrackingExceptionsScreen from './src/screens/tracking/LiveTrackingExceptionsScreen';
import LoadingSkeletonScreen from './src/screens/support/LoadingSkeletonScreen';
import LoginScreen from './src/screens/auth/LoginScreen';
import PhoneCompletionScreen from './src/screens/auth/PhoneCompletionScreen';
import AccountRecoveryScreen from './src/screens/auth/AccountRecoveryScreen';
import LogoutConfirmationScreen from './src/screens/auth/LogoutConfirmationScreen';
import MapLoadingScreen from './src/screens/tracking/MapLoadingScreen';
import MultiDropOverviewScreen from './src/screens/logistics/MultiDropOverviewScreen';
import MultiDropProgressScreen from './src/screens/logistics/MultiDropProgressScreen';
import NetworkErrorScreen from './src/screens/support/NetworkErrorScreen';
import NextDropScreen from './src/screens/logistics/NextDropScreen';
import NoDriversAvailableScreen from './src/screens/support/NoDriversAvailableScreen';
import NotificationCenterScreen from './src/screens/support/NotificationCenterScreen';
import OtpVerificationScreen from './src/screens/auth/OtpVerificationScreen';
import ProfileScreen from './src/screens/profile/ProfileScreen';
import ReceiverDetailsScreen from './src/screens/logistics/ReceiverDetailsScreen';
import ReconnectingScreen from './src/screens/tracking/ReconnectingScreen';
import ReviewBookingScreen from './src/screens/booking/ReviewBookingScreen';
import RouteUnavailableScreen from './src/screens/support/RouteUnavailableScreen';
import SavedAddressesScreen from './src/screens/profile/SavedAddressesScreen';
import SearchingDriverScreen from './src/screens/tracking/SearchingDriverScreen';
import SearchUnavailableScreen from './src/screens/support/SearchUnavailableScreen';
import SelectDropLocationScreen from './src/screens/booking/SelectDropLocationScreen';
import SelectLocationScreen from './src/screens/booking/SelectLocationScreen';
import SelectVehicleScreen from './src/screens/booking/SelectVehicleScreen';
import ShareTrackingSheetScreen from './src/screens/support/ShareTrackingSheetScreen';
import TripCancelledStatusScreen from './src/screens/support/TripCancelledStatusScreen';
import TripCompletedScreen from './src/screens/support/TripCompletedScreen';
import TripHistoryScreen from './src/screens/profile/TripHistoryScreen';
import ValidateBookingScreen from './src/screens/booking/ValidateBookingScreen';
import VehicleSelectionScreen from './src/screens/booking/SelectVehicleScreen';
import WrittenReviewScreen from './src/screens/support/WrittenReviewScreen';
import Feather from 'react-native-vector-icons/Feather';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function EmptyStateRoute(props: any) {
  return (
    <EmptyStateScreen
      title="No trips yet"
      description="Your completed and cancelled trips will show up here."
      buttonText="Start Booking"
      {...props}
      onButtonPress={() => props.navigation?.navigate('BookingStack', { screen: 'AddressSearchScreen' })}
    />
  );
}

function ErrorRoute(props: any) {
  return <ErrorScreen variant="noInternet" {...props} />;
}

function GalleryScreen({ navigation }: any) {
  return (
    <SafeAreaView style={styles.galleryContainer}>
      <Text style={styles.header}>Screen Gallery</Text>
      <FlatList
        data={[
          'ActiveTripChatScreen', 'ActiveTripTrackingScreen', 'AddressSearchScreen', 'AssignmentFailedScreen', 'BookingReviewScreen', 'CallDriverScreen', 'CancellationChargeConfirmationScreen', 'CancellationConfirmationScreen', 'CancellationReasonScreen', 'CancellationResultScreen', 'ChangeProfilePhotoScreen', 'CreateProfileScreen', 'CurrentDropDetailsScreen', 'CustomerLiveTrackingScreen', 'CustomerSettingsScreen', 'DeclaredValueSelectionScreen', 'DigitalReceiptScreen', 'DriverAssignedExpandedScreen', 'DriverAssignedScreen', 'DriverFoundScreen', 'DriverRatingScreen', 'DropCompletedStateScreen', 'DropOtpVerificationScreen', 'EditProfileScreen', 'EmptyStateScreen', 'ErrorScreen', 'FinalDeliverySummaryScreen', 'FindingDriverScreen', 'GoodsDetailsScreen', 'GoodsInsuranceScreen', 'HistoricalTripDetailScreen', 'HomeScreen', 'LiveTrackingExceptionsScreen', 'LiveTrackingScreen', 'LoadingSkeletonScreen', 'LoginScreen', 'LogoutConfirmationScreen', 'MapLoadingScreen', 'MultiDropOverviewScreen', 'MultiDropProgressScreen', 'NetworkErrorScreen', 'NextDropScreen', 'NoDriversAvailableScreen', 'NotificationCenterScreen', 'OtpVerificationScreen', 'PickupOtpVerificationScreen', 'PickupVerifiedSuccessScreen', 'ProfileScreen', 'ReceiverDetailsScreen', 'ReconnectingScreen', 'ReviewBookingScreen', 'RouteUnavailableScreen', 'SavedAddressesScreen', 'SearchingDriverScreen', 'SearchUnavailableScreen', 'SelectDropLocationScreen', 'SelectLocationScreen', 'SelectVehicleScreen', 'ShareTrackingSheetScreen', 'TripCancelledStatusScreen', 'TripCompletedScreen', 'TripCompletedSummaryScreen', 'TripHistoryScreen', 'ValidateBookingScreen', 'VehicleSelectionScreen', 'WrittenReviewScreen'
        ]}
        keyExtractor={item => item}
        renderItem={({item}) => (
          <Pressable style={styles.item} onPress={() => navigation.navigate(item)}>
            <Text style={styles.itemText}>{item}</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

function AuthNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName="LoginScreen">
      <Stack.Screen name="LoginScreen" component={LoginScreen} />
      <Stack.Screen name="OtpVerificationScreen" component={OtpVerificationScreen} />
    </Stack.Navigator>
  );
}

function MainTabNavigator() {
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.homeAction,
        tabBarInactiveTintColor: colors.secondary,
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: { ...typography.labelSm, fontWeight: '600' },
        tabBarIconStyle: { width: spacing.rowHeightStandard, height: spacing.xxxl, marginBottom: spacing.xs },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopWidth: 1,
          borderTopColor: colors.outlineHairline,
          height: spacing.rowHeightStandard + spacing.sm + insets.bottom,
          paddingTop: spacing.sm,
          paddingBottom: Math.max(insets.bottom, spacing.xs),
        },
      }}
    >
      <Tab.Screen 
        name="HomeScreen" 
        component={HomeScreen} 
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, focused }) => <View style={[styles.tabIcon, focused && styles.tabIconActive]}>{focused ? <MaterialIcons name="home" size={spacing.xxl} color={color} /> : <Feather name="home" size={spacing.xxl} color={color} />}</View>
        }}
      />
      <Tab.Screen 
        name="TripHistoryScreen" 
        component={TripHistoryScreen} 
        options={{
          tabBarLabel: 'Trips',
          tabBarIcon: ({ color, focused }) => <View style={[styles.tabIcon, focused && styles.tabIconActive]}><Feather name="clock" size={spacing.xxl} color={color} /></View>
        }}
      />
      <Tab.Screen name="HelpScreen" component={HelpScreen} options={{ tabBarLabel: 'Help', tabBarIcon: ({color,focused}) => <View style={[styles.tabIcon,focused && styles.tabIconActive]}><Feather name="help-circle" size={spacing.xxl} color={color}/></View> }}/>
      <Tab.Screen 
        name="ProfileScreen" 
        component={ProfileScreen} 
        options={{
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color, focused }) => <View style={[styles.tabIcon, focused && styles.tabIconActive]}><Feather name="user" size={spacing.xxl} color={color} /></View>
        }}
      />
    </Tab.Navigator>
  );
}

// These routes have app-controlled Back actions for draft editing and booking recovery.
// Native Stack's gesture option is iOS-only. Apply it to the parent routes as well.
const appBackOptions = { gestureEnabled: false };

function BookingStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="SelectLocationScreen" component={SelectLocationScreen} options={appBackOptions} />
      <Stack.Screen name="AddressSearchScreen" component={AddressSearchScreen} />
      <Stack.Screen name="SelectDropLocationScreen" component={SelectDropLocationScreen} options={appBackOptions} />
      <Stack.Screen name="SelectVehicleScreen" component={SelectVehicleScreen} />
      <Stack.Screen name="ReviewBookingScreen" component={ReviewBookingScreen} options={appBackOptions} />
      <Stack.Screen name="BookingReviewScreen" component={ReviewBookingScreen} options={appBackOptions} />
      <Stack.Screen name="DeclaredValueSelectionScreen" component={GoodsDetailsScreen} initialParams={{ returnToReview: true, focusField: 'declaredValue' }} />
      <Stack.Screen name="GoodsDetailsScreen" component={GoodsDetailsScreen} />
      <Stack.Screen name="GoodsInsuranceScreen" component={GoodsDetailsScreen} />
      <Stack.Screen name="ValidateBookingScreen" component={ValidateBookingScreen} />
      <Stack.Screen name="MultiDropOverviewScreen" component={MultiDropOverviewScreen} />
      
      {/* Payment method: exactly PAY_AT_PICKUP / PAY_AT_DELIVERY (review H). The old prepaid
          chain (selection, processing, pending, success/failed, cash status) is removed. */}
      <Stack.Screen name="DigitalReceiptScreen" component={DigitalReceiptScreen} />

    </Stack.Navigator>
  );
}

function ActiveTripStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="FindingDriverScreen" component={FindingDriverScreen} options={appBackOptions} />
      {/* Legacy notification/restored route names resolve to the single active-trip UI. */}
      <Stack.Screen name="DriverFoundScreen" component={CustomerLiveTrackingScreen} options={appBackOptions} />
      <Stack.Screen name="DriverAssignedScreen" component={CustomerLiveTrackingScreen} options={appBackOptions} />
      <Stack.Screen name="DriverAssignedExpandedScreen" component={CustomerLiveTrackingScreen} options={appBackOptions} />
      <Stack.Screen name="CustomerLiveTrackingScreen" component={CustomerLiveTrackingScreen} options={appBackOptions} />
      <Stack.Screen name="ActiveTripTrackingScreen" component={CustomerLiveTrackingScreen} options={appBackOptions} />
      <Stack.Screen name="ActiveTripChatScreen" component={ActiveTripChatScreen} />
      <Stack.Screen name="CallDriverScreen" component={CallDriverScreen} />
      
      {/* Logistics/Trip states */}
      <Stack.Screen name="PickupVerifiedSuccessScreen" component={CustomerLiveTrackingScreen} options={appBackOptions} />
      <Stack.Screen name="PickupOtpVerificationScreen" component={CustomerLiveTrackingScreen} options={appBackOptions} />
      <Stack.Screen name="MultiDropProgressScreen" component={TripRouteDetailsScreen} />
      <Stack.Screen name="CurrentDropDetailsScreen" component={TripRouteDetailsScreen} />
      <Stack.Screen name="DropOtpVerificationScreen" component={DropOtpVerificationScreen} />
      <Stack.Screen name="DropCompletedStateScreen" component={TripRouteDetailsScreen} />
      <Stack.Screen name="NextDropScreen" component={TripRouteDetailsScreen} />
      <Stack.Screen name="ReceiverDetailsScreen" component={ReceiverDetailsScreen} />
      <Stack.Screen name="FinalDeliverySummaryScreen" component={TripRouteDetailsScreen} />
      
      {/* Support / Completion */}
      <Stack.Screen name="TripCompletedScreen" component={TripCompletedScreen} options={appBackOptions} />
      <Stack.Screen name="TripCompletedSummaryScreen" component={TripCompletedScreen} options={appBackOptions} />
      <Stack.Screen name="DriverRatingScreen" component={DriverRatingScreen} />
      <Stack.Screen name="WrittenReviewScreen" component={WrittenReviewScreen} />
      <Stack.Screen name="ShareTrackingSheetScreen" component={ShareTrackingSheetScreen} />
      <Stack.Screen name="CancellationReasonScreen" component={CancellationReasonScreen} />
      <Stack.Screen name="CancellationChargeConfirmationScreen" component={CancellationChargeConfirmationScreen} />
      <Stack.Screen name="CancellationConfirmationScreen" component={CancellationConfirmationScreen} />
      <Stack.Screen name="CancellationResultScreen" component={CancellationResultScreen} />
      <Stack.Screen name="TripCancelledStatusScreen" component={TripCancelledStatusScreen} />
      <Stack.Screen name="AssignmentFailedScreen" component={AssignmentFailedScreen} />
      <Stack.Screen name="NoDriversAvailableScreen" component={NoDriversAvailableScreen} options={appBackOptions} />
    </Stack.Navigator>
  );
}

function MainNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MainTabs" component={MainTabNavigator} />
      <Stack.Screen name="BookingStack" component={BookingStackNavigator} options={appBackOptions} />
      <Stack.Screen name="ActiveTripStack" component={ActiveTripStackNavigator} options={appBackOptions} />
      
      {/* Shared actions can bubble from any customer stack. */}
      <Stack.Screen name="ActiveTripChatScreen" component={ActiveTripChatScreen} />
      <Stack.Screen name="ShareTrackingSheetScreen" component={ShareTrackingSheetScreen} />
      <Stack.Screen name="LiveTrackingExceptionsScreen" component={TripRouteDetailsScreen} />
      {/* Global Modals/Screens in Main */}
      <Stack.Screen name="CustomerSettingsScreen" component={ProfileScreen} />
      <Stack.Screen name="SupportChatScreen" component={SupportChatScreen} />
      <Stack.Screen name="ChangeProfilePhotoScreen" component={ChangeProfilePhotoScreen} options={{ presentation: 'transparentModal', animation: 'fade' }} />
      <Stack.Screen name="EditProfileScreen" component={EditProfileScreen} />
      <Stack.Screen name="SavedAddressesScreen" component={SavedAddressesScreen} />
      <Stack.Screen name="HistoricalTripDetailScreen" component={HistoricalTripDetailScreen} />
      <Stack.Screen name="NotificationCenterScreen" component={NotificationCenterScreen} />
      <Stack.Screen name="LogoutConfirmationScreen" component={LogoutConfirmationScreen} />
      <Stack.Screen name="ErrorScreen" component={ErrorRoute} />
      <Stack.Screen name="NetworkErrorScreen" component={NetworkErrorScreen} />
      <Stack.Screen name="ReconnectingScreen" component={ReconnectingScreen} />
      <Stack.Screen name="SearchUnavailableScreen" component={SearchUnavailableScreen} />
      <Stack.Screen name="RouteUnavailableScreen" component={RouteUnavailableScreen} />
      <Stack.Screen name="EmptyStateScreen" component={EmptyStateRoute} />
      <Stack.Screen name="LoadingSkeletonScreen" component={LoadingSkeletonScreen} />
      <Stack.Screen name="MapLoadingScreen" component={MapLoadingScreen} />
      {__DEV__ && <Stack.Screen name="Gallery" component={GalleryScreen} />}
    </Stack.Navigator>
  );
}

function OnboardingNavigator() {
  const { registrationStatus, authUid } = useSession();
  return (
    <Stack.Navigator key={`${authUid}:${registrationStatus}`} screenOptions={{ headerShown: false }}>
      {registrationStatus === 'needs_phone' ? <>
        <Stack.Screen name="PhoneCompletionScreen" component={PhoneCompletionScreen} />
        <Stack.Screen name="OtpVerificationScreen" component={OtpVerificationScreen} />
      </> : registrationStatus === 'needs_profile' ? (
        <Stack.Screen name="CreateProfileScreen" component={CreateProfileScreen} />
      ) : <Stack.Screen name="AccountRecoveryScreen" component={AccountRecoveryScreen} />}
    </Stack.Navigator>
  );
}

function RootNavigator({ splashComplete, onSplashComplete }: { splashComplete: boolean; onSplashComplete: () => void }) {
  useChatTripPrivacy(useBooking().trip);
  const { isLoggedIn, hasProfile, authUid } = useSession();

  if (!splashComplete || isLoggedIn === null || (isLoggedIn && hasProfile === null)) {
    return <BrandedSplash checkingAccount={isLoggedIn === true} onJourneyComplete={onSplashComplete} />;
  }

  return (
    <NavigationContainer ref={pushNavigationRef} onReady={() => { void flushPendingPush().catch(() => {}); }}>
      {!isLoggedIn ? (
        <AuthNavigator />
      ) : hasProfile ? (
        <MainNavigator key={authUid} />
      ) : (
        <OnboardingNavigator />
      )}
    </NavigationContainer>
  );
}

type AppProps = { sceneNotification?: RemoteMessage };

export default function App({ sceneNotification }: AppProps) {
  // iOS can start JS in the background to deliver a silent notification.
  const [opened, setOpened] = useState(
    () => Platform.OS !== 'ios' || AppState.currentState === 'active',
  );
  useEffect(() => {
    if (opened) return;
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setOpened(true);
    });
    if (AppState.currentState === 'active') setOpened(true);
    return () => subscription.remove();
  }, [opened]);
  if (!opened) return null;

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent={true} />
      <ErrorBoundary>
          <SessionProvider>
            <SessionContent sceneNotification={sceneNotification} />
          </SessionProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

// Booking data must not survive a Firebase identity change.
function SessionContent({ sceneNotification }: AppProps) {
  const { authUid, isLoggedIn, hasProfile } = useSession();
  const [splashComplete, setSplashComplete] = useState(false);
  const finishSplash = useCallback(() => setSplashComplete(true), []);
  usePushNotifications(authUid, isLoggedIn === true && hasProfile === true, sceneNotification);
  useChatPrivacy(authUid);
  return <BookingProvider key={authUid ?? 'signed-out'}><ChatNotifications onOpen={id => { if (pushNavigationRef.isReady()) pushNavigationRef.navigate("ActiveTripStack", { screen: "ActiveTripChatScreen", params: { bookingId: id } }); }}><RootNavigator splashComplete={splashComplete} onSplashComplete={finishSplash} /></ChatNotifications></BookingProvider>;
}

const styles = StyleSheet.create({
  tabIcon: { width: spacing.rowHeightStandard, height: spacing.xxxl, borderRadius: borderRadius.full, alignItems: 'center', justifyContent: 'center' },
  tabIconActive: { backgroundColor: colors.successContainer },
  galleryContainer: { flex: 1, backgroundColor: '#fff' },
  header: { fontSize: 24, fontWeight: 'bold', padding: 20, borderBottomWidth: 1, borderColor: '#eee' },
  item: { padding: 16, borderBottomWidth: 1, borderColor: '#f0f0f0' },
  itemText: { fontSize: 16, color: '#333' },
});

