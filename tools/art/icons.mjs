import { chromium } from '@playwright/test'; import { readFileSync } from 'node:fs';
const svg = readFileSync('public/logo.svg', 'utf8'), b = await chromium.launch({ channel: 'chrome' });
for (const [n, s, p] of [['icon-192', 192, .16], ['icon-512', 512, .16], ['icon-maskable', 512, .24], ['apple-touch-icon', 180, .16]]) { const g = await b.newPage({ viewport: { width: s, height: s } }); await g.setContent(`<style>body{margin:0;background:#1d1229;display:grid;place-items:center;height:100vh}svg{width:${s * (1 - 2 * p)}px}</style>${svg}`); await g.screenshot({ path: `public/${n}.png` }) }
await b.close();
