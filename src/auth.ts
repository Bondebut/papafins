import { type Env, HttpError } from './env';
// ตรวจ JWT ของ Cloudflare Access ซ้ำในโค้ด เผื่อมีทางเข้าที่ไม่ผ่าน Access
const list = (s: string | undefined) => (s ?? '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
const b64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const part = (s: string) => JSON.parse(new TextDecoder().decode(b64(s)));
let keys: { at: number; domain: string; jwks: (JsonWebKey & { kid: string })[] } | undefined;
async function key(domain: string, kid: string) {
  const find = () => keys?.domain === domain ? keys.jwks.find(k => k.kid === kid) : undefined;
  if (!find() || Date.now() - keys!.at > 3600_000) {
    const r = await fetch(`https://${domain}/cdn-cgi/access/certs`);
    if (!r.ok) throw new HttpError(503, 'ตรวจสิทธิ์ไม่ได้ชั่วคราว');
    keys = { at: Date.now(), domain, jwks: (await r.json<{ keys: (JsonWebKey & { kid: string })[] }>()).keys };
  }
  return find();
}
export const isDev = (env: Env, url: URL) => !!env.DEV_ADMIN_EMAIL && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
export async function requireStaff(req: Request, env: Env): Promise<string> {
  if (isDev(env, new URL(req.url))) return env.DEV_ADMIN_EMAIL!;
  const deny = () => new HttpError(403, 'เฉพาะทีมงานที่ได้รับอนุญาต');
  const token = req.headers.get('cf-access-jwt-assertion');
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !token) throw deny();
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) throw deny();
  let head, claims, ok = false;
  try {
    head = part(h); claims = part(p);
    if (head.alg !== 'RS256') throw deny();
    const jwk = await key(env.ACCESS_TEAM_DOMAIN, head.kid);
    if (!jwk) throw deny();
    const k = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, b64(s), new TextEncoder().encode(`${h}.${p}`));
  } catch (e) { if (e instanceof HttpError) throw e; throw deny() }
  const now = Date.now() / 1000, aud = [claims.aud].flat();
  if (!ok || !(claims.exp > now) || (claims.nbf ?? 0) > now + 60 || !aud.includes(env.ACCESS_AUD) || claims.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) throw deny();
  if (claims.email && list(env.ADMIN_EMAILS).includes(String(claims.email).toLowerCase())) return claims.email;
  if (claims.common_name && list(env.ADMIN_SERVICE_TOKENS).includes(String(claims.common_name).toLowerCase())) return 'uploader';
  throw deny();
}
// กันเว็บอื่นสั่งงานแทนทีมงานที่ล็อกอินอยู่
export function sameOrigin(req: Request) {
  const o = req.headers.get('origin'), site = req.headers.get('sec-fetch-site');
  if ((o && o !== new URL(req.url).origin) || (site && site !== 'same-origin' && site !== 'none')) throw new HttpError(403, 'คำขอมาจากเว็บอื่น');
}
