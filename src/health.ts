import type { Env } from './env';
import { masterFor } from './public';
import { tidy } from './pay';
// ตรวจฐานข้อมูล ที่เก็บไฟล์ และตอนล่าสุดที่เผยแพร่ว่าไฟล์เล่นได้จริง
export async function health(env: Env): Promise<{ ok: boolean; problems: string[] }> {
  const problems: string[] = [];
  try {
    const e = await env.DB.prepare(`SELECT e.id, e.live_version v, x.renditions, s.orig_lang l FROM episodes e JOIN versions x ON x.episode_id=e.id AND x.version=e.live_version JOIN series s ON s.id=e.series_id WHERE s.published_at IS NOT NULL ORDER BY random() LIMIT 1`).first<{ id: number; v: number; renditions: string; l: string }>();
    if (e) {
      if (!await masterFor(env, e.id, e.v, true)) problems.push(`ตอน ${e.id} ไม่มีเพลย์ลิสต์`);
      const names = [...(JSON.parse(e.renditions) as { name: string }[]).map(r => r.name), 'a-' + e.l];
      const found = await Promise.all(names.map(n => env.PUB.head(`${e.id}/${e.v}/${n}/index.m3u8`)));
      if (found.some(x => !x)) problems.push(`ตอน ${e.id} ไฟล์หาย`);
    }
    const w = await env.DB.prepare('SELECT coalesce(sum(errors),0) e, coalesce(sum(plays),0) p FROM error_window WHERE bucket>=?').bind(Math.floor(Date.now() / 300_000) - 2).first<{ e: number; p: number }>();
    if (w && w.e >= 5 && w.e > w.p * 0.05) problems.push(`วิดีโอเล่นไม่ได้ ${w.e} ครั้งใน 15 นาที`);
  } catch (e) { console.error('health', e); problems.push('ฐานข้อมูลหรือที่เก็บไฟล์ไม่ตอบสนอง') }
  return { ok: !problems.length, problems };
}
export async function scheduled(env: Env) {
  const h = await health(env);
  await tidy(env).catch(e => console.error('tidy', String(e)));
  await env.DB.prepare('DELETE FROM error_window WHERE bucket<?').bind(Math.floor(Date.now() / 300_000) - 300).run().catch(() => {});
  if (h.ok) return;
  console.error('ALERT', h.problems.join(' | '));
  if (env.ALERT_WEBHOOK) await fetch(env.ALERT_WEBHOOK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: `${env.SITE_NAME}: ${h.problems.join(', ')}`, content: `${env.SITE_NAME}: ${h.problems.join(', ')}` }) });
}
