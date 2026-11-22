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

// `ids` is one target or several that live in the same scroll view (Stats has five). Pass a constant (module-level) array so the registration is not redone on every render.
// `options.margin` is how much room to leave between the top of the visible page and the revealed item (default 12): a screen whose tutorial message sits above the lit section asks for more, so the message has room and never covers the section. Pass a constant object.
export function useTutorialScrollReveal(ids: TutorialTargetId | readonly TutorialTargetId[], scrollRef: RefObject<ScrollView | null>, options?: { margin?: number }) {
  const offset = useRef(0);
  // How many screen pixels the page moves for one unit of scroll offset. It is 1 everywhere except a large desktop window on the web, where the screen's content is magnified by CSS `zoom`
  // (1.5): there one unit of scroll moves the page by 1.5 screen pixels, while measuring gives screen pixels. It is learned from what a scroll actually did (so no zoom value is hard-coded),
  // and the reveal then checks where the section really ended up and corrects itself (at most three tries).
  const scale = useRef(1);
  useEffect(() => {
    const list = typeof ids === 'string' ? [ids] : ids;
    const removers = list.map((id) =>
      registerTutorialReveal(id, async () => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const [item, viewport] = await Promise.all([measureTutorialTarget(id), measureNode(scrollRef.current as unknown as Measurable)]);
          if (!item || !viewport) return;
          const here = offset.current * scale.current; // where the page is, in screen pixels
          const wanted = revealScrollTop(item, { top: viewport.y, height: viewport.height }, here, options?.margin);
          const deltaScreen = wanted - here;
          if (Math.abs(deltaScreen) < 2) return; // the section is where it should be
          const from = offset.current;
          const to = Math.max(0, from + deltaScreen / scale.current);
          if (Math.abs(to - from) < 0.5) return; // already at the top of the page
          scrollRef.current?.scrollTo({ y: to, animated: false });
          offset.current = to;
          await new Promise<void>((resolve) => setTimeout(resolve, 80)); // let the scrolled screen settle before it is measured
          const after = await measureTutorialTarget(id);
          const moved = after ? item.y - after.y : 0;
          if (Math.abs(to - from) >= 20 && Math.abs(moved) >= 20) {
            const learned = moved / (to - from);
            if (learned > 0.5 && learned < 4) scale.current = learned;
          }
        }
      })
    );
    return () => removers.forEach((remove) => remove());
  }, [ids, scrollRef, options]);
  return {
    scrollEventThrottle: 16,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
  };
}
