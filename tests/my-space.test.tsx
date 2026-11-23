import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

import { DAY, HOUR, T0, iso, pet } from './helpers';

// "My Space | Family": the parent's own profile (Main) has two halves on ONE set of saved data. My Space is the adult's own game, Family is the Parent
// Dashboard. Real shell chooser, switch, idle guard, parent gate, pet rules and storage; only the heavy shells and the router are markers.

jest.mock('@/utils/kdf-params', () => ({ DEFAULT_KDF: { alg: 'scrypt', N: 1024, r: 8, p: 1, dkLen: 32 } }));
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@/components/parent-shell', () => {
  const R = require('react');
  return { ParentShell: () => R.createElement(require('react-native').Text, null, 'FAMILY-SHELL') };
});

const P = '@ProductivityPet:';
const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
const originalDev = (globalThis as unknown as { __DEV__: boolean }).__DEV__;
const kid = { id: 'kid-mia', nickname: 'Mia', createdAt: '2026-01-01T00:00:00.000Z', settings: { canCreateTasks: false, requireApproval: true, petSafety: 'gentle' }, tasks: [] };
const FAMILY = JSON.stringify({ version: 1, parent: { displayName: 'Alex', familyName: '' }, children: [kid], selectedChildId: null });
const PARENT_ONLY = JSON.stringify({ version: 1, parent: { displayName: 'Alex', familyName: '' }, children: [], selectedChildId: null });
// What the adult has saved in their own space (kept byte for byte).
const OWN_DATA: Record<string, string> = {
  [`${P}petFamily`]: JSON.stringify({ version: 1, pets: [{ id: 'pet-1', name: 'Mochi' }], selectedPetId: 'pet-1' }),
  [`${P}tasks`]: JSON.stringify([{ id: 't1', text: 'Read', completed: true }]),
  [`${P}tokenEarnings`]: JSON.stringify({ total: 42 }),
  [`${P}ownedShopItems`]: JSON.stringify(['pink-bow']),
  [`${P}journal`]: JSON.stringify([{ id: 'j1', text: 'Private note' }]),
};
const PIN = '2468';

beforeEach(() => {
  mockRouter.push.mockClear();
  mockRouter.replace.mockClear();
});
afterEach(() => {
  jest.dontMock('@/utils/family-session');
  jest.useRealTimers();
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = originalDev;
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
});

async function boot(options: { seed?: Record<string, string>; language?: 'en' | 'es'; leave?: jest.Mock } = {}) {
  jest.resetModules();
  // The picker's leave is replaced (when asked) BEFORE any module loads, so the idle rule uses the stand-in.
  if (options.leave) jest.doMock('@/utils/family-session', () => ({ ...jest.requireActual('@/utils/family-session'), leaveProfile: options.leave }));
  jest.doMock('react', () => ReactTop);
  jest.doMock('react-native', () => ReactNative);
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = true;
  process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
  const storageModule = require('@react-native-async-storage/async-storage');
  const AsyncStorage = storageModule.default ?? storageModule;
  await AsyncStorage.clear();
  for (const [key, value] of Object.entries(options.seed ?? {})) await AsyncStorage.setItem(key, value);
  const i18n = require('@/i18n') as typeof import('@/i18n');
  i18n.setCurrentLanguage(options.language ?? 'en');
  const mod = {
    AsyncStorage,
    i18n,
    lang: options.language ?? 'en',
    view: require('@/utils/main-view') as typeof import('@/utils/main-view'),
    grace: require('@/utils/main-grace') as typeof import('@/utils/main-grace'),
    safety: require('@/utils/pet-safety') as typeof import('@/utils/pet-safety'),
    session: require('@/utils/family-session') as typeof import('@/utils/family-session'),
    gate: require('@/utils/parent-gate') as typeof import('@/utils/parent-gate'),
    household: require('@/utils/household') as typeof import('@/utils/household'),
    idle: require('@/utils/idle-session') as typeof import('@/utils/idle-session'),
  };
  await mod.household.ensureHouseholdLoaded();
  return mod;
}
type App = Awaited<ReturnType<typeof boot>>;
const t = (app: App, key: Parameters<App['i18n']['translate']>[1]) => app.i18n.translate(app.lang, key);
const mount = (module: string, name: string, props: object = {}) => {
  const Component = (require(module) as Record<string, (p: object) => React.ReactElement>)[name];
  return RNTL.render(ReactTop.createElement(Component, props));
};
const GameMarker = () => ReactTop.createElement(ReactNative.Text, null, 'MY-SPACE-GAME');
const chooser = (app: App) => mount('@/components/shell-chooser', 'ShellChooser', { renderGame: () => ReactTop.createElement(GameMarker) });
async function snapshot(app: App): Promise<Record<string, string | null>> {
  const keys: string[] = (await app.AsyncStorage.getAllKeys()).sort();
  const out: Record<string, string | null> = {};
  for (const k of keys) out[k] = await app.AsyncStorage.getItem(k);
  return out;
}

describe('navigation: My Space and Family are two halves of Main', () => {
  const seed = { ...OWN_DATA, [`${P}household`]: FAMILY };

  test('Main opens on Family (the Parent Dashboard); the switch shows My Space, which is the adult\'s own game; only one is mounted at a time', async () => {
    const app = await boot({ seed });
    const view = await chooser(app);
    await view.findByText('FAMILY-SHELL');
    expect(view.queryByText('MY-SPACE-GAME')).toBeNull();
    await RNTL.act(async () => app.view.setMainView('space'));
    await view.findByText('MY-SPACE-GAME');
    expect(view.queryByText('FAMILY-SHELL')).toBeNull();
    await RNTL.act(async () => app.view.setMainView('family'));
    await view.findByText('FAMILY-SHELL');
    expect(view.queryByText('MY-SPACE-GAME')).toBeNull();
  });

  test('an adult without children still plays My Space normally (the ordinary app), and can open Family from the switch', async () => {
    const app = await boot({ seed: { ...OWN_DATA, [`${P}household`]: PARENT_ONLY } });
    const view = await chooser(app);
    await view.findByText('MY-SPACE-GAME');
    await RNTL.act(async () => app.view.setMainView('family'));
    await view.findByText('FAMILY-SHELL');
    await RNTL.act(async () => app.view.setMainView('space'));
    await view.findByText('MY-SPACE-GAME');
  });

  test('a child profile always gets the game and is never affected by the Main view', async () => {
    const app = await boot({ seed });
    const profiles = require('@/utils/profiles') as typeof import('@/utils/profiles');
    await profiles.ensureProfilesReady();
    await profiles.registerChildProfile('kid-mia');
    await profiles.switchProfile('kid-mia');
    app.view.setMainView('family'); // must not matter
    const view = await chooser(app);
    await view.findByText('MY-SPACE-GAME');
    expect(view.queryByText('FAMILY-SHELL')).toBeNull();
  });

  test('the choice is memory only and is cleared whenever a profile is chosen or left', async () => {
    const app = await boot({ seed });
    app.view.setMainView('space');
    expect(app.view.getMainView()).toBe('space');
    app.session.markProfileChosen();
    expect(app.view.getMainView()).toBeNull();
    app.view.setMainView('space');
    app.session.resetFamilySession();
    expect(app.view.getMainView()).toBeNull();
    expect(Object.keys(await snapshot(app)).some((k) => /mainView|myspace/i.test(k))).toBe(false); // never saved
  });
});

describe('the "My Space | Family" switch', () => {
  const seed = { ...OWN_DATA, [`${P}household`]: FAMILY };
  const withShown = (shown: 'space' | 'family' | null, app: App) => {
    const Provider = app.view.ShownViewContext.Provider;
    const Switch = require('@/components/space-switch').SpaceSwitch;
    return RNTL.render(ReactTop.createElement(Provider, { value: shown }, ReactTop.createElement(Switch)));
  };

  test('shows both halves, in English and Spanish, with the current one selected', async () => {
    for (const language of ['en', 'es'] as const) {
      const app = await boot({ seed, language });
      const view = await withShown('family', app);
      const mine = await view.findByRole('button', { name: language === 'en' ? 'My Space' : 'Mi espacio' });
      const family = view.getByRole('button', { name: language === 'en' ? 'Family' : 'Familia' });
      expect(family.props.accessibilityState.selected).toBe(true);
      expect(mine.props.accessibilityState.selected).toBe(false);
      view.unmount();
    }
  });

  test('pressing My Space shows it and goes to the home screen; pressing the half already showing does nothing', async () => {
    const app = await boot({ seed });
    const view = await withShown('family', app);
    await RNTL.fireEvent.press(await view.findByRole('button', { name: 'Family' }));
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await RNTL.fireEvent.press(view.getByRole('button', { name: 'My Space' }));
    expect(app.view.getMainView()).toBe('space');
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  test('pressing Family shows it and goes to the dashboard', async () => {
    const app = await boot({ seed });
    const view = await withShown('space', app);
    await RNTL.fireEvent.press(await view.findByRole('button', { name: 'Family' }));
    expect(app.view.getMainView()).toBe('family');
    expect(mockRouter.replace).toHaveBeenCalledWith('/dashboard');
  });

  test('it never appears for a child profile (children have no Main view)', async () => {
    const app = await boot({ seed });
    const child = await withShown(null, app);
    expect(child.queryByTestId('space-switch')).toBeNull();
  });

  test('it never appears for an adult who never set Family Mode up', async () => {
    const plain = await boot({ seed: OWN_DATA });
    const solo = await withShown('space', plain);
    expect(solo.queryByTestId('space-switch')).toBeNull();
  });

  test('it also shows for an adult who has set Family Mode up but has no children yet (their way to Family setup)', async () => {
    const app = await boot({ seed: { ...OWN_DATA, [`${P}household`]: PARENT_ONLY } });
    const view = await withShown('space', app);
    expect(await view.findByTestId('space-switch')).toBeTruthy();
  });

  test('the halves are real buttons, so Space and Enter both activate them on the web (a radio only answered to Enter)', async () => {
    const fs = require('fs');
    const code = fs.readFileSync('src/components/space-switch.tsx', 'utf8') as string;
    expect(code).toContain('accessibilityRole="button"');
    expect(code).not.toContain('accessibilityRole="radio"');
    expect(code).toMatch(/accessibilityState=\{\{ selected: active \}\}/); // which half is showing is still announced
    const app = await boot({ seed });
    const view = await withShown('family', app);
    const mine = await view.findByRole('button', { name: 'My Space' });
    expect(mine.props.accessibilityRole).toBe('button');
    expect(view.queryAllByRole('radio')).toHaveLength(0);
  });

  test('the Family header row may shrink to the screen and wrap (it was 592 px wide on a 390 px phone)', () => {
    const code = require('fs').readFileSync('src/components/parent-shell.tsx', 'utf8') as string;
    const nav = code.match(/  nav: \{[^}]*\}/)?.[0] ?? '';
    expect(nav).toContain("flexWrap: 'wrap'");
    expect(nav).toContain('flexShrink: 1');
    expect(nav).toContain('minWidth: 0');
    expect(nav).toContain("maxWidth: '100%'");
  });

  test('both headers carry it, next to the profile chip (source check)', () => {
    const fs = require('fs');
    expect(fs.readFileSync('src/components/parent-shell.tsx', 'utf8')).toMatch(/<ProfileChip \/>\s*<SpaceSwitch( tutorialRef=\{tutorialTarget\('space-switch'\)\})? \/>/); // (the parent shell only adds the parent tour's ref)
    expect(fs.readFileSync('src/components/app-header.tsx', 'utf8')).toMatch(/SpaceSwitch \? <SpaceSwitch \/> : null/);
  });
});

describe('the picker and header say "My Space" / "Mi espacio", not "Main"', () => {
  test('every English and Spanish string about the parent\'s own profile', async () => {
    const app = await boot();
    for (const key of ['fpMain', 'fpMainTitle', 'fpMainSubtitle', 'fpMainNoPin', 'fpMainUnconfirmed', 'fpMainUnavailable', 'fpMainCardLabel', 'fpSwitchingMain', 'fpErrMainLocked', 'fpPinBodyMain', 'pkPickerHint', 'fmErrActive'] as const) {
      expect(app.i18n.translate('en', key, { name: 'x', status: 's', hint: 'h' })).not.toMatch(/\bMain\b/);
      expect(app.i18n.translate('es', key, { name: 'x', status: 's', hint: 'h' })).not.toMatch(/Principal/);
    }
    expect(t(app, 'fpMain')).toBe('My Space');
    expect(app.i18n.translate('es', 'fpMain')).toBe('Mi espacio');
  });
});

describe('PIN protection and session expiry', () => {
  const seed = { ...OWN_DATA, [`${P}household`]: FAMILY };

  async function bootInMain() {
    const leave = jest.fn(async () => ({ ok: true as const, changed: true }));
    const app = await boot({ seed, leave });
    app.gate.registerPinVerifier({ isConfigured: async () => true, verify: async (p: string) => p === PIN });
    return { app, leave };
  }
  const guard = (_app: App, _leave: jest.Mock) => mount('@/components/idle-guard', 'IdleGuard');

  test('entering Main needs the PIN (the picker), switching halves does not ask again, and the open session covers both', async () => {
    const { app } = await bootInMain();
    expect((await app.gate.getParentAccess()).state).toBe('locked'); // nothing opens without the PIN
    expect(await app.gate.unlockParentArea('1357')).toMatchObject({ ok: false, reason: 'wrong' });
    expect(await app.gate.unlockParentArea(PIN)).toEqual({ ok: true });
    const before = (await app.gate.getParentAccess()).state;
    app.view.setMainView('space');
    app.view.setMainView('family');
    app.view.setMainView('space');
    expect(before).toBe('unlocked');
    expect((await app.gate.getParentAccess()).state).toBe('unlocked'); // no PIN needed for the switches
  });

  test('when the parent session ends, the person is sent back to the picker (leaveProfile), from My Space and from Family alike', async () => {
    for (const half of ['space', 'family'] as const) {
      const { app, leave } = await bootInMain();
      await app.gate.unlockParentArea(PIN);
      app.view.setMainView(half);
      const view = await guard(app, leave as unknown as jest.Mock);
      await RNTL.act(async () => {});
      expect(leave).not.toHaveBeenCalled(); // an open session keeps the profile open
      await RNTL.act(async () => app.gate.lockParentArea()); // the session ends (idle, its limit, or the app leaving the foreground)
      await RNTL.waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
      view.unmount();
    }
  });

  test('an idle parent session expires by itself: after 5 minutes without activity the profile is left', async () => {
    jest.useFakeTimers({ now: T0 });
    const { app, leave } = await bootInMain();
    await app.gate.unlockParentArea(PIN);
    const view = await guard(app, leave as unknown as jest.Mock);
    await RNTL.act(async () => {
      await jest.advanceTimersByTimeAsync(app.gate.PARENT_IDLE_LOCK_MS - 1000);
    });
    expect(leave).not.toHaveBeenCalled();
    await RNTL.act(async () => {
      await jest.advanceTimersByTimeAsync(2000);
    });
    await RNTL.waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    view.unmount();
  });

  test('playing in My Space keeps the parent session alive (activity touches it), but never beyond its 30-minute total', async () => {
    jest.useFakeTimers({ now: T0 });
    const { app } = await bootInMain();
    await app.gate.unlockParentArea(PIN);
    const controller = app.idle.startIdleSession();
    for (let i = 0; i < 4; i++) {
      jest.setSystemTime(Date.now() + 4 * 60 * 1000);
      app.idle.notifyUserActivity();
      expect((await app.gate.getParentAccess()).state).toBe('unlocked');
    }
    jest.setSystemTime(T0 + app.gate.PARENT_MAX_SESSION_MS + 1000);
    app.idle.notifyUserActivity();
    expect((await app.gate.getParentAccess()).state).toBe('locked'); // the total limit still ends it
    app.idle.stopIdleSession(controller);
  });

  test('a session that was never open, a child profile and an adult without children never trigger an exit', async () => {
    const { app, leave } = await bootInMain();
    const view = await guard(app, leave as unknown as jest.Mock);
    await RNTL.act(async () => app.gate.lockParentArea());
    await RNTL.act(async () => {});
    expect(leave).not.toHaveBeenCalled(); // never saw it open (the moment of entering Main)
    view.unmount();
    const soloLeave = jest.fn(async () => ({ ok: true as const, changed: true }));
    const solo = await boot({ seed: { ...OWN_DATA, [`${P}household`]: PARENT_ONLY }, leave: soloLeave });
    solo.gate.registerPinVerifier({ isConfigured: async () => true, verify: async () => true });
    await solo.gate.unlockParentArea(PIN);
    const soloView = await guard(solo, soloLeave as unknown as jest.Mock);
    await RNTL.act(async () => solo.gate.lockParentArea());
    expect(soloLeave).not.toHaveBeenCalled(); // no children: the ordinary app has no picker
    soloView.unmount();
  });

  test('if leaving fails after expiry, the person cannot stay: "Keep playing" tries to leave again', async () => {
    const { app } = await bootInMain();
    const results = [{ ok: false as const, reason: 'storage' as const }, { ok: true as const, changed: true }];
    const leave = jest.fn(async () => results.shift() ?? { ok: true as const, changed: true });
    await app.gate.unlockParentArea(PIN);
    const controller = app.idle.startIdleSession({ leave: leave as never });
    controller.expireNow();
    await RNTL.act(async () => {});
    expect(controller.getSnapshot().phase).toBe('failed');
    controller.keepPlaying(); // would normally start a fresh 10 minutes: not after the parent session ended
    await RNTL.act(async () => {});
    expect(leave).toHaveBeenCalledTimes(2);
    app.idle.stopIdleSession(controller);
  });

  test('the ordinary idle rule is unchanged: Keep playing still starts a fresh clock when no parent session ended', async () => {
    const { app } = await bootInMain();
    const leave = jest.fn(async () => ({ ok: false as const, reason: 'storage' as const }));
    const controller = app.idle.startIdleSession({ leave: leave as never });
    (controller as unknown as { beginLeave(): void }).beginLeave();
    await RNTL.act(async () => {});
    expect(controller.getSnapshot().phase).toBe('failed');
    controller.keepPlaying();
    expect(controller.getSnapshot().phase).toBe('active');
    expect(leave).toHaveBeenCalledTimes(1);
    app.idle.stopIdleSession(controller);
  });
});

describe('data preservation: switching never writes, copies or creates anything', () => {
  const seed = { ...OWN_DATA, [`${P}household`]: FAMILY };

  test('toggling between the halves leaves every saved key byte for byte (the one-time grace record is the only addition, written once)', async () => {
    const app = await boot({ seed });
    const view = await chooser(app);
    await view.findByText('FAMILY-SHELL');
    const before = await snapshot(app);
    for (const half of ['space', 'family', 'space', 'family', 'space'] as const) {
      await RNTL.act(async () => app.view.setMainView(half));
      await RNTL.act(async () => {});
    }
    const after = await snapshot(app);
    const { [`${P}mainGrace`]: grace, ...rest } = after;
    expect(rest).toEqual(before);
    expect(JSON.parse(grace as string)).toMatchObject({ version: 1 });
    // no second profile of any kind: no new scoped (profile) keys appeared, and the household is byte for byte the same
    expect(Object.keys(after).filter((k) => k.startsWith(`${P}p:`))).toEqual(Object.keys(before).filter((k) => k.startsWith(`${P}p:`)));
    expect(after[`${P}household`]).toBe(before[`${P}household`]);
    for (const key of Object.keys(OWN_DATA)) expect(after[key]).toBe(OWN_DATA[key]);
  });

  test('an adult already playing Main when the first child is added keeps playing: no re-mount, no grace record', async () => {
    const app = await boot({ seed: { ...OWN_DATA, [`${P}household`]: PARENT_ONLY } });
    let mounts = 0;
    const Probe = () => {
      ReactTop.useEffect(() => {
        mounts += 1;
      }, []);
      return ReactTop.createElement(ReactNative.Text, null, 'MY-SPACE-GAME');
    };
    const view = await mount('@/components/shell-chooser', 'ShellChooser', { renderGame: () => ReactTop.createElement(Probe) });
    await view.findByText('MY-SPACE-GAME');
    await RNTL.act(async () => {
      await app.household.addChild('Sam'); // the first child is added while Main's game is open
    });
    await RNTL.act(async () => {});
    expect(view.queryByText('MY-SPACE-GAME')).toBeTruthy();
    expect(mounts).toBe(1); // the game was not swapped under the person's hands
    expect(await app.AsyncStorage.getItem(`${P}mainGrace`)).toBeNull(); // and nothing was recorded: it never left their reach
  });

  test('an adult with no children never gets a grace record and nothing is written by switching', async () => {
    const app = await boot({ seed: { ...OWN_DATA, [`${P}household`]: PARENT_ONLY } });
    const view = await chooser(app);
    await view.findByText('MY-SPACE-GAME');
    const before = await snapshot(app);
    await RNTL.act(async () => app.view.setMainView('family'));
    await RNTL.act(async () => app.view.setMainView('space'));
    expect(await snapshot(app)).toEqual(before);
    expect(Object.keys(before)).not.toContain(`${P}mainGrace`);
  });
});

describe('Option A: the one-time pet grace for the parent\'s own pets', () => {
  const sickFor = (hours: number, nowMs: number) => {
    const base = pet({ p: { hunger: 0, cleanliness: 0, happiness: 0, energy: 0, lastUpdatedAt: iso(nowMs) } }, nowMs);
    return { ...base, lifecycle: { ...base.lifecycle, state: 'critical' as const, sickSince: iso(nowMs - hours * HOUR), criticalSince: iso(nowMs - (hours - 24) * HOUR) } };
  };

  test('with no grace recorded, Main has exactly the original Classic rules (nothing changes for anyone who never switched)', async () => {
    const app = await boot({ seed: { [`${P}household`]: FAMILY } });
    expect(app.safety.safetyRulesForProfile('main')).toBe(app.safety.CLASSIC_RULES);
  });

  test('the grace is recorded once, the first time My Space opens in a family; Main\'s pets then cannot pass away before 72 hours after it', async () => {
    const app = await boot({ seed: { [`${P}household`]: FAMILY } });
    await app.grace.ensureMainGrace(T0);
    expect(app.grace.getMainGraceSince()).toBe(T0);
    expect(app.safety.safetyRulesForProfile('main')).toEqual({ gentle: false, classicSince: T0 });
    const stored = JSON.parse((await app.AsyncStorage.getItem(app.grace.MAIN_GRACE_KEY)) as string);
    expect(new Date(stored.since).getTime()).toBe(T0);
  });

  test('a pet that has been critical for 10 days survives the first open, and passes away only after the grace (never earlier, never later than the original rule allows)', async () => {
    const app = await boot({ seed: { [`${P}household`]: FAMILY } });
    const core = require('@/utils/pet-lifecycle-core') as typeof import('@/utils/pet-lifecycle-core');
    const old = sickFor(240, T0);
    const without = core.evaluateLifecycle(old, T0, null, app.safety.CLASSIC_RULES);
    expect(without.lifecycle.state).toBe('deceased'); // what would have happened with no grace
    await app.grace.ensureMainGrace(T0);
    const rules = app.safety.safetyRulesForProfile('main');
    const open = core.evaluateLifecycle(old, T0, null, rules);
    expect(open.lifecycle.state).toBe('critical'); // the first open: alive, still critical (needs, age and sickness clock untouched)
    expect(open.lifecycle.sickSince).toBe(old.lifecycle.sickSince);
    expect(open.profile.hunger).toBe(0);
    expect(open.createdAt).toBe(old.createdAt);
    expect(core.evaluateLifecycle(old, T0 + 71 * HOUR, null, rules).lifecycle.state).toBe('critical');
    expect(core.evaluateLifecycle(old, T0 + 73 * HOUR, null, rules).lifecycle.state).toBe('deceased');
  });

  test('a pet that has already passed away is not revived, and a healthy pet is not changed', async () => {
    const app = await boot({ seed: { [`${P}household`]: FAMILY } });
    const core = require('@/utils/pet-lifecycle-core') as typeof import('@/utils/pet-lifecycle-core');
    await app.grace.ensureMainGrace(T0);
    const rules = app.safety.safetyRulesForProfile('main');
    const gone = { ...pet(), lifecycle: { state: 'deceased' as const, exhausted: true, lastEvaluatedAt: iso(T0), diedAt: iso(T0 - 5 * DAY), sickSince: iso(T0 - 10 * DAY) } };
    expect(core.evaluateLifecycle(gone, T0 + DAY, null, rules)).toBe(gone);
    const fine = pet();
    expect(core.evaluateLifecycle(fine, T0, null, rules).lifecycle.state).toBe('healthy');
  });

  test('it is never extended: reopening, switching views and restarting keep the first moment', async () => {
    const app = await boot({ seed: { [`${P}household`]: FAMILY } });
    await app.grace.ensureMainGrace(T0);
    await app.grace.ensureMainGrace(T0 + 5 * DAY); // opened again later in the same run
    expect(app.grace.getMainGraceSince()).toBe(T0);
    app.grace.resetMainGraceForTests(); // a restart: memory is gone, the saved record is not
    expect(app.grace.getMainGraceSince()).toBeNull();
    await app.grace.ensureMainGrace(T0 + 9 * DAY);
    expect(app.grace.getMainGraceSince()).toBe(T0);
    expect(JSON.parse((await app.AsyncStorage.getItem(app.grace.MAIN_GRACE_KEY)) as string).since).toBe(iso(T0));
  });

  test('My Space does not mount before the grace is known, so the very first catch-up already respects it', async () => {
    const app = await boot({ seed: { ...OWN_DATA, [`${P}household`]: FAMILY } });
    const seen: (number | null)[] = [];
    const Probe = () => {
      seen.push(app.grace.getMainGraceSince());
      return ReactTop.createElement(ReactNative.Text, null, 'MY-SPACE-GAME');
    };
    app.view.setMainView('space');
    const view = await mount('@/components/shell-chooser', 'ShellChooser', { renderGame: () => ReactTop.createElement(Probe) });
    await view.findByText('MY-SPACE-GAME');
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((value) => value !== null)).toBe(true);
  });

  test('the children keep their own Gentle / Classic rules exactly as they were saved', async () => {
    const classicKid = { ...kid, id: 'kid-sam', nickname: 'Sam', settings: { ...kid.settings, petSafety: 'classic', petSafetyChangedAt: iso(T0 - 100 * HOUR) } };
    const app = await boot({ seed: { [`${P}household`]: JSON.stringify({ version: 1, parent: { displayName: 'Alex', familyName: '' }, children: [kid, classicKid], selectedChildId: null }) } });
    await app.grace.ensureMainGrace(T0);
    expect(app.safety.safetyRulesForProfile('kid-mia')).toEqual({ gentle: true, classicSince: null });
    expect(app.safety.safetyRulesForProfile('kid-sam')).toEqual({ gentle: false, classicSince: T0 - 100 * HOUR });
  });

  test('if the grace record cannot be read or written, it is still applied for this run (the pets are protected, never exposed)', async () => {
    const app = await boot({ seed: { [`${P}household`]: FAMILY } });
    const get = app.AsyncStorage.getItem as jest.Mock;
    const real = get.getMockImplementation()!;
    get.mockImplementation(async (key: string) => {
      if (key === app.grace.MAIN_GRACE_KEY) throw new Error('storage failed');
      return real(key);
    });
    await app.grace.ensureMainGrace(T0);
    get.mockImplementation(real);
    expect(app.grace.getMainGraceSince()).toBe(T0);
  });
});

describe('no duplicate timers, alerts or Pawadise checks when switching', () => {
  test('the game\'s start-up (pet alerts, Pawadise mail and the minute tick) is started once per My Space and fully cleaned up when Family shows', async () => {
    jest.useFakeTimers({ now: T0 });
    const app = await boot({ seed: { ...OWN_DATA, [`${P}household`]: FAMILY } });
    const alerts = require('@/utils/pet-alerts') as typeof import('@/utils/pet-alerts');
    const mail = require('@/utils/pawadise-mail') as typeof import('@/utils/pawadise-mail');
    // The same three registrations the app shell makes (see AppShell in src/app/_layout.tsx), each returning its clean-up.
    const AppShellLike = () => {
      ReactTop.useEffect(() => alerts.startPetAlerts(), []);
      ReactTop.useEffect(() => mail.startPawadiseMail(), []);
      ReactTop.useEffect(() => {
        const id = setInterval(() => undefined, 60000);
        return () => clearInterval(id);
      }, []);
      return ReactTop.createElement(ReactNative.Text, null, 'MY-SPACE-GAME');
    };
    // Count what is STILL RUNNING: repeating timers (setInterval not yet cleared) and app-state listeners (added and not yet removed). One-shot timeouts
    // expire by themselves and are not leaks, so they are not counted.
    const liveIntervals = new Set<unknown>();
    const realSet = globalThis.setInterval;
    const realClear = globalThis.clearInterval;
    const setSpy = jest.spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void, ms?: number) => {
      const id = realSet(fn, ms);
      liveIntervals.add(id);
      return id;
    }) as never);
    const clearSpy = jest.spyOn(globalThis, 'clearInterval').mockImplementation(((id: never) => {
      liveIntervals.delete(id);
      return realClear(id);
    }) as never);
    let liveListeners = 0;
    const addSpy = jest.spyOn(ReactNative.AppState, 'addEventListener').mockImplementation((() => {
      liveListeners += 1;
      let removed = false;
      return {
        remove: () => {
          if (!removed) liveListeners -= 1;
          removed = true;
        },
      };
    }) as never);
    const view = await mount('@/components/shell-chooser', 'ShellChooser', { renderGame: () => ReactTop.createElement(AppShellLike) });
    await view.findByText('FAMILY-SHELL');
    await RNTL.act(async () => {});
    const baseline = { intervals: liveIntervals.size, listeners: liveListeners };
    const inSpace: { intervals: number; listeners: number }[] = [];
    for (let round = 0; round < 4; round++) {
      await RNTL.act(async () => app.view.setMainView('space'));
      await view.findByText('MY-SPACE-GAME');
      await RNTL.act(async () => {});
      inSpace.push({ intervals: liveIntervals.size, listeners: liveListeners });
      await RNTL.act(async () => app.view.setMainView('family'));
      await view.findByText('FAMILY-SHELL');
      await RNTL.act(async () => {});
      expect({ intervals: liveIntervals.size, listeners: liveListeners }).toEqual(baseline); // everything the game started is gone while Family shows
    }
    expect(inSpace[0].intervals).toBeGreaterThan(baseline.intervals); // the game really did start its timers...
    expect(inSpace[0].listeners).toBeGreaterThan(baseline.listeners);
    expect(new Set(inSpace.map((x) => `${x.intervals}/${x.listeners}`)).size).toBe(1); // ...and every My Space has exactly the same: nothing piles up
    view.unmount(); // leaving everything: no game timer or listener is left behind
    expect({ intervals: liveIntervals.size, listeners: liveListeners }).toEqual(baseline);
    setSpy.mockRestore();
    clearSpy.mockRestore();
    addSpy.mockRestore();
    // the alert registration can be started again after a clean-up (it refuses a second concurrent start, so it can never run twice)
    const stop = alerts.startPetAlerts();
    const second = alerts.startPetAlerts();
    second();
    stop();
    expect(typeof alerts.startPetAlerts()).toBe('function');
  });
});
