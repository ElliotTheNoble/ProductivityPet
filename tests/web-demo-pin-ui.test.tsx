// The Professor Demo's browser Parent PIN on the screens: the lock in front of every parent-only address, the "demo only" label, and nothing
// opening when the browser's storage is missing, partly cleared or failing. The real PIN code runs on the browser-storage backend.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import ParentPage from '@/app/parent';
import { ParentGate } from '@/components/parent-gate';
import { ParentPinCard } from '@/components/parent-pin-card';
import { WebDemoNotice } from '@/components/web-demo-notice';
import { setCurrentLanguage, translate } from '@/i18n';
import { addChild, reloadHousehold } from '@/utils/household';
import { lockParentArea } from '@/utils/parent-gate';
import { selectNativeAuthBackend } from '@/utils/parent-auth-backend';
import { beginPinSetup, confirmPinSetup, startParentAuth } from '@/utils/parent-pin';

jest.mock('@/utils/kdf-params', () => ({ DEFAULT_KDF: { alg: 'scrypt', N: 1024, r: 8, p: 1, dkLen: 32 } }));
jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: jest.fn(async () => 0),
  authenticateAsync: jest.fn(async () => ({ success: false, error: 'not_available' })),
}));
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@/utils/dev-flags', () => ({ ...jest.requireActual('@/utils/dev-flags'), FAMILY_MODE_ENABLED: true, GAMEPLAY_CHEATS_ALLOWED: false }));
jest.mock('@/components/parent-dashboard', () => {
  const { Text: T } = require('react-native');
  const R = require('react');
  return { ParentDashboard: () => R.createElement(T, null, 'DASHBOARD-CONTENT') };
});
jest.mock('expo-notifications', () => ({
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  getPresentedNotificationsAsync: jest.fn(async () => []),
  dismissNotificationAsync: jest.fn(async () => undefined),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
}));

const P = '@ProductivityPet:';
const MARKER = `${P}parentAuth`;
const SECRET = `${P}webDemoAuth:pp.parentAuth.v1`;
const PIN = '2468';
const en = (key: Parameters<typeof translate>[1]) => translate('en', key);
const es = (key: Parameters<typeof translate>[1]) => translate('es', key);

async function typePin(pin: string) {
  for (const digit of pin) await fireEvent.press(screen.getByRole('button', { name: digit }));
}

// A browser that already has a PIN, with the parent area locked (a refresh, or a direct address typed into the address bar).
async function browserWithPin(options: { lock?: boolean } = {}) {
  expect(startParentAuth({ enabled: true, platformOS: 'web', webDemo: true })).toBe(true);
  const begun = await beginPinSetup(PIN);
  if (!begun.ok) throw new Error('begin failed');
  const done = await confirmPinSetup(PIN, begun.recoveryCode);
  if (!done.ok) throw new Error('confirm failed');
  if (options.lock !== false) lockParentArea();
}

beforeEach(async () => {
  await AsyncStorage.clear();
  await reloadHousehold(); // the household is kept in memory: read the (now empty) storage again, as a fresh browser would
  setCurrentLanguage('en');
  mockRouter.push.mockClear();
  mockRouter.replace.mockClear();
});
afterAll(() => {
  selectNativeAuthBackend();
  setCurrentLanguage('en');
});

describe('a parent-only address opened directly (a refresh, a typed or shared link)', () => {
  test('with a PIN, the PIN screen is shown INSTEAD of the Parent Dashboard (/parent), with the demo-only label, and never the content', async () => {
    await browserWithPin();
    await render(<ParentPage />);
    expect(await screen.findByText(en('pgTitle'))).toBeTruthy();
    expect(screen.queryByText('DASHBOARD-CONTENT')).toBeNull();
    expect(screen.getByTestId('web-demo-notice')).toBeTruthy();
    expect(screen.getByText(en('ppWebDemoNote'))).toBeTruthy();
  });

  test('a wrong PIN keeps it locked and shows the tries left; the right PIN opens it', async () => {
    await browserWithPin();
    await render(
      <ParentGate>
        <Text>SECRET</Text>
      </ParentGate>
    );
    await screen.findByText(en('pgTitle'));
    await typePin('1357');
    expect(await screen.findByText(/4 tries left/)).toBeTruthy();
    expect(screen.queryByText('SECRET')).toBeNull();
    await typePin(PIN);
    expect(await screen.findByText('SECRET')).toBeTruthy();
  });

  test('five wrong PINs: no more tries in a browser (there is no screen lock to check), only the recovery code goes on', async () => {
    await browserWithPin();
    await render(
      <ParentGate>
        <Text>SECRET</Text>
      </ParentGate>
    );
    await screen.findByText(en('pgTitle'));
    for (let i = 0; i < 5; i++) {
      await typePin('1357');
      await act(async () => {});
    }
    await typePin(PIN);
    await act(async () => {});
    expect(screen.queryByText('SECRET')).toBeNull();
    expect(await screen.findByText(en('pgDeviceCheck'))).toBeTruthy();
    expect(screen.getByText(en('prStart'))).toBeTruthy(); // the recovery-code way on is still offered
  });

  test('the parent-only screen is still reachable for the very first setup (no PIN, no children), where the PIN is created and the label is shown', async () => {
    expect(startParentAuth({ enabled: true, platformOS: 'web', webDemo: true })).toBe(true);
    await render(<ParentPinCard />);
    expect(await screen.findByText(en('pcSetup'))).toBeTruthy();
    expect(screen.getByTestId('web-demo-notice')).toBeTruthy();
  });

  test('the PIN marker lost while the family has children: the parent screen is NOT shown (only the protected setup, which a browser cannot pass)', async () => {
    await browserWithPin({ lock: false }); // the first setup leaves the area open: a child can be added now
    expect((await addChild('Sam')).ok).toBe(true);
    await AsyncStorage.removeItem(MARKER); // the marker is lost (partly cleared storage)
    startParentAuth({ enabled: true, platformOS: 'web', webDemo: true }); // already registered: keeps the session state
    lockParentArea();
    await render(
      <ParentGate>
        <Text>SECRET</Text>
      </ParentGate>
    );
    await act(async () => {});
    expect(screen.queryByText('SECRET')).toBeNull();
  });

  test('the PIN record lost while the marker remains: the area is locked with the explanation, no content, nothing to type into', async () => {
    await browserWithPin();
    await AsyncStorage.removeItem(SECRET);
    await render(
      <ParentGate>
        <Text>SECRET</Text>
      </ParentGate>
    );
    expect(await screen.findByText(en('pgVerifierMissing'))).toBeTruthy();
    expect(screen.queryByText('SECRET')).toBeNull();
    expect(screen.queryByRole('button', { name: '1' })).toBeNull();
  });

  test('storage that fails to read never shows the content', async () => {
    await browserWithPin();
    const mock = AsyncStorage.getItem as jest.Mock;
    const real = mock.getMockImplementation()!;
    mock.mockImplementation(async (key: string) => {
      if (key.includes('webDemoAuth') || key === MARKER) throw new Error('storage failed');
      return real(key);
    });
    try {
      await render(
        <ParentGate>
          <Text>SECRET</Text>
        </ParentGate>
      );
      await act(async () => {});
      expect(screen.queryByText('SECRET')).toBeNull();
    } finally {
      mock.mockImplementation(real);
    }
  });
});

describe('the "demo only" label', () => {
  test('it is one small line: "Web demo PIN — not a secure parental control." (and the Spanish equivalent), with no large warning banner', async () => {
    expect(startParentAuth({ enabled: true, platformOS: 'web', webDemo: true })).toBe(true);
    await render(<WebDemoNotice />);
    expect(screen.getByText('Web demo PIN — not a secure parental control.')).toBeTruthy();
    expect(screen.queryByText(/DEMO ONLY/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => setCurrentLanguage('es'));
    await render(<WebDemoNotice />);
    expect(screen.getAllByText('PIN de la demostración web: no es un control parental seguro.').length).toBeGreaterThan(0);
    expect(es('ppWebDemoNote')).not.toBe(en('ppWebDemoNote'));
  });

  test('on the Parent PIN card the line sits beneath the Set up Parent PIN button', async () => {
    expect(startParentAuth({ enabled: true, platformOS: 'web', webDemo: true })).toBe(true);
    await render(<ParentPinCard />);
    const button = await screen.findByText(en('pcSetup'));
    const line = screen.getByText(en('ppWebDemoNote'));
    const all = screen.toJSON ? JSON.stringify(screen.toJSON()) : '';
    expect(all.indexOf(en('pcSetup'))).toBeLessThan(all.indexOf(en('ppWebDemoNote')));
    expect(button).toBeTruthy();
    expect(line).toBeTruthy();
  });

  test('it is NOT shown for the phone apps or the development preview: their screens are exactly as before', async () => {
    selectNativeAuthBackend();
    await render(<WebDemoNotice />);
    expect(screen.queryByTestId('web-demo-notice')).toBeNull();
    startParentAuth({ enabled: true, platformOS: 'web', webDemo: false, devPreview: true });
    await render(<WebDemoNotice />);
    expect(screen.queryByTestId('web-demo-notice')).toBeNull();
    selectNativeAuthBackend();
  });
});
