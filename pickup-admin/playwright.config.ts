import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser', workers: 1, timeout: 30_000,
  use: { baseURL: 'http://localhost:3000', channel: 'msedge', trace: 'off', screenshot: 'off', video: 'off' },
  reporter: 'list',
});
