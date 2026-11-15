import AsyncStorage from '@react-native-async-storage/async-storage';

import { MARKER_KEY, type AuthBackend } from '@/utils/parent-auth-backend';

// The Parent PIN backend of the PROFESSOR DEMO ON THE WEB (see WEB_DEMO_PIN in @/utils/dev-flags.ts). A browser has no secure storage, so the
// PIN record (a scrypt verifier, never the PIN) and the guess counter are kept in the browser's own storage, in this visitor's browser only.
//
// What this is, and is not
//  - DEMO-ONLY SECURITY. Anyone who can open this browser's developer tools can read or change what is stored here, so it only keeps a child out
//    of the parent screens in the normal way of using the app. It is NOT a secure parental control, and every screen that shows it says so.
//  - The same PIN rules as the phone apps: the same scrypt record, the same recovery code, the same five-tries limit (it uses the same code in
//    @/utils/parent-pin.ts and @/utils/parent-gate.ts; only WHERE the records are kept differs).
//  - Every key starts with '@ProductivityPet:', so the browser-tab write fence (see family-tab.ts) protects them like the family data: a
//    tab that does not own the family storage cannot change them.
//  - Fails closed. A read that fails is "could not read" (never "no PIN"), and a write that fails is reported as failed, so nothing is ever
//    half set up and nothing opens because storage misbehaved. If the secret goes missing while the marker is still there, the parent area
//    stays LOCKED ('verifier-missing'); it never opens.
//  - Clearing the browser's site data removes the secret, the marker and the family data together: the demo starts again, empty.
//  - It never reads, writes or looks at the family data itself.
export const WEB_DEMO_SECRET_PREFIX = '@ProductivityPet:webDemoAuth:';

export function createWebDemoBackend(): AuthBackend {
  const slot = (key: string) => `${WEB_DEMO_SECRET_PREFIX}${key}`;
  return {
    name: 'web-demo',
    async secureAvailable() {
      try {
        await AsyncStorage.getItem(slot('probe'));
        return true;
      } catch {
        return false;
      }
    },
    async secureRead(key) {
      try {
        return { ok: true, value: await AsyncStorage.getItem(slot(key)) };
      } catch {
        return { ok: false };
      }
    },
    async secureWrite(key, value) {
      try {
        await AsyncStorage.setItem(slot(key), value);
        return true;
      } catch {
        return false;
      }
    },
    markerRead: () => AsyncStorage.getItem(MARKER_KEY),
    async markerWrite(value) {
      try {
        await AsyncStorage.setItem(MARKER_KEY, value);
        return true;
      } catch {
        return false;
      }
    },
  };
}
