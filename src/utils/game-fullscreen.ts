import { useSyncExternalStore } from 'react';

// A mini-game that is being played takes the whole screen: the normal ProductivityPet header (logo, tabs, Paw Tokens, bell) is hidden while one is
// open, so the game area gets all the room (important in landscape on a phone). The Mini-Games screen turns this on when a game opens and off again
// when the game is left or the screen goes away (see mini-games-screen.tsx); the app header reads it (see app-header.tsx). Nothing is saved: it is
// only an in-memory flag.
let active = false;
const listeners = new Set<() => void>();

export function setGameFullscreen(next: boolean): void {
  if (active === next) return;
  active = next;
  listeners.forEach((listener) => listener());
}

export function isGameFullscreen(): boolean {
  return active;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useGameFullscreen(): boolean {
  return useSyncExternalStore(subscribe, isGameFullscreen, () => false);
}
