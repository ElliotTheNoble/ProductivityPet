// English strings for the parent tutorial (Phase 13h-1: the ten steps; the offer, Replay and pretend-task wording come with the later checkpoints). English is the base
// language: every key must exist in parent-tutorial.es.ts (TypeScript checks this). The keys start with "pt" (the player tutorial's start with "tut").
// The wording never shows, asks for or describes a PIN's digits, and it says that nothing in the tour changes anything real.
export const parentTutorialEn = {
  ptWelcomeTitle: 'Welcome to Family 👋',
  ptWelcomeText: "This is where you look after your children's tasks and settings. This quick tour shows the main things. Nothing you do in the tour changes anything real.",

  ptSpaceTitle: 'My Space and Family',
  ptSpaceText: 'My Space is your own pets and tasks. Family, where you are now, is for looking after your children. You can switch between them here any time.',

  ptChildrenTitle: 'Your children',
  ptChildrenText: 'Each child has a card. Open one to see their pets and what they have been up to. It is only a look, so nothing can change by accident.',

  ptSettingsTitle: 'Family Settings',
  ptSettingsText: 'Family Settings is where you manage everything. Tap the glowing button to open it.',

  ptManageTitle: 'Managing children',
  ptManageText: 'Add a child, rename one or archive one here. Archiving hides a child without deleting anything.',

  ptAssignTitle: 'Assigning a task',
  ptAssignText: 'Pick a child, write a task and choose its reward, then assign it. Your child will see it in their Tasks. Try a pretend one below: nothing real is created.',

  ptApproveTitle: 'Approving a task',
  ptApproveText: 'When your child finishes a task, it waits for your OK. You can approve it or send it back to try again. An approved task pays its Paw Tokens to your child the next time they open their space. Try a pretend one below: nothing real is approved or paid.',

  ptRewardsTitle: 'Rewards',
  ptRewardsText: 'Choose how many Paw Tokens a regular task and an important task are worth. You can still change the reward of one task when you assign it.',

  ptChildSettingsTitle: 'Child settings and pet safety',
  ptChildSettingsText: 'Choose whether a child can add their own tasks, whether their tasks need your approval, and whether their pets play in Gentle or Classic mode. The tour only looks: nothing is changed.',

  // Phase 13h-2: the offer, Replay and the small pieces of the tour's own interface
  ptOfferTitle: 'Welcome to Family Mode!',
  ptOfferText: "Would you like a quick tour of how to manage your family's tasks and settings?",
  ptOfferTake: 'Take a Tour',
  ptOfferLater: 'Maybe Later',
  ptReplayTitle: 'Replay the parent tour',
  ptReplayBody: 'See the quick tour of Family again any time. Nothing about your children, tasks or settings changes.',
  ptReplayButton: 'Replay the tour',
  ptDialogLabel: 'Parent tour',
  ptPausedTitle: 'Parent tour paused',
  ptMissingNote: 'There is nothing to highlight right now: this part shows up once your family needs it.',
  ptSkipAskText: 'You can replay the tour any time from the Family dashboard.',

  // Phase 13h-3: the two PRETEND practice cards (nothing real is created, approved, sent or paid)
  ptPracBadge: 'Just pretend',
  ptPracNote: 'Practice only. Nothing real is created, approved or paid.',
  ptPracChildLabel: 'Pretend child',
  ptPracChildA: 'Robin',
  ptPracChildB: 'Casey',
  ptPracTask: 'Practice: Tidy your desk',
  ptPracAssign: 'Pretend: Assign task',
  ptPracAssigned: 'Assigned! (pretend)',
  ptPracAssignedNote: '"{task}" was assigned to {name}. For real, a task you assign appears in that child\'s Tasks list.',
  ptPracSubmitted: '{name} says: I did it!',
  ptPracWaiting: 'Waiting for your OK',
  ptPracApprove: 'Approve',
  ptPracSendBack: 'Send Back',
  ptPracApproved: 'Approved! (pretend)',
  ptPracApprovedNote: 'For real, the task would be marked approved. Its Paw Tokens are added in the child\'s own session, the next time they open it. Nothing was paid just now.',
  ptPracSentBack: 'Sent back! (pretend)',
  ptPracSentBackNote: 'For real, the task would go back to the child\'s to-do list so they can try again and hand it in again. No Paw Tokens are given for it.',
  ptPracAgain: 'Try the other choice',
  ptPracStartOver: 'Start over',

  ptPinTitle: 'Your PIN, and Replay',
  ptPinText: 'Your Parent PIN keeps this area closed to children, and it locks again when you leave. The tour never shows or asks for your PIN. You can replay this tour any time from the Family dashboard.',
};
