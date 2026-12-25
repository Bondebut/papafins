import { h, icon, type Icon } from './dom';
import { type Key, bi, setUi, t, ui } from './i18n';
import { get, set } from './store';
import { legal } from './legal';
import type { Card, Catalog, Lang, Series } from './types';
import { openPlayer } from './player';
import { freeNote, start, tiles } from './parts';
import { getNext } from './me';
import { accountPage, joinPage, payPage, resetPage } from './account';

const boot = JSON.parse(document.getElementById('data')!.textContent!) as { site: string; catalog?: Catalog; lead?: Series; series?: Series; notFound?: boolean };
const root = document.getElementById('app')!;
let catalog = boot.catalog, stop: (() => void) | undefined, job = 0;
const detail = new Map<string, Series>(); for (const s of [boot.lead, boot.series]) if (s) detail.set(s.slug, s);
document.documentElement.lang = ui;

const getJson = async <T>(u: string): Promise<T | null> => { const r = await fetch(u); if (r.status === 404) return null; if (!r.ok) throw Error(String(r.status)); return r.json() };
const loadCatalog = async () => catalog ??= (await getJson<Catalog>('/api/catalog'))!;
export const go = (u: string, replace = false) => { if (replace) history.replaceState({ in: history.state?.in }, '', u); else history.pushState({ in: true }, '', u); void render() };
export const back = (fallback: string) => history.state?.in ? history.back() : go(fallback, true);
export const link = (href: string, props: Record<string, unknown>, ...kids: Parameters<typeof h>[2][]) => h('a', { href, ...props }, ...kids);
addEventListener('click', e => { const a = (e.target as Element).closest?.('a'); if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.origin !== location.origin) return; e.preventDefault(); go(a.pathname + a.search) });
addEventListener('popstate', () => void render());

export const langName = (c: string, L?: Lang[]) => { const l = (L ?? catalog?.languages)?.find(x => x.code === c); if (l) return l[ui]; try { return new Intl.DisplayNames([ui], { type: 'language' }).of(c) ?? c } catch { return c } };
export function toast(msg: string) { document.querySelector('.toast')?.remove(); const d = h('div', { class: 'toast', role: 'status' }, msg); (document.querySelector('.player') ?? document.body).append(d); setTimeout(() => d.remove(), 5000) }
export const isSaved = (s: string) => get('saved', []).includes(s);
export const toggleSave = (s: string) => { const l = get('saved', []); set('saved', l.includes(s) ? l.filter(x => x !== s) : [s, ...l]) };

let installer: (Event & { prompt(): Promise<unknown> }) | undefined;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e as typeof installer; document.querySelector('.install')?.removeAttribute('hidden') });
const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone;
const ios = /iPhone|iPad/.test(navigator.userAgent);

function shell(active: string, ...kids: Parameters<typeof h>[2][]) {
  const nav = (href: string, i: Icon, k: Key) => link(href, { 'aria-current': active === href ? 'page' : null }, icon(i, 26), h('span', null, t(k)));
  root.replaceChildren(h('header', { class: 'bar' }, link('/', { class: 'logo' }, h('img', { src: '/logo.svg', alt: '', width: 30, height: 30 }), boot.site),
    h('nav', { 'aria-label': ui === 'th' ? 'เมนูหลัก' : 'Main' }, nav('/', 'home', 'home'), nav('/search', 'search', 'search'), nav('/saved', active === '/saved' ? 'saved' : 'save', 'saved'), nav('/me', 'user', 'account')),
    h('button', { class: 'lang', 'aria-label': `${t('uiLang')}: ${t('switchTo')}`, onclick: () => { setUi(ui === 'th' ? 'en' : 'th'); void render() } }, icon('globe', 20), h('span', { lang: ui === 'th' ? 'en' : 'th' }, t('switchTo')))),
    h('main', null, ...kids),
    h('footer', null, h('button', { class: 'install', hidden: standalone || !(installer || ios), onclick: () => installer ? void installer.prompt() : toast(t('installIos')) }, t('install')), link('/terms', {}, t('terms')), link('/privacy', {}, t('privacy'))));
}
const badge = (s: Card) => h('span', { class: 'tag' }, t(s.ai ? 'ai' : 'notAi'));
const card = (s: Card, eager = false) => link('/s/' + s.slug, { class: 'card' }, h('img', { src: s.cover, alt: '', width: 240, height: 360, loading: eager ? 'eager' : 'lazy' }), h('b', null, bi(s.title)), h('small', null, t('eps', { n: s.episodes })));
const row = (title: string, items: Node[]) => items.length ? h('section', null, h('h2', null, title), h('div', { class: 'row', tabindex: 0, role: 'group', 'aria-label': title }, items)) : null;
const blank = (title: string, tip: string, ...act: Node[]) => h('div', { class: 'blank' }, h('h1', null, title), h('p', null, tip), ...act);

const topOf = (c: Catalog) => c.series.find(s => s.featured) ?? c.series[0];
function home(c: Catalog, full?: Series | null) {
  if (!c.series.length) return shell('/', blank(boot.site, t('empty')));
  const top = topOf(c)!, prog = Object.fromEntries(Object.entries(get('progress', {})).filter(([slug, p]) => c.series.find(s => s.slug === slug)?.nums.includes(p.ep)));
  const cont = Object.entries(prog).sort((a, b) => b[1].at - a[1].at).flatMap(([slug, p]) => { const s = c.series.find(x => x.slug === slug); return s ? [link(`/w/${slug}/${p.ep}`, { class: 'card' }, h('img', { src: s.cover, alt: '', width: 240, height: 360 }), h('span', { class: 'prog' }, h('i', { style: { width: Math.min(100, p.t / p.d * 100) + '%' } })), h('b', null, bi(s.title)), h('small', null, t('ep', { n: p.ep })))] : [] });
  // หมวดที่มีไม่ถึงสามเรื่องแสดงเป็นปุ่มอย่างเดียว ไม่งั้นปกเดิมจะซ้ำทั้งหน้า
  const p = prog[top.slug], genres = c.genres.map(g => [g, c.series.filter(s => s.genres.includes(g.slug))] as const).filter(([, l]) => l.length);
  const acts = [link(`/w/${top.slug}/${p?.ep ?? top.nums[0]}`, { class: 'btn' }, icon('play', 20), p ? t('contEp', { n: p.ep }) : t('startEp', { n: top.nums[0]! })), saveBtn(top.slug)];
  shell('/', h('section', { class: 'hero' }, h('div', { class: 'pic', style: { backgroundImage: `url(${top.cover})` } }, h('img', { src: top.cover, alt: '', fetchpriority: 'high', width: 720, height: 1080 })), h('div', { class: 'text' }, h('h1', null, bi(top.title)), h('p', { class: 'meta' }, badge(top), top.genres.map(x => h('span', null, c.genres.find(g => g.slug === x)?.[ui]))), h('p', { class: 'hook' }, bi(top.synopsis)), full ? start(full, l => langName(l), ...acts) : h('div', { class: 'acts' }, acts))),
    full && h('section', { class: 'strip' }, h('h2', null, t('allEps'), link('/s/' + top.slug, {}, t('details'))), freeNote(full), tiles(full, { row: t('allEps') })),
    row(t('cont'), cont.filter(() => c.series.length > 1)), row(t('isNew'), c.series.filter(s => s !== top).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12).map(s => card(s))),
    c.series.length > 1 && genres.length > 0 && h('section', null, h('h2', null, t('genres')), h('div', { class: 'chips pad' }, genres.map(([g]) => link('/search?g=' + g.slug, {}, g[ui])))),
    genres.filter(([, l]) => l.length > 2).map(([g, l]) => row(g[ui], l.map(s => card(s)))));
}
function search(c: Catalog) {
  const P = new URLSearchParams(location.search); let q = P.get('q') ?? '', g = P.get('g') ?? '';
  const out = h('div', { 'aria-live': 'polite' }), chips = h('div', { class: 'chips' });
  const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const draw = () => {
    const words = norm(q).split(' ').filter(Boolean);
    const hit = c.series.filter(s => (!g || s.genres.includes(g)) && words.every(w => norm([s.title.th, s.title.en, ...c.genres.filter(x => s.genres.includes(x.slug)).flatMap(x => [x.th, x.en])].join(' ')).includes(w)));
    out.replaceChildren(hit.length ? h('div', { class: 'grid' }, hit.map(s => card(s))) : h('div', { class: 'blank' }, h('h2', null, t('none', { q: q || c.genres.find(x => x.slug === g)?.[ui] || '' })), h('p', null, t('noneTip'))));
    chips.replaceChildren(...[{ slug: '', th: t('allGenres'), en: t('allGenres') }, ...c.genres.filter(x => c.series.some(s => s.genres.includes(x.slug)))].map(x => h('button', { 'aria-pressed': String(g === x.slug), onclick: () => { g = x.slug; draw(); (chips.querySelector('[aria-pressed=true]') as HTMLElement)?.focus() } }, x[ui])));
    const u = new URLSearchParams(); if (q) u.set('q', q); if (g) u.set('g', g); history.replaceState(history.state, '', '/search' + (u.size ? '?' + u : ''));
  };
  shell('/search', h('div', { class: 'page' }, h('h1', null, t('search')), h('div', { class: 'field' }, icon('search', 22), h('input', { type: 'search', id: 'q', value: q, placeholder: t('searchHint'), 'aria-label': t('searchHint'), autocomplete: 'off', oninput: (e: Event) => { q = (e.target as HTMLInputElement).value; draw() } })), chips, out)); draw();
}
function saved(c: Catalog) {
  const l = get('saved', []).flatMap(x => c.series.find(s => s.slug === x) ?? []);
  shell('/saved', l.length ? h('div', { class: 'page' }, h('h1', null, t('saved')), h('div', { class: 'grid' }, l.map(s => card(s)))) : blank(t('savedEmpty'), t('savedTip'), link('/', { class: 'btn' }, t('browse'))));
}
function saveBtn(slug: string) {
  const b = h('button', { class: 'btn alt keep', onclick: () => { toggleSave(slug); paint() } }), paint = () => { const on = isSaved(slug); b.replaceChildren(icon(on ? 'saved' : 'save', 22), t(on ? 'unsave' : 'save')); b.setAttribute('aria-pressed', String(on)) }; paint(); return b;
}
function series(s: Series, c?: Catalog) {
  const p = get('progress', {})[s.slug], genre = (x: string) => c?.genres.find(g => g.slug === x)?.[ui];
  const all = (k: 'audio' | 'subs') => [...new Set(s.list.flatMap(e => e[k]))].map(l => langName(l, c?.languages)).join(', ');
  shell('', h('article', { class: 'series' }, h('div', { class: 'haze', style: { backgroundImage: `url(${s.cover})` } }), h('img', { src: s.cover, alt: '', width: 720, height: 1080, fetchpriority: 'high' }), h('div', { class: 'head' }, h('h1', null, bi(s.title)),
    h('p', { class: 'meta' }, badge(s), s.genres.map(genre).filter(Boolean).map(x => h('span', null, x!)))), h('div', { class: 'body' }, h('p', null, bi(s.synopsis)),
    bi(s.warning) && h('p', { class: 'warn' }, h('b', null, t('warning')), ' ', bi(s.warning)),
    start(s, l => langName(l, c?.languages), link(`/w/${s.slug}/${p && s.list.some(e => e.n === p.ep) ? p.ep : s.list[0]!.n}`, { class: 'btn' }, icon('play', 20), p && s.list.some(e => e.n === p.ep) ? t('contEp', { n: p.ep }) : t('startEp', { n: s.list[0]!.n })), saveBtn(s.slug)),
    h('dl', null, all('subs') && h('div', null, h('dt', null, t('subs')), h('dd', null, all('subs')))),
    h('h2', null, t('eps', { n: s.list.length })), freeNote(s), tiles(s))));
}
async function render() {
  const my = ++job, path = location.pathname; stop?.(); stop = undefined;
  const title = (x?: string) => document.title = x ? `${x} | ${boot.site}` : boot.site;
  document.body.classList.toggle('watching', path.startsWith('/w/'));
  try {
    const m = path.match(/^\/(s|w)\/([a-z0-9-]+)(?:\/(\d+))?$/);
    if (m) {
      let s: Series | null | undefined = detail.get(m[2]!);
      if (!s) { s = await getJson<Series>('/api/series/' + m[2]); if (my !== job) return; if (s) detail.set(s.slug, s) }
      const e = m[3] ? s?.list.find(x => x.n === +m[3]!) : undefined;
      if (s && m[1] === 's') { title(bi(s.title)); series(s, catalog); scrollTo(0, 0); if (!catalog) { await loadCatalog(); if (my === job) series(s, catalog) } return }
      if (s && e) { root.replaceChildren(); stop = openPlayer(root, s, e, title); return }
      if (s && m[3]) { toast(t('epGone')); return go('/s/' + s.slug, true) }
    } else if (path === '/' || path === '/search' || path === '/saved') {
      const c = await loadCatalog(); if (my !== job) return;
      const lead = path === '/' ? topOf(c) : undefined; let full = lead && detail.get(lead.slug);
      if (lead && !full) { full = await getJson<Series>('/api/series/' + lead.slug).catch(() => null) ?? undefined; if (my !== job) return; if (full) detail.set(lead.slug, full) }
      title(path === '/' ? undefined : t(path === '/search' ? 'search' : 'saved')); path === '/' ? home(c, full) : path === '/search' ? search(c) : saved(c); scrollTo(0, 0);
      if (path === '/search' && matchMedia('(hover:hover)').matches) document.getElementById('q')?.focus(); return;
    } else if (['/me', '/join', '/pay', '/reset'].includes(path)) {
      // ภาพข้างฟอร์มเป็นเรื่องที่กำลังจะดูก่อนมาถึงหน้านี้
      const c = await loadCatalog(), cover = (c.series.find(s => s.slug === getNext().split('/')[2]) ?? topOf(c))?.cover, alive = () => my === job; if (!alive()) return;
      const show = (...k: Parameters<typeof h>[2][]) => { shell(path === '/me' ? '/me' : '', ...k); scrollTo(0, 0) }; title(t(({ '/me': 'account', '/join': 'join', '/pay': 'fakePay', '/reset': 'resetPass' } as const)[path as '/me']));
      if (path === '/me') await accountPage(cover, show, alive, () => void render()); else if (path === '/join') await joinPage(cover, show, alive); else (path === '/pay' ? payPage : resetPage)(cover, show); return;
    } else if (path === '/terms' || path === '/privacy') { title(t(path === '/terms' ? 'terms' : 'privacy')); shell('', legal(path === '/terms' ? 'terms' : 'privacy')); scrollTo(0, 0); return }
    document.body.classList.remove('watching'); title(t('notFound')); shell('', blank(t('notFound'), t('notFoundTip'), link('/', { class: 'btn' }, t('home'))));
  } catch { if (my !== job) return; document.body.classList.remove('watching'); shell('', blank(t('offline'), t('loadTip'), h('button', { class: 'btn', onclick: () => void render() }, t('retry')))) }
}
void render();
if ('serviceWorker' in navigator) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
