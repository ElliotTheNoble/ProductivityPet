import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { TodayMood } from '@/components/today-mood';
import { useLandscapeLayout } from '@/hooks/use-landscape-layout';
import { useT } from '@/i18n';
import { getMoodMessage, getRandomMoodMessageIndex, moodName, type Mood } from '@/utils/mood';
import { toggleMoodForDate, useMoodForDate } from '@/utils/mood-log';
import { todayISO } from '@/utils/tasks';

// The mood whose message is shown while nothing is picked (the same default Home uses).
const DEFAULT_MOOD: Mood = 'Happy';

// The Tasks daily panel's mood section for the selected day: the SAME card Home's "Today's Mood" shows (a big picture of the chosen mood, its name,
// its message, and all six moods underneath to pick another), so the two look and work alike. It reads and writes the same one-mood-per-day record
// (see @/utils/mood-log.ts) Home uses, so a change made here shows on Home straight away and the other way round. Tapping the chosen mood again
// clears the day. It works for today and for past days (to fill in a missed one); a future day has nothing to record, so nothing is shown. It
// never touches the pet.
export function DayMood({ dateISO }: { dateISO: string }) {
  const { t } = useT();
  const { large } = useLandscapeLayout();
  const mood = useMoodForDate(dateISO);
  const shown: Mood = mood ?? DEFAULT_MOOD;
  // A fresh random message each time the mood changes, like Home (the message belongs to the mood, not to the day).
  const [messageIndex, setMessageIndex] = useState(() => getRandomMoodMessageIndex(shown));
  useEffect(() => {
    setMessageIndex(getRandomMoodMessageIndex(shown));
  }, [shown]);
  if (dateISO > todayISO()) return null;
  return (
    <View testID="day-mood">
      <TodayMood
        mood={mood}
        message={getMoodMessage(shown, messageIndex)}
        onSelectMood={(selected) => void toggleMoodForDate(dateISO, selected)}
        title={dateISO === todayISO() ? undefined : t('dayMoodLabel')}
        selectedSize={large ? 104 : 84}
        optionSize={large ? 64 : 48}
        emptyTestID="day-mood-empty"
        stateTestID="day-mood-state"
        stateLabel={mood ? t('dayMoodSelected', { name: moodName(mood) }) : t('dayMoodNone')}
      />
    </View>
  );
}
