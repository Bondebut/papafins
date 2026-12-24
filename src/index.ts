import { type Env, HttpError, json } from './env';
import { requireStaff, sameOrigin } from './auth';
import { adminApi } from './admin';
import { catalog, publicApi, seriesDetail } from './public';
import { health, scheduled } from './health';
import { page } from './page';

async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url), path = url.pathname, read = req.method === 'GET' || req.method === 'HEAD';
  if (path === '/admin' || path.startsWith('/admin/')) {
    const who = await requireStaff(req, env);
    if (!read) sameOrigin(req);
    return path === '/admin' || path === '/admin/' ? page(env, url, { admin: true }) : adminApi(req, env, path, who);
  }
  if (path === '/healthz') { const h = await health(env); return json({ ok: h.ok }, h.ok ? 200 : 503) }
  if (!read) sameOrigin(req);
  const r = await publicApi(req, env, path);
  if (r) return r;
  if (!read) throw new HttpError(405, 'ใช้คำสั่งนี้ไม่ได้');
  if (path.startsWith('/api/') || path.startsWith('/media/') || path.startsWith('/img/')) throw new HttpError(404, 'ไม่พบรายการ');
  if (path === '/') { const c = await catalog(env), top = c.series.find(s => s.featured) ?? c.series[0]; return page(env, url, { catalog: c, lead: top && await seriesDetail(env, String(top.slug)) || undefined }) }
  if (['/search', '/saved', '/terms', '/privacy', '/offline'].includes(path)) return page(env, url, { catalog: path === '/search' || path === '/saved' ? await catalog(env) : undefined });
  const m = path.match(/^\/(s|w)\/([a-z0-9-]+)(?:\/(\d+))?$/);
  if (m && (m[1] === 's') === !m[3]) {
    const s = await seriesDetail(env, m[2]!), ep = m[3] ? s?.list.find(e => e.n === +m[3]!) : undefined;
    if (s && (!m[3] || ep)) return page(env, url, { series: s, ep });
  }
  return page(env, url, { status: 404 });
}
export default {
  async fetch(req, env) {
    try { return await route(req, env) }
    catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(req.method, new URL(req.url).pathname, e);
      return json({ error: 'ระบบขัดข้อง ลองใหม่อีกครั้ง' }, 500);
    }
  },
  scheduled: (_c, env, ctx) => ctx.waitUntil(scheduled(env)),
} satisfies ExportedHandler<Env>;
