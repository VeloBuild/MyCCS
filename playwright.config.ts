import { defineConfig, devices } from '@playwright/test';

declare const process: {
  env: {
    CI?: string;
    PLAYWRIGHT_SKIP_WEBSERVER?: string;
  };
};

const skipWebServer = process.env.PLAYWRIGHT_SKIP_WEBSERVER === '1';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  ...(skipWebServer
    ? {}
    : {
        webServer: {
          command: 'npm --prefix web-admin run dev -- --host 127.0.0.1 --port 4174 --strictPort',
          url: 'http://127.0.0.1:4174',
          reuseExistingServer: false,
          env: {
            VITE_SUPABASE_URL: 'https://e2e.supabase.co',
            VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_e2e_synthetic_key',
          },
        },
      }),
});
