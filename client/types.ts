import type { Bi } from './i18n';
export interface Card { slug: string; title: Bi; synopsis: Bi; genres: string[]; cover: string; ai: boolean; featured: boolean; at: string; episodes: number; nums: number[] }
export interface Lang { code: string; th: string; en: string; native: string }
export interface Catalog { series: Card[]; genres: { slug: string; th: string; en: string }[]; languages: Lang[] }
export interface Ep { id: number; n: number; title: Bi; lock?: boolean; dur: number; base: string; audio: string[]; subs: string[] }
export interface Series extends Card { warning: Bi; orig: string; list: Ep[] }
