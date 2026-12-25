// T5: ผู้ชมจำลอง 200 คนพร้อมกัน เปิดหน้าแรก หน้าซีรีย์ แล้วดึงวิดีโอและเสียงตามเวลาเล่นจริง 30 วินาที
const U = process.env.SITE_URL ?? 'http://localhost:8787', N = Number(process.env.VIEWERS ?? 200), T = 30_000, wait = ms => new Promise(r => setTimeout(r, Math.max(0, ms))); let n = 0, bad = 0, late = 0; const ms = [];
if (!/localhost|127\.0\.0\.1/.test(U) && !process.env.ALLOW_REMOTE) throw Error('ตั้ง ALLOW_REMOTE=1 เมื่อต้องการยิงระบบจริงของเราเอง');
async function get(p) { const t = performance.now(); n++; try { const r = await fetch(U + p), b = await r.arrayBuffer(); if (!r.ok) throw 0; ms.push(performance.now() - t); return Buffer.from(b).toString('latin1') } catch { bad++; return '' } }
const top = (await (await fetch(U + '/api/catalog')).json()).series[0].slug;
async function viewer(i) {
  await wait(Math.random() * 3000); await get('/'); const d = JSON.parse(Buffer.from(await get('/api/series/' + top), 'latin1').toString() || 'null'); if (!d) return; const open = d.list.filter(x => !x.lock), e = open[i % open.length], v = (await get(e.base + '/master.m3u8')).match(/^v\d+/m)?.[0], a = 'a-' + e.audio[i % e.audio.length];
  await Promise.all([v, a].flatMap(x => [get(`${e.base}/${x}/index.m3u8`), get(`${e.base}/${x}/init.mp4`)])); const t0 = performance.now();
  for (let s = 0; s * 4000 < T; s++) { await wait((s - 2) * 4000 - (performance.now() - t0)); await Promise.all([v, a].map(x => get(`${e.base}/${x}/s${s}.m4s`))); if (performance.now() - t0 > Math.max(1, s) * 4000 + 2000) late++ }
}
await Promise.all(Array.from({ length: N }, (_, i) => viewer(i))); ms.sort((a, b) => a - b); const rate = bad / n * 100;
console.log({ viewers: N, requests: n, failedPercent: +rate.toFixed(2), lateSegments: late, medianMs: Math.round(ms[ms.length >> 1]), p95Ms: Math.round(ms[Math.floor(ms.length * .95)]) }); if (rate >= 1) process.exitCode = 1;
