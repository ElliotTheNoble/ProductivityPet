import { StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/i18n';
import { PET_NAME_MAX_LENGTH, PET_NAME_PROBLEM_KEYS, checkPetName, visiblePetNameLength, cleanPetName } from '@/utils/pet-name';

// The one place a pet's name is typed (the adoption dialog and the Pet Album's Rename Pet dialog). It shows the rules as the person types, and
// the screen using it asks checkPetName(value) before it saves, so a name the rules refuse can never be saved.
export function PetNameField({
  value,
  onChangeText,
  onSubmit,
  disabled,
  autoFocus,
  testID,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit?: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
  testID?: string;
}) {
  const { t } = useT();
  const theme = useTheme();
  const check = checkPetName(value);
  const problem = check.ok ? null : check.problem;
  const count = visiblePetNameLength(cleanPetName(value));
  return (
    <View style={styles.wrap}>
      <ThemedText type="smallBold">{t('petNameLabel')}</ThemedText>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        editable={!disabled}
        autoFocus={autoFocus}
        autoCapitalize="words"
        autoCorrect={false}
        maxLength={PET_NAME_MAX_LENGTH * 2}
        returnKeyType="done"
        placeholder={t('petNamePlaceholder')}
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel={t('petNameLabel')}
        style={[styles.input, { color: theme.text, borderColor: problem ? theme.accent : theme.backgroundSelected, backgroundColor: theme.background }]}
      />
      <View style={styles.row}>
        <ThemedText type="small" themeColor={problem ? 'accent' : 'textSecondary'} style={styles.message} accessibilityRole={problem ? 'alert' : undefined}>
          {problem ? t(PET_NAME_PROBLEM_KEYS[problem], { max: PET_NAME_MAX_LENGTH }) : t('petNameHelp', { max: PET_NAME_MAX_LENGTH })}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t('petNameCount', { n: count, max: PET_NAME_MAX_LENGTH })}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.one },
  input: { minHeight: 44, borderWidth: 1, borderRadius: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, fontSize: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: Spacing.two },
  message: { flexShrink: 1, flexBasis: 0, flexGrow: 1, minWidth: 0 },
});
