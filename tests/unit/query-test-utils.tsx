import { notifyManager } from '@tanstack/query-core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { render } from '@testing-library/react-native';

// Deliver query observer notifications synchronously so RNTL act() sees every
// state update; query-core's default macrotask batching fires outside act().
notifyManager.setScheduler((callback) => {
  callback();
  return 0;
});

// gcTime 0 lets unmounted queries gc immediately, so no test suite hangs on a
// 24h gc timer keeping jest's event loop alive.
export function createTrackedQueryClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        gcTime: 0,
        retry: false,
        networkMode: 'offlineFirst',
      },
    },
  });
  return client;
}

export function renderWithQueryClient(
  ui: ReactElement,
  client: QueryClient
): ReturnType<typeof render> {
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>
  );
}
