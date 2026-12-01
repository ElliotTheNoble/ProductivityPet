# Professor Demo build (Family Mode on)

A separate, installable version of ProductivityPet for showing Family Mode (child profiles, the family picker, the Parent PIN, the Parent
Dashboard, household tasks, Paw Token rewards and Pet Safety) on a phone **without a laptop, Metro or any development tools**.

It is **not** the public app. Family Mode stays off in every normal build (`production`, `preview`, `development`). The long-term goal is to
offer Family Mode to everyone on Google Play, but that is a separate decision: see "Known limitations" below.

## What makes it a separate app

| | ProductivityPet (production) | ProductivityPet Dev | **ProductivityPet Demo** |
|---|---|---|---|
| EAS profile | `production` | `development` | `demo` (Android APK), `demo-ios` (TestFlight) |
| Android package | `com.elliotthenoble.productivitypet` | `….productivitypet.dev` | `….productivitypet.demo` |
| iOS bundle id | (none yet) | (none) | `….productivitypet.demo` |
| Family Mode | off, cannot be turned on | on with `npx expo start` + env var | **on** |
| Updates | as configured | dev client | **disabled** (a frozen snapshot) |
| URL scheme | `productivitypet` | `productivitypet` | `productivitypet-demo` |

A different package / bundle id means a different private storage area on the phone: the demo has **its own empty data** and can never read or
replace the real app's profiles, tasks, pets, journals or Paw Tokens, on your phone or the professor's. ProductivityPet has no server and no
account, so nothing is ever sent between phones.

## How Family Mode is switched on

`FAMILY_MODE_ENABLED` in `src/utils/dev-flags.ts`:

```
(__DEV__ || EXPO_PUBLIC_FAMILY_DEMO === '1') && EXPO_PUBLIC_FAMILY_MODE === '1'
```

- Development build: `__DEV__` is true; start Metro with `EXPO_PUBLIC_FAMILY_MODE=1` (unchanged from before).
- Demo build: the `demo` and `demo-ios` profiles in `eas.json` set **both** `EXPO_PUBLIC_FAMILY_MODE=1` and `EXPO_PUBLIC_FAMILY_DEMO=1`, which are written
  into the app when it is built.
- Either value alone does nothing in a release build. `production`, `preview` and `development` never set them
  (`tests/professor-demo-config.test.ts` fails if they ever do).
- The in-memory PIN preview used on the web stays development-only. On a phone the demo uses the phone's secure storage. On the **web** the demo uses a
  browser-storage Parent PIN, labelled demo-only (see "The web demo's Parent PIN" below).

## Settings the demo adds (only when `APP_VARIANT=demo`, see `app.config.js`)

- name "ProductivityPet Demo", its own Android package and iOS bundle id (both `com.elliotthenoble.productivitypet.demo`), its own URL scheme;
- Android `allowBackup: false`, so a restore cannot bring back app data without the Parent PIN secrets that live in the phone's secure store;
- Expo updates disabled;
- the `expo-local-authentication` plugin with the **Face ID text** (iPhone): Family Mode uses the phone's own security check after five wrong Parent
  PINs and to reach the PIN setup in a household that already has children. Without that text an iPhone with Face ID can fail at that step.

## How to build (not done yet; each needs your approval)

```
eas build -p android --profile demo        # an installable .apk (internal distribution)
eas build -p ios --profile demo-ios        # a store build for TestFlight
eas submit -p ios --profile demo-ios       # uploads it to App Store Connect / TestFlight
```

- **Android:** EAS creates a signing key for the new `.demo` package on the first build. The professor has to allow "install unknown apps" for her
  browser. The download link expires about 14 days after the build, so build close to the demo, or host the APK yourself (for example a GitHub Release).
- **iPhone:** needs an Apple Developer Program membership, an App Store Connect app record for `….productivitypet.demo`, and TestFlight (internal
  testers at once; external testers or a public link need Apple's short beta review). App Store Connect will ask the export-compliance questions on
  upload; they are not pre-answered in the config. iPhone has never been built or tested for this project, so expect first-run surprises.
- **One QR code for both:** a small static page with an "Android" and an "iPhone" button (or an automatic redirect by phone type); the QR code
  holds that page's address.

## Known limitations (tell the professor)

- **BUG-072 (open, a release blocker for a public Family Mode):** a child's profile that nobody opens keeps aging. Its pets can become sick, then critical
  24 hours later, and (in Classic Pet Safety) pass away 96 hours after sickness began, **with no phone reminder**, because alerts are only scheduled for the profile
  that is open, and the inactivity timer can return to the picker on its own. The anonymous family-care reminders exist but have only been tested over a
  stand-in phone. Gentle Pet Safety (the default for new children) never lets a pet pass away.
- **Real-device checks not complete:** FEATURE-088 / FEATURE-089 (Parent PIN, secure storage, device check) and the notification clean-up were tested on one Samsung
  development build. **iPhone has never run this app.**
- **The Parent PIN cannot be reset from outside the phone.** If the PIN and the recovery code are both lost the parent area stays locked; uninstalling the demo
  clears it. After five wrong PINs the phone's screen lock (or Face ID / fingerprint) is needed to continue, so a phone with no screen lock cannot go on.
- **Phones keep their own data:** nothing syncs, there is no cloud backup of the demo's data, and a lost phone or uninstall loses it.
- **Privacy:** `PRIVACY.md` says the app is not designed for children under 13 and collects nothing. Family Mode is about children, so that policy needs revising
  before any public release. For the demo, use made-up nicknames.
- **Other known Family Mode limits** are listed in `bugs.md` (BUG-074 profile-switch edge cases, BUG-080, BUG-081).
- **Not for the public:** do not post the demo link or APK widely. It is a demonstration build with Family Mode enabled before the checks above are done.

## What is deliberately unchanged

`production`, `preview` and `development` in `eas.json`; the Android package of the real app; the Dev app and your Samsung testing setup (it still needs Metro
and `EXPO_PUBLIC_FAMILY_MODE=1`); every saved-data format; all PIN, journal-privacy and notification rules.

## The download page (for the QR code)

`download/index.html` is a single self-contained page (no scripts or fonts from other sites) with an Android download button and an iPhone "Coming Soon"
section. It is **not part of the app**: nothing in `src/` refers to it. `tests/download-page.test.ts` checks it.

- **To publish a newer Android build:** edit only the `href` of the `Download for Android` link and the `android-build` label line (both clearly marked
  in the file). The page's address, and therefore the QR code, never changes.
- **When TestFlight exists:** replace the disabled iPhone button with a link to the TestFlight address you are given. Do not guess one.
- **Where it is served:** this repository already has GitHub Pages turned on (branch `main`, repository root), so a file at `download/index.html` on `main`
  is served at `https://elliotthenoble.github.io/ProductivityPet/download/` with no settings change. The same site already serves `README.md` and
  `PRIVACY.md`, so anything merged to `main` outside `download/` (for example `docs/`) becomes public too.
- **Android link lifetime:** an Expo internal build's file expires about 14 days after the build. The page address stays valid; the link on it must be
  replaced with a newer build before then (or the APK can be hosted as a GitHub Release, which does not expire).

## The web demo's Parent PIN (demo-only security)

A browser has no secure storage, so the playable web demo keeps its Parent PIN in the browser's own storage (`src/utils/parent-auth-web-demo.ts`). It is
switched on only by `WEB_DEMO_PIN` in `src/utils/dev-flags.ts` (Family Mode **and** `EXPO_PUBLIC_FAMILY_DEMO=1`, on the web); the phone apps, the development
preview and every normal build never use it.

- **Same PIN code, different storage.** It is the real PIN logic (scrypt record, one-time recovery code, five wrong PINs and then the recovery code, PIN setup
  in two steps, the same lock screen). Only where the records are kept differs: `@ProductivityPet:webDemoAuth:*` keys, next to the family data, so the browser-tab
  write fence covers them too.
- **Labelled where it is used.** One small, muted line, "Web demo PIN — not a secure parental control." (English and Spanish), shows beneath the Set up Parent
  PIN button on the Parent PIN card and on the PIN lock, setup, change and recovery screens. It is not shown in the phone apps.
- **What it does NOT protect against:** anyone who can open the browser's developer tools can read or change what is stored (including the PIN record and the guess
  counter). It only keeps a child out of the parent screens in everyday use.
- **Parent-only screens need the PIN, including by address.** `/parent`, `/dashboard`, `/parent-security` and `/welcome` are behind the Parent Gate, so typing or
  refreshing one of those addresses shows the lock, never the screen. A refresh always locks again (the open session is memory only). With children in the family
  but no PIN, nothing opens and a PIN cannot be created from a browser (that setup needs the phone-only device check).
- **Fails closed.** A record that cannot be read, a missing or damaged PIN record while the marker remains, or a failing write keep the area locked (or leave setup
  unfinished); nothing ever opens because storage misbehaved.
- **After five wrong PINs** a browser cannot offer the phone's screen-lock check, so the PIN tries stay stopped; the recovery code (never counted) is the way on.
  The on-screen wording mentions the phone's screen lock; that text is shared with the phone apps.
- **Cleared site data** removes the PIN, its marker and the family data together: the demo starts again, empty. If only the PIN record is removed, the parent area stays
  locked ("verifier missing") and no new PIN can be created: clear the site data to start again.
- **Each visitor is separate:** everything lives in that visitor's own browser storage; nothing is sent anywhere.

Tests: `tests/web-demo-pin.test.ts` (PIN logic on the browser backend) and `tests/web-demo-pin-ui.test.tsx` (the lock, the label, direct addresses).

## Onboarding in the demo

The first-run welcome flow (Family Mode on only; with it off the flow is just the language choice) is: language, then "Who is this for?", then (Parent / Guardian only) a local parent profile.

- **No Skip button.** Nobody can bypass onboarding; Continue goes on. Players who already finished (or skipped, in an earlier version) are never sent back: only a
  status of `pending` opens the welcome flow.
- **Adult** (formerly "Independent User (16+)"; Spanish "Adulto"): selectable. It finishes onboarding as an independent user and opens the app. It creates NO parent
  profile, Parent PIN, household or children, and the regular features (pets, tasks, rooms, shop, stats, mini-games) work as always. Only a display label changed; no
  age rule exists in the code to change.
- **Parent / Guardian** works as before. **Child** still shows "Coming soon" and creates nothing (it needs a secure family-joining flow).
- **Set Up Family Mode later:** on Pet Care & Alerts the Family card has a **Set Up Family Mode** button. It goes straight to the parent-profile step. Only the onboarding
  record changes (`startFamilySetup` in `src/utils/onboarding.ts`): pets, tasks, Paw Tokens, shop items and journals are untouched and no child is created. Finishing the
  profile opens the Parent Dashboard, where **Set up Parent PIN** creates the PIN; adding children needs the PIN. Back from the profile step returns to "Who is this for?",
  where Adult finishes onboarding again, so nobody is trapped in the family setup.
- **What changes once Family Mode is on and a child is added:** the profile picker appears at start-up, and the adult's own pets ("Main") then open only with the Parent PIN.
  This is the existing Family Mode behavior, not something new.

Tests: `tests/adult-onboarding.test.tsx`.

## My Space | Family (the parent's own profile)

In a family, the parent's own profile ("Main", now called **My Space**; Spanish **Mi espacio**) has two halves on ONE set of saved data. No second profile is created
and nothing is copied or migrated.

- **My Space:** the adult's own game: pets, tasks, rooms, shop, journal, stats, mini-games. **Family:** the Parent Dashboard, Family Settings, children, task assignments,
  approvals and rewards.
- **The switch:** a "My Space | Family" control in the header of both halves (`src/components/space-switch.tsx`). It shows only inside the parent's own profile and only once
  Family Mode has been set up (a parent profile or a child exists), so an adult who never turned it on sees nothing new. Leaving My Space for Family asks first if something
  unfinished and unsaved would be lost. Main still OPENS on Family when children exist; an adult with no children opens on My Space and uses the switch to reach Family setup.
- **Only one half is mounted at a time** (`src/components/shell-chooser.tsx`), so the game's timers, health alerts and Pawadise checks run only while My Space shows and are
  cleaned up when Family shows. The choice is memory only and is cleared whenever a profile is chosen or left (`src/utils/main-view.ts`).
- **Parent PIN:** reaching Main in a family still needs the PIN at the picker. Switching halves does not ask again: the parent session that PIN opened covers both. Playing keeps
  that session alive (up to its 30-minute limit). When it ends (5 minutes idle, 30 minutes total, or the app leaving the foreground) the whole profile is left for the picker and
  the PIN is needed again: neither half stays open (`IdleGuard`, `IdleController.expireNow`). If leaving fails, the dialog can only try again.
- **One-time pet grace (Option A):** while Main was dashboard-only, its pets kept aging by the clock and Main plays by the original Classic rules. The FIRST time My Space opens in a
  family, `src/utils/main-grace.ts` records "now" once (`@ProductivityPet:mainGrace`), before the game mounts. From then on Main's pets cannot pass away before 72 hours after that
  moment (the same "not before" rule `classicSince` gives a child switched to Classic). It never changes a pet's age, needs or saved state, never revives a pet that already passed
  away, and is written at most once, so switching views or restarting never extends it. If the record cannot be read or written it is still applied for that run. Children's
  Gentle / Classic settings are untouched.
- **Existing adults and families:** nothing to migrate. Their hidden Main data simply becomes reachable. Adults with no children never get a grace record.

Tests: `tests/my-space.test.tsx`.

## Exporting the playable web demo

```
npm run build:web-demo -- <a new or empty folder outside the project>
```

- **`APP_VARIANT=demo` makes it a single-page app** (`web.output` is `"single"` for the demo variant in `app.config.js`; every other configuration keeps `"static"`).
  The static export pre-rendered the web-tab gate in Node, where there is no browser, and baked "This browser can't keep to one tab" into every page's HTML. The
  browser's first render is a different screen, so React reported hydration error #418, and a visitor could briefly see that false message before the script loaded.
  A single-page export is one small `index.html` with no pre-rendered app markup, so nothing can disagree with what the browser draws first.
- **Hosting needs an SPA fallback:** every address without a file extension (a refresh on `/parent`, a shared deep link) must be answered with `index.html`; the app's router
  then shows the right screen (parent-only addresses land on the picker and need the PIN). On GitHub Pages that means copying `index.html` to `404.html` in the published
  folder. A missing file WITH an extension should stay a real 404.
- **Known harness notes (not app bugs):** an automated click must land on the button itself (a wide wrapper with the same text is not the button), and a path longer than
  260 characters on Windows can make a static file server return the wrong file for an icon font (this looked like a Shop "NetworkError"; it does not happen with a short folder name).

## Publishing the playable web demo (GitHub Pages): what is prepared, what is not done

Address: **https://elliotthenoble.github.io/ProductivityPet-web/** (a separate repository, `ProductivityPet-web`, that holds ONLY the built site). Nothing below has
been published: the repository does not exist yet.

- **`npm run build:web-demo -- <folder>`** (`scripts/build-web-demo.js`) exports with `APP_VARIANT=demo-web`, then prepares and checks the folder. It refuses a folder inside the
  project or one that already has files, and it never uses git.
  - **`demo-web`** is the `demo` configuration plus `experiments.baseUrl: "/ProductivityPet-web"` (GitHub Pages serves a project site under its repository name). It is a variant
    of its own so the `demo` variant, which the Android and iPhone demo profiles in `eas.json` use, has no sub-path. Production, preview, development and the plain configuration are untouched.
  - **`.nojekyll`** (empty): without it GitHub's Jekyll step ignores every folder that starts with an underscore, including the app's `_expo` folder, and the app would not load.
  - **`404.html`** (the same page as `index.html`): GitHub answers an unknown address under the site with it, so a refresh or a shared link such as `/ProductivityPet-web/parent` still
    opens the app (the status of that response is 404; browsers do not mind). Parent-only addresses then land on the picker and need the Parent PIN.
  - **`noindex`** meta tag: keeps the page out of search engines (a project site cannot have its own `robots.txt`).
  - **Nothing is left out:** the check proves that every image and font the bundle names is in the folder (about 114 files) and that all 19 icon fonts are there. They live in a folder named
    `node_modules`, which version-control tools and `.gitignore` templates like to skip: when the folder is committed, add it with `git add -A -f`, and never put a `.gitignore` in it
    (the check refuses one).
- **Size:** about 136 MB in 148 files; the largest file is 3.7 MB. A visitor downloads only what a screen needs.
- **Tested locally under `/ProductivityPet-web/`** with a stand-in that behaves like GitHub Pages (sub-path only, case-sensitive file names, `404.html` with a real 404 status): welcome,
  Parent PIN setup, My Space | Family, child profiles, task assignment and approval, Paw Tokens, rooms, shop, stats, mini-games, hard reloads and deep links. No console errors, no failed
  requests (the only 404 statuses are the deep-link page loads themselves), every image and font loaded, no sideways overflow.
- **Known remaining issue:** an address inside the site that matches no screen (a typo, an old link) shows Expo's developer-style "Unmatched Route / Sitemap" page instead of something friendly.
- **Not done:** creating the repository, pushing, turning Pages on, the "Play Online" button on the landing page.

## Final showcase release record (2026-11-30)

| Item | Value |
|---|---|
| Showcase source commit | `professor-demo` **51b8ff5** (feat: finalize multi-species accessories and tutorial improvements). `main` holds only the download page (`download/index.html`, commit 1963a7e); no application code is on `main`. |
| Device synchronization | Not included. It lives only on `feature/device-sync` (7584d0f) and is paused. |
| Playable web demo | ProductivityPet-web `main` commit **00d4173** (built from 51b8ff5; bundle `entry-686d3d1c...js`). Live: https://elliotthenoble.github.io/ProductivityPet-web/ |
| Web rollback | The previous deployment is ProductivityPet-web commit **10559fe** (bundle `entry-2522b918...js`); revert 00d4173 to return to it. Older bundles are kept on purpose: keep them until about 2026-12-20, then review. |
| Android APK | EAS free-tier build `9d87cd2b-b05c-4f3d-ac29-32cc5a749c62` (profile `demo`, commit 51b8ff5), package `com.elliotthenoble.productivitypet.demo`, versionName 1.0.0, **versionCode 8**, 421,899,978 bytes (about 422 MB), SHA-256 `243c970efcd1f7c6f523be69b67e506c538486c7f805e501b76bdb9c1912f403`. Signed with the existing EAS-managed key (certificate SHA-256 `47fdf63ae234dd5b240b49fbab3abad2add1fb6e0aacbe593f085d583a65490c`, identical to the previous build). |
| APK download | GitHub release `demo-v1.0.0` on ElliotTheNoble/ProductivityPet, asset `ProductivityPet-Demo-v1.0.0.apk` (the permanent link on the download page) plus its `.sha256` file. |
| APK rollback | Release `demo-v1.0.0-build4-rollback` (pre-release), asset `ProductivityPet-Demo-v1.0.0-build4.apk` (versionCode 4, built from 55f677b). Builds 5 and 6 exist on EAS but were never published. To roll back, upload that file over the public asset (same file name). |
| Landing page / QR | Address unchanged: https://elliotthenoble.github.io/ProductivityPet/download/ . Label now reads: v1.0.1 (build 9) · November 30, 2026 · about 422 MB (`main` commit 2f93f21). |

### Android APK build 9 (version 1.0.1), PUBLISHED 2026-11-30

- EAS free-tier build `3028f0a3-760a-4166-8b8d-abc905be4295` (profile `demo`, source commit `ce00c97`, the version bump on top of the tab-switching work `619f37c`), package `com.elliotthenoble.productivitypet.demo`, versionName 1.0.1, **versionCode 9**, 421,903,286 bytes, SHA-256 `d5ca10a88edf044c000c369d290923274f60f75e369159f5427da6dc2e004b26`. Same managed signing certificate as build 8 (SHA-256 `47fdf63ae234dd5b240b49fbab3abad2add1fb6e0aacbe593f085d583a65490c`). Local copy: `Documents\ProductivityPet-Builds\ProductivityPet-Demo-v1.0.1-build9.apk`.
- **Published:** the public asset `ProductivityPet-Demo-v1.0.0.apk` of release `demo-v1.0.0` (same URL, so the QR code is unchanged) is now build 9; the release title, notes and `.sha256` file say v1.0.1 (Build 9). The public file was downloaded and its SHA-256 matched. Rollback: pre-release `demo-v1.0.0-build8-rollback` (asset `ProductivityPet-Demo-v1.0.0-build8.apk`, versionCode 8). The landing page label was updated by `main` commit 2f93f21 (an earlier commit, fee9623, also changed line endings of 95 files by mistake; 2f93f21 restores them, so `main` differs from 1963a7e only by the one label line).
- What it adds over build 8: the adoption-dialog keyboard fix (31b9f14). The tab-switching work is web-only.
- **Rollback:** build 8 (versionCode 8, SHA-256 `243c970e...f403`) is kept as `Documents\ProductivityPet-Builds\ProductivityPet-Demo-v1.0.0-build8.apk` and as a rollback pre-release. Android refuses to install a lower versionCode over a higher one, so going back means uninstalling the app first (its data is lost).
- **Physical Android testing is PENDING.** Build 9 was released at the owner's request without a Samsung test: the in-place update over build 8, the Parent PIN and saved data after the update, and the keyboard check (first-pet name step, chooser name field, confirm and rename dialogs) have not been done on a real device.

### Bathroom buttons on a phone (2026-12-01) and a known test timeout

- On a portrait phone the Soap, Shower Hose and Blow Dryer buttons are 135 px lower (165 px under 600 px of window height), so they no longer sit on Back to Rooms and the task counter. Desktop and landscape are unchanged. Checked in headless Chrome at 320x568, 360x640, 360x740, 390x844, 412x915 and 1280x900.
- **Known Jest timeouts (not investigated):** `tests/room-controls-and-guide.test.tsx` currently times out (22 of 46 tests, the 20 s limit) on the development PC; the same 22 fail with this change stashed, and it passed in about 117 s earlier the same day. In a full run, 8 heavy rendering suites (`android-corrections`, `child-appointments`, `first-pet-ui`, `large-desktop-header`, `mood-by-date`, `pet-rename-permission`, `pet-rename-persistence`, `room-controls-and-guide`) can time out under load; 7 of them pass when re-run together.

### Recurring tasks, appointments and birthdays (Family Mode, 2026-12-01, not yet deployed)

- **Recurring tasks:** the parent's Add a Task card has a Repeat row (One time, Daily, Weekly, Monthly, Custom days) and an optional end date. A recurring task is a rule (`child.recurring`); each day it comes due one ordinary household task is made from it (id `occ-<series>-<date>`, so never twice), so approval, rewards and duplicate protection are the existing ones. Weekly = the start date's weekday; Monthly = the same day of the month (the last day of a shorter month). An unfinished occurrence becomes **missed** (kept as history) when the next one comes due; a task waiting for a parent, approved or completed is never touched. Parents can edit (future days only), pause, resume and stop for good (the made tasks stay). Occurrences are made by `useRecurringSync` (app start, midnight, foreground, changes); at most 31 days are caught up.
- **Appointments and birthdays:** the Add card's Task / Appointment / Birthday switch. Appointment: title, date, time, location, notes, reminder; birthday: name, date, notes, reminder, repeats every year. The parent picks which children can see each one (`household.events`). The child sees them in **Upcoming events** at the top of the Tasks tab (the reminder lights up in-app only). They are not tasks: no completion, no tokens, no effect on task counts.
- **Saved data:** all new fields are optional (`recurring` on a child, `events` on the household, `seriesId` / `occurrenceDate` / status `missed` on a task); older data loads unchanged.
- Date and time are typed (YYYY-MM-DD, HH:MM) with validation, like the personal Tasks tab. Tests: `tests/recurring-tasks.test.ts`, `tests/recurring-dashboard-ui.test.tsx`.
- Pet Puzzle and Paw Patterns (two new mini-games) are NOT built yet.

**Still pending (not done):** physical Android testing (including installing the new build over an older one), full APK signature validation with Android's own tools (only the signing certificate and file hash were compared), and the Samsung keyboard check (first-pet name step, chooser name field, confirm and rename dialogs). Google Play has not been used.

## Opening the demo in a second tab ("Switch to this tab")

Only one browser tab may use the family data at a time (an exclusive Web Lock held by the owning tab; see `src/utils/web-tab-lock.ts`). A second tab, for example one opened by scanning the QR code while the demo is already open, shows **"ProductivityPet is open in another tab"** with one button, **Switch to this tab**. Pressing it never needs an answer in the old tab:

1. The old tab is told. If it answers, it saves everything through the app's normal safe leave, stops writing and lets go; the new tab refreshes and owns the lock (about 3 seconds). A tab that is busy saving is given up to 30 seconds and is never taken from while it works.
2. If the old tab cannot save, it keeps control (nothing is lost) and the new tab offers **Try again** or **Switch anyway** (told what that risks).
3. If the old tab gives no sign of life for about 6 seconds (frozen, suspended, hung, or a browser without BroadcastChannel), the new tab shows "The other tab isn't responding: your previously saved progress is safe, but any unsaved changes in the other tab may be lost" with **Try again** and **Switch anyway**. Nothing is taken until the person chooses Switch anyway, which uses the browser's own atomic lock takeover. A normal, answered transfer never asks for a confirmation. A stale-write fence (an epoch number in `localStorage` under `productivitypet-tab-epoch`, bumped by whichever tab takes the lock) makes sure the old tab can never write afterwards, even if it wakes up before it hears the news.
3a. **Durability marker (no waiting for a hidden tab).** The owning tab keeps one small key, `productivitypet-tab-status`, up to date: whether it is hidden, whether anything is still unsaved (tracked writes, failed saves, state changes not yet handed to storage) and whether unfinished work is held in memory (a task being written, a game round, a bath, a journal entry). It is marked dirty BEFORE a change happens and clean only when everything is saved. If the old tab is silent for about 1.5 seconds and the marker is from the current owner, hidden, clean and unchanged on a second read, the new tab takes over automatically without any warning. Anything else (no marker, a failed save, unfinished work, a visible tab, an older build) keeps the warning from step 3. Stale tabs cannot write the marker or saved data (fencing epoch). The marker is advisory; no draft is saved, so an unfinished edit in a hidden tab is still lost, which is why it triggers the warning.
4. A closed or crashed old tab simply frees the lock; the same button refreshes the new tab into ownership.

The old tab then shows "ProductivityPet moved to another tab" with the same button to switch back. Nothing is stored beyond the epoch number, and no saved-data key or format changed.
