// ตรวจระบบที่เปิดอยู่ในเครื่องด้วยเบราว์เซอร์จริง: เล่น สลับภาษา คำบรรยาย เล่นต่อ และดูจบ
// ใช้: npm run test:local -- ลิงก์เรื่อง [ลิงก์เรื่อง] ถ้าไม่ใส่จะตรวจทุกเรื่องที่เผยแพร่
import { chromium } from '@playwright/test'; import { execFileSync } from 'node:child_process'; import { mkdirSync } from 'node:fs';
const U = process.env.SITE_URL ?? 'http://localhost:8787', HZ = 8000, OUT = 'out/local/', slugs = process.argv.slice(2), json = async p => { const r = await fetch(U + p); if (!r.ok) throw Error(`${p} ${r.status}`); return r.json() };
const pcm = u => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', U + u, '-ac', '1', '-ar', String(HZ), '-f', 'f32le', '-'], { maxBuffer: 1e8 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) };
// เทียบเสียงที่ออกจากเบราว์เซอร์กับไฟล์ของทุกภาษา ได้ภาษาที่ตรงที่สุดและเวลาที่คลาดจากภาพ
const match = (x, t, tracks) => Object.entries(tracks).map(([lang, w]) => { let best = 0, off = 0; for (let d = -0.3 * HZ; d <= 0.3 * HZ; d += 4) { const s = Math.round(t * HZ) + d; let a = 0, b = 0, c = 0; for (let i = 0; i < x.length; i += 2) { const y = w[s + i] ?? 0; a += x[i] * y; b += x[i] * x[i]; c += y * y } const k = Math.abs(a) / Math.sqrt(b * c + 1e-12); if (k > best) { best = k; off = d / HZ } } return { lang, best, off } }).sort((a, b) => b.best - a.best);
// ประโยคที่เสียงสองภาษาเหมือนกัน เช่น ชื่อคนหรือช่วงที่มีแต่ดนตรี แยกภาษาไม่ได้ จึงเริ่มจากประโยคที่ต่างกันมากก่อน
const same = (t, l, tracks) => { const w = tracks[l].subarray(Math.round((t + 0.5) * HZ), Math.round((t + 2) * HZ)), rest = Object.fromEntries(Object.entries(tracks).filter(([k]) => k !== l)); return w.some(Boolean) ? match(w, t + 0.5, rest)[0]?.best ?? 0 : 1 };
const sec = s => s.split(':').reduce((a, b) => a * 60 + +b, 0), bad = []; const say = (ok, text) => { console.log(ok ? 'ผ่าน  ' : 'ไม่ผ่าน', text); if (!ok) bad.push(text) };
mkdirSync(OUT, { recursive: true }); const b = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome') });
try {
  for (const slug of slugs.length ? slugs : (await json('/api/catalog')).series.map(s => s.slug)) {
    const s = await json('/api/series/' + slug), p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, locale: 'th-TH' })).newPage(), errs = []; p.on('pageerror', e => errs.push(String(e)));
    const at = () => p.evaluate(() => document.querySelector('video')?.currentTime ?? 0), until = async (f, ms = 10_000) => { for (const z = Date.now() + ms; Date.now() < z; await p.waitForTimeout(100)) if (await f()) return true; return false };
    const seek = t => p.locator('[type=range]').evaluate((e, t) => { e.value = t; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')) }, t), pick = (kind, id) => p.click(`.panel .c-${kind} [data-id="${id}"]`);
    for (const [i, e] of s.list.entries()) {
      if (e.lock) { await p.goto(`${U}/w/${slug}/${e.n}`); const f = await fetch(U + e.base + '/master.m3u8'); say(f.status === 403 && await until(() => p.locator('.msg h2').isVisible()), `${s.title.th} ตอนที่ ${e.n} ล็อกไว้สำหรับสมาชิก`); continue }
      const name = `${s.title.th} ตอนที่ ${e.n}`; await p.goto(`${U}/s/${slug}`); await p.locator('.tiles a').nth(i).click(); say(await until(async () => await at() > 0.5), `${name} เริ่มเล่น`);
      await p.evaluate(async () => { const v = document.querySelector('video'), c = new AudioContext({ sampleRate: 48000 }); await c.resume(); const g = c.createScriptProcessor(4096, 2, 1); window.rec = []; g.onaudioprocess = e => { const L = e.inputBuffer.getChannelData(0), o = []; for (let i = 0; i + 5 < 4096; i += 6) o.push((L[i] + L[i + 1] + L[i + 2] + L[i + 3] + L[i + 4] + L[i + 5]) / 6); window.rec.push({ t: v.currentTime, o }) }; c.createMediaElementSource(v).connect(g); g.connect(c.destination) });
      const tracks = Object.fromEntries(e.audio.map(l => [l, pcm(`${e.base}/a-${l}/index.m3u8`)])), vtt = e.subs.length ? await (await fetch(`${U}${e.base}/s-${e.subs[0]}.vtt`)).text() : '', cues = [...vtt.matchAll(/([\d:.]+) --> /g)].map(m => sec(m[1])).filter(t => t < e.dur - 8);
      for (const [k, l] of [...e.audio, e.audio[0]].entries()) {
        const spots = (cues.length ? cues : [e.dur / 4, e.dur / 3, e.dur / 2]).map(t => ({ t, k: same(t, l, tracks) })).sort((a, b) => a.k - b.k), { t } = spots[Math.min(spots.length - 1, k)]; let m, m2, n = 0;
        await seek(t + 0.2); await until(async () => await at() > t + 0.3); await pick('audio', l); const z0 = Date.now();
        // วัดซ้ำจนได้ภาษาที่เลือกชัดเจน ไม่เกิน 5 วินาทีเท่ากับข้อทดสอบ T2 แล้วย้อนกลับมาฟังประโยคเดิม
        const ok = await until(async () => { if (n++ && await at() > t + 3) await seek(t + 0.2); await p.waitForTimeout(700); const r = (await p.evaluate(() => window.rec)).slice(-8); if (r.length < 8 || r[7].t - r[0].t < 0.5) return false; [m, m2] = match(r.flatMap(z => z.o), r[0].t - 4096 / 48000, tracks); return m.lang === l && m.best - (m2?.best ?? 0) > 0.1 && Math.abs(m.off) <= 0.2 }, 5000);
        say(ok, `${name} เสียง ${l} (ได้ ${m?.lang} ตรงกัน ${((m?.best ?? 0) * 100).toFixed(0)}% ภาษาอื่น ${((m2?.best ?? 0) * 100).toFixed(0)}% คลาด ${m?.off.toFixed(3)} วินาที พบใน ${((Date.now() - z0) / 1000).toFixed(1)} วินาที)`);
      }
      for (const l of e.subs) { await pick('subs', l); await seek((cues[1] ?? 5) + 0.2); say(await until(() => p.locator('.cue').isVisible(), 5000), `${name} คำบรรยาย ${l}: ${await p.locator('.cue').textContent()}`); await p.screenshot({ path: `${OUT}${slug}-${e.n}-${l}.png` }) }
      await pick('subs', ''); console.log('       ความละเอียดที่เล่น', await p.evaluate(() => document.querySelector('video').videoWidth)); await seek(e.dur - 1.5); const next = s.list[i + 1];
      say(next?.lock ? await until(() => p.locator('.msg h2').isVisible()) : next ? await until(async () => await p.locator('.player').getAttribute('data-ep') === String(next.n) && await at() > 0.3) : await until(() => p.getByText('จบตอนล่าสุดแล้ว').isVisible()), `${name} ${next?.lock ? 'ตอนถัดไปบอกว่าสำหรับสมาชิก' : next ? 'เล่นตอนถัดไปเอง' : 'ดูจบเรื่อง'}`);
    }
    say(!errs.length, `${s.title.th} ไม่มีข้อผิดพลาดในหน้าเว็บ ${errs.join(' ')}`); await p.goto(U + '/'); await p.waitForTimeout(600); await p.screenshot({ path: OUT + 'home.png' }); await p.context().close();
  }
} finally { await b.close() }
console.log(bad.length ? `ไม่ผ่าน ${bad.length} ข้อ` : 'ผ่านทุกข้อ'); process.exitCode = bad.length ? 1 : 0;
