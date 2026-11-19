import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, PageShell } from '@/components/family-ui';
import { PetNameField } from '@/components/pet-name-field';
import { SpeciesPicker } from '@/components/species-picker';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { usePetFamily } from '@/hooks/use-pet-family';
import { useT, type Msg } from '@/i18n';
import { chooseStarterPet, isStarterChoiceOpen } from '@/utils/pet-family';
import { checkPetName } from '@/utils/pet-name';
import { DEFAULT_SPECIES, type SpeciesId } from '@/utils/pet-species';

// "Choose your first pet": shown ONCE to a genuinely new profile (a brand-new install, or a child profile created after the feature started), after the welcome
// flow and before the first pet is cared for. The player picks one of the six animals (the Kitty is already chosen, so one tap keeps the usual start) and may
// give it a name. The starter egg, its progress, tokens and care values stay exactly as they are (see chooseStarterPet in @/utils/pet-family.ts). A profile that
// is not eligible (every existing one) is sent straight back to Home when this address is opened, and is never asked.
export function FirstPetScreen() {
  const { t } = useT();
  const router = useRouter();
  const family = usePetFamily();
  const [species, setSpecies] = useState<SpeciesId>(DEFAULT_SPECIES);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Msg | null>(null);
  const open = isStarterChoiceOpen(family);

  // Not eligible (an existing profile opened this address, or the choice was already made): back to Home, nothing changes.
  useEffect(() => {
    if (family && !open && !busy) router.replace('/');
  }, [family, open, busy, router]);

  async function start() {
    if (busy || !checkPetName(name).ok) return;
    setBusy(true);
    setError(null);
    const result = await chooseStarterPet(species, name);
    if (result.ok) {
      router.replace('/');
      return;
    }
    setBusy(false);
    if (result.reason === 'not-available') router.replace('/');
    else setError(result.reason === 'invalid-name' ? { key: 'adoptNameInvalid' } : result.reason === 'busy' ? { key: 'firstPetBusy' } : { key: 'firstPetFail' });
  }

  if (!family || !open) return <PageShell>{null}</PageShell>;

  return (
    <PageShell maxWidth={640} compact>
      <View style={styles.hero}>
        <ThemedText style={styles.paw}>🥚</ThemedText>
        <ThemedText style={styles.title}>{t('firstPetTitle')}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.subtitle}>
          {t('firstPetSubtitle')}
        </ThemedText>
      </View>
      <Card>
        <SpeciesPicker value={species} onChange={setSpecies} disabled={busy} />
      </Card>
      <Card>
        <PetNameField value={name} onChangeText={setName} onSubmit={start} disabled={busy} testID="first-pet-name-input" />
      </Card>
      {error ? (
        <ThemedText type="smallBold" accessibilityRole="alert" style={styles.error}>
          {t(error.key, error.params)}
        </ThemedText>
      ) : null}
      <Button label={busy ? t('pleaseWait') : t('firstPetStart')} onPress={() => void start()} disabled={busy || !checkPetName(name).ok} />
    </PageShell>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: Spacing.one, paddingTop: Spacing.three },
  paw: { fontSize: 44, lineHeight: 52 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', textAlign: 'center' },
  subtitle: { textAlign: 'center' },
  error: { color: '#C0392B' },
});
