import { type Env, HttpError, body, int, json, str } from './env';
import { locked, requireMember } from './members';
import { FILE, type Rendition, master, playlist, serve } from './media';

const pick = (s: Record<string, unknown>) => ({
  slug: s.slug, title: { th: s.title_th, en: s.title_en }, genres: JSON.parse(s.genres as string), cover: `/img/${s.cover}`,
  ai: !!s.ai_made, featured: !!s.featured, at: s.published_at, episodes: s.n, nums: s.nums });

export async function catalog(env: Env) {
  const [s, g, l] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(`SELECT s.*, (SELECT count(*) FROM episodes e WHERE e.series_id=s.id AND e.live_version IS NOT NULL) n,
      (SELECT group_concat(number) FROM episodes e WHERE e.series_id=s.id AND e.live_version IS NOT NULL) nums
      FROM series s WHERE s.published_at IS NOT NULL AND n>0 ORDER BY s.pos, s.id`),
    env.DB.prepare('SELECT slug, name_th th, name_en en FROM genres ORDER BY pos'),
    env.DB.prepare('SELECT code, name_th th, name_en en, native FROM languages')]);
  return { series: s!.results.map(r => ({ ...pick({ ...r, nums: String(r.nums).split(',').map(Number).sort((a, b) => a - b) }), synopsis: { th: r.synopsis_th, en: r.synopsis_en } })), genres: g!.results, languages: l!.results };
}
export async function seriesDetail(env: Env, slug: string) {
  const s = await env.DB.prepare('SELECT *, EXISTS(SELECT 1 FROM plans WHERE active=1) sell FROM series WHERE slug=? AND published_at IS NOT NULL').bind(slug).first();
  if (!s) return null;
  const [e, t] = await env.DB.batch<Record<string, any>>([
    env.DB.prepare(`SELECT e.*, v.duration FROM episodes e JOIN versions v ON v.episode_id=e.id AND v.version=e.live_version WHERE series_id=? ORDER BY number`).bind(s.id),
    env.DB.prepare(`SELECT t.* FROM tracks t JOIN episodes e ON e.id=t.episode_id AND e.live_version=t.version WHERE e.series_id=? AND t.status='published' ORDER BY t.lang`).bind(s.id)]);
  if (!e!.results.length) return null;
  const langs = (id: number, k: string) => t!.results.filter(x => x.episode_id === id && x.kind === k).map(x => x.lang);
  return { ...pick({ ...s, n: e!.results.length, nums: e!.results.map(x => x.number) }), synopsis: { th: s.synopsis_th, en: s.synopsis_en }, warning: { th: s.warning_th, en: s.warning_en }, orig: s.orig_lang,
    list: e!.results.map(x => ({ id: x.id, n: x.number, title: { th: x.title_th, en: x.title_en }, lock: (!!s.sell && x.number > Number(s.free_eps)) || undefined, dur: x.duration, base: `/media/${x.id}/${x.live_version}`, audio: langs(x.id, 'audio'), subs: langs(x.id, 'subs') })) };
}
export type SeriesDetail = NonNullable<Awaited<ReturnType<typeof seriesDetail>>>;

export async function masterFor(env: Env, id: number, ver: number, publishedOnly: boolean): Promise<string | null> {
  const [v, t, l] = await env.DB.batch<Record<string, any>>([
    env.DB.prepare(`SELECT v.renditions, s.orig_lang, e.live_version, s.published_at FROM versions v JOIN episodes e ON e.id=v.episode_id JOIN series s ON s.id=e.series_id WHERE v.episode_id=? AND v.version=?`).bind(id, ver),
    env.DB.prepare(`SELECT lang, status FROM tracks WHERE episode_id=? AND version=? AND kind='audio'`).bind(id, ver),
    env.DB.prepare('SELECT code, native FROM languages')]);
  const row = v!.results[0];
  if (!row || (publishedOnly && (row.live_version !== ver || !row.published_at))) return null;
  const audio = t!.results.filter(x => !publishedOnly || x.status === 'published').map(x => x.lang);
  return audio.length ? master(JSON.parse(row.renditions) as Rendition[], audio, row.orig_lang, new Map(l!.results.map(x => [x.code, x.native]))) : null;
}

const REPORTS = ['playback', 'audio', 'subtitles', 'inappropriate', 'other'];
const live = async (env: Env, id: number) => {
  if (!await env.DB.prepare('SELECT 1 FROM episodes WHERE id=? AND live_version IS NOT NULL').bind(id).first()) throw new HttpError(404, 'ไม่พบตอนนี้') };

export async function publicApi(req: Request, env: Env, path: string): Promise<Response | null> {
  let m: RegExpMatchArray | null;
  const ip = req.headers.get('cf-connecting-ip') ?? 'local', read = req.method === 'GET' || req.method === 'HEAD';
  if (read && (m = path.match(/^\/media\/(\d+)\/(\d+)\/(.+)$/))) {
    // ล็อกที่ไฟล์ด้วย ไม่ใช่แค่หน้าเว็บ เปิดให้ทุกคนเฉพาะภาพตัวอย่าง
    const lock = m[3] !== 'poster.jpg' && await locked(env, +m[1]!); if (lock) await requireMember(req, env);
    if (m[3] === 'master.m3u8') { const t = await masterFor(env, +m[1]!, +m[2]!, true); if (!t) throw new HttpError(404, 'ไม่พบไฟล์'); return playlist(t) }
    if (!FILE.test(m[3]!)) throw new HttpError(404, 'ไม่พบไฟล์');
    const r = await serve(env.PUB, path.slice(7), req, m[3]!.endsWith('.vtt') ? 'no-cache' : lock ? 'private, max-age=86400' : 'public, max-age=86400');
    if (lock) r.headers.set('vary', 'cookie'); return r;
  }
  if (read && (m = path.match(/^\/img\/([\w-]+\.jpg)$/))) {
    if (!await env.DB.prepare('SELECT 1 FROM series WHERE cover=? AND published_at IS NOT NULL').bind(m[1]).first()) throw new HttpError(404, 'ไม่พบไฟล์');
    return serve(env.DRAFT, 'covers/' + m[1], req, 'public, max-age=604800');
  }
  if (read && path === '/api/catalog') return json(await catalog(env), 200, { 'cache-control': 'no-cache' });
  if (read && (m = path.match(/^\/api\/series\/([a-z0-9-]+)$/))) { const s = await seriesDetail(env, m[1]!); if (!s) throw new HttpError(404, 'ไม่พบซีรีย์'); return json(s, 200, { 'cache-control': 'no-cache' }) }
  if (req.method === 'POST' && path === '/api/event') {
    if (!(await env.RL_EVENT.limit({ key: ip })).success) throw new HttpError(429, 'ส่งถี่เกินไป');
    const b = await body(req, 500), id = int(b.episode), col = { play: 'plays', complete: 'completes', error: 'errors' }[String(b.type)], lang = str(b.lang, 8);
    if (!col || !/^[a-z]{2,3}(-[a-z]{2,4})?$/.test(lang)) throw new HttpError(400, 'ข้อมูลไม่ถูกต้อง');
    await live(env, id);
    const q = [env.DB.prepare(`INSERT INTO stats (day,episode_id,lang,${col}) VALUES (date('now','+7 hours'),?,?,1) ON CONFLICT DO UPDATE SET ${col}=${col}+1`).bind(id, lang)];
    if (col !== 'completes') q.push(env.DB.prepare(`INSERT INTO error_window (bucket,${col}) VALUES (?,1) ON CONFLICT DO UPDATE SET ${col}=${col}+1`).bind(Math.floor(Date.now() / 300_000)));
    await env.DB.batch(q);
    return new Response(null, { status: 204 });
  }
  if (req.method === 'POST' && path === '/api/report') {
    if (!(await env.RL_REPORT.limit({ key: ip })).success) throw new HttpError(429, 'ส่งถี่เกินไป รอสักครู่แล้วลองใหม่');
    const b = await body(req, 5000), id = int(b.episode), kind = String(b.kind);
    if (!REPORTS.includes(kind)) throw new HttpError(400, 'เลือกประเภทปัญหา');
    await live(env, id);
    await env.DB.prepare('INSERT INTO reports (episode_id,kind,detail,lang) VALUES (?,?,?,?)').bind(id, kind, str(b.detail ?? '', 1000), str(b.lang ?? '', 8)).run();
    return json({ ok: true }, 201);
  }
  return null;
}
