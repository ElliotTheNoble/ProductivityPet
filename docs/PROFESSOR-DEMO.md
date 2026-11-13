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
- The in-memory PIN preview used on the web stays development-only; the demo is a phone app and uses the phone's secure storage.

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
