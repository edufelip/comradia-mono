import { defineConfig } from '@playwright/test';

const site = process.env.COMRADIA_MOTION_SITE;
if (!site)
  throw new Error('Set COMRADIA_MOTION_SITE to an isolated Atlas export (docs/testing.md)');
const baseURL = 'http://127.0.0.1:8401';
export default defineConfig({
  testDir: './tests/atlas',
  testMatch: 'motion.spec.ts',
  retries: 0,
  workers: 1,
  timeout: 35000,
  outputDir: site + '-motion-results',
  reporter: [['list'], ['json', { outputFile: site + '-motion.json' }]],
  projects: (['chromium', 'webkit'] as const).map((browserName) => ({
    name: browserName,
    use: { browserName },
  })),
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    locale: 'en-US',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'python3 -m http.server 8401 --bind 127.0.0.1',
    cwd: site,
    stderr: 'ignore',
    url: baseURL,
    reuseExistingServer: false,
  },
});
