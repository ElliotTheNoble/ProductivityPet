// The Professor Demo's browser Parent PIN (src/utils/parent-auth-web-demo.ts): the real PIN code (scrypt verifier, recovery code, five-tries
// limit) running on a backend that keeps its records in the browser's storage, for the web demo ONLY. The phone apps keep their native secure
// storage, exactly as before. See docs/PROFESSOR-DEMO.md.
import { T0, freezeClock, loadApp, resetSecure, secureTest, unfreezeClock, type App } from './helpers';

// Cheap scrypt settings keep the suite fast (the real settings are exercised in pin-crypto-real.test.ts).
jest.mock('@/utils/kdf-params', () => ({ DEFAULT_KDF: { alg: 'scrypt', N: 1024, r: 8, p: 1, dkLen: 32 } }));
// A browser has no phone screen lock: the check is "unsupported" there, which is what the real module answers on the web.
jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: jest.fn(async () => 0),
  authenticateAsync: jest.fn(async () => ({ success: false, error: 'not_available' })),
}));

// Family Mode is on for these tests (the parent-only actions check it; without it nothing is checked, as for every normal user).
jest.mock('@/utils/dev-flags', () => ({ ...jest.requireActual('@/utils/dev-flags'), FAMILY_MODE_ENABLED: true, GAMEPLAY_CHEATS_ALLOWED: false }));

const P = '@ProductivityPet:';
const MARKER = `${P}parentAuth`;
const SECRET = `${P}webDemoAuth:pp.parentAuth.v1`;
const COUNTER = `${P}webDemoAuth:pp.parentAuth.attempts.v1`;
const PIN = '2468';
const OTHER = '1357';
const NEW_PIN = '8642';

beforeEach(() => {
  resetSecure();
  freezeClock(T0);
});
afterEach(() => unfreezeClock());

const WEB_DEMO = { enabled: true, platformOS: 'web', webDemo: true } as const;

// A fresh "browser tab" (new module copies) on the storage a previous one left, or an empty one.
async function openTab(storage?: Map<string, string>, seed?: Record<string, unknown>): Promise<App> {
  const app = await loadApp(seed, storage);
  expect(app.pin.startParentAuth(WEB_DEMO)).toBe(true);
  return app;
}

async function setUp(app: App, pin = PIN): Promise<string> {
  const begun = await app.pin.beginPinSetup(pin);
  if (!begun.ok) throw new Error('begin failed: ' + begun.reason);
  const done = await app.pin.confirmPinSetup(pin, begun.recoveryCode);
  if (!done.ok) throw new Error('confirm failed: ' + done.reason);
  return begun.recoveryCode;
}

const CHILD = { id: 'c1', nickname: 'Sam' };
const householdWithChild = {
  [`${P}household`]: { version: 1, parent: { id: 'p1', nickname: 'Pat' }, children: [{ id: 'abcdefgh', nickname: CHILD.nickname, createdAt: '2026-03-10T15:00:00.000Z' }] },
};

describe('who can use the browser PIN: only the Professor Demo on the web (the flag itself is tested in professor-demo-config.test.ts)', () => {
  test('on the web it registers the browser backend; with neither the demo nor the preview it registers nothing (and a build without Family Mode registers nothing at all)', async () => {
    const app = await loadApp();
    const backend = require('@/utils/parent-auth-backend') as typeof import('@/utils/parent-auth-backend');
    expect(app.pin.startParentAuth({ enabled: false, platformOS: 'web', webDemo: true })).toBe(false);
    expect(app.gate.hasPinVerifier()).toBe(false);
    expect(app.pin.startParentAuth({ enabled: true, platformOS: 'web', webDemo: false, devPreview: false })).toBe(false);
    expect(app.gate.hasPinVerifier()).toBe(false);
    expect(app.pin.startParentAuth(WEB_DEMO)).toBe(true);
    expect(app.gate.hasPinVerifier()).toBe(true);
    expect(backend.getAuthBackend().name).toBe('web-demo');
    expect(backend.isWebDemoAuth()).toBe(true);
    expect(backend.isDevAuthPreview()).toBe(false);
  });

  test('the in-memory development preview is unchanged and still chosen when the demo is not on', async () => {
    const app = await loadApp();
    const backend = require('@/utils/parent-auth-backend') as typeof import('@/utils/parent-auth-backend');
    expect(app.pin.startParentAuth({ enabled: true, platformOS: 'web', webDemo: false, devPreview: true })).toBe(true);
    expect(backend.getAuthBackend().name).toBe('dev-preview');
    expect(backend.isWebDemoAuth()).toBe(false);
  });

  test('the phone apps never use it, even if the demo value is passed: they keep native secure storage', async () => {
    const app = await loadApp();
    const backend = require('@/utils/parent-auth-backend') as typeof import('@/utils/parent-auth-backend');
    expect(app.pin.startParentAuth({ enabled: true, platformOS: 'android', webDemo: true })).toBe(true);
    expect(backend.getAuthBackend().name).toBe('native');
    await setUp(app);
    expect([...secureTest().map.keys()].sort()).toEqual(['pp.parentAuth.attempts.v1', 'pp.parentAuth.v1']); // in the native store
    expect([...(await app.dump()).keys()].some((k) => k.includes('webDemoAuth'))).toBe(false); // and nothing in browser-style storage
  });
});

describe('creating the PIN and its recovery code', () => {
  test('setup works end to end in browser storage: a recovery code is shown once, then the PIN and the code confirm it, and the parent area opens for that first setup', async () => {
    const app = await openTab();
    expect((await app.pin.getAuthState()).kind).toBe('none');
    const code = await setUp(app);
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
    expect((await app.pin.getAuthState()).kind).toBe('ready');
    expect(await app.pin.getRecoveryStatus()).toBe('confirmed');
    expect((await app.gate.getParentAccess()).state).toBe('unlocked'); // finishing the first setup opens it (as on the phone)
  });

  test('nothing readable is stored: no PIN, no recovery code, only the scrypt records, all under the protected family prefix, and native secure storage is never touched', async () => {
    const app = await openTab();
    const code = await setUp(app);
    const stored = await app.dump();
    expect(stored.has(SECRET)).toBe(true);
    expect(stored.has(MARKER)).toBe(true);
    const all = [...stored.values()].join('\n');
    expect(all).not.toContain(PIN);
    expect(all).not.toContain(code);
    expect(all).not.toContain(code.replace('-', ''));
    for (const key of stored.keys()) if (key.includes('webDemoAuth')) expect(key.startsWith(P)).toBe(true);
    expect(secureTest().map.size).toBe(0);
    expect(secureTest().sets).toEqual([]);
  });

  test('an unfinished setup (closed before confirming) protects nothing and starts again; a wrong PIN or code at the confirm step does not finish it', async () => {
    const app = await openTab();
    const begun = await app.pin.beginPinSetup(PIN);
    if (!begun.ok) throw new Error('begin');
    expect((await app.gate.getParentAccess()).state).toBe('unprotected');
    expect(await app.pin.confirmPinSetup(OTHER, begun.recoveryCode)).toEqual({ ok: false, reason: 'wrong' });
    expect(await app.pin.confirmPinSetup(PIN, 'AAAAA-AAAAA')).toEqual({ ok: false, reason: 'wrong' });
    expect((await app.pin.getAuthState()).kind).toBe('none');
    const reopened = await openTab(await app.dump());
    expect((await reopened.gate.getParentAccess()).state).toBe('unprotected');
    const again = await reopened.pin.beginPinSetup(PIN);
    expect(again.ok).toBe(true);
  });

  test('a second PIN cannot be created over an existing one', async () => {
    const app = await openTab();
    await setUp(app);
    expect(await app.pin.beginPinSetup(NEW_PIN)).toEqual({ ok: false, reason: 'already-configured' });
  });
});

describe('checking the PIN, wrong tries and recovery', () => {
  async function lockedWithPin() {
    const app = await openTab();
    const code = await setUp(app);
    app.gate.lockParentArea();
    return { app, code };
  }

  test('the right PIN opens the parent area, a wrong one does not and counts down the tries', async () => {
    const { app } = await lockedWithPin();
    expect((await app.gate.getParentAccess()).state).toBe('locked');
    expect(await app.gate.unlockParentArea(OTHER)).toEqual({ ok: false, reason: 'wrong', triesLeft: 4 });
    expect(await app.gate.unlockParentArea('9999')).toEqual({ ok: false, reason: 'wrong', triesLeft: 3 });
    expect((await app.gate.getParentAccess()).state).toBe('locked');
    expect(await app.gate.unlockParentArea(PIN)).toEqual({ ok: true });
    expect((await app.gate.getParentAccess()).state).toBe('unlocked');
  });

  test('five wrong PINs in a row stop further tries, even a correct PIN; the count is kept in browser storage and survives a reload', async () => {
    const { app } = await lockedWithPin();
    for (let i = 0; i < 5; i++) expect((await app.gate.unlockParentArea(OTHER)).ok).toBe(false);
    expect(await app.gate.unlockParentArea(PIN)).toEqual({ ok: false, reason: 'device-check' });
    expect((await app.gate.getParentAccess()).state).toBe('locked');
    expect(JSON.parse((await app.dump()).get(COUNTER)!).failures).toBe(5);
    const reloaded = await openTab(await app.dump());
    expect(await reloaded.gate.getParentAccess()).toEqual({ state: 'locked', deviceCheck: true });
    expect(await reloaded.gate.unlockParentArea(PIN)).toEqual({ ok: false, reason: 'device-check' });
  });

  test('a browser has no screen-lock check: after five wrong PINs the check says there is no device lock and never lets the tries go on, so the recovery code is the way on', async () => {
    const { app, code } = await lockedWithPin();
    for (let i = 0; i < 5; i++) await app.gate.unlockParentArea(OTHER);
    const gate = require('@/utils/parent-gate') as typeof import('@/utils/parent-gate');
    expect(await gate.passDeviceCheck('check', 'cancel')).toBe('no-device-lock');
    expect(await app.gate.unlockParentArea(PIN)).toEqual({ ok: false, reason: 'device-check' });
    const recovered = await app.pin.recoverWithCode(code, NEW_PIN);
    expect(recovered.ok).toBe(true);
    expect(await app.gate.unlockParentArea(NEW_PIN)).toEqual({ ok: true }); // the recovery sets a new PIN and resets the count
  });

  test('recovery: the recovery code replaces the PIN, the old PIN stops working, the area is NOT opened by the recovery itself, and the new code must be confirmed', async () => {
    const { app, code } = await lockedWithPin();
    const result = await app.pin.recoverWithCode(code, NEW_PIN);
    if (!result.ok) throw new Error('recovery failed');
    expect((await app.gate.getParentAccess()).state).toBe('locked');
    expect(await app.gate.unlockParentArea(PIN)).toEqual({ ok: false, reason: 'wrong', triesLeft: 4 });
    expect(await app.gate.unlockParentArea(NEW_PIN)).toEqual({ ok: true });
    expect(await app.pin.getRecoveryStatus()).toBe('unconfirmed');
    expect((await app.pin.recoverWithCode(code, '1111')).ok).toBe(false); // the old code died with the old record
  });

  test('a wrong recovery code changes nothing', async () => {
    const { app } = await lockedWithPin();
    expect((await app.pin.recoverWithCode('AAAAA-AAAAA', NEW_PIN)).ok).toBe(false);
    expect(await app.gate.unlockParentArea(PIN)).toEqual({ ok: true });
  });
});

describe('browser refreshes, direct navigation and cleared storage never open the parent area', () => {
  test('a refresh always starts locked, because the open session is memory only; the PIN is still there and unlocks again', async () => {
    const { app } = await (async () => {
      const a = await openTab();
      await setUp(a);
      return { app: a };
    })();
    expect((await app.gate.getParentAccess()).state).toBe('unlocked');
    const refreshed = await openTab(await app.dump());
    expect((await refreshed.gate.getParentAccess()).state).toBe('locked');
    expect(await refreshed.pin.getRecoveryStatus()).toBe('confirmed');
    expect(await refreshed.gate.unlockParentArea(PIN)).toEqual({ ok: true });
  });

  test('a parent action (adding a child, any parent-only change) is refused while locked, and after a refresh', async () => {
    const dashboard = await openTab();
    await setUp(dashboard);
    const refreshed = await openTab(await dashboard.dump());
    const session = require('@/utils/parent-session') as typeof import('@/utils/parent-session');
    expect(await session.checkParentAction('children')).toEqual({ ok: false, reason: 'locked' });
    expect(await session.checkParentAction('parent')).toEqual({ ok: false, reason: 'locked' });
    await refreshed.gate.unlockParentArea(PIN);
    expect(await session.checkParentAction('children')).toEqual({ ok: true });
  });

  test('with no PIN yet, adding a child is refused ("a parent PIN has to be set up first") and nothing is created', async () => {
    const app = await openTab();
    const session = require('@/utils/parent-session') as typeof import('@/utils/parent-session');
    expect(await session.checkParentAction('children')).toEqual({ ok: false, reason: 'pin-required' });
    expect((await app.gate.getParentAccess()).state).toBe('unprotected');
  });

  test('cleared storage removes the PIN, the marker and the family data TOGETHER: the demo starts again, empty, with a fresh PIN setup', async () => {
    const app = await openTab();
    await setUp(app);
    await app.AsyncStorage.clear(); // "clear site data"
    const fresh = await openTab(new Map());
    expect((await fresh.pin.getAuthState()).kind).toBe('none');
    expect((await fresh.gate.getParentAccess()).state).toBe('unprotected');
    expect(await fresh.gate.unlockParentArea(PIN)).toEqual({ ok: true }); // "no PIN exists": nothing to unlock, and nothing to protect either
    const session = require('@/utils/parent-session') as typeof import('@/utils/parent-session');
    expect(await session.checkParentAction('children')).toEqual({ ok: false, reason: 'pin-required' });
  });

  test('if ONLY the PIN record is lost while the marker remains (partly cleared storage), the parent area stays LOCKED and no new PIN can be created', async () => {
    const app = await openTab();
    await setUp(app);
    app.gate.lockParentArea();
    await app.AsyncStorage.removeItem(SECRET);
    const reopened = await openTab(await app.dump());
    expect((await reopened.pin.getAuthState()).kind).toBe('verifier-missing');
    expect(await reopened.gate.getParentAccess()).toEqual({ state: 'locked', reason: 'verifier-missing' });
    expect(await reopened.gate.unlockParentArea(PIN)).toEqual({ ok: false, reason: 'verifier-missing' });
    expect(await reopened.pin.beginPinSetup(NEW_PIN)).toEqual({ ok: false, reason: 'verifier-missing' });
  });

  test('if the PIN marker is lost but the family has children, nothing opens: adding children and parent actions stay refused', async () => {
    const app = await openTab(undefined, householdWithChild);
    await app.AsyncStorage.removeItem(MARKER);
    const session = require('@/utils/parent-session') as typeof import('@/utils/parent-session');
    expect(await session.checkParentAction('children')).toEqual({ ok: false, reason: 'pin-required' });
    expect(await session.checkParentAction('parent')).toEqual({ ok: false, reason: 'pin-required' }); // a household with children is never "first set-up"
    // and the PIN cannot be created from a browser without the phone-only device check
    expect(await app.pin.beginPinSetup(PIN)).toEqual({ ok: false, reason: 'claim-required' });
  });

  test('a damaged PIN record keeps the area locked, never open', async () => {
    const app = await openTab();
    await setUp(app);
    app.gate.lockParentArea();
    await app.AsyncStorage.setItem(SECRET, '{not json');
    const reopened = await openTab(await app.dump());
    expect(await reopened.gate.getParentAccess()).toEqual({ state: 'locked', reason: 'verifier-missing' });
    expect(await reopened.gate.unlockParentArea(PIN)).toEqual({ ok: false, reason: 'verifier-missing' });
  });

  test('a damaged guess counter counts as five wrong tries, never as a free reset', async () => {
    const app = await openTab();
    await setUp(app);
    app.gate.lockParentArea();
    await app.AsyncStorage.setItem(COUNTER, 'garbage');
    expect(await app.gate.unlockParentArea(PIN)).toEqual({ ok: false, reason: 'device-check' });
  });
});

describe('when the browser storage fails, the demo fails closed', () => {
  // The AsyncStorage stand-in is a jest mock: wrap its own implementation instead of replacing it for good.
  function failOn(app: App, method: 'getItem' | 'setItem', match: (key: string) => boolean) {
    const mock = app.AsyncStorage[method] as jest.Mock;
    const real = mock.getMockImplementation()!;
    let failing = true;
    mock.mockImplementation(async (...args: unknown[]) => {
      if (failing && typeof args[0] === 'string' && match(args[0])) throw new Error('storage failed');
      return real(...args);
    });
    return () => {
      failing = false;
      mock.mockImplementation(real);
    };
  }

  test('a PIN record that cannot be read never opens the area and never counts as "no PIN"', async () => {
    const app = await openTab();
    await setUp(app);
    app.gate.lockParentArea();
    const restore = failOn(app, 'getItem', (k) => k.includes('webDemoAuth'));
    const access = await app.gate.getParentAccess();
    expect(access.state).toBe('locked');
    expect(await app.gate.unlockParentArea(PIN)).toMatchObject({ ok: false });
    restore();
    expect(await app.gate.unlockParentArea(PIN)).toEqual({ ok: true });
  });

  test('a marker that cannot be read keeps the area locked (it is not "no PIN")', async () => {
    const app = await openTab();
    await setUp(app);
    app.gate.lockParentArea();
    const restore = failOn(app, 'getItem', (k) => k === MARKER);
    expect((await app.gate.getParentAccess()).state).toBe('locked');
    expect((await app.gate.unlockParentArea(PIN)).ok).toBe(false);
    restore();
  });

  test('a write that fails during setup leaves no PIN and nothing protected', async () => {
    const app = await openTab();
    const restore = failOn(app, 'setItem', (k) => k.includes('webDemoAuth'));
    expect(await app.pin.beginPinSetup(PIN)).toEqual({ ok: false, reason: 'unavailable' });
    expect((await app.gate.getParentAccess()).state).toBe('unprotected');
    expect((await app.dump()).has(MARKER)).toBe(false);
    restore();
  });

  test('a counter that cannot be saved means nothing is checked at all (no free guess)', async () => {
    const app = await openTab();
    await setUp(app);
    app.gate.lockParentArea();
    const restore = failOn(app, 'setItem', (k) => k === COUNTER);
    expect(await app.gate.unlockParentArea(PIN)).toMatchObject({ ok: false, reason: 'unavailable' });
    restore();
    expect((await app.gate.getParentAccess()).state).toBe('locked');
  });
});

describe('each visitor has their own PIN and data', () => {
  test('two browsers never share a PIN: a PIN set in one is not there in the other, and neither can unlock the other', async () => {
    const alice = await openTab();
    await setUp(alice, PIN);
    alice.gate.lockParentArea();
    const bob = await openTab(new Map()); // another browser: its own, empty storage
    expect((await bob.pin.getAuthState()).kind).toBe('none');
    expect((await bob.gate.getParentAccess()).state).toBe('unprotected');
    await setUp(bob, NEW_PIN);
    bob.gate.lockParentArea();
    expect(await bob.gate.unlockParentArea(PIN)).toMatchObject({ ok: false, reason: 'wrong' });
    expect(await bob.gate.unlockParentArea(NEW_PIN)).toEqual({ ok: true });
    // Alice's browser is untouched
    const aliceAgain = await openTab(await alice.dump());
    expect(await aliceAgain.gate.unlockParentArea(NEW_PIN)).toMatchObject({ ok: false, reason: 'wrong' });
    expect(await aliceAgain.gate.unlockParentArea(PIN)).toEqual({ ok: true });
  });

  test('the PIN lives with the family data: a visitor\'s children, tasks and Paw Tokens are in the same browser storage, under the same protected prefix, and nothing is kept anywhere else', async () => {
    const app = await openTab();
    await setUp(app);
    await app.profiles.ensureProfilesReady();
    const keys = [...(await app.dump()).keys()];
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(key.startsWith(P)).toBe(true);
    expect(secureTest().map.size).toBe(0);
  });

  test('a tab that does not own the family storage cannot create or change the PIN (the browser-tab write fence covers the PIN keys)', async () => {
    const app = await openTab();
    const { installStorageFence, TabNotOwnerError } = require('@/utils/storage-fence') as typeof import('@/utils/storage-fence');
    let owner = false;
    installStorageFence(app.AsyncStorage, () => owner);
    expect(await app.pin.beginPinSetup(PIN)).toEqual({ ok: false, reason: 'unavailable' });
    expect([...(await app.dump()).keys()].filter((k) => k.includes('webDemoAuth') || k === MARKER)).toEqual([]);
    await expect(app.AsyncStorage.setItem(SECRET, 'x')).rejects.toBeInstanceOf(TabNotOwnerError);
    owner = true;
    await setUp(app);
    owner = false;
    app.gate.lockParentArea();
    // a blocked tab cannot even reset the guess counter or change the PIN
    expect(await app.gate.unlockParentArea(OTHER)).toMatchObject({ ok: false, reason: 'unavailable' });
  });
});
