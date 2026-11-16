import { StyleSheet, View } from 'react-native';

import { HoverPressable as Pressable } from '@/components/hover-pressable';
import { PetAvatar } from '@/components/pet-avatar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { SPECIES_IDS, SPECIES_NAME_KEYS, type SpeciesId } from '@/utils/pet-species';
import { useTheme } from '@/hooks/use-theme';

// The cards offered when adopting a new egg: one pastel card per animal, with a small picture of it as a Baby and its name. The chosen one is
// outlined and marked; everyone grows the same way (see @/utils/pet-species.ts). Used inside the adopt dialog (see @/components/pet-family-bar.tsx).
export function SpeciesPicker({ value, onChange, disabled }: { value: SpeciesId; onChange: (species: SpeciesId) => void; disabled?: boolean }) {
  const { t } = useT();
  const theme = useTheme();
  return (
    <View style={styles.grid} accessibilityRole="radiogroup">
      {SPECIES_IDS.map((species) => {
        const selected = species === value;
        return (
          <Pressable
            key={species}
            testID={`species-${species}`}
            disabled={disabled}
            onPress={() => onChange(species)}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled: !!disabled }}
            accessibilityLabel={t('speciesPickLabel', { species: t(SPECIES_NAME_KEYS[species]) })}
            style={({ pressed }) => [styles.cardWrap, pressed && styles.pressed]}>
            <ThemedView
              type={selected ? 'peach' : 'backgroundElement'}
              style={[styles.card, { borderColor: selected ? theme.accent : 'transparent' }]}>
              <PetAvatar stage="Baby" size={64} species={species} />
              <ThemedText type="smallBold" style={styles.name}>
                {t(SPECIES_NAME_KEYS[species])}
              </ThemedText>
              {selected ? <ThemedText style={styles.check}>✓</ThemedText> : null}
            </ThemedView>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'center' },
  // Three cards per row (two rows) on a phone; the dialog is narrow, so the cards share its width.
  cardWrap: { width: '31%', minWidth: 92 },
  pressed: { opacity: 0.85 },
  card: { borderRadius: Spacing.three, borderWidth: 3, alignItems: 'center', paddingVertical: Spacing.two, paddingHorizontal: Spacing.one, gap: Spacing.one },
  name: { textAlign: 'center' },
  check: { position: 'absolute', top: 2, right: 6, color: '#EC6F98', fontWeight: '800', fontSize: 16 },
});
