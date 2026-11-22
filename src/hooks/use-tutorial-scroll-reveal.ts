import { useEffect, useRef, type RefObject } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';

import type { TutorialTargetId } from '@/utils/tutorial-steps';
import { revealScrollTop } from '@/utils/tutorial-layout';
import { measureTutorialTarget, registerTutorialReveal } from '@/utils/tutorial-targets';

// For a screen that scrolls (Tasks, Pet Care & Alerts, Stats): while the screen is on show, the tutorial can ask it to scroll a highlighted item into view BEFORE the item is measured
// (see "reveal hooks" in @/utils/tutorial-targets.ts), so the glow never points at something below the fold, and the player (who cannot scroll while the dim layer is up) is never stuck.
// The hook only moves this screen's own scroll position: it reads and writes no data. Spread the returned props on the ScrollView (they keep track of where it is scrolled to):
//
//   const scrollRef = useRef<ScrollView>(null);
//   const tutorialScroll = useTutorialScrollReveal('tasks-list', scrollRef);
//   <ScrollView ref={scrollRef} {...tutorialScroll} ...>

type Measurable = { measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void };

function measureNode(node: Measurable | null | undefined): Promise<{ x: number; y: number; width: number; height: number } | null> {
  return new Promise((resolve) => {
    if (!node || typeof node.measureInWindow !== 'function') return resolve(null);
    let done = false;
    const finish = (value: { x: number; y: number; width: number; height: number } | null) => {
      if (!done) {
        done = true;
        resolve(value);
      }
    };
    try {
      node.measureInWindow((x, y, width, height) => finish([x, y, width, height].every(Number.isFinite) ? { x, y, width, height } : null));
    } catch {
      finish(null);
    }
    setTimeout(() => finish(null), 300);
  });
}

export function useTutorialScrollReveal(id: TutorialTargetId, scrollRef: RefObject<ScrollView | null>) {
  const offset = useRef(0);
  useEffect(
    () =>
      registerTutorialReveal(id, async () => {
        const [item, viewport] = await Promise.all([measureTutorialTarget(id), measureNode(scrollRef.current as unknown as Measurable)]);
        if (!item || !viewport) return;
        const next = revealScrollTop(item, { top: viewport.y, height: viewport.height }, offset.current);
        if (next === offset.current) return;
        scrollRef.current?.scrollTo({ y: next, animated: false });
        offset.current = next;
        await new Promise<void>((resolve) => setTimeout(resolve, 80)); // let the scrolled screen settle before it is measured
      }),
    [id, scrollRef]
  );
  return {
    scrollEventThrottle: 16,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
  };
}
