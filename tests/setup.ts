// สร้างซีรีย์ทดสอบที่เสียงบอกภาษาและเวลาได้: เสียงนำร่อง 300 Hz คืออังกฤษ 600 Hz คือไทย และความถี่กวาดบอกตำแหน่งเวลา
import { execFile, execFileSync } from 'node:child_process'; import { promisify } from 'node:util'; import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { startAudio } from './ear';
export const SITE = 'http://localhost:8799', DUR = 24, DIR = 'out/fixture/';
export const api = async (m: string, p: string, b?: unknown): Promise<any> => { const r = await fetch(SITE + '/admin/api' + p, { method: m, body: b instanceof Uint8Array ? b as BodyInit : b === undefined ? undefined : JSON.stringify(b) }), j: any = await r.json(); if (!r.ok) throw Error(`${m} ${p}: ${j.error}`); return j };
const ff = (...a: string[]) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...a]);
export const prepare = (slug: string, ep: number, args: string[]) => promisify(execFile)(process.execPath, ['tools/prepare.mjs', '--series', slug, '--episode', String(ep), ...args], { env: { ...process.env, SITE_URL: SITE } });
export async function make(slug: string, th: string, en: string, eps: string[][], extra = {}) {
  const { id } = await api('POST', '/series', { slug, title_th: th, title_en: en, synopsis_th: 'เรื่องย่อทดสอบ', synopsis_en: 'Test synopsis', genres: ['mystery'], ...extra }); await api('PUT', `/series/${id}/cover`, new Uint8Array(execFileSync('ffmpeg', ['-v', 'error', '-i', DIR + 'v.mp4', '-frames:v', '1', '-f', 'mjpeg', '-'])));
  for (const [i, langs] of eps.entries()) {
    await prepare(slug, i + 1, ['--video', DIR + 'v.mp4', ...langs.flatMap(l => ['--audio', `${l}=${DIR}${l}.wav`]), '--subs', `en=${DIR}en.srt`, '--subs', `th=${DIR}th.srt`]);
    const e = (await api('GET', '/overview')).series.find((s: any) => s.id === id).episodes[i], v = e.versions[0];
    for (const t of v.tracks) await api('PATCH', `/episodes/${e.id}/tracks`, { version: v.version, kind: t.kind, lang: t.lang, status: 'ready' }); await api('POST', `/episodes/${e.id}/publish`, { on: true });
  }
  await api('POST', `/series/${id}/publish`, { on: true }); return id as number;
}
export default async function () {
  if (!startAudio()) console.warn('ไม่มี pulseaudio: ข้อทดสอบเสียงบน Firefox และ WebKit จะไม่ผ่าน');
  // wrangler dev โหลดตัวเองใหม่หนึ่งครั้งหลังเพิ่ง build รอให้นิ่งก่อน
  for (let ok = 0, i = 0; ok < 8; i++) { if (i > 80) throw Error('ระบบทดสอบไม่พร้อม'); ok = await fetch(SITE + '/healthz').then(r => r.ok ? ok + 1 : 0, () => 0); await new Promise(r => setTimeout(r, 400)) }
  mkdirSync(DIR, { recursive: true });
  if (!existsSync(DIR + 'v.mp4')) ff('-f', 'lavfi', '-i', `testsrc2=s=720x1280:r=30:d=${DUR}`, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', DIR + 'v.mp4');
  for (const [l, f] of [['en', 300], ['th', 600]] as const) if (!existsSync(DIR + l + '.wav')) ff('-f', 'lavfi', '-i', `aevalsrc='0.3*sin(2*PI*${f}*t)+0.3*sin(2*PI*(1000*t+75*t*t))':s=48000:d=${DUR}`, DIR + l + '.wav');
  writeFileSync(DIR + 'en.srt', '1\n00:00:00,000 --> 00:00:20,000\nHello <b>there</b>\n'); writeFileSync(DIR + 'th.srt', '1\r\n00:00:00,000 --> 00:00:20,000\r\nสวัสดีครับ\r\n');
  await Promise.all([make('tone', 'เรื่องทดสอบ', 'Tone Test', [['en', 'th'], ['en', 'th'], ['en']], { featured: true, free_eps: 99, warning_th: 'มีเสียงดัง', warning_en: 'Loud sounds' }), make('laugh', 'หัวเราะ', 'Laugh Out', [['en']], { genres: ['comedy'], ai_made: false, free_eps: 99 }), make('gate', 'หลังประตู', 'Behind the Gate', [['en', 'th'], ['en', 'th'], ['en']], { genres: ['drama'] })]);
  // ยังไม่มีแพ็กเกจที่เปิดขาย ทุกตอนต้องฟรี เปิดขายแล้วล็อกทันที ปิดขายแล้วกลับมาฟรี
  const two = (await (await fetch(SITE + '/api/series/gate')).json() as any).list[1], state = async () => [(await fetch(SITE + two.base + '/master.m3u8')).status, !!(await (await fetch(SITE + '/api/series/gate')).json() as any).list[1].lock].join();
  const must = async (want: string, when: string) => { const got = await state(); if (got !== want) throw Error(`${when}: ได้ ${got} ต้องเป็น ${want}`) };
  await must('200,false', 'ยังไม่มีแพ็กเกจ'); const { id } = await api('POST', '/plans', { name_th: 'รายเดือน', name_en: 'Monthly', price: 99, months: 1 }); await must('200,false', 'แพ็กเกจยังไม่เปิดขาย');
  await api('PATCH', '/plans/' + id, { active: true }); await must('403,true', 'เปิดขาย'); await api('PATCH', '/plans/' + id, { active: false }); await must('200,false', 'ปิดขาย'); await api('PATCH', '/plans/' + id, { active: true });
  await api('POST', '/plans', { name_th: 'ราย 3 เดือน', name_en: '3 months', price: 249, months: 3, active: true }); await must('403,true', 'เปิดขายสองแพ็กเกจ');
}
