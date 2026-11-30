// English strings for the first-time tutorial. English is the base language: every key must exist in tutorial.es.ts (TypeScript checks this).
// Short and playful on purpose: the tour should take two or three minutes.
export const tutorialEn = {
  tutSkip: 'Skip tutorial',
  tutNext: 'Next',
  tutBack: 'Back',
  tutFinish: "Let's go!",
  tutTapHint: 'Tap the glowing button',
  tutTakeMe: 'Take me there',
  tutStepOf: 'Step {n} of {total}',
  tutPausedTitle: 'Tutorial paused',
  tutResume: 'Resume',
  tutArrowLabel: 'The glowing button is the one to tap',
  tutSkipAskTitle: 'Skip the tutorial?',
  tutSkipAskText: 'You can replay it any time from Pet Care & Alerts (the bell).',
  tutSkipAskYes: 'Yes, skip',
  tutSkipAskNo: 'Keep going',
  tutDialogLabel: 'Tutorial',

  tutWelcomeTitle: 'Welcome! 🐾',
  tutWelcomeText: 'This is your pet! Finish tasks to help your pet grow and look after your pet along the way.',
  tutWelcomeEgg: 'This is your egg! Complete tasks to help your pet hatch and grow into a happy pet.',

  tutCareTitle: 'Care time',
  tutCareText: 'Feed, Play and Rest keep your pet happy and healthy. Visit your pet every day!',
  tutCareEgg: 'Once your egg hatches, you will look after four needs (Hunger, Cleanliness, Happiness and Energy) with Feed, Play and Rest. Here is a peek! Finishing tasks is what helps it hatch.',

  tutHomeProgressTitle: 'Pet Progress',
  tutHomeProgressText: "Tap this tab to see your pet's progress! Here, you can see how far your pet has grown and how many tasks are left until its next growth stage.",

  tutHomeFeaturesTitle: 'Home Features',
  tutHomeFeaturesText: 'Tap this tab to explore your Home Features! Here, you can access additional features for your pet and customize your experience.',

  tutTasksTabTitle: 'Tasks',
  tutTasksTabText: 'Tap Tasks to see your to-do list.',

  tutTasksTitle: 'Your tasks',
  tutTasksText: "Your tasks for the day are listed here. Check off a task's circle when it is done. Every finished task helps your pet grow! (Use + Add above to make a new one.)",
  tutTasksChild: 'Your parent adds tasks for you. When you finish one, use "I did it!" and your parent will check it.',

  // Phase 13g-2: the pretend practice task (nothing real is created, sent or changed)
  tutPracticeTitle: 'Practice time! ✏️',
  tutPracticeText: 'Try it here! This is just pretend. Check off the practice task. In real life, every finished task helps your pet grow.',
  tutPracticeChild: 'Try it here! This is just pretend. Press "I did it!" In real life, your parent checks your tasks and then your pet grows.',
  tutPracticeBadge: 'Just pretend',
  tutPracticeNote: 'Practice only. Nothing real changes and nobody is contacted.',
  tutPracticeTask: 'Practice: Tidy your desk',
  tutPracticeCheckHint: 'Check off the practice task',
  tutPracticeCheckedHint: 'Practice task checked off',
  tutPracticeDone: 'Nice job! You finished the practice task. 🌟 Real tasks help your pet grow!',
  tutPracticeIDidIt: 'I did it!',
  tutPracticeWaiting: 'Waiting for my parent',
  tutPracticeWaitingNote: 'In real life your parent would see this and check it. Nobody was asked this time.',
  tutPracticePretendYes: 'Pretend your parent says yes',
  tutPracticeApproved: 'Approved! 🎉',
  tutPracticeApprovedNote: 'Great job! In real life your pet grows after your parent says yes.',
  tutPracticeAlready: 'You already tried the practice. You can try it again if you like.',
  tutPracticeSkip: 'Skip practice',
  tutPracticeNextHint: 'Try the practice task, or skip it.',

  tutRoomsTabTitle: 'Rooms',
  tutRoomsTabText: "Tap Rooms to visit your pet's rooms.",

  tutRoomsTitle: 'Rooms',
  tutRoomsText: 'Each room has its own tasks and fun things to do. You can visit any room after the tour!',

  tutPlayTitle: 'Play time',
  tutPlayText: 'Tap Play to open the mini-games.',
  tutPlayEgg: 'Once your egg hatches, the Play button opens the mini-games. Let us take a peek now!',

  tutGamesTitle: 'Mini-games',
  tutGamesText: 'Games are a fun way to earn Paw Tokens! Play whenever you like. There is no need to play now.',
  tutGamesEgg: 'Games are a fun way to earn Paw Tokens! On Home, the Play button opens them once your egg hatches. There is no need to play now.',

  tutShopTitle: 'Shop',
  tutShopTabTitle: 'Shop',
  tutShopTabText: 'Tap Shop to see what you can get for your pet.',
  tutShopText: 'The Shop has accessories, toys and care items for your pet. Paw Tokens are what you use here. Come back and look around any time!',

  tutStatsTabTitle: 'Stats',
  tutStatsTabText: "Tap Stats to see how you are doing.",

  tutStatsTitle: 'Your progress',
  tutStatsText: 'See how your pet is growing and how your days are going.',

  // Stats walkthrough wording (written in Phase 13b; the tour itself uses it from Phase 13f)
  tutLifetimeTitle: 'Lifetime Stats',
  tutLifetimeText: 'See everything you have done so far: tasks finished, Paw Tokens earned and your day streak. Each box opens a closer look after the tour.',
  tutCategoryTitle: 'Completed by Category',
  tutCategoryText: 'Your finished tasks are sorted into Study, Exercise, Clean, Health and Personal. Open a category after the tour to see them.',
  tutReflectTitle: 'Reflect',
  tutReflectText: 'Reflect is where you look back on your days. Two pages are waiting for you here.',

  tutAlertsTitle: 'Pet Care & Alerts',
  tutAlertsText: "The bell opens Pet Care & Alerts, where your reminders and your pet's care settings live. Tap it!",

  tutReplayStepTitle: 'Replay the tutorial',
  tutReplayStepText: 'Want to see this tour again? Come back to this card any time. Nothing about your pet, tasks or Paw Tokens changes.',

  tutMoodTitle: 'My Mood Journey',
  tutMoodText: 'Every mood you record shows up here, so you can look back at how you have felt. Open it any time after the tour!',

  tutYearTitle: 'My Year in Review',
  tutYearText: 'Look back over your whole year here: a recap of what you recorded and finished. Open it any time after the tour!',

  // Phase 13g-3: the starter reward on the Done step (only for a profile that completed the practice and has not collected it yet)
  tutRewardButton: 'Collect {n} Paw Tokens',
  tutRewardNote: 'A starter gift for finishing the practice!',
  tutRewardCollecting: 'Collecting…',
  tutRewardPaid: 'You got {n} Paw Tokens! 🎉',
  tutRewardPaidNote: 'They are in your wallet now. Finish tasks to earn more!',
  tutRewardAlready: 'You already collected your starter Paw Tokens.',
  tutRewardFailed: 'The tokens could not be collected, and nothing was added. Please try again.',
  tutRewardRetry: 'Try again',

  tutDoneTitle: 'You did it! 🎉',
  tutDoneText: 'That is the whole tour! You can replay it any time from Pet Care & Alerts (the bell).',

  tutReplayTitle: 'Replay the tutorial',
  tutReplayBody: 'Take the friendly tour of the app again. Nothing about your pet, tasks or Paw Tokens changes.',
  tutReplayButton: 'Replay tutorial',
};
