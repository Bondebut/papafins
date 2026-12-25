import type { Ep } from './types';
// หน้าเว็บจำแค่ว่าเข้าสู่ระบบไหมและเป็นสมาชิกไหม สิทธิ์จริงตรวจที่เซิร์ฟเวอร์ทุกครั้ง
export interface Account { in: boolean; member: boolean; email?: string; until?: number; renews?: boolean; card?: boolean; real?: boolean; wait?: boolean; paid?: { at: number; amount: number; method: string; via: string; months: number; th: string | null; en: string | null }[] }
export const me: { in: boolean; member: boolean } = { in: false, member: false, ...JSON.parse(document.getElementById('data')!.textContent!).me };
export const shut = (e: Ep) => !!e.lock && !me.member;
export class ApiError extends Error { constructor(public code: string) { super(code) } }
export async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch('/api/' + path, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => { throw new ApiError('net') }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(String(j.code ?? 'fail'));
  if (typeof j.member === 'boolean') { me.in = !!j.in; me.member = j.member } return j;
}
export const checkMe = () => call<Account>('me');
// ตอนที่กำลังจะดูก่อนไปสมัคร ใช้พากลับหลังจ่ายเสร็จ
export const setNext = (u: string) => { try { sessionStorage.setItem('pf-next', u) } catch { /* กลับเองได้จากหน้าแรก */ } };
export const getNext = () => { try { const u = sessionStorage.getItem('pf-next') ?? ''; return /^\/w\/[a-z0-9-]+\/\d+$/.test(u) ? u : '' } catch { return '' } };
