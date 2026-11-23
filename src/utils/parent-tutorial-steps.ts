import type { StringKey } from '@/i18n';

// The PARENT tutorial (Phase 13h): a short guided tour of the Family area for a parent. Pure data and small pure helpers (no storage, no React, no
// household, task, wallet or PIN code). It is completely separate from the player tutorial (@/utils/tutorial-steps.ts, 23 steps) and from its reward.
//
// 13h-1 is the FOUNDATION only: the step list, the wording keys, the progress record (@/utils/parent-tutorial.ts). Nothing draws these steps yet (the
// overlay, the offer, the Replay button, the highlighted controls and the pretend task cards come in later checkpoints), so `target` and `simulation`
// are declarative data for them.
//
// Every step belongs to ONE parent screen (`route`) and may point at ONE real control (`target`):
//  - kind 'info' : the control is only shown and explained; the parent presses Next;
//  - kind 'tap'  : the parent taps the glowing control, which only NAVIGATES (`tapTo`); the real control's own action never runs.
// `simulation` marks the steps that will hold a PRETEND interaction (a made-up task, nothing real is created, approved or paid).

export type ParentTutorialTargetId =
  | 'space-switch'
  | 'children-list'
  | 'settings-button'
  | 'manage-children'
  | 'add-task'
  | 'pending-approvals'
  | 'reward-settings'
  | 'child-settings'
  | 'parent-pin';

export type ParentTutorialRoute = '/dashboard' | '/parent';

export type ParentTutorialStep = {
  id: string;
  route: ParentTutorialRoute;
  target: ParentTutorialTargetId | null;
  kind: 'info' | 'tap';
  tapTo?: ParentTutorialRoute;
  // A step that will show a pretend interaction inside its message (13h-3).
  simulation?: 'assign' | 'approve';
  title: StringKey;
  text: StringKey;
};

// The ids are permanent: a saved record names its step by id, so steps can be added or moved later without sending a parent to the wrong place. An id is never reused.
export const PARENT_TUTORIAL_STEPS: readonly ParentTutorialStep[] = [
  { id: 'welcome', route: '/dashboard', target: null, kind: 'info', title: 'ptWelcomeTitle', text: 'ptWelcomeText' },
  { id: 'space-switch', route: '/dashboard', target: 'space-switch', kind: 'info', title: 'ptSpaceTitle', text: 'ptSpaceText' },
  { id: 'children', route: '/dashboard', target: 'children-list', kind: 'info', title: 'ptChildrenTitle', text: 'ptChildrenText' },
  { id: 'family-settings', route: '/dashboard', target: 'settings-button', kind: 'tap', tapTo: '/parent', title: 'ptSettingsTitle', text: 'ptSettingsText' },
  { id: 'manage-children', route: '/parent', target: 'manage-children', kind: 'info', title: 'ptManageTitle', text: 'ptManageText' },
  { id: 'assign-task', route: '/parent', target: 'add-task', kind: 'info', simulation: 'assign', title: 'ptAssignTitle', text: 'ptAssignText' },
  { id: 'approve-task', route: '/parent', target: 'pending-approvals', kind: 'info', simulation: 'approve', title: 'ptApproveTitle', text: 'ptApproveText' },
  { id: 'rewards', route: '/parent', target: 'reward-settings', kind: 'info', title: 'ptRewardsTitle', text: 'ptRewardsText' },
  { id: 'child-settings', route: '/parent', target: 'child-settings', kind: 'info', title: 'ptChildSettingsTitle', text: 'ptChildSettingsText' },
  { id: 'pin-replay', route: '/parent', target: 'parent-pin', kind: 'info', title: 'ptPinTitle', text: 'ptPinText' },
];

export const PARENT_TUTORIAL_LENGTH = PARENT_TUTORIAL_STEPS.length;

export function clampParentStepIndex(index: unknown): number {
  const n = typeof index === 'number' && Number.isFinite(index) ? Math.floor(index) : 0;
  return Math.min(PARENT_TUTORIAL_LENGTH - 1, Math.max(0, n));
}

export function parentStepIndexById(id: unknown, steps: readonly { id: string }[] = PARENT_TUTORIAL_STEPS): number {
  return typeof id === 'string' ? steps.findIndex((step) => step.id === id) : -1;
}

// Where a saved record's step belongs: its id first (wherever that step now sits), otherwise its position kept inside the tour. There is no older position-only
// format for this tutorial (it is new), so nothing else is needed.
export function resolveParentStepIndex(saved: { step?: unknown; stepId?: unknown }, steps: readonly { id: string }[] = PARENT_TUTORIAL_STEPS): number {
  const byId = parentStepIndexById(saved.stepId, steps);
  if (byId >= 0) return byId;
  const last = Math.max(0, steps.length - 1);
  const n = typeof saved.step === 'number' && Number.isFinite(saved.step) ? Math.floor(saved.step) : 0;
  return Math.min(last, Math.max(0, n));
}
