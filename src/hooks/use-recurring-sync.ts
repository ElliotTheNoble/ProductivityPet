import { useEffect } from 'react';

import { useTodayISO } from '@/hooks/use-today';
import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import { syncRecurringTasks, useHousehold } from '@/utils/household';

// Family Mode: makes the day's occurrences of the recurring tasks (and marks the unfinished older ones missed). It runs when the app starts, when the date
// changes (local midnight, or the app returning to the foreground) and when the recurring tasks change. It saves only when something was due, so it is
// harmless to repeat. Nothing here runs with family mode off.
export function useRecurringSync(): void {
  const today = useTodayISO();
  const household = useHousehold();
  const hasSeries = FAMILY_MODE_ENABLED && !!household?.children.some((c) => c.recurring?.some((s) => s.status === 'active'));
  const revision = household?.revision ?? 0;
  useEffect(() => {
    if (hasSeries) void syncRecurringTasks(today);
  }, [today, hasSeries, revision]);
}
