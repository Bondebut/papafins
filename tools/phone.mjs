// เปิดเว็บให้มือถือที่ต่อ Wi-Fi เดียวกันดูได้ หน้าทีมงานและเครื่องมือดูข้อมูลปิดทั้งหมดในโหมดนี้
// ใช้: npm run dev:phone
import { execFile, spawn } from 'node:child_process'; import { createSocket } from 'node:dgram';
const PORT = 8787, up = u => fetch(u + '/healthz', { signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false), stop = m => { console.error(m); process.exit(1) };
if (await up(`http://localhost:${PORT}`)) stop('เว็บเปิดอยู่แล้วในอีกหน้าต่าง ปิดหน้าต่างนั้นก่อนแล้วลองใหม่');
// ถามระบบว่าใช้ที่อยู่ไหนออกเครือข่าย คำสั่งนี้ไม่ได้ส่งข้อมูลออกไป
const ip = await new Promise(ok => { const s = createSocket('udp4'); s.once('error', () => ok('')); s.connect(53, '1.1.1.1', () => { ok(s.address().address); s.close() }) });
if (!ip) stop('เครื่องนี้ยังไม่ได้ต่อเครือข่าย ต่อ Wi-Fi หรือสาย LAN ก่อน');
const url = `http://${ip}:${PORT}`, dev = spawn(process.execPath, ['--env-file=local.env', 'node_modules/wrangler/bin/wrangler.js', 'dev', '--port', String(PORT), '--ip', '0.0.0.0', '--var', 'DEV_ADMIN_EMAIL:'], { stdio: 'inherit', env: { ...process.env, X_LOCAL_EXPLORER: 'false' } });
dev.on('exit', c => process.exit(c ?? 0)); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => dev.kill(s));
for (let i = 0; i < 300 && !await up(url); i++) await new Promise(r => setTimeout(r, 1000));
console.log(`\nเปิดบนมือถือที่ต่อ Wi-Fi เดียวกัน: ${url}\n`); if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '', url]);
