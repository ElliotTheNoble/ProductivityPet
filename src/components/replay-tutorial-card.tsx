import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Button, Card } from '@/components/family-ui';
import { ThemedText } from '@/components/themed-text';
import { useT } from '@/i18n';
import { tutorialTarget } from '@/utils/tutorial-targets';
import { ensureTutorial, startTutorial } from '@/utils/tutorial';

// "Replay the tutorial", on the Pet Care & Alerts page (the app has no separate Settings screen). Anyone can use it, a child included, with no Parent
// PIN: it changes ONLY the tutorial's own record (@/utils/tutorial.ts) and takes the player to Home to start. No pet, task, Paw Token, reward or other
// progress is read or changed.
export function ReplayTutorialCard() {
  const { t } = useT();
  const router = useRouter();
  async function replay() {
    await ensureTutorial();
    startTutorial();
    router.replace('/');
  }
  // The tutorial's "Replay" step lights this card up (information only: the button is never reachable while it is showing).
  return (
    <View ref={tutorialTarget('replay-card')} collapsable={false}>
      <Card title={t('tutReplayTitle')}>
        <ThemedText type="small" themeColor="textSecondary">
          {t('tutReplayBody')}
        </ThemedText>
        <Button label={t('tutReplayButton')} onPress={() => void replay()} />
      </Card>
    </View>
  );
}
