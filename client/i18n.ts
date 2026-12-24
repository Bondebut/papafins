import { get, set } from './store';
const D = {
  home: ['หน้าแรก', 'Home'], search: ['ค้นหา', 'Search'], saved: ['รายการโปรด', 'My list'], watch: ['ดูเลย', 'Watch now'], cont: ['ดูต่อ', 'Continue watching'], isNew: ['มาใหม่', 'New'], genres: ['หมวดหมู่', 'Categories'],
  eps: ['{n} ตอน', '{n} episodes'], ep: ['ตอนที่ {n}', 'Episode {n}'], contEp: ['ดูต่อ ตอนที่ {n}', 'Continue episode {n}'], startEp: ['ดูตอนที่ {n}', 'Watch episode {n}'],
  save: ['บันทึก', 'Save'], unsave: ['บันทึกแล้ว', 'Saved'], share: ['แชร์', 'Share'], copied: ['คัดลอกลิงก์แล้ว', 'Link copied'], copyThis: ['คัดลอกลิงก์นี้', 'Copy this link'],
  audio: ['ภาษาเสียง', 'Audio'], subs: ['คำบรรยาย', 'Subtitles'], off: ['ปิด', 'Off'], orig: ['ต้นฉบับ', 'Original'], audioIn: ['เสียง {l}', '{l} audio'], subsIn: ['คำบรรยาย {l}', '{l} subtitles'],
  noAudio: ['ตอนนี้ยังไม่มีเสียง{w} กำลังเล่นเสียงต้นฉบับ ({o})', 'No {w} audio for this episode yet. Playing the original ({o}).'],
  ai: ['สร้างด้วย AI', 'Made with AI'], notAi: ['ภาพตัวอย่าง', 'Sample art'], warning: ['คำเตือนเนื้อหา', 'Content warning'],
  report: ['แจ้งปัญหา', 'Report'], rKind: ['เกิดอะไรขึ้น', 'What went wrong?'], rPlayback: ['เล่นไม่ได้หรือกระตุก', 'It will not play or it stutters'], rAudio: ['เสียงหรือคำพากย์ผิด', 'Audio or dubbing is wrong'], rSubtitles: ['คำบรรยายผิด', 'Subtitles are wrong'], rInappropriate: ['เนื้อหาไม่เหมาะสม', 'Inappropriate content'], rOther: ['เรื่องอื่น', 'Something else'],
  rDetail: ['รายละเอียด (ไม่บังคับ)', 'Details (optional)'], rNote: ['อย่าใส่ข้อมูลส่วนตัว เราไม่ได้เก็บว่าใครเป็นผู้แจ้ง', 'Leave out personal information. We do not record who sent this.'], send: ['ส่งเรื่อง', 'Send report'], sent: ['ส่งเรื่องแล้ว ทีมงานจะตรวจสอบ', 'Report sent. Our team will look into it.'], fail: ['ส่งไม่สำเร็จ ลองใหม่อีกครั้ง', 'Could not send. Try again.'],
  allGenres: ['ทั้งหมด', 'All'], searchHint: ['ชื่อเรื่องหรือหมวดหมู่', 'Title or genre'], none: ['ไม่พบเรื่องที่ตรงกับ “{q}”', 'Nothing matches “{q}”'], noneTip: ['ลองคำที่สั้นลง หรือเลือกหมวดหมู่', 'Try a shorter word or pick a genre.'],
  savedEmpty: ['ยังไม่มีเรื่องที่บันทึก', 'Nothing saved yet'], savedTip: ['กดบันทึกในหน้าซีรีย์ แล้วเรื่องจะมาอยู่ที่นี่', 'Save a series and it will show up here.'], browse: ['เลือกเรื่องดู', 'Browse series'], empty: ['ยังไม่มีซีรีย์ กลับมาใหม่เร็ว ๆ นี้', 'No series yet. Check back soon.'],
  loadFail: ['เล่นตอนนี้ไม่ได้', 'This episode will not play'], loadTip: ['ตรวจอินเทอร์เน็ตแล้วลองใหม่', 'Check your connection and try again.'], retry: ['ลองใหม่', 'Try again'], toList: ['ดูรายการตอน', 'See all episodes'], done: ['จบตอนล่าสุดแล้ว', 'You are all caught up'], again: ['ดูอีกครั้ง', 'Watch again'], others: ['ดูเรื่องอื่น', 'Find another series'],
  play: ['เล่น', 'Play'], pause: ['หยุด', 'Pause'], back: ['กลับ', 'Back'], next: ['ตอนถัดไป', 'Next episode'], prev: ['ตอนก่อนหน้า', 'Previous episode'], seek: ['ตำแหน่งในตอน', 'Position'], close: ['ปิดหน้าต่าง', 'Close'], epList: ['รายการตอน', 'Episodes'],
  epGone: ['ตอนนี้ถูกถอนออกแล้ว เลือกตอนอื่นได้ที่นี่', 'That episode was removed. Pick another one here.'], notFound: ['ไม่พบหน้านี้', 'Page not found'], notFoundTip: ['เรื่องนี้อาจถูกถอนออกแล้ว', 'This series may have been removed.'], offline: ['ไม่ได้เชื่อมต่ออินเทอร์เน็ต', 'You are offline'],
  install: ['ติดตั้งบนหน้าจอ', 'Add to home screen'], installIos: ['แตะปุ่มแชร์ของ Safari แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”', 'Tap Share in Safari, then “Add to Home Screen”.'], terms: ['ข้อกำหนด', 'Terms'], privacy: ['ความเป็นส่วนตัว', 'Privacy'], switchTo: ['English', 'ไทย'], uiLang: ['ภาษาของหน้าจอ', 'Screen language'],
  listen: ['ฟังเสียง', 'Listen in'], langs: ['เสียงและคำบรรยาย', 'Audio and subtitles'], voice: ['เสียง', 'Audio'], allEps: ['ทุกตอน', 'All episodes'], details: ['รายละเอียดเรื่อง', 'About this series'], nowOn: ['กำลังเล่น', 'Playing'], upNext: ['ตอนถัดไป: {x}', 'Up next: {x}'], epOf: ['ตอน {n}/{m}', 'Ep {n}/{m}'],
} as const;
export type Key = keyof typeof D;
export type Bi = { th: string; en: string };
const wanted = new URLSearchParams(location.search).get('hl');
export let ui: 'th' | 'en' = wanted === 'en' || wanted === 'th' ? wanted : get('ui', navigator.language.startsWith('en') ? 'en' : 'th');
export const setUi = (l: 'th' | 'en') => { ui = l; set('ui', l); document.documentElement.lang = l };
export const t = (k: Key, v: Record<string, string | number> = {}) => D[k][ui === 'th' ? 0 : 1].replace(/\{(\w)\}/g, (_, x) => String(v[x] ?? '')).replace(/^1 episodes$/, '1 episode');
export const bi = (x: Bi) => x[ui] || x.th || x.en;
