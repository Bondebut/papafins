import test from 'node:test'; import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process'; import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
// Wan 2.2 5B ให้ภาพ 704x1280 ต้องไม่ถูกลดเหลือ 480 อย่างเดียว
test('วิดีโอกว้าง 704 ได้ทั้ง 480 และ 704', () => {
  const d = mkdtempSync(join(tmpdir(), 'prep-')), v = join(d, 'v.mp4'), a = join(d, 'a.wav'), out = join(d, 'out');
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=704x1280:r=24:d=6', '-pix_fmt', 'yuv420p', v]); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=300:d=5', a]);
    execFileSync(process.execPath, ['tools/prepare.mjs', '--dry-run', '--video', v, '--audio', 'en=' + a, '--out', out], { stdio: 'ignore' });
    const r = JSON.parse(readFileSync(join(out, 'episode.json'), 'utf8')).renditions; assert.deepEqual(r.map(x => [x.name, x.width, x.height]), [['v480', 480, 872], ['v704', 704, 1280]]);
    for (const x of ['v704', 'a-en']) for (const f of ['init.mp4', 'index.m3u8', 's0.m4s']) assert.ok(existsSync(join(out, x, f)), x + '/' + f);
  } finally { rmSync(d, { recursive: true, force: true }) }
});
