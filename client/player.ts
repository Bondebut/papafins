import { h, icon, mmss, sheet, type Icon } from './dom';
import { audioItems, choice, pickedAudio, pickedSubs, tiles } from './parts';
import { type Key, bi, t } from './i18n';
import { get, set } from './store';
import { type Cue, HlsPlayer, loadCues, loadHls } from './hls-player';
import { back, go, isSaved, langName, toast, toggleSave } from './app';
import { checkMe, me, setNext, shut } from './me';
import type { Ep, Series } from './types';

// วิดีโอตัวเดียวใช้ซ้ำทุกตอน เพราะมือถืออนุญาตเสียงเฉพาะตัวที่ผู้ชมเคยแตะ
const video = h('video', { playsinline: true, preload: 'auto', disablepictureinpicture: true, 'aria-hidden': 'true', tabindex: -1 });
const core = new HlsPlayer(video);
let auto = false;
addEventListener('pointerup', () => { auto = true }, { capture: true }); addEventListener('keydown', () => { auto = true }, { capture: true });
export function event(type: string, ep: Ep, lang: string) { void fetch('/api/event', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, episode: ep.id, lang }) }).catch(() => {}) }

export function openPlayer(root: HTMLElement, s: Series, first: Ep, title: (x: string) => void): () => void {
  let ep = first, want = false, lang = s.orig, cues: Cue[] = [], cueText = '', idle = 0, dragging = false, counted = false, failed = false, retried = 0, animating = false;
  const ac = new AbortController(), on = (el: EventTarget, n: string, f: (e: any) => void, o = {}) => el.addEventListener(n, f, { signal: ac.signal, ...o });
  const at = (d: number) => s.list[s.list.indexOf(ep) + d];
  const btn = (i: Icon, k: Key, f: () => void, cls = 'ic') => h('button', { class: cls, 'aria-label': t(k), onclick: f }, icon(i, 26));
  const side = (i: Icon, k: Key, f: () => void, id: string) => h('button', { id, onclick: f }, icon(i, 26), h('span', null, t(k)));

  const poster = h('img', { class: 'poster', alt: '' }), above = h('img', { class: 'near above', alt: '' }), below = h('img', { class: 'near below', alt: '' });
  const film = h('div', { class: 'film' }, above, h('div', { class: 'now' }, video, poster), below);
  const tap = h('button', { class: 'tap', 'aria-label': t('play') }, h('span', { class: 'big' }, icon('play', 34)), h('span', { class: 'spin' }));
  const cue = h('p', { class: 'cue', hidden: true }), sub = h('small'), time = h('span', { class: 'time' }), pp = btn('play', 'play', () => toggle());
  const seek = h('input', { type: 'range', min: 0, step: 0.1, value: 0, 'aria-label': t('seek') });
  const next = h('button', { class: 'next', onclick: () => step(1) }, h('span', null, t('next')), icon('skip', 20)), upnext = h('button', { class: 'upnext', hidden: true, onclick: () => step(1) });
  const tongue = h('span'), epNo = h('span'), panel = h('aside', { class: 'panel' });
  const save = side('save', 'save', () => { toggleSave(s.slug); paintSave() }, 'b-save'), msg = h('div', { class: 'msg', hidden: true });
  const paintSave = () => { const y = isSaved(s.slug); save.replaceChildren(icon(y ? 'saved' : 'save', 26), h('span', null, t(y ? 'unsave' : 'save'))); save.setAttribute('aria-pressed', String(y)) }; paintSave();
  const stage = h('div', { class: 'stage' }, film, tap, cue,
    h('div', { class: 'top' }, btn('back', 'back', () => back('/s/' + s.slug)), h('div', null, h('h1', null, bi(s.title)), h('p', null, sub, h('span', { class: 'tag' }, t(s.ai ? 'ai' : 'notAi')))), h('button', { class: 'flag', id: 'b-report', onclick: report }, icon('flag', 20), t('report'))),
    h('div', { class: 'side' }, h('button', { id: 'b-lang', 'aria-label': t('langs'), onclick: pickLang }, icon('sound', 26), tongue), s.list.length > 1 && h('button', { id: 'b-list', 'aria-label': t('epList'), onclick: pickEp }, icon('list', 26), epNo), save, side('share', 'share', share, 'b-share')),
    h('div', { class: 'bot' }, seek, h('div', null, pp, time, next)), upnext, msg);
  const el = h('main', { class: 'player' }, stage, panel); root.append(el);

  function wake() { stage.classList.remove('idle'); clearTimeout(idle); idle = window.setTimeout(() => { if (want && !document.querySelector('dialog') && !stage.querySelector(':focus-visible')) stage.classList.add('idle') }, 3500) }
  function ui() { stage.classList.toggle('playing', want); pp.replaceChildren(icon(want ? 'pause' : 'play', 26)); for (const b of [pp, tap]) b.setAttribute('aria-label', t(want ? 'pause' : 'play')); tongue.textContent = langName(lang) }
  function tick() {
    const d = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : ep.dur, n = dragging ? +seek.value : video.currentTime;
    seek.max = String(d); if (!dragging) seek.value = String(n); seek.style.setProperty('--p', n / d * 100 + '%'); seek.setAttribute('aria-valuetext', mmss(n)); time.textContent = `${mmss(n)} / ${mmss(d)}`;
    const n1 = at(1); const near = !!n1 && !failed && d - n < 6 && n > 1; if (near === upnext.hidden) { upnext.hidden = !near; next.classList.toggle('soon', near); const w = near ? t('upNext', { x: bi(n1!.title) || t('ep', { n: n1!.n }) }) : t('next'); upnext.textContent = w; next.firstChild!.textContent = w }
    const c = cues.find(x => n >= x.s && n < x.e)?.t ?? ''; if (c !== cueText) { cueText = c; cue.textContent = c; cue.hidden = !c }
  }
  function keep(force = false) { const n = video.currentTime; if (!failed && (n > 1 || force) && video.readyState) set('progress', { ...get('progress', {}), [s.slug]: { ep: ep.n, t: n, d: ep.dur, at: Date.now() } }) }
  function play() { want = true; ui(); wake(); video.play().catch(e => { if (e.name === 'NotAllowedError') { want = false; ui() } }) }
  function pause() { want = false; video.pause(); ui(); wake(); keep() }
  const toggle = () => { if (failed) return; want ? pause() : play() };
  function say(head?: string, tip?: string, ...b: [Key, () => void][]) { msg.hidden = !head; stage.classList.toggle('told', !!head); msg.replaceChildren(...head ? [h('h2', null, head), tip ? h('p', null, tip) : '', ...b.map(([k, f], i) => h('button', { class: i ? 'btn alt' : 'btn', onclick: f }, t(k)))] : []) }

  function open(e: Ep, start?: number) {
    ep = e; failed = counted = false; cues = []; cueText = ''; cue.hidden = true; say(); el.dataset.ep = String(e.n);
    const wish = get('audio', s.orig); lang = pickedAudio(s, e);
    const p = get('progress', {})[s.slug]; start ??= p?.ep === e.n && p.t < e.dur - 2 ? p.t : 0;
    const name = t('ep', { n: e.n }); sub.textContent = `${name} ${bi(e.title)}`; title(`${bi(s.title)} ${name}`);
    poster.hidden = false; poster.src = e.base + '/poster.jpg'; const a = at(-1), b = at(1); above.src = a ? a.base + '/poster.jpg' : ''; below.src = b ? b.base + '/poster.jpg' : ''; above.hidden = !a; below.hidden = !b; next.hidden = !b; epNo.textContent = t('epOf', { n: s.list.indexOf(e) + 1, m: s.list.length }); drawPanel();
    seek.value = '0'; if (shut(e)) return wall(); stage.classList.add('wait'); void core.load(e.base + '/master.m3u8', lang, start).catch(fatal);
    if (lang !== wish) toast(t('noAudio', { w: langName(wish), o: langName(lang) }));
    void subs(); auto ? play() : ui(); tick(); wake();
  }
  function step(d: number) { const e = at(d); if (!e) return; keep(); go2(e) }
  function go2(e: Ep) { retried = 0; history.replaceState(history.state, '', `/w/${s.slug}/${e.n}`); open(e) }
  function wall() {
    core.destroy(); failed = true; want = false; video.pause(); ui(); stage.classList.remove('wait', 'idle'); tick(); const at = `/w/${s.slug}/${ep.n}`; setNext(at);
    say(t('wall', { x: t('ep', { n: ep.n }) }), t('wallTip'), ['join', () => go('/join')], ...(me.in ? [] : [['login', () => go('/me?login=1')] as [Key, () => void]]), ['toList', () => go('/s/' + s.slug)]);
  }
  // สมาชิกหมดอายุหรือออกจากระบบระหว่างดู เซิร์ฟเวอร์จะไม่ส่งไฟล์ต่อ จึงถามสถานะก่อนบอกว่าเล่นไม่ได้
  function fatal() { const my = ep; if (!my.lock) return broken(); void checkMe().catch(() => {}).then(() => { if (ac.signal.aborted || ep !== my) return; shut(my) ? wall() : broken() }) }
  function broken() {
    if (retried++ < 1) return open(ep, video.currentTime || undefined);
    failed = true; want = false; video.pause(); ui(); stage.classList.remove('wait', 'idle'); event('error', ep, lang);
    say(t('loadFail'), t('loadTip'), ['retry', () => { retried = 0; open(ep); play() }], ['toList', () => go('/s/' + s.slug)], ['report', report]);
  }
  core.onfatal = fatal;
  async function subs() { const my = ep, l = pickedSubs(my, lang); cues = []; if (l) try { const c = await loadCues(`${my.base}/s-${l}.vtt`); if (ep === my && pickedSubs(my, lang) === l) { cues = c; tick() } } catch { /* ดูต่อได้โดยไม่มีคำบรรยาย */ } else tick() }

  // เลือกแล้วมีผลทันทีโดยแผงไม่ปิด จะได้ฟังเทียบก่อนกลับไปดู
  const groups = () => {
    const a = choice(t('audio'), audioItems(s, ep.audio, langName), () => lang, l => { set('audio', l); lang = l; core.setLang(l); ui(); void subs(); b.paint() }, 'choice c-audio');
    const b = choice(t('subs'), ['', ...ep.subs].map(id => ({ id, label: id ? langName(id) : t('off') })), () => pickedSubs(ep, lang), x => { set('subs', x); void subs() }, 'choice c-subs');
    return h('div', { class: 'langs' }, h('div', null, h('h3', null, t('audio')), a), h('div', null, h('h3', null, t('subs')), b));
  };
  function pickLang() { const d = sheet(t('langs'), t('close'), groups()); d.classList.add('light'); d.addEventListener('close', wake); d.addEventListener('close', drawPanel); (d.querySelector('[aria-checked=true]') as HTMLElement)?.focus() }
  function pickEp() { const d = sheet(t('allEps'), t('close'), tiles(s, { cur: ep.n, open: e => { d.close(); jump(e) } })); d.addEventListener('close', wake); (d.querySelector('[aria-current]') as HTMLElement)?.focus() }
  const jump = (e: Ep) => { if (e !== ep) { keep(); go2(e) } }, wide = matchMedia('(min-width:1080px),(min-width:640px) and (max-height:520px)');
  function drawPanel() { if (wide.matches) panel.replaceChildren(h('h2', null, bi(s.title)), h('p', { class: 'soft' }, bi(s.synopsis)), groups(), h('h3', null, t('allEps')), tiles(s, { cur: ep.n, open: jump }), h('div', { class: 'also' }, h('button', { onclick: () => save.click() }, t('save')), h('button', { onclick: share }, t('share')), h('button', { onclick: report }, t('report')))) }
  async function share() {
    const url = `${location.origin}/w/${s.slug}/${ep.n}`, data = { title: `${bi(s.title)} ${t('ep', { n: ep.n })}`, url };
    if (navigator.share && matchMedia('(pointer:coarse)').matches) try { return await navigator.share(data) } catch (e) { if ((e as Error).name === 'AbortError') return }
    try { await navigator.clipboard.writeText(url); toast(t('copied')) } catch { const i = h('input', { value: url, readonly: true, 'aria-label': t('copyThis') }); sheet(t('copyThis'), t('close'), i); i.select() }
  }
  function report() {
    const was = want; if (was) pause();
    const kinds: [string, Key][] = [['playback', 'rPlayback'], ['audio', 'rAudio'], ['subtitles', 'rSubtitles'], ['inappropriate', 'rInappropriate'], ['other', 'rOther']];
    const err = h('p', { class: 'err', role: 'alert' }), send = h('button', { class: 'btn', type: 'submit' }, t('send'));
    const f = h('form', { onsubmit: async (e: Event) => { e.preventDefault(); const v = new FormData(f); send.disabled = true; err.textContent = '';
      try { const r = await fetch('/api/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ episode: ep.id, lang, kind: v.get('kind'), detail: v.get('detail') }) }); if (!r.ok) throw r; d.close(); toast(t('sent')) } catch { err.textContent = t('fail'); send.disabled = false } } },
      h('fieldset', null, h('legend', null, t('rKind')), kinds.map(([v, k]) => h('label', null, h('input', { type: 'radio', name: 'kind', value: v, required: true, checked: failed && v === 'playback' }), t(k)))),
      h('label', { class: 'area' }, t('rDetail'), h('textarea', { name: 'detail', maxlength: 1000, rows: 3 })), h('p', { class: 'soft' }, t('rNote')), err, send, h('p', { class: 'also' }, h('a', { href: '/terms' }, t('terms')), h('a', { href: '/privacy' }, t('privacy'))));
    const d = sheet(t('report'), t('close'), f); d.addEventListener('close', () => { if (was && !ac.signal.aborted) play() });
  }

  on(video, 'timeupdate', tick); on(video, 'waiting', () => stage.classList.add('wait')); 
  // การต่อแหล่งวิดีโอใหม่ยกเลิก play() ที่สั่งไว้ตอนแตะ จึงสั่งซ้ำเมื่อพร้อม
  on(video, 'canplay', () => { if (want && video.paused && !failed) play(); else if (!want) stage.classList.remove('wait') });
  on(video, 'playing', () => { stage.classList.remove('wait'); poster.hidden = true; if (!counted) { counted = true; event('play', ep, lang) } });
  on(video, 'pause', () => { if (want && !video.ended && !video.seeking && video.readyState > 2 && document.hidden) pause() });
  on(video, 'ended', () => { event('complete', ep, lang); const n = at(1); if (n) { set('progress', { ...get('progress', {}), [s.slug]: { ep: n.n, t: 0, d: n.dur, at: Date.now() } }); go2(n) } else { want = false; ui(); const p = { ...get('progress', {}) }; delete p[s.slug]; set('progress', p); failed = true; poster.hidden = false; stage.classList.remove('idle'); say(t('done'), undefined, ['again', () => { failed = false; poster.hidden = true; say(); video.currentTime = 0; play() }], ['toList', () => go('/s/' + s.slug)], ['others', () => go('/')]) } });
  on(wide, 'change', drawPanel); on(document, 'visibilitychange', () => { if (document.hidden && want) pause() }); on(window, 'pagehide', () => keep());
  // ภาพค้างทั้งที่มีข้อมูลพอ: เปิดตอนนี้ใหม่จากจุดเดิม
  let lastT = -1, stuck = 0;
  const saver = setInterval(() => { if (!want) { stuck = 0; return } keep(); const n = video.currentTime; stuck = n === lastT && !video.seeking && video.readyState > 2 ? stuck + 1 : 0; lastT = n; if (stuck >= 2) { stuck = 0; fatal() } }, 3000);
  on(seek, 'input', () => { dragging = true; tick(); wake() }); on(seek, 'change', () => { dragging = false; video.currentTime = +seek.value; tick(); keep() });
  on(tap, 'click', () => { if (moved) return; if (want && stage.classList.contains('idle')) wake(); else toggle() });
  on(stage, 'pointermove', e => { if (e.pointerType === 'mouse') wake() }); on(stage, 'focusin', wake);
  on(window, 'keydown', e => {
    if (document.querySelector('dialog') || e.metaKey || e.ctrlKey || e.altKey) return; wake();
    const f = ({ ' ': toggle, k: toggle, ArrowDown: () => step(1), ArrowUp: () => step(-1), ArrowRight: () => { video.currentTime += 5 }, ArrowLeft: () => { video.currentTime -= 5 }, Escape: () => back('/s/' + s.slug) } as Record<string, () => void>)[e.key];
    if (!f || (e.key === ' ' && e.target.closest('button,a')) || (e.key.startsWith('Arrow') && e.target === seek)) return; e.preventDefault(); f();
  });
  // ปัดขึ้นลงเพื่อเปลี่ยนตอน
  let y0 = 0, dy = 0, moved = false, pid = -1;
  const shift = (px: number, anim = false) => { film.style.transition = anim ? 'transform .22s ease-out' : 'none'; film.style.transform = px ? `translateY(${px}px)` : '' };
  on(tap, 'pointerdown', e => { if (animating || pid !== -1) return; pid = e.pointerId; y0 = e.clientY; dy = 0; moved = false });
  on(tap, 'pointermove', e => { if (e.pointerId !== pid) return; dy = e.clientY - y0; if (!moved && Math.abs(dy) > 10) { moved = true; tap.setPointerCapture(pid) } if (moved) shift(at(dy < 0 ? 1 : -1) ? dy : dy / 4) });
  const drop = (e: PointerEvent) => {
    if (e.pointerId !== pid) return; pid = -1; if (!moved) return; setTimeout(() => { moved = false }, 0);
    const d = dy < 0 ? 1 : -1; if (e.type === 'pointerup' && Math.abs(dy) > stage.clientHeight * .14 && at(d)) { slide(d) } else shift(0, true);
  };
  on(tap, 'pointerup', drop); on(tap, 'pointercancel', drop);
  function slide(d: number) { if (animating) return; animating = true; shift(-d * stage.clientHeight, true); setTimeout(() => { animating = false; if (ac.signal.aborted) return; step(d); shift(0) }, matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 230) }
  let wheel = 0; on(stage, 'wheel', e => { if (Math.abs(e.deltaY) < 25 || Date.now() - wheel < 700) return; wheel = Date.now(); const d = e.deltaY > 0 ? 1 : -1; if (at(d)) slide(d) }, { passive: true });

  open(ep);
  return () => { keep(); ac.abort(); clearInterval(saver); clearTimeout(idle); core.onfatal = () => {}; video.pause(); core.destroy(); document.querySelectorAll('dialog').forEach(d => d.close()); el.remove() };
}
// เตรียมตัวเล่นไว้ล่วงหน้าตอนเครื่องว่าง ให้วิดีโอแรกเริ่มเร็ว
if (location.pathname.startsWith('/w/')) void loadHls().catch(() => {}); else addEventListener('load', () => setTimeout(() => void loadHls().catch(() => {}), 300));
