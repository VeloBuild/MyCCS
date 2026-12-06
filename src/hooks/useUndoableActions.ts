import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export interface UndoableToast {
  id: string;
  message: string;
  undoLabel?: string;
}

export interface TriggerUndoableActionParams {
  id: string;
  message: string;
  undoLabel?: string;
  onOptimisticApply: () => void;
  onUndo: () => void;
  onCommit: () => Promise<void> | void;
  onCommitError?: (error: unknown) => void;
}

export interface UseUndoableActionsOptions {
  timeoutMs?: number;
}

export interface UseUndoableActionsResult {
  activeToast: UndoableToast | null;
  triggerUndoableAction: (params: TriggerUndoableActionParams) => void;
  undo: () => void;
  dismiss: () => void;
}

interface PendingUndoableAction extends TriggerUndoableActionParams {
  timer: ReturnType<typeof setTimeout> | null;
  settled: boolean;
}

const DEFAULT_TIMEOUT_MS = 5000;

function announceAccessibility(message: string): void {
  try {
    AccessibilityInfo.announceForAccessibility?.(message);
  } catch {
    // Ignore announcement failures in non-native environments.
  }
}

export function useUndoableActions(
  options?: UseUndoableActionsOptions
): UseUndoableActionsResult {
  const timeoutMs = Math.max(0, options?.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const [activeToast, setActiveToast] = useState<UndoableToast | null>(null);
  const pendingRef = useRef<PendingUndoableAction | null>(null);
  const mountedRef = useRef(true);

  const commitPendingAction = useCallback((action: PendingUndoableAction) => {
    if (action.settled) {
      return;
    }
    action.settled = true;

    if (action.timer !== null) {
      clearTimeout(action.timer);
      action.timer = null;
    }

    if (pendingRef.current === action) {
      pendingRef.current = null;
      if (mountedRef.current) {
        setActiveToast(null);
      }
    }

    void (async () => {
      try {
        await action.onCommit();
      } catch (error) {
        action.onUndo();
        action.onCommitError?.(error);
      }
    })();
  }, []);

  const triggerUndoableAction = useCallback(
    (params: TriggerUndoableActionParams) => {
      const previous = pendingRef.current;
      if (previous && !previous.settled) {
        pendingRef.current = null;
        commitPendingAction(previous);
      }

      params.onOptimisticApply();

      const nextPending: PendingUndoableAction = {
        ...params,
        timer: null,
        settled: false,
      };

      pendingRef.current = nextPending;

      if (mountedRef.current) {
        setActiveToast({
          id: params.id,
          message: params.message,
          undoLabel: params.undoLabel,
        });
      }

      announceAccessibility(`${params.message}. Undo available.`);

      nextPending.timer = setTimeout(() => {
        commitPendingAction(nextPending);
      }, timeoutMs);
    },
    [commitPendingAction, timeoutMs]
  );

  const undo = useCallback(() => {
    const current = pendingRef.current;
    if (!current || current.settled) {
      return;
    }

    current.settled = true;
    if (current.timer !== null) {
      clearTimeout(current.timer);
      current.timer = null;
    }

    pendingRef.current = null;
    if (mountedRef.current) {
      setActiveToast(null);
    }

    current.onUndo();
    announceAccessibility('Action undone.');
  }, []);

  const dismiss = useCallback(() => {
    const current = pendingRef.current;
    if (!current || current.settled) {
      return;
    }

    commitPendingAction(current);
  }, [commitPendingAction]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const current = pendingRef.current;
      if (current && !current.settled) {
        pendingRef.current = null;
        commitPendingAction(current);
      }
    };
  }, [commitPendingAction]);

  return {
    activeToast,
    triggerUndoableAction,
    undo,
    dismiss,
  };
}
