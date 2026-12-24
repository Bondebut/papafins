// เก็บในเครื่องผู้ชมเท่านั้น ใช้ได้แม้เบราว์เซอร์ปิดการเก็บข้อมูล
interface Shape { ui: 'th' | 'en'; audio: string; subs: string; saved: string[]; progress: Record<string, { ep: number; t: number; d: number; at: number }> }
const mem: Partial<Shape> = {};
export function get<K extends keyof Shape>(k: K, d: Shape[K]): Shape[K] {
  if (k in mem) return mem[k] as Shape[K];
  try { const v = JSON.parse(localStorage.getItem('pf-' + k) ?? 'null'); if (v !== null && typeof v === typeof d && Array.isArray(v) === Array.isArray(d)) return v } catch { /* ใช้ค่าเริ่มต้น */ }
  return d;
}
export function set<K extends keyof Shape>(k: K, v: Shape[K]) { mem[k] = v; try { localStorage.setItem('pf-' + k, JSON.stringify(v)) } catch { /* เก็บในหน่วยความจำแทน */ } }
addEventListener('storage', e => { if (e.key?.startsWith('pf-')) delete mem[e.key.slice(3) as keyof Shape] });
