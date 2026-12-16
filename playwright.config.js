import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.e2e.js',
  timeout: 60_000,
  workers: 2,
  // Service workers are off: one would answer requests before the tests' fakes see them (pwa.e2e.js turns it on).
  use: { baseURL: 'http://127.0.0.1:4173', viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' },
  webServer: { command: 'npm run build && npx vite preview --host 127.0.0.1 --port 4173 --strictPort', url: 'http://127.0.0.1:4173', reuseExistingServer: false },
});
