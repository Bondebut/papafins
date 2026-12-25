import { type Env, HttpError, body, int, json, str } from './env';
import { FILE, copyAll, playlist, removeAll, serve, typeOf } from './media';
import { masterFor } from './public';
import { memberAdmin } from './admin-members';

type Row = Record<string, any>;
const LANG = /^[a-z]{2,3}(-[a-z]{2,4})?$/, now = `strftime('%Y-%m-%dT%H:%M:%SZ','now')`;
const lang = (v: unknown) => { const s = String(v); if (!LANG.test(s)) throw new HttpError(400, 'รหัสภาษาไม่ถูกต้อง'); return s };
const need = async (env: Env, table: 'series' | 'episodes', id: number): Promise<Row> => {
  const r = await env.DB.prepare(`SELECT * FROM ${table} WHERE id=?`).bind(id).first(); if (!r) throw new HttpError(404, 'ไม่พบรายการ'); return r };

async function overview(env: Env) {
  const [s, e, v, t, l, g] = await env.DB.batch<Row>(['SELECT * FROM series ORDER BY pos,id', 'SELECT * FROM episodes ORDER BY series_id,number', 'SELECT * FROM versions', 'SELECT * FROM tracks ORDER BY kind,lang', 'SELECT * FROM languages', 'SELECT * FROM genres ORDER BY pos'].map(q => env.DB.prepare(q)));
  return { languages: l!.results, genres: g!.results, series: s!.results.map(x => ({ ...x, genres: JSON.parse(x.genres), episodes: e!.results.filter(y => y.series_id === x.id).map(y => ({
    ...y, versions: v!.results.filter(z => z.episode_id === y.id && (z.version === y.live_version || z.version === y.draft_version)).map(z => ({ ...z, renditions: JSON.parse(z.renditions), tracks: t!.results.filter(k => k.episode_id === y.id && k.version === z.version) })) })) })) };
}
async function seriesFields(env: Env, b: Row) {
  const f: Row = {};
  if ('slug' in b) { f.slug = str(b.slug, 80); if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug)) throw new HttpError(400, 'ลิงก์ใช้ได้เฉพาะ a-z 0-9 และขีดกลาง') }
  for (const k of ['title_th', 'title_en']) if (k in b) { f[k] = str(b[k], 120); if (!f[k]) throw new HttpError(400, 'ใส่ชื่อเรื่องทั้งไทยและอังกฤษ') }
  for (const k of ['synopsis_th', 'synopsis_en']) if (k in b) f[k] = str(b[k], 1000);
  for (const k of ['warning_th', 'warning_en']) if (k in b) f[k] = str(b[k], 300);
  for (const k of ['ai_made', 'featured']) if (k in b) f[k] = b[k] ? 1 : 0;
  if ('orig_lang' in b) f.orig_lang = lang(b.orig_lang);
  if ('free_eps' in b) { f.free_eps = Number(b.free_eps); if (!Number.isInteger(f.free_eps) || f.free_eps < 0 || f.free_eps > 9999) throw new HttpError(400, 'จำนวนตอนฟรีต้องเป็น 0 ขึ้นไป') }
  if ('genres' in b) {
    const ok = new Set((await env.DB.prepare('SELECT slug FROM genres').all<Row>()).results.map(x => x.slug));
    if (!Array.isArray(b.genres) || b.genres.some(x => !ok.has(x))) throw new HttpError(400, 'หมวดหมู่ไม่ถูกต้อง');
    f.genres = JSON.stringify(b.genres);
  }
  return f;
}
// หน้าแรกมีเรื่องเด่นได้เรื่องเดียว เรื่องที่ตั้งล่าสุดแทนเรื่องเดิม
const onlyFeatured = (env: Env, id: number) => env.DB.prepare('UPDATE series SET featured=0 WHERE id<>? AND featured=1').bind(id).run();
const update = (env: Env, table: 'series' | 'episodes', id: number, f: Row) => {
  const k = Object.keys(f); if (!k.length) throw new HttpError(400, 'ไม่มีข้อมูลให้แก้');
  return env.DB.prepare(`UPDATE ${table} SET ${k.map(x => x + '=?').join(',')} WHERE id=?`).bind(...Object.values(f), id).run() };

async function publishEpisode(env: Env, id: number) {
  const e = await need(env, 'episodes', id), v = e.draft_version;
  if (!v) throw new HttpError(409, 'ยังไม่ได้อัปโหลดไฟล์ของตอนนี้');
  const s = await need(env, 'series', e.series_id);
  const t = (await env.DB.prepare(`SELECT * FROM tracks WHERE episode_id=? AND version=? AND status<>'review'`).bind(id, v).all<Row>()).results;
  if (!t.some(x => x.kind === 'audio' && x.lang === s.orig_lang)) throw new HttpError(409, 'เสียงต้นฉบับยังไม่ผ่านการตรวจ');
  const ver = await env.DB.prepare('SELECT renditions FROM versions WHERE episode_id=? AND version=?').bind(id, v).first<Row>();
  const p = `${id}/${v}/`;
  for (const r of JSON.parse(ver!.renditions)) if (!await copyAll(env.DRAFT, env.PUB, `${p}${r.name}/`)) throw new HttpError(409, `ไฟล์วิดีโอ ${r.name} หาย`);
  if (!await copyAll(env.DRAFT, env.PUB, p + 'poster.jpg')) throw new HttpError(409, 'ภาพตัวอย่างหาย');
  for (const x of t) if (!await copyTrack(env, p, x.kind, x.lang)) throw new HttpError(409, `ไฟล์ภาษา ${x.lang} หาย`);
  await env.DB.batch([
    env.DB.prepare(`UPDATE tracks SET status='published', updated_at=${now} WHERE episode_id=? AND version=? AND status='ready'`).bind(id, v),
    env.DB.prepare(`UPDATE tracks SET status='ready', updated_at=${now} WHERE episode_id=? AND version<>? AND status='published'`).bind(id, v),
    env.DB.prepare(`UPDATE episodes SET live_version=?, published_at=coalesce(published_at,${now}) WHERE id=?`).bind(v, id)]);
  if (e.live_version && e.live_version !== v) await removeAll(env.PUB, `${id}/${e.live_version}/`);
}
const trackPath = (p: string, kind: string, l: string) => kind === 'audio' ? `${p}a-${l}/` : `${p}s-${l}.vtt`;
const copyTrack = (env: Env, p: string, kind: string, l: string) => copyAll(env.DRAFT, env.PUB, trackPath(p, kind, l));

async function unpublishEpisode(env: Env, id: number) {
  const e = await need(env, 'episodes', id);
  // ปิดในฐานข้อมูลก่อน แล้วลบไฟล์สาธารณะ
  await env.DB.batch([env.DB.prepare('UPDATE episodes SET live_version=NULL WHERE id=?').bind(id),
    env.DB.prepare(`UPDATE tracks SET status='ready', updated_at=${now} WHERE episode_id=? AND status='published'`).bind(id)]);
  await removeAll(env.PUB, `${e.id}/`);
}
async function order(env: Env, table: 'series' | 'episodes', col: 'pos' | 'number', ids: unknown, scope?: number) {
  const have = (await env.DB.prepare(`SELECT id FROM ${table}${scope ? ' WHERE series_id=?' : ''}`).bind(...(scope ? [scope] : [])).all<Row>()).results.map(r => r.id);
  if (!Array.isArray(ids) || ids.length !== have.length || new Set(ids).size !== ids.length || ids.some(i => !have.includes(i))) throw new HttpError(409, 'รายการเปลี่ยนไปแล้ว โหลดหน้าใหม่');
  // ใช้เลขติดลบชั่วคราว เพื่อไม่ให้ลำดับชนกันระหว่างแก้
  await env.DB.batch([...ids.map((id, i) => env.DB.prepare(`UPDATE ${table} SET ${col}=? WHERE id=?`).bind(-(i + 1), id)), ...ids.map((id, i) => env.DB.prepare(`UPDATE ${table} SET ${col}=? WHERE id=?`).bind(i + 1, id))]);
}

export async function adminApi(req: Request, env: Env, path: string, who: string): Promise<Response> {
  const p = path.replace(/^\/admin/, ''), M = req.method; let m: RegExpMatchArray | null;
  const is = (method: string, re: RegExp) => M === method && !!(m = p.match(re));
  if (is('GET', /^\/media\/(\d+)\/(\d+)\/(.+)$/)) {
    if (m![3] === 'master.m3u8') { const t = await masterFor(env, +m![1]!, +m![2]!, false); if (!t) throw new HttpError(404, 'ยังไม่มีเสียง'); return playlist(t) }
    if (!FILE.test(m![3]!)) throw new HttpError(404, 'ไม่พบไฟล์');
    return serve(env.DRAFT, p.slice(7), req, 'private, no-store');
  }
  if (is('GET', /^\/img\/([\w-]+\.jpg)$/)) return serve(env.DRAFT, 'covers/' + m![1], req, 'private, no-store');
  if (is('GET', /^\/api\/overview$/)) return json({ who, ...await overview(env) });

  if (is('POST', /^\/api\/series$/)) {
    const f = await seriesFields(env, { title_th: '', title_en: '', slug: '', ...await body(req) });
    if (await env.DB.prepare('SELECT 1 FROM series WHERE slug=?').bind(f.slug).first()) throw new HttpError(409, 'ลิงก์นี้มีเรื่องอื่นใช้แล้ว');
    const k = Object.keys(f), r = await env.DB.prepare(`INSERT INTO series (${k.join(',')},pos) VALUES (${k.map(() => '?').join(',')},(SELECT coalesce(max(pos),0)+1 FROM series)) RETURNING id`).bind(...Object.values(f)).first<Row>();
    if (f.featured) await onlyFeatured(env, r!.id); return json(r, 201);
  }
  if (is('POST', /^\/api\/series\/order$/)) { await order(env, 'series', 'pos', (await body(req)).ids); return json({ ok: true }) }
  if (is('PATCH', /^\/api\/series\/(\d+)$/)) {
    const id = +m![1]!, s = await need(env, 'series', id), f = await seriesFields(env, await body(req));
    if (f.slug && await env.DB.prepare('SELECT 1 FROM series WHERE slug=? AND id<>?').bind(f.slug, id).first()) throw new HttpError(409, 'ลิงก์นี้มีเรื่องอื่นใช้แล้ว');
    if (f.orig_lang && f.orig_lang !== s.orig_lang && await env.DB.prepare('SELECT 1 FROM episodes WHERE series_id=? AND live_version IS NOT NULL').bind(id).first()) throw new HttpError(409, 'ถอนทุกตอนก่อนเปลี่ยนภาษาต้นฉบับ');
    await update(env, 'series', id, f); if (f.featured) await onlyFeatured(env, id); return json({ ok: true });
  }
  if (is('PUT', /^\/api\/series\/(\d+)\/cover$/)) {
    const id = +m![1]!, s = await need(env, 'series', id), data = await req.arrayBuffer(), u = new Uint8Array(data);
    if (data.byteLength > 2_000_000 || u[0] !== 0xff || u[1] !== 0xd8) throw new HttpError(400, 'ภาพปกต้องเป็น JPEG ไม่เกิน 2 MB');
    const cover = `${id}-${crypto.randomUUID().slice(0, 8)}.jpg`;
    await env.DRAFT.put('covers/' + cover, data, { httpMetadata: { contentType: 'image/jpeg' } });
    await update(env, 'series', id, { cover });
    if (s.cover) await env.DRAFT.delete('covers/' + s.cover);
    return json({ cover });
  }
  if (is('POST', /^\/api\/series\/(\d+)\/publish$/)) {
    const id = +m![1]!, s = await need(env, 'series', id), on = !!(await body(req)).on;
    if (on) {
      if (!s.cover) throw new HttpError(409, 'ใส่ภาพปกก่อนเผยแพร่');
      if (!s.synopsis_th || !s.synopsis_en) throw new HttpError(409, 'ใส่เรื่องย่อทั้งไทยและอังกฤษก่อนเผยแพร่');
      if (!await env.DB.prepare('SELECT 1 FROM episodes WHERE series_id=? AND live_version IS NOT NULL').bind(id).first()) throw new HttpError(409, 'เผยแพร่อย่างน้อยหนึ่งตอนก่อน');
    }
    await env.DB.prepare(`UPDATE series SET published_at=${on ? `coalesce(published_at,${now})` : 'NULL'} WHERE id=?`).bind(id).run();
    return json({ ok: true });
  }
  if (is('POST', /^\/api\/series\/(\d+)\/episodes$/)) {
    const id = +m![1]!, b = await body(req); await need(env, 'series', id);
    const n = b.number === undefined ? null : int(b.number);
    if (n && await env.DB.prepare('SELECT 1 FROM episodes WHERE series_id=? AND number=?').bind(id, n).first()) throw new HttpError(409, 'มีตอนนี้แล้ว');
    return json(await env.DB.prepare(`INSERT INTO episodes (series_id,number,title_th,title_en) VALUES (?1,coalesce(?2,(SELECT coalesce(max(number),0)+1 FROM episodes WHERE series_id=?1)),?3,?4) RETURNING id,number`).bind(id, n, str(b.title_th ?? '', 120), str(b.title_en ?? '', 120)).first(), 201);
  }
  if (is('POST', /^\/api\/series\/(\d+)\/episodes\/order$/)) { await order(env, 'episodes', 'number', (await body(req)).ids, +m![1]!); return json({ ok: true }) }
  if (is('PATCH', /^\/api\/episodes\/(\d+)$/)) {
    const id = +m![1]!, b = await body(req), f: Row = {}; await need(env, 'episodes', id);
    for (const k of ['title_th', 'title_en']) if (k in b) f[k] = str(b[k], 120);
    await update(env, 'episodes', id, f); return json({ ok: true });
  }
  // ลบได้เฉพาะรายการที่ยังว่าง เพื่อแก้การกดเพิ่มผิด รายการที่มีไฟล์แล้วให้ถอนแทน
  if (is('DELETE', /^\/api\/episodes\/(\d+)$/)) {
    const e = await need(env, 'episodes', +m![1]!); if (e.last_version) throw new HttpError(409, 'ตอนนี้มีไฟล์แล้ว ใช้ถอนตอนแทน');
    await env.DB.prepare('DELETE FROM episodes WHERE id=? AND last_version=0').bind(e.id).run(); return json({ ok: true });
  }
  if (is('DELETE', /^\/api\/series\/(\d+)$/)) {
    const s = await need(env, 'series', +m![1]!); if (await env.DB.prepare('SELECT 1 FROM episodes WHERE series_id=?').bind(s.id).first()) throw new HttpError(409, 'เรื่องนี้มีตอนแล้ว ใช้ถอนทั้งเรื่องแทน');
    await env.DB.prepare('DELETE FROM series WHERE id=?').bind(s.id).run(); if (s.cover) await env.DRAFT.delete('covers/' + s.cover); return json({ ok: true });
  }
  if (is('POST', /^\/api\/episodes\/(\d+)\/publish$/)) { const id = +m![1]!; (await body(req)).on ? await publishEpisode(env, id) : await unpublishEpisode(env, id); return json({ ok: true }) }

  // เครื่องมือเตรียมตอนเรียกสามขั้น: เปิดเวอร์ชันใหม่ อัปโหลดไฟล์ แล้วบันทึกภาษา
  if (is('POST', /^\/api\/episodes\/(\d+)\/version$/)) {
    const id = +m![1]!, b = await body(req), e = await need(env, 'episodes', id), r = b.renditions, d = Number(b.duration);
    if (!Array.isArray(r) || !r.length || r.length > 5 || r.some(x => !/^v\d{3,4}$/.test(x?.name) || ![x.width, x.height, x.bandwidth].every(n => Number.isInteger(n) && n > 0) || !/^[\w.,]+$/.test(x.codecs)) || !(d > 0 && d < 3600)) throw new HttpError(400, 'ข้อมูลวิดีโอไม่ถูกต้อง');
    const v = e.last_version + 1;
    await env.DB.batch([env.DB.prepare('INSERT INTO versions (episode_id,version,duration,renditions,ai_tool) VALUES (?,?,?,?,?)').bind(id, v, d, JSON.stringify(r.map(({ name, width, height, bandwidth, codecs }) => ({ name, width, height, bandwidth, codecs }))), str(b.ai_tool ?? '', 80)),
      env.DB.prepare('UPDATE episodes SET last_version=?, draft_version=? WHERE id=?').bind(v, v, id)]);
    return json({ version: v }, 201);
  }
  if (is('PUT', /^\/api\/upload\/(\d+)\/(\d+)\/(.+)$/)) {
    const [, id, v, f] = m!; if (!FILE.test(f!)) throw new HttpError(400, 'ชื่อไฟล์ไม่ถูกต้อง');
    const e = await need(env, 'episodes', +id!); if (e.draft_version !== +v!) throw new HttpError(409, 'เวอร์ชันนี้ไม่ใช่ชุดที่กำลังเตรียม');
    const l = f!.match(/^([as])-([a-z-]+)/);
    if (l) { const t = await env.DB.prepare('SELECT status FROM tracks WHERE episode_id=? AND version=? AND kind=? AND lang=?').bind(id, v, l[1] === 'a' ? 'audio' : 'subs', l[2]).first<Row>(); if (t?.status === 'published') throw new HttpError(409, 'ภาษานี้เผยแพร่อยู่ ถอนก่อนแล้วค่อยอัปโหลดทับ') }
    else if (e.live_version === +v!) throw new HttpError(409, 'วิดีโอนี้เผยแพร่อยู่ ให้อัปโหลดเป็นชุดใหม่');
    if (!req.body) throw new HttpError(400, 'ไม่มีไฟล์');
    await env.DRAFT.put(`${id}/${v}/${f}`, req.body, { httpMetadata: { contentType: typeOf(f!) } });
    return json({ ok: true }, 201);
  }
  if (is('POST', /^\/api\/episodes\/(\d+)\/tracks$/)) {
    const id = +m![1]!, b = await body(req), v = int(b.version), l = lang(b.lang), kind = String(b.kind);
    if (kind !== 'audio' && kind !== 'subs') throw new HttpError(400, 'ชนิดไม่ถูกต้อง');
    if (!await env.DB.prepare('SELECT 1 FROM languages WHERE code=?').bind(l).first()) throw new HttpError(409, `เพิ่มภาษา ${l} ในหน้าทีมงานก่อน`);
    if (!await env.DRAFT.head(`${id}/${v}/` + (kind === 'audio' ? `a-${l}/index.m3u8` : `s-${l}.vtt`))) throw new HttpError(409, 'ยังอัปโหลดไฟล์ไม่ครบ');
    await env.DB.prepare(`INSERT INTO tracks (episode_id,version,kind,lang,tool) VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET status='review', reviewer='', tool=excluded.tool, updated_at=${now} WHERE status<>'published'`).bind(id, v, kind, l, str(b.tool ?? '', 80)).run();
    return json({ ok: true }, 201);
  }
  if (is('PATCH', /^\/api\/episodes\/(\d+)\/tracks$/)) {
    const id = +m![1]!, b = await body(req), v = int(b.version), l = lang(b.lang), kind = String(b.kind), to = String(b.status);
    const e = await need(env, 'episodes', id), s = await need(env, 'series', e.series_id);
    const t = await env.DB.prepare('SELECT status FROM tracks WHERE episode_id=? AND version=? AND kind=? AND lang=?').bind(id, v, kind, l).first<Row>();
    if (!t) throw new HttpError(404, 'ไม่พบภาษานี้');
    if (!['review', 'ready', 'published'].includes(to)) throw new HttpError(400, 'สถานะไม่ถูกต้อง');
    const set = () => env.DB.prepare(`UPDATE tracks SET status=?, reviewer=?, updated_at=${now} WHERE episode_id=? AND version=? AND kind=? AND lang=?`).bind(to, who, id, v, kind, l).run();
    if (to === 'published') {
      if (t.status === 'review') throw new HttpError(409, 'ตรวจภาษานี้ก่อนเผยแพร่');
      if (e.live_version !== v) throw new HttpError(409, 'เผยแพร่ตอนก่อน');
      if (!await copyTrack(env, `${id}/${v}/`, kind, l)) throw new HttpError(409, 'ไฟล์หาย');
      await set();
    } else {
      if (t.status === 'published' && kind === 'audio' && l === s.orig_lang) throw new HttpError(409, 'ถอนเสียงต้นฉบับไม่ได้ ให้ถอนทั้งตอนแทน');
      await set(); if (t.status === 'published') await removeAll(env.PUB, trackPath(`${id}/${v}/`, kind, l));
    }
    return json({ ok: true });
  }
  if (is('POST', /^\/api\/languages$/)) {
    const b = await body(req), n = ['name_th', 'name_en', 'native'].map(k => str(b[k], 40)); if (n.some(x => !x)) throw new HttpError(400, 'ใส่ชื่อภาษาให้ครบ');
    await env.DB.prepare('INSERT INTO languages VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET name_th=excluded.name_th,name_en=excluded.name_en,native=excluded.native').bind(lang(b.code), ...n).run();
    return json({ ok: true }, 201);
  }
  if (is('GET', /^\/api\/stats$/)) {
    const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get('days')) || 30)), since = `date('now','+7 hours','-${Math.floor(days) - 1} days')`;
    const [ep, lg, dy] = await env.DB.batch<Row>([
      env.DB.prepare(`SELECT s.title_th, s.title_en, e.number, e.id, sum(plays) plays, sum(completes) completes, sum(errors) errors FROM stats t JOIN episodes e ON e.id=t.episode_id JOIN series s ON s.id=e.series_id WHERE day>=${since} GROUP BY e.id ORDER BY plays DESC LIMIT 100`),
      env.DB.prepare(`SELECT lang, sum(plays) plays FROM stats WHERE day>=${since} GROUP BY lang ORDER BY plays DESC`),
      env.DB.prepare(`SELECT day, sum(plays) plays, sum(completes) completes, sum(errors) errors FROM stats WHERE day>=${since} GROUP BY day ORDER BY day`)]);
    return json({ episodes: ep!.results, languages: lg!.results, days: dy!.results });
  }
  if (is('GET', /^\/api\/reports$/)) return json((await env.DB.prepare(`SELECT r.*, s.title_th, s.title_en, s.slug, e.number FROM reports r JOIN episodes e ON e.id=r.episode_id JOIN series s ON s.id=e.series_id ORDER BY r.status='done', r.id DESC LIMIT 200`).all()).results);
  if (is('PATCH', /^\/api\/reports\/(\d+)$/)) { const st = String((await body(req)).status); if (st !== 'open' && st !== 'done') throw new HttpError(400, 'สถานะไม่ถูกต้อง'); await env.DB.prepare('UPDATE reports SET status=? WHERE id=?').bind(st, +m![1]!).run(); return json({ ok: true }) }
  const r = await memberAdmin(req, env, p, who); if (r) return r;
  throw new HttpError(404, 'ไม่พบคำสั่งนี้');
}
