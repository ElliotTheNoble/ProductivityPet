import { creditTutorialReward } from '@/utils/pet-family';
import { TUTORIAL_REWARD_TOKENS } from '@/utils/pet-family-config';
import { trackOperation } from '@/utils/profiles';
import { recordTokenEarning } from '@/utils/token-history';

// The tutorial's starter reward: TUTORIAL_REWARD_TOKENS (5) real Paw Tokens, once per profile, shown in Tokens Earned as "Tutorial Reward".
//
// Phase 13g-1 is the ENGINE ONLY: nothing in the tutorial calls claimTutorialReward yet (13g-3 wires it to the Done step, after the practice task, and only for a player who completed the
// practice). It never runs by itself: not at load, not on a profile switch, not from Replay.
//
// Two records, in this order:
//  1. the wallet credit and its claim marker, ONE write in the profile's pet-family record (creditTutorialReward, which does all the exactly-once work);
//  2. the earnings-history event, with the FIXED id TUTORIAL_REWARD_EVENT_ID. It is recorded for 'paid' AND for 'already', never for 'failed': recording is idempotent by id (a second call
//     adds nothing), and a history entry that was lost to an interruption between 1 and 2 is put back the next time this runs, WITHOUT crediting the wallet again (the credit above only
//     ever happens once). The history never changes the wallet, so a missing or repeated entry can never change the balance.
export const TUTORIAL_REWARD_EVENT_ID = 'tutorial:reward'; // not "earn:...": that prefix marks a task payout (see paw-tokens.ts)
export const TUTORIAL_REWARD_REF = 'tutorial-starter';

export type TutorialRewardResult = 'paid' | 'already' | 'failed';

// The whole claim is one tracked operation: switching to another profile waits for it to finish, so it always completes for the profile it started in (and for nobody else).
export function claimTutorialReward(): Promise<TutorialRewardResult> {
  return trackOperation(runClaim());
}

async function runClaim(): Promise<TutorialRewardResult> {
  const result = await creditTutorialReward();
  if (result === 'failed') return result;
  await recordTokenEarning({ id: TUTORIAL_REWARD_EVENT_ID, amount: TUTORIAL_REWARD_TOKENS, source: 'tutorial-reward', refId: TUTORIAL_REWARD_REF }).catch(() => {});
  return result;
}
