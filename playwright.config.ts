import { defineConfig, devices } from '@playwright/test';
const PORT = 8799;
// Chrome ตัวเต็มเพราะ Chromium ที่มากับ Playwright เล่น H.264 ไม่ได้
export default defineConfig({
  testDir: 'tests/e2e', timeout: 45_000, workers: 3, retries: 0, reporter: [['list']], globalSetup: './tests/setup.ts',
  use: { baseURL: `http://localhost:${PORT}`, locale: 'th-TH', trace: 'retain-on-failure', serviceWorkers: 'allow' },
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 7'], channel: 'chrome', locale: 'th-TH', launchOptions: { args: ['--autoplay-policy=document-user-activation-required'] } } },
    { name: 'webkit', use: { ...devices['iPhone 15'], locale: 'th-TH', launchOptions: { env: { ...process.env, PULSE_SINK: 'papafins_test' } as Record<string, string> } } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], locale: 'th-TH' } },
  ],
  webServer: { command: `npm run -s build && rm -rf .wrangler/test && npx wrangler d1 migrations apply DB --local --persist-to .wrangler/test && npx wrangler dev --port ${PORT} --persist-to .wrangler/test --var DEV_ADMIN_EMAIL:dev@localhost`, port: PORT, reuseExistingServer: false, timeout: 60_000 },
});
