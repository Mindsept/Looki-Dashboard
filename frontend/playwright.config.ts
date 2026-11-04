import { defineConfig, devices } from '@playwright/test'

const externalBaseURL = process.env.LOOKI_E2E_BASE_URL

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: 2,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: { baseURL: externalBaseURL ?? 'http://127.0.0.1:8080', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [],
})
