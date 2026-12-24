import type Hls from 'hls.js';
// ตัวเล่น HLS ใช้ร่วมกันระหว่างหน้าผู้ชมและหน้าตรวจของทีมงาน
let lib: Promise<typeof Hls> | undefined;
export const loadHls = () => lib ??= import('hls.js').then(m => m.default).catch(e => { lib = undefined; throw e });
interface NativeTrack { language: string; enabled: boolean }
export class HlsPlayer {
  private hls?: Hls; private job = 0; private lang = ''; private tries = 0; private recovered = false;
  onfatal: () => void = () => {};
  constructor(readonly video: HTMLVideoElement) { video.addEventListener('error', () => { if (!this.hls && video.getAttribute('src')) this.onfatal() }) }
  async load(url: string, lang: string, start: number) {
    const my = ++this.job; this.lang = lang; this.tries = 0; this.recovered = false; this.drop();
    const H = await loadHls(); if (my !== this.job) return;
    // iPhone รุ่นใหม่รองรับ ManagedMediaSource จึงใช้ hls.js ได้ และเลี่ยงบั๊กสลับเสียงของตัวเล่นในเครื่อง
    if (H.isSupported()) {
      const hls = this.hls = new H({ startPosition: start || -1, maxBufferLength: 20, backBufferLength: 20, capLevelToPlayerSize: true, startLevel: 0, testBandwidth: false, audioPreference: { lang }, renderTextTracksNatively: false });
      hls.on(H.Events.MANIFEST_PARSED, () => { this.pick() });
      hls.on(H.Events.AUDIO_TRACKS_UPDATED, () => this.pick());
      hls.on(H.Events.ERROR, (_e, d) => {
        if (!d.fatal || hls !== this.hls) return;
        if (d.type === H.ErrorTypes.NETWORK_ERROR && d.details !== H.ErrorDetails.MANIFEST_LOAD_ERROR && this.tries++ < 3) setTimeout(() => hls === this.hls && hls.startLoad(), 800 * this.tries);
        else if (d.type === H.ErrorTypes.MEDIA_ERROR && !this.recovered) { this.recovered = true; hls.recoverMediaError() }
        else this.onfatal();
      });
      hls.loadSource(url); hls.attachMedia(this.video);
    } else {
      this.video.src = url; this.video.addEventListener('loadedmetadata', () => { if (my === this.job) { if (start) this.video.currentTime = start; this.pick() } }, { once: true });
    }
  }
  setLang(l: string) { this.lang = l; this.pick() }
  get audioLang(): string | undefined { if (this.hls) return this.hls.audioTracks[this.hls.audioTrack]?.lang; return [...this.native()].find(t => t.enabled)?.language }
  private native(): NativeTrack[] { return Array.from((this.video as unknown as { audioTracks?: ArrayLike<NativeTrack> }).audioTracks ?? []) }
  private pick() {
    if (this.hls) { const i = this.hls.audioTracks.findIndex(t => t.lang === this.lang); if (i >= 0 && i !== this.hls.audioTrack) { this.hls.config.audioPreference = { lang: this.lang }; this.hls.audioTrack = i } return }
    const t = this.native(); if (t.some(x => x.language === this.lang)) for (const x of t) x.enabled = x.language === this.lang;
  }
  private drop() { this.hls?.destroy(); this.hls = undefined; if (this.video.getAttribute('src')) { this.video.removeAttribute('src'); this.video.load() } }
  destroy() { this.job++; this.drop() }
}
export interface Cue { s: number; e: number; t: string }
export async function loadCues(url: string): Promise<Cue[]> {
  const r = await fetch(url); if (!r.ok) throw Error(String(r.status));
  const sec = (x: string) => x.split(':').reduce((a, b) => a * 60 + Number(b), 0);
  return (await r.text()).replace(/\r/g, '').split(/\n\n+/).flatMap(b => { const m = b.match(/([\d:.]+) --> ([\d:.]+)[^\n]*\n([\s\S]+)/); return m ? [{ s: sec(m[1]!), e: sec(m[2]!), t: m[3]!.replace(/<[^>]*>/g, '').trim() }] : [] });
}
