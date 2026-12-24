import { h, icon, mmss } from './dom';
import { bi, t, ui } from './i18n';
import { get, set } from './store';
import type { Ep, Series } from './types';

// เสียงที่เลือกไว้ ถ้าตอนนั้นไม่มีให้ใช้ต้นฉบับ
export const pickedAudio = (s: Series, e: Ep) => { const w = get('audio', s.orig); return e.audio.includes(w) ? w : s.orig };
// ยังไม่เคยเลือกคำบรรยาย: เปิดให้เองเมื่อเสียงไม่ใช่ภาษาที่ใช้อ่านหน้าจอ
export const pickedSubs = (e: Ep, lang: string) => { const w = get('subs', 'auto'); return w === 'auto' ? lang !== ui && e.subs.includes(ui) ? ui : '' : e.subs.includes(w) ? w : '' };

export function choice(label: string, items: { id: string; label: string; note?: string }[], cur: () => string, pick: (id: string) => void, cls = 'choice') {
  const g = h('div', { role: 'radiogroup', 'aria-label': label, class: cls }), btns = items.map(i => h('button', { role: 'radio', 'data-id': i.id, onclick: () => { pick(i.id); paint() } }, icon('check', 18), h('span', null, i.label, i.note && h('small', null, i.note))));
  const paint = () => { const c = cur(); btns.forEach((b, i) => { const on = items[i]!.id === c; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1 }) };
  g.addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); btns[(btns.indexOf(document.activeElement as HTMLButtonElement) + d + btns.length) % btns.length]?.focus() });
  g.append(...btns); paint(); return Object.assign(g, { paint });
}
export const audioItems = (s: Series, codes: string[], name: (c: string) => string) => [...new Set(codes)].sort((a, b) => Number(b === s.orig) - Number(a === s.orig)).map(id => ({ id, label: name(id), note: id === s.orig ? t('orig') : undefined }));
export const voices = (s: Series, name: (c: string) => string, then: () => void = () => {}) => {
  const all = audioItems(s, s.list.flatMap(e => e.audio), name), has = all.map(x => x.id);
  return all.length > 1 ? h('div', { class: 'voice' }, h('span', { class: 'soft' }, t('listen')), choice(t('listen'), all, () => { const w = get('audio', s.orig); return has.includes(w) ? w : s.orig }, id => { set('audio', id); then() })) : null;
};
export function tiles(s: Series, { cur, open, row }: { cur?: number; open?: (e: Ep) => void; row?: string } = {}) {
  const p = get('progress', {})[s.slug];
  return h('ol', { class: row ? 'tiles row' : 'tiles' }, s.list.map(e => h('li', null, h('a', { href: `/w/${s.slug}/${e.n}`, 'aria-current': e.n === cur ? 'true' : null, onclick: open && ((ev: Event) => { ev.preventDefault(); open(e) }) },
    h('span', { class: 'still' }, h('img', { src: e.base + '/poster.jpg', alt: '', width: 180, height: 240, loading: 'lazy' }), h('small', null, e.n === cur ? t('nowOn') : mmss(e.dur)), e.n !== cur && p?.ep === e.n && p.t > 1 && h('span', { class: 'prog' }, h('i', { style: { width: Math.min(100, p.t / p.d * 100) + '%' } }))),
    h('b', null, t('ep', { n: e.n })), bi(e.title) && h('span', { class: 'soft' }, bi(e.title))))));
}
