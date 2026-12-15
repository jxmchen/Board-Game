/**
 * End-to-end tests: the built site (with its strict Content Security Policy)
 * served by `vite preview`, in Chromium, Firefox and WebKit, plus two phones.
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 4174;
// Read without Node's type definitions (the project doesn't otherwise need them).
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const CI = Boolean(env['CI']);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  ...(CI ? { workers: 2 } : {}),
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: `http://localhost:${PORT}/Board-Game/`,
    // Most tests skip animations for speed; one test turns them back on.
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'phone-android', use: { ...devices['Pixel 7'] } },
    { name: 'phone-iphone', use: { ...devices['iPhone 15'] } },
  ],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}/Board-Game/`,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
