import { h, mmss, sheet } from './dom';
import { type Cue, HlsPlayer, loadCues } from './hls-player';
interface Track { kind: 'audio' | 'subs'; lang: string; status: 'review' | 'ready' | 'published'; tool: string; reviewer: string }
interface Ver { version: number; duration: number; ai_tool: string; renditions: { width: number }[]; tracks: Track[] }
interface Ep { id: number; number: number; title_th: string; title_en: string; live_version: number | null; draft_version: number | null; last_version: number; versions: Ver[] }
interface Ser { id: number; slug: string; title_th: string; title_en: string; synopsis_th: string; synopsis_en: string; warning_th: string; warning_en: string; genres: string[]; cover: string | null; orig_lang: string; ai_made: number; featured: number; free_eps: number; published_at: string | null; episodes: Ep[] }
interface Data { who: string; series: Ser[]; genres: { slug: string; name_th: string }[]; languages: { code: string; name_th: string; native: string }[] }
const site = JSON.parse(document.getElementById('data')!.textContent!).site as string, root = document.getElementById('app')!;
let D: Data, tab = ['series', 'members', 'stats', 'reports', 'langs'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'series';
async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const blob = body instanceof Blob;
  const r = await fetch('/admin/api' + path, { method, headers: body && !blob ? { 'content-type': 'application/json' } : {}, body: blob ? body : body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  if (r.type === 'opaqueredirect') throw Error('หมดเวลาเข้าสู่ระบบ โหลดหน้านี้ใหม่');
  const j = await r.json().catch(() => ({ error: 'ระบบขัดข้อง ลองใหม่อีกครั้ง' })); if (!r.ok) throw Error(j.error); return j;
}
function toast(m: string) { document.querySelector('.toast')?.remove(); const d = h('div', { class: 'toast', role: 'status' }, m); (document.querySelector('dialog[open]') ?? document.body).append(d); setTimeout(() => d.remove(), 6000) }
const act = (f: () => Promise<unknown>, ok?: string) => async (e?: Event) => { const b = e?.currentTarget as HTMLButtonElement | undefined; if (b) b.disabled = true; try { await f(); await load(); if (ok) toast(ok) } catch (x) { toast((x as Error).message); if (b) b.disabled = false } };
const lang = (c: string) => D.languages.find(l => l.code === c)?.name_th ?? c;
const b = (t: string, f: (e: Event) => void, cls = 'btn alt sm', p = {}) => h('button', { class: cls, onclick: f, ...p }, t);
const ST = { review: ['รอตรวจ', 'review'], ready: ['พร้อม', 'ready'], published: ['เผยแพร่แล้ว', 'live'] } as const, st = (s: keyof typeof ST) => h('span', { class: 'st ' + ST[s][1] }, ST[s][0]);
function ask(title: string, text: string, yes: string, f: () => Promise<unknown>, ok: string) { const d = sheet(title, 'ปิดหน้าต่าง', h('p', null, text), h('div', { class: 'bts' }, b(yes, e => { void act(f, ok)(e).then(() => d.close()) }, 'btn'), b('ยกเลิก', () => d.close()))) }
const move = <T extends { id: number }>(l: T[], i: number, d: number) => { const ids = l.map(x => x.id), [x] = ids.splice(i, 1); ids.splice(i + d, 0, x!); return ids };

async function load() { D = await api('GET', '/overview'); await draw() }
async function draw() {
  const tabs: [string, string][] = [['series', 'ซีรีย์'], ['members', 'สมาชิก'], ['stats', 'สถิติ'], ['reports', 'เรื่องที่แจ้ง'], ['langs', 'ภาษา']], focus = document.activeElement?.getAttribute('data-k'), y = scrollY;
  const box = h('section', { role: 'tabpanel', 'aria-label': tabs.find(x => x[0] === tab)![1] });
  root.replaceChildren(h('main', { class: 'adm' }, h('header', null, h('a', { class: 'logo', href: '/' }, h('img', { src: '/logo.svg', alt: '', width: 30, height: 30 }), site), h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, n]) => h('button', { role: 'tab', 'aria-selected': String(tab === k), 'data-k': 'tab-' + k, onclick: () => { tab = k; history.replaceState(null, '', '#' + k); void draw() } }, n))), h('small', null, D.who)), box));
  try { box.append(...await ({ series: seriesTab, members: membersTab, stats: statsTab, reports: reportsTab, langs: langsTab } as Record<string, () => Node[] | Promise<Node[]>>)[tab]!()) } catch (e) { box.append(h('p', { class: 'err' }, (e as Error).message)) }
  if (focus) (root.querySelector(`[data-k="${focus}"]`) as HTMLElement)?.focus(); scrollTo(0, y);
}
function seriesTab(): Node[] {
  return [h('div', { class: 'head' }, h('h1', null, 'ซีรีย์'), b('เพิ่มซีรีย์', () => editSeries(), 'btn')), ...(D.series.length ? D.series.map((s, i) => h('article', { class: 'ser', 'data-slug': s.slug }, h('div', null, s.cover ? h('img', { src: '/admin/img/' + s.cover, alt: '' }) : h('div', { class: 'nopic' }, 'ไม่มีปก'),
    h('div', null, h('div', { class: 'head' }, h('h2', null, s.title_th), h('span', { class: 'st ' + (s.published_at ? 'live' : 'review') }, s.published_at ? 'เผยแพร่แล้ว' : 'ยังไม่เผยแพร่')), h('small', null, `${s.title_en} · /s/${s.slug} · ต้นฉบับ${lang(s.orig_lang)} · ${s.free_eps ? `ฟรี ${s.free_eps} ตอนแรก` : 'ทุกตอนสำหรับสมาชิก'}${s.featured ? ' · เรื่องเด่น' : ''}`),
      h('div', { class: 'bts' }, s.published_at ? b('ถอนทั้งเรื่อง', () => ask('ถอนทั้งเรื่อง', `ผู้ชมจะไม่เห็น “${s.title_th}” ทันที เผยแพร่ใหม่ได้ภายหลัง`, 'ถอนออก', () => api('POST', `/series/${s.id}/publish`, { on: false }), 'ถอนแล้ว')) : b('เผยแพร่เรื่อง', act(() => api('POST', `/series/${s.id}/publish`, { on: true }), 'เผยแพร่แล้ว'), 'btn sm'),
        b('แก้ข้อมูล', () => editSeries(s)), b('ภาพปก', () => pickCover(s)), b('เพิ่มตอน', act(() => api('POST', `/series/${s.id}/episodes`, {}), 'เพิ่มตอนแล้ว')), !s.episodes.length && b('ลบเรื่อง', () => ask('ลบเรื่อง', `ลบ “${s.title_th}” ซึ่งยังไม่มีตอน กู้คืนไม่ได้`, 'ลบ', () => api('DELETE', '/series/' + s.id), 'ลบแล้ว')),
        b('เลื่อนขึ้น', act(() => api('POST', '/series/order', { ids: move(D.series, i, -1) })), undefined, { disabled: !i, 'aria-label': `เลื่อนขึ้น ${s.title_th}`, 'data-k': 'up' + s.id }), b('เลื่อนลง', act(() => api('POST', '/series/order', { ids: move(D.series, i, 1) })), undefined, { disabled: i === D.series.length - 1, 'aria-label': `เลื่อนลง ${s.title_th}`, 'data-k': 'dn' + s.id })))),
    h('ol', { class: 'epi' }, s.episodes.map((e, j) => episode(s, e, j))))) : [h('p', { class: 'soft' }, 'ยังไม่มีซีรีย์ กดเพิ่มซีรีย์เพื่อเริ่ม')])];
}
// ตอนที่เผยแพร่ครบแล้วพับไว้ เหลือเฉพาะตอนที่ยังมีงานให้เห็นทันที
const opened = new Map<number, boolean>();
const copy = (text: string) => h('div', null, h('code', null, text), b('คัดลอกคำสั่ง', () => void navigator.clipboard.writeText(text).then(() => toast('คัดลอกแล้ว'), () => toast('คัดลอกไม่ได้ เลือกข้อความแล้วคัดลอกเอง'))));
function episode(s: Ser, e: Ep, j: number) {
  const v = e.versions.find(x => x.version === e.draft_version), fresh = !!v && e.live_version !== v.version;
  const cmd = `node tools/prepare.mjs --series ${s.slug} --episode ${e.number} `, other = D.languages.find(l => l.code !== s.orig_lang)?.code ?? 'th', wait = v?.tracks.filter(t => t.status === 'review').length;
  if (!opened.has(e.id)) opened.set(e.id, !e.live_version || fresh || !!v?.tracks.some(t => t.status !== 'published'));
  return h('li', { 'data-ep': e.number }, h('details', { open: opened.get(e.id), ontoggle: (x: Event) => opened.set(e.id, (x.currentTarget as HTMLDetailsElement).open) }, h('summary', { class: 'head', 'data-k': 'ep' + e.id }, h('div', null, h('b', null, `ตอนที่ ${e.number} ${e.title_th}`), h('br'), h('small', null, v ? `${mmss(v.duration)} นาที · ${v.renditions.map(r => r.width + 'p').join(' ')} · ชุดที่ ${v.version}${v.ai_tool ? ' · ' + v.ai_tool : ''}` : 'ยังไม่มีไฟล์')), h('span', { class: 'tags' }, !!wait && h('span', { class: 'st review' }, `รอตรวจ ${wait} รายการ`), h('span', { class: 'st ' + (e.live_version ? 'live' : 'review') }, e.live_version ? fresh ? `เผยแพร่ชุดที่ ${e.live_version} มีชุดใหม่รอ` : 'เผยแพร่แล้ว' : 'ยังไม่เผยแพร่'))),
    v ? h('div', { class: 'trk' }, v.tracks.map(t => { const set = (status: string, ok: string) => act(() => api('PATCH', `/episodes/${e.id}/tracks`, { version: v.version, kind: t.kind, lang: t.lang, status }), ok), orig = t.kind === 'audio' && t.lang === s.orig_lang;
      return h('div', { 'data-track': `${t.kind}-${t.lang}` }, h('b', null, `${t.kind === 'audio' ? 'เสียง' : 'คำบรรยาย'}${lang(t.lang)}${orig ? ' (ต้นฉบับ)' : ''}`), st(t.status), h('small', null, [t.tool, t.reviewer && 'ตรวจโดย ' + t.reviewer].filter(Boolean).join(' · ')),
        h('div', { class: 'bts' }, t.status === 'review' && b('ผ่านการตรวจ', set('ready', 'บันทึกแล้ว')), t.status === 'ready' && [e.live_version === v.version && b('เผยแพร่ภาษานี้', set('published', 'เผยแพร่แล้ว'), 'btn sm'), b('ส่งกลับไปตรวจ', set('review', 'บันทึกแล้ว'))], t.status === 'published' && !orig && b('ถอนภาษานี้', set('ready', 'ถอนแล้ว')))) })) : h('div', { class: 'soft' }, h('p', null, 'เปิด PowerShell ในโฟลเดอร์ papafins แล้วสั่ง โดยเปลี่ยนชื่อไฟล์เป็นของจริง'), copy(`${cmd}--video ep.mp4 --audio ${s.orig_lang}=เสียง.wav --subs ${s.orig_lang}=บรรยาย.srt`)),
    h('div', { class: 'bts' }, v && b('ดูตัวอย่าง', () => preview(s, e, v)), fresh && b(e.live_version ? 'เผยแพร่ชุดใหม่' : 'เผยแพร่ตอน', act(() => api('POST', `/episodes/${e.id}/publish`, { on: true }), 'เผยแพร่แล้ว'), 'btn sm'),
      e.live_version && b('ถอนตอน', () => ask('ถอนตอน', `ผู้ชมจะดูตอนที่ ${e.number} ไม่ได้ทันที เผยแพร่ใหม่ได้ภายหลัง`, 'ถอนออก', () => api('POST', `/episodes/${e.id}/publish`, { on: false }), 'ถอนแล้ว')), b('แก้ชื่อตอน', () => editEpisode(e)), v && b('เพิ่มภาษา', () => sheet(`เพิ่มภาษาให้ตอนที่ ${e.number}`, 'ปิดหน้าต่าง', h('p', null, 'เปิด PowerShell ในโฟลเดอร์ papafins แล้วสั่ง โดยเปลี่ยนภาษาและชื่อไฟล์เป็นของจริง จากนั้นโหลดหน้านี้ใหม่เพื่อตรวจและเผยแพร่'), copy(`${cmd}--audio ${other}=เสียง.wav --subs ${other}=บรรยาย.srt`))),
      !e.last_version && b('ลบตอน', () => ask('ลบตอน', `ลบตอนที่ ${e.number} ซึ่งยังไม่มีไฟล์`, 'ลบ', () => api('DELETE', '/episodes/' + e.id), 'ลบแล้ว')),
      b('ขึ้น', act(() => api('POST', `/series/${s.id}/episodes/order`, { ids: move(s.episodes, j, -1) })), undefined, { disabled: !j, 'aria-label': `ขึ้น ตอนที่ ${e.number}` }), b('ลง', act(() => api('POST', `/series/${s.id}/episodes/order`, { ids: move(s.episodes, j, 1) })), undefined, { disabled: j === s.episodes.length - 1, 'aria-label': `ลง ตอนที่ ${e.number}` }))));
}
const inp = (label: string, name: string, value = '', p: Record<string, unknown> = {}) => h('label', null, label, h('input', { name, value, ...p }));
const area = (label: string, name: string, value = '', max = 1000) => { const x = h('textarea', { name, rows: 3, maxlength: max }); x.value = value; return h('label', null, label, x) };
function form(title: string, fields: Node[], save: (f: FormData) => Promise<unknown>) {
  const err = h('p', { class: 'err', role: 'alert' }), ok = h('button', { class: 'btn', type: 'submit' }, 'บันทึก');
  const f = h('form', { class: 'form', onsubmit: async (e: Event) => { e.preventDefault(); ok.disabled = true; err.textContent = ''; try { await save(new FormData(f)); d.close(); await load(); toast('บันทึกแล้ว') } catch (x) { err.textContent = (x as Error).message; ok.disabled = false } } }, ...fields, err, ok), d = sheet(title, 'ปิดหน้าต่าง', f);
  f.querySelector('input')?.focus();
}
function editSeries(s?: Ser) {
  form(s ? 'แก้ข้อมูลซีรีย์' : 'เพิ่มซีรีย์', [h('div', { class: 'two' }, inp('ชื่อเรื่อง (ไทย)', 'title_th', s?.title_th, { required: true, maxlength: 120 }), inp('ชื่อเรื่อง (อังกฤษ)', 'title_en', s?.title_en, { required: true, maxlength: 120 })),
    inp('ลิงก์ ใช้ a-z 0-9 และขีดกลาง', 'slug', s?.slug, { required: true, maxlength: 80, pattern: '[a-z0-9]+(-[a-z0-9]+)*' }), h('div', { class: 'two' }, area('เรื่องย่อ (ไทย)', 'synopsis_th', s?.synopsis_th), area('เรื่องย่อ (อังกฤษ)', 'synopsis_en', s?.synopsis_en)),
    h('div', { class: 'two' }, area('คำเตือนเนื้อหา (ไทย)', 'warning_th', s?.warning_th, 300), area('คำเตือนเนื้อหา (อังกฤษ)', 'warning_en', s?.warning_en, 300)),
    h('fieldset', null, h('legend', null, 'หมวดหมู่'), h('div', { class: 'cks' }, D.genres.map(g => h('label', { class: 'ck' }, h('input', { type: 'checkbox', name: 'genres', value: g.slug, checked: s?.genres.includes(g.slug) }), g.name_th)))),
    h('label', null, 'ภาษาต้นฉบับ', h('select', { name: 'orig_lang' }, D.languages.map(l => h('option', { value: l.code, selected: l.code === (s?.orig_lang ?? 'en') }, l.name_th)))),
    inp('ดูฟรีกี่ตอนแรก ตอนหลังจากนั้นสำหรับสมาชิก เมื่อเปิดขายแพ็กเกจแล้ว', 'free_eps', String(s?.free_eps ?? 1), { type: 'number', min: 0, max: 9999, step: 1, required: true }),
    h('label', { class: 'ck' }, h('input', { type: 'checkbox', name: 'ai_made', checked: s ? !!s.ai_made : true }), 'แสดงป้ายสร้างด้วย AI'), h('label', { class: 'ck' }, h('input', { type: 'checkbox', name: 'featured', checked: !!s?.featured }), 'แสดงเป็นเรื่องเด่นหน้าแรก แทนเรื่องเด่นเดิม')],
    f => { const v: Record<string, unknown> = { genres: f.getAll('genres'), ai_made: f.has('ai_made'), featured: f.has('featured') }; for (const k of ['title_th', 'title_en', 'slug', 'synopsis_th', 'synopsis_en', 'warning_th', 'warning_en', 'orig_lang', 'free_eps']) v[k] = f.get(k); return s ? api('PATCH', '/series/' + s.id, v) : api('POST', '/series', v) });
}
const editEpisode = (e: Ep) => form(`ชื่อตอนที่ ${e.number}`, [inp('ชื่อตอน (ไทย)', 'title_th', e.title_th, { maxlength: 120 }), inp('ชื่อตอน (อังกฤษ)', 'title_en', e.title_en, { maxlength: 120 })], f => api('PATCH', '/episodes/' + e.id, Object.fromEntries(f)));
function pickCover(s: Ser) {
  const i = h('input', { type: 'file', accept: 'image/*', name: 'cover', required: true });
  form('ภาพปก', [h('p', { class: 'soft' }, 'ระบบจะตัดเป็นแนวตั้ง 2:3 จากกลางภาพ และย่อให้เปิดเร็ว'), h('label', null, 'เลือกภาพ', i)], async () => {
    const im = await createImageBitmap(i.files![0]!).catch(() => { throw Error('เปิดภาพนี้ไม่ได้ ใช้ JPEG PNG หรือ WebP') });
    const w = Math.min(im.width, im.height * 2 / 3), hh = w * 1.5, c = h('canvas', { width: 720, height: 1080 }); c.getContext('2d')!.drawImage(im, (im.width - w) / 2, (im.height - hh) / 2, w, hh, 0, 0, 720, 1080);
    return api('PUT', `/series/${s.id}/cover`, await new Promise<Blob>(r => c.toBlob(x => r(x!), 'image/jpeg', .82)));
  });
}
function preview(s: Ser, e: Ep, v: Ver) {
  const base = `/admin/media/${e.id}/${v.version}`, video = h('video', { controls: true, playsinline: true, controlslist: 'nofullscreen', poster: base + '/poster.jpg' }), core = new HlsPlayer(video), cue = h('p', { class: 'cue', hidden: true }); let cues: Cue[] = [];
  video.addEventListener('timeupdate', () => { const t = cues.find(x => video.currentTime >= x.s && video.currentTime < x.e)?.t ?? ''; cue.textContent = t; cue.hidden = !t }); core.onfatal = () => toast('เล่นตัวอย่างไม่ได้ ตรวจว่าอัปโหลดครบแล้ว');
  const group = (items: [string, string][], cur: string, f: (l: string) => void) => { const g = h('div', { class: 'bts' }, items.map(([id, n]) => b(n, x => { for (const y of g.children) y.setAttribute('aria-pressed', String(y === x.currentTarget)); f(id) }, 'btn alt sm', { 'aria-pressed': String(id === cur) }))); return g };
  const T = (k: string) => v.tracks.filter(t => t.kind === k).map(t => [t.lang, (k === 'audio' ? 'เสียง' : 'คำบรรยาย') + lang(t.lang)] as [string, string]);
  const d = sheet(`ตัวอย่างตอนที่ ${e.number}`, 'ปิดหน้าต่าง', h('div', { class: 'pv' }, video, cue), group(T('audio'), s.orig_lang, l => core.setLang(l)), T('subs').length ? group([['', 'ไม่แสดงคำบรรยาย'], ...T('subs')], '', async l => { cues = l ? await loadCues(`${base}/s-${l}.vtt`).catch(() => []) : [] }) : null);
  d.addEventListener('close', () => core.destroy()); void core.load(base + '/master.m3u8', s.orig_lang, 0).catch(() => core.onfatal());
}
let days = 30;
async function statsTab(): Promise<Node[]> {
  type R = { plays: number; completes: number; errors: number }; const x = await api<{ episodes: (R & { title_th: string; number: number })[]; languages: { lang: string; plays: number }[]; days: (R & { day: string })[] }>('GET', '/stats?days=' + days);
  const sum = (k: keyof R) => x.days.reduce((a, d) => a + d[k], 0), n = (v: number) => v.toLocaleString('th-TH'), pc = (a: number, z: number) => z ? Math.round(Math.min(1, a / z) * 100) + '%' : '-', top = Math.max(1, ...x.languages.map(l => l.plays));
  return [h('div', { class: 'head' }, h('h1', null, 'สถิติ'), h('div', { class: 'bts' }, [7, 30, 90].map(k => b(`${k} วัน`, () => { days = k; void draw() }, 'btn alt sm', { 'aria-pressed': String(days === k), 'data-k': 'd' + k })))),
    h('div', { class: 'nums' }, [['ยอดเล่น', n(sum('plays'))], ['ดูจบ', pc(sum('completes'), sum('plays'))], ['เล่นไม่สำเร็จ', n(sum('errors'))]].map(([a, v]) => h('div', null, h('b', null, v), a))),
    ...(x.episodes.length ? [h('h2', null, 'ภาษาเสียงที่เลือก'), ...x.languages.map(l => h('div', { class: 'lb' }, h('span', null, lang(l.lang)), h('i', { style: { width: l.plays / top * 100 + '%' } }), h('span', null, n(l.plays)))), h('h2', { style: { marginTop: '24px' } }, 'รายตอน'),
      h('div', { class: 'scr', tabindex: 0, role: 'group', 'aria-label': 'สถิติรายตอน' }, h('table', null, h('thead', null, h('tr', null, ['ตอน', 'ยอดเล่น', 'ดูจบ', 'ไม่สำเร็จ'].map(t => h('th', { scope: 'col' }, t)))), h('tbody', null, x.episodes.map(e => h('tr', null, h('td', null, `${e.title_th} ตอนที่ ${e.number}`), h('td', null, n(e.plays)), h('td', null, pc(e.completes, e.plays)), h('td', null, n(e.errors)))))))] : [h('p', { class: 'soft' }, 'ยังไม่มีการเล่นในช่วงนี้')])];
}
async function reportsTab(): Promise<Node[]> {
  const K: Record<string, string> = { playback: 'เล่นไม่ได้หรือกระตุก', audio: 'เสียงหรือคำพากย์ผิด', subtitles: 'คำบรรยายผิด', inappropriate: 'เนื้อหาไม่เหมาะสม', other: 'เรื่องอื่น' };
  const l = await api<{ id: number; kind: string; detail: string; lang: string; status: string; created_at: string; title_th: string; slug: string; number: number }[]>('GET', '/reports');
  return [h('h1', null, 'เรื่องที่แจ้ง'), ...(l.length ? l.map(r => h('article', { class: 'rep ' + r.status }, h('div', null, h('h2', null, K[r.kind] ?? r.kind), h('small', null, h('a', { href: `/w/${r.slug}/${r.number}` }, `${r.title_th} ตอนที่ ${r.number}`), ` · เสียง${lang(r.lang)} · ${new Date(r.created_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}`), r.detail && h('p', null, r.detail)), b(r.status === 'open' ? 'จัดการแล้ว' : 'เปิดเรื่องอีกครั้ง', act(() => api('PATCH', '/reports/' + r.id, { status: r.status === 'open' ? 'done' : 'open' }))))) : [h('p', { class: 'soft' }, 'ยังไม่มีเรื่องที่แจ้ง')])];
}
interface Plan { id: number; name_th: string; name_en: string; price: number; months: number; active: number }
interface Member { id: number; email: string; until: number; renews: number; card: boolean; member: boolean; at: number }
interface Pay { id: number; email: string | null; via: string; method: string; amount: number; months: number; status: string; note: string; paid_at: number; plan: string | null }
let find = '';
const baht = (v: number) => (v / 100).toLocaleString('th-TH', { minimumFractionDigits: v % 100 ? 2 : 0 }), day = (t: number) => new Date(t * 1000).toLocaleDateString('th-TH', { dateStyle: 'medium' });
async function membersTab(): Promise<Node[]> {
  const x = await api<{ pay: 'stripe' | 'test' | 'off'; plans: Plan[]; sum: { users: number; members: number; renews: number; income: number }; payments: Pay[]; members: Member[] }>('GET', '/members?q=' + encodeURIComponent(find)), n = (v: number) => v.toLocaleString('th-TH'), on = x.plans.filter(p => p.active);
  const plan = (p?: Plan) => form(p ? 'แก้แพ็กเกจ' : 'เพิ่มแพ็กเกจ', [h('div', { class: 'two' }, inp('ชื่อ (ไทย)', 'name_th', p?.name_th, { required: true, maxlength: 60 }), inp('ชื่อ (อังกฤษ)', 'name_en', p?.name_en, { required: true, maxlength: 60 })), h('div', { class: 'two' }, inp('ราคา (บาท)', 'price', p ? String(p.price / 100) : '', { type: 'number', min: 10, max: 100000, step: 0.01, required: true }), inp('ดูได้กี่เดือน', 'months', String(p?.months ?? 1), { type: 'number', min: 1, max: 12, step: 1, required: true })),
    h('p', { class: 'soft' }, p ? 'ราคาใหม่ใช้กับคนที่จ่ายหลังจากนี้ คนที่ต่ออายุด้วยบัตรอยู่แล้วยังจ่ายราคาเดิม' : 'แพ็กเกจใหม่ยังไม่เปิดขาย จนกว่าจะกดเปิดขาย')], f => api(p ? 'PATCH' : 'POST', '/plans' + (p ? '/' + p.id : ''), Object.fromEntries(f)));
  const sell = (p: Plan) => { const set = () => api('PATCH', '/plans/' + p.id, { active: !p.active }), last = p.active ? on.length === 1 : !on.length;
    ask(p.active ? 'ปิดขาย' : 'เปิดขาย', [p.active ? `จะไม่มีใครซื้อ “${p.name_th}” ได้อีก คนที่เป็นสมาชิกอยู่ยังใช้ได้ตามเดิม` : `ขาย “${p.name_th}” ราคา ${baht(p.price)} บาท ต่อ ${p.months} เดือน`, last && (p.active ? 'เมื่อไม่มีแพ็กเกจที่เปิดขาย ทุกตอนจะกลับมาดูฟรี' : 'ตอนที่เกินจำนวนตอนฟรีของแต่ละเรื่องจะล็อกทันที'), !p.active && x.pay === 'off' && 'ยังไม่ได้เชื่อมระบบรับเงิน ผู้ชมจะเห็นตอนที่ล็อกแต่ยังจ่ายไม่ได้'].filter(Boolean).join(' '), p.active ? 'ปิดขาย' : 'เปิดขาย', set, p.active ? 'ปิดขายแล้ว' : 'เปิดขายแล้ว') };
  const grant = (u: Member) => form('ให้สิทธิ์สมาชิก', [h('p', null, u.email), inp('เพิ่มกี่เดือน', 'months', '1', { type: 'number', min: 1, max: 12, step: 1, required: true }), inp('หมายเหตุ เช่น โอนตรง', 'note', '', { maxlength: 200 })], f => api('POST', `/members/${u.id}/grant`, Object.fromEntries(f)));
  const reset = async (u: Member) => { try { const { url } = await api<{ url: string }>('POST', `/members/${u.id}/reset`); sheet('ลิงก์ตั้งรหัสผ่านใหม่', 'ปิดหน้าต่าง', h('p', null, `ส่งให้ ${u.email} เท่านั้น ใช้ได้ครั้งเดียวภายใน 24 ชั่วโมง ใครมีลิงก์นี้เข้าบัญชีได้ จึงควรแน่ใจว่าคนที่ขอเป็นเจ้าของอีเมลจริง`), h('code', null, url), b('คัดลอกลิงก์', () => void navigator.clipboard.writeText(url).then(() => toast('คัดลอกแล้ว'), () => toast('คัดลอกไม่ได้ เลือกข้อความแล้วคัดลอกเอง')), 'btn')) } catch (e) { toast((e as Error).message) } };
  const how = (p: Pay) => p.via === 'staff' ? `ทีมงานให้ ${p.months} เดือน` : (p.method === 'card' ? 'บัตร' : 'PromptPay') + (p.via === 'test' ? ' (จำลอง)' : '');
  const table = (label: string, cols: string[], rows: Node[]) => h('div', { class: 'scr', tabindex: 0, role: 'group', 'aria-label': label }, h('table', { class: 'left' }, h('thead', null, h('tr', null, cols.map(t => h('th', { scope: 'col' }, t)))), h('tbody', null, rows)));
  const q = h('input', { type: 'search', name: 'q', value: find, placeholder: 'ค้นหาอีเมล', 'aria-label': 'ค้นหาอีเมล', 'data-k': 'find' });
  return [h('div', { class: 'head' }, h('h1', null, 'สมาชิก'), b('เพิ่มแพ็กเกจ', () => plan(), 'btn')),
    h('p', { class: 'note' }, { stripe: 'เชื่อมระบบรับเงิน Stripe แล้ว', test: 'โหมดจำลอง: กดจ่ายในเครื่องนี้ได้โดยไม่มีการเก็บเงินจริง ใส่กุญแจ Stripe เมื่อพร้อมรับเงิน วิธีอยู่ใน README', off: 'ยังไม่ได้เชื่อมระบบรับเงิน ผู้ชมยังจ่ายไม่ได้ วิธีเชื่อมอยู่ใน README' }[x.pay]),
    h('div', { class: 'nums' }, [['บัญชีทั้งหมด', n(x.sum.users)], ['เป็นสมาชิกอยู่', n(x.sum.members)], ['ต่ออายุอัตโนมัติ', n(x.sum.renews)], ['รับเงิน 30 วัน (บาท)', baht(x.sum.income)]].map(([a, v]) => h('div', null, h('b', null, v), a))),
    h('h2', null, 'แพ็กเกจ'), ...(on.length ? [] : [h('p', { class: 'soft' }, 'ยังไม่มีแพ็กเกจที่เปิดขาย ตอนนี้ทุกตอนดูฟรี')]),
    ...x.plans.map(p => h('article', { class: 'rep', 'data-plan': p.id }, h('div', null, h('b', null, p.name_th), ' ', h('span', { class: 'st ' + (p.active ? 'live' : 'review') }, p.active ? 'กำลังขาย' : 'ยังไม่ขาย'), h('br'), h('small', null, `${p.name_en} · ${baht(p.price)} บาท ต่อ ${p.months} เดือน`)), h('div', { class: 'bts' }, b(p.active ? 'ปิดขาย' : 'เปิดขาย', () => sell(p), p.active ? undefined : 'btn sm'), b('แก้แพ็กเกจ', () => plan(p))))),
    h('h2', { style: { marginTop: '28px' } }, 'รายชื่อ'), h('form', { class: 'find', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); find = q.value; void draw() } }, q, h('button', { class: 'btn alt sm', type: 'submit' }, 'ค้นหา')),
    x.members.length ? table('รายชื่อสมาชิก', ['อีเมล', 'สถานะ', 'สมัครเมื่อ', ''], x.members.map(u => h('tr', { 'data-mail': u.email }, h('td', null, u.email), h('td', null, u.member ? `ถึง ${day(u.until)}${u.renews ? ' ต่ออายุเอง' : ''}` : u.until ? `หมดเมื่อ ${day(u.until)}` : 'ยังไม่เป็นสมาชิก'), h('td', null, day(u.at)), h('td', null, h('div', { class: 'bts' }, b('ให้สิทธิ์', () => grant(u), undefined, { disabled: u.card, 'aria-label': `ให้สิทธิ์ ${u.email}` }), b('ลิงก์ตั้งรหัสใหม่', () => void reset(u), undefined, { 'aria-label': `ลิงก์ตั้งรหัสใหม่ ${u.email}` })))))) : h('p', { class: 'soft' }, find ? 'ไม่พบอีเมลนี้' : 'ยังไม่มีคนสมัคร'),
    h('h2', { style: { marginTop: '28px' } }, 'รายการล่าสุด'), x.payments.length ? table('รายการรับเงินล่าสุด', ['วันที่', 'อีเมล', 'รายการ', 'บาท', ''], x.payments.map(p => h('tr', { 'data-pay': p.id }, h('td', null, day(p.paid_at)), h('td', null, p.email ?? 'ลบบัญชีแล้ว'), h('td', null, how(p), p.plan && ` ${p.plan}`, p.note && h('small', null, h('br'), p.note)), h('td', null, p.amount ? baht(p.amount) : '-'), h('td', null, p.status === 'void' ? 'ยกเลิกแล้ว' : b('ยกเลิกสิทธิ์', () => ask('ยกเลิกสิทธิ์ของรายการนี้', 'วันหมดอายุจะคำนวณใหม่โดยไม่นับรายการนี้ ปุ่มนี้ไม่ได้คืนเงิน ถ้าต้องคืนเงินให้ทำใน Stripe', 'ยกเลิกสิทธิ์', () => api('POST', `/payments/${p.id}/void`), 'ยกเลิกแล้ว'), undefined, { 'aria-label': `ยกเลิกสิทธิ์ ${p.email ?? ''} ${day(p.paid_at)}` }))))) : h('p', { class: 'soft' }, 'ยังไม่มีรายการ')];
}
function langsTab(): Node[] {
  return [h('div', { class: 'head' }, h('h1', null, 'ภาษา'), b('เพิ่มภาษา', () => form('เพิ่มภาษา', [inp('รหัสภาษา เช่น ja', 'code', '', { required: true, pattern: '[a-z]{2,3}(-[a-z]{2,4})?' }), inp('ชื่อภาษาไทย', 'name_th', '', { required: true }), inp('ชื่อภาษาอังกฤษ', 'name_en', '', { required: true }), inp('ชื่อที่เจ้าของภาษาใช้', 'native', '', { required: true })], f => api('POST', '/languages', Object.fromEntries(f))), 'btn')),
    h('p', { class: 'soft' }, 'เพิ่มแล้วใช้กับเสียงและคำบรรยายของทุกเรื่องได้'), h('div', { class: 'scr' }, h('table', null, h('thead', null, h('tr', null, ['ภาษา', 'ชื่อในภาษานั้น', 'รหัส'].map(t => h('th', { scope: 'col' }, t)))), h('tbody', null, D.languages.map(l => h('tr', null, h('td', null, l.name_th), h('td', null, l.native), h('td', null, l.code))))))];
}
load().catch(e => root.replaceChildren(h('main', { class: 'adm' }, h('h1', null, 'เปิดหน้าทีมงานไม่ได้'), h('p', null, (e as Error).message))));
