// E2E med LocalTransport (inga nätanrop). `npm run e2e` startar Vite själv.
// PW_CHROMIUM kan peka på en lokal Chromium om Playwrights egen inte är installerad.
// PW_DIST=1 kör mot produktionsbygget (vite preview av dist/, med CSP) i stället för dev-servern; bygg först.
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
  webServer: {
    command: process.env.PW_DIST ? `npx vite preview --port ${PORT} --strictPort` : `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.PW_DIST,
  },
});
