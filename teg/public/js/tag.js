// Граффити: рисунок хранится линиями [краска, толщина, x, y, x, y, …] в квадрате 256×256.
import { PAINT } from '../shared/items.js';

export function drawTag(ctx, size, lines) {
  ctx.save(); ctx.scale(size / 256, size / 256); ctx.lineCap = ctx.lineJoin = 'round';
  const go = (l, w, color) => {
    ctx.lineWidth = w; ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(l[2], l[3]);
    if (l.length === 4) ctx.lineTo(l[2] + 0.1, l[3]);
    for (let i = 4; i < l.length; i += 2) { const end = i + 2 >= l.length; ctx.quadraticCurveTo(l[i - 2], l[i - 1], end ? l[i] : (l[i - 2] + l[i]) / 2, end ? l[i + 1] : (l[i - 1] + l[i + 1]) / 2); }
    ctx.stroke();
  };
  // обводка, чтобы рисунок читался и на белой карте, и на асфальте
  for (const l of lines) go(l, l[1] + 13, PAINT[l[0]] === '#101114' ? '#ffffff' : '#101114');
  for (const l of lines) go(l, l[1], PAINT[l[0]]);
  ctx.restore();
}
export function tagCanvas(lines, size) {
  const c = document.createElement('canvas'); c.width = c.height = size; drawTag(c.getContext('2d'), size, lines); return c;
}

/** Готовые трафареты для тех, кто не рисует. */
const arc = (cx, cy, r, a, b, n = 16) => Array.from({ length: n + 1 }, (_, i) => { const t = (a + (b - a) * i / n) * Math.PI / 180; return [Math.round(cx + Math.cos(t) * r), Math.round(cy + Math.sin(t) * r)]; }).flat();
const poly = (...p) => p.flatMap(([x, y], i) => (i ? [p[i - 1][0] + (x - p[i - 1][0]) / 2 | 0, p[i - 1][1] + (y - p[i - 1][1]) / 2 | 0, x, y, x, y] : [x, y]));
export const STENCILS = {
  crown: ['Корона', (c) => [[c, 16, ...poly([48, 170], [34, 82], [90, 128], [128, 54], [166, 128], [222, 82], [208, 170], [48, 170])], [c, 16, 56, 204, 200, 204]]],
  bolt: ['Молния', (c) => [[c, 18, ...poly([150, 28], [72, 140], [126, 140], [104, 228], [188, 108], [132, 108], [150, 28])]]],
  heart: ['Сердце', (c) => [[c, 18, 128, 214, ...poly([128, 214], [44, 128]).slice(2), ...arc(84, 88, 46, 150, 340), 128, 92, ...arc(172, 88, 46, 200, 390), ...poly([212, 128], [128, 214]).slice(2)]]],
  arrow: ['Стрелка', (c) => [[c, 20, 34, 170, 60, 150, 90, 170, 120, 150, 208, 96], [c, 20, ...poly([146, 74], [214, 92], [186, 158])]]],
  smile: ['Смайл', (c) => [[c, 16, ...arc(128, 128, 88, 0, 360, 28)], [c, 22, 98, 96, 98, 116], [c, 22, 158, 96, 158, 116], [c, 16, ...arc(128, 132, 46, 15, 165)]]],
};

/** Холст, на котором рисуют пальцем. */
export class Pad {
  constructor(canvas) {
    this.c = canvas; this.lines = []; this.color = 0; this.width = 20; canvas.width = canvas.height = 640;
    const at = (e) => { const r = canvas.getBoundingClientRect(), f = (v) => Math.max(0, Math.min(255, Math.round(v * 256))); return [f((e.clientX - r.left) / r.width), f((e.clientY - r.top) / r.height)]; };
    canvas.onpointerdown = (e) => { if (this.line || this.lines.length >= 80) return; canvas.setPointerCapture(e.pointerId); this.line = [this.color, this.width, ...at(e)]; this.lines.push(this.line); this.draw(); };
    canvas.onpointermove = (e) => { const l = this.line; if (!l) return; const [x, y] = at(e); if (Math.hypot(x - l.at(-2), y - l.at(-1)) < 5 || this.lines.reduce((s, q) => s + q.length, 0) > 3990) return; l.push(x, y); this.draw(); };
    canvas.onpointerup = canvas.onpointercancel = () => { this.line = null; };
    this.draw();
  }
  set(lines) { this.lines = lines.map((l) => [...l]); this.draw(); }
  undo() { this.lines.pop(); this.draw(); }
  draw() { const x = this.c.getContext('2d'); x.clearRect(0, 0, 640, 640); drawTag(x, 640, this.lines); this.onChange?.(this.lines.length); }
}
