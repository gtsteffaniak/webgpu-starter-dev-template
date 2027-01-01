import { defineConfig } from '@playwright/test'
import settings from './software.json' with { type: 'json' }

const software = process.env.SOFTWARE_GPU === '1'

export default defineConfig({
  testDir: '.',
  workers: 1,
  timeout: 90000,
  forbidOnly: !!process.env.CI,
  outputDir: '../../test-results',
  reporter: 'list',
  use: {
    viewport: { width: 800, height: 520 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.CHROME,
      args: software ? settings.browser.launchOptions.args : [],
    },
  },
})
