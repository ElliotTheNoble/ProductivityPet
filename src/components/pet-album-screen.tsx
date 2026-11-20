import { speciesOf } from '@/utils/pet-species';
import { getLocale, tr, useT } from '@/i18n';
import { HoverPressable } from '@/components/hover-pressable';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { DetailEmptyState, DetailPageShell, DetailPanel, DetailTitleCard } from '@/components/detail-page-parts';
import { PetPostcards } from '@/components/pawadise-postcard-views';
import { PawadiseSection } from '@/components/pawadise-section';
import { PetAvatar } from '@/components/pet-avatar';
import { ResurrectControl } from '@/components/resurrect-control';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { usePetFamily } from '@/hooks/use-pet-family';
import { useTheme } from '@/hooks/use-theme';
import { EVENT_LABELS, buildAlbumEntries, type PetAlbumEntry } from '@/utils/pet-album';
import { ConfirmModal } from '@/components/confirm-modal';
import { PetNameField } from '@/components/pet-name-field';
import { getPetLabel, renamePet, selectPet } from '@/utils/pet-family';
import { checkPetName } from '@/utils/pet-name';
import { useRenameAccess } from '@/utils/pet-rename-policy';
import { syncPetAlerts } from '@/utils/pet-alerts';
import type { Msg } from '@/i18n';
import { stageLabel } from '@/utils/pet-stage';
import { getMemorialMessage } from '@/utils/pet-life-messages';

// Pet Album pages — the overview grid of every kitty raised (living and passed
// away) and a detail page per kitty. All data comes from the pet family store
// (see @/utils/pet-album.ts), which keeps every pet and its history.

const ALBUM_BACKGROUND = '#EFE9FA'; // pastel lavender
const MEMORY_BACKGROUND = '#FCEEF1';

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(getLocale(), { year: 'numeric', month: 'long', day: 'numeric' });
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.toLocaleDateString(getLocale(), { year: 'numeric', month: 'short', day: 'numeric' })} · ${date.toLocaleTimeString(getLocale(), { hour: 'numeric', minute: '2-digit' })}`;
}

// "Born On" is the day the egg HATCHED (never the day the egg arrived). A pet
// that hasn't hatched yet says so; one whose hatch was never recorded says
// "Birth date unknown" instead of guessing.
function bornOnText(entry: PetAlbumEntry): string {
  const hatched = formatDate(entry.hatchedAt);
  if (hatched) return tr('albBornOn', { date: hatched });
  if (entry.isEgg) return tr('albNotHatched');
  return tr('albBirthUnknown');
}

// The same as bornOnText without its label (for the fact row on the detail page).
function bornOnValue(entry: PetAlbumEntry): string {
  const hatched = formatDate(entry.hatchedAt);
  if (hatched) return hatched;
  if (entry.isEgg) return tr('albNotHatchedValue');
  return tr('albBirthUnknown');
}

// Eggs never wear accessories.
function accessoryIdsFor(entry: PetAlbumEntry): string[] {
  return entry.isEgg ? [] : entry.equippedAccessoryIds;
}

function statusText(entry: PetAlbumEntry): string {
  if (entry.isRetired) return tr('albRetired');
  if (entry.lifeState === 'deceased') return tr('albPassed');
  if (entry.lifeState === 'critical') return tr('albCritical');
  if (entry.lifeState === 'sick') return tr('albSick');
  return entry.isSelected ? tr('albLivingSel') : tr('albLiving');
}

function StatusBadge({ entry }: { entry: PetAlbumEntry }) {
  useT();
  return (
    <ThemedView type={entry.isActive || entry.isRetired ? 'mint' : 'backgroundSelected'} style={styles.badge}>
      <ThemedText type="smallBold" style={styles.badgeText}>
        {statusText(entry)}
      </ThemedText>
    </ThemedView>
  );
}

function AlbumCard({ entry }: { entry: PetAlbumEntry }) {
  const { t } = useT();
  const theme = useTheme();
  const router = useRouter();
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/stats/lifetime/pets/[petId]', params: { petId: entry.id } })}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      accessibilityRole="button"
      accessibilityLabel={t('albView', { name: entry.label })}
      style={({ pressed }) => [
        styles.card,
        styles.cardInteractive,
        !entry.isActive && !entry.isRetired && styles.cardDeceased,
        hovered && [styles.cardHovered, { borderColor: theme.accent }],
        pressed && styles.cardPressed,
      ]}>
      <View style={styles.cardAvatar}>
        <PetAvatar stage={entry.stage} equippedAccessoryIds={accessoryIdsFor(entry)} size={120} species={speciesOf(entry.species)} />
      </View>
      <ThemedText type="smallBold" style={styles.cardName}>
        {entry.label}
      </ThemedText>
      <StatusBadge entry={entry} />
      <View style={styles.cardFacts}>
        <ThemedText type="small" themeColor="textSecondary">
          {t('albHighestStage')} <ThemedText type="smallBold">{stageLabel(entry.stage)}</ThemedText>
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {t('albHighestLevel')} <ThemedText type="smallBold">{entry.highestLevel}</ThemedText>
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {bornOnText(entry)}
        </ThemedText>
      </View>
    </Pressable>
  );
}

type AlbumTab = 'memories' | 'pawadise';
const ALBUM_TABS: { key: AlbumTab; label: 'albTabMemories' | 'albTabPawadise'; icon: string }[] = [
  { key: 'memories', label: 'albTabMemories', icon: '📖' },
  { key: 'pawadise', label: 'albTabPawadise', icon: '🌴' },
];

// The two tabs INSIDE the Pet Album (not part of the main navigation). Switching is just local state, so
// it is immediate; each tab's content is rendered only while it is selected, so nothing is duplicated.
function AlbumTabs({ value, onChange }: { value: AlbumTab; onChange: (tab: AlbumTab) => void }) {
  const { t } = useT();
  const theme = useTheme();
  const [hovered, setHovered] = useState<AlbumTab | null>(null);
  return (
    <View style={styles.tabRow} accessibilityRole="tablist">
      {ALBUM_TABS.map((tab) => {
        const selected = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            onHoverIn={() => setHovered(tab.key)}
            onHoverOut={() => setHovered(null)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={({ pressed }) => [styles.tabWrap, pressed && styles.cardPressed]}>
            <View
              style={[
                styles.tab,
                { backgroundColor: selected ? theme.purple : theme.backgroundSelected },
                !selected && hovered === tab.key && styles.tabHovered,
              ]}>
              <ThemedText style={styles.tabIcon}>{tab.icon}</ThemedText>
              <ThemedText type="smallBold" style={selected ? styles.tabLabelActive : undefined}>
                {t(tab.label)}
              </ThemedText>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function PetAlbumScreen() {
  const { t } = useT();
  const family = usePetFamily();
  const entries = family ? buildAlbumEntries(family) : null;
  const [tab, setTab] = useState<AlbumTab>('memories');
  return (
    <DetailPageShell>
      <DetailTitleCard
        icon={<ThemedText style={styles.titleEmoji}>🐾</ThemedText>}
        title={t('albTitle')}
        backgroundColor={ALBUM_BACKGROUND}
      />
      <AlbumTabs value={tab} onChange={setTab} />

      {tab === 'pawadise' ? (
        <PawadiseSection />
      ) : (
      <DetailPanel title={t('albEvery')}>
        {entries === null ? null : entries.length === 0 ? (
          <DetailEmptyState
            icon={<ThemedText style={styles.titleEmoji}>🐱</ThemedText>}
            title={t('albEmpty')}
            text={t('albEmptyText')}
          />
        ) : (
          <View style={styles.grid}>
            {entries.map((entry) => (
              <AlbumCard key={entry.id} entry={entry} />
            ))}
          </View>
        )}
      </DetailPanel>
      )}
    </DetailPageShell>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.factRow}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.factLabel}>
        {label}
      </ThemedText>
      <ThemedText type="smallBold" style={styles.factValue}>
        {value}
      </ThemedText>
    </View>
  );
}

// "Rename Pet" on a pet's Album page: works for a living, retired or passed-away pet. Only the name changes (see renamePet).
function RenamePetControl({ entry }: { entry: PetAlbumEntry }) {
  const { t } = useT();
  const family = usePetFamily();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Msg | null>(null);
  const access = useRenameAccess();
  const pet = family?.pets.find((p) => p.id === entry.id);
  // What the pet is called when it has no name of its own ("Duck 1"), shown as the example for a blank name.
  const usual = family && pet ? getPetLabel({ ...pet, name: null }, family.pets) : entry.label;

  async function save() {
    if (!checkPetName(text).ok || busy) return;
    setBusy(true);
    setError(null);
    const result = await renamePet(entry.id, text);
    setBusy(false);
    if (result.ok) {
      setOpen(false);
      // Alerts already scheduled for later carry the old name: schedule them again so the new name is the one that shows.
      void syncPetAlerts();
    } else setError(result.reason === 'invalid' ? { key: 'adoptNameInvalid' } : result.reason === 'busy' ? { key: 'renamePetBusy' } : result.reason === 'not-allowed' ? { key: 'renamePetOff' } : result.reason === 'not-found' ? { key: 'renamePetGone' } : { key: 'renamePetFail' });
  }

  return (
    <>
      {/* Visible for everyone; for a child whose parent turned renaming off (or when that cannot be checked) it is disabled, with the reason below it. */}
      <HoverPressable
        disabled={access !== 'allowed'}
        onPress={() => {
          setText(entry.name ?? '');
          setError(null);
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityState={{ disabled: access !== 'allowed' }}
        accessibilityLabel={t('renamePetA11y', { name: entry.label })}
        style={({ pressed }) => [pressed && access === 'allowed' && styles.cardPressed, access !== 'allowed' && styles.renameDisabled]}>
        <ThemedView type="backgroundElement" style={[styles.switchButton, access === 'allowed' && styles.cardInteractive]}>
          <ThemedText type="smallBold">{t('renamePetButton')}</ThemedText>
        </ThemedView>
      </HoverPressable>
      {access !== 'allowed' ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.renameNote} testID="rename-pet-note">
          {t(access === 'off' ? 'renamePetOff' : 'renamePetUnknown')}
        </ThemedText>
      ) : null}
      <ConfirmModal
        visible={open}
        title={t('renamePetTitle', { name: entry.label })}
        confirmLabel={t('renamePetSave')}
        busy={busy}
        confirmDisabled={!checkPetName(text).ok}
        onConfirm={save}
        onCancel={() => setOpen(false)}>
        <PetNameField value={text} onChangeText={setText} onSubmit={save} disabled={busy} autoFocus testID="rename-pet-input" />
        <ThemedText type="small" themeColor="textSecondary">
          {t('renamePetHelp', { example: usual })}
        </ThemedText>
        {error ? <ThemedText type="small" themeColor="accent">{t(error.key, error.params)}</ThemedText> : null}
      </ConfirmModal>
    </>
  );
}

export function PetAlbumDetailScreen({ petId }: { petId: string }) {
  const { t } = useT();
  const family = usePetFamily();
  const entries = family ? buildAlbumEntries(family) : null;
  const entry = entries?.find((candidate) => candidate.id === petId) ?? null;

  const shellProps = { backHref: '/stats/lifetime/pets' as const, backLabel: t('albBack') };

  if (entries === null) {
    return <DetailPageShell {...shellProps}>{null}</DetailPageShell>;
  }
  if (!entry) {
    return (
      <DetailPageShell {...shellProps}>
        <DetailPanel title={t('albNotFound')}>
          <DetailEmptyState
            icon={<ThemedText style={styles.titleEmoji}>🔍</ThemedText>}
            title={t('albNotFoundTitle')}
            text={t('albNotFoundText')}
          />
        </DetailPanel>
      </DetailPageShell>
    );
  }

  const created = formatDate(entry.createdAt);
  const died = formatDate(entry.diedAt);

  return (
    <DetailPageShell {...shellProps}>
      <DetailTitleCard
        icon={<PetAvatar stage={entry.stage} equippedAccessoryIds={accessoryIdsFor(entry)} size={160} species={speciesOf(entry.species)} />}
        title={entry.label}
        backgroundColor={ALBUM_BACKGROUND}
      />

      <View style={styles.badgeRow}>
        <StatusBadge entry={entry} />
        <RenamePetControl entry={entry} />
      </View>

      <DetailPanel title={t('albAbout')}>
        <Fact label={t('albFactStage')} value={stageLabel(entry.stage)} />
        <Fact label={t('albFactLevel')} value={String(entry.highestLevel)} />
        <Fact label={t('albFactTasks')} value={String(entry.tasksCounted)} />
        <Fact label={t('albFactBorn')} value={bornOnValue(entry)} />
        <Fact label={t('albFactEgg')} value={created ?? t('albNotRecorded')} />
        {entry.diedAt ? <Fact label={t('albFactDied')} value={died ?? t('albNotRecorded')} /> : null}
        {entry.resurrectionCount > 0 ? <Fact label={t('albFactBack')} value={String(entry.resurrectionCount)} /> : null}
      </DetailPanel>

      <View style={[styles.memory, { backgroundColor: MEMORY_BACKGROUND }]}>
        <ThemedText style={styles.memoryText}>
          {entry.isRetired
            ? t('albMemRetired')
            : entry.lifeState === 'deceased'
            ? `${getMemorialMessage()} 🌈`
            : entry.lifeState === 'critical'
              ? t('albMemCritical')
              : entry.lifeState === 'sick'
                ? t('albMemSick')
                : t('albMemGrowing')}
        </ThemedText>
        {entry.lifeState === 'deceased' ? <ResurrectControl petId={entry.id} /> : null}
        {entry.isActive && !entry.isSelected ? (
          <HoverPressable onPress={() => selectPet(entry.id)} accessibilityRole="button" style={({ pressed }) => pressed && styles.cardPressed}>
            <ThemedView type="backgroundElement" style={[styles.switchButton, styles.cardInteractive]}>
              <ThemedText type="smallBold">{t('albSwitch')}</ThemedText>
            </ThemedView>
          </HoverPressable>
        ) : null}
      </View>

      {/* The pet's Pawadise scrapbook: only ITS postcards, kept forever (even when it is home again). */}
      <DetailPanel title={t('albScrapbook')}>
        <PetPostcards petId={entry.id} petLabel={entry.label} />
      </DetailPanel>

      <DetailPanel title={t('albHistory')}>
        {entry.events.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            {t('albNothing')}
          </ThemedText>
        ) : (
          entry.events.map((event) => (
            <View key={event.id} style={styles.eventRow}>
              <ThemedText type="smallBold">{EVENT_LABELS[event.type]}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {formatDateTime(event.at)}
              </ThemedText>
            </View>
          ))
        )}
      </DetailPanel>
    </DetailPageShell>
  );
}

const styles = StyleSheet.create({
  titleEmoji: { fontSize: 48, lineHeight: 56 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three, justifyContent: 'center' },
  tabRow: { flexDirection: 'row', gap: Spacing.two, width: '100%' },
  tabWrap: { flex: 1, minWidth: 0 },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two + 2,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.five,
    cursor: 'pointer',
  },
  tabHovered: { transform: [{ scale: 1.03 }, { translateY: -2 }], opacity: 0.92 },
  tabIcon: { fontSize: 16 },
  tabLabelActive: { color: '#FFFFFF' },
  card: {
    width: 220,
    alignItems: 'center',
    gap: Spacing.one,
    padding: Spacing.three - 2,
    borderRadius: Spacing.four,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.6)',
    backgroundColor: ALBUM_BACKGROUND,
  },
  cardDeceased: { opacity: 0.85 },
  // Same hover/press treatment as the Stats category cards.
  cardInteractive: {
    cursor: 'pointer',
    transitionProperty: 'transform, border-color, box-shadow',
    transitionDuration: '160ms',
  },
  cardHovered: {
    transform: [{ scale: 1.03 }, { translateY: -3 }],
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  cardPressed: { transform: [{ scale: 0.97 }], opacity: 0.9 },
  // Fixed box so a Young kitty (drawn slightly larger than her box) and any
  // accessory near her edge don't push neighbouring content around.
  cardAvatar: { width: 150, height: 140, alignItems: 'center', justifyContent: 'center' },
  cardName: { fontSize: 17, lineHeight: 22 },
  cardFacts: { alignItems: 'center', gap: 2, marginTop: Spacing.one },
  badge: { paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: Spacing.five },
  badgeText: { fontSize: 12, lineHeight: 18 },
  badgeRow: { alignItems: 'center', gap: Spacing.two },
  factRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.three, paddingVertical: 2 },
  factLabel: { flexShrink: 1 },
  factValue: { textAlign: 'right', flexShrink: 1 },
  memory: {
    padding: Spacing.four,
    borderRadius: Spacing.five,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.8)',
    alignItems: 'center',
    gap: Spacing.three,
  },
  memoryText: { fontSize: 17, lineHeight: 26, textAlign: 'center' },
  renameDisabled: { opacity: 0.45 },
  renameNote: { textAlign: 'center' },
  switchButton: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.one, borderRadius: Spacing.five },
  eventRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingVertical: Spacing.one,
    borderBottomWidth: 1,
    borderColor: 'rgba(150, 130, 160, 0.2)',
  },
});
