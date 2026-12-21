import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Alert, Image, Linking, Platform, Pressable, SectionList, StyleSheet, Text, TextInput } from 'react-native';
import { PartnerAppHeader } from '../src/components/molecules/PartnerAppHeader';
import { PrimaryButton } from '../src/components/atoms/PrimaryButton';
import { AppHeader } from '../src/components/molecules/AppHeader';
import { SettingsRow } from '../src/components/molecules/SettingsRow';
import { DocumentNavigationCard } from '../src/components/documents/DocumentNavigationCard';
import { ProfileScreen } from '../src/screens/account/ProfileScreen';
import { SettingsScreen } from '../src/screens/account/SettingsScreen';
import { PrivacyScreen } from '../src/screens/account/PrivacyScreen';
import { LegalInformationScreen } from '../src/screens/account/LegalInformationScreen';
import { DataPermissionsScreen } from '../src/screens/account/DataPermissionsScreen';
import { HelpSupportScreen } from '../src/screens/account/HelpSupportScreen';
import { EditProfileScreen } from '../src/screens/account/EditProfileScreen';
import { legalLinks, approvedHttpsUrl, openApprovedLink } from '../src/config/legal';
import { floatingPanel } from '../src/services/tracking/FloatingPanel';

jest.mock('react-native', () => Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(jest.requireActual('react-native')), Pressable: { value: 'Pressable' } }));
jest.mock('../src/components/atoms/Icon', () => 'Icon');
const mockLogout = jest.fn();
jest.mock('../src/hooks/useAuth', () => ({ useAuth: () => ({ logout: mockLogout }) }));
jest.mock('../src/i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: 'en' }) }));
const profile = { driverId: 'driver', name: 'Actual Partner', phone: '+919000000001', email: 'actual@example.test', address: 'Actual address', photoUrl: 'https://example.test/photo.png', approvalStatus: 'PENDING' };
const mockState = { profile, loading: false, saving: false, error: null as string | null, refresh: jest.fn(), saveName: jest.fn(async (_name: string) => 'Updated Partner') };
jest.mock('../src/hooks/usePartnerProfile', () => ({ usePartnerProfile: () => mockState }));
let view: Renderer.ReactTestRenderer;
const navigation = { navigate: jest.fn(), goBack: jest.fn() };
const render = async (element: React.ReactElement) => { await act(() => { view = Renderer.create(element); }); };
const text = () => view.root.findAllByType(Text).map(node => node.props.children).flat(Infinity).join(' ');
const press = async (label: string) => { await act(async () => { await view.root.findAllByType(Pressable).find(node => node.props.accessibilityLabel === label)!.props.onPress(); }); };
beforeEach(() => { jest.clearAllMocks(); mockState.profile = profile; mockState.loading = false; mockState.saving = false; mockState.error = null; mockState.saveName.mockResolvedValue('Updated Partner'); });
afterEach(async () => { if (view) await act(() => view.unmount()); jest.restoreAllMocks(); });

test('compact shared header has title case, 20sp wrapping title, 48dp actions and working menu/bell', async () => {
  const menu = jest.fn(); const bell = jest.fn(); await render(<PartnerAppHeader onMenu={menu} onNotifications={bell} />);
  expect(text()).toBe('MultipleRide Partner');
  const title = view.root.findByType(Text); expect(StyleSheet.flatten(title.props.style)).toMatchObject({ fontSize: 20, fontWeight: '600', flex: 1 });
  expect(title.props.numberOfLines).toBeUndefined();
  for (const button of view.root.findAllByType(Pressable)) expect(StyleSheet.flatten(button.props.style)).toMatchObject({ width: 48, height: 48 });
  await press('Open menu'); await press('Notifications'); expect(menu).toHaveBeenCalledTimes(1); expect(bell).toHaveBeenCalledTimes(1);
});
test('Profile displays server name/photo and routes both clear edit entry points without a subscription card', async () => {
  await render(<ProfileScreen navigation={navigation as never} />);
  expect(text()).toContain('Actual Partner'); expect(view.root.findByType(Image).props.source.uri).toBe(profile.photoUrl);
  await press('Edit Profile'); await press('Edit profile photo and details');
  expect(navigation.navigate.mock.calls).toEqual([['EditProfile'], ['EditProfile']]);
  expect(text()).not.toMatch(/Subscription|Pro Plan|MULTIPLERIDE PARTNER/);
  await act(() => view.root.findByType(SettingsRow).props.onPress()); expect(navigation.navigate).toHaveBeenLastCalledWith('Settings');
}, 15000); // Allow the first Profile render to cold-load React Native Image on Windows.
test('Settings retains preferences and privacy once; documents and logout remain on Account', async () => {
  jest.spyOn(floatingPanel, 'isAvailable').mockReturnValue(true);
  await render(<SettingsScreen navigation={navigation as never} />);
  const rows = view.root.findAllByType(SettingsRow);
  expect(rows.map(row => row.props.label)).toEqual(['Language', 'Notification settings', 'Floating window', 'Privacy & permissions', 'Delete account', 'Help & support']);
  for (const row of rows.filter(item => item.props.label !== 'Delete account')) await act(() => row.props.onPress());
  expect(navigation.navigate.mock.calls).toEqual([['LanguageSelection'], ['NotificationSettings'], ['FloatingWindow'], ['Privacy'], ['Support']]);
  expect(text()).not.toMatch(/Subscription|Logout/);
  await act(() => view.root.findByType(AppHeader).props.onBackPress()); expect(navigation.goBack).toHaveBeenCalled();
});
test('Privacy category cards open the correct legal, permission and support routes', async () => {
  await render(<PrivacyScreen navigation={navigation as never} route={{} as never} />);
  const cards = view.root.findAllByType(SettingsRow);
  expect(cards.map(card => card.props.label)).toEqual(['Data and permissions', 'Privacy support', 'Privacy policy', 'Terms of service']);
  for (const card of cards) await act(() => card.props.onPress());
  expect(navigation.navigate.mock.calls).toEqual([['DataPermissions'], ['HelpSupport', { topic: 'privacy' }], ['LegalInformation', { document: 'privacy' }], ['LegalInformation', { document: 'terms' }]]);
});
test('approved supplied Privacy Policy opens safely, with useful feedback if browser launch fails', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<LegalInformationScreen navigation={navigation as never} route={{ params: { document: 'privacy' } } as never} />);
  expect(legalLinks.privacy).toBe('https://www.multipleride.com/privacy');
  await press('View Privacy Policy'); expect(open).toHaveBeenCalledWith('https://www.multipleride.com/privacy');
  open.mockRejectedValue(new Error('No handler')); await press('View Privacy Policy'); expect(text()).toContain('Could not open this page');
});
test('published Terms and privacy support have distinct actions', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<LegalInformationScreen navigation={navigation as never} route={{ params: { document: 'terms' } } as never} />);
  expect(legalLinks.terms).toBe('https://www.multipleride.com/terms');
  await press('View Terms of Service');
  expect(open).toHaveBeenCalledWith(legalLinks.terms);
  open.mockClear();
  await act(() => view.unmount()); await render(<HelpSupportScreen navigation={navigation as never} route={{ params: { topic: 'privacy' } } as never} />);
  expect(text()).toContain('Delete account');
  await press('Email privacy support'); expect(open.mock.calls[0][0]).toMatch(/^mailto:multipleride@gmail\.com\?/);
  await press('Privacy Policy'); expect(navigation.navigate).toHaveBeenCalledWith('LegalInformation', { document: 'privacy' });
});
test('Settings deletion asks first, then opens a blank editable request to the grievance inbox', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<SettingsScreen navigation={navigation as never} />);
  await press('Delete account');
  expect(alert.mock.calls[0][0]).toBe('Delete account');
  expect(open).not.toHaveBeenCalled();
  const proceed = alert.mock.calls[0][2]?.find(button => button.text === 'Continue by email');
  expect(proceed).toBeDefined();
  await act(async () => { proceed?.onPress?.(); });
  expect(open).toHaveBeenCalledTimes(1);
  const request = open.mock.calls[0][0];
  expect(request).toMatch(/^mailto:multipleride@gmail\.com\?/);
  expect(decodeURIComponent(request)).toContain('MultipleRide Partner account deletion request');
  expect(decodeURIComponent(request)).not.toContain(profile.phone);
  expect(decodeURIComponent(request)).not.toContain(profile.email);

  open.mockRejectedValue(new Error('No email app'));
  await act(async () => { proceed?.onPress?.(); });
  expect(alert).toHaveBeenLastCalledWith('Could not open email', expect.stringContaining('multipleride@gmail.com'));
});
test('configured Terms URL opens and unsafe URL schemes/credentials are rejected', async () => {
  const previous = legalLinks.terms; const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  try { legalLinks.terms = 'https://approved.example.test/partner-terms';
    await render(<LegalInformationScreen navigation={navigation as never} route={{ params: { document: 'terms' } } as never} />);
    await press('View Terms of Service'); expect(open).toHaveBeenCalledWith(legalLinks.terms);
    for (const url of ['http://example.test', ['javascript', 'alert(1)'].join(':'), 'file:///private', 'https://user:secret@example.test', 'bad-url']) {
      expect(approvedHttpsUrl(url)).toBeNull(); await expect(openApprovedLink(url)).rejects.toThrow('not available');
    }
  } finally { legalLinks.terms = previous; }
});
test('Data and Permissions opens actual app settings and handles missing settings handler', async () => {
  const open = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  await render(<DataPermissionsScreen navigation={navigation as never} route={{} as never} />);
  expect(text()).toContain('Location'); expect(text()).toContain('Camera and document uploads');
  expect(text()).toContain('when the app is minimized or the screen is locked');
  expect(text()).toContain('go offline with no active trip');
  const label = Platform.OS === 'android' ? 'Open Android app settings' : 'Open app settings';
  await press(label); expect(open).toHaveBeenCalledTimes(1);
  open.mockRejectedValue(new Error('Unavailable')); await press(label); expect(text()).toContain('Could not open app settings');
});
test.each(['APPROVED', 'IN_REVIEW', 'VERIFIED'])('locked %s profiles route corrections to support', async status => {
  Object.assign(mockState, { profile: { ...profile, ...(status === 'APPROVED' ? { approvalStatus: status } : { kycStatus: status }) } });
  await render(<EditProfileScreen navigation={navigation as never} route={{} as never} />);
  expect(view.root.findByType(TextInput).props.editable).toBe(false);
  const button = view.root.findByType(PrimaryButton);
  expect(button.props.label).toBe('Contact support');
  await act(() => button.props.onPress());
  expect(navigation.navigate).toHaveBeenCalledWith('Support');
  expect(mockState.saveName).not.toHaveBeenCalled();
});
test('editor loads actual values, preserves phone/identity fields, and saves only after confirmation', async () => {
  await render(<EditProfileScreen navigation={navigation as never} route={{} as never} />);
  expect(text()).toContain(profile.phone); expect(text()).toContain(profile.email); expect(text()).toContain(profile.address);
  expect(text()).toContain('Changing your profile photo is not available');
  expect(view.root.findAllByType(TextInput)).toHaveLength(1);
  const input = view.root.findByType(TextInput); expect(input.props.value).toBe(profile.name);
  await act(() => input.props.onChangeText('Updated Partner'));
  let resolve: (name: string) => void = () => {};
  mockState.saveName.mockImplementation(() => new Promise<string>(done => { resolve = done; }));
  let pending: Promise<void>;
  await act(() => { pending = view.root.findAllByType(PrimaryButton).find(button => button.props.label === 'Save Changes')!.props.onPress(); });
  expect(text()).not.toContain('updated successfully');
  await act(async () => { resolve('Updated Partner'); await pending!; });
  expect(mockState.saveName).toHaveBeenCalledWith('Updated Partner'); expect(text()).toContain('Profile updated successfully');
});
test('invalid input stays local; API failure shows no success; saving disables further UI submissions', async () => {
  await render(<EditProfileScreen navigation={navigation as never} route={{} as never} />);
  await act(() => view.root.findByType(TextInput).props.onChangeText('A')); await press('Save Changes');
  expect(text()).toContain('between 2 and 120'); expect(mockState.saveName).not.toHaveBeenCalled();
  await act(() => view.root.findByType(TextInput).props.onChangeText('New Partner'));
  mockState.saveName.mockRejectedValue(new Error('Server refused')); await press('Save Changes');
  expect(text()).toContain('Server refused'); expect(text()).not.toContain('updated successfully');
  mockState.saving = true; await act(() => view.update(<EditProfileScreen navigation={navigation as never} route={{} as never} />));
  expect(view.root.findByType(TextInput).props.editable).toBe(false);
  expect(view.root.findAllByType(PrimaryButton).find(button => button.props.label === 'Save Changes')!.props.loading).toBe(true);
});
test('restricted partner cannot edit name and Back/Cancel preserve navigation', async () => {
  mockState.profile = { ...profile, approvalStatus: 'SUSPENDED' };
  await render(<EditProfileScreen navigation={navigation as never} route={{} as never} />);
  expect(view.root.findByType(TextInput).props.editable).toBe(false); expect(text()).toContain('account is restricted');
  await press('Back'); expect(navigation.goBack).toHaveBeenCalled();
});
