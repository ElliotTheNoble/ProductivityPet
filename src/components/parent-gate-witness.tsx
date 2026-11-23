import { useEffect } from 'react';

import { registerParentGateWitness } from '@/utils/parent-tutorial-gate';

// Rendered by every parent page INSIDE the Parent Gate's content: it exists only while the gate lets that content through (see @/utils/parent-tutorial-gate.ts). It draws nothing.
export function ParentGateWitness() {
  useEffect(() => registerParentGateWitness(), []);
  return null;
}
