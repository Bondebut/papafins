import { scrypt, timingSafeEqual } from 'node:crypto';
import { type Env, HttpError, body, int, json, now, str } from './env';
import { type User, cardPage, checkout, forget, isMember, refresh, setRenew, sweep, testPay, till, userBy, webhook } from './pay';
// บัญชีผู้ชม การเข้าสู่ระบบ และการล็อกตอนของสมาชิก
const DAYS = 60, enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const newToken = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export const hashToken = async (t: string) => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(t))));

// scrypt ตามค่าที่ OWASP แนะนำ เลือกชุดที่ใช้หน่วยความจำ 16 MB เพราะ Workers มีให้ 128 MB
const derive = (pass: string, salt: Uint8Array) => new Promise<Uint8Array>((ok, no) => scrypt(pass.normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 5 }, (e, k) => e ? no(e) : ok(new Uint8Array(k))));
export const hashPass = async (pass: string) => { const salt = crypto.getRandomValues(new Uint8Array(16)); return `s1.${b64(salt)}.${b64(await derive(pass, salt))}` };
export async function checkPass(pass: string, stored: string): Promise<boolean> { const [, s, k] = stored.split('.'); return timingSafeEqual(await derive(pass, bytes(s!)), bytes(k!)) }
// ใช้เทียบเมื่อไม่มีอีเมลนี้ ให้เวลาตอบเท่ากัน จะได้เดาไม่ได้ว่าอีเมลไหนมีบัญชี
const NOBODY = `s1.${'A'.repeat(22)}.${'A'.repeat(43)}`;
const COMMON = new Set('12345678 123456789 1234567890 11111111 00000000 88888888 12341234 11223344 87654321 password password1 passw0rd qwertyui qwerty123 qwertyuiop abcd1234 abc12345 iloveyou asdfghjkl papafins papafins1'.split(' '));

const email = (v: unknown) => { const e = str(v, 254).toLowerCase(); if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>".]{2,}$/.test(e)) throw new HttpError(400, 'อีเมลไม่ถูกต้อง', 'email'); return e };
const raw = (v: unknown) => { if (typeof v !== 'string' || v.length > 200) throw new HttpError(400, 'รหัสผ่านไม่ถูกต้อง', 'weak'); return v };
const fresh = (v: unknown, mail: string) => { const p = raw(v), l = p.toLowerCase(); if ([...p].length < 8 || COMMON.has(l) || l === mail || l === mail.split('@')[0]) throw new HttpError(400, 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวและเดายาก', 'weak'); return p };
const limit = async (rl: RateLimit, key: string) => { if (!(await rl.limit({ key })).success) throw new HttpError(429, 'ลองถี่เกินไป รอหนึ่งนาทีแล้วลองใหม่', 'busy') };

// __Host- บังคับ https และผูกกับโดเมนนี้เท่านั้น เครื่องในบ้านที่เป็น http ใช้ชื่อธรรมดา
const jar = (url: URL) => url.protocol === 'https:' ? '__Host-pf' : 'pf';
const cookie = (url: URL, v: string, age: number) => `${jar(url)}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${url.protocol === 'https:' ? '; Secure' : ''}`;
const tokenOf = (req: Request, url: URL) => { const m = (req.headers.get('cookie') ?? '').split(/;\s*/).find(x => x.startsWith(jar(url) + '=')); return m?.slice(jar(url).length + 1) || undefined };
async function open(env: Env, url: URL, id: number, more: D1PreparedStatement[] = []): Promise<Record<string, string>> {
  const t = newToken(); await env.DB.batch([...more, env.DB.prepare('INSERT INTO sessions (token,user_id,expires_at) VALUES (?,?,?)').bind(await hashToken(t), id, now() + DAYS * 86400)]);
  return { 'set-cookie': cookie(url, t, DAYS * 86400) };
}
async function whois(req: Request, env: Env): Promise<{ u: User; token: string; ends: number } | null> {
  const t = tokenOf(req, new URL(req.url)); if (!t) return null; const token = await hashToken(t);
  const r = await env.DB.prepare('SELECT u.*, s.expires_at ends FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at>?').bind(token, now()).first<User & { ends: number }>();
  return r ? { u: r, token, ends: r.ends } : null;
}
// ค่าที่ฝังในหน้าเว็บ มีแค่ใช่หรือไม่ใช่ ไม่มีอีเมล
export async function flags(req: Request, env: Env): Promise<{ in: boolean; member: boolean }> {
  const w = await whois(req, env); return { in: !!w, member: !!w && isMember(await refresh(env, w.u)) };
}

// จำผลไว้สั้น ๆ เพราะวิดีโอหนึ่งตอนขอไฟล์หลายสิบครั้ง จำเฉพาะผลว่าเป็นสมาชิก คนที่เพิ่งจ่ายจึงดูได้ทันที
const locks = new Map<number, { at: number; on: boolean }>(), passes = new Map<string, number>();
export const forgetCache = () => { locks.clear(); passes.clear() };
export async function locked(env: Env, episode: number): Promise<boolean> {
  const c = locks.get(episode); if (c && Date.now() - c.at < 30_000) return c.on;
  const r = await env.DB.prepare('SELECT e.number>s.free_eps AND EXISTS(SELECT 1 FROM plans WHERE active=1) x FROM episodes e JOIN series s ON s.id=e.series_id WHERE e.id=?').bind(episode).first<{ x: number }>();
  if (locks.size > 5000) locks.clear(); locks.set(episode, { at: Date.now(), on: !!r?.x }); return !!r?.x;
}
export async function requireMember(req: Request, env: Env): Promise<void> {
  const t = tokenOf(req, new URL(req.url)), k = t && await hashToken(t);
  if (k && (passes.get(k) ?? 0) > Date.now()) return;
  if (!(await flags(req, env)).member) throw new HttpError(403, 'ตอนนี้สำหรับสมาชิก', 'member');
  if (passes.size > 5000) passes.clear(); passes.set(k!, Date.now() + 60_000);
}

export async function memberApi(req: Request, env: Env, path: string): Promise<Response | null> {
  const url = new URL(req.url), at = `${req.method} ${path}`, ip = 'ip:' + (req.headers.get('cf-connecting-ip') ?? 'local');
  const me = async () => { const w = await whois(req, env); if (!w) throw new HttpError(401, 'เข้าสู่ระบบก่อน', 'auth'); return w };
  if (at === 'POST /api/stripe/webhook') { await webhook(req, env); return json({ ok: true }) }
  if (at === 'GET /api/plans') return json({ pay: till(env, url), plans: (await env.DB.prepare('SELECT id, name_th th, name_en en, price, months FROM plans WHERE active=1 ORDER BY months, price').all()).results });
  if (at === 'GET /api/me') {
    const w = await whois(req, env); if (!w) return json({ in: false, member: false });
    let slow = false; await sweep(env, w.u.id).catch(e => { slow = true; console.error('sweep', String(e)) });
    const u = await refresh(env, await userBy(env, 'id', w.u.id) ?? w.u), h: Record<string, string> = {};
    // ต่ออายุการเข้าสู่ระบบให้คนที่ยังใช้อยู่
    if (w.ends < now() + DAYS / 2 * 86400) { await env.DB.prepare('UPDATE sessions SET expires_at=? WHERE token=?').bind(now() + DAYS * 86400, w.token).run(); h['set-cookie'] = cookie(url, tokenOf(req, url)!, DAYS * 86400) }
    const paid = (await env.DB.prepare(`SELECT p.paid_at at, p.amount, p.method, p.via, coalesce(l.months, p.months) months, l.name_th th, l.name_en en FROM payments p LEFT JOIN plans l ON l.id=p.plan_id WHERE p.user_id=? AND p.status='paid' AND (p.amount>0 OR p.via='staff') ORDER BY p.paid_at DESC, p.id DESC LIMIT 24`).bind(u.id).all()).results;
    return json({ in: true, member: isMember(u), email: u.email, until: u.member_until, renews: !!u.renews, card: !!u.sub, real: !!u.customer && !u.sub?.startsWith('test_'), wait: slow, paid }, 200, h);
  }
  if (req.method !== 'POST') return null;
  if (path === '/api/signup') {
    await limit(env.RL_AUTH, ip); const b = await body(req, 2000), e = email(b.email), p = fresh(b.pass, e);
    if (await userBy(env, 'email', e)) throw new HttpError(409, 'อีเมลนี้มีบัญชีแล้ว', 'taken');
    const r = await env.DB.prepare('INSERT INTO users (email,pass) VALUES (?,?) ON CONFLICT DO NOTHING RETURNING id').bind(e, await hashPass(p)).first<{ id: number }>(); if (!r) throw new HttpError(409, 'อีเมลนี้มีบัญชีแล้ว', 'taken');
    return json({ in: true, member: false }, 201, await open(env, url, r.id));
  }
  if (path === '/api/login') {
    await limit(env.RL_AUTH, ip); const b = await body(req, 2000), e = email(b.email), p = raw(b.pass); await limit(env.RL_LOGIN, 'mail:' + e);
    const u = await userBy(env, 'email', e), ok = await checkPass(p, u?.pass ?? NOBODY); if (!u || !ok) throw new HttpError(401, 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', 'login');
    return json({ in: true, member: isMember(await refresh(env, u)) }, 200, await open(env, url, u.id));
  }
  if (path === '/api/logout') {
    const t = tokenOf(req, url); if (t) { const k = await hashToken(t); passes.delete(k); await env.DB.prepare('DELETE FROM sessions WHERE token=?').bind(k).run() }
    return json({ in: false, member: false }, 200, { 'set-cookie': cookie(url, '', 0) });
  }
  if (path === '/api/reset') {
    await limit(env.RL_AUTH, ip); const b = await body(req, 2000), k = await hashToken(str(b.token, 100));
    const u = await env.DB.prepare('SELECT u.* FROM resets r JOIN users u ON u.id=r.user_id WHERE r.token=? AND r.expires_at>?').bind(k, now()).first<User>(); if (!u) throw new HttpError(410, 'ลิงก์นี้ใช้ไปแล้วหรือหมดอายุ', 'link');
    const h = await hashPass(fresh(b.pass, u.email));
    // ลบลิงก์ก่อน ใครลบสำเร็จคนนั้นได้ตั้งรหัส กันลิงก์เดียวใช้สองครั้งพร้อมกัน
    if (!(await env.DB.prepare('DELETE FROM resets WHERE token=?').bind(k).run()).meta.changes) throw new HttpError(410, 'ลิงก์นี้ใช้ไปแล้วหรือหมดอายุ', 'link');
    passes.clear(); return json({ in: true, member: isMember(u) }, 200, await open(env, url, u.id, swap(env, u.id, h)));
  }
  if (path === '/api/me/password') {
    const { u } = await me(), b = await body(req, 2000); await limit(env.RL_LOGIN, 'user:' + u.id); if (!await checkPass(raw(b.old), u.pass)) throw new HttpError(400, 'รหัสผ่านเดิมไม่ถูกต้อง', 'old');
    const h = await hashPass(fresh(b.pass, u.email)); passes.clear(); return json({ ok: true }, 200, await open(env, url, u.id, swap(env, u.id, h)));
  }
  if (path === '/api/me/delete') {
    const { u } = await me(), b = await body(req, 2000); await limit(env.RL_LOGIN, 'user:' + u.id); if (!await checkPass(raw(b.pass), u.pass)) throw new HttpError(400, 'รหัสผ่านไม่ถูกต้อง', 'old');
    await forget(env, u); passes.clear();
    await env.DB.batch([env.DB.prepare('UPDATE payments SET user_id=NULL WHERE user_id=?').bind(u.id), ...['sessions', 'resets'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE user_id=?`).bind(u.id)), env.DB.prepare('DELETE FROM users WHERE id=?').bind(u.id)]);
    return json({ in: false, member: false }, 200, { 'set-cookie': cookie(url, '', 0) });
  }
  if (path === '/api/me/renew') { const { u } = await me(); await limit(env.RL_LOGIN, 'pay:' + u.id); await setRenew(env, u, !!(await body(req, 200)).on); return json({ ok: true }) }
  if (path === '/api/me/card') { const { u } = await me(); await limit(env.RL_LOGIN, 'pay:' + u.id); return json({ url: await cardPage(env, url, u) }) }
  if (path === '/api/pay') { const { u } = await me(), b = await body(req, 500); await limit(env.RL_LOGIN, 'pay:' + u.id); return json({ url: await checkout(env, url, u, int(b.plan), String(b.method), String(b.hl)) }) }
  if (path === '/api/pay/test') { const { u } = await me(); await testPay(env, url, u, (await body(req, 200)).ref); return json({ ok: true }) }
  return null;
}
// เปลี่ยนรหัสแล้วทุกเครื่องที่ค้างไว้ต้องเข้าใหม่
const swap = (env: Env, id: number, hash: string) => [env.DB.prepare('UPDATE users SET pass=? WHERE id=?').bind(hash, id), env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(id), env.DB.prepare('DELETE FROM resets WHERE user_id=?').bind(id)];
