import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Button, Card } from '@/components/family-ui';
import { ThemedText } from '@/components/themed-text';
import { useParentAccess } from '@/hooks/use-parent-access';
import { useActiveProfileId } from '@/hooks/use-active-profile';
import { useT } from '@/i18n';
import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import { hasPinVerifier, touchParentSession } from '@/utils/parent-gate';
import { dismissParentTutorialOffer, parentTutorialContextAllowed, startParentTutorial, useParentTutorial } from '@/utils/parent-tutorial';
import { resumeParentTour } from '@/utils/parent-tour-pause';
import { useParentGateWitnessed } from '@/utils/parent-tutorial-gate';

// The two things a parent can press on the Parent Dashboard to meet the tour (Phase 13h-2). Both change ONLY the parent tour's own records (@/utils/parent-tutorial.ts): they never
// touch the household, tasks, the wallet, settings, the PIN, the player tutorial or its reward. Both draw ONLY in an open parent area (the gate lets the dashboard through, and
// parentTutorialContextAllowed agrees), so a locked area, a child profile or a build without family mode never shows them.

function useTourContextAllowed(): boolean {
  const access = useParentAccess();
  const profileId = useActiveProfileId();
  const gateOpen = useParentGateWitnessed();
  return gateOpen && parentTutorialContextAllowed({ familyModeEnabled: FAMILY_MODE_ENABLED, activeProfileId: profileId, accessState: access.state, hasPin: hasPinVerifier() });
}

// Starts (or restarts) the tour at step one: a deliberate press in an open area, so the tour goes live straight away.
async function beginTour(goTo: (route: string) => void): Promise<void> {
  touchParentSession();
  if (await startParentTutorial()) {
    resumeParentTour();
    goTo('/dashboard');
  }
}

// A gentle, dismissible offer for a genuinely NEW family (never for an existing one: see isParentTutorialOfferAvailable). It does not open the tour by itself.
export function ParentTourOfferCard() {
  const { t } = useT();
  const router = useRouter();
  const tour = useParentTutorial();
  const allowed = useTourContextAllowed();
  if (!allowed || !tour.offerAvailable) return null;
  return (
    <View testID="parent-tour-offer">
      <Card title={t('ptOfferTitle')} color="#EFE8FF">
        <ThemedText type="small">{t('ptOfferText')}</ThemedText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label={t('ptOfferTake')} onPress={() => void beginTour((route) => router.replace(route as never))} accessibilityLabel={t('ptOfferTake')} />
          <Button
            tone="soft"
            label={t('ptOfferLater')}
            onPress={() => {
              touchParentSession();
              void dismissParentTutorialOffer();
            }}
            accessibilityLabel={t('ptOfferLater')}
          />
        </View>
      </Card>
    </View>
  );
}

// "Replay the parent tour": permanent, for every parent (new or existing), and available whatever happened to the offer.
export function ParentTourReplayCard() {
  const { t } = useT();
  const router = useRouter();
  const allowed = useTourContextAllowed();
  if (!allowed) return null;
  return (
    <View testID="parent-tour-replay">
      <Card title={t('ptReplayTitle')}>
        <ThemedText type="small" themeColor="textSecondary">
          {t('ptReplayBody')}
        </ThemedText>
        <Button label={t('ptReplayButton')} onPress={() => void beginTour((route) => router.replace(route as never))} />
      </Card>
    </View>
  );
}
