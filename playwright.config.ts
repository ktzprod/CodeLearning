import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

const port = 8123

// Tests use the built website, the real server and a database of their own.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 6,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: `http://localhost:${port}`, screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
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
