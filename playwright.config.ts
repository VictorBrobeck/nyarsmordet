// E2E med LocalTransport (inga nätanrop). `npm run e2e` startar Vite själv.
// PW_CHROMIUM kan peka på en lokal Chromium om Playwrights egen inte är installerad.
import { defineConfig, devices } from '@playwright/test';

const PORT = 5181;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}/`,
    ...devices['iPhone 13'],
    browserName: 'chromium',
    locale: 'sv-SE',
    permissions: ['camera'],
    launchOptions: {
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
      ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
    },
  },
  webServer: { command: `npx vite --port ${PORT} --strictPort`, url: `http://localhost:${PORT}/`, reuseExistingServer: true },
});
