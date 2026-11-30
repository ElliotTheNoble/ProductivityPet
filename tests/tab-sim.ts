import type { ChannelLike, LockManagerLike, LockRequestOptions, TabLockEnv } from '@/utils/web-tab-lock';

// A small simulation of several browser tabs of ONE origin, for testing the web tab lock. It models exactly what the lock relies on:
//  - Web Locks: an exclusive lock per name, granted first come first served, released when the callback's promise settles, with
//    `ifAvailable`. A tab that CRASHES or closes loses its lock and its queued requests at once (the browser does that). A FROZEN tab
//    keeps its lock and neither runs code nor receives messages until it thaws. `steal` revokes the holder's lock at once (the holder's
//    request() rejects when that tab next runs: at thaw for a frozen one). Only the "Switch to this tab" fallback may use it.
//  - BroadcastChannel: a message goes to every other open channel of the same name, in a later turn; a frozen tab gets its messages
//    when it thaws; a crashed tab gets none.
//  - A shared local storage (a plain Map), so tests can see which tab's writes landed.

type Entry = { tab: string; callback: (lock: unknown | null) => unknown; resolve: (value: unknown) => void; reject: (error: unknown) => void };

export type SimTab = {
  id: string;
  env: TabLockEnv;
  reloads: number;
  frozen: boolean;
  crashed: boolean;
};

export function createBrowserSim() {
  const holders = new Map<string, { tab: string; done: () => void; abort: (drainNext?: boolean) => void }>();
  const queues = new Map<string, Entry[]>();
  const channels: { tab: string; name: string; channel: ChannelLike; closed: boolean }[] = [];
  const frozenInbox = new Map<string, unknown[]>();
  const thawQueue = new Map<string, (() => void)[]>();
  const epochWatchers = new Map<string, Set<() => void>>();
  const tabs = new Map<string, SimTab>();
  const storage = new Map<string, string>();
  const log: string[] = [];
  let counter = 0;

  const tabIs = (id: string) => tabs.get(id)!;

  function drain(name: string): void {
    if (holders.has(name)) return;
    const queue = queues.get(name) ?? [];
    const next = queue.shift();
    if (!next) return;
    grant(name, next);
  }

  function grant(name: string, entry: Entry): void {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      if (holders.get(name)?.tab === entry.tab) holders.delete(name);
      drain(name);
    };
    const abort = (drainNext = true) => {
      // the lock was taken away: the holder's request() promise rejects (AbortError), as in a real browser
      if (finished) return;
      finished = true;
      if (holders.get(name)?.tab === entry.tab) holders.delete(name);
      const rejection = () => entry.reject(Object.assign(new Error('The lock request was aborted'), { name: 'AbortError' }));
      if (tabIs(entry.tab).frozen) thawQueue.set(entry.tab, [...(thawQueue.get(entry.tab) ?? []), rejection]);
      else rejection();
      if (drainNext) drain(name); // a steal does not let the queue go first: the stealer is granted at once
    };
    holders.set(name, { tab: entry.tab, done, abort });
    let result: unknown;
    try {
      result = entry.callback({ name });
    } catch (error) {
      done();
      entry.reject(error);
      return;
    }
    Promise.resolve(result).then(
      (value) => {
        done();
        entry.resolve(value);
      },
      (error) => {
        done();
        entry.reject(error);
      }
    );
  }

  function manager(tab: string): LockManagerLike {
    return {
      request(name: string, options: LockRequestOptions, callback: (lock: unknown | null) => unknown): Promise<unknown> {
        return new Promise((resolve, reject) => {
          if (tabIs(tab).crashed) return; // a dead tab never hears back
          const entry: Entry = { tab, callback, resolve, reject };
          if (options.steal) {
            // the browser's atomic takeover: the current holder loses the lock now; this request is granted first
            const held = holders.get(name);
            if (held) held.abort(false);
            grant(name, entry);
            return;
          }
          if (options.ifAvailable) {
            if (holders.has(name)) {
              Promise.resolve()
                .then(() => callback(null))
                .then(resolve, reject);
              return;
            }
            grant(name, entry);
            return;
          }
          const queue = queues.get(name) ?? [];
          queue.push(entry);
          queues.set(name, queue);
          drain(name);
        });
      },
    };
  }

  function deliver(to: string, name: string, data: unknown): void {
    const target = tabIs(to);
    if (target.crashed) return;
    if (target.frozen) {
      frozenInbox.set(to, [...(frozenInbox.get(to) ?? []), { name, data }]);
      return;
    }
    for (const c of channels) {
      if (c.tab === to && c.name === name && !c.closed) Promise.resolve().then(() => !tabIs(to).crashed && c.channel.onmessage?.({ data }));
    }
  }

  function openChannel(tab: string) {
    return (name: string): ChannelLike => {
      const channel: ChannelLike = {
        onmessage: null,
        postMessage(message: unknown) {
          log.push(`${tab} -> ${JSON.stringify(message)}`);
          for (const other of tabs.keys()) if (other !== tab) deliver(other, name, message);
        },
        close() {
          const record = channels.find((c) => c.channel === channel);
          if (record) record.closed = true;
        },
      };
      channels.push({ tab, name, channel, closed: false });
      return channel;
    };
  }

  type TabOptions = { secure?: boolean; webLocks?: boolean; broadcast?: boolean; storage?: 'ok' | 'throws'; startAttempts?: number; startRetryMs?: number; unansweredMs?: number; switchMs?: number; workingMs?: number; graceMs?: number; confirmMs?: number; fence?: boolean; onReload?: (tab: SimTab) => void };

  function newTab(options: TabOptions = {}): SimTab {
    const id = `tab-${(counter += 1)}`;
    const tab: SimTab = {
      id,
      reloads: 0,
      frozen: false,
      crashed: false,
      env: {
        secureContext: options.secure ?? true,
        locks: options.webLocks === false ? null : manager(id),
        openChannel: options.broadcast === false ? null : openChannel(id),
        probeStorage: () => {
          if (options.storage === 'throws') throw new Error('storage unavailable');
          return true;
        },
        newId: () => `doc-${id}`,
        reload: () => {
          tab.reloads += 1;
          options.onReload?.(tab);
        },
        setTimer: (run, ms) => setTimeout(run, ms),
        clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
        startAttempts: options.startAttempts ?? 3,
        startRetryMs: options.startRetryMs ?? 5,
        unansweredMs: options.unansweredMs ?? 30,
        switchMs: options.switchMs ?? 40,
        workingMs: options.workingMs ?? 400,
        graceMs: options.graceMs ?? 25,
        confirmMs: options.confirmMs ?? 10,
        ...(options.fence
          ? {
              readStatus: () => storage.get('status') ?? null, // the owner's durability marker (the monitor writes it into the same shared storage)
              readEpoch: () => (storage.has('epoch') ? Number(storage.get('epoch')) : null),
              writeEpoch: (epoch: number) => {
                storage.set('epoch', String(epoch));
                // other RUNNING tabs hear about it (a frozen one does not, until it thaws and reads it)
                for (const [other, set] of epochWatchers) if (other !== id && !tabIs(other).frozen && !tabIs(other).crashed) set.forEach((fn) => fn());
              },
              watchEpoch: (changed: () => void) => {
                const set = epochWatchers.get(id) ?? new Set<() => void>();
                set.add(changed);
                epochWatchers.set(id, set);
                return () => set.delete(changed);
              },
            }
          : {}),
      },
    };
    tabs.set(id, tab);
    return tab;
  }

  return {
    storage,
    log,
    newTab,
    holder: (name: string) => holders.get(name)?.tab ?? null,
    // the tab closes or crashes: its lock and queued requests go, its channels close
    crash(tab: SimTab): void {
      tab.crashed = true;
      for (const [name, held] of holders) if (held.tab === tab.id) held.done(), holders.delete(name);
      for (const [name, queue] of queues) queues.set(name, queue.filter((entry) => entry.tab !== tab.id));
      for (const c of channels) if (c.tab === tab.id) c.closed = true;
      for (const name of holders.keys()) drain(name);
      for (const name of queues.keys()) drain(name);
    },
    // the tab stops running (browser freezing): it keeps its lock, hears nothing until thaw()
    freeze(tab: SimTab): void {
      tab.frozen = true;
    },
    thaw(tab: SimTab): void {
      tab.frozen = false;
      const inbox = frozenInbox.get(tab.id) ?? [];
      frozenInbox.delete(tab.id);
      // a thawed tab runs whatever was waiting: first what it was sent, then the news that its lock was revoked
      for (const item of inbox as { name: string; data: unknown }[]) deliver(tab.id, item.name, item.data);
      for (const run of thawQueue.get(tab.id) ?? []) run();
      thawQueue.delete(tab.id);
    },
    // something that is NOT this app (devtools, another script) takes the lock away from its holder
    externalSteal(name: string): void {
      holders.get(name)?.abort();
    },
  };
}

export const settle = async (ms = 30) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
};
