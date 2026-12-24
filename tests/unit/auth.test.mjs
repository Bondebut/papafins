// ทดสอบการตรวจ JWT ของ Access ด้วยกุญแจที่สร้างขึ้นเอง
import { build } from 'esbuild'; import test from 'node:test'; import assert from 'node:assert/strict';
const src = (await build({ entryPoints: ['src/auth.ts'], bundle: true, format: 'esm', write: false })).outputFiles[0].text, { requireStaff } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));
const D = 'team.cloudflareaccess.com', env = { ACCESS_TEAM_DOMAIN: D, ACCESS_AUD: 'aud1', ADMIN_EMAILS: 'Bon@x.co, b@x.co', ADMIN_SERVICE_TOKENS: 'up.access' };
const gen = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']), good = await gen(), bad = await gen();
globalThis.fetch = async () => Response.json({ keys: [{ ...await crypto.subtle.exportKey('jwk', good.publicKey), kid: 'k1' }] });
const e = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url'), now = Math.floor(Date.now() / 1000), base = { iss: 'https://' + D, aud: ['aud1'], exp: now + 60, email: 'bon@x.co' };
const jwt = async (c, k = good, h = { alg: 'RS256', kid: 'k1' }) => { const s = `${e(h)}.${e(c)}`; return `${s}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k.privateKey, Buffer.from(s))).toString('base64url')}` };
const call = (t, en = env, host = 'papafins.example') => requireStaff(new Request(`https://${host}/admin`, { headers: t ? { 'cf-access-jwt-assertion': t } : {} }), en), no = p => assert.rejects(p, x => x.status === 403);
test('อีเมลที่อนุญาตและเครื่องมืออัปโหลดเข้าได้', async () => { assert.equal(await call(await jwt(base)), 'bon@x.co'); assert.equal(await call(await jwt({ ...base, email: undefined, common_name: 'up.access' })), 'uploader') });
test('ปฏิเสธทุกกรณีที่ไม่ถูกต้อง', async () => {
  await no(call()); await no(call('x.y.z')); await no(call(await jwt(base, bad))); await no(call(await jwt(base, good, { alg: 'none', kid: 'k1' }))); await no(call(await jwt(base, good, { alg: 'RS256', kid: 'k2' })));
  for (const c of [{ exp: now - 5 }, { exp: undefined }, { aud: ['other'] }, { iss: 'https://evil.cloudflareaccess.com' }, { email: 'z@x.co' }, { email: undefined }, { nbf: now + 600 }]) await no(call(await jwt({ ...base, ...c })));
  const t = await jwt(base); await no(call(t.replace(/\.[^.]+\./, `.${e({ ...base, email: 'b@x.co' })}.`)));
});
test('ยังไม่ตั้งค่า Access แล้วต้องปิด และทางลัดใช้ได้เฉพาะ localhost', async () => { await no(call(await jwt(base), { ...env, ACCESS_AUD: '' })); await no(call(undefined, { DEV_ADMIN_EMAIL: 'd@x.co' })); assert.equal(await call(undefined, { DEV_ADMIN_EMAIL: 'd@x.co' }, 'localhost'), 'd@x.co') });
