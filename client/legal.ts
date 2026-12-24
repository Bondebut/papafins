import { h } from './dom';
import { ui } from './i18n';
type Sec = [string, string];
const T: Record<'terms' | 'privacy', Record<'th' | 'en', { title: string; draft: string; s: Sec[] }>> = {
  terms: {
    th: { title: 'ข้อกำหนดการใช้งาน', draft: 'ฉบับร่าง รอการตรวจจากนักกฎหมาย', s: [
      ['การใช้งาน', 'ดูซีรีย์ได้ฟรีเพื่อความบันเทิงส่วนตัว ไม่ต้องสมัครสมาชิก'], ['เนื้อหาที่สร้างด้วย AI', 'เรื่องที่มีป้าย “สร้างด้วย AI” ใช้ AI สร้างภาพ เสียง หรือทั้งสองอย่าง ตัวละครและเหตุการณ์เป็นเรื่องแต่ง'],
      ['สิ่งที่ห้ามทำ', 'ห้ามคัดลอก ดัดแปลง หรือเผยแพร่ซีรีย์ต่อโดยไม่ได้รับอนุญาต และห้ามรบกวนการทำงานของระบบ แชร์ลิงก์ของตอนได้'], ['คำพากย์และคำบรรยาย', 'เสียงพากย์และคำบรรยายอาจคลาดเคลื่อน แจ้งเราได้จากปุ่มแจ้งปัญหาในตัวเล่น'],
      ['การเปลี่ยนแปลงบริการ', 'เราอาจเพิ่ม แก้ หรือถอนซีรีย์ได้ และจะแก้หน้านี้เมื่อข้อกำหนดเปลี่ยน']] },
    en: { title: 'Terms of use', draft: 'Draft, awaiting legal review', s: [
      ['Using the service', 'Watch for free, for your own entertainment. No account is needed.'], ['Content made with AI', 'Series labelled “Made with AI” use AI for the pictures, the sound or both. The characters and events are fictional.'],
      ['What is not allowed', 'Do not copy, alter or redistribute a series without permission, and do not disrupt the service. Sharing episode links is fine.'], ['Dubbing and subtitles', 'Dubbing and subtitles can contain mistakes. Use Report in the player to tell us.'],
      ['Changes', 'We may add, change or remove series, and we will update this page when the terms change.']] } },
  privacy: {
    th: { title: 'ความเป็นส่วนตัว', draft: 'ฉบับร่าง รอการตรวจจากนักกฎหมาย', s: [
      ['ข้อมูลที่เก็บในเครื่องของคุณ', 'ตอนที่ดูค้าง รายการโปรด ภาษาเสียง คำบรรยาย และภาษาหน้าจอ เก็บในเบราว์เซอร์ของคุณเท่านั้น ลบได้โดยล้างข้อมูลเว็บไซต์'], ['สถิติการดู', 'เรานับจำนวนการเล่น การดูจบ การเล่นไม่สำเร็จ และภาษาเสียง เป็นยอดรวมรายวัน โดยไม่บันทึกว่าเป็นใคร'],
      ['เรื่องที่คุณแจ้ง', 'เราเก็บประเภทปัญหา รายละเอียดที่คุณพิมพ์ ตอน และภาษา อย่าใส่ข้อมูลส่วนตัวในช่องรายละเอียด'], ['ผู้ให้บริการระบบ', 'เว็บนี้ทำงานบน Cloudflare ซึ่งประมวลผลที่อยู่ IP เพื่อส่งเนื้อหาและป้องกันการโจมตี เราใช้ IP จำกัดจำนวนคำขอชั่วคราว และไม่บันทึกลงฐานข้อมูล'],
      ['คุกกี้และโฆษณา', 'เราไม่ใช้คุกกี้ติดตามและไม่มีโฆษณา']] },
    en: { title: 'Privacy', draft: 'Draft, awaiting legal review', s: [
      ['Kept on your device', 'Your place in each series, your list, and your audio, subtitle and display languages stay in your browser. Clear the site data to remove them.'], ['Viewing statistics', 'We count plays, completed views, failed plays and audio languages as daily totals. We do not record who watched.'],
      ['Reports you send', 'We keep the type of problem, what you typed, the episode and the language. Please leave personal information out.'], ['Service provider', 'This site runs on Cloudflare, which processes IP addresses to deliver content and block attacks. We use the IP address briefly to limit request rates and do not store it in our database.'],
      ['Cookies and ads', 'We use no tracking cookies and show no ads.']] } } };
export function legal(k: 'terms' | 'privacy') { const d = T[k][ui]; return h('article', { class: 'page legal' }, h('h1', null, d.title), h('p', { class: 'soft' }, d.draft), d.s.map(([a, b]) => [h('h2', null, a), h('p', null, b)])) }
