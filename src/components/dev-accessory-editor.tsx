import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PetAvatar } from '@/components/pet-avatar';
import { PET_ACCESSORY_ART } from '@/utils/pet-accessories';
import {
  ZERO_DELTA,
  accessoryKey,
  adjustedPlacement,
  categoryKey,
  categoryOf,
  exportAccessory,
  exportAll,
  isZeroDelta,
  placementNumbers,
  setDelta,
  tuningKey,
  type AdjustmentStore,
  type Delta,
} from '@/utils/pet-accessory-adjust';
import { type ProfileStage } from '@/utils/pet-accessory-profiles';
import { resolveAccessoryPlacement } from '@/utils/pet-accessory-resolve';
import type { SpeciesId } from '@/utils/pet-species';

// DEVELOPMENT ONLY. The large editor of the accessory preview: drag the accessory on the pet, or use the buttons / typed numbers, for ALL accessories of its category at once
// ("Category") or for this one accessory only ("Individual"). Everything shows immediately; the numbers it produces are what "Copy" gives you to send.

export const EDITOR_SIZE = 320;
export type EditMode = 'category' | 'individual';

type FieldSpec = { field: keyof Delta; label: string; unit: string; step: number; places: number };
const FIELDS: readonly FieldSpec[] = [
  { field: 'dx', label: 'Left / right', unit: '% of pet width (+ = right)', step: 0.5, places: 2 },
  { field: 'dy', label: 'Up / down', unit: '% of pet width (+ = down)', step: 0.5, places: 2 },
  { field: 'size', label: 'Size', unit: '% (100 = unchanged)', step: 2, places: 2 },
  { field: 'rot', label: 'Rotation', unit: 'degrees (+ = clockwise)', step: 1, places: 2 },
  { field: 'sx', label: 'Stretch wider', unit: '% (100 = unchanged)', step: 2, places: 2 },
  { field: 'sy', label: 'Stretch taller', unit: '% (100 = unchanged)', step: 2, places: 2 },
];
const STEP_FACTORS = [{ label: 'Fine', factor: 0.2 }, { label: 'Normal', factor: 1 }, { label: 'Coarse', factor: 5 }] as const;
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

function Chip({ label, on, onPress, disabled, testID }: { label: string; on?: boolean; onPress: () => void; disabled?: boolean; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button" style={[styles.chip, on && styles.chipOn, disabled && styles.disabled]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

// A typed number: edits stay local until Enter or leaving the box, then they apply (an unreadable entry just snaps back to the current value).
function NumberBox({ value, onCommit, testID }: { value: number; onCommit: (n: number) => void; testID: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = parseFloat(text);
    if (Number.isFinite(n)) onCommit(n);
    else setText(String(value));
  };
  return <TextInput testID={testID} value={text} onChangeText={setText} onBlur={commit} onSubmitEditing={commit} keyboardType="numbers-and-punctuation" selectTextOnFocus style={styles.input} />;
}

type EditorProps = {
  species: SpeciesId;
  stage: ProfileStage;
  accessoryId: string;
  name: string;
  store: AdjustmentStore;
  mode: EditMode;
  onModeChange: (mode: EditMode) => void;
  anchors: ReactNode;
  /** a finished change (a button press or a typed number): recorded for Undo */
  change: (next: AdjustmentStore) => void;
  /** a drag: shown at once, recorded once when it ends */
  beginLive: () => void;
  liveChange: (next: AdjustmentStore) => void;
  endLive: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onSave: () => string;
};


export function DevAccessoryEditor(props: EditorProps) {
  const { species, stage, accessoryId, name, store, mode, onModeChange, change, beginLive, liveChange, endLive, undo, redo, canUndo, canRedo, onSave } = props;
  const art = PET_ACCESSORY_ART[accessoryId];
  const reference = species === 'cat';
  const [stepIndex, setStepIndex] = useState(1);
  const [status, setStatus] = useState('');
  const [shown, setShown] = useState('');
  const factor = STEP_FACTORS[stepIndex].factor;

  const category = categoryOf(art);
  const scope: 'categories' | 'accessories' = mode === 'category' ? 'categories' : 'accessories';
  const key = mode === 'category' ? categoryKey(species, stage, category) : accessoryKey(species, stage, accessoryId);
  const current: Delta = { ...ZERO_DELTA, ...store[scope][key] };
  const tuning = store.tunings[tuningKey(species, stage)];

  // the latest values for the drag handler (a PanResponder is created once)
  const latest = useRef({ store, scope, key, current });
  latest.current = { store, scope, key, current };
  const startDelta = useRef<Delta>(ZERO_DELTA);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        startDelta.current = latest.current.current;
        beginLive();
      },
      onPanResponderMove: (_event, gesture) => {
        const { store: s, scope: sc, key: k } = latest.current;
        const d = startDelta.current;
        liveChange(setDelta(s, sc, k, { ...d, dx: round(d.dx + (gesture.dx / EDITOR_SIZE) * 100, 2), dy: round(d.dy + (gesture.dy / EDITOR_SIZE) * 100, 2) }));
      },
      onPanResponderRelease: () => endLive(),
      onPanResponderTerminate: () => endLive(),
    })
  ).current;

  const resolved = resolveAccessoryPlacement(species, stage, accessoryId, tuning);
  const finalPlacement = resolved ? adjustedPlacement(store, species, stage, accessoryId, art, resolved.placement) : undefined;
  const finalNumbers = finalPlacement ? placementNumbers(finalPlacement) : undefined;

  const setField = (field: keyof Delta, value: number) => change(setDelta(store, scope, key, { ...current, [field]: round(value, 3) }));
  const placementFor = (id: string, base: Parameters<typeof adjustedPlacement>[5], a: typeof art) => adjustedPlacement(store, species, stage, id, a, base);

  const flash = (text: string) => setStatus(text);
  async function copy(text: string, what: string) {
    setShown(text);
    try {
      await navigator.clipboard.writeText(text);
      flash(`${what} copied.`);
    } catch {
      flash(`${what}: your browser blocked copying — select the text in the box below and copy it.`);
    }
  }
  const copyPlacement = () => {
    const entry = exportAccessory(store, species, stage, accessoryId, art);
    void copy(JSON.stringify(entry, null, 2), 'Placement');
  };
  const copyAll = () => void copy(JSON.stringify(exportAll(store, PET_ACCESSORY_ART), null, 2), 'All adjustments');

  return (
    <View style={styles.editor} testID="accessory-editor">
      <Text style={styles.heading}>{name}</Text>
      <Text style={styles.sub}>{accessoryId} · {category} · {species} · {stage}</Text>
      <View style={styles.body}>
        <View style={styles.previewColumn}>
          <View style={{ width: EDITOR_SIZE, height: EDITOR_SIZE }}>
            <View style={styles.previewFrame}>
              <PetAvatar stage={stage} species={species} size={EDITOR_SIZE} equippedAccessoryIds={[accessoryId]} tuning={tuning} placementFor={placementFor} />
            </View>
            {props.anchors}
            {reference ? null : <View testID="accessory-drag-layer" style={styles.dragLayer} {...pan.panHandlers} />}
          </View>
          <Text style={styles.sub}>{reference ? 'The kitty is the reference: it cannot be moved here.' : 'Drag the accessory on the pet to move it.'}</Text>
        </View>

        {reference ? null : (
          <View style={styles.controls}>
            <Text style={styles.group}>Apply my changes to</Text>
            <View style={styles.row}>
              <Chip testID="mode-category" label={`All ${category} (this pet, this stage)`} on={mode === 'category'} onPress={() => onModeChange('category')} />
              <Chip testID="mode-individual" label="Only this accessory" on={mode === 'individual'} onPress={() => onModeChange('individual')} />
            </View>
            <Text style={styles.group}>Button step</Text>
            <View style={styles.row}>{STEP_FACTORS.map((s, i) => <Chip key={s.label} label={s.label} on={i === stepIndex} onPress={() => setStepIndex(i)} />)}</View>

            {FIELDS.map((f) => (
              <View key={f.field} style={styles.fieldRow}>
                <Text style={styles.fieldLabel}>{f.label}</Text>
                <Pressable testID={`${f.field}-minus`} onPress={() => setField(f.field, current[f.field] - f.step * factor)} style={styles.stepButton} accessibilityLabel={`${f.label} minus`}>
                  <Text style={styles.chipText}>−</Text>
                </Pressable>
                <NumberBox testID={`${f.field}-input`} value={round(current[f.field], f.places)} onCommit={(n) => setField(f.field, n)} />
                <Pressable testID={`${f.field}-plus`} onPress={() => setField(f.field, current[f.field] + f.step * factor)} style={styles.stepButton} accessibilityLabel={`${f.label} plus`}>
                  <Text style={styles.chipText}>+</Text>
                </Pressable>
                <Text style={styles.unit}>{f.unit}</Text>
              </View>
            ))}

            <View style={styles.row}>
              <Chip testID="undo" label="Undo" onPress={undo} disabled={!canUndo} />
              <Chip testID="redo" label="Redo" onPress={redo} disabled={!canRedo} />
              <Chip testID="reset-accessory" label="Reset Selected Accessory" onPress={() => change(setDelta(store, 'accessories', accessoryKey(species, stage, accessoryId), ZERO_DELTA))} disabled={isZeroDelta(store.accessories[accessoryKey(species, stage, accessoryId)])} />
              <Chip testID="reset-category" label={`Reset Selected Category (${category})`} onPress={() => change(setDelta(store, 'categories', categoryKey(species, stage, category), ZERO_DELTA))} disabled={isZeroDelta(store.categories[categoryKey(species, stage, category)])} />
            </View>
            <View style={styles.row}>
              <Chip testID="save" label="Save Adjustment" on onPress={() => flash(onSave())} />
              <Chip testID="copy-placement" label="Copy Placement" onPress={copyPlacement} />
              <Chip testID="copy-all" label="Copy All Adjustments" onPress={copyAll} />
            </View>
            <Text style={styles.note}>Changes are also saved in this browser automatically, and stay when you switch pets or stages, refresh, or reopen the preview.</Text>
          </View>
        )}
      </View>
      {finalNumbers ? (
        <Text style={styles.numbers} selectable testID="final-placement">
          {`Final: width ${finalNumbers.width}%  top ${finalNumbers.marginTop}%  left ${finalNumbers.marginLeft}%  rotate ${finalNumbers.rotate}°  stretch ${finalNumbers.scaleX} × ${finalNumbers.scaleY}`}
        </Text>
      ) : (
        <Text style={styles.numbers}>This accessory is not shown on this pet at this stage.</Text>
      )}
      {status ? <Text style={styles.status} testID="editor-status">{status}</Text> : null}
      {shown ? <TextInput testID="export-text" value={shown} multiline editable={false} selectTextOnFocus style={styles.exportBox} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  editor: { padding: 12, borderRadius: 16, backgroundColor: '#FFFFFF', gap: 6, borderWidth: 2, borderColor: '#C9708F', marginTop: 12 },
  heading: { fontSize: 18, fontWeight: '700', color: '#4A3A52' },
  sub: { fontSize: 12, color: '#6B5B73' },
  body: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  previewColumn: { gap: 4 },
  previewFrame: { ...StyleSheet.absoluteFill as object, backgroundColor: '#FFF1F6', borderRadius: 12 },
  dragLayer: { ...StyleSheet.absoluteFill as object, cursor: 'grab' as never },
  controls: { flex: 1, minWidth: 300, gap: 6 },
  group: { fontSize: 13, fontWeight: '700', color: '#4A3A52', marginTop: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  fieldLabel: { width: 100, fontSize: 13, color: '#4A3A52', fontWeight: '600' },
  unit: { fontSize: 11, color: '#8A7A92' },
  input: { width: 72, height: 34, borderRadius: 8, borderWidth: 1, borderColor: '#D9C3D4', paddingHorizontal: 8, color: '#4A3A52', backgroundColor: '#FFFBFD', textAlign: 'right' },
  stepButton: { width: 34, height: 34, borderRadius: 8, backgroundColor: '#F3E6F0', alignItems: 'center', justifyContent: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: '#F3E6F0', minHeight: 36, justifyContent: 'center' },
  chipOn: { backgroundColor: '#C9708F' },
  chipText: { fontSize: 14, color: '#4A3A52' },
  chipTextOn: { color: '#FFFFFF', fontWeight: '700' },
  disabled: { opacity: 0.4 },
  note: { fontSize: 11, color: '#8A7A92' },
  numbers: { fontSize: 12, color: '#4A3A52', fontFamily: 'monospace' },
  status: { fontSize: 13, color: '#2E7D4F', fontWeight: '600' },
  exportBox: { minHeight: 120, maxHeight: 220, fontSize: 11, fontFamily: 'monospace', color: '#4A3A52', backgroundColor: '#FFFBFD', borderWidth: 1, borderColor: '#D9C3D4', borderRadius: 8, padding: 8 },
});
