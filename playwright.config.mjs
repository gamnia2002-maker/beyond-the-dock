import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

const localBrowser = '/home/box/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome'
const port = process.env.PLAYWRIGHT_PORT || '4319'
const baseURL = 'http://127.0.0.1:' + port

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  timeout: 300000,
  expect: {
    timeout: 10000,
  },
  retries: 0,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL,
    headless: true,
    launchOptions: {
      executablePath: existsSync(localBrowser) ? localBrowser : undefined,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
      ],
    },
  },
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port ' + port + ' --strictPort',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30000,
  },
})
