import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

/**
 * Realtime auto-refresh: subscribes to Supabase `postgres_changes` and/or
 * `broadcast` bindings and calls `onChange` (debounced). Payloads are never
 * trusted as data — they only signal "something changed, refetch". RLS still
 * governs both the realtime delivery and the subsequent refetch.
 */

export type RealtimeBinding =
  | {
      type: 'postgres_changes';
      table: string;
      schema?: string;
      event?: '*' | 'INSERT' | 'UPDATE' | 'DELETE';
      filter?: string;
    }
  | { type: 'broadcast'; event: string };

export interface RealtimeChannelLike {
  on(
    type: string,
    filter: Record<string, unknown>,
    callback: (payload: unknown) => void
  ): RealtimeChannelLike;
  subscribe(callback?: (status: string, err?: unknown) => void): unknown;
}

export interface RealtimeClientLike {
  channel(
    name: string,
    opts?: { config?: Record<string, unknown> }
  ): RealtimeChannelLike;
  removeChannel(channel: RealtimeChannelLike): unknown;
}

export interface UseRealtimeRefreshOptions {
  /** Lazily resolved so callers without a live client never touch Supabase. */
  getClient: () => RealtimeClientLike | null;
  enabled: boolean;
  channelName: string;
  bindings: ReadonlyArray<RealtimeBinding>;
  onChange: () => void;
  debounceMs?: number;
  /** Private channels authorize joins via `realtime.messages` RLS. */
  isPrivate?: boolean;
}

export const DEFAULT_REALTIME_DEBOUNCE_MS = 400;

export function useRealtimeRefresh({
  getClient,
  enabled,
  channelName,
  bindings,
  onChange,
  debounceMs = DEFAULT_REALTIME_DEBOUNCE_MS,
  isPrivate = false,
}: UseRealtimeRefreshOptions): void {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const getClientRef = useRef(getClient);
  getClientRef.current = getClient;
  const bindingsKey = JSON.stringify(bindings);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let client: RealtimeClientLike | null = null;
    try {
      client = getClientRef.current();
    } catch {
      client = null;
    }
    if (
      !client ||
      typeof client.channel !== 'function' ||
      typeof client.removeChannel !== 'function'
    ) {
      return;
    }
    const parsedBindings = JSON.parse(bindingsKey) as RealtimeBinding[];
    let disposed = false;
    let channel: RealtimeChannelLike | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let hasSubscribedOnce = false;
    let needsResync = false;

    const schedule = () => {
      if (disposed) {
        return;
      }
      if (timer) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        if (!disposed) {
          onChangeRef.current();
        }
      }, debounceMs);
    };

    const subscribe = () => {
      if (channel || disposed) {
        return;
      }
      let next = client.channel(
        channelName,
        isPrivate ? { config: { private: true } } : undefined
      );
      for (const binding of parsedBindings) {
        next =
          binding.type === 'broadcast'
            ? next.on('broadcast', { event: binding.event }, schedule)
            : next.on(
                'postgres_changes',
                {
                  event: binding.event ?? '*',
                  schema: binding.schema ?? 'public',
                  table: binding.table,
                  ...(binding.filter ? { filter: binding.filter } : {}),
                },
                schedule
              );
      }
      channel = next;
      next.subscribe((status) => {
        if (disposed) {
          return;
        }
        if (status === 'SUBSCRIBED') {
          // Changes may have been missed while disconnected; resync once.
          if (hasSubscribedOnce || needsResync) {
            needsResync = false;
            schedule();
          }
          hasSubscribedOnce = true;
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          needsResync = true;
        }
      });
    };

    const unsubscribe = () => {
      if (!channel) {
        return;
      }
      const current = channel;
      channel = null;
      try {
        void Promise.resolve(client.removeChannel(current)).catch(
          () => undefined
        );
      } catch {
        // Best-effort teardown.
      }
    };

    subscribe();

    const appStateSub =
      typeof AppState?.addEventListener === 'function'
        ? AppState.addEventListener('change', (nextState: AppStateStatus) => {
            if (nextState === 'active') {
              if (!channel) {
                needsResync = true;
                subscribe();
              }
            } else if (nextState === 'background') {
              if (timer) {
                clearTimeout(timer);
                timer = null;
              }
              unsubscribe();
            }
          })
        : null;

    return () => {
      disposed = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      appStateSub?.remove();
      unsubscribe();
    };
  }, [bindingsKey, channelName, debounceMs, enabled, isPrivate]);
}
