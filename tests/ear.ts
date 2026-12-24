// ฟังเสียงที่ออกลำโพงจำลองของเครื่อง ใช้กับ WebKit ที่อ่านเสียงผ่าน Web Audio ไม่ได้
import { type ChildProcess, execFileSync, spawn } from 'node:child_process'; import type { Page } from '@playwright/test';
export const SINK = 'papafins_test', N = 4096, RATE = 48000;
export function startAudio(): boolean {
  const q = (c: string, ...a: string[]) => execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try { try { q('pactl', 'info') } catch { q('pulseaudio', '--daemonize=yes', '--exit-idle-time=-1', '-n', '-L', 'module-null-sink sink_name=papafins_default rate=48000', '-L', 'module-native-protocol-unix') }
    if (!q('pactl', 'list', 'short', 'sinks').includes(SINK)) q('pactl', 'load-module', 'module-null-sink', 'sink_name=' + SINK, 'rate=48000'); return true } catch { return false }
}
const power = (x: Float64Array, f: number) => { let re = 0, im = 0; const w = 2 * Math.PI * f / RATE; for (let i = 0; i < N; i++) { re += x[i]! * Math.cos(w * i); im -= x[i]! * Math.sin(w * i) } return Math.hypot(re, im) };
const peak = (x: Float64Array, lo: number, hi: number) => { let f = lo, p = 0; for (let k = lo; k <= hi; k += 11.7) { const v = power(x, k); if (v > p) { p = v; f = k } } for (let k = f - 12; k <= f + 12; k += 2) { const v = power(x, k); if (v > p) { p = v; f = k } } return { f, p } };
export class Ear {
  private buf = Buffer.alloc(N * 2); private rec: ChildProcess;
  constructor() { this.rec = spawn('parec', ['-d', SINK + '.monitor', '--raw', '--format=s16le', '--channels=1', '--rate=48000', '--latency-msec=10']); this.rec.stdout!.on('data', d => { this.buf = Buffer.concat([this.buf, d]).subarray(-N * 2) }) }
  async hear(page: Page) {
    const off: number[] = []; let lang = '';
    for (let i = 0; i < 5; i++) { const t = await page.evaluate(() => document.querySelector('video')!.currentTime), b = Buffer.from(this.buf), x = Float64Array.from({ length: N }, (_, i) => b.readInt16LE(i * 2) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N))), en = peak(x, 280, 320).p, th = peak(x, 580, 620).p; lang = Math.max(en, th) < 1e5 ? '' : en > th ? 'en' : 'th'; off.push((peak(x, 950, 5000).f - 1000) / 150 + N / RATE / 2 - t); await new Promise(r => setTimeout(r, 40)) }
    return { lang, off: off.sort((a, b) => a - b)[2]! };
  }
  stop() { this.rec.kill() }
}
