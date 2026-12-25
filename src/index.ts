import { type Env, HttpError, json } from './env';
import { requireStaff, sameOrigin } from './auth';
import { adminApi } from './admin';
import { catalog, publicApi, seriesDetail } from './public';
import { health, scheduled } from './health';
import { page } from './page';
import { flags, forgetCache, memberApi } from './members';

async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url), path = url.pathname, read = req.method === 'GET' || req.method === 'HEAD';
  if (path === '/admin' || path.startsWith('/admin/')) {
    const who = await requireStaff(req, env);
    if (!read) sameOrigin(req);
    if (path === '/admin' || path === '/admin/') return page(env, url, { admin: true });
    // ทีมงานแก้ราคา จำนวนตอนฟรี หรือสิทธิ์แล้วต้องมีผลทันที
    try { return await adminApi(req, env, path, who) } finally { if (!read) forgetCache() }
  }
  if (path === '/healthz') { const h = await health(env); return json({ ok: h.ok }, h.ok ? 200 : 503) }
  if (!read) sameOrigin(req);
  const r = await publicApi(req, env, path) ?? await memberApi(req, env, path);
  if (r) return r;
  if (!read) throw new HttpError(405, 'ใช้คำสั่งนี้ไม่ได้');
  if (path.startsWith('/api/') || path.startsWith('/media/') || path.startsWith('/img/')) throw new HttpError(404, 'ไม่พบรายการ');
  const me = await flags(req, env);
  if (path === '/') { const c = await catalog(env), top = c.series.find(s => s.featured) ?? c.series[0]; return page(env, url, { me, catalog: c, lead: top && await seriesDetail(env, String(top.slug)) || undefined }) }
  if (['/search', '/saved', '/terms', '/privacy', '/offline', '/join'].includes(path)) return page(env, url, { me, catalog: ['/search', '/saved', '/join'].includes(path) ? await catalog(env) : undefined });
  if (['/me', '/reset', '/pay'].includes(path)) return page(env, url, { me, hide: true, catalog: await catalog(env) });
  const m = path.match(/^\/(s|w)\/([a-z0-9-]+)(?:\/(\d+))?$/);
  if (m && (m[1] === 's') === !m[3]) {
    const s = await seriesDetail(env, m[2]!), ep = m[3] ? s?.list.find(e => e.n === +m[3]!) : undefined;
    if (s && (!m[3] || ep)) return page(env, url, { me, series: s, ep });
  }
  return page(env, url, { me, status: 404 });
}
export default {
  async fetch(req, env) {
    try { return await route(req, env) }
    catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
      console.error(req.method, new URL(req.url).pathname, e);
      return json({ error: 'ระบบขัดข้อง ลองใหม่อีกครั้ง' }, 500);
    }
  },
  scheduled: (_c, env, ctx) => ctx.waitUntil(scheduled(env)),
} satisfies ExportedHandler<Env>;
