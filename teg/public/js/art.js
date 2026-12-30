// Рисунки: лут-наклейки и герой. Всё в SVG, без внешних картинок.
const K = '#101114';
const p = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const line = (d, c = K, w = 3, extra = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${extra}/>`;
const flat = (d, fill, o = 1) => `<path d="${d}" fill="${fill}" stroke="none" opacity="${o}"/>`;

// Каждая вещь: [контур для белой каймы, рисунок]
const DRAW = {
  cap: ['M18 58c-1-25 14-37 35-37s34 15 32 39l-30 4c-18-4-36-1-50 7-3-7 3-12 13-13z',
    p('M18 58c-1-25 14-37 35-37s34 15 32 39c-22-6-44-6-67-2z', '#ff5a1f') + flat('M56 21c20 1 31 15 29 38l-14-3c2-16-4-28-15-35z', '#d53f0b') + p('M18 58c22-5 46-4 67 2l-30 4c-18-4-36-1-50 7-3-7 3-12 13-13z', '#1c1d22') + line('M53 21c-9 9-13 21-13 35M53 21c10 8 15 20 15 36', '#a52f05', 2) + '<circle cx="53" cy="20" r="4" fill="#ffd9c8"/>' + p('M45 38h16v11H45z', '#fff')],
  shades: ['M6 40c14-6 30-6 44-1 14-5 30-5 44 1l-3 13c-4 10-15 13-26 10-7-2-11-8-15-14-4 6-8 12-15 14-11 3-22 0-26-10z',
    p('M6 40c14-6 30-6 44-1 14-5 30-5 44 1l-3 13c-4 10-15 13-26 10-7-2-11-8-15-14-4 6-8 12-15 14-11 3-22 0-26-10z', '#1c1d22') + p('M13 44c11-4 22-4 32 0-3 8-8 13-15 14-9 1-15-4-17-14zM55 44c10-4 21-4 32 0-2 10-8 15-17 14-7-1-12-6-15-14z', '#ff2e88', 'stroke-width="2"') + flat('M17 45c5-2 9-2 13-2l-8 12c-3-2-4-6-5-10zM59 45c5-2 9-2 13-2l-8 12c-3-2-4-6-5-10z', '#ff9cc8')],
  can: ['M33 18l5-7h24l5 7v66l-5 6H38l-5-6z',
    p('M33 18l5-7h24l5 7v66l-5 6H38l-5-6z', '#c9ced6') + p('M33 22h34v58H33z', '#1c1d22') + flat('M33 60l34-20v40H33z', '#c8ff2e') + p('M54 28L40 53h9l-4 20 16-27h-9z', '#c8ff2e', 'stroke-width="2.4"') + flat('M37 24h4v54h-4z', '#fff', .35) + line('M43 14h14', K, 3)],
  pad: ['M27 32h46c14 0 20 16 22 34 1 14-13 17-20 6l-5-8H30l-5 8c-7 11-21 8-20-6 2-18 8-34 22-34z',
    p('M27 32h46c14 0 20 16 22 34 1 14-13 17-20 6l-5-8H30l-5 8c-7 11-21 8-20-6 2-18 8-34 22-34z', '#7b5cff') + flat('M73 32c14 0 20 16 22 34 1 14-13 17-20 6l-5-8h-9c10-6 15-18 12-32z', '#5a3de0') + p('M27 40h7v6h6v7h-6v6h-7v-6h-6v-7h6z', '#fff', 'stroke-width="2.4"') + '<circle cx="72" cy="43" r="4.500" fill="#c8ff2e"/><circle cx="80" cy="51" r="4.500" fill="#ff2e88"/><circle cx="64" cy="51" r="4.500" fill="#38bdff"/><circle cx="72" cy="58" r="4.500" fill="#ffb800"/>' + line('M46 42h8', '#fff', 3.500)],
  beanie: ['M20 62c-3-28 10-44 30-44s33 16 30 44l5 4-2 17H17l-2-17z',
    p('M20 64c-3-30 10-46 30-46s33 16 30 46z', '#c8ff2e') + flat('M54 18c18 2 28 18 26 46H66c2-20-2-36-12-46z', '#9fd400') + line('M34 24c-5 12-6 24-5 38M50 18v44M66 24c5 12 6 24 5 38', '#86b300', 2.400) + p('M17 60h66a4 4 0 0 1 4 4v14a5 5 0 0 1-5 5H18a5 5 0 0 1-5-5V64a4 4 0 0 1 4-4z', '#b8ee1f') + line('M24 61v21M35 61v21M65 61v21M76 61v21', '#86b300', 2.400) + p('M42 65h16v12H42z', K)],
  keds: ['M10 24h25l5 12 38 18c13 3 15 10 14 21l-3 5H11l-3-4z',
    p('M10 24h25l5 12 38 18c13 3 15 9 14 18H8c-1-18 0-32 2-48z', '#1c1d22') + p('M70 50l8 4c13 3 15 9 14 18H70c-5-8-5-15 0-22z', '#fff') + p('M8 68h84v7c0 4-2 6-6 6H13c-4 0-5-3-5-6z', '#fff') + line('M9 75h82', '#ff3b2f', 2.600) + '<circle cx="24" cy="45" r="9" fill="#fff"/>' + p('M24 39l2 4h4l-3 3 1 5-4-3-4 3 1-5-3-3h4z', '#ff3b2f', 'stroke="none"') + line('M42 38l-7 7M50 42l-7 8M58 46l-7 9', '#fff', 3.400)],
  phones: ['M14 54c0-26 15-40 36-40s36 14 36 40l4 6v16c0 7-5 11-11 11H66V50h9C74 34 65 25 50 25S26 34 25 50h9v37H21c-6 0-11-4-11-11V60z',
    p('M14 58c-1-28 14-44 36-44s37 16 36 44H75c1-21-8-33-25-33S24 37 25 58z', '#e6e9ee') + flat('M54 14c20 2 33 17 32 44H75c1-19-6-31-21-33z', '#b3bac6') + p('M34 50v37H21c-6 0-11-4-11-11V61c0-7 5-11 11-11z', '#38bdff') + p('M66 50v37h13c6 0 11-4 11-11V61c0-7-5-11-11-11z', '#1597dd') + line('M20 60v17M80 60v17', '#fff', 3.400)],
  puffer: ['M34 14h32l8 5 17 14 4 45-14 5-5-26v31H24V57l-5 26-14-5 4-45 17-14z',
    p('M26 21L9 33 5 78l14 5 9-38z', '#ff3b2f') + p('M74 21l17 12 4 45-14 5-9-38z', '#d12319') + p('M34 14h32l10 8v66H24V22z', '#ff4a3d') + flat('M52 14h14l10 8v66H52z', '#d9281d') + line('M24 38c9 4 18 4 26 1 8 3 17 3 26-1M24 55c9 4 18 4 26 1 8 3 17 3 26-1M24 72c9 4 18 4 26 1 8 3 17 3 26-1M8 48l15 4M6 63l15 5M92 48l-15 4M94 63l-15 5', '#8f130b', 2.800) + line('M50 26v62', K, 3) + p('M34 14c3 9 9 13 16 13s13-4 16-13l4 8c-4 10-11 14-20 14s-16-4-20-14z', '#1c1d22')],
  skate: ['M9 68c-6-6-2-14 5-15L60 18c10-8 26-6 29 3 2 6-1 11-7 14L36 73l-1 9-12 5-6-8 1-7z',
    '<circle cx="27" cy="79" r="8.500" fill="#c8ff2e"/><circle cx="77" cy="44" r="8.500" fill="#c8ff2e"/>' + p('M9 66c-5-6-1-13 6-14 8-1 12-5 18-9l25-22c11-9 27-8 30 1 2 6-1 10-8 12-7 2-11 5-16 9L37 63c-8 6-22 11-28 3z', '#ff2e88') + flat('M37 63l27-20c5-4 9-7 16-9 7-2 10-6 8-12 5 7 3 13-5 17-6 2-10 5-15 9L43 66c-9 7-24 12-32 4 8 3 18-1 26-7z', '#b80f58') + p('M44 41l14-3-6 7 12-2-23 17 5-9-10 2z', '#fff', 'stroke-width="2.200"')],
  spray: ['M34 34c0-6 4-9 9-10v-9h14v9c5 1 9 4 9 10v50c0 4-3 6-6 6H40c-3 0-6-2-6-6zM74 8l14-3v24l-14-3z',
    p('M43 15h14v12H43z', '#fff') + p('M34 36c0-7 5-11 16-11s16 4 16 11v48c0 4-3 6-6 6H40c-3 0-6-2-6-6z', '#e6e9ee') + p('M34 42h32v32H34z', '#ff5a1f') + flat('M56 42h10v32H56z', '#d53f0b') + line('M40 66c4-14 6-14 7-6s4 6 6-3 4-6 7-1', '#fff', 3.400) + '<g stroke="none" fill="#ff5a1f"><circle cx="70" cy="18" r="4"/><circle cx="80" cy="12" r="5"/><circle cx="82" cy="24" r="5.500"/><circle cx="92" cy="17" r="4.500"/></g>'],
  kicks: ['M9 27c6-6 13-3 17-6l11-3c4 9 10 14 19 19l24 13c14 4 16 12 14 24-1 6-4 8-9 8H16c-8 0-11-4-11-11 1-15 0-29 4-44z',
    p('M9 27c6-6 13-3 17-6l11-3c4 9 10 14 19 19l24 13c12 4 14 9 14 17H6c1-14 0-27 3-40z', '#e6e9ee') + p('M8 38c14 2 22 10 26 29H6c0-10 0-20 2-29z', '#7b5cff') + p('M38 60c16 2 30-6 42-10 11 3 14 8 14 17H40z', '#c8ff2e') + p('M5 64c14 6 26 0 38 2s34 4 52-2c0 12-2 18-11 18H16C8 82 5 77 5 70z', '#fff') + flat('M12 72h20l-3 6H16zM38 72h18l3 6H40zM64 72h22l-5 6H66z', '#ff2e88') + line('M40 27l-8 6M47 34l-9 8M56 39l-9 9M65 44l-9 9', K, 3.400) + line('M9 28l12 6', K, 3)],
  boombox: ['M20 26V13h60v13h10a4 4 0 0 1 4 4v47a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5V30a4 4 0 0 1 4-4z',
    line('M22 28V15h56v13', K, 10) + line('M22 28V15h56v13', '#c9ced6', 4) + p('M10 26h80a4 4 0 0 1 4 4v47a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5V30a4 4 0 0 1 4-4z', '#2a2c34') + flat('M6 66h88v11a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5z', '#191a1f') + ['25', '75'].map((x) => `<circle cx="${x}" cy="58" r="16" fill="#e6e9ee"/><circle cx="${x}" cy="58" r="10" fill="#ff5a1f"/><circle cx="${x}" cy="58" r="3.500" fill="${K}"/>`).join('') + p('M43 48h14v20H43z', '#38bdff') + flat('M45 60h2v6h-2zM49 54h2v12h-2zM53 57h2v9h-2z', '#fff') + p('M12 31h32v7H12z', '#c8ff2e', 'stroke-width="2"') + '<g stroke="none"><circle cx="56" cy="35" r="3" fill="#ff2e88"/><circle cx="66" cy="35" r="3" fill="#ffb800"/><circle cx="76" cy="35" r="3" fill="#fff"/></g>'],
  katana: ['M7 86l22-22-5-6 6-5 6 5L78 13l15-6-5 15-46 43 5 6-5 6-6-5-22 22z',
    p('M34 59L80 13l13-6-5 14-47 45z', '#e6e9ee') + flat('M93 7l-5 14-47 45-3-3z', '#9aa3b2') + p('M7 86l24-25 8 8-25 25z', '#ff2e88') + line('M13 82l6 6M19 75l7 7M26 68l7 7', '#fff', 3) + p('M24 58l6-5 17 18-5 6z', '#ffb800')],
  chain: ['M16 16c0 34 12 50 26 57l8 20 8-20c14-7 26-23 26-57H72c0 24-8 40-22 45-14-5-22-21-22-45z',
    line('M21 16c0 32 12 48 29 53 17-5 29-21 29-53', K, 14) + line('M21 16c0 32 12 48 29 53 17-5 29-21 29-53', '#ffb800', 8) + line('M21 16c0 32 12 48 29 53 17-5 29-21 29-53', '#fff2b0', 3.400, 'stroke-dasharray="6 6"') + p('M50 58l17 15-17 21-17-21z', '#38bdff') + flat('M50 58l17 15H50z', '#a6e3ff') + flat('M33 73h17v21z', '#1597dd') + line('M33 73h34M43 73l7 21 7-21-7-15z', K, 2)],
  jetpack: ['M22 30c0-14 22-14 22-2h12c0-12 22-12 22 2v36l6 8-6 4c2 8-6 12-11 17-5-5-13-9-11-17H44c2 8-6 12-11 17-5-5-13-9-11-17l-6-4 6-8z',
    p('M24 74h18c4 9-4 15-9 21-5-6-13-12-9-21zM58 74h18c4 9-4 15-9 21-5-6-13-12-9-21z', '#ff5a1f') + flat('M29 74h8c2 5-1 9-4 12-3-3-6-7-4-12zM63 74h8c2 5-1 9-4 12-3-3-6-7-4-12z', '#ffe14a') + p('M40 34h20v26H40z', '#2a2c34') + p('M22 30c0-14 22-14 22 0v36H22zM56 30c0-14 22-14 22 0v36H56z', '#ffb800') + flat('M36 20c5 1 8 4 8 10v36h-8zM70 20c5 1 8 4 8 10v36h-8z', '#d98e00') + p('M22 42h22v8H22zM56 42h22v8H56z', K) + flat('M27 28h4v10h-4zM61 28h4v10h-4z', '#fff', .8) + p('M20 66h26l2 9H16zM54 66h26l4 9H52z', '#c9ced6') + '<circle cx="50" cy="44" r="4" fill="#c8ff2e"/>'],
  helmet: ['M12 58c-3-29 14-46 39-46s40 18 37 46l-3 22c-9 7-18 10-34 10s-26-3-35-10z',
    p('M12 58c-3-29 14-46 39-46s40 18 37 46l-3 22c-9 7-18 10-34 10s-26-3-35-10z', '#d5dbe4') + flat('M58 12c21 3 33 20 30 46l-3 22c-6 5-13 8-21 9 12-25 12-55-6-77z', '#8b95a6') + flat('M22 34c5-9 13-15 24-16-8 6-14 13-17 24z', '#fff') + p('M16 48c22-6 48-6 70 0v14c-6 9-16 11-35 11S22 71 16 62z', '#7b2fff') + flat('M20 51c10-3 19-4 28-4L36 71c-9-1-14-4-17-9z', '#38bdff') + flat('M58 47c10 0 18 1 25 4v10c-5 7-12 9-24 9z', '#ff2e88') + flat('M30 50l8-2-9 20-6-3z', '#fff', .85) + line('M34 80v7M44 82v7M56 82v7M66 80v7', K, 3)],
};
const G = `stroke="${K}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
export const item = (id, cls = '') => `<svg class="it ${cls}" viewBox="-4 -4 108 108" aria-hidden="true"><path d="${DRAW[id][0]}" fill="#fff" stroke="#fff" stroke-width="13" stroke-linejoin="round"/><g ${G}>${DRAW[id][1]}</g></svg>`;

const shade = (hex, k) => '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');
export const AURA = [null, '#c8ff2e', '#38bdff', '#b05cff', '#ff5a1f', '#ffb800'];
/** Вещь из лута, вставленная в рисунок героя. */
const held = (id, x, y, s, rot = 0) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s}) translate(-50 -50)" ${G}>${DRAW[id][1]}</g>`;
/** Герой. wear: { head, face, neck, body, feet, hand, back } с id вещей. */
export function hero(color, rank = 0, wear = {}, cls = '') {
  const c = color, d = shade(c, .74), skin = '#e8b48c', skinD = '#c98f66', puffer = wear.body === 'puffer', a = AURA[rank];
  const shoe = (x) => { const k = { keds: ['#1c1d22', '#fff', '#ff3b2f'], kicks: ['#7b5cff', '#fff', '#c8ff2e'] }[wear.feet] ?? ['#f1f2f4', '#fff', '#c3c8d0'];
    return p(`M${x} 143h15c3 6 8 7 13 9 4 2 4 6 4 9H${x - 2}c-2-7-1-12 0-18z`, k[0]) + p(`M${x - 3} 157h35v3c0 3-2 5-5 5H${x + 1}c-3 0-4-2-4-5z`, k[1]) + line(`M${x + 11} 148l6-3M${x + 16} 151l5-3`, k[2], 2.600) + (wear.feet === 'kicks' ? flat(`M${x + 14} 152c5 1 11 1 14 5h-17z`, k[2]) : ''); };
  const torso = puffer
    ? p('M38 66c4-6 12-8 22-8s19 2 23 8l6 44c-17 7-40 7-57 0z', '#ff4a3d') + flat('M68 59c8 1 12 3 15 7l6 44c-5 2-10 3-15 4z', '#d12319') + line('M35 80c17 6 33 6 50 0M33 95c18 6 36 6 54 0M60 62v52', '#8f130b', 2.600)
    : p('M38 66c4-6 12-8 22-8s19 2 23 8l6 46c-17 6-40 6-57 0z', c) + flat('M68 59c8 1 12 3 15 7l6 46c-5 2-10 3-15 3z', d) + p('M44 92h32l4 14H40z', d, 'stroke-width="2.400"') + line('M54 68v12M66 68v12', '#fff', 2.600);
  const sleeve = puffer ? '#ff3b2f' : c, sleeveD = puffer ? '#d12319' : d;
  const hair = p('M40 32c-4-20 9-29 24-28 14 1 21 11 17 27-3-5-6-8-8-12-9 4-19 4-26 2-2 4-4 7-7 11z', '#17181c') + line('M52 11c6-2 12-2 17 1', '#4b4e59', 2.400);
  const head = { cap: p('M38 27c-1-17 9-25 23-25s23 9 22 25c-14-4-30-4-45 0z', '#ff5a1f') + flat('M66 3c12 2 18 11 17 24l-9-2c0-9-2-16-8-22z', '#d53f0b') + p('M58 25c12-2 27 0 38 7 2 4-2 6-6 5-11-3-22-4-33-4z', '#1c1d22') + p('M56 10h11v8H56z', '#fff', 'stroke-width="2.200"'),
    beanie: p('M37 27C35 8 46-1 61-1s26 10 23 28z', '#c8ff2e') + line('M48 6c-3 7-3 12-3 18M61 0v22M74 6c3 7 3 12 3 18', '#86b300', 2.200) + p('M36 21h49a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H36a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3z', '#b8ee1f'),
    phones: hair + line('M37 34C35 8 45-2 61-2s26 10 24 36', K, 10) + line('M37 34C35 8 45-2 61-2s26 10 24 36', '#e6e9ee', 4.500) + p('M32 28h9v19h-9a5 5 0 0 1-5-5v-9a5 5 0 0 1 5-5z', '#38bdff') + p('M81 28h9a5 5 0 0 1 5 5v9a5 5 0 0 1-5 5h-9z', '#1597dd'),
    helmet: held('helmet', 61, 27, .68) }[wear.head] ?? hair;
  return `<svg class="tr ${cls}" viewBox="0 -8 124 180" aria-hidden="true">
  ${a ? `<ellipse cx="61" cy="162" rx="46" ry="11" fill="${a}" opacity=".35"/><ellipse class="aura" cx="61" cy="162" rx="46" ry="11" fill="none" stroke="${a}" stroke-width="4"/>` : '<ellipse cx="61" cy="163" rx="33" ry="6" fill="#0004"/>'}
  <g ${G}>
  ${wear.back === 'jetpack' ? held('jetpack', 60, 82, .92) : wear.back === 'katana' ? held('katana', 62, 68, 1.080, 180) : wear.back === 'skate' ? held('skate', 50, 78, 1.050, -18) : ''}
  <g class="arm2">${p('M40 66c-10 7-15 21-17 37l11 3c3-12 6-20 12-28z', sleeveD)}<circle cx="27" cy="110" r="6" fill="${skinD}"/></g>
  <g class="l1">${p('M40 106h21l-2 40H42c-4-13-4-27-2-40z', '#2c2f38')}${line('M42 128h16', '#4b4e59', 2.400)}${shoe(41)}</g>
  <g class="l2">${p('M59 106h23c3 13 2 27-1 40H63z', '#3a3e49')}${p('M68 118h13v12H68z', '#2c2f38', 'stroke-width="2.400"')}${shoe(64)}</g>
  ${torso}
  ${wear.neck === 'chain' ? line('M44 62c2 13 9 19 17 20 8-1 15-7 17-20', K, 7) + line('M44 62c2 13 9 19 17 20 8-1 15-7 17-20', '#ffb800', 3.600) + p('M61 78l7 7-7 9-7-9z', '#38bdff', 'stroke-width="2.200"') : ''}
  ${p('M42 62c5-6 33-6 38 0 1 5-7 9-19 9s-20-4-19-9z', puffer ? '#1c1d22' : d)}
  ${p('M41 26c0-13 8-18 20-18s21 6 21 20c0 20-6 32-20 32S41 48 41 26z', skin)}${flat('M72 11c7 3 10 9 10 17 0 17-4 28-14 31 7-14 9-32 4-48z', skinD, .7)}
  ${line('M54 33v4M70 33v4', K, 4)}${line('M50 28l7-1M67 27l7 1', K, 2.600)}${line('M58 49c4 2 8 1 11-2', K, 2.600)}
  ${wear.head === 'helmet' ? '' : wear.face === 'shades' ? p('M41 31c14-3 28-3 42 0l-2 7c-3 4-12 4-15 0l-4-4-4 4c-4 4-13 4-15 0z', '#ff2e88') + flat('M46 33l7-1-4 7zM67 33l7-1-4 7z', '#fff', .7) : ''}
  ${head}
  <g class="arm">${p('M81 66c10 7 15 20 18 35l-11 4c-4-11-7-19-13-26z', sleeve)}${wear.hand === 'boombox' ? held('boombox', 100, 122, .5) : wear.hand === 'can' ? held('can', 102, 103, .42, 8) : wear.hand === 'pad' ? held('pad', 101, 112, .4) : wear.hand === 'spray' ? held('spray', 102, 101, .44, 6) : ''}
  <circle cx="95" cy="109" r="6" fill="${skin}"/></g>
  </g></svg>`;
}
const I = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const icon = {
  bag: I('<path d="M6 8a6 6 0 0 1 12 0v12H6zM9 8h6M9 13h6v4H9z"/>'),
  people: I('<path d="M4 20V10M10 20V4M16 20v-7M21 20H2"/>'),
  target: I('<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'),
  spray: I('<path d="M7 10h8v11H7zM8.500 10V7h5v3M10 4h2v3h-2z"/><path d="M17 4h.01M20 2.500h.01M20 5.500h.01"/>'),
  undo: I('<path d="M4 9h10a6 6 0 0 1 0 12H8M4 9l5-5M4 9l5 5"/>'),
  dine: I('<path d="M4 3v5a2.500 2.500 0 0 0 5 0V3M6.500 3v18M13 3h7l-.5 5a3 3 0 0 1-6 0zM16.500 11v10M13.500 21h6"/>'),
  close: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  play: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`,
  stop: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/></svg>`,
};
/** Голова героя для круглого значка. */
export const face = (color, wear) => hero(color, 0, wear).replace('viewBox="0 -8 124 180"', 'viewBox="22 -8 78 78"');
