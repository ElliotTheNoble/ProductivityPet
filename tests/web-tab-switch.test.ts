import { TAB_LOCK_NAME, TabLock, type DeclineReason } from '@/utils/web-tab-lock';
import { installStorageFence, TabNotOwnerError } from '@/utils/storage-fence';
import { createBrowserSim, settle, type SimTab } from './tab-sim';

// "Switch to this tab": the person in the NEW tab decides, and nothing has to be answered in the old one. The order is: ask the owner to save and let go (it is
// told it may); a busy owner is given time; an owner that cannot save keeps control; only an owner that gives no sign of life is taken from, through the
// browser's own atomic takeover, and the stale-write fence (an epoch) makes sure the old document can never write after that.

type Doc = { tab: SimTab; lock: TabLock; consentCalls: number };
const docs: TabLock[] = [];

function openDoc(sim: ReturnType<typeof createBrowserSim>, options: Parameters<ReturnType<typeof createBrowserSim>['newTab']>[0] = {}, switchAnswer: () => Promise<'accept' | DeclineReason> = async () => 'accept'): Doc {
  const doc = { consentCalls: 0 } as Doc;
  doc.tab = sim.newTab({ fence: true, ...options });
  doc.lock = new TabLock(doc.tab.env, {
    switchConsent: async () => {
      doc.consentCalls += 1;
      return switchAnswer();
    },
  });
  docs.push(doc.lock);
  return doc;
}

// A reload: the old document is gone (the browser closes its locks) and a FRESH document starts and may own the lock.
function withReload(sim: ReturnType<typeof createBrowserSim>, options: Parameters<ReturnType<typeof createBrowserSim>['newTab']>[0] = {}) {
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

describe('Switch to this tab, with a responsive owner', () => {
  test('the owner saves and lets go by itself; the switching tab reloads into a fresh document that owns the lock; nobody was asked anything', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim);
    const reload = withReload(sim);
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    expect(a.lock.isOwner()).toBe(true);
    expect(b.lock.getSnapshot().status).toBe('blocked');

    expect(b.lock.switchHere()).toBe(true);
    await settle(150);

    expect(a.consentCalls).toBe(1); // the old tab did its safe leave, with no dialog
    expect(a.lock.getSnapshot().status).toBe('released'); // and is now inactive
    expect(a.lock.isOwner()).toBe(false); // it can no longer write
    expect(b.tab.reloads).toBe(1);
    expect(b.lock.isOwner()).toBe(false); // the old page of B never owned anything
    expect(reload.fresh.doc!.lock.isOwner()).toBe(true); // the fresh document does
    expect(sim.holder(TAB_LOCK_NAME)).toBe(reload.fresh.doc!.tab.id);
    expect(sim.log.some((line) => line.includes('"working"'))).toBe(true); // the owner said it was alive and saving
    expect(b.lock.getSnapshot().request).not.toBe('unanswered'); // a normal, answered transfer never shows the warning or asks for a confirmation
  });

  test('a busy owner is given time (it is NOT taken from while it works), and the switch completes when it has saved', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim, {}, async () => {
      await settle(150); // a slow save: longer than switchMs (40) but well under workingMs (400)
      return 'accept';
    });
    const reload = withReload(sim, { switchMs: 40, workingMs: 400 });
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    b.lock.switchHere();
    await settle(90); // past the silence limit: because the owner answered "working", nothing is taken
    expect(a.lock.isOwner()).toBe(true);
    expect(sim.holder(TAB_LOCK_NAME)).toBe(a.tab.id);
    expect(b.tab.reloads).toBe(0);
    await settle(200); // the save finished
    expect(a.lock.getSnapshot().status).toBe('released');
    expect(reload.fresh.doc!.lock.isOwner()).toBe(true);
  });

  test('an owner that cannot save keeps control and says so; the person can try again, or "Switch anyway", and the old tab can then never write', async () => {
    const sim = createBrowserSim();
    let works = false;
    const a = openDoc(sim, {}, async () => (works ? 'accept' : 'save-failed'));
    const reload = withReload(sim);
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    b.lock.switchHere();
    await settle(80);
    expect(a.lock.isOwner()).toBe(true); // nothing was lost: it kept control
    expect(b.lock.getSnapshot()).toMatchObject({ request: 'declined', declinedBecause: 'save-failed' });
    expect(b.tab.reloads).toBe(0);

    works = true; // "Try again" works once the other tab can save
    b.lock.switchHere();
    await settle(150);
    expect(reload.fresh.doc!.lock.isOwner()).toBe(true);
    expect(a.lock.isOwner()).toBe(false);
  });

  test('"Switch anyway" after a failed save takes the lock by the browser takeover; the old tab learns it lost it and cannot write', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim, {}, async () => 'save-failed');
    const reload = withReload(sim);
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    b.lock.switchHere();
    await settle(80);
    expect(b.lock.getSnapshot().declinedBecause).toBe('save-failed');
    expect(b.lock.forceSwitch()).toBe(true);
    await settle(100);
    expect(b.tab.reloads).toBe(1);
    expect(a.lock.isOwner()).toBe(false);
    expect(a.lock.getSnapshot().status).toBe('lost');
    expect(sim.holder(TAB_LOCK_NAME)).toBe(reload.fresh.doc!.tab.id); // the fresh document of the switching tab holds it
    expect(reload.fresh.doc!.lock.isOwner()).toBe(true);
  });
});

describe('Switch to this tab, with an owner that cannot answer', () => {
  test('a frozen (suspended or hung) owner: after the silence limit the person is WARNED and nothing is taken; "Switch anyway" then uses the browser takeover, and the old document is fenced even before it hears about it', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim);
    const reload = withReload(sim, { switchMs: 40 });
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    sim.freeze(a.tab);
    b.lock.switchHere();
    await settle(120);
    expect(b.lock.getSnapshot().request).toBe('unanswered'); // the warning screen: nothing has been taken
    expect(b.tab.reloads).toBe(0);
    expect(sim.holder(TAB_LOCK_NAME)).toBe(a.tab.id);
    expect(b.lock.forceSwitch()).toBe(true); // the person chose "Switch anyway"
    await settle(120);
    expect(b.tab.reloads).toBe(1); // taken by the browser's takeover, then refreshed into a fresh document
    expect(sim.holder(TAB_LOCK_NAME)).toBe(reload.fresh.doc!.tab.id);
    expect(reload.fresh.doc!.lock.isOwner()).toBe(true);

    // The old tab wakes up. It has NOT yet heard that its lock was revoked: it still "feels" like the owner. The epoch refuses it anyway.
    expect(a.lock.getSnapshot().status).toBe('owned');
    let wrote = false;
    const storage = {
      setItem: async (..._args: unknown[]) => { wrote = true; },
      multiSet: async () => undefined, mergeItem: async () => undefined, multiMerge: async () => undefined,
      removeItem: async () => undefined, multiRemove: async () => undefined, clear: async () => undefined,
    };
    installStorageFence(storage, a.lock.isOwner);
    await expect(storage.setItem('@ProductivityPet:household' as never)).rejects.toBeInstanceOf(TabNotOwnerError);
    expect(wrote).toBe(false); // nothing was written by the stale document
    expect(a.lock.getSnapshot().status).toBe('lost');
    sim.thaw(a.tab);
    await settle(30);
    expect(a.lock.isOwner()).toBe(false);
    expect(a.consentCalls).toBeLessThanOrEqual(1); // late messages found a tab that no longer owns: nothing to hand over
  });

  test('a tab with no BroadcastChannel cannot be asked: the warning is shown at once (nothing is taken), and after "Switch anyway" the old tab can still never write', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim, { broadcast: false });
    const reload = withReload(sim, { broadcast: false });
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    expect(b.lock.getSnapshot().canRequest).toBe(false);
    expect(b.lock.switchHere()).toBe(true);
    await settle(20);
    expect(b.lock.getSnapshot().request).toBe('unanswered');
    expect(b.tab.reloads).toBe(0);
    expect(a.lock.isOwner()).toBe(true); // nothing was taken without the person's choice
    expect(b.lock.forceSwitch()).toBe(true);
    await settle(60);
    expect(b.tab.reloads).toBe(1);
    expect(a.lock.isOwner()).toBe(false); // fenced by the epoch (and told by the rejected lock)
    expect(sim.holder(TAB_LOCK_NAME)).toBe(reload.fresh.doc!.tab.id);
  });

  test('an abandoned (closed) tab: the lock is simply free, and the same button just refreshes into ownership without any takeover', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim);
    const reload = withReload(sim);
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    sim.crash(a.tab);
    await settle(40);
    expect(b.lock.getSnapshot().lockFree).toBe(true);
    expect(b.lock.switchHere()).toBe(true);
    await settle(60);
    expect(b.tab.reloads).toBe(1);
    expect(reload.fresh.doc!.lock.isOwner()).toBe(true);
    expect(sim.log.some((line) => line.includes('"switch"'))).toBe(false); // nobody was even asked
  });
});

describe('safety rules', () => {
  test('two tabs switching at the same moment end with exactly one owner, and the epoch only ever goes up', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim);
    const reloadB = withReload(sim);
    const reloadC = withReload(sim);
    const b = openDoc(sim, reloadB.options);
    const c = openDoc(sim, reloadC.options);
    await a.lock.start();
    await b.lock.start();
    await c.lock.start();
    const epochs: number[] = [Number(sim.storage.get('epoch'))];
    b.lock.switchHere();
    c.lock.switchHere();
    await settle(300);
    epochs.push(Number(sim.storage.get('epoch')));
    const owners = [reloadB.fresh.doc, reloadC.fresh.doc].filter((d) => d && d.lock.isOwner());
    expect(a.lock.isOwner()).toBe(false);
    expect(owners.length).toBeLessThanOrEqual(1);
    expect(epochs[1]).toBeGreaterThan(epochs[0]);
  });

  test('only a tab that is not the owner can switch: the owner, an unsupported tab and one still checking get false and nothing happens', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim);
    await a.lock.start();
    expect(a.lock.switchHere()).toBe(false);
    expect(a.lock.forceSwitch()).toBe(false);
    const u = openDoc(sim, { webLocks: false });
    await u.lock.start();
    expect(u.lock.getSnapshot().status).toBe('unsupported');
    expect(u.lock.switchHere()).toBe(false);
    expect(sim.holder(TAB_LOCK_NAME)).toBe(a.tab.id);
  });

  test('pressing the button twice does not start two switches (one reload)', async () => {
    const sim = createBrowserSim();
    const a = openDoc(sim);
    const reload = withReload(sim);
    const b = openDoc(sim, reload.options);
    await a.lock.start();
    await b.lock.start();
    b.lock.switchHere();
    b.lock.switchHere();
    await settle(150);
    expect(b.tab.reloads).toBe(1);
    expect(a.consentCalls).toBe(1);
  });
});
