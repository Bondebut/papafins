import { expect, test } from '@playwright/test';
import { DIR, api, prepare } from '../setup';
test('A1 T6 คนนอกเข้าระบบทีมงานไม่ได้', async ({ playwright }) => {
  // DEV_ADMIN_EMAIL ใช้ได้เฉพาะ localhost ชื่ออื่นต้องมี JWT จาก Access
  const c = await playwright.request.newContext({ baseURL: 'http://localhost:8799', extraHTTPHeaders: { host: 'papafins.example', 'cf-access-jwt-assertion': 'a.b.c' } });
  for (const u of ['/admin', '/admin/', '/admin/api/overview', '/admin/media/1/1/master.m3u8', '/admin/img/x.jpg']) expect((await c.get(u)).status(), u).toBe(403);
});
test('T6 คำขอจากเว็บอื่นและข้อมูลผิดรูปถูกปฏิเสธ', async ({ request }) => {
  expect((await request.post('/admin/api/series', { headers: { origin: 'https://evil.example' }, data: {} })).status()).toBe(403);
  for (const d of ['x', { type: 'play', episode: "1'--", lang: 'en' }, { type: 'nope', episode: 1, lang: 'en' }, { type: 'play', episode: 1, lang: '../x' }]) expect((await request.post('/api/event', { data: d })).status()).toBe(400);
  expect((await request.post('/api/event', { data: { type: 'play', episode: 99999, lang: 'en' } })).status()).toBe(404); for (const u of ['/media/1/1/..%2f..%2fcovers', '/media/1/1/secret.txt', '/img/none.jpg', '/api/none']) expect((await request.get(u)).status(), u).toBe(404);
  expect((await request.get('/s/none')).status()).toBe(404);
  const h = (await request.get('/')).headers(); expect(h['content-security-policy']).toContain("script-src 'self'"); expect(h['x-content-type-options']).toBe('nosniff');
});
test('A2 A3 A4 A5 A6 งานทีมงานครบวงจร', async ({ page, request, browserName }) => {
  test.setTimeout(120_000); const slug = 'staff-' + browserName, name = 'เรื่องใหม่ ' + browserName, S = page.locator(`[data-slug=${slug}]`), btn = (n: string, o = S) => o.getByRole('button', { name: n, exact: true });
  await page.goto('/admin'); await page.getByRole('button', { name: 'เพิ่มซีรีย์' }).click(); for (const [k, v] of Object.entries({ title_th: name, title_en: 'New ' + browserName, slug, synopsis_th: 'ย่อ', synopsis_en: 'Short', free_eps: '9' })) await page.locator(`dialog [name=${k}]`).fill(v);
  await page.getByRole('button', { name: 'บันทึก', exact: true }).click(); await expect(S).toBeVisible(); await btn('เผยแพร่เรื่อง').click(); await expect(page.getByText('ใส่ภาพปกก่อนเผยแพร่')).toBeVisible();
  await btn('เพิ่มตอน').click(); await btn('ลบตอน').click(); await page.locator('dialog').getByRole('button', { name: 'ลบ', exact: true }).click(); await expect(S.locator('[data-ep]')).toHaveCount(0); await expect(btn('ลบเรื่อง')).toBeVisible();
  await btn('ภาพปก').click(); await page.locator('dialog [type=file]').setInputFiles('seed/media/cover-watch.jpg'); await page.getByRole('button', { name: 'บันทึก', exact: true }).click(); await expect(S.locator('img')).toBeVisible();
  await prepare(slug, 1, ['--video', DIR + 'v.mp4', '--audio', `en=${DIR}en.wav`]); await prepare(slug, 2, ['--video', DIR + 'v.mp4', '--audio', `en=${DIR}en.wav`]); await prepare(slug, 1, ['--audio', `th=${DIR}th.wav`, '--tool', 'HeyGen']); await page.reload();
  const E = S.locator('[data-ep="1"]'), en = E.locator('[data-track=audio-en]'), th = E.locator('[data-track=audio-th]'); await expect(th).toContainText('รอตรวจ'); await expect(th).toContainText('HeyGen');
  const id = (await api('GET', '/overview')).series.find((s: any) => s.slug === slug).episodes[0].id, hidden = async () => { for (const u of [`/media/${id}/1/master.m3u8`, `/media/${id}/1/v480/index.m3u8`, `/media/${id}/1/a-en/s0.m4s`, `/media/${id}/1/poster.jpg`]) expect((await request.get(u)).status(), u).toBe(404) };
  await hidden(); expect((await request.get('/s/' + slug)).status()).toBe(404);
  await btn('ดูตัวอย่าง', E).click(); await expect.poll(() => page.locator('.pv video').evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 10_000 }).toBeGreaterThan(0); await page.locator('.pv video').evaluate((v: HTMLVideoElement) => { v.muted = true; return v.play() }); await expect.poll(() => page.locator('.pv video').evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 10_000 }).toBeGreaterThan(0.2); await page.keyboard.press('Escape');
  await btn('เผยแพร่ตอน', E).click(); await expect(page.getByText('เสียงต้นฉบับยังไม่ผ่านการตรวจ')).toBeVisible(); await btn('ผ่านการตรวจ', en).click(); await expect(en).toContainText('พร้อม'); await btn('เผยแพร่ตอน', E).click(); await expect(en).toContainText('เผยแพร่แล้ว'); await btn('เผยแพร่เรื่อง').click(); await expect(btn('ถอนทั้งเรื่อง')).toBeVisible();
  expect((await request.delete(`/admin/api/episodes/${id}`)).status()).toBe(409);
  const m = async () => (await request.get(`/media/${id}/1/master.m3u8`)).text(); expect(await m()).not.toContain('a-th'); expect((await request.get(`/media/${id}/1/a-th/index.m3u8`)).status()).toBe(404); await btn('ผ่านการตรวจ', th).click(); await btn('เผยแพร่ภาษานี้', th).click(); await expect(th).toContainText('เผยแพร่แล้ว'); expect(await m()).toContain('a-th'); const t = await m(); expect(t.indexOf('DEFAULT=YES')).toBeGreaterThan(t.indexOf('DEFAULT=NO'));
  const r = await request.get(`/media/${id}/1/v480/s0.m4s`, { headers: { range: 'bytes=0-99' } }); expect(r.status()).toBe(206); expect((await r.body()).length).toBe(100);
  for (const type of ['play', 'play', 'complete']) expect((await request.post('/api/event', { data: { type, episode: id, lang: 'th' } })).status()).toBe(204); await page.getByRole('tab', { name: 'สถิติ' }).click(); await expect(page.locator('tr', { hasText: name })).toContainText('250%'); await page.getByRole('tab', { name: 'ซีรีย์' }).click();
  await btn('ถอนภาษานี้', th).click(); await expect(th).toContainText('พร้อม'); expect((await request.get(`/media/${id}/1/a-th/s0.m4s`)).status()).toBe(404);
  await btn('ลง ตอนที่ 1', E).click(); await expect.poll(async () => (await api('GET', '/overview')).series.find((s: any) => s.slug === slug).episodes.map((e: any) => e.id)[1]).toBe(id);
  const E2 = S.locator('[data-ep="2"]'); await btn('ถอนตอน', E2).click(); await page.locator('dialog').getByRole('button', { name: 'ถอนออก' }).click(); await expect(E2.locator('.st').first()).toHaveText('ยังไม่เผยแพร่'); await hidden(); expect((await request.get('/s/' + slug)).status()).toBe(404);
});
test('A2 V1 ตั้งเรื่องเด่นใหม่แล้วแทนเรื่องเดิม', async ({ request }) => {
  const list = async () => (await api('GET', '/overview')).series.filter((s: any) => s.featured).map((s: any) => s.id), old = await list(); expect(old).toHaveLength(1); const { id } = await api('POST', '/series', { slug: 'feat-' + Date.now(), title_th: 'เด่น', title_en: 'Feat', featured: true });
  try { expect(await list()).toEqual([id]) } finally { await api('PATCH', '/series/' + old[0], { featured: true }); expect((await request.delete('/admin/api/series/' + id)).ok()).toBe(true) } expect(await list()).toEqual(old);
});
