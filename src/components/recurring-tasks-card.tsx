import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Field } from '@/components/family-ui';
import { NO_REPEAT, RepeatPicker, repeatDraftProblem, repeatDraftToRule, type RepeatDraft } from '@/components/repeat-picker';
import { RewardStepper } from '@/components/reward-stepper';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getLocale, useT, type StringKey } from '@/i18n';
import { setRecurringStatus, updateRecurringTask, type ChildProfile } from '@/utils/household';
import { parseISODate, weekdayOf, type RecurringTask } from '@/utils/recurrence';

// The parent's list of one child's recurring tasks: edit, pause, resume and stop for good. Editing changes the days still to come only; stopping keeps every task
// already made. (Making the daily tasks is not done here: see @/hooks/use-recurring-sync.ts.)

function draftOf(series: RecurringTask): RepeatDraft {
  return { kind: series.rule.kind, days: series.rule.kind === 'custom' ? series.rule.days : [], endDate: series.endDate ?? '' };
}

export function RecurringTasksCard({ child }: { child: ChildProfile }) {
  const { t } = useT();
  const list = child.recurring ?? [];
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmStop, setConfirmStop] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<RepeatDraft>(NO_REPEAT);
  const [important, setImportant] = useState(false);
  const [reward, setReward] = useState(0);
  const [failed, setFailed] = useState(false);

  const weekday = (day: number) => t(`rcrDay${day}` as StringKey);
  const summary = (s: RecurringTask): string => {
    const base =
      s.rule.kind === 'daily'
        ? t('rcrSumDaily')
        : s.rule.kind === 'weekly'
          ? t('rcrSumWeekly', { day: weekday(weekdayOf(s.startDate)) })
          : s.rule.kind === 'monthly'
            ? t('rcrSumMonthly', { day: parseISODate(s.startDate).getDate() })
            : t('rcrSumCustom', { days: [...s.rule.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(weekday).join(', ') });
    return s.endDate ? `${base} · ${t('rcrUntil', { date: new Date(`${s.endDate}T00:00:00`).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric', year: 'numeric' }) })}` : base;
  };

  const begin = (s: RecurringTask) => {
    setEditing(s.id);
    setConfirmStop(null);
    setText(s.text);
    setDraft(draftOf(s));
    setImportant(s.important === true);
    setReward(s.reward);
    setFailed(false);
  };
  const save = async (s: RecurringTask) => {
    const rule = repeatDraftToRule(draft);
    if (!text.trim() || !rule || repeatDraftProblem(draft)) return;
    const end = draft.endDate.trim();
    const r = await updateRecurringTask(child.id, s.id, { text, rule, important, reward, endDate: end || null });
    if (r.ok) setEditing(null);
    else setFailed(true);
  };

  return (
    <Card title={t('rcrTitle')}>
      {list.length === 0 ? <ThemedText type="small" themeColor="textSecondary">{t('rcrNone')}</ThemedText> : null}
      {list.map((s) => {
        const missed = child.tasks.filter((task) => task.seriesId === s.id && task.status === 'missed').length;
        return (
          <View key={s.id} style={styles.item} testID={`recurring-${s.id}`}>
            <ThemedText type="smallBold">{s.text}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {summary(s)} · {t(s.status === 'active' ? 'rcrStatusActive' : s.status === 'paused' ? 'rcrStatusPaused' : 'rcrStatusStopped')}
            </ThemedText>
            {missed > 0 ? <ThemedText type="small" themeColor="textSecondary">{t('rcrMissed', { n: missed })}</ThemedText> : null}
            {editing === s.id ? (
              <View style={styles.form}>
                <Field label={t('taskPlaceholder')} value={text} onChangeText={setText} maxLength={120} />
                <RepeatPicker value={draft} onChange={setDraft} allowOnce={false} />
                <View style={styles.row}>
                  {[false, true].map((imp) => (
                    <Button key={String(imp)} small label={t(imp ? 'rwKindImportant' : 'rwKindRegular')} tone={important === imp ? 'mint' : 'soft'} onPress={() => setImportant(imp)} />
                  ))}
                </View>
                <RewardStepper value={reward} onChange={setReward} kind={t(important ? 'rwKindImportant' : 'rwKindRegular')} />
                <ThemedText type="small" themeColor="textSecondary">{t('rcrEditNote')}</ThemedText>
                {failed ? <ThemedText type="small" themeColor="accent">{t('rcrFailed')}</ThemedText> : null}
                <View style={styles.row}>
                  <Button small label={t('rcrSave')} disabled={!text.trim() || !!repeatDraftProblem(draft)} onPress={() => void save(s)} />
                  <Button small tone="soft" label={t('rcrCancel')} onPress={() => setEditing(null)} />
                </View>
              </View>
            ) : confirmStop === s.id ? (
              <View style={styles.form}>
                <ThemedText type="small">{t('rcrStopConfirm', { task: s.text })}</ThemedText>
                <View style={styles.row}>
                  <Button small tone="danger" label={t('rcrStopYes')} onPress={() => void setRecurringStatus(child.id, s.id, 'stopped').then(() => setConfirmStop(null))} />
                  <Button small tone="soft" label={t('rcrKeep')} onPress={() => setConfirmStop(null)} />
                </View>
              </View>
            ) : s.status !== 'stopped' ? (
              <View style={styles.row}>
                <Button small tone="soft" label={t('rcrEdit')} accessibilityLabel={`${t('rcrEdit')}: ${s.text}`} onPress={() => begin(s)} />
                <Button small tone="soft" label={t(s.status === 'active' ? 'rcrPause' : 'rcrResume')} accessibilityLabel={`${t(s.status === 'active' ? 'rcrPause' : 'rcrResume')}: ${s.text}`} onPress={() => void setRecurringStatus(child.id, s.id, s.status === 'active' ? 'paused' : 'active')} />
                <Button small tone="danger" label={t('rcrStop')} accessibilityLabel={`${t('rcrStop')}: ${s.text}`} onPress={() => setConfirmStop(s.id)} />
              </View>
            ) : null}
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  item: { gap: Spacing.one, paddingVertical: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(120,100,140,0.25)' },
  form: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', alignItems: 'center' },
});
