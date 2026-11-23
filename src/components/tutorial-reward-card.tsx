import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useT } from '@/i18n';
import { TUTORIAL_REWARD_TOKENS } from '@/utils/pet-family-config';

// The starter-reward card on the tutorial's Done step (Phase 13g-3). Purely presentational: the overlay decides when it appears and what the button does (it calls the existing
// claimTutorialReward engine, nothing else). Phases:
//  'idle'       - the friendly "Collect 5 Paw Tokens" button;
//  'claiming'   - the button is disabled and says "Collecting…" (repeated presses do nothing);
//  'paid'       - positive feedback with the amount (announced politely);
//  'already'    - a quiet note: this profile had collected before, nothing new is shown or added;
//  'failed'     - a clear message (nothing was added) and a "Try again" button.

export type RewardPhase = 'idle' | 'claiming' | 'paid' | 'already' | 'failed';

const INK = '#5B3F6B';
const PINK = '#F28DAE';
const MINT_BG = '#E3F6EA';
const MINT_BORDER = '#A9DDB9';
const MINT_INK = '#2F6B45';
const WARN_BG = '#FFF4E0';
const WARN_BORDER = '#F2D49B';

export function TutorialRewardCard({ phase, compact, onCollect }: { phase: RewardPhase; compact: boolean; onCollect: () => void }) {
  const { t } = useT();
  const n = TUTORIAL_REWARD_TOKENS;

  if (phase === 'paid') {
    return (
      <View style={[styles.success, compact && styles.compact]} accessibilityLiveRegion="polite" testID="tutorial-reward-paid">
        <Text style={styles.successTitle}>{`🪙 ${t('tutRewardPaid', { n })}`}</Text>
        <Text style={styles.successText}>{t('tutRewardPaidNote')}</Text>
      </View>
    );
  }
  if (phase === 'already') {
    return (
      <View style={[styles.note, compact && styles.compact]} accessibilityLiveRegion="polite" testID="tutorial-reward-already">
        <Text style={styles.noteText}>{t('tutRewardAlready')}</Text>
      </View>
    );
  }
  const busy = phase === 'claiming';
  return (
    <View style={[styles.card, compact && styles.compact]} testID="tutorial-reward-card">
      {phase === 'failed' ? (
        <Text style={styles.failText} accessibilityLiveRegion="polite" testID="tutorial-reward-failed">
          {t('tutRewardFailed')}
        </Text>
      ) : (
        <Text style={styles.cardNote}>{t('tutRewardNote')}</Text>
      )}
      <Pressable
        onPress={onCollect}
        disabled={busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy, busy }}
        style={[styles.button, busy && styles.buttonBusy]}
        testID="tutorial-reward-collect">
        <Text style={styles.buttonText}>{busy ? t('tutRewardCollecting') : phase === 'failed' ? t('tutRewardRetry') : t('tutRewardButton', { n })}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderColor: '#F3C4D6', borderWidth: 2, borderRadius: 16, padding: 10, gap: 8 },
  compact: { padding: 8, gap: 6 },
  cardNote: { color: INK, fontSize: 13, lineHeight: 18 },
  button: { backgroundColor: PINK, borderRadius: 20, minHeight: 44, paddingVertical: 10, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  buttonBusy: { opacity: 0.55 },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  success: { backgroundColor: MINT_BG, borderColor: MINT_BORDER, borderWidth: 2, borderRadius: 16, padding: 10, gap: 2 },
  successTitle: { color: MINT_INK, fontSize: 16, fontWeight: '800' },
  successText: { color: MINT_INK, fontSize: 13, lineHeight: 18 },
  note: { backgroundColor: '#F4EEFA', borderColor: '#E0D3F0', borderWidth: 2, borderRadius: 16, padding: 10 },
  noteText: { color: INK, fontSize: 13, lineHeight: 18 },
  failText: { color: '#7A4B12', backgroundColor: WARN_BG, borderColor: WARN_BORDER, borderWidth: 2, borderRadius: 12, padding: 8, fontSize: 13, lineHeight: 18 },
});
