import { h, sheet } from './dom';
import { type Key, t, ui } from './i18n';
import { type Account, ApiError, call, checkMe, getNext, me } from './me';
import { choice } from './parts';
import { go, link, toast } from './app';
// หน้าบัญชี หน้าสมัครสมาชิก หน้าตั้งรหัสผ่านใหม่ และหน้าจำลองการจ่ายในเครื่องนักพัฒนา
type Kids = Parameters<typeof h>[2][];
interface Plans { pay: 'stripe' | 'test' | 'off'; plans: { id: number; th: string; en: string; price: number; months: number }[] }
const CODES = ['email', 'weak', 'taken', 'login', 'busy', 'old', 'link', 'auth', 'sub', 'closed', 'plan', 'pay', 'nosub', 'net'];
const why = (e: unknown) => { const c = e instanceof ApiError ? e.code : ''; return t((CODES.includes(c) ? 'e_' + c : 'e_fail') as Key) };
const day = (s: number) => new Date(s * 1000).toLocaleDateString(ui === 'th' ? 'th-TH' : 'en-GB', { dateStyle: 'long' }).replace(/ /g, '\u00a0');
const money = (v: number) => { const n = (v / 100).toLocaleString('en-US', { minimumFractionDigits: v % 100 ? 2 : 0, maximumFractionDigits: 2 }); return ui === 'th' ? `${n} บาท` : `฿${n}` };
const span = (n: number) => ui === 'th' ? `${n} เดือน` : n === 1 ? 'month' : `${n} months`;
const later = (from: number, n: number) => { const d = new Date(from * 1000), k = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(k, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.getTime() / 1000 };
const run = (f: () => Promise<unknown>) => async (e: Event) => { const b = e.currentTarget as HTMLButtonElement; b.disabled = true; try { await f() } catch (x) { toast(why(x)) } b.disabled = false };

function form(label: string, fields: Node[], send: (v: Record<string, string>) => Promise<unknown>, cls = 'btn') {
  const err = h('p', { class: 'err', role: 'alert' }), ok = h('button', { class: cls, type: 'submit' }, label);
  const f = h('form', { class: 'mform', onsubmit: async (e: Event) => { e.preventDefault(); ok.disabled = true; err.textContent = ''; try { await send(Object.fromEntries(new FormData(f)) as Record<string, string>) } catch (x) { err.textContent = why(x) } ok.disabled = false } }, fields, err, ok); return f;
}
const mail = () => h('label', null, t('email'), h('input', { name: 'email', type: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, maxlength: 254 }));
function pass(label: Key, name: string, isNew = false) {
  const i = h('input', { name, type: 'password', autocomplete: isNew ? 'new-password' : 'current-password', required: true, minlength: isNew ? 8 : null, maxlength: 200, 'aria-describedby': isNew ? name + '-tip' : null });
  const eye = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { const on = i.type === 'password'; i.type = on ? 'text' : 'password'; eye.setAttribute('aria-pressed', String(on)) } }, t('showPass'));
  return h('div', { class: 'pass' }, h('label', null, t(label), i), eye, isNew && h('small', { id: name + '-tip' }, t('passTip')));
}
export const poster = (cover: string | undefined, ...kids: Kids) => h('section', { class: 'hero duo' }, h('div', { class: 'pic', style: { backgroundImage: cover ? `url(${cover})` : '' } }, cover && h('img', { src: cover, alt: '', width: 720, height: 1080 })), h('div', { class: 'text' }, kids));

let side: 'login' | 'signup' = 'signup';
function entry(cover: string | undefined, show: (...k: Kids) => void) {
  const to = new URLSearchParams(location.search).get('to') === 'join' ? '/join' : '', box = h('div'), done = () => go(to || getNext() || '/me', true);
  const draw = () => { const up = side === 'signup'; box.replaceChildren(form(t(side), [mail(), pass('pass', 'pass', up), ...(up ? [h('p', { class: 'soft' }, t('agree'), ' ', link('/terms', {}, t('terms')), ' ', t('and'), ' ', link('/privacy', {}, t('privacy')))] : [])], async v => { await call(side, v); done() }), up ? '' : h('p', { class: 'soft' }, t('forgot'))) };
  draw(); show(poster(cover, h('h1', null, t('account')), h('p', { class: 'hook' }, t(to ? 'needAcc' : 'accTip')), choice(t('account'), [{ id: 'signup', label: t('signup') }, { id: 'login', label: t('login') }], () => side, x => { side = x as typeof side; draw() }), box));
}
export async function accountPage(cover: string | undefined, show: (...k: Kids) => void, alive: () => boolean, again: () => void) {
  const q = new URLSearchParams(location.search); if (q.has('login')) side = 'login'; if (q.get('to') === 'join') side = 'signup';
  if (!me.in) return entry(cover, show);
  const a = await checkMe(), next = getNext(); if (!alive()) return; if (!a.in) return entry(cover, show);
  const back = q.has('paid'), late = a.renews && a.until! * 1000 < Date.now();
  if (back) { history.replaceState(history.state, '', '/me'); toast(t(a.member ? 'paidOk' : 'paidWait')) }
  const renew = (on: boolean) => run(async () => { await call('me/renew', { on }); toast(t(on ? 'resumed' : 'stopped')); again() });
  const acts = [a.member && next ? link(next, { class: 'btn' }, t('watchNext')) : null, !a.card && link('/join', { class: a.member ? 'btn alt' : 'btn' }, t(a.member ? 'extend' : 'join')),
    a.card && h('button', { class: 'btn alt', onclick: renew(!a.renews) }, t(a.renews ? 'stopRenew' : 'resume')), a.card && a.real && h('button', { class: 'btn alt', onclick: run(async () => { location.href = (await call<{ url: string }>('me/card', {})).url }) }, t('changeCard'))];
  const changePass = () => { const d = sheet(t('changePass'), t('close'), form(t('save'), [pass('oldPass', 'old'), pass('newPass', 'pass', true)], async v => { await call('me/password', v); d.close(); toast(t('passDone')) })) };
  const remove = () => { const d = sheet(t('delAcc'), t('close'), h('p', null, t('delTip')), form(t('delAcc'), [pass('pass', 'pass')], async v => { await call('me/delete', v); d.close(); go('/', true); toast(t('delDone')) })) };
  show(h('div', { class: 'page acc' }, h('h1', null, t('account')), h('section', { class: 'card2 state' }, h('h2', null, a.member ? late ? t('renewing') : t('until', { d: day(a.until!) }) : a.until ? t('ended', { d: day(a.until) }) : t('notYet')),
    h('p', { class: 'soft' }, a.wait ? t('slowPay') : a.member ? late ? t('lateTip') : t(a.renews ? 'renewsOn' : 'renewsOff') : t('joinTip')), h('div', { class: 'acts' }, acts)),
    a.paid!.length > 0 && h('section', { class: 'card2' }, h('h2', null, t('history')), h('ul', { class: 'bill' }, a.paid!.map(p => h('li', null, h('span', null, p.via === 'staff' ? `${t('byStaff')} ${ui === 'en' && p.months === 1 ? '1 month' : span(p.months)}` : (ui === 'th' ? p.th : p.en) ?? t('join'), h('small', null, `${day(p.at)}${p.via === 'staff' ? '' : ' ' + t(p.method === 'card' ? 'card' : 'scan')}`)), h('b', null, p.amount ? money(p.amount) : ''))))),
    h('section', { class: 'card2' }, h('h2', null, t('settings')), h('p', { class: 'mailto' }, a.email), h('div', { class: 'also' }, h('button', { onclick: changePass }, t('changePass')), h('button', { onclick: run(async () => { await call('logout', {}); toast(t('loggedOut')); again() }) }, t('logout')), h('button', { onclick: remove }, t('delAcc')))))); 
}

let plan = 0, method = 'promptpay';
export async function joinPage(cover: string | undefined, show: (...k: Kids) => void, alive: () => boolean) {
  const [P, a] = await Promise.all([call<Plans>('plans'), me.in ? checkMe() : ({ in: false, member: false } as Account)]); if (!alive()) return;
  if (!P.plans.length) return show(poster(cover, h('h1', null, t('allFree')), h('p', { class: 'hook' }, t('allFreeTip')), h('div', { class: 'acts' }, link('/', { class: 'btn' }, t('browse')))));
  if (a.card) return show(poster(cover, h('h1', null, t('already')), h('p', { class: 'hook' }, t('until', { d: day(a.until!) })), h('div', { class: 'acts' }, link('/me', { class: 'btn' }, t('account')))));
  if (!P.plans.some(p => p.id === plan)) plan = P.plans[0]!.id;
  const pick = () => P.plans.find(p => p.id === plan)!, sum = h('p', { class: 'sum', 'aria-live': 'polite' }), pay = h('button', { class: 'btn' }), left = a.until! * 1000 > Date.now() ? a.until! : 0;
  const paint = () => { const p = pick(), m = money(p.price), k = span(p.months); pay.textContent = t(a.in ? 'payNow' : 'accFirst', { p: m });
    sum.textContent = method === 'promptpay' ? t('sumScan', { d: day(later(left || Date.now() / 1000, p.months)) }) : left ? t('sumLater', { d: day(left), p: m, m: k }) : t('sumCard', { p: m, m: k }) };
  pay.addEventListener('click', run(async () => { if (!me.in) return go('/me?to=join'); const { url } = await call<{ url: string }>('pay', { plan, method, hl: ui }).catch(e => { if (e instanceof ApiError && e.code === 'auth') { me.in = me.member = false; go('/me?to=join') } throw e }); url.startsWith('/') ? go(url) : location.assign(url) }));
  const opts = (label: string, items: { id: string; label: string; note?: string }[], cur: () => string, f: (id: string) => void, cls = 'opts') => h('div', { class: cls }, h('h2', null, label), choice(label, items, cur, x => { f(x); paint() }));
  paint(); show(poster(cover, h('h1', null, t('join')), h('p', { class: 'hook' }, t('joinTip')), P.pay === 'test' && h('p', { class: 'warn' }, t('testNote')),
    opts(t('pickPlan'), P.plans.map(p => ({ id: String(p.id), label: p[ui], note: money(p.price) + (p.months > 1 ? `${ui === 'th' ? '' : ','} ${t('perMonth', { p: money(Math.round(p.price / p.months)) })}` : '') })), () => String(plan), x => { plan = +x }, 'opts plans'),
    P.pay === 'off' ? h('p', { class: 'warn' }, t('e_closed')) : [opts(t('pickPay'), [{ id: 'promptpay', label: t('scan'), note: t('scanTip') }, { id: 'card', label: t('cardLong'), note: t('cardTip') }], () => method, x => { method = x }), sum, h('div', { class: 'acts' }, pay), P.pay === 'stripe' && h('p', { class: 'soft' }, t('byStripe'))]));
}
export function payPage(cover: string | undefined, show: (...k: Kids) => void) {
  const ref = new URLSearchParams(location.search).get('ref');
  show(poster(cover, h('h1', null, t('fakePay')), h('p', { class: 'hook' }, t('testNote')), h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: run(async () => { await call('pay/test', { ref }); go('/me?paid=1', true) }) }, t('fakeYes')), link('/join', { class: 'btn alt' }, t('cancel')))));
}
export function resetPage(cover: string | undefined, show: (...k: Kids) => void) {
  const token = location.hash.slice(1); // โทเค็นอยู่หลัง # จึงไม่ถูกส่งไปในบันทึกของเซิร์ฟเวอร์
  show(poster(cover, h('h1', null, t('resetPass')), form(t('save'), [pass('newPass', 'pass', true)], async v => { await call('reset', { token, pass: v.pass }); go('/me', true); toast(t('passDone')) })));
}
