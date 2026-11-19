import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';

import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { TOY_POSE_BOB_MS, TOY_POSE_SWAY_MS } from '@/utils/toys/toy-pose';

// The pet playing with its toy during a toy session (see @/utils/toys/toy-pose.ts for the sizing and the numbers). One picture, moved as a whole: a small smooth bob (it rises from the
// floor and comes back, 2.4 s a cycle) and a very small sway (3.6 s a cycle, a different length so the two never move in lockstep). Both loop for as long as this is shown, run on the
// native driver (only transforms, so nothing is laid out again), and stop when it goes away. With reduced motion on, it stays still. Purely visual: not interactive and never saved.
export function ToyPlayingPose({
  source,
  left,
  top,
  width,
  height,
  bobPx,
  swayPx,
  label,
}: {
  source: number;
  left: number;
  top: number;
  width: number;
  height: number;
  bobPx: number;
  swayPx: number;
  label?: string;
}) {
  const reduced = useReducedMotion();
  const bob = useRef(new Animated.Value(0)).current;
  const sway = useRef(new Animated.Value(-1)).current;

  useEffect(() => {
    if (reduced) {
      bob.setValue(0);
      sway.setValue(0);
      return;
    }
    bob.setValue(0);
    sway.setValue(-1);
    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: TOY_POSE_BOB_MS / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: TOY_POSE_BOB_MS / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, { toValue: 1, duration: TOY_POSE_SWAY_MS / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(sway, { toValue: -1, duration: TOY_POSE_SWAY_MS / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    bobLoop.start();
    swayLoop.start();
    return () => {
      bobLoop.stop();
      swayLoop.stop();
    };
  }, [reduced, bob, sway]);

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLabel={label}
      style={{
        position: 'absolute',
        left,
        top,
        width,
        height,
        transform: [
          { translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -bobPx] }) },
          { translateX: sway.interpolate({ inputRange: [-1, 1], outputRange: [-swayPx, swayPx] }) },
        ],
      }}>
      <Image source={source} contentFit="contain" style={{ width: '100%', height: '100%' }} />
    </Animated.View>
  );
}
