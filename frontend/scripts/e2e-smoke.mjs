/**
 * Optional end-to-end smoke test using the Chrome/Edge already installed on the
 * machine. It does not download a browser and only talks to the local server.
 *
 * Usage (backend must already be running):
 *   npm run e2e:smoke
 *   CHROME_PATH="C:\\path\\to\\chrome.exe" npm run e2e:smoke
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:8000';
const artifacts = path.resolve(process.cwd(), '..', '.artifacts');
fs.mkdirSync(artifacts, { recursive: true });

const candidates = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const executablePath = candidates.find((candidate) => fs.existsSync(candidate));
if (!executablePath) {
  console.error('No Chrome/Edge found. Set CHROME_PATH to a local browser executable.');
  process.exit(2);
}

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

const browser = await chromium.launch({
  headless: true,
  executablePath,
  args: ['--disable-gpu', '--no-sandbox'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
const page = await context.newPage();

page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('requestfailed', (request) => {
  if (!request.url().includes('favicon')) {
    failedRequests.push(`${request.method()} ${request.url()} :: ${request.failure()?.errorText}`);
  }
});

async function visit(pathname, readySelector) {
  const response = await page.goto(`${baseUrl}${pathname}`, {
    waitUntil: 'domcontentloaded',
    timeout: 30000,
  });
  if (!response || !response.ok()) {
    throw new Error(`${pathname} returned HTTP ${response?.status()}`);
  }
  await page.locator(readySelector).first().waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(800);
  console.log(`[ok] ${pathname}`);
}

try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.getByText('欲しい瞬間を、').waitFor({ timeout: 20000 });
  const topRightStack = await page.evaluate(() => {
    return document
      .elementsFromPoint(window.innerWidth - 35, 10)
      .slice(0, 4)
      .map((element) => ({
        tag: element.tagName,
        className:
          typeof element.className === 'string' ? element.className.slice(0, 80) : '',
        text: (element.textContent || '').replace(/\s+/g, ' ').slice(0, 60),
      }));
  });
  console.log('[inspect] top-right stack:', JSON.stringify(topRightStack));
  await page.screenshot({ path: path.join(artifacts, 'e2e-home.png'), fullPage: false });

  await visit('/lab', 'text=在庫監視・自動購入ラボ');
  await visit('/race', 'text=在庫を、奪い合う。');
  await visit('/experiments', 'text=库存轮询 vs WebSocket 推送');

  // Realtime comparison experiment: one real HTTP poll vs one WebSocket event.
  const measureButton = page.getByRole('button', { name: '补货并测量' });
  await measureButton.waitFor({ state: 'visible', timeout: 10000 });
  await measureButton.click();
  await page.getByText('测量完成于', { exact: false }).waitFor({ timeout: 15000 });
  const wsLatency = (await page.getByTestId('ws-latency').textContent())?.trim();
  const pollLatency = (await page.getByTestId('poll-latency').textContent())?.trim();
  if (!wsLatency || wsLatency === '—' || !pollLatency || pollLatency === '—') {
    throw new Error(`Realtime measurement missing: ws=${wsLatency}, poll=${pollLatency}`);
  }
  const wsMs = Number(wsLatency);
  const pollMs = Number(pollLatency);
  if (!Number.isFinite(wsMs) || !Number.isFinite(pollMs) || wsMs > 10000 || pollMs > 10000) {
    throw new Error(`Realtime measurement out of range: ws=${wsLatency}, poll=${pollLatency}`);
  }
  console.log(`[ok] realtime compare: ws=${wsLatency}ms, poll=${pollLatency}ms`);

  await visit('/dashboard', 'text=ライブ管制センター');
  await visit('/admin', 'text=管理画面 / 后台');
  await visit('/orders', 'text=模拟订单履歴');

  // Storefront interaction: add an in-stock SKU and complete a simulated checkout.
  await visit('/product/1', 'text=カートに入れる');
  await page.getByRole('button', { name: 'カートに入れる' }).click();
  await page.locator('.ant-message').filter({ hasText: 'カートに追加しました' }).waitFor({ timeout: 8000 });
  await page.goto(`${baseUrl}/cart`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '模拟结算' }).waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: '模拟结算' }).click();
  await page.getByRole('button', { name: '注文を確定する' }).click();
  await page.getByText('结算成功', { exact: true }).waitFor({ timeout: 15000 });
  console.log('[ok] storefront add-to-cart + checkout UI');
  await page.getByRole('button', { name: '閉じる' }).last().click();

  // Concurrency interaction: run the default 20 bots / 5 units atomic experiment.
  await page.goto(`${baseUrl}/race`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '竞争を開始する' }).waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: '竞争を開始する' }).click();
  await page.getByText('RACE RESULT').waitFor({ timeout: 30000 });
  await page.getByText('库存一致').first().waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(artifacts, 'e2e-race-result.png'), fullPage: false });
  console.log('[ok] race UI run and consistency indicator');

  if (consoleErrors.length || pageErrors.length || failedRequests.length) {
    console.error('Console errors:', consoleErrors);
    console.error('Page errors:', pageErrors);
    console.error('Failed requests:', failedRequests);
    process.exitCode = 1;
  } else {
    console.log('[ok] no console errors, page errors, or failed network requests');
  }
} catch (error) {
  console.error('[e2e] failed:', error);
  await page.screenshot({ path: path.join(artifacts, 'e2e-failed.png'), fullPage: false }).catch(() => {});
  process.exitCode = 1;
} finally {
  await context.close();
  await browser.close();
}
