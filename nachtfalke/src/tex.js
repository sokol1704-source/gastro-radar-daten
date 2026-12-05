// Procedural PBR textures: albedo + normal + roughness drawn from shared feature data
import * as THREE from 'three';
import { rng } from './util.js';

export const TEX = { ani: 4 };
const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = TEX.ani;
  return t;
}
// tileable fractal value noise, values 0..1
export function fbm(size, base = 4, oct = 5, seed = 1, gain = .5) {
  const out = new Float32Array(size * size), r = rng(seed);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = Math.min(size, base << o), lat = new Float32Array(n * n);
    for (let i = 0; i < lat.length; i++) lat[i] = r();
    for (let y = 0; y < size; y++) {
      const fy = y / size * n, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % n;
      for (let x = 0; x < size; x++) {
        const fx = x / size * n, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % n;
        const a = lat[y0 * n + x0], b = lat[y0 * n + x1], c = lat[y1 * n + x0], d = lat[y1 * n + x1];
        const top = a + (b - a) * sx, bot = c + (d - c) * sx;
        out[y * size + x] += amp * (top + (bot - top) * sy);
      }
    }
    tot += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// layers: {a:[r,g,b], h:0..1, r:0..1, e?:[r,g,b]}
function layers(size, fn, emissive = false) {
  const A = cv(size), H = cv(size), Rc = cv(size), E = emissive ? cv(size) : null;
  const ga = A.getContext('2d'), gh = H.getContext('2d'), gr = Rc.getContext('2d'), ge = E && E.getContext('2d');
  const ia = ga.createImageData(size, size), ih = gh.createImageData(size, size), ir = gr.createImageData(size, size), ie = ge && ge.createImageData(size, size);
  const o = { a: [0, 0, 0], h: 0, r: 1, e: [0, 0, 0] };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, q = i * 4;
    o.e[0] = o.e[1] = o.e[2] = 0;
    fn(x, y, i, o);
    ia.data[q] = o.a[0]; ia.data[q + 1] = o.a[1]; ia.data[q + 2] = o.a[2]; ia.data[q + 3] = 255;
    const h = o.h * 255; ih.data[q] = ih.data[q + 1] = ih.data[q + 2] = h; ih.data[q + 3] = 255;
    const rr = o.r * 255; ir.data[q] = ir.data[q + 1] = ir.data[q + 2] = rr; ir.data[q + 3] = 255;
    if (ie) { ie.data[q] = o.e[0]; ie.data[q + 1] = o.e[1]; ie.data[q + 2] = o.e[2]; ie.data[q + 3] = 255; }
  }
  ga.putImageData(ia, 0, 0); gh.putImageData(ih, 0, 0); gr.putImageData(ir, 0, 0); if (ie) ge.putImageData(ie, 0, 0);
  return { A, H, R: Rc, E, ga, gh, gr, ge };
}
function normalCanvas(H, s) {
  const w = H.width, h = H.height, src = H.getContext('2d').getImageData(0, 0, w, h).data;
  const c = cv(w, h), g = c.getContext('2d'), img = g.createImageData(w, h);
  const hh = (x, y) => src[((((y + h) % h) * w) + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (hh(x + 1, y) - hh(x - 1, y)) * s, dy = (hh(x, y + 1) - hh(x, y - 1)) * s;
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz);
    const q = (y * w + x) * 4;
    img.data[q] = (nx / l * .5 + .5) * 255; img.data[q + 1] = (ny / l * .5 + .5) * 255; img.data[q + 2] = (nz / l * .5 + .5) * 255; img.data[q + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
function finish(L, ns, rep = [1, 1]) {
  const set = { map: tex(L.A), normalMap: tex(normalCanvas(L.H, ns), false), roughnessMap: tex(L.R, false) };
  if (L.E) set.emissiveMap = tex(L.E);
  for (const k in set) set[k].repeat.set(rep[0], rep[1]);
  return set;
}
// draw the same stroke on albedo/height/rough canvases
function stroke(L, fn, a, h, r) {
  for (const [g, s] of [[L.ga, a], [L.gh, h], [L.gr, r]]) { if (s == null) continue; g.save(); g.strokeStyle = g.fillStyle = s; fn(g); g.restore(); }
}

export function asphalt() {
  const S = 512, n = fbm(S, 6, 5, 11), gr = fbm(S, 64, 3, 12, .6), pd = fbm(S, 3, 4, 13), st = fbm(S, 8, 4, 14);
  const L = layers(S, (x, y, i, o) => {
    const p = sstep(.6, .66, pd[i]), stain = sstep(.62, .75, st[i]);
    let v = 50 + (n[i] - .5) * 42 + (gr[i] - .5) * 46 - stain * 18;
    v *= 1 - p * .45;
    o.a[0] = v; o.a[1] = v * .98; o.a[2] = v * .96 + p * 6;
    o.h = (.35 + gr[i] * .45 + n[i] * .2) * (1 - p) + p * .35;
    o.r = (.82 + (gr[i] - .5) * .2 - stain * .15) * (1 - p) + p * .04;
  });
  const r = rng(77);
  for (let k = 0; k < 16; k++) {
    let x = r() * S, y = r() * S; const pts = [[x, y]];
    for (let j = 0; j < 12; j++) { x += (r() - .5) * 46; y += (r() - .5) * 46; pts.push([x, y]); }
    stroke(L, g => { g.lineWidth = 1.6; g.beginPath(); pts.forEach(([a, b], j) => j ? g.lineTo(a, b) : g.moveTo(a, b)); g.stroke(); }, 'rgba(12,11,10,.85)', 'rgba(0,0,0,.9)', 'rgba(250,250,250,.8)');
  }
  return finish(L, 2.5);
}
export function concrete(tint = [150, 146, 138], seed = 21) {
  const S = 256, n = fbm(S, 4, 5, seed), g2 = fbm(S, 32, 3, seed + 1), pit = fbm(S, 64, 2, seed + 2);
  const L = layers(S, (x, y, i, o) => {
    const k = 1 + (n[i] - .5) * .35 + (g2[i] - .5) * .2, dirt = Math.pow(y / S, 3) * .35, ph = pit[i] < .3 ? .6 : 1;
    o.a[0] = tint[0] * k * (1 - dirt) * ph; o.a[1] = tint[1] * k * (1 - dirt) * ph; o.a[2] = tint[2] * k * (1 - dirt) * ph;
    o.h = .5 + (g2[i] - .5) * .5 - (pit[i] < .3 ? .4 : 0); o.r = .88 + (n[i] - .5) * .12;
  });
  return finish(L, 2);
}
export function facade(kind = 0, seed = 31) {
  const S = 512, n = fbm(S, 4, 5, seed), g2 = fbm(S, 64, 2, seed + 1), streak = fbm(S, 16, 3, seed + 2);
  const r = rng(seed + 9);
  const base = [[136, 128, 116], [128, 74, 58], [150, 150, 146], [96, 104, 110]][kind];
  const lit = []; for (let c = 0; c < 16; c++) lit.push(r() < .2 ? (r() < .7 ? [255, 150, 70] : [255, 214, 160]) : null);
  const L = layers(S, (x, y, i, o) => {
    const cx = x % 128, cy = y % 128, ci = (y >> 7) * 4 + (x >> 7);
    const win = cx > 22 && cx < 106 && cy > 24 && cy < 104, frame = cx > 16 && cx < 112 && cy > 18 && cy < 110, ledge = cy >= 110 && cy < 118;
    const dirtV = (streak[i] * .5 + .5) * (1 - (cy / 128) * .3);
    let a = base.map(v => v * (1 + (n[i] - .5) * .35) * (.75 + dirtV * .3));
    let h = .6 + (g2[i] - .5) * .25, rough = .9;
    if (kind === 1 && !frame) { // bricks
      const by = y % 16, bx = (x + ((y >> 4) % 2) * 16) % 32;
      if (by < 2 || bx < 2) { a = [92, 86, 78]; h = .45; }
      else a = a.map(v => v * (.85 + ((((x + ((y >> 4) % 2) * 16) >> 5) * 7 + (y >> 4) * 13) % 5) * .06));
    }
    if (frame && !win) { a = [70, 68, 64]; h = .8; rough = .55; }
    if (win) {
      const mull = Math.abs(cx - 64) < 2 || Math.abs(cy - 64) < 2;
      if (mull) { a = [55, 54, 52]; h = .55; rough = .5; }
      else { const sky = 1 - (cy - 24) / 80; a = [18 + sky * 30, 22 + sky * 36, 28 + sky * 46]; h = .15; rough = .06; if (lit[ci]) { o.e[0] = lit[ci][0]; o.e[1] = lit[ci][1]; o.e[2] = lit[ci][2]; } }
    }
    if (ledge) { a = a.map(v => v * 1.1); h = 1; }
    o.a[0] = a[0]; o.a[1] = a[1]; o.a[2] = a[2]; o.h = h; o.r = rough;
  }, true);
  return finish(L, 4);
}
export function container(col, seed = 41, label = 'GRW') {
  const S = 256, n = fbm(S, 4, 5, seed), rust = fbm(S, 8, 5, seed + 1), st = fbm(S, 32, 2, seed + 2);
  const L = layers(S, (x, y, i, o) => {
    const p = (x % 32) / 32, wave = p < .2 ? p / .2 : p < .5 ? 1 : p < .7 ? 1 - (p - .5) / .2 : 0;
    const ru = Math.max(sstep(.62, .72, rust[i]), sstep(.75, .9, rust[i] + (y / S) * .25) * (st[i] * .5 + .5));
    const k = .85 + (n[i] - .5) * .3 + wave * .1;
    o.a[0] = col[0] * k * (1 - ru) + 92 * ru; o.a[1] = col[1] * k * (1 - ru) + 48 * ru; o.a[2] = col[2] * k * (1 - ru) + 24 * ru;
    o.h = wave * .8 + ru * (st[i] - .5) * .3 + .1; o.r = .45 + ru * .45 + (n[i] - .5) * .1;
  });
  L.ga.fillStyle = 'rgba(235,230,220,.8)'; L.ga.font = 'bold 30px sans-serif'; L.ga.fillText(label, 18, 48);
  L.ga.font = 'bold 13px sans-serif'; L.ga.fillText(label + 'U 482190 4', 18, 66);
  return finish(L, 6);
}
export const CAMO = {
  urban: [[92, 96, 98], [60, 63, 66], [128, 130, 128], [38, 40, 42]],
  tan: [[150, 128, 92], [112, 92, 64], [176, 156, 118], [80, 66, 48]],
  green: [[86, 92, 64], [60, 70, 46], [120, 112, 80], [42, 46, 34]],
  black: [[44, 45, 48], [30, 31, 34], [62, 63, 66], [22, 22, 24]]
};
export function camo(pal, seed = 51) {
  const S = 256, a = fbm(S, 4, 4, seed), b = fbm(S, 6, 4, seed + 1), c = fbm(S, 8, 3, seed + 2), d = fbm(S, 64, 2, seed + 3);
  const L = layers(S, (x, y, i, o) => {
    let col = pal[0];
    if (a[i] > .56) col = pal[1]; if (b[i] > .6) col = pal[2]; if (c[i] > .64) col = pal[3];
    const weave = (Math.sin(x * 1.6) * Math.sin(y * 1.6)) * .5 + .5, k = .9 + (d[i] - .5) * .2 + weave * .06;
    o.a[0] = col[0] * k; o.a[1] = col[1] * k; o.a[2] = col[2] * k; o.h = .4 + weave * .3 + d[i] * .2; o.r = .92;
  });
  return finish(L, 3);
}
export function metal(tint = [40, 42, 46], seed = 61, rough = .4) {
  const S = 256, n = fbm(S, 4, 5, seed), s = fbm(S, 128, 1, seed + 1), w = fbm(S, 8, 4, seed + 2);
  const L = layers(S, (x, y, i, o) => {
    const wear = sstep(.68, .78, w[i]), k = .9 + (n[i] - .5) * .25;
    o.a[0] = tint[0] * k + wear * 40; o.a[1] = tint[1] * k + wear * 40; o.a[2] = tint[2] * k + wear * 42;
    o.h = .5 + (s[i] - .5) * .2; o.r = rough + (n[i] - .5) * .2 - wear * .15;
  });
  return finish(L, 1.5);
}
export function wood(seed = 71) {
  const S = 256, n = fbm(S, 4, 4, seed), gr = fbm(S, 2, 3, seed + 1);
  const L = layers(S, (x, y, i, o) => {
    const plank = y % 64, gap = plank < 3, ring = Math.sin(x * .09 + gr[i] * 14 + (y >> 6) * 3) * .5 + .5;
    const k = gap ? .35 : .8 + ring * .15 + (n[i] - .5) * .3 + ((y >> 6) % 2) * .06;
    o.a[0] = 140 * k; o.a[1] = 102 * k; o.a[2] = 64 * k; o.h = gap ? 0 : .6 + ring * .15; o.r = .85;
  });
  return finish(L, 3);
}
export function fabric(col = [140, 122, 88], seed = 81) {
  const S = 128, n = fbm(S, 4, 4, seed);
  const L = layers(S, (x, y, i, o) => {
    const wv = ((x >> 1) + (y >> 1)) % 2 ? 1 : .88, k = (.85 + (n[i] - .5) * .3) * wv;
    o.a[0] = col[0] * k; o.a[1] = col[1] * k; o.a[2] = col[2] * k; o.h = wv * .5 + n[i] * .3; o.r = .96;
  });
  return finish(L, 2);
}
export function fence() {
  const S = 128, c = cv(S), g = c.getContext('2d');
  g.strokeStyle = '#9a9c9e'; g.lineWidth = 3;
  for (let k = -S; k < S * 2; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + S, S); g.stroke(); g.beginPath(); g.moveTo(k + S, 0); g.lineTo(k, S); g.stroke(); }
  const t = tex(c); return t;
}
export function dot(soft = .35) {
  const c = cv(64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(soft, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return tex(c, false);
}
export function smokeTex() {
  const S = 128, n = fbm(S, 4, 4, 91), c = cv(S), g = c.getContext('2d'), img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - 64, y - 64) / 64, a = Math.max(0, 1 - d) ** 1.5 * (n[y * S + x] * 1.4 - .2);
    const q = (y * S + x) * 4; img.data[q] = img.data[q + 1] = img.data[q + 2] = 255; img.data[q + 3] = Math.max(0, Math.min(1, a)) * 255;
  }
  g.putImageData(img, 0, 0); return tex(c, false);
}
export function holeTex() {
  const c = cv(64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  gr.addColorStop(0, 'rgba(5,5,5,1)'); gr.addColorStop(.25, 'rgba(15,14,12,.95)'); gr.addColorStop(.45, 'rgba(70,66,60,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return tex(c);
}
export function bloodTex() {
  const c = cv(128), g = c.getContext('2d'), r = rng(5);
  for (let i = 0; i < 26; i++) { const x = 64 + (r() - .5) * 70, y = 64 + (r() - .5) * 70, s = r() * 18 + 4; g.fillStyle = `rgba(${70 + r() * 30},4,4,${.6 + r() * .4})`; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); }
  return tex(c);
}
export function flashTex() {
  const c = cv(128), g = c.getContext('2d'); g.translate(64, 64);
  for (let i = 0; i < 7; i++) {
    g.rotate(Math.PI * 2 / 7); const gr = g.createLinearGradient(0, 0, 0, 62);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,190,110,0)'); g.fillStyle = gr;
    g.beginPath(); g.moveTo(-6, 0); g.lineTo(0, 40 + Math.random() * 22); g.lineTo(6, 0); g.fill();
  }
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 28); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,190,100,0)'); g.fillStyle = gr; g.fillRect(-30, -30, 60, 60);
  return tex(c, false);
}
export function waterNormal() {
  const S = 256, c = cv(S), g = c.getContext('2d'), img = g.createImageData(S, S), k = Math.PI * 2 / S;
  const H = (x, y) => Math.sin(k * (3 * x + y)) + .6 * Math.sin(k * (-2 * x + 5 * y) + 1) + .35 * Math.sin(k * (7 * x + 4 * y) + 2) + .2 * Math.sin(k * (-9 * x + 11 * y)) + .12 * Math.sin(k * (17 * x - 13 * y));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = H(x + 1, y) - H(x - 1, y), dy = H(x, y + 1) - H(x, y - 1); const nx = -dx * 2, ny = dy * 2, l = Math.hypot(nx, ny, 1), q = (y * S + x) * 4;
    img.data[q] = (nx / l * .5 + .5) * 255; img.data[q + 1] = (ny / l * .5 + .5) * 255; img.data[q + 2] = (1 / l * .5 + .5) * 255; img.data[q + 3] = 255;
  }
  g.putImageData(img, 0, 0); return tex(c, false);
}
