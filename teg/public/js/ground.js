// Слой карты, в котором серый город оживает. Сама карта нарисована тёмной и яркой, а этот слой
// обесцвечивает всё, где игрок ещё не был, обводит территории и кладёт граффити на асфальт.
import { WORLD, toXY, scaleAt } from '../shared/geo.js';
import { CELLS, SIDE, Owners, Bits, cellOf } from '../shared/grid.js';
import { EYE } from '../shared/room.js';
import { RULES } from '../shared/game.js';
import { tagCanvas } from './tag.js';

const S = EYE * 2 * SIDE; // сторона маски в клетках
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D scene, own, bits; uniform vec2 size; uniform mat3 inv; uniform vec3 mine; uniform float dpr;
out vec4 color;
// серая карта: яркость тёмной карты -> светлые тона
vec3 plain(vec3 c){
  float l = dot(c, vec3(.299, .587, .114)); vec3 r = vec3(.80, .82, .85);
  r = mix(r, vec3(.898, .908, .922), smoothstep(.06, .1, l));
  r = mix(r, vec3(.862, .882, .88), smoothstep(.125, .16, l)); r = mix(r, vec3(.965, .968, .975), smoothstep(.17, .24, l));
  r = mix(r, vec3(.77, .84, .895), smoothstep(.1, .14, c.b - c.r)); // вода
  return mix(r, vec3(1.), smoothstep(.3, .7, l));
}
// кубический B-сплайн: клетки превращаются в плавные пятна
vec4 soft(sampler2D t, vec2 u){
  vec2 p = u * ${S}. - .5, f = fract(p); p -= f;
  vec2 a = (1. - f) * (1. - f) * (1. - f) / 6., b = (4. - 6. * f * f + 3. * f * f * f) / 6., d = f * f * f / 6., c = 1. - a - b - d;
  vec2 s0 = a + b, s1 = c + d, p0 = (p - .5 + b / s0) / ${S}., p1 = (p + 1.5 + d / s1) / ${S}.;
  return (texture(t, p0) * s0.x + texture(t, vec2(p1.x, p0.y)) * s1.x) * s0.y + (texture(t, vec2(p0.x, p1.y)) * s0.x + texture(t, p1) * s1.x) * s1.y;
}
float slope(float v){ return max(length(vec2(dFdx(v), dFdy(v))), 1e-4); }
float edge(float v){ float w = slope(v), l = min(3. * dpr, .13 / w); return 1. - smoothstep(l - 1., l, abs(v - .5) / w); }
float side(float v){ return clamp((v - .5) / slope(v) + .5, 0., 1.); }
void main(){
  vec3 live = texelFetch(scene, ivec2(gl_FragCoord.xy), 0).rgb, q = inv * vec3(gl_FragCoord.xy / size * 2. - 1., 1.);
  vec2 u = q.xy / q.z; float in01 = q.z > 0. && all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.))) ? 1. : 0.;
  vec4 o = soft(own, u) * in01; vec2 b = soft(bits, u).rg * in01;
  float seen = side(b.r), other = side(o.a), me = side(b.g); vec3 host = o.rgb / max(o.a, .01);
  vec3 c = mix(plain(live), live, seen);
  c = mix(c, host, other * mix(.26, .22, seen));
  c = mix(c, host, edge(o.a) * .95);
  c = mix(c, mine, edge(b.g));
  color = vec4(c, 1.);
}`;
const TVERT = `#version 300 es
in vec4 p; in vec2 t; out vec2 v; void main(){ v = t; gl_Position = p; }`;
const TFRAG = `#version 300 es
precision mediump float; uniform sampler2D img; in vec2 v; out vec4 color; void main(){ color = texture(img, v); }`;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export class Ground {
  id = 'ground'; type = 'custom'; renderingMode = '2d';
  constructor() {
    this.land = new Owners(); this.open = new Bits(); this.who = new Map(); this.tags = new Map(); this.eye = null; this.color = '#ff3b2f';
    this.own = new Uint8Array(S * S * 4);   // цвет чужих хозяев
    this.goal = new Uint8Array(S * S * 2);  // открыто мной, моё
    this.bits = new Uint8Array(S * S * 2);  // то же, но плавно догоняет goal
  }

  // ——— данные
  setEye(x, y) { this.eye = { x: x - EYE, y: y - EYE }; this.#rebuild(); }
  setLand(list) { for (const [k, c] of list) { this.land.load(k, c); this.#chunk(k); } this.#wake(); }
  setOpen(list) { for (const [k, s] of list) { this.open.load(k, s); this.#chunk(k); } this.#wake(); }
  setWho(list) { for (const [id, name, color] of list) this.who.set(id, { name, color }); this.#rebuild(); }
  setMe(id, color) { if (this.me === id && this.color === color) return; this.me = id; this.color = color; this.#rebuild(); }
  setTags(list, gone) {
    for (const id of gone) { const t = this.tags.get(id); if (t?.tex) this.gl?.deleteTexture(t.tex); this.tags.delete(id); }
    for (const t of list) { const c = toXY(t.lat, t.lng); this.tags.set(t.id, { ...t, x: c.x / WORLD + 0.5, y: 0.5 - c.y / WORLD, h: RULES.tagSize / 2 / scaleAt(c.y) / WORLD }); }
    this.map?.triggerRepaint();
  }
  /** Граффити под пальцем. */
  tagAt(lat, lng) {
    const c = toXY(lat, lng), x = c.x / WORLD + 0.5, y = 0.5 - c.y / WORLD; let best = null, m = 1;
    for (const t of this.tags.values()) { const d = Math.hypot(t.x - x, t.y - y) / t.h; if (d < m) { m = d; best = t; } }
    return best;
  }
  isOpen(lat, lng) { return this.open.has(...cellOf(toXY(lat, lng))); }

  #rebuild() {
    if (!this.eye) return;
    this.own.fill(0); this.goal.fill(0);
    for (let y = 0; y < EYE * 2; y++) for (let x = 0; x < EYE * 2; x++) this.#chunk(`${this.eye.x + x}.${this.eye.y + y}`);
    this.bits.set(this.goal); this.moving = false; this.#wake();
  }
  #chunk(k) {
    if (!this.eye) return;
    const [cx, cy] = k.split('.').map(Number), x0 = (cx - this.eye.x) * SIDE, y0 = (cy - this.eye.y) * SIDE;
    if (x0 < 0 || y0 < 0 || x0 >= S || y0 >= S) return;
    const L = this.land.map.get(k), B = this.open.map.get(k), cols = L?.o.map((id) => (id === this.me ? null : rgb(this.who.get(id)?.color ?? '#8b929c'))), my = L ? L.o.indexOf(this.me) + 1 : 0;
    for (let j = 0, n = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++, n++) {
      const at = (y0 + j) * S + x0 + i, w = L ? L.d[n] : 0, c = w ? cols[w - 1] : null;
      this.own[at * 4] = c ? c[0] : 0; this.own[at * 4 + 1] = c ? c[1] : 0; this.own[at * 4 + 2] = c ? c[2] : 0; this.own[at * 4 + 3] = c ? 255 : 0;
      this.goal[at * 2] = B && B[n >> 3] >> (n & 7) & 1 ? 255 : 0; this.goal[at * 2 + 1] = my && w === my ? 255 : 0;
    }
    this.moving = true;
  }
  #wake() { this.fresh = true; this.map?.triggerRepaint(); }

  // ——— рисование
  onAdd(map, gl) {
    this.map = map; this.gl = gl; this.fresh = true; this.sw = 0;
    const prog = (v, f) => { const P = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(h)); gl.attachShader(P, h); } gl.linkProgram(P); return P; };
    const tex = (filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
    this.prog = prog(VERT, FRAG); this.tprog = prog(TVERT, TFRAG);
    this.u = Object.fromEntries(['scene', 'own', 'bits', 'size', 'inv', 'mine', 'dpr'].map((n) => [n, gl.getUniformLocation(this.prog, n)]));
    this.scene = tex(gl.NEAREST); this.ownT = tex(gl.LINEAR); this.bitsT = tex(gl.LINEAR);
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); let l = gl.getAttribLocation(this.prog, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    this.tbuf = gl.createBuffer(); this.tvao = gl.createVertexArray(); gl.bindVertexArray(this.tvao); gl.bindBuffer(gl.ARRAY_BUFFER, this.tbuf);
    l = gl.getAttribLocation(this.tprog, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 24, 0);
    l = gl.getAttribLocation(this.tprog, 't'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 24, 16);
    gl.bindVertexArray(null);
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const t of this.tags.values()) t.tex = null;
  }

  /** Открытое место не вспыхивает сразу, а расползается за полсекунды. */
  #grow() {
    const now = performance.now(), step = calm.matches ? 255 : Math.min(60, (now - (this.at ?? now)) * 0.5) + 1; this.at = now;
    let more = false; const a = this.bits, b = this.goal;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { a[i] = a[i] < b[i] ? Math.min(b[i], a[i] + step) : b[i]; if (a[i] !== b[i]) more = true; }
    this.moving = more; if (more) this.map.triggerRepaint(); else this.at = null;
  }

  render(gl, args) {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, M = args.defaultProjectionData.mainMatrix;
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.scene);
    if (this.sw !== w || this.sh !== h) { gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, w, h, 0); this.sw = w; this.sh = h; } else gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
    const up = (unit, t, inner, fmt, data) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); if (data) gl.texImage2D(gl.TEXTURE_2D, 0, inner, S, S, 0, fmt, gl.UNSIGNED_BYTE, data); };
    const fresh = this.fresh || this.moving; if (this.moving) this.#grow();
    up(1, this.ownT, gl.RGBA8, gl.RGBA, this.fresh && this.own); up(2, this.bitsT, gl.RG8, gl.RG, fresh && this.bits); this.fresh = false;
    // обратное преобразование «точка экрана -> место в маске»: считаем в двойной точности, иначе всё дрожит
    const e = this.eye ?? { x: 0, y: 0 }, s = S / CELLS, ox = e.x * SIDE / CELLS, oy = e.y * SIDE / CELLS;
    const row = (r) => [M[r] * s, M[4 + r] * s, M[r] * ox + M[4 + r] * oy + M[12 + r]];
    gl.useProgram(this.prog); gl.uniform1i(this.u.scene, 0); gl.uniform1i(this.u.own, 1); gl.uniform1i(this.u.bits, 2);
    gl.uniform2f(this.u.size, w, h); gl.uniformMatrix3fv(this.u.inv, false, invert(row(0), row(1), row(3))); gl.uniform3fv(this.u.mine, rgb(this.color).map((v) => v / 255)); gl.uniform1f(this.u.dpr, this.map.getPixelRatio());
    gl.bindVertexArray(this.vao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.#drawTags(gl, M);
    gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  #drawTags(gl, M) {
    gl.useProgram(this.tprog); gl.bindVertexArray(this.tvao); gl.bindBuffer(gl.ARRAY_BUFFER, this.tbuf); gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let made = 0;
    for (const t of [...this.tags.values()].sort((a, b) => a.t - b.t)) {
      const a = t.rot * Math.PI / 180, cs = Math.cos(a) * t.h, sn = Math.sin(a) * t.h, v = []; let out = 0;
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const wx = t.x + x * cs - y * sn, wy = t.y + x * sn + y * cs, p = [0, 1, 2, 3].map((r) => M[r] * wx + M[4 + r] * wy + M[12 + r]);
        if (p[3] <= 0 || Math.abs(p[0]) > p[3] * 1.3 || Math.abs(p[1]) > p[3] * 1.3) out++;
        v.push(p[0], p[1], 0, p[3], (x + 1) / 2, (y + 1) / 2);
      }
      if (out === 4) continue;
      if (!t.tex) {
        if (made++ > 3) { this.map.triggerRepaint(); continue; } // много новых рисунков готовим за несколько кадров
        t.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tagCanvas(t.s, 256)); gl.generateMipmap(gl.TEXTURE_2D); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      } else gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
}

/** Обратная матрица 3×3 из строк, результат по столбцам для WebGL. */
function invert([a, b, c], [d, e, f], [g, h, i]) {
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, k = 1 / (a * A + b * B + c * C);
  return new Float32Array([A, B, C, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d].map((v) => v * k));
}
