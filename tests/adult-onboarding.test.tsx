import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

// Onboarding in the Professor Demo: no Skip button, "Adult" (formerly "Independent User (16+)") can be chosen and uses the app on their own with NO Parent PIN,
// household or children, the Parent / Guardian flow is unchanged, the Child option stays unavailable, and an independent adult can turn Family Mode on
// later (from Pet Care & Alerts) without losing a single saved pet, task, token or progress record. Real screens and real storage code; only the router
// is replaced.

jest.mock('@/utils/kdf-params', () => ({ DEFAULT_KDF: { alg: 'scrypt', N: 1024, r: 8, p: 1, dkLen: 32 } }));
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));

const P = '@ProductivityPet:';
const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
const originalDev = (globalThis as unknown as { __DEV__: boolean }).__DEV__;

beforeEach(() => {
  mockRouter.push.mockClear();
  mockRouter.replace.mockClear();
});
afterEach(() => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = originalDev;
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
});

const onboarding = (over: object = {}) =>
  JSON.stringify({ version: 1, status: 'pending', language: 'en', mode: null, step: 'mode', updatedAt: '2026-01-01T00:00:00.000Z', ...over });
// What an existing independent player has saved: a pet family, tasks, Paw Tokens, a shop item and a journal entry (all kept byte for byte).
const PLAYER_DATA: Record<string, string> = {
  [`${P}petFamily`]: JSON.stringify({ version: 1, pets: [{ id: 'pet-1', name: 'Mochi' }], selectedPetId: 'pet-1' }),
  [`${P}tasks`]: JSON.stringify([{ id: 't1', text: 'Read', completed: true }]),
  [`${P}tokenEarnings`]: JSON.stringify({ total: 42 }),
  [`${P}ownedShopItems`]: JSON.stringify(['pink-bow']),
  [`${P}journal`]: JSON.stringify([{ id: 'j1', text: 'Private note' }]),
};

async function boot(options: { family: boolean; seed?: Record<string, string>; language?: 'en' | 'es' }) {
  jest.resetModules();
  jest.doMock('react', () => ReactTop);
  jest.doMock('react-native', () => ReactNative);
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = true;
  if (options.family) process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
  else delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  const storageModule = require('@react-native-async-storage/async-storage');
  const AsyncStorage = storageModule.default ?? storageModule;
  await AsyncStorage.clear();
  for (const [key, value] of Object.entries(options.seed ?? {})) await AsyncStorage.setItem(key, value);
  const i18n = require('@/i18n') as typeof import('@/i18n');
  i18n.setCurrentLanguage(options.language ?? 'en');
  return { AsyncStorage, i18n, lang: options.language ?? 'en' };
}
type App = Awaited<ReturnType<typeof boot>>;
const t = (app: App, key: Parameters<App['i18n']['translate']>[1]) => app.i18n.translate(app.lang, key);
const render = (module: string, name: string) => {
  const Component = (require(module) as Record<string, () => React.ReactElement>)[name];
  return RNTL.render(ReactTop.createElement(Component));
};
async function snapshot(app: App): Promise<Record<string, string | null>> {
  const keys: string[] = (await app.AsyncStorage.getAllKeys()).sort();
  const out: Record<string, string | null> = {};
  for (const k of keys) out[k] = await app.AsyncStorage.getItem(k);
  return out;
}
const savedOnboarding = async (app: App) => JSON.parse((await app.AsyncStorage.getItem(`${P}onboarding`)) as string);
const withoutOnboarding = (all: Record<string, string | null>) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== `${P}onboarding`));

describe('1. there is no Skip button', () => {
  test.each([
    ['en', false],
    ['en', true],
    ['es', false],
    ['es', true],
  ] as const)('the welcome screen has no skip control (language %s, family mode %s)', async (language, family) => {
    const app = await boot({ family, language, seed: { [`${P}onboarding`]: onboarding({ step: 'language', language }) } });
    const view = await render('@/components/welcome-screen', 'WelcomeScreen');
    await view.findByText(t(app, 'welcomeLanguageTitle'));
    expect(view.queryByText(/skip/i)).toBeNull();
    expect(view.queryByText(/omitir/i)).toBeNull();
    expect(view.getByRole('button', { name: t(app, 'continue') })).toBeTruthy();
    expect((app.i18n.translate as unknown as (l: string, k: string) => string)(app.lang, 'skipForNow')).not.toMatch(/Skip for now|Omitir por ahora/);
  });

  test('no step of the family welcome flow has a skip control (mode and parent profile steps)', async () => {
    for (const step of ['mode', 'profile'] as const) {
      const app = await boot({ family: true, seed: { [`${P}onboarding`]: onboarding({ step, mode: step === 'profile' ? 'parent' : null }) } });
      const view = await render('@/components/welcome-screen', 'WelcomeScreen');
      await view.findByText(t(app, step === 'mode' ? 'modeTitle' : 'parentSetupTitle'));
      expect(view.queryByText(/skip|omitir/i)).toBeNull();
      view.unmount();
    }
  });

  test('players who already finished or skipped onboarding earlier are never sent back to the welcome flow and keep their status', async () => {
    for (const saved of [
      { status: 'completed', mode: 'parent', step: 'profile' },
      { status: 'completed', mode: 'independent', step: 'mode' },
      { status: 'existing', mode: null, step: 'language' },
      { status: 'skipped', mode: null, step: 'language' },
    ]) {
      const app = await boot({ family: true, seed: { ...PLAYER_DATA, [`${P}onboarding`]: onboarding(saved) } });
      const onb = require('@/utils/onboarding') as typeof import('@/utils/onboarding');
      const state = await onb.ensureOnboardingLoaded();
      expect([state.status, state.mode]).toEqual([saved.status, saved.mode]);
      expect(await savedOnboarding(app)).toMatchObject({ status: saved.status, mode: saved.mode });
    }
    // the only redirect to /welcome is for a status of "pending"
    const layout = require('fs').readFileSync('src/app/_layout.tsx', 'utf8') as string;
    expect(layout).toMatch(/onboarding\?\.status === 'pending' && !isWelcome\) router\.replace\('\/welcome'\)/);
  });

  test('a brand-new install is still held in onboarding (status "pending") until the flow is finished', async () => {
    const app = await boot({ family: true });
    const onb = require('@/utils/onboarding') as typeof import('@/utils/onboarding');
    expect((await onb.ensureOnboardingLoaded()).status).toBe('pending');
    expect(await savedOnboarding(app)).toMatchObject({ status: 'pending' });
  });
});

describe('2. the "Adult" label', () => {
  test('English "Adult", Spanish "Adulto": no age text in the label, no "Independent User"', async () => {
    for (const language of ['en', 'es'] as const) {
      const app = await boot({ family: true, language, seed: { [`${P}onboarding`]: onboarding({ language }) } });
      const view = await render('@/components/welcome-screen', 'WelcomeScreen');
      await view.findByText(t(app, 'modeTitle'));
      expect(view.getByText(language === 'en' ? 'Adult' : 'Adulto')).toBeTruthy();
      expect(view.queryByText(/16\+|18|Independent User|Usuario independiente/)).toBeNull();
      view.unmount();
    }
  });
});

describe('3. Adult onboarding', () => {
  test('Adult is selectable (no "Coming soon" badge); Child and nothing else keeps the badge', async () => {
    const app = await boot({ family: true, seed: { [`${P}onboarding`]: onboarding() } });
    const view = await render('@/components/welcome-screen', 'WelcomeScreen');
    await view.findByText(t(app, 'modeTitle'));
    expect(view.getAllByText(t(app, 'comingSoon'))).toHaveLength(1); // only Child
  });

  test('choosing Adult finishes onboarding as an independent user and opens the app, creating nothing: no parent profile, no household, no Parent PIN, no children', async () => {
    const app = await boot({ family: true, seed: { ...PLAYER_DATA, [`${P}onboarding`]: onboarding() } });
    const before = await snapshot(app);
    const view = await render('@/components/welcome-screen', 'WelcomeScreen');
    await view.findByText(t(app, 'modeTitle'));
    await RNTL.fireEvent.press(view.getByText('Adult'));
    await RNTL.waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/'));
    const state = await savedOnboarding(app);
    expect(state).toMatchObject({ status: 'completed', mode: 'independent' });
    const after = await snapshot(app);
    expect(withoutOnboarding(after)).toEqual(withoutOnboarding(before)); // every pet, task, token, shop and journal record untouched
    expect(Object.keys(after)).not.toContain(`${P}household`);
    expect(Object.keys(after)).not.toContain(`${P}parentAuth`); // no Parent PIN
    expect(Object.keys(after).some((k) => k.includes('webDemoAuth'))).toBe(false);
  });

  test('an adult needs no Parent PIN: the app opens, and no PIN checker even needs to exist for the regular features (nothing is locked)', async () => {
    const app = await boot({ family: true, seed: { [`${P}onboarding`]: onboarding({ status: 'completed', mode: 'independent' }) } });
    const gate = require('@/utils/parent-gate') as typeof import('@/utils/parent-gate');
    expect(gate.hasPinVerifier()).toBe(false);
    expect((await gate.getParentAccess()).state).toBe('unprotected');
    expect(await app.AsyncStorage.getItem(`${P}household`)).toBeNull();
  });

  test('the Child option stays unavailable: it shows "Coming soon" and creates nothing', async () => {
    const app = await boot({ family: true, seed: { ...PLAYER_DATA, [`${P}onboarding`]: onboarding() } });
    const before = await snapshot(app);
    const view = await render('@/components/welcome-screen', 'WelcomeScreen');
    await view.findByText(t(app, 'modeTitle'));
    await RNTL.fireEvent.press(view.getByText(t(app, 'modeChild')));
    await view.findByText(t(app, 'placeholderChild'));
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(await snapshot(app)).toEqual(before);
  });

  test('the Parent / Guardian flow works as before: language, who is this for, a parent profile, Finish, then the parent screen', async () => {
    const app = await boot({ family: true, seed: { [`${P}onboarding`]: onboarding({ step: 'language' }) } });
    const view = await render('@/components/welcome-screen', 'WelcomeScreen');
    await view.findByText(t(app, 'welcomeLanguageTitle'));
    await RNTL.fireEvent.press(view.getByRole('button', { name: t(app, 'continue') }));
    await view.findByText(t(app, 'modeTitle'));
    await RNTL.fireEvent.press(view.getByText(t(app, 'modeParent')));
    await view.findByText(t(app, 'parentSetupTitle'));
    await RNTL.fireEvent.changeText(view.getByLabelText(t(app, 'parentNameLabel')), 'Pat');
    await RNTL.fireEvent.press(view.getByRole('button', { name: t(app, 'finishSetup') }));
    await RNTL.waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/parent'));
    expect(await savedOnboarding(app)).toMatchObject({ status: 'completed', mode: 'parent' });
    expect(JSON.parse((await app.AsyncStorage.getItem(`${P}household`)) as string).parent.displayName).toBe('Pat');
  });

  test('from the parent-profile step, Back returns to "who is this for?" and Adult still works (nobody is trapped in the family setup)', async () => {
    const app = await boot({ family: true, seed: { ...PLAYER_DATA, [`${P}onboarding`]: onboarding({ step: 'profile', mode: 'parent' }) } });
    const view = await render('@/components/welcome-screen', 'WelcomeScreen');
    await view.findByText(t(app, 'parentSetupTitle'));
    await RNTL.fireEvent.press(view.getByRole('button', { name: t(app, 'back') }));
    await view.findByText(t(app, 'modeTitle'));
    await RNTL.fireEvent.press(view.getByText('Adult'));
    await RNTL.waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/'));
    expect(await savedOnboarding(app)).toMatchObject({ status: 'completed', mode: 'independent' });
  });
});

describe('4. an independent adult turns Family Mode on later, without losing anything', () => {
  const seed = { ...PLAYER_DATA, [`${P}onboarding`]: onboarding({ status: 'completed', mode: 'independent', step: 'mode' }) };

  test('Pet Care & Alerts shows a clearly labelled "Set Up Family Mode" button, in English and Spanish', async () => {
    for (const language of ['en', 'es'] as const) {
      const app = await boot({ family: true, language, seed: { ...seed, [`${P}onboarding`]: onboarding({ status: 'completed', mode: 'independent', language }) } });
      const view = await render('@/components/family-mode-card', 'FamilyModeCard');
      await view.findByText(t(app, 'familyModeTitle'));
      expect(view.getByRole('button', { name: t(app, 'startSetup') })).toBeTruthy();
      expect(t(app, 'startSetup')).toBe(language === 'en' ? 'Set Up Family Mode' : 'Configurar el modo familiar');
      expect(view.queryByRole('button', { name: t(app, 'openDashboard') })).toBeNull(); // no parent profile yet
      view.unmount();
    }
  });

  test('pressing it opens the parent-profile step and changes ONLY the onboarding record: pets, tasks, Paw Tokens, shop and journal stay byte for byte, and no household or child is created', async () => {
    const app = await boot({ family: true, seed });
    const before = await snapshot(app);
    const view = await render('@/components/family-mode-card', 'FamilyModeCard');
    await RNTL.fireEvent.press(await view.findByRole('button', { name: t(app, 'startSetup') }));
    await RNTL.waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/welcome'));
    expect(await savedOnboarding(app)).toMatchObject({ status: 'pending', mode: 'parent', step: 'profile' });
    const after = await snapshot(app);
    expect(withoutOnboarding(after)).toEqual(withoutOnboarding(before));
    expect(Object.keys(after)).not.toContain(`${P}household`);
  });

  test('finishing the parent profile creates the household with NO children, keeps every adult record, and the parent-only features then need a Parent PIN', async () => {
    // the state "Set Up Family Mode" leaves behind (tested above): an adult, waiting at the parent-profile step
    const app = await boot({ family: true, seed: { ...PLAYER_DATA, [`${P}onboarding`]: onboarding({ status: 'pending', mode: 'parent', step: 'profile' }) } });
    const before = await snapshot(app);
    const view = await render('@/components/welcome-screen', 'WelcomeScreen');
    await view.findByText(t(app, 'parentSetupTitle'));
    await RNTL.fireEvent.changeText(view.getByLabelText(t(app, 'parentNameLabel')), 'Alex');
    await RNTL.fireEvent.press(view.getByRole('button', { name: t(app, 'finishSetup') }));
    await RNTL.waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/parent'));
    const after = await snapshot(app);
    const household = JSON.parse(after[`${P}household`] as string);
    expect(household.parent.displayName).toBe('Alex');
    expect(household.children).toEqual([]); // no children are created automatically
    for (const key of Object.keys(PLAYER_DATA)) expect(after[key]).toBe(before[key]); // the adult's own data, byte for byte
    expect(await savedOnboarding(app)).toMatchObject({ status: 'completed', mode: 'parent' });

    // parent-only features are protected by the Parent PIN: adding a child needs one, and once it exists the area is locked
    const pin = require('@/utils/parent-pin') as typeof import('@/utils/parent-pin');
    pin.startParentAuth({ enabled: true, platformOS: 'ios' });
    const session = require('@/utils/parent-session') as typeof import('@/utils/parent-session');
    expect(await session.checkParentAction('children')).toEqual({ ok: false, reason: 'pin-required' });
    const begun = await pin.beginPinSetup('2468');
    if (!begun.ok) throw new Error('begin failed');
    expect((await pin.confirmPinSetup('2468', begun.recoveryCode)).ok).toBe(true);
    const gate = require('@/utils/parent-gate') as typeof import('@/utils/parent-gate');
    gate.lockParentArea();
    expect(await session.checkParentAction('children')).toEqual({ ok: false, reason: 'locked' });
    expect(await session.checkParentAction('parent')).toEqual({ ok: false, reason: 'locked' });
    for (const key of Object.keys(PLAYER_DATA)) expect((await app.AsyncStorage.getItem(key)) as string).toBe(before[key]);
  });

  test('starting Family Mode is itself parent-only once a household has children (no PIN yet) or a PIN is set and the area is locked: it does nothing', async () => {
    const kid = { id: 'kid-mia', nickname: 'Mia', createdAt: '2026-01-01T00:00:00.000Z', settings: { canCreateTasks: false, requireApproval: true, petSafety: 'gentle' }, tasks: [] };
    const app = await boot({
      family: true,
      seed: { ...seed, [`${P}household`]: JSON.stringify({ version: 1, parent: { displayName: 'Pat', familyName: '' }, children: [kid], selectedChildId: null }) },
    });
    const before = await snapshot(app);
    const onb = require('@/utils/onboarding') as typeof import('@/utils/onboarding');
    require('@/utils/parent-pin').startParentAuth({ enabled: true, platformOS: 'ios' });
    expect(await onb.startFamilySetup()).toBe(false);
    expect(await snapshot(app)).toEqual(before);
  });

  test('with Family Mode OFF (every normal build) the card is not shown, so nobody can start it', async () => {
    const app = await boot({ family: false, seed });
    const view = await render('@/components/family-mode-card', 'FamilyModeCard');
    expect(view.toJSON()).toBeNull();
    expect(await savedOnboarding(app)).toMatchObject({ status: 'completed', mode: 'independent' });
  });
});

describe('5. production restrictions are unchanged', () => {
  test('with Family Mode off, the welcome flow is still only the language choice, and Continue finishes it (nothing family-related can appear)', async () => {
    const app = await boot({ family: false, seed: { ...PLAYER_DATA, [`${P}onboarding`]: onboarding({ step: 'mode', mode: null }) } });
    const before = await snapshot(app);
    const view = await render('@/components/welcome-screen', 'WelcomeScreen');
    await view.findByText(t(app, 'welcomeLanguageTitle'));
    expect(view.queryByText(t(app, 'modeTitle'))).toBeNull();
    expect(view.queryByText('Adult')).toBeNull();
    await RNTL.fireEvent.press(view.getByRole('button', { name: t(app, 'continue') }));
    await RNTL.waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/'));
    expect(withoutOnboarding(await snapshot(app))).toEqual(withoutOnboarding(before));
  });

  test('the gate for Family Mode is untouched: still development or the demo values, never a normal release build', () => {
    const flags = require('fs').readFileSync('src/utils/dev-flags.ts', 'utf8') as string;
    expect(flags).toContain("(__DEV__ || process.env.EXPO_PUBLIC_FAMILY_DEMO === '1') && process.env.EXPO_PUBLIC_FAMILY_MODE === '1'");
  });
});
