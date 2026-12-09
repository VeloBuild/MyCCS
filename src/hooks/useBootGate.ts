import { useEffect, useState } from 'react';

export const BOOT_GATE_TIMEOUT_MS = 4000;

export interface BootGateInputs {
  prefsHydrated: boolean;
  cacheRestored: boolean;
  sessionSettled: boolean;
  timeoutMs?: number;
}

export interface BootGateState {
  ready: boolean;
  timedOut: boolean;
}

/**
 * Combines the launch gates. `ready` turns true once every gate has settled
 * or the timeout has elapsed, and stays true afterwards.
 */
export function useBootGate({
  prefsHydrated,
  cacheRestored,
  sessionSettled,
  timeoutMs = BOOT_GATE_TIMEOUT_MS,
}: BootGateInputs): BootGateState {
  const [timedOut, setTimedOut] = useState(false);
  const allSettled = prefsHydrated && cacheRestored && sessionSettled;

  useEffect(() => {
    if (allSettled) {
      return undefined;
    }
    const timer = setTimeout(() => setTimedOut(true), timeoutMs);
    return () => clearTimeout(timer);
  }, [allSettled, timeoutMs]);

  return { ready: allSettled || timedOut, timedOut };
}
