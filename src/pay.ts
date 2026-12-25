import { type Env, HttpError, now } from './env';
import { isDev } from './auth';
// การรับเงิน: หน้าจ่ายอยู่ที่ Stripe ทั้งหมด เลขบัตรจึงไม่ผ่านระบบนี้ และทุกครั้งที่จะให้สิทธิ์จะถามยอดจริงจาก Stripe ก่อนเสมอ
export interface User { id: number; email: string; pass: string; member_until: number; renews: number; customer: string | null; sub: string | null; checked_at: number; created_at: number }
interface Row { id: number; user_id: number | null; via: string; method: string; ref: string; amount: number; months: number; until: number; status: string; paid_at: number; plan_id: number | null }
interface Plan { id: number; name_th: string; name_en: string; price: number; months: number; active: number }
type Obj = Record<string, any>;

// stripe เมื่อใส่กุญแจแล้ว test เฉพาะเครื่องนักพัฒนา นอกนั้นปิด
export const till = (env: Env, url: URL): 'stripe' | 'test' | 'off' => env.STRIPE_SECRET_KEY ? 'stripe' : isDev(env, url) ? 'test' : 'off';
export const userBy = (env: Env, col: 'id' | 'email' | 'customer', v: unknown) => env.DB.prepare(`SELECT * FROM users WHERE ${col}=?`).bind(v).first<User>();

// ผ่อนผันระหว่างรอบ เพราะ Stripe ตัดบัตรช้ากว่าวันครบรอบราวหนึ่งชั่วโมง และลองใหม่เองเมื่อบัตรไม่ผ่าน
const GRACE = 3 * 86400;
export const isMember = (u: User, t = now()) => u.member_until > t || (!!u.renews && u.member_until > t - GRACE);

export function addMonths(t: number, n: number): number {
  const d = new Date(t * 1000), day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.getTime() / 1000;
}
// วันหมดอายุมาจากรายการที่จ่ายแล้วทั้งหมดตามลำดับ ยกเลิกรายการไหนวันก็หดตามเอง
export const reach = (rows: Pick<Row, 'until' | 'months' | 'paid_at'>[]) => rows.reduce((t, r) => r.until ? Math.max(t, r.until) : addMonths(Math.max(t, r.paid_at), r.months), 0);
export async function recount(env: Env, id: number): Promise<void> {
  for (let i = 0; i < 5; i++) {
    const rows = (await env.DB.prepare(`SELECT * FROM payments WHERE user_id=? AND status='paid' ORDER BY paid_at, id`).bind(id).all<Row>()).results;
    // เขียนเฉพาะเมื่อรายการยังเหมือนตอนที่อ่าน กันสองคำขอพร้อมกันเขียนทับกัน
    const r = await env.DB.prepare(`UPDATE users SET member_until=?1 WHERE id=?2 AND (SELECT count(*)||':'||coalesce(sum(id),0) FROM payments WHERE user_id=?2 AND status='paid')=?3`).bind(reach(rows), id, `${rows.length}:${rows.reduce((a, x) => a + x.id, 0)}`).run();
    if (r.meta.changes || !await userBy(env, 'id', id)) return;
  }
  throw Error('คำนวณวันหมดอายุไม่สำเร็จ');
}

class StripeError extends Error { constructor(public status: number, public code: string, public param: string) { super(`stripe ${status} ${code} ${param}`) } }
async function stripe(env: Env, method: string, path: string, params: Record<string, string | number | boolean> = {}, key?: string): Promise<Obj> {
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])), get = method === 'GET';
  const r = await fetch(`${env.STRIPE_API || 'https://api.stripe.com'}/v1/${path}${get && q.size ? '?' + q : ''}`, { method, body: get || !q.size ? undefined : q, signal: AbortSignal.timeout(10_000),
    headers: { authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, 'stripe-version': '2026-12-16.endive', ...(key ? { 'idempotency-key': key } : {}) } });
  const j = await r.json<Obj>().catch(() => ({}) as Obj);
  if (!r.ok) throw new StripeError(r.status, String(j.error?.code ?? j.error?.type ?? ''), String(j.error?.param ?? ''));
  return j;
}
// กุญแจหรือบัญชี Stripe เปลี่ยนไปแล้ว รายการเดิมจึงไม่มีอยู่อีก
const gone = (e: unknown) => e instanceof StripeError && e.code === 'resource_missing';
const down = (e: unknown): never => { if (e instanceof HttpError) throw e; console.error('pay', String(e)); throw new HttpError(502, 'ระบบรับเงินไม่ตอบสนอง ลองใหม่อีกครั้ง', 'pay') };
const close = (env: Env, ref: string) => env.DB.prepare(`UPDATE payments SET status='closed' WHERE ref=? AND status='pending'`).bind(ref).run();

// รับผลของหน้าจ่ายหนึ่งครั้ง เรียกซ้ำกี่รอบก็ได้ผลเท่าเดิม
async function settle(env: Env, s: Obj): Promise<void> {
  if (s.status === 'expired') { await close(env, s.id); return }
  if (s.status !== 'complete') return;
  if (s.mode === 'subscription') { await syncSub(env, String(s.subscription)); await close(env, s.id); return }
  if (s.payment_status === 'unpaid') return;
  const u = await userBy(env, 'customer', String(s.customer)), m = s.metadata ?? {};
  await env.DB.batch([
    ...(u && Number(m.months) > 0 ? [env.DB.prepare(`INSERT INTO payments (user_id,plan_id,via,method,ref,amount,months) VALUES (?,(SELECT id FROM plans WHERE id=?),'stripe','promptpay',?,?,?) ON CONFLICT DO NOTHING`).bind(u.id, Number(m.plan) || 0, s.id, s.amount_total, Number(m.months))] : []),
    env.DB.prepare(`UPDATE payments SET status='paid', amount=?, paid_at=? WHERE ref=? AND status IN ('pending','closed')`).bind(s.amount_total, now(), s.id)]);
  if (u) await recount(env, u.id);
}
// อ่านสถานะการต่ออายุและใบแจ้งหนี้ที่จ่ายแล้วจาก Stripe มาเก็บ
async function syncSub(env: Env, id: string): Promise<void> {
  const s = await stripe(env, 'GET', 'subscriptions/' + id).catch(e => { if (gone(e)) return null; throw e });
  if (!s) { await env.DB.prepare('UPDATE users SET sub=NULL, renews=0 WHERE sub=?').bind(id).run(); return }
  const u = await userBy(env, 'customer', String(s.customer)); if (!u) return;
  const paid = (await stripe(env, 'GET', 'invoices', { subscription: id, status: 'paid', limit: 24 })).data as Obj[], live = ['active', 'trialing', 'past_due'].includes(s.status);
  const add = env.DB.prepare(`INSERT INTO payments (user_id,plan_id,via,method,ref,amount,until,status,paid_at) VALUES (?,(SELECT id FROM plans WHERE id=?),'stripe','card',?,?,?,'paid',?) ON CONFLICT DO NOTHING`);
  await env.DB.batch([
    ...paid.map(v => add.bind(u.id, Number(s.metadata?.plan) || 0, v.id, v.amount_paid, Math.max(0, ...(v.lines?.data ?? []).map((l: Obj) => l.period?.end ?? 0)), v.status_transitions?.paid_at ?? v.created)),
    live ? env.DB.prepare('UPDATE users SET sub=?, renews=?, checked_at=? WHERE id=?').bind(id, s.cancel_at_period_end || s.cancel_at ? 0 : 1, now(), u.id) : env.DB.prepare('UPDATE users SET sub=NULL, renews=0, checked_at=? WHERE id=? AND sub=?').bind(now(), u.id, id)]);
  await recount(env, u.id);
}
const session = (env: Env, id: string) => stripe(env, 'GET', 'checkout/sessions/' + id);
// ผู้ชมอาจจ่ายแล้วปิดหน้าไปก่อนกลับมา จึงถามผลของหน้าจ่ายที่ค้างทุกครั้งที่เปิดหน้าบัญชี
export async function sweep(env: Env, user: number, end = false): Promise<void> {
  if (!env.STRIPE_SECRET_KEY) return;
  const open = (await env.DB.prepare(`SELECT ref FROM payments WHERE user_id=? AND via='stripe' AND status='pending' ORDER BY id DESC LIMIT 5`).bind(user).all<{ ref: string }>()).results;
  for (const { ref } of open) {
    let s = await session(env, ref).catch(e => { if (gone(e)) return null; throw e }); if (!s) { await close(env, ref); continue }
    // เริ่มจ่ายครั้งใหม่ต้องปิดหน้าเก่าก่อน ไม่งั้นจ่ายซ้ำได้
    if (end && s.status === 'open') s = await stripe(env, 'POST', `checkout/sessions/${ref}/expire`).catch(() => session(env, ref));
    await settle(env, s);
  }
}

// จำลองการตัดบัตรรอบถัดไปในเครื่องนักพัฒนา
async function testCycle(env: Env, u: User): Promise<void> {
  if (!u.renews) { await env.DB.prepare('UPDATE users SET sub=NULL WHERE id=? AND sub=?').bind(u.id, u.sub).run(); return }
  const last = await env.DB.prepare(`SELECT * FROM payments WHERE user_id=? AND via='test' AND until>0 AND status='paid' ORDER BY id DESC LIMIT 1`).bind(u.id).first<Row>(); if (!last) return;
  let until = last.until; while (until <= now()) until = addMonths(until, last.months);
  await env.DB.prepare(`INSERT INTO payments (user_id,plan_id,via,method,ref,amount,months,until,status,paid_at) VALUES (?,?,'test','card',?,?,?,?,'paid',?) ON CONFLICT DO NOTHING`).bind(u.id, last.plan_id, `${u.sub}-${until}`, last.amount, last.months, until, now()).run();
  await recount(env, u.id);
}
// ถึงรอบแล้วยังไม่ได้ข่าวจาก Stripe ให้ไปถามเอง ไม่เกินทุก 10 นาทีต่อคน
export async function refresh(env: Env, u: User): Promise<User> {
  const t = now(); if (!u.sub || u.member_until > t || u.checked_at > t - 600) return u;
  await env.DB.prepare('UPDATE users SET checked_at=? WHERE id=?').bind(t, u.id).run();
  try { if (u.sub.startsWith('test_')) await testCycle(env, u); else if (env.STRIPE_SECRET_KEY) await syncSub(env, u.sub) } catch (e) { console.error('refresh', String(e)) }
  return await userBy(env, 'id', u.id) ?? u;
}

async function customer(env: Env, u: User): Promise<string> {
  if (u.customer) return u.customer;
  const c = await stripe(env, 'POST', 'customers', { email: u.email }, `customer-${u.id}-${u.created_at}`);
  await env.DB.prepare('UPDATE users SET customer=? WHERE id=?').bind(c.id, u.id).run(); return c.id;
}
export async function checkout(env: Env, url: URL, u: User, plan: number, method: string, hl: string): Promise<string> {
  const how = till(env, url); if (how === 'off') throw new HttpError(409, 'ยังไม่เปิดรับชำระเงิน', 'closed');
  if (method !== 'card' && method !== 'promptpay') throw new HttpError(400, 'เลือกวิธีจ่าย');
  const p = await env.DB.prepare('SELECT * FROM plans WHERE id=? AND active=1').bind(plan).first<Plan>(); if (!p) throw new HttpError(409, 'แพ็กเกจนี้ปิดขายแล้ว', 'plan');
  if (how === 'stripe') { await sweep(env, u.id, true).catch(down); u = await userBy(env, 'id', u.id) ?? u }
  // บัตรที่ยังผูกอยู่จะตัดเงินเองตามรอบ จึงไม่ให้ซื้อซ้อน
  if (u.sub) throw new HttpError(409, 'บัตรของคุณยังให้สิทธิ์อยู่ จัดการได้ในหน้าบัญชี', 'sub');
  const save = (ref: string) => env.DB.prepare('INSERT INTO payments (user_id,plan_id,via,method,ref,amount,months) VALUES (?,?,?,?,?,?,?)').bind(u.id, p.id, how, method, ref, p.price, p.months).run();
  if (how === 'test') { await env.DB.prepare(`UPDATE payments SET status='closed' WHERE user_id=? AND via='test' AND status='pending'`).bind(u.id).run(); const ref = 'test_' + crypto.randomUUID(); await save(ref); return '/pay?ref=' + ref }
  try {
    const t = now(), item = 'line_items[0]', meta = { plan: p.id, months: p.months }, name = `${env.SITE_NAME} ${hl === 'en' ? p.name_en : p.name_th}`;
    const make = async (cus: string) => stripe(env, 'POST', 'checkout/sessions', {
      mode: method === 'card' ? 'subscription' : 'payment', customer: cus, locale: hl === 'en' ? 'en' : 'th', 'payment_method_types[0]': method, expires_at: t + 3600,
      success_url: url.origin + '/me?paid=1', cancel_url: url.origin + '/join', [item + '[quantity]']: 1, [item + '[price_data][currency]']: 'thb', [item + '[price_data][unit_amount]']: p.price, [item + '[price_data][product_data][name]']: name,
      'metadata[plan]': meta.plan, 'metadata[months]': meta.months,
      ...(method === 'card' ? { [item + '[price_data][recurring][interval]']: 'month', [item + '[price_data][recurring][interval_count]']: p.months, 'subscription_data[metadata][plan]': p.id,
        // ยังมีวันเหลือจากรอบก่อน ให้เริ่มตัดบัตรเมื่อวันนั้นหมด Stripe บังคับให้ห่างอย่างน้อย 48 ชั่วโมง
        ...(u.member_until > t ? { 'subscription_data[trial_end]': Math.max(u.member_until, t + 48 * 3600 + 600) } : {}) } : {}) });
    const s = await make(await customer(env, u)).catch(async e => {
      if (!gone(e) || (e as StripeError).param !== 'customer') throw e;
      await env.DB.prepare('UPDATE users SET customer=NULL WHERE id=?').bind(u.id).run(); return make(await customer(env, { ...u, customer: null, created_at: t })) });
    await save(s.id); return s.url;
  } catch (e) { return down(e) }
}
export async function testPay(env: Env, url: URL, u: User, ref: unknown): Promise<void> {
  if (till(env, url) !== 'test') throw new HttpError(404, 'ไม่พบคำสั่งนี้');
  const r = await env.DB.prepare(`SELECT * FROM payments WHERE ref=? AND user_id=? AND via='test' AND status='pending'`).bind(String(ref), u.id).first<Row>(); if (!r || u.sub) throw new HttpError(409, 'รายการนี้จบไปแล้ว', 'plan');
  const card = r.method === 'card', t = now();
  await env.DB.batch([env.DB.prepare(`UPDATE payments SET status='paid', paid_at=?, until=? WHERE id=?`).bind(t, card ? addMonths(Math.max(t, u.member_until), r.months) : 0, r.id), ...(card ? [env.DB.prepare('UPDATE users SET sub=?, renews=1 WHERE id=?').bind(r.ref, u.id)] : [])]);
  await recount(env, u.id);
}
export async function setRenew(env: Env, u: User, on: boolean): Promise<void> {
  if (!u.sub) throw new HttpError(409, 'ไม่มีบัตรที่ผูกไว้', 'nosub');
  if (u.sub.startsWith('test_')) { await env.DB.prepare('UPDATE users SET renews=? WHERE id=?').bind(on ? 1 : 0, u.id).run(); return }
  try { await stripe(env, 'POST', 'subscriptions/' + u.sub, { cancel_at_period_end: !on }); await syncSub(env, u.sub) } catch (e) { down(e) }
}
export async function cardPage(env: Env, url: URL, u: User): Promise<string> {
  if (!u.sub || !u.customer || !env.STRIPE_SECRET_KEY) throw new HttpError(409, 'ไม่มีบัตรที่ผูกไว้', 'nosub');
  try { return (await stripe(env, 'POST', 'billing_portal/sessions', { customer: u.customer, return_url: url.origin + '/me', 'flow_data[type]': 'payment_method_update' })).url } catch (e) { return down(e) }
}
// ลบบัญชี: หยุดตัดบัตรและลบข้อมูลที่ Stripe ให้สำเร็จก่อน ถ้าไม่สำเร็จจะไม่ลบ เพื่อไม่ให้มีการตัดเงินต่อโดยไม่มีบัญชี
export async function forget(env: Env, u: User): Promise<void> {
  if (!u.customer) return;
  if (!env.STRIPE_SECRET_KEY) throw new HttpError(502, 'ระบบรับเงินไม่ตอบสนอง ลองใหม่อีกครั้ง', 'pay');
  try { await sweep(env, u.id, true); await stripe(env, 'DELETE', 'customers/' + u.customer) } catch (e) { if (!gone(e)) down(e) }
}

export async function webhook(req: Request, env: Env): Promise<void> {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) throw new HttpError(404, 'ไม่พบรายการ');
  const raw = await req.text(), parts = (req.headers.get('stripe-signature') ?? '').split(',').map(x => x.trim().split('=')), t = parts.find(x => x[0] === 't')?.[1] ?? '', enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(env.STRIPE_WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']); let ok = false;
  for (const [n, v] of parts) if (n === 'v1' && /^[0-9a-f]{64}$/.test(v ?? '')) ok ||= await crypto.subtle.verify('HMAC', k, Uint8Array.from(v!.match(/../g)!, x => parseInt(x, 16)), enc.encode(`${t}.${raw}`));
  if (!ok || !(Math.abs(now() - Number(t)) <= 300)) throw new HttpError(400, 'ลายเซ็นไม่ถูกต้อง');
  // ใช้แค่เลขอ้างอิงจากข้อความ แล้วอ่านของจริงจาก Stripe จึงไม่ขึ้นกับลำดับหรือการส่งซ้ำ
  const e = JSON.parse(raw) as Obj, type = String(e.type), id = String(e.data?.object?.id ?? '');
  if (type.startsWith('checkout.session.')) await settle(env, await session(env, id));
  else if (type.startsWith('customer.subscription.')) await syncSub(env, id);
  else if (type === 'invoice.paid') { const sub = (await stripe(env, 'GET', 'invoices/' + id)).parent?.subscription_details?.subscription; if (sub) await syncSub(env, String(sub)) }
}
// เก็บตกทุก 5 นาที เผื่อข่าวจาก Stripe มาไม่ถึง
export async function tidy(env: Env): Promise<void> {
  const t = now();
  await env.DB.batch([env.DB.prepare('DELETE FROM sessions WHERE expires_at<?').bind(t), env.DB.prepare('DELETE FROM resets WHERE expires_at<?').bind(t)]);
  if (!env.STRIPE_SECRET_KEY) return;
  const [open, due] = await env.DB.batch<any>([env.DB.prepare(`SELECT DISTINCT user_id FROM payments WHERE via='stripe' AND status='pending' AND user_id IS NOT NULL AND created_at<? LIMIT 20`).bind(t - 600), env.DB.prepare('SELECT * FROM users WHERE sub IS NOT NULL AND member_until<=? AND checked_at<=? LIMIT 20').bind(t, t - 600)]);
  for (const { user_id } of open!.results) await sweep(env, user_id).catch(e => console.error('sweep', String(e)));
  for (const u of due!.results) await refresh(env, u);
}
