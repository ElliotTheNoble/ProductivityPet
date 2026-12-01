import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useActiveProfileId } from '@/hooks/use-active-profile';
import { useTodayISO } from '@/hooks/use-today';
import { useIsChildProfile } from '@/utils/assigned-tasks';
import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import { getHouseholdIntegrity, useHousehold } from '@/utils/household';
import { upcomingEventsFor } from '@/utils/recurrence';

// The child's "Upcoming events": the appointments and birthdays a parent chose to show this child, soonest first, with the in-app reminder lit while it is
// due. Nothing to finish here: events are not tasks, never count in task totals and never pay tokens. Nothing at all outside Family Mode, for a profile that
// is not a child, or when no event was shared with this child and nothing is coming up (the section just is not there).
export function UpcomingEventsCard() {
  const { t } = useT();
  const household = useHousehold();
  const profileId = useActiveProfileId();
  const isChild = useIsChildProfile();
  const today = useTodayISO();
  // the reminder window moves with the clock: look again every minute
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, [today]);
  if (!FAMILY_MODE_ENABLED || !isChild || !household || getHouseholdIntegrity().duplicateChildIds.includes(profileId)) return null;
  const upcoming = upcomingEventsFor(household.events ?? [], profileId, now);
  if (upcoming.length === 0) return null;

  const when = (daysAway: number, date: string, time?: string) => {
    const day = daysAway === 0 ? t('fevToday') : daysAway === 1 ? t('fevTomorrow') : daysAway <= 30 ? t('fevInDays', { n: daysAway }) : new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return time ? `${day} · ${t('fevAt', { time })}` : day;
  };

  return (
    <View style={styles.card} testID="upcoming-events">
      <ThemedText type="smallBold">{`📅 ${t('fevUpcomingTitle')}`}</ThemedText>
      {upcoming.map((u) => (
        <View key={u.event.id} style={[styles.row, u.reminding && styles.reminding]} testID={`upcoming-${u.event.id}`}>
          <ThemedText type="smallBold">
            {u.event.kind === 'birthday' ? `🎂 ${t('fevBirthdayOf', { name: u.event.title })}` : `📅 ${u.event.title}`}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {when(u.daysAway, u.date, u.event.kind === 'appointment' ? u.event.time : undefined)}
            {u.event.location ? ` · ${u.event.location}` : ''}
          </ThemedText>
          {u.event.notes ? <ThemedText type="small" themeColor="textSecondary">{u.event.notes}</ThemedText> : null}
          {u.reminding ? <ThemedText type="smallBold" style={styles.chip}>{`🔔 ${t('fevReminderChip')}`}</ThemedText> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two, padding: Spacing.three, borderRadius: Spacing.four, backgroundColor: 'rgba(255, 255, 255, 0.75)', borderWidth: 2, borderColor: 'rgba(255, 255, 255, 0.9)' },
  row: { gap: 2, padding: Spacing.two, borderRadius: Spacing.three, backgroundColor: '#F4EEFB' },
  reminding: { backgroundColor: '#FFF1B8', borderWidth: 2, borderColor: '#F2C94C' },
  chip: { color: '#8A5A00' },
});
