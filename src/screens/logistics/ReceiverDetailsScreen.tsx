import React, { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Image,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, borderRadius, typography, shadows } from '../../theme';
import Feather from 'react-native-vector-icons/Feather';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import { useBooking } from '../../state/BookingContext';
import Button from '../../components/atoms/Button';
import { KeyboardAwareScrollView, useKeyboardAware } from '../../components/organisms';
import { getAuth } from '@react-native-firebase/auth';
import type { ResolvedPlace } from '../../api/geocoding';
import { withAddressDetails } from '../../utils/locationDetails';
import { getSavedAddresses, saveAddress, updateSavedAddress } from '../../state/savedAddresses';
import { saveRecentLocation } from '../../state/recentLocations';
import { mockVehicleTypes } from '../../data/mockData';

export interface ReceiverDetailsScreenProps {
  readonly dropNumber?: number;
  readonly dropAddress?: string;
  readonly onBack?: () => void;
  readonly onContinue?: (data: { name: string; phone: string; instructions: string }) => void;
}

const LegacyReceiverDetailsScreen: React.FC<ReceiverDetailsScreenProps & { navigation?: any }> = ({
  dropNumber = 1,
  dropAddress,
  onBack,
  onContinue,
  navigation,
}) => {
  const { draft, replaceDrop } = useBooking();
  const index = dropNumber - 1;
  const drop = draft.drops[index];
  const keyboardAwareRef = useRef<any>(null);
  const scrollToInput = useCallback((target: any) => {
    keyboardAwareRef.current?.scrollIntoView(target);
  }, []);
  const [name, setName] = useState(drop?.receiverName ?? '');
  const [phone, setPhone] = useState(drop?.receiverPhone ?? '');
  const [instructions, setInstructions] = useState(drop?.instructions ?? '');

  const handleContinue = () => {
    if (!name.trim() || !/^\+?[0-9]{10,15}$/.test(phone.trim()) || !drop) return;
    replaceDrop(index, { ...drop, receiverName: name.trim(), receiverPhone: phone.trim(), instructions: instructions.trim() });
    if (onContinue) onContinue({ name: name.trim(), phone: phone.trim(), instructions: instructions.trim() });
    else navigation?.navigate('ReviewBookingScreen');
  };

  const isContinueDisabled = !drop || !name.trim() || !/^\+?[0-9]{10,15}$/.test(phone.trim());

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Top App Bar */}
      <View style={styles.header}>
        <Pressable
          style={styles.iconButton}
          onPress={() => (onBack ? onBack() : navigation?.goBack())}
          accessibilityRole="button"
        >
          <Feather name="arrow-left" size={24} color={colors.primary} />
        </Pressable>
        <Text style={styles.headerTitle}>Delivery</Text>
        <View style={styles.iconButton} />
      </View>

      <KeyboardAwareScrollView
        ref={keyboardAwareRef}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        footer={
          <View style={styles.footer}>
            <Button
              label="CONTINUE"
              onPress={handleContinue}
              variant="primary"
              disabled={isContinueDisabled}
              fullWidth
            />
          </View>
        }
      >
        {/* Destination Header */}
        <View style={styles.destinationCard}>
          <View style={styles.locationIconCircle}>
            <MaterialIcons name="location-on" size={20} color={colors.onSecondaryContainer} />
          </View>
          <View style={styles.destinationTextContainer}>
            <Text style={styles.dropLabel}>DROP {dropNumber}</Text>
            <Text style={styles.dropAddress}>{dropAddress ?? drop?.address ?? 'Select a drop location'}</Text>
          </View>
        </View>

        {/* Form Section */}
        <View style={styles.formSection}>
          <Text style={styles.formTitle}>Who is receiving the goods?</Text>

          {/* Input 1 (Name) */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>RECEIVER NAME</Text>
            <TextInput
              style={styles.textInput}
              placeholder="Enter name"
                maxLength={100}
              placeholderTextColor={colors.outlineVariant}
              value={name}
              onChangeText={setName}
              onFocus={(e) => scrollToInput(e?.target ?? e?.nativeEvent?.target)}
            />
          </View>

          {/* Input 2 (Contact) */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>MOBILE NUMBER</Text>
            <View style={styles.phoneInputContainer}>
              <Text style={styles.phonePrefix}>+91</Text>
              <TextInput
                style={styles.phoneInput}
                placeholder="Enter 10-digit number"
                placeholderTextColor={colors.outlineVariant}
                keyboardType="phone-pad"
                maxLength={10}
                value={phone}
                onChangeText={setPhone}
                onFocus={(e) => scrollToInput(e?.target ?? e?.nativeEvent?.target)}
              />
            </View>
          </View>

          {/* Input 3 (Instructions) */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>DELIVERY INSTRUCTIONS (OPTIONAL)</Text>
            <TextInput
              style={[styles.textInput, styles.textArea]}
              placeholder="e.g. Near the blue gate, 2nd floor..."
                maxLength={1000}
              placeholderTextColor={colors.outlineVariant}
              multiline
              numberOfLines={3}
              value={instructions}
              onChangeText={setInstructions}
              onFocus={(e) => scrollToInput(e?.target ?? e?.nativeEvent?.target)}
              textAlignVertical="top"
            />
          </View>
        </View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
};

type ReceiverFields = {
  name: string;
  phone: string;
  instructions: string;
  houseDetails: string;
  saveAs?: 'Home' | 'Shop' | 'Other';
};

const receiverFields = (place: ResolvedPlace): ReceiverFields => {
  const digits = (place.receiverPhone ?? '').replace(/\D/g, '');
  return {
    name: place.receiverName ?? '',
    phone: digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits,
    instructions: place.instructions ?? '',
    houseDetails: place.addressDetails ?? '',
  };
};

const BookingReceiverDetails: React.FC<{ navigation?: any }> = ({ navigation }) => {
  const { draft, customerId, replaceDrop } = useBooking();
  const scrollRef = useRef<any>(null);
  const scrollToInput = useCallback((target: any) => { scrollRef.current?.scrollIntoView(target); }, []);
  const saving = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const [fields, setFields] = useState<Record<string, ReceiverFields>>({});
  const keyFor = (place: ResolvedPlace, index: number) => `${index}:${place.latitude}:${place.longitude}`;
  const currentUser = getAuth().currentUser;
  const ownDigits = currentUser?.uid === customerId ? (currentUser?.phoneNumber ?? '').replace(/\D/g, '') : '';
  const ownPhone = ownDigits.length === 12 && ownDigits.startsWith('91') ? ownDigits.slice(2) : ownDigits;
  const rows = draft.drops.map((place, index) => {
    const key = keyFor(place, index);
    return { key, place, details: fields[key] ?? receiverFields(place) };
  });
  const update = (key: string, details: ReceiverFields, change: Partial<ReceiverFields>) => {
    setFields(previous => ({ ...previous, [key]: { ...(previous[key] ?? details), ...change } }));
    setError(undefined);
  };
  const vehicle = mockVehicleTypes.find(item => [item.name, item.id, item.category].includes(draft.vehicleType ?? ''));
  const canContinue = draft.serviceType === 'GOODS' && Boolean(vehicle) && rows.length > 0 &&
    rows.every(({ details }) => details.name.trim().length > 0 && /^\d{10}$/.test(details.phone));
  const toPlace = ({ place, details }: typeof rows[number]) => ({
    ...withAddressDetails(place, details.houseDetails),
    receiverName: details.name.trim(),
    receiverPhone: details.phone.trim(),
    instructions: details.instructions.trim() || undefined,
  });
  const preserveDraft = () => rows.forEach((row, index) => replaceDrop(index, toPlace(row)));
  const backToVehicles = () => {
    preserveDraft();
    if (navigation?.popTo) navigation.popTo('SelectVehicleScreen');
    else navigation?.goBack();
  };
  const handleContinue = async () => {
    if (!canContinue || saving.current) return;
    if (!customerId || getAuth().currentUser?.uid !== customerId) {
      setError('Sign in again before saving your receiver details.');
      return;
    }
    saving.current = true;
    setSubmitting(true);
    try {
      for (const row of rows) {
        if (!row.details.saveAs) continue;
        const place = toPlace(row);
        const label = row.details.saveAs;
        const id = `location_${label}_${place.latitude}_${place.longitude}`;
        const existing = await getSavedAddresses(customerId);
        if (getAuth().currentUser?.uid !== customerId) return;
        const input = { id, title: label, icon: label === 'Home' ? 'home' as const : label === 'Shop' ? 'box' as const : 'map-pin' as const,
          addressLine1: place.address, addressLine2: '', latitude: place.latitude, longitude: place.longitude };
        const result = existing.some(item => item.id === id)
          ? await updateSavedAddress(id, input, customerId) : await saveAddress(input, customerId);
        if (!result.some(item => item.id === id && item.addressLine1 === place.address)) throw new Error('Could not save the address. Retry or deselect Save as.');
      }
      if (getAuth().currentUser?.uid !== customerId) return;
      preserveDraft();
      rows.forEach(row => {
        const place = toPlace(row);
        void saveRecentLocation({ name: row.place.address.split(',')[0].trim(), address: place.address,
          latitude: place.latitude, longitude: place.longitude, placeId: place.placeId }, customerId);
      });
      Keyboard.dismiss();
      navigation?.navigate('GoodsDetailsScreen');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save receiver details. Please retry.');
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  };

  if (draft.serviceType !== 'GOODS' || !vehicle || !rows.length) {
    return <SafeAreaView style={styles.safeArea}><Text style={styles.emptyText}>Choose a parcel vehicle and destination first.</Text><Button label="Choose vehicle" onPress={backToVehicles} /></SafeAreaView>;
  }
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back to vehicle selection" onPress={backToVehicles}>
          <Feather name="arrow-left" size={spacing.xl} color={colors.primary} />
        </Pressable>
        <Text style={styles.headerTitle}>Receiver details</Text>
        <View style={styles.iconButton} />
      </View>
      <KeyboardAwareScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        footer={<View style={styles.footer}><Button label="Continue" onPress={handleContinue} disabled={!canContinue || submitting} loading={submitting} fullWidth /></View>}>
        <View style={styles.routeCard}>
          <Text style={styles.dropLabel}>PICKUP</Text>
          <Text style={styles.routeAddress}>{draft.pickup?.address}</Text>
          {rows.map(({ key, place }, index) => <View key={key} style={styles.routeStop}><Text style={styles.dropLabel}>DROP {index + 1}</Text><Text style={styles.routeAddress}>{place.address}</Text></View>)}
          <Pressable style={styles.editRoute} onPress={backToVehicles} accessibilityRole="button" accessibilityLabel="Edit route"><Feather name="edit-2" size={spacing.md} color={colors.primary} /><Text style={styles.link}>Edit route</Text></Pressable>
        </View>
        <View style={styles.vehicleCard}>
          <Image source={vehicle.image} style={styles.vehicleImage} resizeMode="contain" />
          <View style={styles.destinationTextContainer}><Text style={styles.formTitle}>{vehicle.name}</Text><Text style={styles.routeAddress}>{vehicle.capacity}</Text></View>
          <Pressable onPress={backToVehicles} accessibilityRole="button" accessibilityLabel="Change vehicle"><Text style={styles.link}>Change</Text></Pressable>
        </View>
        <Pressable style={styles.editRoute} accessibilityRole="button" accessibilityLabel="Edit pickup contact" onPress={() => {
          preserveDraft();
          navigation?.navigate('SelectLocationScreen', { locationsOnly: false, mode: 'edit', editTarget: { type: 'pickup' }, returnToReceiverDetails: true });
        }}><Feather name="edit-2" size={spacing.md} color={colors.primary} /><Text style={styles.link}>Edit pickup contact (optional)</Text></Pressable>
        {rows.map(({ key, details }, index) => <View key={key} style={styles.formSection}>
          <Text style={styles.formTitle}>Drop {index + 1}</Text>
          <TextInput style={styles.textInput} accessibilityLabel={`Drop ${index + 1} receiver name`} placeholder="Receiver name" placeholderTextColor={colors.onSurfaceVariant} value={details.name} onChangeText={name => update(key, details, { name })} onFocus={event => scrollToInput(event.target ?? event.nativeEvent.target)} maxLength={100} autoCapitalize="words" />
          <View style={styles.phoneInputContainer}><Text style={styles.phonePrefix}>+91</Text><TextInput style={styles.phoneInput} accessibilityLabel={`Drop ${index + 1} mobile number`} placeholder="Mobile number" placeholderTextColor={colors.onSurfaceVariant} value={details.phone} onChangeText={phone => update(key, details, { phone: phone.replace(/\D/g, '').slice(0, 10) })} onFocus={event => scrollToInput(event.target ?? event.nativeEvent.target)} keyboardType="phone-pad" maxLength={10} /></View>
          {ownPhone.length === 10 && <Pressable accessibilityRole="button" accessibilityLabel={`Use my number for drop ${index + 1}`} onPress={() => update(key, details, { phone: ownPhone })}><Text style={styles.link}>Use my mobile number</Text></Pressable>}
          <TextInput style={styles.textInput} accessibilityLabel={`Drop ${index + 1} house details`} placeholder="House / apartment / shop (optional)" placeholderTextColor={colors.onSurfaceVariant} value={details.houseDetails} onChangeText={houseDetails => update(key, details, { houseDetails })} onFocus={event => scrollToInput(event.target ?? event.nativeEvent.target)} />
          <TextInput style={[styles.textInput, styles.textArea]} accessibilityLabel={`Drop ${index + 1} delivery instructions`} placeholder="Delivery instructions (optional)" placeholderTextColor={colors.onSurfaceVariant} value={details.instructions} onChangeText={instructions => update(key, details, { instructions })} onFocus={event => scrollToInput(event.target ?? event.nativeEvent.target)} multiline maxLength={1000} />
          <Text style={styles.inputLabel}>SAVE AS (OPTIONAL)</Text>
          <View style={styles.saveAsRow}>{(['Home', 'Shop', 'Other'] as const).map(label => <Pressable key={label} style={[styles.saveAsChip, details.saveAs === label && styles.saveAsSelected]} accessibilityRole="button" accessibilityLabel={`Save drop ${index + 1} as ${label}`} accessibilityState={{ selected: details.saveAs === label }} onPress={() => update(key, details, { saveAs: details.saveAs === label ? undefined : label })}><Text style={styles.link}>{label}</Text></Pressable>)}</View>
        </View>)}
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
};

const ReceiverDetailsScreen: React.FC<ReceiverDetailsScreenProps & { navigation?: any; route?: { params?: { bookingFlow?: boolean } } }> = props =>
  props.route?.params?.bookingFlow ? <BookingReceiverDetails navigation={props.navigation} /> : <LegacyReceiverDetailsScreen {...props} />;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboardAvoid: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    height: spacing.rowHeightStandard,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: typography.headlineSm.fontSize,
    fontWeight: typography.headlineSm.fontWeight,
    color: colors.primary,
    fontFamily: typography.headlineSm.fontFamily,
  },
  scrollContent: {
    padding: spacing.marginMobile,
    paddingBottom: spacing.xxxl,
    gap: spacing.xl,
  },
  destinationCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    backgroundColor: colors.surfaceContainerLow,
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceContainerHighest,
  },
  locationIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.secondaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  destinationTextContainer: {
    flex: 1,
  },
  dropLabel: {
    fontSize: typography.labelCaps.fontSize,
    fontWeight: typography.labelCaps.fontWeight,
    color: colors.secondary,
    fontFamily: typography.labelCaps.fontFamily,
    letterSpacing: typography.labelCaps.letterSpacing,
    marginBottom: 4,
  },
  dropAddress: {
    fontSize: typography.headlineSm.fontSize,
    fontWeight: typography.headlineSm.fontWeight,
    color: colors.onSurface,
    fontFamily: typography.headlineSm.fontFamily,
  },
  formSection: {
    gap: spacing.lg,
  },
  formTitle: {
    fontSize: typography.headlineSm.fontSize,
    fontWeight: typography.headlineSm.fontWeight,
    color: colors.onSurface,
    fontFamily: typography.headlineSm.fontFamily,
    marginBottom: spacing.xs,
  },
  inputGroup: {
    gap: spacing.xs,
  },
  inputLabel: {
    fontSize: typography.labelCaps.fontSize,
    fontWeight: typography.labelCaps.fontWeight,
    color: colors.onSurfaceVariant,
    fontFamily: typography.labelCaps.fontFamily,
    letterSpacing: typography.labelCaps.letterSpacing,
  },
  textInput: {
    backgroundColor: colors.surfaceVariant,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: typography.bodyLg.fontSize,
    color: colors.onSurface,
    fontFamily: typography.bodyLg.fontFamily,
  },
  phoneInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceVariant,
    borderRadius: borderRadius.md,
    overflow: 'hidden',
  },
  phonePrefix: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: typography.bodyLg.fontSize,
    color: colors.onSurfaceVariant,
    fontFamily: typography.bodyLg.fontFamily,
    borderRightWidth: 1,
    borderRightColor: colors.outlineVariant + '4D', // 30% opacity
  },
  phoneInput: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: typography.bodyLg.fontSize,
    color: colors.onSurface,
    fontFamily: typography.bodyLg.fontFamily,
  },
  textArea: {
    minHeight: 100,
  },
  footer: {
    padding: spacing.marginMobile,
    backgroundColor: colors.surfaceContainerLowest + 'CC', // 80% opacity
    borderTopWidth: 1,
    borderTopColor: colors.surfaceContainerHighest,
  },
  routeCard: { padding: spacing.lg, borderRadius: borderRadius.lg, backgroundColor: colors.surfaceContainerLow, borderWidth: 1, borderColor: colors.surfaceContainerHighest },
  routeStop: { marginTop: spacing.md },
  routeAddress: { ...typography.bodyMd, color: colors.onSurface },
  editRoute: { flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.sm },
  link: { ...typography.bodyMd, color: colors.primary },
  vehicleCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: borderRadius.lg, padding: spacing.md, backgroundColor: colors.surfaceContainerLow },
  vehicleImage: { width: 72, height: 56 },
  saveAsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  saveAsChip: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: borderRadius.md, borderWidth: 1, borderColor: colors.outlineVariant },
  saveAsSelected: { backgroundColor: colors.secondaryContainer },
  error: { ...typography.bodyMd, color: colors.error },
  emptyText: { ...typography.bodyLg, padding: spacing.lg, color: colors.onSurface },
});

export default ReceiverDetailsScreen;
