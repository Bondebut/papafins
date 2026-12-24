type Kid = Node | string | number | null | undefined | false | Kid[];
type Props = Record<string, unknown>;
// ข้อความจากฐานข้อมูลเข้าเป็น text node เสมอ จึงไม่กลายเป็น HTML
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'style') Object.assign(e.style, v);
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'muted') (e as any)[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  add(e, kids); return e;
}
function add(e: Element, kids: Kid[]) { for (const k of kids) { if (Array.isArray(k)) add(e, k); else if (k !== null && k !== undefined && k !== false) e.append(k as Node | string) } }
const NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  home: 'M12 3l9 8h-2v9h-5v-6h-4v6H5v-9H3z', search: 'M10 3a7 7 0 015.6 11.2l5.1 5.1-1.4 1.4-5.1-5.1A7 7 0 1110 3zm0 2a5 5 0 100 10 5 5 0 000-10z',
  save: 'M6 3h12v18l-6-4.5L6 21zm2 2v12l4-3 4 3V5z', saved: 'M6 3h12v18l-6-4.5L6 21z', play: 'M7 3l14 9-14 9z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  back: 'M15.5 4L17 5.5 10.5 12l6.5 6.5-1.5 1.5-8-8z', sound: 'M3 9v6h4l6 5V4L7 9zM15.5 8a5 5 0 010 8zM15.5 3.5a9 9 0 010 17v-2a7 7 0 000-13z',
  subs: 'M3 5h18v14H3zm2 2v10h14V7zm1.5 6h6v2h-6zm8 0h3v2h-3zm-8-3.5h3v2h-3zm5 0h6v2h-6z', share: 'M12 2l5 5-1.4 1.4L13 5.8V15h-2V5.8L8.4 8.4 7 7zM5 11h3v2H7v7h10v-7h-1v-2h3v11H5z',
  globe: 'M12 2a10 10 0 100 20 10 10 0 000-20zm6.9 9h-3a15 15 0 00-1.3-6 8 8 0 014.3 6zM12 4.2c.8 1.1 1.7 3.300 1.900 6.800h-3.800C10.300 7.500 11.200 5.300 12 4.200zM9.400 5a15 15 0 00-1.300 6h-3a8 8 0 014.300-6zM5.100 13h3a15 15 0 001.300 6 8 8 0 01-4.300-6zm6.900 6.800c-.8-1.100-1.700-3.300-1.900-6.800h3.800c-.2 3.500-1.100 5.700-1.900 6.800zm2.600-.8a15 15 0 001.300-6h3a8 8 0 01-4.300 6z',
  skip: 'M5 4l10 8-10 8zM17 4h2.500v16H17z', flag: 'M5 3h9l1 2h5v10h-7l-1-2H7v8H5z', list: 'M4 5h16v2H4zm0 6h16v2H4zm0 6h16v2H4z', close: 'M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4L12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z',
  check: 'M9 19l-7-7 2-2 5 5L20 4l2 2z', up: 'M12 5l8 8-1.5 1.5L12 8l-6.5 6.5L4 13z', down: 'M12 19l-8-8 1.5-1.5L12 16l6.5-6.5L20 11z' };
export type Icon = keyof typeof ICONS;
export function icon(n: Icon, size = 24): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', String(size)); s.setAttribute('height', String(size)); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', ICONS[n]); s.append(p); return s;
}
export function sheet(title: string, closeLabel: string, ...kids: Kid[]): HTMLDialogElement {
  const d = h('dialog', { class: 'sheet', 'aria-label': title }, h('div', { class: 'sheet-in' }, h('header', null, h('h2', null, title), h('button', { class: 'ic', 'aria-label': closeLabel, onclick: () => d.close() }, icon('close'))), kids));
  d.addEventListener('click', e => { if (e.target === d) d.close() });
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal(); return d;
}
export function radios<T extends string>(label: string, items: { id: T; label: string; note?: string }[], cur: T, pick: (id: T) => void) {
  const g = h('div', { role: 'radiogroup', 'aria-label': label, class: 'radios' }, items.map(i => h('button', { role: 'radio', 'aria-checked': String(i.id === cur), tabindex: i.id === cur ? 0 : -1, 'data-id': i.id, onclick: () => pick(i.id) }, h('span', null, i.label, i.note && h('small', null, i.note)), icon('check', 20))));
  g.addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const b = [...g.children] as HTMLElement[]; b[(b.indexOf(document.activeElement as HTMLElement) + d + b.length) % b.length]?.focus() });
  return g;
}
export const mmss = (s: number) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` };
