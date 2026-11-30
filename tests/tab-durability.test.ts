import { DurabilityMonitor, TAB_STATUS_KEY, verifyMarker, type DurabilityDeps, type TabStatusMarker } from '@/utils/tab-durability';

// The durability marker: when it may say "clean", and when a reader may trust it.

function rig(init: { owner?: boolean; epoch?: number; storedEpoch?: number } = {}) {
  const facts = { owner: init.owner ?? true, epoch: init.epoch ?? 3, storedEpoch: init.storedEpoch ?? init.epoch ?? 3, pending: false, failed: false, unfinished: 0, hidden: false, written: [] as string[], store: null as string | null, throwOnWrite: false };
  const listeners = new Set<() => void>();
  const deps: DurabilityDeps = {
    isOwner: () => facts.owner,
    epoch: () => facts.epoch,
    readEpoch: () => facts.storedEpoch,
    read: () => facts.store,
    write: (value) => {
      if (facts.throwOnWrite) throw new Error('quota');
      facts.store = value;
      facts.written.push(value);
    },
    now: () => 1000,
    pending: () => facts.pending,
    failed: () => facts.failed,
    unfinished: () => facts.unfinished,
    isHidden: () => facts.hidden,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const monitor = new DurabilityMonitor(deps);
  const notify = () => listeners.forEach((l) => l());
  const marker = () => (facts.store ? (JSON.parse(facts.store) as TabStatusMarker) : null);
  return { facts, monitor, notify, marker };
}

describe('when the marker says clean', () => {
  test('clean only when nothing is pending, nothing failed and no work is unfinished; it is recomputed from those facts every time', () => {
    const r = rig();
    r.monitor.start();
    expect(r.marker()).toMatchObject({ epoch: 3, clean: true, hidden: false, unfinished: 0 });
    r.facts.pending = true;
    r.notify();
    expect(r.marker()!.clean).toBe(false);
    r.facts.pending = false;
    r.notify();
    expect(r.marker()!.clean).toBe(true);
    r.facts.unfinished = 2;
    r.notify();
    expect(r.marker()).toMatchObject({ clean: false, unfinished: 2 });
    r.facts.unfinished = 0;
    r.notify();
    expect(r.marker()!.clean).toBe(true);
  });

  test('a failed save is never clean, until it has been replaced by one that worked', () => {
    const r = rig();
    r.monitor.start();
    r.facts.failed = true; // the write is no longer pending, but it did not reach storage
    r.notify();
    expect(r.marker()!.clean).toBe(false);
    r.monitor.refresh(); // even a lifecycle refresh cannot turn it clean
    expect(r.marker()!.clean).toBe(false);
    r.facts.failed = false;
    r.notify();
    expect(r.marker()!.clean).toBe(true);
  });

  test('a change is announced BEFORE it happens: the listener runs synchronously and the marker is already dirty when the state would move', () => {
    const r = rig();
    r.monitor.start();
    const order: string[] = [];
    r.facts.pending = true; // what noteMutation() does, synchronously, before the state changes
    r.notify();
    order.push(`marker clean=${r.marker()!.clean}`);
    order.push('state changes here');
    expect(order).toEqual(['marker clean=false', 'state changes here']);
  });

  test('hidden follows the page, and is written without any other change', () => {
    const r = rig();
    r.monitor.start();
    r.facts.hidden = true;
    r.monitor.refresh(); // visibilitychange / pagehide / freeze
    expect(r.marker()).toMatchObject({ clean: true, hidden: true });
    r.facts.hidden = false;
    r.monitor.refresh();
    expect(r.marker()!.hidden).toBe(false);
  });

  test('an unchanged answer is not written again (no churn), and every real change raises seq', () => {
    const r = rig();
    r.monitor.start();
    const writes = r.facts.written.length;
    r.monitor.refresh();
    r.notify();
    expect(r.facts.written.length).toBe(writes);
    r.facts.hidden = true;
    r.monitor.refresh();
    expect(r.marker()!.seq).toBeGreaterThan(JSON.parse(r.facts.written[0]).seq);
  });

  test('a marker that could not be written is tried again on the next change', () => {
    const r = rig();
    r.facts.throwOnWrite = true;
    r.monitor.start();
    expect(r.marker()).toBeNull();
    r.facts.throwOnWrite = false;
    r.monitor.refresh();
    expect(r.marker()).toMatchObject({ clean: true });
  });
});

describe('who may write it', () => {
  test('a tab that is not the owner (stale, released, frozen-then-woken) never writes it', () => {
    const r = rig({ owner: false });
    r.monitor.start();
    r.monitor.refresh();
    expect(r.facts.written).toEqual([]);
  });

  test('a tab whose epoch is no longer the newest never writes it, even if it still feels like the owner', () => {
    const r = rig({ epoch: 3, storedEpoch: 4 });
    r.monitor.start();
    expect(r.facts.written).toEqual([]);
  });

  test('it never replaces a newer owner\'s marker', () => {
    const r = rig({ epoch: 3 });
    r.facts.store = JSON.stringify({ v: 1, epoch: 5, clean: false, hidden: false, unfinished: 0, at: 1, seq: 9 });
    r.monitor.start();
    expect(r.facts.written).toEqual([]);
    expect(JSON.parse(r.facts.store!).epoch).toBe(5);
  });

  test('after the owner stops monitoring, later changes write nothing', () => {
    const r = rig();
    r.monitor.start();
    r.monitor.stopMonitoring();
    const writes = r.facts.written.length;
    r.facts.pending = true;
    r.notify();
    expect(r.facts.written.length).toBe(writes);
  });
});

describe('when a reader may trust it (verifyMarker)', () => {
  const good: TabStatusMarker = { v: 1, epoch: 7, clean: true, hidden: true, unfinished: 0, at: 1, seq: 4 };
  const raw = (patch: Partial<TabStatusMarker> = {}) => JSON.stringify({ ...good, ...patch });

  test('verified only for the CURRENT owner\'s epoch, clean, hidden, with no unfinished work', () => {
    expect(verifyMarker(raw(), 7)).toMatchObject({ seq: 4 });
  });

  test.each([
    ['another owner\'s epoch (older)', raw({ epoch: 6 }), 7],
    ['another owner\'s epoch (newer)', raw({ epoch: 8 }), 7],
    ['not clean', raw({ clean: false }), 7],
    ['still visible', raw({ hidden: false }), 7],
    ['unfinished work', raw({ unfinished: 1 }), 7],
    ['no marker', null, 7],
    ['an unknown version', JSON.stringify({ ...good, v: 2 }), 7],
    ['damaged text', '{not json', 7],
    ['a missing field', JSON.stringify({ v: 1, epoch: 7, clean: true }), 7],
    ['no current epoch to compare with', raw(), null],
  ])('cannot be verified: %s', (_name, text, epoch) => {
    expect(verifyMarker(text as string | null, epoch as number | null)).toBeNull();
  });

  test('the key name is not a ProductivityPet data key', () => {
    expect(TAB_STATUS_KEY.startsWith('@ProductivityPet:')).toBe(false);
  });
});

describe('the work that makes a tab dirty (profiles.ts)', () => {
  test('tracked writes, announced changes, held queues and failed saves are all reported, and only cleared when they really ended', async () => {
    const storageModule = require('@react-native-async-storage/async-storage');
    const AsyncStorage = storageModule.default ?? storageModule;
    const profiles = require('@/utils/profiles') as typeof import('@/utils/profiles');
    let events = 0;
    const stop = profiles.subscribeToProfileWork(() => { events += 1; });
    expect(profiles.hasUnsettledWork()).toBe(false);

    const original = AsyncStorage.setItem;
    let release!: () => void;
    AsyncStorage.setItem = jest.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    const pending = profiles.writeScoped('@ProductivityPet:t1', 'x');
    expect(profiles.hasUnsettledWork()).toBe(true); // a write in flight
    release();
    await pending;
    await Promise.resolve();
    expect(profiles.hasUnsettledWork()).toBe(false);

    AsyncStorage.setItem = jest.fn(() => Promise.reject(new Error('quota')));
    expect(await profiles.writeScoped('@ProductivityPet:t2', 'y')).toBe(false);
    expect(profiles.hasFailedWrites()).toBe(true); // failed: never clean
    AsyncStorage.setItem = jest.fn(() => Promise.resolve());
    expect(await profiles.writeScoped('@ProductivityPet:t2', 'y')).toBe(true);
    expect(profiles.hasFailedWrites()).toBe(false); // replaced by one that worked

    profiles.noteMutation();
    expect(profiles.hasUnsettledWork()).toBe(true); // announced before it happens
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(profiles.hasUnsettledWork()).toBe(false);

    let finish!: () => void;
    profiles.holdDirty(new Promise<void>((resolve) => { finish = resolve; }));
    expect(profiles.hasUnsettledWork()).toBe(true);
    finish();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(profiles.hasUnsettledWork()).toBe(false);
    expect(events).toBeGreaterThan(5);
    stop();
    AsyncStorage.setItem = original;
  });
});
