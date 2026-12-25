import { h, icon, mmss } from './dom';
import { bi, t, ui } from './i18n';
import { get, set } from './store';
import { loadCues } from './hls-player';
import { me, shut } from './me';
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
// การ์ดเดียวรวมประโยคแรกของเรื่อง ภาษาเสียง และปุ่มดู: แตะภาษาแล้วประโยคเปลี่ยนตาม จึงเห็นผลก่อนกดดู
export function start(s: Series, name: (c: string) => string, ...acts: Node[]) {
  const all = audioItems(s, s.list.flatMap(e => e.audio), name), first = s.list[0]!, line = h('p', { class: 'line' });
  const cur = () => { const w = get('audio', s.orig); return all.some(x => x.id === w) ? w : s.orig };
  // ไทยไม่เว้นวรรคระหว่างคำ จึงให้ตัดบรรทัดตรงช่องว่างของประโยคก่อน
  const say = async () => {
    const l = cur(), c = first.subs.includes(l) ? (await loadCues(`${first.base}/s-${l}.vtt`).catch(() => []))[0] : undefined;
    if (l === cur()) { line.hidden = !c; line.lang = l; line.replaceChildren(...c ? `“${c.t}”`.split(/\s+/).flatMap(w => [h('span', null, w), ' ']) : []) }
  };
  void say();
  return h('div', { class: 'start' }, line, all.length > 1 && h('div', { class: 'voice' }, h('span', { class: 'soft' }, t('listen')), choice(t('listen'), all, cur, id => { set('audio', id); void say() })), h('div', { class: 'acts' }, acts));
}
export function tiles(s: Series, { cur, open, row }: { cur?: number; open?: (e: Ep) => void; row?: string } = {}) {
  const p = get('progress', {})[s.slug];
  return h('ol', { class: row ? 'tiles row' : 'tiles' }, s.list.map(e => h('li', null, h('a', { href: `/w/${s.slug}/${e.n}`, 'aria-current': e.n === cur ? 'true' : null, onclick: open && ((ev: Event) => { ev.preventDefault(); open(e) }) },
    h('span', { class: 'still' }, h('img', { src: e.base + '/poster.jpg', alt: '', width: 180, height: 240, loading: 'lazy' }), h('small', null, e.n === cur && !shut(e) ? t('nowOn') : mmss(e.dur)), shut(e) && h('span', { class: 'lock' }, icon('lock', 14), t('members')), e.n !== cur && p?.ep === e.n && p.t > 1 && h('span', { class: 'prog' }, h('i', { style: { width: Math.min(100, p.t / p.d * 100) + '%' } }))),
    h('b', null, t('ep', { n: e.n })), bi(e.title) && h('span', { class: 'soft' }, bi(e.title))))));
}
// บอกก่อนกดดูว่าตอนไหนฟรี
export function freeNote(s: Series) { const free = s.list.filter(e => !e.lock).length; return !me.member && free < s.list.length ? h('p', { class: 'free' }, t(free ? 'freeN' : 'freeNone', { n: free }), ' ', h('a', { href: '/join' }, t('join'))) : null }
