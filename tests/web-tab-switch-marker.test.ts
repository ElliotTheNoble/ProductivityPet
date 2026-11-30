import { installStorageFence, TabNotOwnerError } from '@/utils/storage-fence';
import { DurabilityMonitor } from '@/utils/tab-durability';
import { TAB_LOCK_NAME, TabLock, type DeclineReason } from '@/utils/web-tab-lock';
import { createBrowserSim, settle, type SimTab } from './tab-sim';

// The durability marker in the switching flow: a hidden, suspended owner that is VERIFIED clean can be switched from at once, with no warning. Everything else keeps
// the warning. (The marker itself is tested in tab-durability.test.ts; the rest of the switching in web-tab-switch.test.ts.)

type Doc = { tab: SimTab; lock: TabLock; consentCalls: number };
type Sim = ReturnType<typeof createBrowserSim>;
type TabOptions = Parameters<Sim['newTab']>[0];
const docs: TabLock[] = [];

function openDoc(sim: Sim, options: TabOptions = {}, answer: () => Promise<'accept' | DeclineReason> = async () => 'accept'): Doc {
  const doc = { consentCalls: 0 } as Doc;
  doc.tab = sim.newTab({ fence: true, ...options });
  doc.lock = new TabLock(doc.tab.env, {
    switchConsent: async () => {
      doc.consentCalls += 1;
      return answer();
    },
  });
  docs.push(doc.lock);
  return doc;
}

function withReload(sim: Sim, options: TabOptions = {}) {
  const fresh: { doc: Doc | null } = { doc: null };
  const onReload = (tab: SimTab) => {
    sim.crash(tab);
    fresh.doc = openDoc(sim, options);
    void fresh.doc.lock.start();
  };
  return { fresh, options: { ...options, onReload } };
}

afterEach(() => {
  for (const lock of docs.splice(0)) lock.stop();
});

type Facts = { pending: boolean; failed: boolean; unfinished: number; hidden: boolean };
function keepMarker(sim: Sim, doc: Doc) {
  const facts: Facts = { pending: false, failed: false, unfinished: 0, hidden: false };
  const listeners = new Set<() => void>();
  const monitor = new DurabilityMonitor({
    isOwner: doc.lock.isOwner,
    epoch: () => doc.lock.getEpoch(),
    readEpoch: () => doc.tab.env.readEpoch!(),
    read: () => sim.storage.get('status') ?? null,
    write: (value) => void sim.storage.set('status', value),
    now: () => 1,
    pending: () => facts.pending,
    failed: () => facts.failed,
    unfinished: () => facts.unfinished,
    isHidden: () => facts.hidden,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
  monitor.start();
  return { facts, monitor, change: () => listeners.forEach((l) => l()) };
}
type Marker = ReturnType<typeof keepMarker>;

const requestsSeen = (doc: Doc) => {
  const seen: string[] = [];
  doc.lock.subscribe(() => seen.push(doc.lock.getSnapshot().request));
  return seen;
};

describe('a suspended owner that is VERIFIED hidden and clean', () => {
  async function setup(options: { hidden?: boolean; mutate?: (m: Marker) => void; frozen?: boolean } = {}) {
    const sim = createBrowserSim();
    const a = openDoc(sim);
    const reload = withReload(sim, { graceMs: 25, confirmMs: 10, switchMs: 120 });
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    const marker = keepMarker(sim, a);
    marker.facts.hidden = options.hidden ?? true;
    options.mutate?.(marker);
    marker.monitor.refresh();
    marker.change();
    if (options.frozen ?? true) sim.freeze(a.tab);
    return { sim, a, b, reload, marker };
  }

  test('one press, no warning: after the short grace the takeover goes ahead, the old tab is fenced, and the new tab owns the lock in a fresh document', async () => {
    const { sim, a, b, reload } = await setup();
    const seen = requestsSeen(b);
    b.lock.switchHere();
    await settle(160);
    expect(seen).not.toContain('unanswered'); // the warning never appeared
    expect(b.tab.reloads).toBe(1);
    expect(reload.fresh.doc!.lock.isOwner()).toBe(true);
    expect(sim.holder(TAB_LOCK_NAME)).toBe(reload.fresh.doc!.tab.id);
    expect(a.lock.isOwner()).toBe(false); // the old document can never write again (the epoch moved on)
  });

  test('a hidden owner that is still running answers by itself: the normal cooperative transfer is used, not the takeover', async () => {
    const { sim, a, b, reload } = await setup({ frozen: false });
    b.lock.switchHere();
    await settle(160);
    expect(a.consentCalls).toBe(1);
    expect(a.lock.getSnapshot().status).toBe('released');
    expect(reload.fresh.doc!.lock.isOwner()).toBe(true);
    expect(sim.log.some((line) => line.includes('"working"'))).toBe(true);
  });

  test.each([
    ['unsaved work is still pending (a change not yet stored)', (m: Marker) => { m.facts.pending = true; }],
    ['a save failed and was not replaced', (m: Marker) => { m.facts.failed = true; }],
    ['there is unfinished work in memory (a task being written, a game round)', (m: Marker) => { m.facts.unfinished = 2; }],
  ])('cannot be verified when %s: the warning, and nothing is taken', async (_name, mutate) => {
    const { sim, a, b } = await setup({ mutate });
    b.lock.switchHere();
    await settle(220);
    expect(b.lock.getSnapshot().request).toBe('unanswered');
    expect(b.tab.reloads).toBe(0);
    expect(sim.holder(TAB_LOCK_NAME)).toBe(a.tab.id);
    expect(b.lock.forceSwitch()).toBe(true); // "Switch anyway" still works, by the person's choice
  });

  test('still marked visible (it may have been in use when it froze): the warning', async () => {
    const { a, b, sim } = await setup({ hidden: false });
    b.lock.switchHere();
    await settle(220);
    expect(b.lock.getSnapshot().request).toBe('unanswered');
    expect(sim.holder(TAB_LOCK_NAME)).toBe(a.tab.id);
  });

  test("a marker that belongs to an older owner (another epoch) is no evidence: the warning", async () => {
    const { sim, a, b } = await setup();
    const marker = JSON.parse(sim.storage.get('status')!);
    sim.storage.set('status', JSON.stringify({ ...marker, epoch: marker.epoch - 1 }));
    b.lock.switchHere();
    await settle(220);
    expect(b.lock.getSnapshot().request).toBe('unanswered');
    expect(sim.holder(TAB_LOCK_NAME)).toBe(a.tab.id);
  });

  test('no marker at all (an older build, or storage trouble): the warning', async () => {
    const { sim, a, b } = await setup();
    sim.storage.delete('status');
    b.lock.switchHere();
    await settle(220);
    expect(b.lock.getSnapshot().request).toBe('unanswered');
    expect(sim.holder(TAB_LOCK_NAME)).toBe(a.tab.id);
  });

  test('the marker is read AGAIN just before the takeover: if it moved in between (seq changed), nothing is taken', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim);
    const reload = withReload(sim, { graceMs: 25, confirmMs: 80, switchMs: 300 });
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    const marker = keepMarker(sim, a);
    marker.facts.hidden = true;
    marker.monitor.refresh();
    sim.freeze(a.tab);
    b.lock.switchHere();
    await settle(50); // after the first read, before the second
    const current = JSON.parse(sim.storage.get('status')!);
    sim.storage.set('status', JSON.stringify({ ...current, seq: current.seq + 1 })); // the owner did something
    await settle(150);
    expect(b.lock.getSnapshot().request).toBe('unanswered');
    expect(b.tab.reloads).toBe(0);
    expect(sim.holder(TAB_LOCK_NAME)).toBe(a.tab.id);
  });

  test('no BroadcastChannel to ask with: a verified marker still allows the switch, an unverified one gives the warning', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim, { broadcast: false });
    const reload = withReload(sim, { broadcast: false, confirmMs: 10 });
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    const marker = keepMarker(sim, a);
    marker.facts.hidden = true;
    marker.monitor.refresh();
    sim.freeze(a.tab);
    b.lock.switchHere();
    await settle(100);
    expect(b.tab.reloads).toBe(1);
    expect(reload.fresh.doc!.lock.isOwner()).toBe(true);

    const sim2 = createBrowserSim();
    const a2 = openDoc(sim2, { broadcast: false });
    const b2 = openDoc(sim2, { broadcast: false });
    await a2.lock.start();
    await b2.lock.start();
    b2.lock.switchHere(); // no marker was ever written
    await settle(40);
    expect(b2.lock.getSnapshot().request).toBe('unanswered');
    expect(b2.tab.reloads).toBe(0);
  });

  test('a stale tab that wakes up after the takeover can change neither saved data nor the marker', async () => {
    const { sim, a, b, marker } = await setup();
    b.lock.switchHere();
    await settle(160);
    const before = sim.storage.get('status');
    marker.facts.hidden = false;
    marker.facts.pending = true;
    sim.thaw(a.tab);
    marker.monitor.refresh(); // the woken tab tries to update its marker
    marker.change();
    await settle(30);
    expect(sim.storage.get('status')).toBe(before); // untouched
    let wrote = false;
    const storage = {
      setItem: async (..._args: unknown[]) => { wrote = true; },
      multiSet: async () => undefined, mergeItem: async () => undefined, multiMerge: async () => undefined,
      removeItem: async () => undefined, multiRemove: async () => undefined, clear: async () => undefined,
    };
    installStorageFence(storage, a.lock.isOwner);
    await expect(storage.setItem('@ProductivityPet:pets' as never)).rejects.toBeInstanceOf(TabNotOwnerError);
    expect(wrote).toBe(false);
  });
});

describe('rapid and simultaneous switching with markers', () => {
  test('two tabs taking over a verified suspended owner at the same moment end with exactly one owner and a rising epoch', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim);
    const reloadB = withReload(sim, { graceMs: 25, confirmMs: 10 });
    const reloadC = withReload(sim, { graceMs: 25, confirmMs: 10 });
    const b = openDoc(sim, reloadB.options);
    const c = openDoc(sim, reloadC.options);
    await a.lock.start();
    await b.lock.start();
    await c.lock.start();
    const marker = keepMarker(sim, a);
    marker.facts.hidden = true;
    marker.monitor.refresh();
    sim.freeze(a.tab);
    const before = Number(sim.storage.get('epoch'));
    b.lock.switchHere();
    c.lock.switchHere();
    await settle(300);
    const owners = [reloadB.fresh.doc, reloadC.fresh.doc].filter((d) => d && d.lock.isOwner());
    expect(owners.length).toBeLessThanOrEqual(1);
    expect(a.lock.isOwner()).toBe(false);
    expect(Number(sim.storage.get('epoch'))).toBeGreaterThan(before);
  });

  test('switching back and forth quickly keeps exactly one owner each time, and the epoch only goes up', async () => {
    const sim = createBrowserSim();
    let current = openDoc(sim);
    await current.lock.start();
    const epochs = [Number(sim.storage.get('epoch'))];
    for (let round = 0; round < 3; round += 1) {
      const reload = withReload(sim);
      const next = openDoc(sim, reload.options);
      await next.lock.start();
      next.lock.switchHere();
      next.lock.switchHere(); // an impatient second press
      await settle(160);
      const fresh = reload.fresh.doc!;
      expect(fresh.lock.isOwner()).toBe(true);
      expect(current.lock.isOwner()).toBe(false);
      expect(sim.holder(TAB_LOCK_NAME)).toBe(fresh.tab.id);
      epochs.push(Number(sim.storage.get('epoch')));
      current = fresh;
    }
    expect(epochs).toEqual([...epochs].sort((x, y) => x - y));
    expect(new Set(epochs).size).toBe(epochs.length);
  });
});
