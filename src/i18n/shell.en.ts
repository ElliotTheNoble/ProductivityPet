// English strings for the app shell: navigation, the pet selector, shared dialogs and shared words.
// Keys ending in _one / _other are plural forms (see tn() in index.ts).
export const shellEn = {
  // navigation (header)
  navHome: 'Home',
  navTasks: 'Tasks',
  navRooms: 'Rooms',
  navShop: 'Shop',
  navStats: 'Stats',
  navAlerts: 'Pet Care & Alerts',
  brandTagline: 'Small steps. A happier you.',

  // shared words / dialogs
  pleaseWait: 'Please wait…',
  backToStats: '← Back to Stats',

  // pet names and health words
  petLabelKitty: 'Kitty {n}',
  petLabelShiba: 'Shiba {n}',
  petLabelTurtle: 'Turtle {n}',
  petLabelPanda: 'Panda {n}',
  petLabelRat: 'Rat {n}',
  petLabelDuck: 'Duck {n}',
  speciesNameCat: 'Kitty',
  speciesNameShiba: 'Shiba Inu',
  speciesNameTurtle: 'Turtle',
  speciesNamePanda: 'Panda',
  speciesNameRat: 'Rat',
  speciesNameDuck: 'Duck',
  speciesPickTitle: 'Choose your new pet',
  speciesPickHelp: 'Pick the animal for your new egg. All of them grow the same way.',
  speciesPickLabel: 'Adopt a {species} egg',
  stateHealthy: 'healthy',
  stateSick: 'sick',
  stateCritical: 'critical',
  stateDeceased: 'deceased',
  petChipLabel: '{name}, {state}',

  // pet selector: adopting an egg
  adoptEgg: '＋ Adopt an egg',
  adoptEggLabel: 'Adopt a new egg',
  adoptTitle: 'Adopt a new egg?',
  adoptConfirm: 'Adopt',
  adoptBody:
    'A new egg will join your family. Your other pets, tasks, tokens and history stay exactly as they are. You can care for up to {max} living pets at once ({count} now).',
  adoptLimit: 'You already have {max} living pets.',
  adoptBusy: 'Adoption is already in progress.',
  adoptFail: "Couldn't save the new egg on this device. Nothing was changed — please try again.",

  // naming a pet (adoption dialog and Pet Album rename)
  petNameLabel: 'Name (optional)',
  petNamePlaceholder: 'Give your pet a name',
  petNameHelp: 'Up to {max} letters, numbers, spaces, hyphens or apostrophes. You can leave it blank.',
  petNameCount: '{n}/{max}',
  petNameTooLong: 'That name is too long. Please use {max} characters or fewer.',
  petNameCharacters: 'Please use only letters, numbers, spaces, hyphens and apostrophes.',
  petNameNeedsLetter: 'Please include at least one letter or number.',
  petNameLongNumber: 'Please use fewer digits in a row.',
  petNameWord: "Let's pick a different name.",
  adoptNameInvalid: 'Please choose a different name for your new pet.',
  renamePetButton: '✏️ Rename Pet',
  renamePetA11y: 'Rename {name}',
  renamePetTitle: 'Rename {name}',
  renamePetHelp: 'Leave it blank to go back to the usual name, such as "{example}".',
  renamePetSave: 'Save name',
  renamePetFail: "Couldn't save the new name on this device. Nothing was changed — please try again.",
  renamePetOff: 'Your parent has turned off renaming.',
  renamePetUnknown: "Renaming isn't available right now.",
  renamePetBusy: 'This pet is already being renamed.',
  renamePetGone: "We couldn't find that pet any more.",

  // choosing the first pet (a brand-new profile, once)
  firstPetTitle: 'Choose your first pet',
  firstPetHint: 'Swipe or use the arrows to meet all six pets, then choose the one you would like to care for.',
  firstPetPrev: 'Previous pet',
  firstPetNext: 'Next pet',
  firstPetChoose: 'Choose {species}',
  firstPetPosition: 'Pet {n} of {total}: {species}',
  firstPetNameTitle: 'Name your {species}',
  firstPetNameHelp: 'Every pet starts as an egg. Give yours a name, or leave it blank to use the usual name.',
  firstPetBack: 'Back',
  firstPetContinue: 'Continue',
  firstPetFail: "Couldn't save your choice on this device. Nothing was changed — please try again.",
  firstPetBusy: 'Your choice is already being saved.',

  // language picker (Pet Care & Alerts page)
  languagePickerHelp: 'Choose the language for the app. It changes right away and is remembered.',
};
