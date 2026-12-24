// T4: เน็ต 4G จำลอง (9 Mbps หน่วง 170 ms) เครื่องช้า 4 เท่า เปิดครั้งแรกไม่มีแคช
import { chromium } from '@playwright/test';
const U = process.env.SITE_URL ?? 'http://localhost:8787', b = await chromium.launch({ channel: 'chrome' }), med = a => a.sort((x, y) => x - y)[a.length >> 1], r = { lcp: [], tap: [], direct: [] };
async function page() { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'th-TH', serviceWorkers: 'block' }), p = await c.newPage(), s = await c.newCDPSession(p); await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', { offline: false, latency: 170, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 }); await s.send('Emulation.setCPUThrottlingRate', { rate: 4 }); return p }
const name = (await (await fetch(U + '/api/catalog')).json()).series[0].slug, slug = '/s/' + name, playing = p => p.waitForFunction(() => document.querySelector('video')?.currentTime > 0.02, null, { polling: 30 });
for (let i = 0; i < 5; i++) {
  let p = await page(); await p.goto(U); await p.waitForTimeout(1500); r.lcp.push(await p.evaluate(() => new Promise(k => new PerformanceObserver(l => k(l.getEntries().at(-1).startTime)).observe({ type: 'largest-contentful-paint', buffered: true })))); await p.context().close();
  p = await page(); await p.goto(U + slug); await p.waitForTimeout(3000); let t = Date.now(); await p.tap('.acts .btn'); await playing(p); r.tap.push(Date.now() - t); await p.context().close();
  p = await page(); await p.goto(`${U}/w/${name}/1`, { waitUntil: 'commit' }); await p.waitForSelector('.tap'); t = Date.now(); await p.tap('.tap'); await playing(p); r.direct.push(Date.now() - t); await p.context().close();
}
await b.close(); const m = { 'หน้าแรกแสดงส่วนหลัก (เป้า 2500)': med(r.lcp), 'กดเล่นจากหน้าซีรีย์ (เป้า 2000)': med(r.tap), 'กดเล่นทันทีจากลิงก์แชร์ (เป้า 2000)': med(r.direct) }; console.log(m, r);
if (med(r.lcp) > 2500 || med(r.tap) > 2000 || med(r.direct) > 2000) process.exitCode = 1;
