import { createRequire } from 'node:module';
import { startServer } from '../../tools/server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

export async function setup(t, { intercept, ...context } = {}) {
  const browser = await chromium.launch();
  const { server, url } = await startServer({ intercept });
  t.after(async () => {
    await browser.close();
    server.closeAllConnections();
    server.close();
  });
  const ctx = await browser.newContext({ timezoneId: 'Europe/Kyiv', locale: 'en-US', ...context });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return { ctx, page, url, errors, server };
}

export const offlineReady = (page) => page.locator('#offline', { hasText: 'Готова' }).waitFor();
