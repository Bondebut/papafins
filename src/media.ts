import { HttpError } from './env';
export interface Rendition { name: string; width: number; height: number; bandwidth: number; codecs: string }
export interface Track { kind: 'audio' | 'subs'; lang: string; status: string }
const TYPES: Record<string, string> = { m3u8: 'application/vnd.apple.mpegurl', m4s: 'video/iso.segment', mp4: 'video/mp4', vtt: 'text/vtt; charset=utf-8', jpg: 'image/jpeg' };
export const FILE = /^(v\d{3,4}|a-[a-z]{2,3}(-[a-z]{2,4})?)\/(index\.m3u8|init\.mp4|s\d{1,4}\.m4s)$|^s-[a-z]{2,3}(-[a-z]{2,4})?\.vtt$|^poster\.jpg$/;
export const typeOf = (key: string) => TYPES[key.split('.').pop()!] ?? 'application/octet-stream';

// ภาษาต้นฉบับ (DEFAULT) อยู่ท้ายสุด เพราะมีรายงานว่า iOS 26 สลับผิดภาษาเมื่ออยู่ก่อน
export function master(renditions: Rendition[], audio: string[], orig: string, names: Map<string, string>): string {
  const out = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS'];
  for (const l of [...audio].sort((a, b) => Number(a === orig) - Number(b === orig) || a.localeCompare(b)))
    out.push(`#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",LANGUAGE="${l}",NAME="${(names.get(l) ?? l).replace(/["\r\n]/g, '')}",DEFAULT=${l === orig ? 'YES' : 'NO'},AUTOSELECT=YES,CHANNELS="2",URI="a-${l}/index.m3u8"`);
  for (const r of [...renditions].sort((a, b) => a.bandwidth - b.bandwidth))
    out.push(`#EXT-X-STREAM-INF:BANDWIDTH=${r.bandwidth},RESOLUTION=${r.width}x${r.height},CODECS="${r.codecs}",AUDIO="aud"`, `${r.name}/index.m3u8`);
  return out.join('\n') + '\n';
}
export const playlist = (text: string) => new Response(text, { headers: { 'content-type': TYPES.m3u8!, 'cache-control': 'no-cache' } });

export async function serve(bucket: R2Bucket, key: string, req: Request, cache: string): Promise<Response> {
  const ranged = req.headers.has('range');
  let o: R2ObjectBody | R2Object | null;
  try { o = req.method === 'HEAD' ? await bucket.head(key) : await bucket.get(key, { onlyIf: req.headers, ...(ranged ? { range: req.headers } : {}) }) }
  catch { throw new HttpError(416, 'ช่วงไฟล์ไม่ถูกต้อง') }
  if (!o) throw new HttpError(404, 'ไม่พบไฟล์');
  const h = new Headers({ 'content-type': typeOf(key), etag: o.httpEtag, 'cache-control': cache, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff' });
  if (req.method === 'HEAD') { h.set('content-length', String(o.size)); return new Response(null, { headers: h }) }
  if (!('body' in o) || !o.body) return new Response(null, { status: 304, headers: h });
  if (ranged && o.range) {
    const r = o.range as { offset?: number; length?: number; suffix?: number };
    const start = r.suffix !== undefined ? Math.max(0, o.size - r.suffix) : r.offset ?? 0, len = Math.min(r.length ?? o.size - start, o.size - start);
    if (len < o.size) { h.set('content-range', `bytes ${start}-${start + len - 1}/${o.size}`); h.set('content-length', String(len)); return new Response(o.body as ReadableStream, { status: 206, headers: h }) }
  }
  h.set('content-length', String(o.size));
  return new Response(o.body as ReadableStream, { headers: h });
}
export async function keys(bucket: R2Bucket, prefix: string): Promise<string[]> {
  const out: string[] = []; let cursor: string | undefined;
  do { const l = await bucket.list({ prefix, cursor }); out.push(...l.objects.map(o => o.key)); cursor = l.truncated ? l.cursor : undefined } while (cursor);
  return out;
}
export async function removeAll(bucket: R2Bucket, prefix: string) {
  const k = await keys(bucket, prefix);
  for (let i = 0; i < k.length; i += 1000) await bucket.delete(k.slice(i, i + 1000));
}
export async function copyAll(from: R2Bucket, to: R2Bucket, prefix: string): Promise<number> {
  const all = await keys(from, prefix); let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (i < all.length) {
      const k = all[i++]!, o = await from.get(k);
      if (!o) throw new HttpError(409, 'ไฟล์เปลี่ยนระหว่างเผยแพร่ ลองใหม่อีกครั้ง');
      await to.put(k, o.body, { httpMetadata: { contentType: typeOf(k) } });
    }
  }));
  return all.length;
}
