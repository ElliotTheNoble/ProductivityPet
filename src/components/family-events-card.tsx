import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Field } from '@/components/family-ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { getLocale, useT, type StringKey } from '@/i18n';
import { addFamilyEvent, deleteFamilyEvent, listActiveChildren, updateFamilyEvent, type FamilyEventInput, type Household } from '@/utils/household';
import { isValidISODate, isValidTime, toISODate, type FamilyEvent, type FamilyEventKind } from '@/utils/recurrence';

// Appointments and birthdays (Family Mode, parent side). The form is shown inside the Add a Task card when the parent picks Appointment or Birthday; the list
// of what was added (edit / delete) is its own card. An event is never a task: it has nothing to finish and never touches tokens or task counts.

const REMINDERS: { minutes: number | null; label: StringKey; birthdayLabel?: StringKey }[] = [
  { minutes: null, label: 'fevRemNone' },
  { minutes: 0, label: 'fevRemAtTime', birthdayLabel: 'fevRemOnDay' },
  { minutes: 60, label: 'fevRem1h' },
  { minutes: 1440, label: 'fevRem1d' },
  { minutes: 10080, label: 'fevRem1w' },
];

export function FamilyEventForm({
  kind,
  household,
  defaultChildId,
  editing,
  onDone,
}: {
  kind: FamilyEventKind;
  household: Household;
  defaultChildId: string | null;
  editing?: FamilyEvent;
  onDone: () => void;
}) {
  const { t } = useT();
  const children = listActiveChildren(household);
  const [title, setTitle] = useState(editing?.title ?? '');
  const [date, setDate] = useState(editing?.date ?? toISODate(new Date()));
  const [time, setTime] = useState(editing?.time ?? '');
  const [location, setLocation] = useState(editing?.location ?? '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [reminder, setReminder] = useState<number | null>(editing ? editing.reminderMinutes : null);
  const [who, setWho] = useState<string[]>(editing?.childIds ?? (defaultChildId ? [defaultChildId] : []));
  const [problem, setProblem] = useState(false);

  const valid = !!title.trim() && isValidISODate(date.trim()) && (kind === 'birthday' || time.trim() === '' || isValidTime(time.trim())) && who.length > 0;
  const submit = async () => {
    if (!valid) {
      setProblem(true);
      return;
    }
    const input: FamilyEventInput = {
      kind,
      title,
      date: date.trim(),
      ...(kind === 'appointment' ? { time: time.trim(), location, notes } : { notes }),
      reminderMinutes: reminder,
      childIds: who,
    };
    const r = editing ? await updateFamilyEvent(editing.id, input) : await addFamilyEvent(input);
    if (r.ok) onDone();
    else setProblem(true);
  };

  return (
    <View style={styles.form} testID="event-form">
      <Field label={t(kind === 'appointment' ? 'fevTitleAppointment' : 'fevTitleBirthday')} value={title} onChangeText={setTitle} maxLength={60} />
      <Field label={t('fevDate')} value={date} onChangeText={setDate} maxLength={10} autoCapitalize="none" autoCorrect={false} />
      {kind === 'appointment' ? (
        <>
          <Field label={t('fevTime')} value={time} onChangeText={setTime} maxLength={5} placeholder="15:30" autoCapitalize="none" autoCorrect={false} />
          <Field label={t('fevLocation')} value={location} onChangeText={setLocation} maxLength={60} />
        </>
      ) : null}
      <Field label={t('fevNotes')} value={notes} onChangeText={setNotes} maxLength={200} />
      <ThemedText type="smallBold">{t('fevReminder')}</ThemedText>
      <View style={styles.row}>
        {REMINDERS.map((r) => (
          <Button key={String(r.minutes)} small label={t(kind === 'birthday' && r.birthdayLabel ? r.birthdayLabel : r.label)} tone={reminder === r.minutes ? 'mint' : 'soft'} onPress={() => setReminder(r.minutes)} />
        ))}
      </View>
      <ThemedText type="smallBold">{t('fevWho')}</ThemedText>
      <View style={styles.row}>
        {children.map((c) => (
          <Button key={c.id} small label={c.nickname} tone={who.includes(c.id) ? 'mint' : 'soft'} accessibilityLabel={`${t('fevWho')} ${c.nickname}`} onPress={() => setWho(who.includes(c.id) ? who.filter((x) => x !== c.id) : [...who, c.id])} />
        ))}
      </View>
      <ThemedText type="small" themeColor="textSecondary">{t(kind === 'birthday' ? 'fevBirthdayNote' : 'fevAppointmentNote')}</ThemedText>
      {problem ? <ThemedText type="small" themeColor="accent" testID="event-problem">{t('fevInvalid')}</ThemedText> : null}
      <View style={styles.row}>
        <Button label={t(editing ? 'fevSaveChanges' : 'fevAdd')} disabled={!title.trim()} onPress={() => void submit()} />
        {editing ? <Button tone="soft" label={t('rcrCancel')} onPress={onDone} /> : null}
      </View>
    </View>
  );
}

export function FamilyEventsList({ household }: { household: Household }) {
  const { t } = useT();
  const events = household.events ?? [];
  const [editingId, setEditingId] = useState<string | null>(null);
  const names = (e: FamilyEvent) =>
    household.children.filter((c) => e.childIds.includes(c.id)).map((c) => c.nickname).join(', ');
  const when = (e: FamilyEvent) => {
    const day = new Date(`${e.date}T00:00:00`).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric', ...(e.kind === 'appointment' ? { year: 'numeric' as const } : {}) });
    return e.kind === 'birthday' ? `${day} · ${t('fevEveryYear')}` : `${day}${e.time ? ` · ${e.time}` : ''}${e.location ? ` · ${e.location}` : ''}`;
  };
  return (
    <Card title={t('fevListTitle')}>
      {events.length === 0 ? <ThemedText type="small" themeColor="textSecondary">{t('fevNone')}</ThemedText> : null}
      {[...events]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((e) =>
          editingId === e.id ? (
            <FamilyEventForm key={e.id} kind={e.kind} household={household} defaultChildId={null} editing={e} onDone={() => setEditingId(null)} />
          ) : (
            <View key={e.id} style={styles.item} testID={`event-${e.id}`}>
              <ThemedText type="smallBold">{`${e.kind === 'birthday' ? '🎂 ' : '📅 '}${e.title}`}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{when(e)}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{t('fevFor', { names: names(e) || '—' })}</ThemedText>
              <View style={styles.row}>
                <Button small tone="soft" label={t('rcrEdit')} accessibilityLabel={`${t('rcrEdit')}: ${e.title}`} onPress={() => setEditingId(e.id)} />
                <Button small tone="danger" label={t('fevDelete')} accessibilityLabel={`${t('fevDelete')}: ${e.title}`} onPress={() => void deleteFamilyEvent(e.id)} />
              </View>
            </View>
          ),
        )}
    </Card>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.two },
  item: { gap: Spacing.one, paddingVertical: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(120,100,140,0.25)' },
  row: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', alignItems: 'center' },
});
