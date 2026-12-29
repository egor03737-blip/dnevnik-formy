// Рисует значки приложения . Нужен playwright.
import { createRequire } from 'node:module';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = (f) => path.join(import.meta.dirname, '..', f);
const b = await chromium.launch(), p = await b.newPage();
const art = (size, k, bg) => `<body style="margin:0"><div style="width:${size}px;height:${size}px;display:grid;place-items:center;${bg}"><svg width="${size * k}" height="${size * k}" viewBox="0 0 256 256" fill="none" stroke-linecap="round" stroke-linejoin="round">${[[58, '#101114'], [30, '#c8ff2e']].map(([w, c]) => `<g stroke="${c}" stroke-width="${w}"><path d="M52 164L36 76l56 46 36-74 36 74 56-46-16 88z"/><path d="M62 212h132"/></g>`).join('')}</svg></div>`;
const shot = async (file, size, k, bg, omit) => { await p.setViewportSize({ width: size, height: size }); await p.setContent(art(size, k, bg)); await p.screenshot({ path: out(file), omitBackground: omit }); };
const flat = 'background:#ff2e88';
await shot('public/icon-192.png', 192, .8, flat + ';border-radius:44px', true);
await shot('public/icon-512.png', 512, .8, flat + ';border-radius:116px', true);
await shot('public/icon-maskable.png', 512, .6, flat);
const { existsSync } = await import('node:fs');
if (existsSync(out('android/app/src/main/res'))) for (const [d, s] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
  const r = `android/app/src/main/res/mipmap-${d}/`;
  await shot(r + 'ic_launcher.png', 48 * s, .8, flat + ';border-radius:22%', true); await shot(r + 'ic_launcher_round.png', 48 * s, .72, flat + ';border-radius:50%', true);
  await shot(r + 'ic_launcher_foreground.png', 108 * s, .5, '', true);
}
await b.close();
