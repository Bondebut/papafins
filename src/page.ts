import type { Env } from './env';
import { APP, ADMIN, CSS, ADMIN_CSS, FONTS } from './gen';
import type { SeriesDetail } from './public';
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
interface Opt { admin?: boolean; hide?: boolean; me?: { in: boolean; member: boolean }; status?: number; catalog?: unknown; lead?: SeriesDetail; series?: SeriesDetail; ep?: SeriesDetail['list'][number] }

export function page(env: Env, url: URL, o: Opt): Response {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))), s = o.series, site = env.SITE_NAME;
  const th = url.searchParams.get('hl') !== 'en', t = (x: { th: unknown; en: unknown }) => String(th ? x.th : x.en);
  const title = o.admin ? `ทีมงาน ${site}` : s ? `${t(s.title)}${o.ep ? (th ? ` ตอนที่ ${o.ep.n}` : ` Episode ${o.ep.n}`) : ''} | ${site}` : site;
  const desc = s ? t(s.synopsis) : th ? 'ซีรีย์สั้นตอนละ 1-2 นาที เลือกภาษาเสียงได้' : 'Short series in 1-2 minute episodes, in the language you choose';
  const img = s ? url.origin + (o.ep ? o.ep.base + '/poster.jpg' : s.cover) : url.origin + '/icon-512.png';
  const data = JSON.stringify({ site, me: o.me, catalog: o.catalog, lead: o.lead, series: s, notFound: o.status === 404 || undefined }).replace(/</g, '\\u003c');
  const html = `<!doctype html><html lang="${th ? 'th' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta name="theme-color" content="#1d1229">
${o.admin ? '<meta name="robots" content="noindex">' : `${o.hide ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${esc(url.origin + url.pathname)}"><meta property="og:site_name" content="${esc(site)}"><meta property="og:type" content="${o.ep ? 'video.episode' : 'website'}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url.origin + url.pathname)}"><meta property="og:image" content="${esc(img)}"><meta name="twitter:card" content="summary_large_image">
<link rel="manifest" href="/manifest.webmanifest">`}
<link rel="icon" href="/icon-192.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="${FONTS.thai}" as="font" type="font/woff2" crossorigin><link rel="modulepreload" href="${o.admin ? ADMIN : APP}">
<style nonce="${nonce}">${CSS}${o.admin ? ADMIN_CSS : ''}</style></head><body><div id="app"></div><noscript>ต้องเปิด JavaScript เพื่อดูซีรีย์</noscript>
<script type="application/json" id="data">${data}</script><script type="module" src="${o.admin ? ADMIN : APP}"></script></body></html>`;
  return new Response(html, { status: o.status ?? 200, headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
    'strict-transport-security': 'max-age=31536000', 'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'nonce-${nonce}'; font-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` } });
}
