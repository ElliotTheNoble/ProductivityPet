import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/i18n';

// The parent tour's two PRETEND practice cards (Phase 13h-3): "assign a task" and "approve or send back a task". Each is a self-contained, purely visual card with its OWN small state
// (useState): nothing is saved, nothing is read. The children are a fixed pretend list and the task is a fixed example, so no real child name, record, task or pending submission is ever
// read or shown. These files import no household, task, wallet, reward, PIN or parent-secret code, so nothing here can create an assignment, approve or reject a submission, pay a
// Paw Token or change a setting. The state lives only while the card is on screen: leaving the step (Back, Next, Skip, a lock, a profile change) or replaying the tour unmounts it, so it
// always starts fresh. They are drawn only inside the parent tour's bubble, which is itself only shown inside an open Parent Gate (see @/components/parent-tutorial-overlay.tsx).

const INK = '#5B3F6B';
const PINK = '#F28DAE';
const LILAC = '#E6DDF6';
const DASH = '#F3C4D6';
const MINT_BG = '#E3F6EA';
const MINT_BORDER = '#A9DDB9';
const MINT_INK = '#2F6B45';
const AMBER_BG = '#FFF4E0';
const AMBER_BORDER = '#F2D49B';
const AMBER_INK = '#7A4B12';

function Frame({ compact, children, testID }: { compact: boolean; children: ReactNode; testID: string }) {
  const { t } = useT();
  return (
    <View style={[styles.card, compact && styles.cardCompact]} testID={testID}>
      <View style={styles.badgeRow}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{t('ptPracBadge')}</Text>
        </View>
        <Text style={styles.note}>{t('ptPracNote')}</Text>
      </View>
      {children}
    </View>
  );
}

// ---- 1. pretend assignment (step "Assigning a task") ----
export function ParentAssignPractice({ compact }: { compact: boolean }) {
  const { t } = useT();
  const children = [t('ptPracChildA'), t('ptPracChildB')];
  const [chosen, setChosen] = useState(0);
  const [assigned, setAssigned] = useState(false);
  const task = t('ptPracTask');
  return (
    <Frame compact={compact} testID="parent-practice-assign">
      <Text style={styles.label}>{t('ptPracChildLabel')}</Text>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('ptPracChildLabel')}>
        {children.map((name, index) => {
          const selected = index === chosen;
          return (
            <Pressable
              key={name}
              disabled={assigned}
              onPress={() => setChosen(index)}
              // a button that says whether it is selected (a radio would answer to Enter only on the web; a button answers to Enter and Space)
              accessibilityRole="button"
              accessibilityLabel={`${t('ptPracChildLabel')}: ${name}`}
              accessibilityState={{ selected, disabled: assigned }}
              aria-pressed={selected} // (the web exposes which pretend child is chosen as a toggle button's pressed state)
              style={[styles.chip, selected && styles.chipOn, assigned && styles.disabled]}
              testID={`parent-practice-child-${index}`}>
              <Text style={[styles.chipText, selected && styles.chipTextOn]}>{name}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.taskBox}>
        <Text style={styles.taskText}>{task}</Text>
      </View>
      {assigned ? (
        <View style={styles.success} accessibilityLiveRegion="polite" testID="parent-practice-assigned">
          <Text style={styles.successTitle}>{t('ptPracAssigned')}</Text>
          <Text style={styles.successText}>{t('ptPracAssignedNote', { task, name: children[chosen] })}</Text>
          <Pressable onPress={() => setAssigned(false)} accessibilityRole="button" style={styles.linkButton} testID="parent-practice-assign-again">
            <Text style={styles.linkText}>{t('ptPracStartOver')}</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={() => setAssigned(true)} accessibilityRole="button" accessibilityLabel={t('ptPracAssign')} style={styles.action} testID="parent-practice-assign-button">
          <Text style={styles.actionText}>{t('ptPracAssign')}</Text>
        </Pressable>
      )}
    </Frame>
  );
}

// ---- 2. pretend approval (step "Approving a task") ----
type Outcome = 'waiting' | 'approved' | 'sent-back';

export function ParentApprovePractice({ compact }: { compact: boolean }) {
  const { t } = useT();
  const [outcome, setOutcome] = useState<Outcome>('waiting');
  const task = t('ptPracTask');
  const name = t('ptPracChildA');
  return (
    <Frame compact={compact} testID="parent-practice-approve">
      <View style={styles.taskBox}>
        <Text style={styles.taskText}>{task}</Text>
        <Text style={styles.submitted}>{t('ptPracSubmitted', { name })}</Text>
        {outcome === 'waiting' ? <Text style={styles.waiting}>{`⏳ ${t('ptPracWaiting')}`}</Text> : null}
      </View>
      {outcome === 'waiting' ? (
        <View style={styles.buttonRow}>
          <Pressable onPress={() => setOutcome('approved')} accessibilityRole="button" accessibilityLabel={`${t('ptPracApprove')} (${t('ptPracBadge')})`} style={styles.action} testID="parent-practice-approve-button">
            <Text style={styles.actionText}>{t('ptPracApprove')}</Text>
          </Pressable>
          <Pressable onPress={() => setOutcome('sent-back')} accessibilityRole="button" accessibilityLabel={`${t('ptPracSendBack')} (${t('ptPracBadge')})`} style={styles.actionSoft} testID="parent-practice-sendback-button">
            <Text style={styles.actionSoftText}>{t('ptPracSendBack')}</Text>
          </Pressable>
        </View>
      ) : outcome === 'approved' ? (
        <View style={styles.success} accessibilityLiveRegion="polite" testID="parent-practice-approved">
          <Text style={styles.successTitle}>{t('ptPracApproved')}</Text>
          <Text style={styles.successText}>{t('ptPracApprovedNote')}</Text>
          <Pressable onPress={() => setOutcome('sent-back')} accessibilityRole="button" style={styles.linkButton} testID="parent-practice-other">
            <Text style={styles.linkText}>{t('ptPracAgain')}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.warn} accessibilityLiveRegion="polite" testID="parent-practice-sentback">
          <Text style={styles.warnTitle}>{t('ptPracSentBack')}</Text>
          <Text style={styles.warnText}>{t('ptPracSentBackNote')}</Text>
          <Pressable onPress={() => setOutcome('approved')} accessibilityRole="button" style={styles.linkButton} testID="parent-practice-other">
            <Text style={styles.warnLink}>{t('ptPracAgain')}</Text>
          </Pressable>
        </View>
      )}
    </Frame>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderColor: DASH, borderWidth: 2, borderStyle: 'dashed', borderRadius: 16, padding: 10, gap: 8 },
  cardCompact: { padding: 8, gap: 6 },
  badgeRow: { gap: 4 },
  badge: { alignSelf: 'flex-start', backgroundColor: LILAC, borderRadius: 10, paddingVertical: 2, paddingHorizontal: 8 },
  badgeText: { color: INK, fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.4 },
  note: { color: INK, fontSize: 12, lineHeight: 16, opacity: 0.85 },
  label: { color: INK, fontSize: 12, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: '#F4EEFA', borderColor: LILAC, borderWidth: 2, borderRadius: 18, minHeight: 40, paddingVertical: 8, paddingHorizontal: 16, justifyContent: 'center' },
  chipOn: { backgroundColor: PINK, borderColor: PINK },
  chipText: { color: INK, fontSize: 14, fontWeight: '700' },
  chipTextOn: { color: '#FFFFFF' },
  disabled: { opacity: 0.6 },
  taskBox: { backgroundColor: '#FFF8FB', borderColor: '#F3C4D6', borderWidth: 1, borderRadius: 12, padding: 8, gap: 2 },
  taskText: { color: INK, fontSize: 15, fontWeight: '800' },
  submitted: { color: INK, fontSize: 13 },
  waiting: { color: INK, fontSize: 13, fontWeight: '700' },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { backgroundColor: PINK, borderRadius: 20, minHeight: 44, paddingVertical: 10, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', flexGrow: 1 },
  actionText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  actionSoft: { backgroundColor: LILAC, borderRadius: 20, minHeight: 44, paddingVertical: 10, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', flexGrow: 1 },
  actionSoftText: { color: INK, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  success: { backgroundColor: MINT_BG, borderColor: MINT_BORDER, borderWidth: 2, borderRadius: 14, padding: 8, gap: 4 },
  successTitle: { color: MINT_INK, fontSize: 16, fontWeight: '800' },
  successText: { color: MINT_INK, fontSize: 13, lineHeight: 18 },
  warn: { backgroundColor: AMBER_BG, borderColor: AMBER_BORDER, borderWidth: 2, borderRadius: 14, padding: 8, gap: 4 },
  warnTitle: { color: AMBER_INK, fontSize: 16, fontWeight: '800' },
  warnText: { color: AMBER_INK, fontSize: 13, lineHeight: 18 },
  warnLink: { color: AMBER_INK, fontSize: 13, textDecorationLine: 'underline' },
  linkButton: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center', paddingHorizontal: 2 },
  linkText: { color: MINT_INK, fontSize: 13, textDecorationLine: 'underline' },
});
