import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import {
  useRealtimeRefresh,
  type RealtimeBinding,
  type RealtimeChannelLike,
  type RealtimeClientLike,
} from '../../src/hooks/useRealtimeRefresh';

type Handler = (payload: unknown) => void;

function createMockClient() {
  const handlers: Array<{ type: string; filter: Record<string, unknown>; cb: Handler }> = [];
  let statusCb: ((status: string) => void) | undefined;
  const channels: RealtimeChannelLike[] = [];
  const channel: RealtimeChannelLike = {
    on: jest.fn((type, filter, cb) => {
      handlers.push({ type, filter, cb });
      return channel;
    }),
    subscribe: jest.fn((cb) => {
      statusCb = cb;
      return channel;
    }),
  };
  const client: RealtimeClientLike = {
    channel: jest.fn(() => {
      channels.push(channel);
      return channel;
    }),
    removeChannel: jest.fn(() => Promise.resolve('ok')),
  };
  return {
    client,
    channel,
    handlers,
    emit: (i = 0) => handlers[i]?.cb({}),
    status: (s: string) => statusCb?.(s),
  };
}

const BINDINGS: RealtimeBinding[] = [
  { type: 'postgres_changes', table: 'events' },
  { type: 'postgres_changes', table: 'event_registrations', event: 'INSERT', filter: 'event_id=eq.1' },
];

describe('useRealtimeRefresh', () => {
  let appStateListener: ((s: string) => void) | null = null;
  const remove = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    appStateListener = null;
    remove.mockClear();
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation(((_: string, cb: (s: string) => void) => {
        appStateListener = cb;
        return { remove };
      }) as unknown as typeof AppState.addEventListener);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function setup(mock: ReturnType<typeof createMockClient>, enabled = true) {
    const onChange = jest.fn();
    const utils = await renderHook(
      ({ on }: { on: boolean }) =>
        useRealtimeRefresh({
          getClient: () => mock.client,
          enabled: on,
          channelName: 'events-refresh:p1',
          bindings: BINDINGS,
          onChange,
          debounceMs: 400,
        }),
      { initialProps: { on: enabled } }
    );
    return { onChange, ...utils };
  }

  it('subscribes to postgres_changes for each binding', async () => {
    const mock = createMockClient();
    await setup(mock);
    expect(mock.client.channel).toHaveBeenCalledWith('events-refresh:p1', undefined);
    expect(mock.handlers.map((h) => h.filter)).toEqual([
      { event: '*', schema: 'public', table: 'events' },
      { event: 'INSERT', schema: 'public', table: 'event_registrations', filter: 'event_id=eq.1' },
    ]);
    expect(mock.channel.subscribe).toHaveBeenCalledTimes(1);
  });

  it('debounces bursts into a single refetch', async () => {
    const mock = createMockClient();
    const { onChange } = await setup(mock);
    await act(async () => {
      mock.emit(0);
      mock.emit(1);
      jest.advanceTimersByTime(200);
      mock.emit(0);
    });
    expect(onChange).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('does not subscribe when disabled or client missing', async () => {
    const mock = createMockClient();
    await setup(mock, false);
    expect(mock.client.channel).not.toHaveBeenCalled();
    const onChange = jest.fn();
    await renderHook(() =>
      useRealtimeRefresh({
        getClient: () => null,
        enabled: true,
        channelName: 'x',
        bindings: BINDINGS,
        onChange,
      })
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it('removes the channel and cancels pending refetch on unmount', async () => {
    const mock = createMockClient();
    const { onChange, unmount } = await setup(mock);
    await act(async () => { mock.emit(0); });
    await unmount();
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(mock.client.removeChannel).toHaveBeenCalledWith(mock.channel);
    expect(remove).toHaveBeenCalled();
  });

  it('pauses in background and resubscribes + refetches on foreground', async () => {
    const mock = createMockClient();
    const { onChange } = await setup(mock);
    await act(async () => { mock.status('SUBSCRIBED'); });
    await act(async () => { appStateListener?.('background'); });
    expect(mock.client.removeChannel).toHaveBeenCalledTimes(1);
    await act(async () => { appStateListener?.('active'); });
    expect(mock.client.channel).toHaveBeenCalledTimes(2);
    await act(async () => {
      mock.status('SUBSCRIBED');
      jest.advanceTimersByTime(400);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('refetches after a reconnect following a channel error', async () => {
    const mock = createMockClient();
    const { onChange } = await setup(mock);
    await act(async () => {
      mock.status('SUBSCRIBED');
      jest.advanceTimersByTime(400);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    await act(async () => {
      mock.status('CHANNEL_ERROR');
      mock.status('SUBSCRIBED');
      jest.advanceTimersByTime(400);
    });
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('unsubscribes when toggled to disabled', async () => {
    const mock = createMockClient();
    const { rerender } = await setup(mock);
    await rerender({ on: false });
    expect(mock.client.removeChannel).toHaveBeenCalledTimes(1);
  });
});
