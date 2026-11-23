import { useSyncExternalStore } from 'react';

// "Is the parent tutorial's content really inside an OPEN Parent Gate right now?" (Phase 13h-2)
//
// The parent tour's overlay is drawn by the parent shell (it has to cover the whole window, header included), which is OUTSIDE the Parent Gate. So the gate's decision is passed
// to it explicitly: every parent page renders a <ParentGateWitness /> as part of the content the Parent Gate lets through. The Parent Gate renders its content ONLY while the
// parent area is open (and, with a PIN, its recovery code is confirmed), so a witness exists exactly while that is true; the moment the area locks, the page content (and its
// witness) unmounts and the overlay hides on the same render. The overlay additionally checks parentTutorialContextAllowed (family mode, Main, unlocked, a PIN).
// This module holds one counter: no PIN, no session data, nothing else.

let witnesses = 0;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

// Called by <ParentGateWitness /> while it is mounted. Returns the function that removes it.
export function registerParentGateWitness(): () => void {
  witnesses += 1;
  emit();
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    witnesses = Math.max(0, witnesses - 1);
    emit();
  };
}

export function isParentGateWitnessed(): boolean {
  return witnesses > 0;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useParentGateWitnessed(): boolean {
  return useSyncExternalStore(subscribe, isParentGateWitnessed, isParentGateWitnessed);
}
