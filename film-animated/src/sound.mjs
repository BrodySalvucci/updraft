// Updraft launch film: score, sound design, voice placement, mix and master.
// Plain node, no packages. Reads src/cues.json + audio/<id>.wav, writes work/mix.wav and three stems.
// Every time below is derived from cues.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/cues.json'), 'utf8'));
const T = C.type;
const SR = 48000, N = Math.round(C.duration * SR), TAU = Math.PI * 2;
const T0 = Date.now();
const log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1).padStart(5) + 's', ...a);

// ---------- helpers ----------
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const ramp = (t, a, b) => smooth((t - a) / (b - a));
const lerp = (a, b, x) => a + (b - a) * x;
const db = d => Math.pow(10, d / 20);
const todb = x => 20 * Math.log10(Math.max(x, 1e-12));
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const stereo = () => [new Float64Array(N), new Float64Array(N)];
function rng(seed) {                       // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pans = p => { const a = (clamp(p, -1, 1) + 1) * Math.PI / 4; return [Math.cos(a) * Math.SQRT2, Math.sin(a) * Math.SQRT2]; };
// piecewise smooth curve from [[t,v],...]
const curve = pts => t => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], smooth((t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])));
  return pts[pts.length - 1][1];
};
// slow smooth random signal, about 0 mean and +-1
function drift(seed, rate) {
  const r = rng(seed), v = Array.from({ length: Math.ceil(C.duration * rate) + 4 }, () => r() * 2 - 1);
  return t => { const x = Math.max(0, t * rate), i = Math.floor(x), f = x - i;
    const a = v[Math.max(0, i - 1)], b = v[i] ?? 0, c = v[i + 1] ?? 0, d = v[i + 2] ?? 0;
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
}
class SVF {                                // zero-delay state variable filter
  constructor() { this.a = 0; this.b = 0; this.g = 0; this.k = 1; this.lp = 0; this.bp = 0; }
  set(f, q) { this.g = Math.tan(Math.PI * Math.min(f, SR * 0.45) / SR); this.k = 1 / q; this.d = 1 / (1 + this.g * (this.g + this.k)); return this; }
  run(x) { const hp = (x - (this.g + this.k) * this.a - this.b) * this.d;
    const bp = this.g * hp + this.a; this.a = this.g * hp + bp;
    const lp = this.g * bp + this.b; this.b = this.g * bp + lp;
    this.lp = lp; this.bp = bp * this.k; return hp; }
}

// ---------- buses ----------
const piano = stereo(), pad = stereo(), sub = new Float64Array(N);
const thread = new Float64Array(N);        // the taut string during the hold, kept apart from the hush
const fx = stereo(), fxWet = stereo();     // fxWet: send to the room

// ---------- felt piano ----------
let noteSeed = 1;
function key(t, m, vel, dur = 4, o = {}) {
  const r = rng(noteSeed++ * 7919 + m);
  t += (o.exact ? 0 : (r() - 0.35) * 0.014); vel = clamp(vel * (1 + (r() - 0.5) * 0.12), 0.02, 1);
  const f0 = hz(m) * Math.pow(2, (r() - 0.5) * 1.6 / 1200);
  const i0 = Math.max(0, Math.round(t * SR)), len = Math.min(N - i0, Math.round((dur + 1.6) * SR));
  if (len <= 0) return;
  const L = new Float64Array(len), R = new Float64Array(len);
  const B = 0.00022 * Math.pow(2, (m - 48) / 14);
  const fc = (560 + 2300 * Math.pow(vel, 1.25)) * Math.pow(2, (m - 60) / 34);   // felt: dark when soft
  const t60 = 10.5 * Math.pow(2, -(m - 36) / 19), strike = 0.118 + r() * 0.012;
  const [pl, pr] = pans((m - 58) / 95 + (o.pan ?? 0));
  for (let n = 1; n <= 22; n++) {
    const f = n * f0 * Math.sqrt(1 + B * n * n); if (f > 9000) break;
    let a = Math.abs(Math.sin(Math.PI * n * strike)) / Math.sin(Math.PI * strike) * Math.pow(n, -1.15) * Math.exp(-(f - f0) / fc);
    if (n === 1 && m < 45) a *= 0.75;
    a *= 1 + (r() - 0.5) * 0.3;
    if (a < 2e-4) continue;
    const spread = (r() - 0.5) * (n === 1 ? 0.16 : 0.6);
    const T = t60 / (1 + 0.16 * (n - 1) + f / 5200);
    const ph0 = r() * TAU;
    for (let s = 0; s < 2; s++) {          // prompt sound, then the slower detuned aftersound
      const ff = f * Math.pow(2, (s ? 1 : -1) * (0.25 + r() * 0.45) / 1200), tt = s ? T : T * 0.36;
      const amp = a * (s ? 0.42 : 0.62), d = Math.pow(10, -3 / (tt * SR)), w = TAU * ff / SR;
      const cr = Math.cos(w) * d, sr = Math.sin(w) * d; const ph = ph0;
      const [a1, a2] = pans(spread * (s ? 1 : -1)); const gl = a1 * pl * amp, gr = a2 * pr * amp;
      let x = Math.sin(ph), y = Math.cos(ph);
      const stop = Math.min(len, Math.ceil(tt * SR * 4.4 / 3));
      for (let i = 0; i < stop; i++) { L[i] += x * gl; R[i] += x * gr; const q = x * cr + y * sr; y = y * cr - x * sr; x = q; }
    }
  }
  const att = Math.round((0.011 - 0.006 * vel + 0.0012 * (72 - m) / 12) * SR), rel = 0.16 + 0.10 * (84 - m) / 48;
  const i1 = Math.round(dur * SR), tail = Math.round(0.03 * SR);
  const g = 0.19 * Math.pow(vel, 1.35) * (o.gain ?? 1) * Math.pow(2, (60 - m) / 60);
  const f1 = new SVF().set(330 + m * 5, 0.8), f2 = new SVF().set(72, 2.2); // hammer felt and key bed
  const hn = 0.22 + 0.2 * vel;
  for (let i = 0; i < len; i++) {
    let e = i < att ? 0.5 - 0.5 * Math.cos(Math.PI * i / att) : 1;
    if (i > i1) e *= Math.exp(-(i - i1) / (rel * SR));
    if (i > len - tail) e *= (len - i) / tail;
    let h = 0;
    if (i < 9000) { const n = r() * 2 - 1; const ee = Math.min(1, i / 90) * Math.exp(-i / 620);
      f1.run(n * ee); f2.run(n * ee); h = hn * (f1.bp * 0.5 + f2.lp * 1.1) * Math.min(1, (9000 - i) / 1000); }
    piano[0][i0 + i] += (L[i] * e + h * pl) * g; piano[1][i0 + i] += (R[i] * e + h * pr) * g;
  }
}
const roll = (t, ms, vel, dur, gap = 0.03, o) => ms.forEach((m, i) => key(t + i * gap, m, vel * (i === ms.length - 1 ? 1.08 : 0.92), dur, o));

// ---------- bowed pad: three detuned players a note, each harmonic breathing on its own ----------
let padSeed = 1;
function bow(m, a, b, level, o = {}) {
  const r = rng(padSeed++ * 104729 + m), att = o.att ?? 1.2, rel = o.rel ?? 1.4, bright = o.bright ?? 1;
  const shape = o.shape ?? (() => 1);
  const i0 = Math.max(0, Math.round(a * SR)), i1 = Math.min(N, Math.round((b + rel) * SR)), BL = 64;
  const f0 = hz(m), fc = 640 * bright * Math.pow(2, (m - 56) / 40);
  for (let v = 0; v < 3; v++) {
    const det = [-4.2, 0.6, 4.6][v] + (r() - 0.5), [pl, pr] = pans([-0.75, 0.05, 0.75][v] * (o.wide ?? 1));
    const vr = 0.12 + r() * 0.2, vp = r() * TAU, wr = 4.3 + r() * 0.7, wp = r() * TAU;
    for (let h = 1; h <= 9; h++) {
      const f = f0 * h; if (f > 5200) break;
      const amp = level * 0.045 * Math.pow(h, -1.05) * Math.exp(-(f - f0) / fc) * (h === 2 ? 1.15 : 1) * Math.pow(2, (54 - m) / 48);
      if (amp < level * 4e-5) break;
      const lr = 0.07 + r() * 0.3, lp = r() * TAU, dep = 0.12 + 0.05 * Math.min(h, 6);
      let ph = r() * TAU, x = Math.sin(ph), y = Math.cos(ph), ga = 0;
      for (let i = i0; i < i1; i += BL) {
        const t = i / SR, up = smooth((t - a) / att), dn = t < b ? 1 : smooth(1 - (t - b) / rel);
        const sw = Math.max(0, shape(t)), e = Math.pow(up * dn, 1 + 0.12 * (h - 1)) * sw * Math.pow(Math.min(1.3, sw), 0.1 * (h - 1));
        const gb = amp * e * (1 - dep + dep * Math.sin(TAU * lr * t + lp));
        const cents = det + 1.4 * Math.sin(TAU * vr * t + vp) + 1.1 * up * Math.sin(TAU * wr * t + wp);
        const w = TAU * f * Math.pow(2, cents / 1200) / SR, cr = Math.cos(w), sr = Math.sin(w);
        const n = Math.min(BL, i1 - i), dg = (gb - ga) / n;
        for (let k = 0; k < n; k++) { ga += dg; const s = x * ga; pad[0][i + k] += s * pl; pad[1][i + k] += s * pr; const q = x * cr + y * sr; y = y * cr - x * sr; x = q; }
        const nn = 1 / Math.sqrt(x * x + y * y); x *= nn; y *= nn;
      }
    }
  }
}
const chord = (ms, a, b, level, o) => ms.forEach(m => bow(m, a, b, level, o));

// real low end: sine with a breath of second harmonic so small speakers hear it too
function low(m, a, b, level, att = 0.25, rel = 0.6) {
  const i0 = Math.max(0, Math.round(a * SR)), i1 = Math.min(N, Math.round((b + rel) * SR)), w = TAU * hz(m) / SR;
  for (let i = i0; i < i1; i++) { const t = i / SR; const e = smooth((t - a) / att) * (t < b ? 1 : smooth(1 - (t - b) / rel)) * level;
    const p = w * (i - i0); sub[i] += e * (Math.sin(p) + 0.16 * Math.sin(2 * p) + 0.04 * Math.sin(3 * p)); }
}

// ---------- effects ----------
// noise through moving resonances. f(t) list of centre curves, env(t) amplitude, pan(t)
function wind(a, b, env, res, pan, seed, send = 0.5, hpf = 0) {
  const r = rng(seed), BL = 64, i0 = Math.max(0, Math.round(a * SR)), i1 = Math.min(N, Math.round(b * SR));
  const FL = res.map(() => new SVF()), FR = res.map(() => new SVF());
  const hL = new SVF().set(Math.max(20, hpf), 0.7), hR = new SVF().set(Math.max(20, hpf), 0.7);
  let e = 0, pl = 1, pr = 1, pk = 0, pk2 = 0;
  for (let i = i0; i < i1; i += BL) {
    const t = i / SR, n = Math.min(BL, i1 - i), e1 = Math.max(0, env(t)), [ql, qr] = pans(pan(t));
    const G = res.map((q, j) => { const f = q.f(t); FL[j].set(f * 0.988, q.q); FR[j].set(f * 1.012, q.q); return (typeof q.g === 'function' ? q.g(t) : q.g) * Math.sqrt(q.q) / Math.sqrt(f / 400); });
    for (let k = 0; k < n; k++) {
      const c = r() * 2 - 1, d = r() * 2 - 1, nl = c * 0.65 + d * 0.5, nr = c * 0.65 - d * 0.5;
      const ee = e + (e1 - e) * k / n; let x = 0, y = 0;
      for (let j = 0; j < G.length; j++) { FL[j].run(nl); FR[j].run(nr); x += FL[j].bp * G[j]; y += FR[j].bp * G[j]; }
      if (hpf) { x = hL.run(x); y = hR.run(y); }
      x *= ee * lerp(pl, ql, k / n); y *= ee * lerp(pr, qr, k / n);
      fx[0][i + k] += x; fx[1][i + k] += y; fxWet[0][i + k] += x * send; fxWet[1][i + k] += y * send;
    }
    e = e1; pl = ql; pr = qr;
  }
}
// rising air: resonances tuned to the key, climbing as they go
function rise(a, b, level, seed, o = {}) {
  const d1 = drift(seed, 1.3), d2 = drift(seed + 1, 0.8), d3 = drift(seed + 2, 2.2), peak = o.peak ?? 0.55;
  const sweep = (lo, hi, dr) => t => lo * Math.pow(hi / lo, ramp(t, a, b)) * Math.pow(2, 0.14 * dr(t));
  wind(a, b, t => { const x = (t - a) / (b - a); return level * smooth(x / peak) * smooth((1 - x) / (1 - peak)) * (0.82 + 0.18 * d3(t)); },
    [{ f: sweep(hz(o.lo ?? 56), hz(o.hi ?? 68), d1), q: 2.6, g: 1 }, { f: sweep(hz((o.lo ?? 56) + 12), hz((o.hi ?? 68) + 19), d2), q: 3.4, g: 0.55 },
     { f: sweep(1500, 3600, d1), q: 0.9, g: 0.11 }], t => (o.pan ?? 0) + 0.35 * d2(t), seed + 3, 0.7, 110);
}
// one pen stroke: noise follows the speed of the hand, with the grain of the paper in it
function pen(a, dur, level, pan, seed, wob = 2) {
  const r = rng(seed), ph = r() * 6, g1 = drift(seed + 5, 38), g2 = drift(seed + 6, 9);
  const speed = t => { const x = (t - a) / dur; if (x <= 0 || x >= 1) return 0;
    return Math.pow(Math.sin(Math.PI * Math.pow(x, 0.8)), 0.7) * (0.62 + 0.38 * Math.abs(Math.cos(Math.PI * wob * x + ph))); };
  wind(a, a + dur + 0.02, t => level * speed(t) * (0.75 + 0.22 * g1(t) + 0.18 * g2(t)),
    [{ f: t => 2100 + 1700 * speed(t), q: 0.9, g: 0.8 }, { f: t => 4200 + 700 * speed(t), q: 1.1, g: 0.3 }, { f: t => 620 + 160 * g2(t), q: 1.6, g: 0.28 }],
    t => pan + 0.2 * (t - a) / dur, seed + 7, 0.22, 300);
}
// a tiny felt tick
function tick(t, level, pan, seed, note = 56) {
  const r = rng(seed), i0 = Math.round(t * SR), [pl, pr] = pans(pan + (r() - 0.5) * 0.1), f = hz(note + (r() < 0.5 ? 0 : 7)), q = new SVF().set(1500 + r() * 700, 1.1);
  level *= 0.8 + r() * 0.4;
  for (let i = 0; i < 3800 && i0 + i < N; i++) { const a = Math.min(1, i / 60); q.run((r() * 2 - 1) * Math.exp(-i / 150));
    const s = level * a * (0.55 * Math.sin(TAU * f * i / SR) * Math.exp(-i / 520) + 1.1 * q.bp) * Math.min(1, (3800 - i) / 400);
    fx[0][i0 + i] += s * pl; fx[1][i0 + i] += s * pr; fxWet[0][i0 + i] += s * 0.3; fxWet[1][i0 + i] += s * 0.3; }
}
const typed = (t, n, span, level, pan, seed, note) => { const r = rng(seed); for (let i = 0; i < n; i++) tick(t + span * (i + (i ? (r() - 0.5) * 0.4 : 0)) / n, level * (i ? 0.85 : 1), pan + 0.25 * i / n, seed * 31 + i, note); };
// paper moving: a swish made of many small crinkles; flutter in Hz for a sheet caught by wind
function paper(a, dur, level, pan, seed, o = {}) {
  const r = rng(seed), cr = drift(seed + 1, 55), sl = drift(seed + 2, 12), fl = o.flutter ?? 0; let p = r() * 6, last = a;
  wind(a, a + dur, t => { const x = (t - a) / dur; p += TAU * fl * (1 + 0.25 * sl(t)) * (t - last); last = t;
    const flap = fl ? 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(p), 2) : 1;
    return level * smooth(x / (o.peak ?? 0.35)) * Math.pow(1 - x, 1.4) * flap * (0.7 + 0.3 * Math.abs(cr(t))); },
    [{ f: t => (o.lo ?? 900) * Math.pow(o.up ?? 1.5, (t - a) / dur) * (1 + 0.12 * sl(t)), q: 1.1, g: 0.9 }, { f: t => 3300 + 900 * sl(t), q: 0.8, g: 0.42 }, { f: () => 260, q: 1, g: 0.35 }],
    t => pan + (o.drift ?? 0.2) * (t - a) / dur, seed + 3, 0.4, 120);
}
function thud(t, level, pan, f = 92) { const i0 = Math.round(t * SR), [pl, pr] = pans(pan), r = rng(i0), q = new SVF().set(420, 0.8);
  for (let i = 0; i < 9600; i++) { q.run((r() * 2 - 1) * Math.exp(-i / 500)); const s = level * Math.min(1, i / 170) * (Math.sin(TAU * f * i / SR) * Math.exp(-i / 1500) + 0.5 * q.bp) * Math.min(1, (9600 - i) / 900);
    fx[0][i0 + i] += s * pl; fx[1][i0 + i] += s * pr; fxWet[0][i0 + i] += s * 0.35; fxWet[1][i0 + i] += s * 0.35; } }
// a real mouse button: press, then a lighter release
function mouse(t, level) {
  const hit = (tt, lv, modes, seed) => { const r = rng(seed), i0 = Math.round(tt * SR), ph = modes.map(() => r() * 0.6);
    for (let i = 0; i < 2400; i++) { let s = (r() * 2 - 1) * 0.5 * Math.exp(-i / 22); const a = Math.min(1, i / 9);
      modes.forEach(([f, g, d], j) => { s += g * Math.sin(TAU * f * i / SR + ph[j]) * Math.exp(-i / (d * 48)); });
      s *= a * lv * Math.min(1, (2400 - i) / 300); fx[0][i0 + i] += s; fx[1][i0 + i] += s * 0.96; fxWet[0][i0 + i] += s * 0.3; fxWet[1][i0 + i] += s * 0.3; } };
  hit(t, level, [[1180, 0.5, 2.6], [2340, 0.55, 1.7], [3720, 0.3, 1.0], [265, 0.6, 7]], 11);
  hit(t + 0.092, level * 0.5, [[1490, 0.5, 1.9], [2910, 0.5, 1.3], [4300, 0.25, 0.8], [310, 0.3, 5]], 12);
}

// ---------- pitches, D flat major ----------
const Gb1 = 30, F1 = 29, Ab1 = 32, Bb1 = 34, C2 = 36, Db2 = 37, Eb2 = 39, F2 = 41, Gb2 = 42, Ab2 = 44, Bb2 = 46, C3 = 48, Db3 = 49, Eb3 = 51, F3 = 53, Gb3 = 54, Ab3 = 56, Bb3 = 58,
  C4 = 60, Db4 = 61, Eb4 = 63, F4 = 65, Gb4 = 66, Ab4 = 68, Bb4 = 70, C5 = 72, Db5 = 73, Eb5 = 75, F5 = 77, Ab5 = 80, Bb5 = 82, Db6 = 85;
// Motif. Rise: Ab Eb F (up a fifth, up a step). Answer: Bb Ab Db (down a step, down a fifth),
// the same shape pulled back by the string.
const voice = Object.fromEntries(C.voice.map(v => [v.id, v]));
const word = (id, re, fall) => { const v = voice[id], w = v.words.find(x => re.test(x[0])); return v.at + (w ? w[1] : fall * v.end); };
const spoken = id => [voice[id].at + voice[id].words[0][1], voice[id].at + voice[id].end];
const [pullA, pullB] = C.pull, [morA, morB] = C.morph, hushA = C.card + 0.5;

// ================= SCORE =================
// 1. warm air
chord([Db3, Ab3], T.line1 - 0.3, T.line2 - 0.2, 0.42, { att: 2.4, rel: 2 });
key(T.line1, Ab3, 0.36, 3.4);
key(lerp(T.line1, T.line2, 0.46), Eb4, 0.3, 3.2);
{ const g = (T.line2out - T.line2) / 4;                                 // three strands
  key(T.line2, Ab3, 0.4, 3); key(T.line2 + g, Eb4, 0.4, 2.6); key(T.line2 + 2 * g, F4, 0.46, 2.6);
  key(T.line2 + 2 * g, Gb2, 0.34, 2.8);
  chord([Gb2, Db3, Bb3], T.line2 + g, C.archForm, 0.5, { att: 1.6, rel: 1 });
  key(T.line2out, Ab4, 0.26, 1.6); key(T.line2out + g / 2, Eb5, 0.22, 1.6); }
[Ab3, Eb4, F4].forEach((m, i) => key(C.archForm + i * 0.26, m, 0.36 + i * 0.03, 1.8));  // gathered
key(C.archForm + 0.8, Db3, 0.4, 2); key(C.archForm + 0.81, Db2, 0.36, 2.2);
chord([Db3, Ab3, Eb4], C.archForm, C.kiteStart - 0.3, 0.42, { att: 0.6, rel: 1.2 });

// 2. the kite goes up while the sentence is still being said
const K = C.kiteStart, S = C.sheetStart;
chord([Gb2, Db3, F3, Bb3], K, S, 0.55, { att: 0.9, rel: 0.9 }); low(Gb1, K, S, 0.05, 0.8, 0.8);
[[0, Gb3], [0.66, Db4], [1.02, F4], [1.32, Ab4], [1.74, Db5]].forEach(([d, m], i) => key(K + d, m, 0.27 + 0.015 * i, 2.2));
chord([Ab2, Eb3, C4], S + 0.2, spoken('p1')[1] + 0.2, 0.5, { att: 0.8, rel: 1 });
[[0.5, C4], [0.8, Eb4], [1.1, F4], [1.35, Ab4]].forEach(([d, m]) => key(S + d, m, 0.13, 1.5));
const [uA] = spoken('u1'), holds = word('u1', /^holds/i, 0.78);
key(uA - 0.35, Bb2, 0.34, 2.4); key(uA - 0.32, F3, 0.28, 2.4);
chord([Bb2, F3, Db4], uA - 0.5, holds - 0.2, 0.48, { att: 0.8, rel: 0.8 });
key(holds, Db2, 0.46, 2.4); key(holds + 0.02, Ab2, 0.34, 2.4); low(Db2, holds, T.still - 0.1, 0.06, 0.1, 0.5);
chord([Db3, Ab3], holds - 0.2, T.still - 0.1, 0.5, { att: 0.5, rel: 0.6 });

// 3. "You were still talking." the rise lands on the line, the answer is left unfinished
{ const g = (T.still - C.liftOut) / 2, h = (T.stillOut - T.still) / 4;
  key(C.liftOut, Ab4, 0.42, 2); key(C.liftOut + g, Eb5, 0.46, 2); key(T.still, F5, 0.54, 2.6, { exact: true });
  key(T.still, F4, 0.36, 2.6); roll(T.still, [Gb2, Db3, Bb3], 0.46, 2.6, 0.02);
  low(Gb1, T.still, T.stillOut - 0.2, 0.11, 0.15, 0.9);
  chord([Gb2, Db3, F3, Ab3, Bb3], T.still - 0.25, T.stillOut, 0.72, { att: 0.5, rel: 1.1, bright: 1.25 });
  key(T.still + 2 * h, Bb4, 0.4, 2); key(T.still + 3 * h, Ab4, 0.36, 1.9); }

// 4. Nora. Thin, and thinner
{ const [a, b] = spoken('p2'), sat = word('p2', /^sat/i, 0.5), hill = word('p2', /^hill/i, 0.9);
  key(C.msgSheet, Eb3, 0.3, 2); key(C.msgSheet + 0.03, Bb3, 0.26, 2);
  chord([Eb3, Bb3], a - 0.2, sat, 0.42, { att: 0.8, rel: 0.9 });
  key(sat, Db4, 0.3, 1.8); key(lerp(sat, hill, 0.55), Gb4, 0.28, 1.4);
  key(hill, Ab2, 0.25, C.card + 0.25 - hill); key(hill + 0.02, Eb4, 0.2, C.card + 0.25 - hill);
  chord([Ab2, Eb3, Db4], sat, C.card - 0.1, 0.4, { att: 0.8, rel: 0.5 });
  key(C.card, Ab3, 0.26, 0.3); }

// the hold: one string, drawn a few cents tighter until the click
{ const a = C.card + 0.15, b = C.click, i0 = Math.round(a * SR), i1 = Math.round((b + 0.35) * SR), ph = [0, 0, 0, 0, 0, 0];
  const d = ph.map((_, j) => Object.assign(drift(900 + j, 1.1), { v: 1, s: 1 })), n = rng(77), q = new SVF().set(hz(Ab3) * 3, 18);
  for (let i = i0; i < i1; i++) { const t = i / SR, x = clamp((t - a) / (b - a));
    const f = hz(Ab3) * Math.pow(2, (5 * x + 0.8 * Math.sin(TAU * 4.6 * t) * x) / 1200);
    const e = 0.0022 * ramp(t, a, a + 1.1) * (0.75 + 0.5 * x) * (1 - ramp(t, b, b + 0.3));
    let s = 0; for (let j = 0; j < 6; j++) { ph[j] += TAU * f * (j + 1) * (1 + 0.00008 * (j + 1) * (j + 1)) / SR; if (i % 32 === 0) d[j].v = 1 + 0.35 * d[j](t);
      s += Math.sin(ph[j]) * [1, 0.42, 0.3, 0.12, 0.09, 0.03][j] * (d[j].s += (d[j].v - d[j].s) * 0.001); }
    if (i % 64 === 0) q.set(f * 3, 18); q.run(n() * 2 - 1);
    thread[i] = e * (s + 0.5 * q.bp); }
  const pluck = (t, m, lv) => { const i0 = Math.round(t * SR), w = TAU * hz(m) / SR; for (let i = 0; i < 2.5 * SR; i++) { let s = 0; for (let j = 1; j <= 8; j++) s += Math.sin(w * j * (1 + 0.0001 * j * j) * i) * Math.sin(Math.PI * j * 0.18) / j * Math.exp(-i * (0.6 + 0.5 * j) / SR / 0.5); thread[i0 + i] += lv * s * Math.min(1, i / 96); } };
  pluck(T.hold + 0.3, Ab3, 0.035); pluck(C.click + 0.03, Ab3, 0.05); }

// 5. let go
{ const M = C.msgLift, [a, b] = spoken('p3'), W = C.windSheet, [dA, dB] = C.dusk;
  roll(M, [Gb2, Db3, Bb3], 0.44, 2.3, 0.035); low(Gb1, M, a - 0.3, 0.11, 0.3, 1);
  key(M + 0.32, Ab4, 0.4, 2); key(M + 0.62, Eb5, 0.42, 2); key(M + 0.95, Ab5, 0.34, 2.2);
  chord([Gb2, Db3, F3, Bb3], M - 0.1, a, 0.72, { att: 0.7, rel: 1.4, bright: 1.15 });
  chord([Bb2, F3, Db4], a - 0.4, dA, 0.45, { att: 1, rel: 1.6 });
  key(W, Bb2, 0.3, 2.4); key(W + 0.03, F3, 0.26, 2.4); key(b + 0.25, Db4, 0.28, 2.2);
  // dusk: the light leaves the chord from the top down
  key(dA + 0.1, Eb3, 0.28, 3); key(lerp(dA, dB, 0.5), Bb3, 0.24, 3);
  chord([Eb3, Bb3], dA - 0.2, T.barely, 0.34, { att: 1.4, rel: 2.2, bright: 0.7 });
  const g = (T.barelyOut - T.barely) / 3;                              // two strands only, the third is missing
  key(T.barely, Ab3, 0.22, 3); key(T.barely + g, Eb4, 0.19, 3); }

// 6. the wind picks up, dawn, the climb
const bars = Math.max(2, Math.round((morB - pullA) / 1.98)), beat = (morB - pullA) / (bars * 3), B = k => pullA + k * beat;
{ const G = T.barelyOut, up = curve([[C.gust, 0.12], [C.reveal[0], 0.42], [C.fill, 0.8], [pullA, 1]]);
  chord([Eb2, Bb2, Gb3], C.gust, C.fill - 0.1, 0.8, { att: 1.6, rel: 0.6, shape: up });
  chord([Db4, F4], C.reveal[0] - 0.2, C.fill, 0.55, { att: 1.2, rel: 0.6, shape: up, bright: 1.2 });
  chord([Ab2, Eb3, Gb3, C4, Eb4], C.fill - 0.15, pullA, 0.72, { att: 0.35, rel: 0.45, shape: up, bright: 1.3 });
  low(Eb2, C.gust + 0.5, C.fill - 0.05, 0.09, 2, 0.3); low(Ab1, C.fill, pullA - 0.03, 0.15, 0.15, 0.12);
  // quavers gather from the start of the reveal, backwards from the downbeat
  const ns = [Eb3, Bb3, Db4, Gb4, F4, Db4], first = Math.ceil((C.reveal[0] - pullA) / (beat / 2) - 0.05), last = Math.round((C.fill - pullA) / (beat / 2));
  let j = 0; for (let k = first; k < last; k++, j++) key(B(k / 2), ns[j % 6], 0.26 + 0.2 * j / Math.max(1, last - first), 1.6);
  [Ab2, Eb3, C4, Gb4].forEach((m, i) => key(C.fill + i * (pullA - C.fill) / 4, m, 0.42 + 0.04 * i, 1.4));
  // the rise: first strand when the colour comes, third as the view opens
  key(C.fill, Ab4, 0.56, 1.5); key(C.fill, Ab3, 0.42, 1.5); key((C.fill + pullA) / 2, Eb5, 0.62, 1.4); key((C.fill + pullA) / 2, Eb4, 0.46, 1.4); }

// 7. wide open
{ const H = [ // root, chord, left hand, inner line
    { r: Gb1, c: [Gb2, Db3, F3, Ab3, Db4], l: [Gb2, Db3, Ab3, Bb3, Ab3, Db3], i: Bb3 },
    { r: F1, c: [F2, Ab3, Db4, Eb4], l: [F2, Ab3, Db4, Eb4, Db4, Ab3], i: C4 },
    { r: Bb1, c: [Bb2, F3, Ab3, Db4], l: [Bb2, F3, Ab3, Db4, Ab3, F3], i: Db4 },
    { r: Ab1, c: [Ab2, Eb3, Ab3, Eb4], l: [Ab2, Eb3, Ab3, Db4, C4, Eb3], i: Eb4 }];
  for (let b = 0; b < bars; b++) { const h = H[bars - b <= 4 ? 4 - (bars - b) : b % 2], a = B(b * 3), z = B(b * 3 + 3), w = b === bars - 1 ? 0.86 : 1;
    low(h.r, a, z - 0.06, 0.165 * w, 0.05, 0.16); low(h.r + 12, a, z - 0.06, 0.07, 0.05, 0.16);
    key(a, h.r, 0.42 * w, 2); key(a + 0.012, h.r + 12, 0.46 * w, 2);
    chord(h.c, a - 0.12, z - 0.05, 0.86 * w, { att: 0.3, rel: 0.45, bright: 2 });
    chord([F4, Ab4, (bars - b) % 2 ? Eb5 : Db5], a - 0.1, z - 0.05, 0.55 * w, { att: 0.5, rel: 0.5, bright: 2.2, wide: 1.2 });
    bow(h.i + 12, a - 0.08, z, 0.62, { att: 0.45, rel: 0.5, bright: 1.7 });
    h.l.forEach((m, i) => { if (i) key(B(b * 3 + i / 2), m, (i % 2 ? 0.56 : 0.6) * w, 1.5, { pan: 0.1, gain: 1.4 }); });
    [0, 2, 4].forEach(i => key(B(b * 3 + i / 2), h.c[h.c.length - 1] + 12 * (i === 4 ? 0 : 0), 0.32, 1.2, { pan: 0.3 }));
  }
  const E = bars * 3, oct = (k, m, v, d) => { key(B(k), m, v, d, { exact: true, gain: 1.45 }); key(B(k) + 0.006, m - 12, v * 0.7, d); };
  oct(0, F5, 0.8, 2.6);                                                // top of the rise
  oct(3, Bb5, 0.74, 1.4); oct(4, Ab5, 0.7, 1.6); oct(6, Db5, 0.74, 1.4);   // the answer, over a chord that does not let it rest
  oct(E - 5, Ab4, 0.56, 1.3); oct(E - 4, Eb5, 0.64, 1.3); oct(E - 3, F5, 0.7, 1.2);
  oct(E - 2, Bb4, 0.58, 1); oct(E - 1, Ab4, 0.54, 1);
}
// 8. home
{ const R = morB, end = C.fadeEnd;
  key(R, Db5, 0.5, 4, { exact: true }); key(R, Db4, 0.46, 4);
  roll(R, [Db2, Ab2, F3, Ab3], 0.5, 4.2, 0.018); low(Db2, R, C.tagline + 0.6, 0.15, 0.06, 2.6); low(Db2 - 12, R, C.tagline, 0.05, 0.08, 2);
  chord([Db3, Ab3, Eb4, F4], R - 0.15, C.small, 0.7, { att: 0.35, rel: 2.6, bright: 1.15 });
  roll(C.title + 0.42, [F4, Ab4, F5], 0.42, 2.6, 0.035);
  const g = (C.small - C.tagline) / 2;
  key(C.tagline, Ab4, 0.36, 2.4); key(C.tagline + g, Db5, 0.38, 4.5);   // the last word
  key(C.small + g * 0.6, Db3, 0.26, 4); key(C.small + g * 0.6 + 0.03, Ab3, 0.24, 4);
  bow(Db3, C.small - 0.5, end - 1.4, 0.6, { att: 1.5, rel: 2, bright: 0.8 }); }
log('score');

// ================= SOUND DESIGN =================
{ // breath before the first word, then three strands with each rise
  rise(0.15, T.line1 + 1.5, 0.085, 100, { lo: 49, hi: 61, peak: 0.5 });
  rise(T.line1 + 0.6, T.line2 + 0.3, 0.05, 110, { lo: 53, hi: 63, pan: -0.2 });
  rise(T.line2 - 0.2, T.line2out + 0.5, 0.065, 120, { lo: 56, hi: 68, pan: 0.15 });
  rise(T.line2out - 0.25, C.archForm + 0.7, 0.11, 130, { lo: 61, hi: 77, peak: 0.45 });
  [-0.5, 0, 0.5].forEach((p, i) => rise(C.archForm - 0.35 + i * 0.12, C.archForm + 0.75 + i * 0.1, 0.05, 140 + i * 9, { lo: 58 + i * 5, hi: 70 + i * 5, pan: p }));
  // pen
  const P = 0.2;
  pen(K, 0.70, P, 0.2, 200, 4); pen(K + 0.65, 0.2, P * 0.8, 0.3, 210, 1); pen(K + 0.86, 0.19, P * 0.8, 0.25, 220, 1);
  pen(K + 1.0, 0.6, P * 0.75, 0.3, 230, 5); pen(K + 1.3, 0.5, P * 0.8, 0.4, 240, 1);
  [0, 0.16, 0.32].forEach((d, i) => pen(K + 1.74 + d, 0.34, P * 0.5, 0.6, 250 + i * 10, 1));
  // sheet and its four lines
  paper(S, 0.45, 0.13, -0.35, 300, { lo: 800 });
  [0.5, 0.8, 1.1, 1.35].forEach((d, i) => typed(S + d, 5, 0.25, 0.042, -0.45, 320 + i, 56 + (i % 2) * 5));
  // up and away
  rise(C.liftOut - 0.15, C.liftOut + 1.5, 0.12, 340, { lo: 58, hi: 75, peak: 0.45 });
  paper(C.liftOut, 1.25, 0.075, 0.1, 350, { flutter: 9, lo: 700, up: 2, drift: 0.3 });
  rise(T.stillOut - 0.4, T.stillOut + 0.8, 0.05, 360, { lo: 61, hi: 73 });
  // message
  paper(C.msgSheet, 0.45, 0.12, 0, 400, { lo: 800 });
  const v = voice.p2; v.words.forEach(([w, at], i) => { if (!i) return; const n = Math.min(5, w.replace(/\W/g, '').length), next = v.words[i + 1]?.[1] ?? v.end + 0.15;
    typed(v.at + at + 0.14, n, Math.min(n * 0.052, Math.max(0.06, next - at)), 0.04, -0.12, 420 + i, 56 + (i % 3 === 1 ? 5 : 0)); });
  paper(C.card, 0.34, 0.06, 0.15, 450, { lo: 600, peak: 0.5, drift: -0.15 }); thud(C.card + 0.08, 0.06, 0);
  // click, and the sheet goes
  mouse(C.click, 0.092);
  paper(C.msgLift, 1.5, 0.12, 0, 500, { flutter: 11, lo: 650, up: 2.2, peak: 0.2, drift: 0.45 });
  rise(C.msgLift - 0.05, C.msgLift + 1.8, 0.12, 510, { lo: 56, hi: 75, peak: 0.35 });
  paper(C.windSheet, 0.5, 0.11, 0, 530, { lo: 800 });
}
{ // night air, then weather
  const [dA, dB] = C.dusk, n1 = drift(601, 0.6), n2 = drift(602, 0.9), n3 = drift(603, 0.35);
  wind(dA, pullA, t => 0.03 * ramp(t, dA, dB) * (1 - ramp(t, C.reveal[0], pullA)) * (0.85 + 0.2 * n1(t)),
    [{ f: t => 240 * (1 + 0.2 * n2(t)), q: 0.8, g: 1 }, { f: t => hz(68) * (1 + 0.05 * n1(t)), q: 4, g: 0.28 }, { f: () => 4200, q: 0.7, g: 0.16 }], t => 0.3 * n3(t), 610, 0.5, 90);
  const g1 = drift(621, 0.55), g2 = drift(622, 1.7), g3 = drift(623, 0.9), g4 = drift(624, 3.2);
  const body = curve([[C.gust - 0.3, 0], [C.gust + 0.7, 0.4], [C.reveal[0] - 0.2, 0.42], [C.fill, 0.8], [pullA + 0.6, 1], [pullB, 0.85], [C.push[0] + 0.6, 0.75], [morA, 0.5], [morB, 0.06], [C.tagline, 0]]);
  const gusty = t => 0.78 + 0.28 * g1(t) + 0.12 * g2(t);
  wind(C.gust - 0.3, C.tagline, t => 0.21 * body(t) * gusty(t),
    [{ f: t => 300 * (1 + 0.5 * body(t)) * (1 + 0.28 * g1(t)), q: 1.1, g: 1 }, { f: t => hz(68) * Math.pow(2, 0.18 * g3(t)), q: 4.5, g: 0.35 },
     { f: t => hz(80) * Math.pow(2, 0.22 * g2(t)), q: 5, g: 0.2 }, { f: t => 1700 * (1 + 0.3 * g1(t)), q: 0.9, g: 0.11 }], t => 0.45 * g3(t), 630, 0.55, 80);
  // buffeting, felt rather than heard
  wind(C.gust, C.morph[1], t => 0.3 * body(t) * Math.pow(clamp(0.45 + 0.5 * g4(t) + 0.25 * g1(t)), 1.6),
    [{ f: t => 95 + 25 * g2(t), q: 1.3, g: 0.6 }], t => 0.25 * g3(t), 640, 0.12, 45);
  // cloth: irregular flaps, only once we are up beside the kite
  const cl = curve([[C.reveal[1] - 0.9, 0], [C.reveal[1], 1], [lerp(pullA, pullB, 0.6), 0.35], [C.push[0], 0.35], [lerp(C.push[0], C.push[1], 0.7), 0.85], [morA, 0.8], [lerp(morA, morB, 0.75), 0]]);
  const r = rng(650); let p = 0, last = pullA, amp = 1, cyc = -1;
  wind(C.reveal[1] - 0.9, morB, t => { p += 8.6 * (1 + 0.35 * g2(t)) * Math.max(0, t - last); last = t; const c = Math.floor(p); if (c !== cyc) { cyc = c; amp = 0.35 + 0.65 * r(); }
    const x = p - c; return 0.2 * cl(t) * amp * Math.pow(Math.sin(Math.PI * Math.pow(x, 0.6)), 2); },
    [{ f: t => 760 + 160 * g2(t), q: 1, g: 1 }, { f: t => 2500 + 500 * g3(t), q: 0.9, g: 0.35 }], t => 0.15 + 0.2 * g3(t), 660, 0.4, 160);
}
log('effects');

// ---------- room: 16-line modulated feedback network ----------
function reverb(inL, inR, { pre = 0.026, rt = 3.4, damp = 4200, size = 1, lowcut = 110 } = {}) {
  const out = stereo(), M = 16, base = [1423, 1559, 1693, 1811, 1949, 2083, 2213, 2339, 2473, 2609, 2749, 2879, 3023, 3163, 3301, 3449].map(x => x * size * 1.12);
  const SZ = 8192, MASK = SZ - 1, buf = base.map(() => new Float64Array(SZ)), lp = new Float64Array(M), g = base.map(d => Math.pow(10, -3 * d / SR / rt));
  const al = 1 - Math.exp(-TAU * damp / SR), dl = new Float64Array(M), v = new Float64Array(M);
  // input diffusion
  const ap = [[142, 107, 379, 277].map(x => x | 0), [151, 113, 367, 269]].map(a => a.map(n => ({ b: new Float64Array(n), i: 0, n })));
  const diff = (c, x) => { for (const a of ap[c]) { const d = a.b[a.i], y = d - 0.62 * x; a.b[a.i] = x + 0.62 * y; if (++a.i === a.n) a.i = 0; x = y; } return x; };
  const pd = Math.round(pre * SR), hl = new SVF().set(lowcut, 0.6), hr = new SVF().set(lowcut, 0.6), ol = new SVF().set(7500, 0.6), or = new SVF().set(7500, 0.6);
  const sg = Array.from({ length: M }, (_, i) => [(i & 1) ? -1 : 1, (i & 2) ? -1 : 1, (i & 4) ? -1 : 1, (((i >> 1) ^ (i >> 2) ^ (i >> 3)) & 1) ? -1 : 1]);
  for (let i = 0; i < N; i++) {
    if ((i & 31) === 0) for (let j = 0; j < M; j++) dl[j] = base[j] + 7 * Math.sin(TAU * (0.23 + 0.061 * j) * i / SR + j * 1.7);
    const xl = i >= pd ? diff(0, hl.run(inL[i - pd])) : 0, xr = i >= pd ? diff(1, hr.run(inR[i - pd])) : 0;
    let sum = 0, L = 0, R = 0;
    for (let j = 0; j < M; j++) { const d = dl[j], k = d | 0, f = d - k, b = buf[j], a = b[(i - k) & MASK], c = b[(i - k - 1) & MASK];
      lp[j] += al * ((a + (c - a) * f) - lp[j]); const s = lp[j] * g[j]; v[j] = s; sum += s;
      L += s * sg[j][1]; R += s * sg[j][3]; }
    sum *= 2 / M;
    for (let j = 0; j < M; j++) buf[j][i & MASK] = v[j] - sum + ((j & 1) ? xr : xl) * sg[j][2] * 0.35;
    ol.run(L * Math.SQRT1_2); or.run(R * Math.SQRT1_2); out[0][i] = ol.lp; out[1][i] = or.lp;
  }
  return out;
}

// ---------- voice ----------
function readWav(f) {
  const b = fs.readFileSync(f); let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) { const id = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4); if (id === 'fmt ') fmt = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') { data = b.subarray(p + 8, Math.min(b.length, p + 8 + n)); break; } p += 8 + n + (n & 1); }
  const by = fmt.bits / 8, n = Math.floor(data.length / by / fmt.ch), x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = fmt.bits === 32 ? data.readFloatLE(i * by * fmt.ch) : fmt.bits === 16 ? data.readInt16LE(i * by * fmt.ch) / 32768 : data.readIntLE(i * 3 * fmt.ch, 3) / 8388608;
  return { x, sr: fmt.sr };
}
function resample(x, sr) {                 // windowed sinc, 64 taps a side, no time shift
  const ratio = SR / sr, n = Math.round(x.length * ratio), y = new Float64Array(n), H = 64, cut = Math.min(1, ratio) * 0.97;
  for (let i = 0; i < n; i++) { const c = i / ratio, k0 = Math.floor(c); let s = 0;
    for (let k = k0 - H + 1; k <= k0 + H; k++) { if (k < 0 || k >= x.length) continue; const d = c - k, w = 0.42 + 0.5 * Math.cos(Math.PI * d / H) + 0.08 * Math.cos(2 * Math.PI * d / H);
      s += x[k] * w * (Math.abs(d) < 1e-9 ? cut : Math.sin(Math.PI * d * cut) / (Math.PI * d)); } y[i] = s; }
  return y;
}
const biquad = (x, b0, b1, b2, a1, a2) => { const y = new Float64Array(x.length); let p = 0, q = 0; for (let i = 0; i < x.length; i++) { const v = x[i], o = b0 * v + p; p = b1 * v - a1 * o + q; q = b2 * v - a2 * o; y[i] = o; } return y; };
const kw = x => biquad(biquad(x, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), 1, -2, 1, -1.99004745483398, 0.99007225036621);
function lufs(chs) {                       // BS.1770 integrated, gated
  const st = 4800, sums = []; for (const c of chs) { const y = kw(c); for (let b = 0; (b + 1) * st <= y.length; b++) { let s = 0; for (let i = b * st; i < (b + 1) * st; i++) s += y[i] * y[i]; sums[b] = (sums[b] ?? 0) + s / st; } }
  const bl = []; for (let i = 0; i + 4 <= sums.length; i++) bl.push((sums[i] + sums[i + 1] + sums[i + 2] + sums[i + 3]) / 4);
  const L = p => -0.691 + 10 * Math.log10(Math.max(p, 1e-15)), mean = a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
  const a = bl.filter(p => L(p) > -70), rel = L(mean(a)) - 10; return L(mean(a.filter(p => L(p) > rel)));
}
const vox = new Float64Array(N), VOICE = -17.0;
for (const v of C.voice) {
  const { x, sr } = readWav(path.join(ROOT, 'audio', v.id + '.wav')); let y = resample(x, sr);
  const f = new SVF().set(85, 0.707); for (let i = 0; i < y.length; i++) y[i] = f.run(y[i]);   // gentle high-pass
  let g = db(VOICE - lufs([y, y])); for (let i = 0; i < y.length; i++) y[i] *= g;
  let e = 0; const at = Math.exp(-1 / (0.006 * SR)), re = Math.exp(-1 / (0.14 * SR)), th = db(-16);   // light levelling, 2:1
  for (let i = 0; i < y.length; i++) { const a = Math.abs(y[i]); e = a > e ? a + (e - a) * at : a + (e - a) * re; if (e > th) y[i] *= Math.pow(th / e, 0.5); }
  { // sibilants: the band is filtered forwards and backwards, so it has no phase shift and really cancels when subtracted
    const pass = x => { const h = new SVF().set(4300, 0.6), o = new Float64Array(x.length); for (let i = 0; i < x.length; i++) o[i] = h.run(x[i]); return o.reverse(); }, s = pass(pass(y));
    const G = new Float64Array(y.length), LK = 96, lim = db(-29); let q = 0; const a1 = Math.exp(-1 / (0.001 * SR)), r1 = Math.exp(-1 / (0.03 * SR));
    for (let i = 0; i < y.length; i++) { const a = Math.abs(s[i]); q = a > q ? a + (q - a) * a1 : a + (q - a) * r1; G[i] = q > lim ? Math.max(0.32, Math.pow(lim / q, 0.7)) : 1; }
    let e = 1; for (let i = 0; i < y.length; i++) { e += ((G[Math.min(y.length - 1, i + LK)]) - e) * 0.02; y[i] -= s[i] * (1 - e); } }
  g = db(VOICE - lufs([y, y])); const i0 = Math.round(v.at * SR), ea = Math.min(0.15, v.words[0][1] * 0.6) * SR, ez = clamp((y.length / SR - v.end) * 0.6, 0.012, 0.25) * SR;
  for (let i = 0; i < y.length && i0 + i < N; i++) vox[i0 + i] += y[i] * g * smooth(i / ea) * smooth((y.length - i) / ez);
}
log('voice');

// ---------- mix ----------
const REV = 0.34, MUSIC = 1.0, FX = 1.9, PIANO = 1.9, PAD = 0.4, SUB = 0.62;
const music = stereo(); const mIn = stereo();
const hp = [new SVF().set(38, 0.7), new SVF().set(38, 0.7)];
for (let i = 0; i < N; i++) for (let c = 0; c < 2; c++) { const p = PIANO * piano[c][i], q = PAD * pad[c][i]; music[c][i] = p + q + SUB * sub[i]; mIn[c][i] = p + q; }
const mw = reverb(mIn[0], mIn[1], { lowcut: 210 }), fw = reverb(fxWet[0], fxWet[1], { rt: 2.4, pre: 0.014, damp: 5000, lowcut: 180 });
const vs = new Float64Array(N); vs.set(vox); const vw = reverb(vs, vs, { rt: 0.7, size: 0.55, pre: 0.009, damp: 3800, lowcut: 220 });
const thr = new Float64Array(N); thr.set(thread); const tw = reverb(thr, thr, { rt: 2 });
log('rooms');

// ducking: open words, joined and smoothed both ways so it moves before the voice does
const CR = 480, cn = Math.ceil(N / 100) + 1; let act = new Float64Array(cn);
for (let k = 0; k < cn; k++) { let s = 0, n = 0; for (let i = k * 100; i < Math.min(N, k * 100 + 100); i++, n++) s += vox[i] * vox[i]; act[k] = n && s / n > db(-42) ** 2 ? 1 : 0; }
{ const d = new Float64Array(cn), w = Math.round(0.17 * CR); for (let k = 0; k < cn; k++) if (act[k]) for (let j = Math.max(0, k - Math.round(w * 0.8)); j < Math.min(cn, k + w * 1.5); j++) d[j] = 1; act = d;
  for (let p = 0; p < 2; p++) { const o = new Float64Array(cn), h = Math.round(0.07 * CR); let s = 0; for (let k = -h; k < cn; k++) { s += (act[k + h] ?? 0) - (act[k - h - 1] ?? 0); if (k >= 0) o[k] = s / (2 * h + 1); } act = o; } }
const duckAt = i => { const x = i / 100, k = x | 0; return act[k] + ((act[k + 1] ?? act[k]) - act[k]) * (x - k); };
const hushM = t => t < C.click ? 1 - ramp(t, C.card + 0.12, hushA + 0.12) : 1;         // the whole room holds its breath
const fade = t => t < C.fadeEnd ? Math.pow(1 - ramp(t, C.small + 3.2, C.fadeEnd), 1.15) : 0;
const swell = curve([[0, 1.1], [T.line2, 1.05], [T.line2out, 0.95], [C.archForm, 0.75], [spoken('p1')[0], 0.95], [T.still, 0.85], [T.stillOut, 0.85], [C.msgLift, 0.8], [spoken('p3')[0], 0.9], [C.dusk[0], 0.75], [C.gust, 0.75], [C.fill, 0.92], [pullA, 0.9], [pullB, 0.9], [C.push[0] + 0.4, 0.86], [morA, 0.84], [morB, 0.95], [C.tagline, 1]]);
const DUCK_M = db(-2), DUCK_F = db(-2), CARVE = 0.5;
const stem = { voice: stereo(), music: stereo(), fx: stereo() };
const OPEN = curve([[C.fill, 0], [pullA, 0.5], [C.push[0], 0.5], [morB, 0.25], [C.tagline, 0]]), air = [0, 0];
const cv = [0, 1, 2, 3].map(() => new SVF().set(1150, 0.32));
for (let i = 0; i < N; i++) {
  const t = i / SR, d = duckAt(i), fd = fade(t), hm = hushM(t), dm = lerp(1, DUCK_M, d) * hm * swell(t) * MUSIC, df = lerp(1, DUCK_F, d) * hm * FX;
  for (let c = 0; c < 2; c++) {
    let m = hp[c].run(music[c][i] + REV * mw[c][i]), f = fx[c][i] + 0.4 * fw[c][i];
    air[c] += 0.28 * (m - air[c]); m += OPEN(t) * (m - air[c]);              // gentle shelf above about 2.5 kHz
    cv[c].run(m); cv[c + 2].run(f);
    m -= cv[c].bp * CARVE * d; f -= cv[c + 2].bp * CARVE * 0.9 * d;      // dip only where speech lives
    stem.music[c][i] = (m * dm + thread[i] + 0.35 * tw[c][i]) * fd; stem.fx[c][i] = f * df * fd;
    stem.voice[c][i] = (vox[i] + 0.05 * vw[c][i]) * fd;
  }
}
for (const s of Object.values(stem)) for (const c of s) { const h = new SVF().set(18, 0.7); for (let i = 0; i < N; i++) c[i] = h.run(c[i]) * Math.min(1, i / 480, i >= Math.round(C.fadeEnd * SR) ? 0 : 1); }

// ---------- master: one gain, then a 4x look-ahead limiter shared by all stems ----------
const LU = -16, CEIL = db(-1.6), PH = [1, 2, 3].map(p => { const h = []; for (let k = -15; k <= 16; k++) { const d = p / 4 - k; h.push(Math.sin(Math.PI * d) / (Math.PI * d) * (0.5 + 0.5 * Math.cos(Math.PI * d / 16.5))); } return h; });
const sum = c => { const o = new Float64Array(N), [a, b, d] = [stem.voice[c], stem.music[c], stem.fx[c]]; for (let i = 0; i < N; i++) o[i] = a[i] + b[i] + d[i]; return o; };
const raw = [sum(0), sum(1)];
function limiter(g) {
  const need = new Float64Array(N).fill(1); let any = false, floor = CEIL * 0.7;
  for (const x of raw) for (let i = 16; i < N - 17; i++) { let p = Math.abs(x[i]) * g; if (p > floor || Math.abs(x[i + 1]) * g > floor) for (const h of PH) { let s = 0; for (let k = 0; k < 32; k++) s += h[k] * x[i - 15 + k]; p = Math.max(p, Math.abs(s) * g); }
    if (p > CEIL) { need[i] = Math.min(need[i], CEIL / p); any = true; } }
  if (!any) return need;
  const LA = 240, mn = new Float64Array(N), q = new Int32Array(N); let h = 0, e = 0;           // sliding minimum, then smoothing
  for (let i = 0; i < N + LA; i++) { if (i < N) { while (e > h && need[q[e - 1]] >= need[i]) e--; q[e++] = i; } while (q[h] < i - 2 * LA) h++; if (i >= LA) mn[i - LA] = need[q[h]]; }
  const rel = Math.exp(-1 / (0.09 * SR)); let v = 1; for (let i = 0; i < N; i++) { v = mn[i] < v ? mn[i] : 1 - (1 - v) * rel; v = Math.min(v, mn[i]); mn[i] = v; }
  const o = new Float64Array(N); let s = LA; for (let i = -LA; i < N; i++) { s += (mn[i + LA] ?? 1); if (i - LA - 1 >= -LA) s -= (mn[i - LA - 1] ?? 1); if (i >= 0) o[i] = Math.min(1, s / (2 * LA + 1)); }
  return o;
}
let gain = db(LU - lufs(raw)), lim;
for (let k = 0; k < 4; k++) { lim = limiter(gain); const L = lufs(raw.map(x => x.map((s, i) => s * gain * lim[i]))); log(`master pass ${k}: ${L.toFixed(2)} LUFS, gain ${todb(gain).toFixed(2)} dB, limiter max ${todb(lim.reduce((a, b) => Math.min(a, b), 1)).toFixed(2)} dB at ${(lim.reduce((m, x, i) => x < lim[m] ? i : m, 0) / SR).toFixed(2)} s`); if (Math.abs(L - LU) < 0.02) break; gain *= db(LU - L); }
function write(name, chs) {                // 24 bit
  const b = Buffer.alloc(44 + N * 6); b.write('RIFF', 0); b.writeUInt32LE(36 + N * 6, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 6, 28); b.writeUInt16LE(6, 32); b.writeUInt16LE(24, 34); b.write('data', 36); b.writeUInt32LE(N * 6, 40);
  for (let i = 0, p = 44; i < N; i++) for (let c = 0; c < 2; c++, p += 3) b.writeIntLE(Math.round(clamp(chs[c][i], -1, 0.9999999) * 8388607), p, 3);
  fs.writeFileSync(path.join(ROOT, 'work', name), b);
}
const done = {}; for (const [k, s] of Object.entries(stem)) { done[k] = s.map(x => x.map((v, i) => v * gain * lim[i])); write(`stem_${k}.wav`, done[k]); }
write('mix.wav', [0, 1].map(c => done.voice[c].map((v, i) => v + done.music[c][i] + done.fx[c][i])));
log('written work/mix.wav');
