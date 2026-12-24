#!/usr/bin/env node
// เครื่องมือเตรียมตอน: แปลงวิดีโอเป็น HLS แยกเสียงรายภาษา แล้วอัปโหลดเป็นชุดที่รอตรวจ
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const HELP = `วิธีใช้
  ตอนใหม่ หรือวิดีโอชุดใหม่:
    node tools/prepare.mjs --series <ลิงก์เรื่อง> --episode <เลขตอน> --video ep1.mp4 \\
      --audio en=ep1-en.wav --audio th=ep1-th.wav --subs th=ep1-th.srt --ai-tool "Wan 2.2 5B" --tool HeyGen
  เพิ่มภาษาให้ชุดเดิม: ใช้คำสั่งเดียวกันโดยไม่ใส่ --video
  --dry-run   แปลงและตรวจอย่างเดียว ไม่อัปโหลด เก็บผลไว้ที่ --out
ที่อยู่ระบบและสิทธิ์ตั้งใน environment: SITE_URL, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET`;
const { values: a } = parseArgs({ options: { series: { type: 'string' }, episode: { type: 'string' }, video: { type: 'string' }, audio: { type: 'string', multiple: true, default: [] }, subs: { type: 'string', multiple: true, default: [] }, 'ai-tool': { type: 'string', default: '' }, tool: { type: 'string', default: '' }, out: { type: 'string' }, 'dry-run': { type: 'boolean' }, help: { type: 'boolean' } } });
const stop = m => { console.error('หยุด: ' + m); process.exit(1) };
if (a.help) { console.log(HELP); process.exit() }
if (!a['dry-run'] && (!a.series || !a.episode)) stop('ต้องใส่ --series และ --episode\n\n' + HELP);
if (!a.video && !a.audio.length && !a.subs.length) stop('ไม่มีไฟล์ให้เตรียม\n\n' + HELP);

const run = (cmd, args) => new Promise((ok, no) => { const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }); let o = '', e = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => e += d); p.on('error', () => no(Error(`ไม่พบโปรแกรม ${cmd} ติดตั้ง ffmpeg ก่อน`))); p.on('close', c => c ? no(Error(`${cmd}: ${e.slice(-800)}`)) : ok(o)) });
const probe = async f => JSON.parse(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,r_frame_rate:stream_side_data=rotation', '-of', 'json', f]));
const pairs = (list, what) => list.map(x => { const m = x.match(/^([a-z]{2,3}(?:-[a-z]{2,4})?)=(.+)$/); if (!m) stop(`${what} ต้องเป็นรูปแบบ ภาษา=ไฟล์ เช่น th=ep1.wav`); return [m[1], m[2]] });
const audio = pairs(a.audio, '--audio'), subs = pairs(a.subs, '--subs'), SEG = 4;
// ffmpeg หาโฟลเดอร์ของ init.mp4 จาก / เท่านั้น จึงต้องไม่ส่ง \ ของ Windows ให้
const slash = p => p.replaceAll('\\', '/');
const hls = dir => ['-f', 'hls', '-hls_time', String(SEG), '-hls_playlist_type', 'vod', '-hls_segment_type', 'fmp4', '-hls_fmp4_init_filename', 'init.mp4', '-hls_segment_filename', slash(join(dir, 's%d.m4s')), slash(join(dir, 'index.m3u8'))];
const { mkdir } = await import('node:fs/promises');

const out = a.out ? resolve(a.out) : await mkdtemp(join(tmpdir(), 'episode-'));
await mkdir(out, { recursive: true });
if ((await readdir(out)).length) stop(`โฟลเดอร์ ${out} ไม่ว่าง`);

const LADDER = [[480, 700, '4d401f'], [720, 1600, '4d401f'], [1080, 3500, '640028']];
let duration, renditions;
async function video(f) {
  const p = await probe(f), v = p.streams.find(s => s.codec_type === 'video'); if (!v) stop('ไฟล์นี้ไม่มีภาพ');
  const rot = Math.abs(v.side_data_list?.find(s => s.rotation !== undefined)?.rotation ?? 0) % 180 === 90, [W, H] = rot ? [v.height, v.width] : [v.width, v.height];
  duration = Number(p.format.duration);
  if (H <= W) stop(`วิดีโอต้องเป็นแนวตั้ง ไฟล์นี้ ${W}x${H}`);
  if (Math.abs(W / H - 9 / 16) > 0.02) console.warn(`เตือน: สัดส่วนไม่ใช่ 9:16 (${W}x${H})`);
  if (duration < 55 || duration > 130) console.warn(`เตือน: ตอนยาว ${duration.toFixed(0)} วินาที แผนกำหนด 1-2 นาที`);
  // Wan 2.2 ให้ภาพกว้าง 704 จึงนับไฟล์ที่แคบกว่าขั้นไม่เกิน 10% เป็นขั้นนั้น โดยไม่ขยายภาพ
  const steps = W < 480 ? [] : LADDER.filter(([w]) => w * 0.9 <= W).map(([w, k, c]) => [Math.min(w, W - W % 2), k, c]), [n, d] = v.r_frame_rate.split('/').map(Number), fps = Math.min(30, n / d);
  if (!steps.length) stop(`วิดีโอกว้าง ${W} พิกเซล ต้องอย่างน้อย 480`);
  renditions = [];
  for (const [w, kbps, codec] of steps) {
    const name = 'v' + w, dir = join(out, name), h = 2 * Math.round(H * w / W / 2); await mkdir(dir);
    console.log(`แปลงภาพ ${w}x${h}`);
    await run('ffmpeg', ['-y', '-v', 'error', '-i', f, '-map', '0:v:0', '-an', '-sn', '-vf', `scale=${w}:${h},setsar=1,fps=${fps},format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-profile:v', w > 720 ? 'high' : 'main', '-level', w > 720 ? '4.0' : '3.1', '-crf', '22', '-maxrate', kbps + 'k', '-bufsize', kbps * 2 + 'k', '-force_key_frames', `expr:gte(t,n_forced*2)`, '-sc_threshold', '0', '-map_metadata', '-1', ...hls(dir)]);
    let peak = 0; const lens = [...(await readFile(join(dir, 'index.m3u8'), 'utf8')).matchAll(/#EXTINF:([\d.]+)/g)].map(m => +m[1]);
    for (const [i, s] of lens.entries()) peak = Math.max(peak, (await stat(join(dir, `s${i}.m4s`))).size * 8 / s);
    renditions.push({ name, width: w, height: h, bandwidth: Math.round(peak + 140_000), codecs: `avc1.${codec},mp4a.40.2` });
  }
  await run('ffmpeg', ['-y', '-v', 'error', '-ss', String(duration / 4), '-i', f, '-frames:v', '1', '-vf', `scale=${Math.min(W, 720)}:-2`, '-q:v', '4', '-map_metadata', '-1', join(out, 'poster.jpg')]);
}
async function sound(lang, f) {
  const p = await probe(f), d = Number(p.format.duration); if (!p.streams.some(s => s.codec_type === 'audio')) stop(`${f} ไม่มีเสียง`);
  if (d > duration + 0.5) stop(`เสียง ${lang} ยาวกว่าภาพ ${(d - duration).toFixed(1)} วินาที ย่อบทแปลแล้วทำเสียงใหม่`);
  if (d < duration - 3) console.warn(`เตือน: เสียง ${lang} สั้นกว่าภาพ ${(duration - d).toFixed(1)} วินาที จะเติมความเงียบให้`);
  const dir = join(out, 'a-' + lang); await mkdir(dir); console.log(`แปลงเสียง ${lang}`);
  // ปรับความดังให้เท่ากันทุกภาษา และเติมความเงียบให้ยาวเท่าภาพ
  await run('ffmpeg', ['-y', '-v', 'error', '-i', f, '-map', '0:a:0', '-vn', '-af', `loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,apad,atrim=0:${duration}`, '-ac', '2', '-c:a', 'aac', '-b:a', '128k', '-map_metadata', '-1', ...hls(dir)]);
}
async function subtitle(lang, f) {
  let t = (await readFile(f, 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!t.startsWith('WEBVTT')) t = 'WEBVTT\n\n' + t.replace(/(\d\d:\d\d:\d\d),(\d{3})/g, '$1.$2');
  const sec = s => s.split(':').reduce((x, y) => x * 60 + +y, 0), times = [...t.matchAll(/((?:\d+:)?\d\d:\d\d\.\d{3}) --> ((?:\d+:)?\d\d:\d\d\.\d{3})/g)];
  if (!times.length) stop(`${f} ไม่มีคำบรรยายที่อ่านได้`);
  for (const [, s, e] of times) if (sec(s) >= sec(e) || sec(s) > duration) stop(`คำบรรยาย ${lang} เวลาผิดที่ ${s}`);
  await writeFile(join(out, `s-${lang}.vtt`), t);
}

const site = (process.env.SITE_URL ?? 'http://localhost:8787').replace(/\/$/, ''), auth = process.env.CF_ACCESS_CLIENT_ID ? { 'CF-Access-Client-Id': process.env.CF_ACCESS_CLIENT_ID, 'CF-Access-Client-Secret': process.env.CF_ACCESS_CLIENT_SECRET ?? '' } : {};
async function api(method, path, body, raw) {
  for (let i = 0; ; i++) {
    let r; try { r = await fetch(site + '/admin' + path, { method, headers: { ...auth, ...(raw ? {} : { 'content-type': 'application/json' }) }, body: raw ?? (body && JSON.stringify(body)), redirect: 'manual' }) } catch (e) { if (i < 3) { await new Promise(r => setTimeout(r, 1000 * 2 ** i)); continue } stop(`ติดต่อ ${site} ไม่ได้`) }
    if (r.ok) return r.json();
    if (r.status >= 500 && i < 3 && method === 'PUT') { await new Promise(r => setTimeout(r, 1000 * 2 ** i)); continue }
    if (r.status >= 300 && r.status < 400) stop('ยังไม่ได้รับสิทธิ์ ตรวจ CF_ACCESS_CLIENT_ID และ CF_ACCESS_CLIENT_SECRET');
    stop((await r.json().catch(() => ({}))).error ?? `ระบบตอบ ${r.status}`);
  }
}
let ep, version;
if (!a['dry-run']) {
  const o = await api('GET', '/api/overview'), s = o.series.find(x => x.slug === a.series); if (!s) stop(`ไม่พบซีรีย์ ${a.series} เพิ่มในหน้าทีมงานก่อน`);
  for (const [l] of [...audio, ...subs]) if (!o.languages.some(x => x.code === l)) stop(`เพิ่มภาษา ${l} ในหน้าทีมงานก่อน`);
  if (a.video && !audio.some(([l]) => l === s.orig_lang)) stop(`ต้องมีเสียงต้นฉบับ (${s.orig_lang})`);
  ep = s.episodes.find(e => e.number === +a.episode);
  if (!a.video) { const v = ep?.versions.find(x => x.version === ep.draft_version); if (!v) stop('ตอนนี้ยังไม่มีวิดีโอ ใส่ --video'); version = v.version; duration = v.duration }
  else ep ??= await api('POST', `/api/series/${s.id}/episodes`, { number: +a.episode });
} else if (!a.video) stop('--dry-run ต้องใส่ --video');
if (a.video) await video(a.video);
for (const [l, f] of audio) await sound(l, f);
for (const [l, f] of subs) await subtitle(l, f);
if (a['dry-run']) { await writeFile(join(out, 'episode.json'), JSON.stringify({ duration, renditions }, null, 2)); console.log('เสร็จ เก็บไว้ที่ ' + out); process.exit() }

if (a.video) ({ version } = await api('POST', `/api/episodes/${ep.id}/version`, { duration, renditions, ai_tool: a['ai-tool'] }));
const files = (await readdir(out, { recursive: true, withFileTypes: true })).filter(f => f.isFile()).map(f => join(f.parentPath, f.name)); let i = 0, done = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (i < files.length) { const f = files[i++], rel = slash(relative(out, f)); await api('PUT', `/api/upload/${ep.id}/${version}/${rel}`, null, await readFile(f)); if (++done % 20 === 0 || done === files.length) console.log(`อัปโหลด ${done}/${files.length}`) } }));
for (const [kind, list] of [['audio', audio], ['subs', subs]]) for (const [lang] of list) await api('POST', `/api/episodes/${ep.id}/tracks`, { version, kind, lang, tool: a.tool });
if (!a.out) await rm(out, { recursive: true, force: true });
console.log(`เสร็จ ตอนที่ ${a.episode} ชุดที่ ${version} รอตรวจในหน้าทีมงาน ${site}/admin`);
