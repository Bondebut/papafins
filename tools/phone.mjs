// เปิดเว็บให้มือถือที่ต่อ Wi-Fi เดียวกันดูได้ หน้าทีมงานและเครื่องมือดูข้อมูลปิดทั้งหมดในโหมดนี้
// ใช้: npm run dev:phone ถ้าเลือกที่อยู่ผิดการ์ดเครือข่าย ให้ตั้ง PHONE_IP เอง
import { execFile, spawn } from 'node:child_process'; import { createSocket } from 'node:dgram'; import { createServer, request } from 'node:http';
const PORT = 8787, up = u => fetch(u + '/healthz', { signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false), stop = m => { console.error(m); process.exit(1) };
if (await up(`http://localhost:${PORT}`)) stop('เว็บเปิดอยู่แล้วในอีกหน้าต่าง ปิดหน้าต่างนั้นก่อนแล้วลองใหม่');
// ถามระบบว่าใช้ที่อยู่ไหนออกเครือข่าย คำสั่งนี้ไม่ได้ส่งข้อมูลออกไป
const ip = process.env.PHONE_IP || await new Promise(ok => { const s = createSocket('udp4'); s.once('error', () => ok('')); s.connect(53, '1.1.1.1', () => { ok(s.address().address); s.close() }) });
if (!ip) stop('เครื่องนี้ยังไม่ได้ต่อเครือข่าย ต่อ Wi-Fi หรือสาย LAN ก่อน');
const url = `http://${ip}:${PORT}`, dev = spawn(process.execPath, ['--env-file=local.env', 'node_modules/wrangler/bin/wrangler.js', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--var', 'DEV_ADMIN_EMAIL:'], { stdio: 'inherit', env: { ...process.env, X_LOCAL_EXPLORER: 'false' } });
dev.on('exit', c => process.exit(c ?? 0)); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => dev.kill(s));
for (let i = 0; i < 300 && !await up(`http://127.0.0.1:${PORT}`); i++) await new Promise(r => setTimeout(r, 1000));
// ตัวเว็บฟังเฉพาะในเครื่อง มือถือเข้าผ่านทางนี้ซึ่งส่งต่อเฉพาะหน้าผู้ชม และไม่เชื่อ Host จากภายนอก เพราะ wrangler ใช้ Host ตัดสินว่าใครเข้าเครื่องมือภายในได้
const deny = (res, code) => { if (!res.headersSent) res.writeHead(code); res.end() }, gate = createServer((req, res) => {
  let u; try { u = new URL(req.url, url); if (/^\/(admin|cdn-cgi)(\/|$)/i.test(decodeURIComponent(u.pathname.replace(/%(?![\da-f]{2})/gi, '%25')).replace(/\/{2,}/g, '/'))) return deny(res, 403) } catch { return deny(res, 400) }
  const to = request({ host: '127.0.0.1', port: PORT, method: req.method, path: u.pathname + u.search, headers: { ...req.headers, host: `${ip}:${PORT}` } }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res) });
  to.on('error', () => deny(res, 502)); res.on('close', () => to.destroy()); req.pipe(to);
});
gate.on('error', e => { dev.kill(); stop(`เปิดให้มือถือไม่ได้: ${e.message}`) }); await new Promise(ok => gate.listen(PORT, ip, ok));
console.log(`\nเปิดบนมือถือที่ต่อ Wi-Fi เดียวกัน: ${url}\n`); if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '', url]);
