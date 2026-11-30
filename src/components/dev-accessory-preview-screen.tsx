import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DevAccessoryEditor, type EditMode } from '@/components/dev-accessory-editor';
import { PetAvatar } from '@/components/pet-avatar';
import { PET_ACCESSORY_NAMES } from '@/components/shop-screen';
import { PET_ACCESSORY_ART } from '@/utils/pet-accessories';
import { adjustedPlacement, loadStore, saveStore, setTuning, tuningKey, type AdjustmentStore } from '@/utils/pet-accessory-adjust';
import { ACCESSORY_PROFILES, PROFILE_STAGES, pictureToBox, tunedProfile, type ProfileStage, type ProfileTuning } from '@/utils/pet-accessory-profiles';
import { KITTY_YOUNG_SCALE } from '@/utils/pet-accessory-resolve';
import { SPECIES_IDS, type SpeciesId } from '@/utils/pet-species';

// DEVELOPMENT ONLY (the route redirects away in a production build): choose an animal and a growth stage and see ALL 63 accessories on it, each with its name
// underneath, filtered by hats, bows and bandanas. "Anchors" marks the head (red) and neck (green) the placements are carried over from, and the buttons nudge
// that animal's profile for the current stage so a fit can be corrected on the spot; the numbers shown are the ones to put in pet-accessory-profiles.ts.
// Select an accessory in the grid to edit it in the large editor above it (drag it on the pet, buttons, typed numbers; for its whole category or just that accessory).
// Adjustments are kept in this browser's localStorage and exported with the Copy buttons; nothing in the real game reads them.

const LABELS: Record<SpeciesId, string> = { cat: 'Kitty', shiba: 'Shiba', turtle: 'Turtle', panda: 'Panda', rat: 'Rat', duck: 'Duck' };
type Filter = 'All' | 'Hats' | 'Bows';
const FILTERS: readonly Filter[] = ['All', 'Hats', 'Bows'];
const SIZES = [100, 140, 190] as const;

const NAMES: Record<string, string> = PET_ACCESSORY_NAMES;
const slotOf = (id: string): Filter => (PET_ACCESSORY_ART[id].slot === 'headHat' ? 'Hats' : 'Bows');
// hats and bows only (bandanas are not part of the game; their artwork stays in the project)
const ALL_IDS = Object.keys(PET_ACCESSORY_ART).filter((id) => PET_ACCESSORY_ART[id].slot !== 'neckBandana');

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.chip, on && styles.chipOn]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function Nudge({ label, onMinus, onPlus }: { label: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={styles.nudge}>
      <Text style={styles.nudgeLabel}>{label}</Text>
      <Pressable onPress={onMinus} style={styles.nudgeButton} accessibilityLabel={`${label} minus`}>
        <Text style={styles.chipText}>−</Text>
      </Pressable>
      <Pressable onPress={onPlus} style={styles.nudgeButton} accessibilityLabel={`${label} plus`}>
        <Text style={styles.chipText}>+</Text>
      </Pressable>
    </View>
  );
}

export function DevAccessoryPreviewScreen() {
  const [species, setSpecies] = useState<SpeciesId>('shiba');
  const [stage, setStage] = useState<ProfileStage>('Adult');
  const [filter, setFilter] = useState<Filter>('All');
  const [size, setSize] = useState<number>(140);
  const [anchors, setAnchors] = useState(true);
  const [hist, setHist] = useState<{ store: AdjustmentStore; past: AdjustmentStore[]; future: AdjustmentStore[] }>(() => ({ store: loadStore(), past: [], future: [] }));
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<EditMode>('category');
  const store = hist.store;
  const liveBase = useRef<AdjustmentStore | null>(null);
  const storeRef = useRef(store);
  storeRef.current = store;
  useEffect(() => {
    saveStore(store); // every change is kept in this browser straight away
  }, [store]);
  const change = (next: AdjustmentStore) => setHist((h) => (next === h.store ? h : { store: next, past: [...h.past.slice(-99), h.store], future: [] }));
  const beginLive = () => { liveBase.current = storeRef.current; };
  const liveChange = (next: AdjustmentStore) => setHist((h) => ({ ...h, store: next }));
  const endLive = () => {
    const base = liveBase.current;
    liveBase.current = null;
    if (base) setHist((h) => (h.store === base ? h : { store: h.store, past: [...h.past.slice(-99), base], future: [] }));
  };
  const undo = () => setHist((h) => (h.past.length ? { store: h.past[h.past.length - 1], past: h.past.slice(0, -1), future: [h.store, ...h.future] } : h));
  const redo = () => setHist((h) => (h.future.length ? { store: h.future[0], past: [...h.past, h.store], future: h.future.slice(1) } : h));
  const key = tuningKey(species, stage);
  const tuning = store.tunings[key];
  const profile = tunedProfile(ACCESSORY_PROFILES[species][stage], tuning);
  const nudge = (field: keyof ProfileTuning, delta: number) =>
    change(setTuning(store, key, { ...tuning, [field]: Math.round(((tuning?.[field] ?? (field === 'w' ? 1 : 0)) + delta) * 1000) / 1000 }));
  const ids = useMemo(() => ALL_IDS.filter((id) => filter === 'All' || slotOf(id) === filter), [filter]);
  const scale = species === 'cat' && stage === 'Young' ? KITTY_YOUNG_SCALE : 1;
  const head = pictureToBox(profile, profile.head.x, profile.head.y, scale);
  const neck = pictureToBox(profile, profile.neck.x, profile.neck.y, scale);
  const anchorDots = (px: number) => (
    <>
      <View pointerEvents="none" style={[styles.dot, styles.headDot, { left: head.x * px - 4, top: head.y * px - 4 }]} />
      <View pointerEvents="none" style={[styles.dot, styles.neckDot, { left: neck.x * px - 4, top: neck.y * px - 4 }]} />
    </>
  );
  const placementFor = (id: string, base: Parameters<typeof adjustedPlacement>[5], art: Parameters<typeof adjustedPlacement>[4]) => adjustedPlacement(store, species, stage, id, art, base);
  const line = `${stage}: p(${profile.aspect.toFixed(4)}, ${profile.head.x.toFixed(3)}, ${profile.head.y.toFixed(3)}, ${profile.head.w.toFixed(3)}, ${profile.neck.x.toFixed(3)}, ${profile.neck.y.toFixed(3)})`;

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Accessory preview (development only)</Text>
      <Text style={styles.help}>Pick an animal and a growth stage. Each accessory is shown on that pet with its name underneath. The kitty is the reference.</Text>

      <Text style={styles.group}>Pet</Text>
      <View style={styles.row}>{SPECIES_IDS.map((s) => <Chip key={s} label={LABELS[s]} on={s === species} onPress={() => setSpecies(s)} />)}</View>
      <Text style={styles.group}>Growth stage</Text>
      <View style={styles.row}>{PROFILE_STAGES.map((s) => <Chip key={s} label={s} on={s === stage} onPress={() => setStage(s)} />)}</View>
      <Text style={styles.group}>Show</Text>
      <View style={styles.row}>{FILTERS.map((f) => <Chip key={f} label={f === 'All' ? `All (${ALL_IDS.length})` : f} on={f === filter} onPress={() => setFilter(f)} />)}</View>
      <Text style={styles.group}>Preview size and anchors</Text>
      <View style={styles.row}>
        {SIZES.map((s) => <Chip key={s} label={`${s}px`} on={s === size} onPress={() => setSize(s)} />)}
        <Chip label={anchors ? 'Anchors: on' : 'Anchors: off'} on={anchors} onPress={() => setAnchors((v) => !v)} />
      </View>

      {species === 'cat' ? (
        <Text style={styles.help}>The kitty is the reference: its placements are fixed and are not tuned here.</Text>
      ) : (
        <View style={styles.tuning}>
          <Text style={styles.group}>Fit for {LABELS[species]} at {stage} (head = red, neck = green)</Text>
          <View style={styles.row}>
            <Nudge label="head left/right" onMinus={() => nudge('hx', -0.01)} onPlus={() => nudge('hx', 0.01)} />
            <Nudge label="head up/down" onMinus={() => nudge('hy', -0.01)} onPlus={() => nudge('hy', 0.01)} />
            <Nudge label="head size" onMinus={() => nudge('w', -0.02)} onPlus={() => nudge('w', 0.02)} />
            <Nudge label="neck left/right" onMinus={() => nudge('nx', -0.01)} onPlus={() => nudge('nx', 0.01)} />
            <Nudge label="neck up/down" onMinus={() => nudge('ny', -0.01)} onPlus={() => nudge('ny', 0.01)} />
            <Chip label="Reset" on={false} onPress={() => change(setTuning(store, key, {}))} />
          </View>
          <Text style={styles.numbers} selectable>{line}</Text>
        </View>
      )}

      {selected && ALL_IDS.includes(selected) ? (
        <DevAccessoryEditor
          species={species}
          stage={stage}
          accessoryId={selected}
          name={NAMES[selected] ?? selected}
          store={store}
          mode={mode}
          onModeChange={setMode}
          anchors={anchors ? anchorDots(320) : null}
          change={change}
          beginLive={beginLive}
          liveChange={liveChange}
          endLive={endLive}
          undo={undo}
          redo={redo}
          canUndo={hist.past.length > 0}
          canRedo={hist.future.length > 0}
          onSave={() => (saveStore(store) ? `Saved ${Object.keys(store.categories).length} category and ${Object.keys(store.accessories).length} individual adjustments in this browser.` : 'Could not save: this browser blocks local storage.')}
        />
      ) : (
        <Text style={styles.help}>Select an accessory in the grid below to edit it in a large preview.</Text>
      )}

      <View style={styles.grid}>
        {ids.map((id) => (
          <Pressable key={id} testID={`tile-${id}`} onPress={() => setSelected(id)} accessibilityRole="button" style={[styles.tile, { width: size + 16 }, id === selected && styles.tileOn]}>
            <View style={{ width: size, height: size }}>
              <PetAvatar stage={stage} species={species} size={size} equippedAccessoryIds={[id]} tuning={tuning} placementFor={placementFor} />
              {anchors ? (
                <>
                  <View pointerEvents="none" style={[styles.dot, styles.headDot, { left: head.x * size - 4, top: head.y * size - 4 }]} />
                  <View pointerEvents="none" style={[styles.dot, styles.neckDot, { left: neck.x * size - 4, top: neck.y * size - 4 }]} />
                </>
              ) : null}
            </View>
            <Text style={styles.name} numberOfLines={2}>{NAMES[id] ?? id}</Text>
            <Text style={styles.id}>{id}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#FFF8FB' },
  content: { padding: 16, gap: 6 },
  title: { fontSize: 20, fontWeight: '700', color: '#4A3A52' },
  help: { fontSize: 13, color: '#6B5B73', marginBottom: 4 },
  group: { fontSize: 13, fontWeight: '700', color: '#4A3A52', marginTop: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: '#F3E6F0', minHeight: 36, justifyContent: 'center' },
  chipOn: { backgroundColor: '#C9708F' },
  chipText: { fontSize: 14, color: '#4A3A52' },
  chipTextOn: { color: '#FFFFFF', fontWeight: '700' },
  tuning: { gap: 6, padding: 8, borderRadius: 12, backgroundColor: '#FFFFFF', marginTop: 8 },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 8 },
  nudgeLabel: { fontSize: 12, color: '#6B5B73' },
  nudgeButton: { width: 32, height: 32, borderRadius: 8, backgroundColor: '#F3E6F0', alignItems: 'center', justifyContent: 'center' },
  numbers: { fontSize: 12, color: '#4A3A52', fontFamily: 'monospace' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  tileOn: { borderWidth: 2, borderColor: '#C9708F' },
  tile: { padding: 8, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', gap: 2 },
  name: { fontSize: 13, fontWeight: '700', color: '#4A3A52', textAlign: 'center' },
  id: { fontSize: 11, color: '#8A7A92' },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  headDot: { backgroundColor: '#E53935' },
  neckDot: { backgroundColor: '#2E9E4F' },
});
