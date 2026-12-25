import { type Env, HttpError, body, int, json, now, str } from './env';
import { hashToken, newToken } from './members';
import { type User, isMember, recount, till, userBy } from './pay';
// งานทีมงานเรื่องแพ็กเกจ สมาชิก และรายการรับเงิน
type Row = Record<string, any>;
const months = (v: unknown) => { const n = int(v); if (n > 12) throw new HttpError(400, 'จำนวนเดือนต้องอยู่ระหว่าง 1 ถึง 12'); return n };
function planFields(b: Row): Row {
  const f: Row = {};
  for (const k of ['name_th', 'name_en']) if (k in b) { f[k] = str(b[k], 60); if (!f[k]) throw new HttpError(400, 'ใส่ชื่อแพ็กเกจทั้งไทยและอังกฤษ') }
  if ('price' in b) { f.price = Math.round(Number(b.price) * 100); if (!(f.price >= 1000 && f.price <= 10_000_000)) throw new HttpError(400, 'ราคาต้องอยู่ระหว่าง 10 ถึง 100,000 บาท') }
  if ('months' in b) f.months = months(b.months);
  if ('active' in b) f.active = b.active ? 1 : 0;
  return f;
}
export async function memberAdmin(req: Request, env: Env, p: string, who: string): Promise<Response | null> {
  const url = new URL(req.url), M = req.method; let m: RegExpMatchArray | null;
  const is = (method: string, re: RegExp) => M === method && !!(m = p.match(re)), user = async () => { const u = await userBy(env, 'id', +m![1]!); if (!u) throw new HttpError(404, 'ไม่พบสมาชิกคนนี้'); return u };
  if (is('GET', /^\/api\/members$/)) {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase().slice(0, 254), t = now();
    const [plans, list, sum, pays] = await env.DB.batch<Row>([env.DB.prepare('SELECT * FROM plans ORDER BY active DESC, months, price'),
      env.DB.prepare('SELECT * FROM users WHERE instr(email,?)>0 ORDER BY id DESC LIMIT 50').bind(q),
      env.DB.prepare(`SELECT (SELECT count(*) FROM users) users, (SELECT count(*) FROM users WHERE member_until>?1) members, (SELECT count(*) FROM users WHERE renews=1) renews, (SELECT coalesce(sum(amount),0) FROM payments WHERE status='paid' AND via='stripe' AND paid_at>?1-30*86400) income`).bind(t),
      env.DB.prepare(`SELECT y.*, u.email, l.name_th plan FROM payments y LEFT JOIN users u ON u.id=y.user_id LEFT JOIN plans l ON l.id=y.plan_id WHERE y.status IN ('paid','void') AND (y.amount>0 OR y.via='staff') ORDER BY y.paid_at DESC, y.id DESC LIMIT 50`)]);
    return json({ pay: till(env, url), plans: plans!.results, sum: sum!.results[0], payments: pays!.results, members: (list!.results as unknown as User[]).map(u => ({ id: u.id, email: u.email, until: u.member_until, renews: u.renews, card: !!u.sub, member: isMember(u), at: u.created_at })) });
  }
  if (is('POST', /^\/api\/plans$/)) {
    const f = planFields({ name_th: '', name_en: '', price: 0, months: 0, active: false, ...await body(req) });
    return json(await env.DB.prepare('INSERT INTO plans (name_th,name_en,price,months,active) VALUES (?,?,?,?,?) RETURNING id').bind(f.name_th, f.name_en, f.price, f.months, f.active).first(), 201);
  }
  if (is('PATCH', /^\/api\/plans\/(\d+)$/)) {
    const f = planFields(await body(req)), k = Object.keys(f); if (!k.length) throw new HttpError(400, 'ไม่มีข้อมูลให้แก้');
    const r = await env.DB.prepare(`UPDATE plans SET ${k.map(x => x + '=?').join(',')} WHERE id=?`).bind(...Object.values(f), +m![1]!).run(); if (!r.meta.changes) throw new HttpError(404, 'ไม่พบแพ็กเกจ'); return json({ ok: true });
  }
  if (is('POST', /^\/api\/members\/(\d+)\/grant$/)) {
    const u = await user(), b = await body(req), n = months(b.months); if (u.sub) throw new HttpError(409, 'คนนี้ต่ออายุด้วยบัตรอยู่แล้ว วันที่เพิ่มให้จะซ้อนกับรอบของบัตร');
    await env.DB.prepare(`INSERT INTO payments (user_id,via,ref,months,status,note,paid_at) VALUES (?,'staff',?,?,'paid',?,?)`).bind(u.id, 'staff_' + crypto.randomUUID(), n, [who, str(b.note ?? '', 200)].filter(Boolean).join(': '), now()).run();
    await recount(env, u.id); return json({ ok: true }, 201);
  }
  if (is('POST', /^\/api\/members\/(\d+)\/reset$/)) {
    const u = await user(), t = newToken(); await env.DB.batch([env.DB.prepare('DELETE FROM resets WHERE user_id=?').bind(u.id), env.DB.prepare('INSERT INTO resets VALUES (?,?,?)').bind(await hashToken(t), u.id, now() + 86400)]);
    return json({ url: `${url.origin}/reset#${t}` }, 201);
  }
  // ยกเลิกสิทธิ์ของรายการ ใช้หลังคืนเงินแล้ว ปุ่มนี้ไม่ได้คืนเงินให้
  if (is('POST', /^\/api\/payments\/(\d+)\/void$/)) {
    const r = await env.DB.prepare(`UPDATE payments SET status='void', note=trim(note||' ยกเลิกโดย '||?) WHERE id=? AND status='paid' RETURNING user_id`).bind(who, +m![1]!).first<{ user_id: number | null }>(); if (!r) throw new HttpError(409, 'รายการนี้ยกเลิกไปแล้ว');
    if (r.user_id) await recount(env, r.user_id); return json({ ok: true });
  }
  return null;
}
