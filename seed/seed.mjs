// ใส่ซีรีย์ตัวอย่างลงระบบในเครื่อง ผ่านทางเดียวกับที่ทีมงานใช้จริง
import { execFile } from 'node:child_process'; import { readFile } from 'node:fs/promises'; import { promisify } from 'node:util';
const site = process.env.SITE_URL ?? 'http://localhost:8787', run = promisify(execFile), M = 'seed/media/';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(site)) throw Error('ข้อมูลตัวอย่างใช้กับเครื่องในบ้านเท่านั้น');
const api = async (m, p, b) => { const r = await fetch(site + '/admin/api' + p, { method: m, body: b instanceof Buffer ? b : JSON.stringify(b) }), j = await r.json(); if (!r.ok) throw Error(p + ' ' + j.error); return j };
const note = [' ภาพวาดและเสียงสังเคราะห์เป็นตัวอย่าง', ' Sample artwork and synthetic voices.'];
const S = [
  { slug: 'the-last-ferry', cover: 'cover-ferry', title_th: 'เรือเที่ยวสุดท้าย', title_en: 'The Last Ferry', synopsis_th: 'แดนมาถึงท่าเรือช้าไปสิบนาที แต่ตั๋วในมือเขาเก่าสามสิบปี' , synopsis_en: 'Dan reaches the pier ten minutes late, holding a ticket that is thirty years old.', warning_th: 'มีบรรยากาศลึกลับและพูดถึงการสูญเสียคนในครอบครัว', warning_en: 'Eerie scenes and talk of losing a family member.', genres: ['mystery', 'drama'], featured: true, eps: [[1, 'ตั๋วเก่าสามสิบปี', 'A thirty-year-old ticket', 'en,th'], [2, 'แสงไฟกลางน้ำ', 'A light on the water', 'en,th'], [3, 'เรือหมายเลขเก้า', 'Boat number nine', 'en']] },
  { slug: 'nine-oclock', cover: 'cover-watch', title_th: 'สามทุ่มตรง', title_en: "Nine O'Clock", synopsis_th: 'นาฬิกาที่หยุดเดินมาสามสิบปี เริ่มเดินอีกครั้งในคืนเดียว', synopsis_en: 'A watch that stopped thirty years ago starts ticking again.', genres: ['mystery', 'thriller'], eps: [[3, 'นาฬิกาเริ่มเดิน', 'It is ticking', 'en']] },
  { slug: 'light-on-the-water', cover: 'cover-light', title_th: 'แสงกลางน้ำ', title_en: 'Light on the Water', synopsis_th: 'ไม่มีเรือเหลือแล้วคืนนี้ แต่มีแสงไฟกำลังเข้ามาใกล้', synopsis_en: 'There are no more boats tonight, yet a light keeps coming closer.', genres: ['fantasy', 'romance'], eps: [[2, 'เสียงเครื่องเรือ', 'The sound of an engine', 'en,th']] }];
for (const { cover, eps, ...s } of S) {
  s.synopsis_th += note[0]; s.synopsis_en += note[1];
  const { id } = await api('POST', '/series', { ...s, ai_made: false, orig_lang: 'en' }); await api('PUT', `/series/${id}/cover`, await readFile(`${M}${cover}.jpg`));
  for (const [i, [src, th, en, langs]] of eps.entries()) {
    const a = ['tools/prepare.mjs', '--series', s.slug, '--episode', String(i + 1), '--video', `${M}ep${src}.mp4`, '--tool', 'espeak-ng', '--ai-tool', 'ภาพวาดด้วยโค้ด', ...langs.split(',').flatMap(l => ['--audio', `${l}=${M}ep${src}-${l}.mp3`]), ...['en', 'th'].flatMap(l => ['--subs', `${l}=${M}ep${src}-${l}.vtt`])];
    await run(process.execPath, a, { env: { ...process.env, SITE_URL: site } });
    const e = (await (await fetch(site + '/admin/api/overview')).json()).series.find(x => x.id === id).episodes[i], v = e.versions[0]; await api('PATCH', `/episodes/${e.id}`, { title_th: th, title_en: en });
    for (const t of v.tracks) await api('PATCH', `/episodes/${e.id}/tracks`, { version: v.version, kind: t.kind, lang: t.lang, status: 'ready' });
    await api('POST', `/episodes/${e.id}/publish`, { on: true }); console.log(s.slug, i + 1);
  }
  await api('POST', `/series/${id}/publish`, { on: true });
}
