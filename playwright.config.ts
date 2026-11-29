import { defineConfig } from '@playwright/test';
const origin = 'http://127.0.0.1:18642';
export default defineConfig({
  testDir: 'tests/browser',
  timeout: 45000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: origin,
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    launchOptions: {
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    },
  },
  webServer: {
    command: 'node apps/api/src/main.ts',
    url: origin + '/healthz',
    reuseExistingServer: false,
    stdout: 'ignore',
    env: {
      APP_ORIGIN: origin,
      HOST: '127.0.0.1',
      PORT: '18642',
      DATABASE_PATH: ':memory:',
      NODE_ENV: 'test',
      SPEECH_URL: process.env.TEST_SPEECH_URL || '',
      TURN_URL: '',
      TURN_URLS: '',
      TURN_SECRET: '',
    },
  },
});
