import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/i18n';

// The tutorial's pretend practice task (Phase 13g-2). It is a self-contained, purely visual card: it keeps its OWN small state and reports "done" through `onComplete`. It imports no
// task, household, approval, reward or token code, so nothing here can create or complete a real task, ask a real parent, change the wallet, the pet or any statistics.
//  - an adult checks off the pretend task;
//  - a child presses "I did it!", sees "Waiting for my parent", then presses the clearly labelled "Pretend your parent says yes" and sees "Approved!" (no parent is contacted).
// The card starts fresh every time the step appears (including on Replay): the saved "practiced" flag lives in the tutorial record, not here.

const INK = '#5B3F6B';
const PINK = '#F28DAE';
const MINT_BG = '#E3F6EA';
const MINT_BORDER = '#A9DDB9';
const MINT_INK = '#2F6B45';

type ChildPhase = 'ready' | 'waiting' | 'approved';

export function TutorialPractice({ child, previouslyPracticed, compact, onComplete }: { child: boolean; previouslyPracticed: boolean; compact: boolean; onComplete: () => void }) {
  const { t } = useT();
  const [checked, setChecked] = useState(false);
  const [phase, setPhase] = useState<ChildPhase>('ready');
  const done = child ? phase === 'approved' : checked;
  const checkIt = () => {
    if (checked) return; // (pressing it twice is harmless)
    setChecked(true);
    onComplete();
  };
  // A checkbox answers the Space key (and Enter) on the web; the press itself only covers the mouse and touch. Idempotent, so a key that also fires a press does no harm.
  const keyHandler = {
    onKeyDown: (event: { key?: string; preventDefault?: () => void }) => {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault?.();
        checkIt();
      }
    },
  };

  return (
    <View style={[styles.card, compact && styles.cardCompact]} testID="tutorial-practice-card">
      <View style={styles.badgeRow}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{t('tutPracticeBadge')}</Text>
        </View>
        <Text style={styles.note}>{t('tutPracticeNote')}</Text>
      </View>

      {child ? (
        <>
          <View style={styles.taskRow}>
            <View style={[styles.circle, phase !== 'ready' && styles.circleOn]}>{phase !== 'ready' ? <Text style={styles.tick}>✓</Text> : null}</View>
            <Text style={styles.taskText}>{t('tutPracticeTask')}</Text>
          </View>
          {phase === 'ready' ? (
            <Pressable
              onPress={() => setPhase('waiting')}
              accessibilityRole="button"
              accessibilityLabel={`${t('tutPracticeIDidIt')} (${t('tutPracticeBadge')})`}
              style={styles.action}
              testID="tutorial-practice-did-it">
              <Text style={styles.actionText}>{t('tutPracticeIDidIt')}</Text>
            </Pressable>
          ) : null}
          {phase === 'waiting' ? (
            <>
              <Text style={styles.status} accessibilityLiveRegion="polite" testID="tutorial-practice-status">
                {`⏳ ${t('tutPracticeWaiting')}`}
              </Text>
              <Text style={styles.note}>{t('tutPracticeWaitingNote')}</Text>
              <Pressable
                onPress={() => {
                  setPhase('approved');
                  onComplete();
                }}
                accessibilityRole="button"
                style={styles.actionSoft}
                testID="tutorial-practice-approve">
                <Text style={styles.actionSoftText}>{t('tutPracticePretendYes')}</Text>
              </Pressable>
            </>
          ) : null}
          {phase === 'approved' ? (
            <View style={styles.success} accessibilityLiveRegion="polite" testID="tutorial-practice-status">
              <Text style={styles.successTitle}>{t('tutPracticeApproved')}</Text>
              <Text style={styles.successText}>{t('tutPracticeApprovedNote')}</Text>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <Pressable
            onPress={checkIt}
            {...(keyHandler as object)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            aria-checked={checked}
            accessibilityLabel={`${t('tutPracticeTask')}. ${checked ? t('tutPracticeCheckedHint') : t('tutPracticeCheckHint')}`}
            style={styles.taskRow}
            testID="tutorial-practice-check">
            <View style={[styles.circle, checked && styles.circleOn]}>{checked ? <Text style={styles.tick}>✓</Text> : null}</View>
            <Text style={[styles.taskText, checked && styles.taskDone]}>{t('tutPracticeTask')}</Text>
          </Pressable>
          {checked ? (
            <View style={styles.success} accessibilityLiveRegion="polite" testID="tutorial-practice-status">
              <Text style={styles.successText}>{t('tutPracticeDone')}</Text>
            </View>
          ) : null}
        </>
      )}

      {previouslyPracticed && !done ? <Text style={styles.note}>{t('tutPracticeAlready')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderColor: '#F3C4D6', borderWidth: 2, borderStyle: 'dashed', borderRadius: 16, padding: 10, gap: 8 },
  cardCompact: { padding: 8, gap: 6 },
  badgeRow: { gap: 4 },
  badge: { alignSelf: 'flex-start', backgroundColor: '#E6DDF6', borderRadius: 10, paddingVertical: 2, paddingHorizontal: 8 },
  badgeText: { color: INK, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  note: { color: INK, fontSize: 12, lineHeight: 16, opacity: 0.85 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  circle: { width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderColor: PINK, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  circleOn: { backgroundColor: '#7BCB95', borderColor: '#7BCB95' },
  tick: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', lineHeight: 22 },
  taskText: { color: INK, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  taskDone: { textDecorationLine: 'line-through', opacity: 0.7 },
  action: { backgroundColor: PINK, borderRadius: 20, minHeight: 44, paddingVertical: 10, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  actionSoft: { backgroundColor: '#E6DDF6', borderRadius: 20, minHeight: 44, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  actionSoftText: { color: INK, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  status: { color: INK, fontSize: 15, fontWeight: '800' },
  success: { backgroundColor: MINT_BG, borderColor: MINT_BORDER, borderWidth: 2, borderRadius: 14, padding: 8, gap: 2 },
  successTitle: { color: MINT_INK, fontSize: 16, fontWeight: '800' },
  successText: { color: MINT_INK, fontSize: 13, lineHeight: 18 },
});
