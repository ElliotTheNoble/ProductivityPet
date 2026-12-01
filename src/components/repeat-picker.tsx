import { StyleSheet, View } from 'react-native';

import { Button, Field } from '@/components/family-ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useT, type StringKey } from '@/i18n';
import { isValidISODate, toISODate, type RecurrenceRule } from '@/utils/recurrence';

// The "Repeat" part of the parent's Add a Task card (and of editing a recurring task): One time, Daily, Weekly, Monthly or Custom days (the weekdays to pick),
// and an optional last day. Pure form: it holds nothing itself.

export type RepeatKind = 'once' | RecurrenceRule['kind'];
export type RepeatDraft = { kind: RepeatKind; days: number[]; endDate: string };
export const NO_REPEAT: RepeatDraft = { kind: 'once', days: [], endDate: '' };

export function repeatDraftToRule(draft: RepeatDraft): RecurrenceRule | null {
  if (draft.kind === 'once') return null;
  return draft.kind === 'custom' ? { kind: 'custom', days: draft.days } : { kind: draft.kind };
}

// What is wrong with the draft, if anything ('days' = custom with no day chosen, 'end' = an end date that is not a real date, or before today).
export function repeatDraftProblem(draft: RepeatDraft, today: string = toISODate(new Date())): 'days' | 'end' | null {
  if (draft.kind === 'once') return null;
  if (draft.kind === 'custom' && draft.days.length === 0) return 'days';
  const end = draft.endDate.trim();
  if (end && (!isValidISODate(end) || end < today)) return 'end';
  return null;
}

const KINDS: { kind: RepeatKind; label: StringKey }[] = [
  { kind: 'once', label: 'rcrOnce' },
  { kind: 'daily', label: 'rcrDaily' },
  { kind: 'weekly', label: 'rcrWeekly' },
  { kind: 'monthly', label: 'rcrMonthly' },
  { kind: 'custom', label: 'rcrCustom' },
];

export function RepeatPicker({ value, onChange, allowOnce = true }: { value: RepeatDraft; onChange: (next: RepeatDraft) => void; allowOnce?: boolean }) {
  const { t } = useT();
  const problem = repeatDraftProblem(value);
  const toggleDay = (day: number) =>
    onChange({ ...value, days: value.days.includes(day) ? value.days.filter((d) => d !== day) : [...value.days, day].sort((a, b) => a - b) });
  return (
    <View style={styles.wrap} testID="repeat-picker">
      <ThemedText type="smallBold">{t('rcrRepeatLabel')}</ThemedText>
      <View style={styles.row} accessibilityRole="radiogroup">
        {KINDS.filter((k) => allowOnce || k.kind !== 'once').map((k) => (
          <Button
            key={k.kind}
            small
            label={t(k.label)}
            tone={value.kind === k.kind ? 'mint' : 'soft'}
            accessibilityLabel={`${t('rcrRepeatLabel')}: ${t(k.label)}`}
            onPress={() => onChange({ ...value, kind: k.kind })}
          />
        ))}
      </View>
      {value.kind === 'custom' ? (
        <View style={styles.wrap}>
          <ThemedText type="smallBold">{t('rcrDaysLabel')}</ThemedText>
          <View style={styles.row}>
            {[1, 2, 3, 4, 5, 6, 0].map((day) => (
              <Button key={day} small label={t(`rcrDay${day}` as StringKey)} tone={value.days.includes(day) ? 'mint' : 'soft'} accessibilityLabel={t(`rcrDay${day}` as StringKey)} onPress={() => toggleDay(day)} />
            ))}
          </View>
        </View>
      ) : null}
      {value.kind !== 'once' ? (
        <>
          <Field label={t('rcrEndLabel')} placeholder={t('rcrEndPlaceholder')} value={value.endDate} onChangeText={(endDate) => onChange({ ...value, endDate })} maxLength={10} autoCapitalize="none" autoCorrect={false} />
          <ThemedText type="small" themeColor="textSecondary">{t('rcrRepeatNote')}</ThemedText>
          {problem ? (
            <ThemedText type="small" themeColor="accent" testID="repeat-problem">
              {t(problem === 'days' ? 'rcrNeedDays' : 'rcrEndInvalid')}
            </ThemedText>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', alignItems: 'center' },
});
