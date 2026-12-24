import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const port = 8123
const viewport = { width: 1440, height: 900 }

// Tests use the built website, the real server and a database of their own.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: process.env.CI ? 120_000 : 60_000, // GitHub has slower computers, and every page starts Python again
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 6,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // On GitHub, failures are also shown on the page of the run.
  reporter: [['list'], ['html', { open: 'never' }], ...(process.env.CI ? [['github'] as const] : [])],
  use: { baseURL: `http://localhost:${port}`, screenshot: 'only-on-failure' },
  // Pages for fingers are tested in touch.spec.ts, on a phone and a tablet.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport }, testIgnore: 'touch.spec.ts' },
    { name: 'edge', use: { ...devices['Desktop Edge'], channel: 'msedge', viewport }, testIgnore: 'touch.spec.ts' },
    // Several Firefoxes at once slow each other down, and every page loads Python again.
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport }, testIgnore: 'touch.spec.ts', workers: 3, timeout: 120_000 },
    { name: 'safari', use: { ...devices['Desktop Safari'], viewport }, testIgnore: 'touch.spec.ts', timeout: 120_000 },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: 'touch.spec.ts' },
    { name: 'tablet', use: { ...devices['iPad (gen 7)'] }, testMatch: 'touch.spec.ts' },
  ],
  webServer: {
    command: `uv run --directory server uvicorn app.main:app --port ${port} --log-level warning`,
    url: `http://localhost:${port}/api/me`,
    reuseExistingServer: false,
    env: {
      CODELEARNING_SITE: join(import.meta.dirname, 'web', 'dist-e2e'),
      CODELEARNING_SIGNUPS_PER_HOUR: '100000',
      CODELEARNING_DB: join(tmpdir(), `codelearning-e2e-${process.pid}.db`),
    },
  },
})
