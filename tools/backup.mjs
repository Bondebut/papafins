// สำรองฐานข้อมูลเป็นไฟล์ SQL: npm run backup (ระบบจริง) หรือ npm run backup -- --local
import { execFileSync } from 'node:child_process'; import { mkdirSync } from 'node:fs';
mkdirSync('backups', { recursive: true }); const local = process.argv.includes('--local'), f = `backups/${local ? 'local' : 'remote'}-${new Date().toISOString().replace(/[:.]/g, '-')}.sql`;
execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'd1', 'export', 'DB', local ? '--local' : '--remote', '--output', f], { stdio: ['ignore', 'ignore', 'inherit'] }); console.log(f);
