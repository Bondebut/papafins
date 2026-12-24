import { type Page, expect, test } from '@playwright/test';
import { Ear } from '../ear';
import AxeBuilder from '@axe-core/playwright';
const time = (p: Page) => p.evaluate(() => document.querySelector('video')!.currentTime);
const wake = async (p: Page) => { await p.keyboard.press('Shift') };
async function watch(p: Page, n = 1, slug = 'tone') { await p.goto('/s/' + slug); await p.locator('.tiles a').nth(n - 1).click(); await expect.poll(() => time(p), { timeout: 10_000 }).toBeGreaterThan(0.3) }
// จอคอมมีตัวเลือกภาษาข้างวิดีโอตลอด จอมือถือเปิดเป็นแผง
async function pick(p: Page, kind: 'audio' | 'subs', id: string) {
  const at = (box: string) => p.locator(`${box} .c-${kind} [data-id="${id}"]`); if (await p.locator('.panel').isVisible()) { await at('.panel').click(); return expect(at('.panel')).toHaveAttribute('aria-checked', 'true') }
  await wake(p); await p.click('#b-lang'); await at('dialog').click(); await expect(at('dialog')).toHaveAttribute('aria-checked', 'true'); await p.keyboard.press('Escape'); await expect(p.locator('dialog')).toHaveCount(0);
}
// อ่านภาษาและเวลาจากเสียงที่ออกจริง ไม่ใช่จากป้ายบนหน้าจอ
const listen = (p: Page) => p.evaluate(async () => {
  const w = window as any, v = document.querySelector('video')!; if (!w.an) { const c = new AudioContext(); await c.resume(); w.an = c.createAnalyser(); w.an.fftSize = 4096; w.an.smoothingTimeConstant = 0; c.createMediaElementSource(v).connect(w.an); w.an.connect(c.destination); await new Promise(r => setTimeout(r, 400)) }
  const a = w.an as AnalyserNode, hz = a.context.sampleRate / a.fftSize, d = new Float32Array(a.frequencyBinCount), one = () => {
    a.getFloatFrequencyData(d); const t = v.currentTime, peak = (lo: number, hi: number) => { let k = Math.ceil(lo / hz); for (let i = k; i < hi / hz; i++) if (d[i]! > d[k]!) k = i; const [x, y, z] = [d[k - 1]!, d[k]!, d[k + 1]!]; return { f: (k + (x - z) / (2 * (x - 2 * y + z))) * hz, db: y } };
    const en = peak(270, 330).db, th = peak(570, 630).db, s = peak(950, 5000); return { lang: Math.max(en, th) < -80 ? '' : en > th ? 'en' : 'th', off: (s.f - 1000) / 150 + a.fftSize / a.context.sampleRate / 2 - t } };
  const r = []; for (let i = 0; i < 5; i++) { r.push(one()); await new Promise(q => setTimeout(q, 40)) } return { lang: r[4]!.lang, off: r.map(x => x.off).sort((a, b) => a - b)[2]! };
});

test('V1 หน้าแรก: เรื่องเด่น ดูต่อ มาใหม่ หมวดหมู่', async ({ page }) => {
  await expect(async () => { await page.goto('/'); await expect(page.locator('.hero h1')).toHaveText('เรื่องทดสอบ', { timeout: 1000 }) }).toPass(); for (const n of ['มาใหม่', 'หมวดหมู่']) await expect(page.getByRole('heading', { name: n })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'ดูต่อ' })).toHaveCount(0); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('.chips').getByRole('link', { name: 'ตลก' }).click(); await expect(page.locator('.grid .card')).toHaveCount(1); await expect(page.locator('.grid .card')).toContainText('หัวเราะ');
});
test('V2 ค้นหาไทย อังกฤษ และหมวดหมู่', async ({ page }) => {
  await page.goto('/search'); const q = page.locator('#q'), c = page.locator('.grid .card');
  for (const [w, n] of [['หัวเราะ', 1], ['TONE', 1], ['ลึกลับ', 1], ['comedy', 1], ['ไม่มีแน่', 0]] as const) { await q.fill(w); await expect(c).toHaveCount(n) }
  await expect(page.getByText('ไม่พบเรื่องที่ตรงกับ')).toBeVisible(); await q.fill(''); await page.getByRole('button', { name: 'ตลก' }).click(); await expect(c).toHaveCount(1); await page.reload(); await expect(c).toHaveCount(1);
});
test('V3 V12 หน้าซีรีย์และป้าย AI', async ({ page }) => {
  await page.goto('/s/tone'); await expect(page.getByText('มีเสียงดัง')).toBeVisible(); await expect(page.locator('.tiles li')).toHaveCount(3); await expect(page.locator('dl')).toContainText('อังกฤษ, ไทย'); await expect(page.locator('main .tag')).toHaveText('สร้างด้วย AI');
  await page.goto('/s/laugh'); await expect(page.locator('main .tag')).toHaveText('ภาพตัวอย่าง'); await page.goto('/w/tone/1'); await expect(page.locator('.top .tag')).toHaveText('สร้างด้วย AI');
});
test('V4 ปัด เลื่อน และเล่นต่อเอง', async ({ page }) => {
  await watch(page); const box = page.locator('.player'), v = page.viewportSize()!, x = v.width / 2;
  await page.mouse.move(x, v.height * .6); await page.mouse.down(); await page.mouse.move(x, v.height * .3, { steps: 6 }); await page.mouse.up();
  await expect(box).toHaveAttribute('data-ep', '2'); expect(page.url()).toContain('/w/tone/2'); await expect.poll(() => time(page)).toBeGreaterThan(0.3);
  await wake(page); await page.locator('[type=range]').evaluate((e: HTMLInputElement) => { e.value = '22.5'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')) });
  await expect(box).toHaveAttribute('data-ep', '3', { timeout: 10_000 }); await expect.poll(() => time(page)).toBeGreaterThan(0.3);
  await page.locator('[type=range]').evaluate((e: HTMLInputElement) => { e.value = '23'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')) }); await expect(page.getByText('จบตอนล่าสุดแล้ว')).toBeVisible({ timeout: 10_000 });
});
test('V5 T2 สลับภาษา 20 ครั้ง ถูกภาษาและเสียงตรงภาพ', async ({ page, browserName }) => {
  test.setTimeout(120_000); await watch(page); const off: number[] = [], ear = browserName === 'webkit' ? new Ear() : undefined, hear = () => ear ? ear.hear(page) : listen(page);
  for (let i = 0; i < 20; i++) {
    const l = i % 2 ? 'en' : 'th'; if (await time(page) > 17) await page.locator('[type=range]').evaluate((e: HTMLInputElement) => { e.value = '1'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')) });
    await pick(page, 'audio', l); await expect.poll(async () => (await hear()).lang, { timeout: 5000, message: `ครั้งที่ ${i + 1}` }).toBe(l); await page.waitForTimeout(250); const r = await hear(); expect(r.lang).toBe(l); off.push(r.off);
  }
  ear?.stop(); const worst = Math.max(...off.map(Math.abs)); console.log(`${browserName}: เสียงคลาดมากสุด ${worst.toFixed(3)} วินาที`); expect(worst).toBeLessThanOrEqual(0.2);
});
test('V5 จำภาษา และแจ้งเมื่อตอนนั้นไม่มีภาษาที่เลือก', async ({ page }) => {
  await watch(page); await pick(page, 'audio', 'th'); await page.reload(); await expect(page.locator('#b-lang')).toHaveText('ไทย');
  await watch(page, 3); await expect(page.getByText('ยังไม่มีเสียงไทย')).toBeVisible(); await expect(page.locator('#b-lang')).toHaveText('อังกฤษ');
});
test('V6 คำบรรยายแยกจากเสียง', async ({ page }) => {
  await watch(page); const c = page.locator('.cue'); await expect(c).toHaveText('สวัสดีครับ'); await pick(page, 'subs', ''); await expect(c).toBeHidden(); await pick(page, 'subs', 'th'); await expect(c).toHaveText('สวัสดีครับ'); await expect(page.locator('#b-lang')).toHaveText('อังกฤษ');
  await pick(page, 'subs', 'en'); await expect(c).toHaveText('Hello there');
});
test('V6 คำบรรยายเปิดเองเมื่อเสียงไม่ใช่ภาษาของหน้าจอ และจำที่ผู้ชมปิด', async ({ page }) => {
  await watch(page); const c = page.locator('.cue'); await expect(c).toHaveText('สวัสดีครับ'); await pick(page, 'audio', 'th'); await expect(c).toBeHidden(); await pick(page, 'audio', 'en'); await expect(c).toHaveText('สวัสดีครับ');
  await pick(page, 'subs', ''); await watch(page, 2); await expect(c).toBeHidden();
});
test('V5 เลือกเสียงจากหน้าแรกก่อนกดดู', async ({ page }) => {
  await page.goto('/'); const v = page.locator('.hero .choice'), line = page.locator('.hero .line'); await expect(v.locator('[aria-checked=true]')).toContainText('อังกฤษ'); await expect(line).toHaveText('“Hello there”'); await v.locator('[data-id=th]').click(); await expect(v.locator('[data-id=th]')).toHaveAttribute('aria-checked', 'true'); await expect(line).toHaveText('“สวัสดีครับ”'); await expect(line).toHaveAttribute('lang', 'th');
  await expect(page.locator('.strip li')).toHaveCount(3); await page.locator('.strip a[href="/w/tone/2"]').click(); await expect(page.locator('.player')).toHaveAttribute('data-ep', '2'); await expect(page.locator('#b-lang')).toHaveText('ไทย'); await expect.poll(() => time(page), { timeout: 10_000 }).toBeGreaterThan(0.3);
});
test('V4 เลือกตอนโดยไม่ออกจากวิดีโอ และบอกตอนถัดไปเมื่อใกล้จบ', async ({ page }) => {
  await watch(page); const wide = await page.locator('.panel').isVisible(), box = wide ? page.locator('.panel') : page.locator('dialog'); if (!wide) { await wake(page); await page.click('#b-list') }
  await expect(box.locator('[aria-current]')).toContainText('ตอนที่ 1'); await box.locator('a[href$="/2"]').click(); await expect(page.locator('.player')).toHaveAttribute('data-ep', '2'); await expect(page.locator('dialog')).toHaveCount(0); expect(page.url()).toContain('/w/tone/2'); await expect.poll(() => time(page), { timeout: 10_000 }).toBeGreaterThan(0.3);
  await page.locator('[type=range]').evaluate((e: HTMLInputElement) => { e.value = '18.5'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')) }); await wake(page); await expect(page.locator('.next')).toHaveText('ตอนถัดไป: ตอนที่ 3'); await page.locator('.next').click(); await expect(page.locator('.player')).toHaveAttribute('data-ep', '3'); await expect(page.locator('.next')).toBeHidden();
});
test('V7 ดูต่อจากที่ค้าง', async ({ page }) => {
  await watch(page, 2); await page.locator('[type=range]').evaluate((e: HTMLInputElement) => { e.value = '12'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')) }); await expect.poll(() => time(page)).toBeGreaterThan(12.2);
  await page.goto('/'); await expect(page.getByRole('heading', { name: 'ดูต่อ' })).toBeVisible(); await page.locator('.hero .btn').first().click(); await expect(page.locator('.player')).toHaveAttribute('data-ep', '2'); await expect.poll(() => time(page)).toBeGreaterThan(11.5);
});
test('V7 V9 ตอนที่ถูกถอนพาไปหน้าซีรีย์ และหน้าแรกไม่ชี้ไปตอนที่ไม่มี', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('pf-progress', JSON.stringify({ tone: { ep: 9, t: 5, d: 24, at: 1 } }))); await page.goto('/'); await expect(page.locator('.hero .btn').first()).toHaveAttribute('href', '/w/tone/1'); await expect(page.getByRole('heading', { name: 'ดูต่อ' })).toHaveCount(0);
  await page.goto('/w/tone/9'); await expect(page.locator('.series h1')).toHaveText('เรื่องทดสอบ'); await expect(page.getByText('ตอนนี้ถูกถอนออกแล้ว')).toBeVisible(); expect(page.url()).toMatch(/\/s\/tone$/);
});
test('V8 รายการโปรด', async ({ page }) => {
  await page.goto('/saved'); await expect(page.getByText('ยังไม่มีเรื่องที่บันทึก')).toBeVisible(); await page.goto('/s/tone'); await page.getByRole('button', { name: 'บันทึก' }).click(); await page.goto('/saved'); await expect(page.locator('.card')).toHaveCount(1);
});
test('V9 แชร์ตอน: ลิงก์ตรงพร้อมภาพตัวอย่าง', async ({ page, request, browserName }) => {
  const html = await (await request.get('/w/tone/2')).text(), img = html.match(/og:image" content="([^"]+)"/)![1]!.replaceAll('&#47;', '/'); expect(html).toContain('เรื่องทดสอบ ตอนที่ 2'); const r = await request.get(img); expect(r.headers()['content-type']).toBe('image/jpeg');
  await watch(page, 2); await page.evaluate(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: (d: any) => { (window as any).shared = d.url; return Promise.resolve() } }); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (u: string) => { (window as any).shared = u; return Promise.resolve() } } }) });
  await wake(page); await page.click('#b-share'); expect(await page.evaluate(() => (window as any).shared)).toMatch(/\/w\/tone\/2$/); void browserName;
});
test('V10 หน้าจอสองภาษา', async ({ page }) => {
  await page.goto('/'); await page.locator('.lang').click(); await expect(page.locator('.hero h1')).toHaveText('Tone Test'); await page.reload(); await expect(page.locator('html')).toHaveAttribute('lang', 'en'); await expect(page.getByRole('heading', { name: 'New' })).toBeVisible();
});
test('V11 ติดตั้งได้ และเปิดได้เมื่อไม่มีเน็ต', async ({ page, context, request, browserName }) => {
  const m = await (await request.get('/manifest.webmanifest')).json(); expect(m.display).toBe('standalone'); for (const i of m.icons) expect((await request.get(i.src)).ok()).toBe(true);
  test.skip(browserName === 'webkit', 'Playwright จำลองออฟไลน์กับ service worker บน WebKit ไม่ได้'); await page.goto('/'); await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForTimeout(500); await context.setOffline(true); await page.goto('/saved'); await expect(page.locator('.logo')).toBeVisible();
});
test('V13 แจ้งปัญหา', async ({ page, browserName }) => {
  await watch(page); await wake(page); await page.click('#b-report'); await page.getByLabel('เสียงหรือคำพากย์ผิด').check(); await page.locator('textarea').fill(`<img src=x> ${browserName}`); await page.getByRole('button', { name: 'ส่งเรื่อง' }).click(); await expect(page.getByText('ส่งเรื่องแล้ว')).toBeVisible();
  await page.goto('/admin#reports'); const r = page.locator('.rep', { hasText: browserName }).first(); await expect(r).toContainText('<img src=x>'); await r.getByRole('button', { name: 'จัดการแล้ว' }).click(); await expect(r).toHaveClass(/done/);
});
test('V14 ข้อกำหนดและความเป็นส่วนตัว', async ({ page }) => { for (const [n, h] of [['ข้อกำหนด', 'ข้อกำหนดการใช้งาน'], ['ความเป็นส่วนตัว', 'ความเป็นส่วนตัว']] as const) { await page.goto('/'); await page.locator('footer').getByRole('link', { name: n }).click(); await expect(page.locator('h1')).toHaveText(h) }
  await page.goto('/w/tone/1'); await wake(page); await page.click('#b-report'); await page.locator('dialog').getByRole('link', { name: 'ความเป็นส่วนตัว' }).click(); await expect(page.locator('h1')).toHaveText('ความเป็นส่วนตัว'); await expect(page.locator('dialog')).toHaveCount(0); });
test.describe('เครือข่ายมีปัญหา', () => {
  // WebKit ไม่ให้ page.route เห็นคำขอที่ผ่าน service worker
  test.use({ serviceWorkers: 'block' });
  test('กู้คืนเมื่อเล่นไม่ได้', async ({ page }) => {
  await page.route('**/master.m3u8', r => r.fulfill({ status: 503, body: '' })); await page.goto('/s/tone'); await page.locator('.tiles a').first().click(); await expect(page.getByText('เล่นตอนนี้ไม่ได้')).toBeVisible({ timeout: 15_000 }); await page.locator('.msg').getByRole('button', { name: 'แจ้งปัญหา' }).click(); await expect(page.getByLabel('เล่นไม่ได้หรือกระตุก')).toBeChecked(); await page.keyboard.press('Escape'); await page.unroute('**/master.m3u8'); await page.getByRole('button', { name: 'ลองใหม่' }).click(); await expect.poll(() => time(page), { timeout: 10_000 }).toBeGreaterThan(0.3);
});
});
test('T7 คีย์บอร์ดและ WCAG AA', async ({ page }) => {
  for (const u of ['/', '/search', '/s/tone', '/saved', '/privacy', '/w/tone/1', '/admin', '/admin#stats']) { await page.goto('about:blank'); await page.goto(u); await page.waitForTimeout(500); const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze(); expect(r.violations.map(v => `${u} ${v.id} ${v.nodes[0]!.html}`)).toEqual([]) }
  await page.goto('/w/tone/1'); await page.waitForTimeout(300); const wide = await page.locator('.panel').isVisible(), clean = async (n: string) => expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations.map(v => `${n} ${v.id} ${v.nodes[0]!.html}`)).toEqual([]);
  if (!wide) for (const b of ['#b-lang', '#b-list']) { await wake(page); await page.click(b); await clean(b); await page.keyboard.press('Escape') }
  await page.goto('/w/tone/1'); await page.keyboard.press('k'); await expect.poll(() => time(page), { timeout: 10_000 }).toBeGreaterThan(0.2); await page.keyboard.press('ArrowDown'); await expect(page.locator('.player')).toHaveAttribute('data-ep', '2');
  if (wide) await page.locator('.panel .c-audio [aria-checked=true]').focus(); else { await page.locator('#b-lang').focus(); await page.keyboard.press('Enter'); await expect(page.locator('dialog .c-audio [aria-checked=true]')).toBeFocused() }
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await expect(page.locator('#b-lang')).toHaveText('ไทย'); if (!wide) { await page.keyboard.press('Escape'); await expect(page.locator('dialog')).toHaveCount(0) } await page.keyboard.press('Escape'); await expect(page.locator('.series')).toBeVisible();
});
