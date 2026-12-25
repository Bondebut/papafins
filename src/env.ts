export interface Env {
  DB: D1Database; PUB: R2Bucket; DRAFT: R2Bucket; ASSETS: Fetcher;
  RL_EVENT: RateLimit; RL_REPORT: RateLimit; RL_AUTH: RateLimit; RL_LOGIN: RateLimit;
  SITE_NAME: string; ACCESS_TEAM_DOMAIN: string; ACCESS_AUD: string; ADMIN_EMAILS: string; ADMIN_SERVICE_TOKENS: string;
  DEV_ADMIN_EMAIL?: string; ALERT_WEBHOOK?: string;
  // STRIPE_API ใช้ชี้ไปเซิร์ฟเวอร์จำลองตอนทดสอบเท่านั้น
  STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string; STRIPE_API?: string;
}
// code ให้หน้าผู้ชมเลือกข้อความตามภาษาหน้าจอ
export class HttpError extends Error { constructor(public status: number, message: string, public code?: string) { super(message) } }
export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
export async function body(req: Request, max = 20_000): Promise<Record<string, unknown>> {
  if (Number(req.headers.get('content-length') ?? 0) > max) throw new HttpError(413, 'ข้อมูลใหญ่เกินไป');
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, 'ข้อมูลใหญ่เกินไป');
  try { const v = JSON.parse(text); if (v && typeof v === 'object' && !Array.isArray(v)) return v } catch { /* ตอบ 400 ด้านล่าง */ }
  throw new HttpError(400, 'ข้อมูลไม่ถูกต้อง');
}
export const int = (v: unknown): number => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 1) throw new HttpError(400, 'ตัวเลขไม่ถูกต้อง'); return n };
export const str = (v: unknown, max: number): string => { if (typeof v !== 'string' || v.length > max) throw new HttpError(400, `ข้อความไม่ถูกต้องหรือยาวเกิน ${max} ตัวอักษร`); return v.trim() };
export const now = () => Math.floor(Date.now() / 1000);
