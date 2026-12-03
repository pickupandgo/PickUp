import React, { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Icon from '../../components/atoms/Icon';
import {
  SettingsPage,
  SettingsSection,
} from '../../components/account/SettingsLayout';
import { PrimaryButton } from '../../components/atoms/PrimaryButton';
import { colors, typography } from '../../theme';
import { useI18n, type Locale } from '../../i18n';
import type { AccountScreenProps } from '../../types/navigation';

export interface SettingsLanguageScreenProps {
  readonly navigation: AccountScreenProps<'LanguageSelection'>['navigation'];
  readonly testID?: string;
}

const options = [
  { id: 'en', name: 'English' },
  { id: 'hi', name: 'हिन्दी' },
] as const;

export function SettingsLanguageScreen({
  navigation,
  testID,
}: SettingsLanguageScreenProps) {
  const { t, locale, setLocale } = useI18n();
  const [selected, setSelected] = useState<Locale>(locale);

  return (
    <SettingsPage
      title={t('language.title')}
      onBack={navigation.goBack}
      testID={testID}
    >
      <SettingsSection title={t('language.appLanguage')}>
        {options.map(({ id, name }, index) => {
          const checked = selected === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              accessibilityLabel={name}
              onPress={() => setSelected(id)}
              style={({ pressed }) => [
                styles.row,
                index < options.length - 1 && styles.divider,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.label}>{name}</Text>
              <Icon
                name={
                  checked ? 'radio_button_checked' : 'radio_button_unchecked'
                }
                color={checked ? colors.homeGreen : colors.outline}
                size={22}
              />
            </Pressable>
          );
        })}
      </SettingsSection>
      <PrimaryButton
        compact
        label={t('language.confirm')}
        disabled={selected === locale}
        onPress={() => {
          setLocale(selected);
          navigation.goBack();
        }}
      />
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.homeBorder,
  },
  pressed: { backgroundColor: colors.surfaceContainerLow },
  label: { ...typography.bodyLg, color: colors.primary, flex: 1 },
});

export default SettingsLanguageScreen;
