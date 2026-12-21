import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  // iPhone 14 viewport/touch emulation, run on the pre-installed Chromium (WebKit is not installed).
  use: { ...devices['iPhone 14'], defaultBrowserType: 'chromium', baseURL: 'http://localhost:4173' },
  webServer: {
    command: 'npm run build && npm run preview',
    port: 4173,
    reuseExistingServer: false,
  },
});
