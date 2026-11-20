import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, ToggleRow } from '@/components/family-ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { setChildPoopSettings, type ChildPoopChange, type ChildProfile } from '@/utils/household';
import { DEFAULT_POOP_SETTINGS, MAX_POOP_INTERVAL_HOURS, MIN_POOP_INTERVAL_HOURS, clampPoopHours, type PoopMode } from '@/utils/pet-poop-rules';

type Wanted = { enabled?: boolean; mode?: PoopMode; hours?: number };

// A parent's "Pet poop" settings for ONE child (Family Settings, behind the Parent PIN like the other child settings). Changes go through the household's own queue (`setChildPoopSettings`):
// one at a time, in the order asked for, each built on the newest saved settings. While changes are waiting their turn the card shows what was asked for (so quick taps feel immediate and add up);
// when the last one is done it shows what was really saved, which is also what a failed save leaves, together with a message.
export function ChildPoopCard({ child }: { child: ChildProfile }) {
  const { t, tn } = useT();
  const saved = child.settings.poop ?? DEFAULT_POOP_SETTINGS;
  const [wanted, setWanted] = useState<Wanted | null>(null);
  const wantedRef = useRef<Wanted | null>(null);
  const waiting = useRef(0);
  const [failed, setFailed] = useState(false);

  async function change(patch: ChildPoopChange, want: Wanted) {
    const childId = child.id; // a change belongs to the child it was made for
    wantedRef.current = { ...(wantedRef.current ?? {}), ...want };
    setWanted(wantedRef.current);
    waiting.current += 1;
    setFailed(false);
    const result = await setChildPoopSettings(childId, patch);
    waiting.current -= 1;
    if (!result.ok) setFailed(true);
    if (waiting.current === 0) {
      wantedRef.current = null;
      setWanted(null);
    }
  }
  function step(delta: 1 | -1) {
    const shown = clampPoopHours(wantedRef.current?.hours ?? saved.intervalHours);
    const next = clampPoopHours(shown + delta);
    if (next === shown) return;
    void change({ intervalDelta: delta }, { mode: 'custom', hours: next });
  }

  const enabled = wanted?.enabled ?? saved.enabled;
  const mode = wanted?.mode ?? saved.mode;
  const hours = wanted?.hours ?? saved.intervalHours;
  return (
    <Card title={t('pdPoopTitle')}>
      <ToggleRow
        label={t('alPoopOnLabel')}
        value={enabled}
        onLabel={t('on')}
        offLabel={t('off')}
        onChange={(v) => void change({ enabled: v }, { enabled: v })}
      />
      {enabled ? (
        <>
          <View style={styles.row} accessibilityRole="radiogroup">
            {(['automatic', 'custom'] as const).map((m) => (
              <Button
                key={m}
                label={t(m === 'automatic' ? 'alPoopModeAuto' : 'alPoopModeCustom')}
                tone={mode === m ? 'mint' : 'soft'}
                accessibilityLabel={`${t('alPoopModeLabel')}: ${t(m === 'automatic' ? 'alPoopModeAuto' : 'alPoopModeCustom')}`}
                onPress={() => void change({ mode: m }, { mode: m })}
              />
            ))}
          </View>
          {mode === 'custom' ? (
            <View style={styles.row}>
              <Button tone="soft" label="−" disabled={hours <= MIN_POOP_INTERVAL_HOURS} onPress={() => step(-1)} accessibilityLabel={t('alPoopFewer')} />
              <ThemedText type="smallBold" style={styles.value} accessibilityLiveRegion="polite" testID="child-poop-hours">
                {tn('alPoopEvery', hours)}
              </ThemedText>
              <Button tone="soft" label="+" disabled={hours >= MAX_POOP_INTERVAL_HOURS} onPress={() => step(1)} accessibilityLabel={t('alPoopMore')} />
            </View>
          ) : (
            <ThemedText type="small">{t('alPoopAutoExplain')}</ThemedText>
          )}
        </>
      ) : (
        <ThemedText type="small">{t('alPoopOffNote')}</ThemedText>
      )}
      <ThemedText type="small">{t('pdPoopNote')}</ThemedText>
      {failed ? (
        <ThemedText type="small" accessibilityRole="alert" testID="child-poop-failed">
          {t('alPoopSaveFail')}
        </ThemedText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', alignItems: 'center' },
  value: { minWidth: 120, textAlign: 'center' },
});
