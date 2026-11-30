// English strings for the single-tab screens and the hand-over question (family mode on the web only). English is the base language:
// every key must exist in tab-lock.es.ts (TypeScript checks this). The blocked screens use the BROWSER's language (nothing is read from
// storage), so they must say nothing about any profile.
export const tabLockEn = {
  // the neutral screens of a tab that does not own ProductivityPet
  tlChecking: 'Checking…',
  tlCheckingBody: 'Making sure only one tab uses ProductivityPet.',

  tlBlockedTitle: 'ProductivityPet is open in another tab',
  tlBlockedBody: 'Would you like to continue playing here? Your pets and progress will be preserved.',
  tlSwitchHere: 'Switch to this tab',

  tlAskingTitle: 'Switching to this tab…',
  tlAskingBody: 'One moment. Your pets and progress are being saved safely.',

  tlUnansweredTitle: "The other tab isn't responding",
  tlUnansweredBody: 'Your previously saved progress is safe, but any unsaved changes in the other tab may be lost.',
  tlAskAgain: 'Try again',

  tlDeclinedTitle: 'The other tab is busy',
  tlDeclinedBody: 'It kept control, so nothing was changed. Try again in a moment.',
  tlSaveFailedTitle: "The other tab couldn't finish saving",
  tlSaveFailedBody: 'Your progress is safe there. Try again in a moment, or switch anyway. Anything that tab had not saved yet would be lost.',
  tlSwitchAnyway: 'Switch anyway',
  tlNotReadyTitle: "The other tab isn't ready",
  tlNotReadyBody: 'Wait a moment, then try again.',

  tlFreeTitle: 'ProductivityPet is free',
  tlFreeBody: 'The other tab was closed. You can continue playing here.',
  tlUseThisTab: 'Switch to this tab',

  tlSwitchingTitle: 'Switching to this tab…',
  tlSwitchingBody: 'One moment. ProductivityPet is opening here.',

  tlReleasedTitle: 'ProductivityPet moved to another tab',
  tlReleasedBody: 'Everything was saved first, so your pets and progress are safe. You can switch back at any time.',
  tlLostTitle: 'This tab is no longer active',
  tlLostBody: 'ProductivityPet is being used in another tab, so nothing more is saved from this tab. Your pets and progress are safe.',

  tlUnsupportedInsecureTitle: "This address isn't secure",
  tlUnsupportedInsecureBody: 'ProductivityPet needs a secure address to make sure only one tab uses it. Open it from https:// or from http://localhost.',
  tlUnsupportedNoLocksTitle: "This browser can't keep to one tab",
  tlUnsupportedNoLocksBody: "This browser doesn't support what ProductivityPet needs to make sure only one tab uses it. Try an up-to-date browser.",
  tlUnsupportedNoStorageTitle: "This browser isn't letting ProductivityPet save",
  tlUnsupportedNoStorageBody: 'Saving is blocked (a private window or a browser setting). Allow it for this site, then reload the page.',

  // the question in the tab that IS in use (shown inside the app)
  tlHandoffTitle: 'Another tab wants to use ProductivityPet',
  tlHandoffBody: 'If you let it, this tab saves everything and goes back to the list of players. Then the other tab takes over.',
  tlHandoffUnfinished: 'These are not saved yet and will be lost:',
  tlHandoffLet: 'Let the other tab take over',
  tlHandoffKeep: 'Keep using this tab',
  tlHandoffSaving: 'Saving everything…',
  tlHandoffFailedTitle: "Couldn't save safely",
  tlHandoffFailedBody: "Some changes couldn't be saved, so this tab keeps control and nothing was lost.",
};
