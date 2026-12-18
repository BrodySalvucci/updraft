// Updraft animated demo: score, sound design, voice, mix and master.
// Plain node, no packages. Reads src/cues.json + audio/<id>.wav, writes work/mix.wav and three stems.
// 120 bpm, D major. Every time is derived from cues.json; the bar grid is counted from 0.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/cues.json'), 'utf8'));
const SR = 48000, N = Math.round(C.duration * SR), TAU = Math.PI * 2, T0 = Date.now();
const BEAT = 60 / C.bpm, S16 = BEAT / 4, BAR = BEAT * 4, SWING = 0.15;   // swing: odd 16ths arrive 15% of a 16th late
const log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1).padStart(5) + 's', ...a);

// ---------- helpers ----------
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, x) => a + (b - a) * x;
const db = d => Math.pow(10, d / 20), todb = x => 20 * Math.log10(Math.max(x, 1e-12));
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
const stereo = () => [new Float64Array(N), new Float64Array(N)];
const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pans = p => { const a = (clamp(p, -1, 1) + 1) * Math.PI / 4; return [Math.cos(a) * Math.SQRT2, Math.sin(a) * Math.SQRT2]; };
const curve = pts => t => { if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], smooth((t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])));
  return pts[pts.length - 1][1]; };
class SVF {                                // zero-delay state variable filter
  constructor(f, q) { this.a = this.b = this.lp = this.bp = 0; if (f) this.set(f, q); }
  set(f, q) { this.g = Math.tan(Math.PI * Math.min(f, SR * 0.45) / SR); this.k = 1 / q; this.d = 1 / (1 + this.g * (this.g + this.k)); return this; }
  run(x) { const hp = (x - (this.g + this.k) * this.a - this.b) * this.d, bp = this.g * hp + this.a; this.a = this.g * hp + bp;
    const lp = this.g * bp + this.b; this.b = this.g * bp + lp; this.lp = lp; this.bp = bp * this.k; return hp; }
}
let seed = 1; const R = () => rng(seed++ * 7919 + 13);
// Render len samples from fn(i, t) -> mono, placed with pan and optional send
function put(bus, t, dur, pan, fn, width = 0) {
  const i0 = Math.round(t * SR), len = Math.min(N - i0, Math.round(dur * SR)), [pl, pr] = pans(pan), tail = Math.min(len, 400), dly = Math.round(width * SR);
  for (let i = 0; i < len; i++) { const j = i0 + i; if (j < 0) continue; const s = fn(i, i / SR) * Math.min(1, (len - i) / tail); bus[0][j] += s * pl; if (j + dly < N) bus[1][j + dly] += s * pr; }
}

// ---------- buses ----------
const B = { kick: stereo(), drums: stereo(), top: stereo(), bass: stereo(), keys: stereo(), stab: stereo(), gtr: stereo(), pad: stereo() };
const fx = stereo(), fxr = stereo();        // fxr: effects that also go to the room

// ---------- drums ----------
function kick(t, v) {
  const r = R(), q = new SVF(2600, 0.8), f1 = 49 + r(), top = 120 + 70 * v; let ph = 0;
  put(B.kick, t, 0.3, 0, (i, s) => { ph += TAU * (f1 + top * Math.exp(-s / 0.016) + 26 * Math.exp(-s / 0.06)) / SR;
    q.run((r() * 2 - 1) * Math.exp(-s / 0.0035));
    const e = Math.min(1, i / 40) * Math.exp(-Math.pow(s / 0.135, 1.5)), x = Math.sin(ph) * e;
    return v * (Math.tanh(1.9 * x) * 0.78 + q.bp * 0.32 * v + Math.sin(2 * ph) * e * 0.07); });
}
function snap(t, v, pan = 0.1) {           // three people's fingers, slightly apart
  for (let p = 0; p < 3; p++) { const r = R(), f = 1750 * (1 + 0.16 * (p - 1) + 0.05 * r()), a = new SVF(f, 5), b = new SVF(f * 1.72, 4), h = new SVF(900, 0.7), dt = p ? 0.003 + r() * 0.009 : 0, g = [1, 0.55, 0.5][p] * v;
    put(B.drums, t + dt, 0.16, pan + [0, -0.55, 0.6][p], (i, s) => { const n = (r() * 2 - 1) * (Math.exp(-s / 0.0022) + (s > 0.009 ? 0.8 * Math.exp(-(s - 0.009) / 0.016) : 0));
      a.run(n); b.run(n); return g * Math.min(1, i / 12) * h.run(a.bp * 1.5 + b.bp * 1.0 + n * 0.09); }); }
}
function clap(t, v, wide = 0.55) {
  for (let p = 0; p < 2; p++) { const r = R(), a = new SVF(1150 + 250 * p + 80 * r(), 1.5), b = new SVF(2500 + 300 * r(), 1.1), h = new SVF(520, 0.7), o = [0, 0.008 + r() * 0.003, 0.017 + r() * 0.004, 0.026];
    put(B.drums, t - 0.004 + 0.002 * p, 0.26, p ? wide : -wide, (i, s) => { let e = 0; for (const k of o) if (s >= k) e = Math.max(e, Math.exp(-(s - k) / (k === 0.026 ? 0.045 : 0.004)));
      const n = (r() * 2 - 1) * e; a.run(n); b.run(n); return v * 0.75 * h.run(a.bp * 0.9 + b.bp * 0.75 + n * 0.1); }); }
}
function shaker(t, v, pan = 0.32) {
  const r = R(), h = new SVF(4300 + 1800 * v, 0.8), l = new SVF(11500, 0.6), at = 0.016 - 0.008 * v, dc = 0.018 + 0.026 * v;
  put(B.top, t - at, 0.13, pan, (i, s) => { const g = r(); l.run(h.run((g < 0.35 ? g * 5.7 - 1 : 0)) * (s < at ? (s / at) ** 2 : Math.exp(-(s - at) / dc))); return v * l.lp * 0.8; }, 0.0004);
}
function tamb(t, v, pan = -0.4) { const r = R(), fs = [5200, 6900, 8400, 10300].map(f => new SVF(f * (0.98 + 0.04 * r()), 14));
  put(B.top, t, 0.2, pan, (i, s) => { const n = (r() * 2 - 1) * (Math.exp(-s / 0.006) + 0.35 * Math.exp(-s / 0.05)); let y = 0; for (const f of fs) { f.run(n); y += f.bp; } return v * 0.7 * y * Math.min(1, i / 20); }); }
function tom(t, m, v, pan) { const r = R(), q = new SVF(900, 0.9); let ph = 0; put(B.drums, t, 0.3, pan, (i, s) => { ph += TAU * hz(m) * (1 + 0.5 * Math.exp(-s / 0.018)) / SR; q.run((r() * 2 - 1) * Math.exp(-s / 0.006));
  return v * Math.min(1, i / 30) * (Math.sin(ph) * Math.exp(-s / 0.075) * 0.7 + q.bp * 0.5); }); }
function splash(t, v, len = 0.9, bus = B.top) { for (const p of [-0.8, 0.8]) { const r = R(), h = new SVF(3800, 0.6), l = new SVF(9800, 0.6), fs = [4300, 6100, 7700].map(f => new SVF(f * (0.93 + 0.14 * r()), 9));
  put(bus, t, len * 1.8, p, (i, s) => { const n = (r() * 2 - 1) * Math.min(1, i / 70); let m = 0; for (const f of fs) { f.run(n); m += f.bp; } l.run(h.run(n * 0.5 + m * 0.5)); return v * 0.5 * l.lp * (0.55 * Math.exp(-s / 0.05) + 0.45 * Math.exp(-s / (len * 0.36))); }); } }

// ---------- bass: plucked, rubbery, closes fast, with a clean low sine under it ----------
function bass(t, m, dur, v, slide = 0) {
  const r = R(), f0 = hz(m) * (1 + (r() - 0.5) * 0.001), f = new SVF(), q = new SVF(1900, 1.2); let p = 0, p2 = 0.3, ps = 0;
  const det = 1.0035, top = 420 + 1900 * v * v;
  put(B.bass, t, dur + 0.09, 0, (i, s) => {
    const bend = Math.pow(2, (slide * Math.exp(-s / 0.03) + 0.35 * Math.exp(-s / 0.012)) / 12), w = f0 * bend / SR; p += w; p2 += w * det; ps += w; if (p > 1) p -= 1; if (p2 > 1) p2 -= 1;
    if ((i & 15) === 0) f.set(Math.min(6000, f0 * 1.6 + top * Math.exp(-s / (0.045 + 0.05 * v))), 1.9);
    const tri = 4 * Math.abs(p2 - 0.5) - 1, saw = 2 * p - 1 - blep(p, w); f.run(saw * 0.5 + tri * 0.5);
    q.run((r() * 2 - 1) * Math.exp(-s / 0.004));
    const e = Math.min(1, i / 70) * (s < dur ? Math.exp(-s / 0.42) : Math.exp(-dur / 0.42) * Math.exp(-(s - dur) / 0.018));
    return v * e * (Math.tanh(1.5 * f.lp) * 0.55 + Math.sin(TAU * ps) * 0.62) + v * 0.12 * q.bp; });
}
const blep = (p, w) => p < w ? (p /= w, p + p - p * p - 1) : p > 1 - w ? (p = (p - 1) / w, p * p + p + p + 1) : 0;

// ---------- keys ----------
function piano(t, m, v, dur = 0.3, pan = 0) {                 // felt upright, short and lively
  const r = R(); t += r() * 0.006; v = clamp(v * (0.94 + 0.12 * r()), 0.03, 1);
  const f0 = hz(m) * Math.pow(2, (r() - 0.5) * 3 / 1200), i0 = Math.round(t * SR), len = Math.min(N - i0, Math.round((dur + 0.35) * SR)); if (len <= 0) return;
  const L = new Float64Array(len), Rr = new Float64Array(len), fc = (850 + 4200 * Math.pow(v, 1.5)) * Math.pow(2, (m - 60) / 30), t60 = 8 * Math.pow(2, -(m - 36) / 19), st = 0.118 + r() * 0.012;
  for (let n = 1; n <= 20; n++) { const f = n * f0 * Math.sqrt(1 + 0.00022 * Math.pow(2, (m - 48) / 14) * n * n); if (f > 11000) break;
    const a = Math.abs(Math.sin(Math.PI * n * st)) / Math.sin(Math.PI * st) * Math.pow(n, -1.1) * Math.exp(-(f - f0) / fc) * (0.85 + 0.3 * r()), T = t60 / (1 + 0.16 * n + f / 4200), sp = (r() - 0.5) * 0.8, ph = r() * TAU;
    if (a < 4e-4) continue;
    for (let s = 0; s < 2; s++) { const tt = s ? T : T * 0.3, w = TAU * f * Math.pow(2, (s ? 1 : -1) * (0.4 + r() * 0.7) / 1200) / SR, d = Math.pow(10, -3 / (tt * SR)), cr = Math.cos(w) * d, sr = Math.sin(w) * d, g = a * (s ? 0.4 : 0.65), [a1, a2] = pans(pan + sp * (s ? 1 : -1));
      let x = Math.sin(ph), y = Math.cos(ph); for (let i = 0; i < len; i++) { L[i] += x * g * a1; Rr[i] += x * g * a2; const q = x * cr + y * sr; y = y * cr - x * sr; x = q; } } }
  const at = (0.0055 - 0.0035 * v) * SR, i1 = dur * SR, g = 0.16 * Math.pow(v, 1.2) * Math.pow(2, (60 - m) / 70), h = new SVF(900 + 1400 * v, 0.8);
  for (let i = 0; i < len; i++) { const e = (i < at ? 0.5 - 0.5 * Math.cos(Math.PI * i / at) : 1) * (i > i1 ? Math.exp(-(i - i1) / (0.055 * SR)) : 1) * Math.min(1, (len - i) / 500); h.run((r() * 2 - 1) * Math.exp(-i / 260)); const k = h.bp * 0.35 * v * Math.min(1, (len - i) / 500);
    B.keys[0][i0 + i] += (L[i] * e + k) * g; B.keys[1][i0 + i] += (Rr[i] * e + k) * g; }
}
function modal(bus, t, modes, v, pan, o = {}) {               // struck bar, bell, click: a bank of damped modes + a noise tip
  const r = R(), q = new SVF(o.nf ?? 2500, o.nq ?? 0.9), M = modes.map(([f, d, a]) => { const w = TAU * f / SR, k = Math.exp(-1 / (d * SR)); return [Math.cos(w) * k, Math.sin(w) * k, 0, a * (0.92 + 0.16 * r()), a]; });
  for (const m of M) { m[2] = 0; m[4] = m[3]; } const at = o.at ?? 24;
  put(bus, t, o.len ?? Math.max(...modes.map(m => m[1])) * 6, pan, i => { let y = 0; for (const m of M) { y += m[2]; const s = m[2] * m[0] + m[4] * m[1]; m[4] = m[4] * m[0] - m[2] * m[1]; m[2] = s; }
    let n = 0; if (o.noise && i < 6000) { q.run((r() * 2 - 1) * Math.exp(-i / (o.nd ?? 120))); n = q.bp * o.noise; } return v * (y + n) * Math.min(1, (i + 1) / at); }, o.width ?? 0);
}
function marimba(t, m, v, pan = 0, bus = B.keys) {            // rosewood bar, soft mallet; brighter when struck harder
  const r = R(), f = hz(m), d = 0.2 * Math.pow(2, (72 - m) / 22); t += (r() - 0.4) * 0.005;
  modal(bus, t, [[f, d, 0.5], [f * 1.0021, d * 1.3, 0.13], [f * 3.93, d * 0.28, 0.2 * v], [f * 9.6 < 15000 ? f * 9.6 : f * 5.1, d * 0.09, 0.13 * v * v]], v * 0.5, pan, { noise: 0.22 * v, nf: 1700 + 1500 * v, nd: 110, at: 40 });
}
function glint(t, m, v, pan = 0, bus = B.keys) { const f = hz(m); modal(bus, t, [[f, 0.16, 0.42], [f * 2.003, 0.1, 0.17], [f * 2.76, 0.045, 0.1], [f * 5.4 < 16000 ? f * 5.4 : f * 3.2, 0.016, 0.07]], v * 0.4, pan, { noise: 0.1, nf: 5200, nd: 50, at: 30, width: 0.0003 }); }
function stab(t, ms, v, dur = 0.12) {                          // offbeat chord: detuned saws behind a quick filter
  for (const m of ms) for (const s of [-1, 1]) { const r = R(), f = new SVF(), w = hz(m) * Math.pow(2, s * (5 + 3 * r()) / 1200) / SR; let p = r();
    put(B.stab, t + r() * 0.004, dur + 0.16, s * 0.75, (i, x) => { p += w; if (p > 1) p -= 1; if ((i & 15) === 0) f.set(500 + 3600 * v * Math.exp(-x / 0.06), 0.9); f.run(2 * p - 1 - blep(p, w));
      return v * 0.13 * f.lp * Math.min(1, i / 110) * (x < dur ? 1 - 0.35 * x / dur : 0.65 * Math.exp(-(x - dur) / 0.03)); }); }
}
function gtr(t, ms, v, up = false, dur = 0.07) {               // palm-muted nylon chank
  const a = up ? [...ms].reverse() : ms;
  a.forEach((m, k) => { const r = R(), P = SR / hz(m), D = Math.floor(P - 0.5), fr = P - 0.5 - D, buf = new Float64Array(D + 2); let lp = 0, j = 0, z = 0; const br = 0.25 + 0.5 * v;
    for (let i = 0; i < D + 2; i++) { lp += br * ((r() * 2 - 1) - lp); buf[i] = lp; }
    const n = buf.length, h = new SVF(170, 0.7); let o1 = 0;
    put(B.gtr, t + k * (0.0055 + 0.002 * r()), dur + 0.12, -0.45 + 0.1 * k, (i, s) => { const x = buf[j], y = buf[(j + 1) % n], c = x + (y - x) * (1 - fr); const o = 0.5 * (c + o1) * (s < dur ? 0.992 : 0.93); o1 = c; buf[j] = o; j = (j + 1) % n; return v * 0.55 * h.run(c) * Math.min(1, i / 30); }); });
}
function pad(a, b, ms, env, bright) {
  for (const m of ms) for (const s of [-1, 0, 1]) { const r = R(), f = new SVF(), w0 = hz(m) * Math.pow(2, s * 7 / 1200) / SR, lf = 0.3 + r() * 0.5; let p = r();
    put(B.pad, a, b - a, s * 0.85, (i, x) => { const t = a + x; p += w0 * (1 + 0.0012 * Math.sin(TAU * lf * x + s)); if (p > 1) p -= 1; if ((i & 31) === 0) f.set(bright(t), 0.75); f.run(2 * p - 1 - blep(p, w0)); return 0.05 * f.lp * env(t); }); }
}

// ---------- the piece ----------
// Chords, one per half bar: bass root, stab voicing, upper voicing
const CH = {
  D69: [38, [66, 69, 71, 76], [78, 81, 83]], Bm9: [35, [66, 69, 73, 74], [78, 81, 85]], G9: [43, [66, 69, 71, 74], [78, 81, 86]], Asus: [45, [67, 71, 74, 78], [79, 83, 86]],
  Em9: [40, [66, 67, 71, 74], [78, 79, 83]], Fs7: [42, [64, 69, 73, 76], [76, 81, 85]], E9: [40, [66, 68, 71, 74], [78, 80, 83]], A13: [45, [67, 71, 73, 78], [79, 83, 85]] };
const PROG = ['D69', 'D69', 'D69', 'Bm9', 'G9', 'Asus', 'Em9', 'Fs7', 'G9', 'E9', 'Asus', 'A13', null, null, 'D69', 'Bm9', 'G9', 'A13', 'D69', 'G9', 'G9', 'Asus', 'D69', 'Bm9', 'G9', 'A13', 'D69'];
const bar = t => Math.round(t / BAR), chordAt = t => CH[PROG[Math.floor(t / (BAR / 2) + 1e-6)] ?? 'D69'];
const at = (b, s) => b * BAR + s * S16 + (s % 2 ? SWING * S16 : 0);        // bar, 16th step, swung
const hum = rng(4242), J = ms => (hum() - 0.5) * ms / 1000, vv = v => v * (0.92 + 0.16 * hum());

// The hook: F# A E B, third - fifth - second - sixth, ending on a leap up. Rhythm 3+3+4.
const HOOK = [[0, 78], [3, 81], [6, 76], [10, 83]];
function hook(t, v, o = {}) { HOOK.slice(0, o.n ?? 4).forEach(([s, m], i) => { const tt = t + s * S16 + (s % 2 ? SWING * S16 : 0), a = v * [0.92, 0.8, 0.84, 1][i];
  marimba(tt, m - 12, a * 0.8, -0.12); marimba(tt, m, a, 0.14);
  if (o.piano) piano(tt, m, a * 0.8, 0.22, 0.05); if (o.glint) glint(tt, m + 12, a * 0.45, 0.35); }); }

const bDrop = bar(C.click), bStop = bar(C.stop), bRide = bar(C.dlWin), bFull = bar(C.full), bEnd = bar(C.impact), bGroove = bar(C.items[0]), bDash = Math.floor((C.dash[0] + 0.5) / BAR);

// intro: hook on marimba, snaps, bass
hook(0, 0.72); snap(at(0, 4), 0.75); snap(at(0, 12), 0.85); bass(0, 38, 0.3, 0.75); bass(at(0, 6), 45, 0.12, 0.55); bass(at(0, 8), 38, 0.24, 0.72); bass(at(0, 11), 50, 0.08, 0.55); bass(at(0, 14), 45, 0.14, 0.65, -2);
for (const s of [10, 12, 13, 14, 15]) shaker(at(0, s), 0.25 + 0.06 * (s - 10)); piano(at(0, 14), 69, 0.45, 0.1); piano(at(0, 14), 74, 0.5, 0.1);

// groove: lv 1 first verse, 2 the dash, 3 the drop, 4 the ride
function groove(b, lv, a = 0, z = 16) {
  const K = lv >= 3 ? [[0, 1], [4, 0.86], [8, 0.95], [12, 0.86], [14, 0.42]] : lv === 2 ? [[0, 1], [6, 0.6], [8, 0.9], [11, 0.55], [14, 0.5]] : [[0, 0.95], [6, 0.55], [8, 0.82], [11, 0.5]];
  const inr = s => s >= a && s < z;
  for (const [s, v] of K) if (inr(s)) kick(at(b, s) + J(3), vv(v));
  for (const s of [4, 12]) if (inr(s)) { snap(at(b, s) + J(4), vv(0.9)); if (lv >= 2 || s === 12) clap(at(b, s) + J(4), vv(lv >= 3 ? 0.95 : 0.6)); }
  if (lv >= 2 && inr(15)) snap(at(b, 15), 0.3, -0.4); if (inr(7)) snap(at(b, 7), vv(0.22), -0.3);
  for (let s = a; s < z; s++) { const acc = [0.5, 0.26, 0.86, 0.34][s % 4]; shaker(at(b, s) + J(5), vv(acc * (lv >= 3 ? 1 : 0.8)), 0.32); }
  if (lv >= 3) for (const s of [2, 6, 10, 14]) if (inr(s)) tamb(at(b, s) + J(4), vv(0.6));
  const P = lv >= 3 ? [[0, 0, 0.2, 1], [2, 12, 0.06, 0.6], [3, 0, 0.1, 0.8], [6, 7, 0.14, 0.82], [7, 12, 0.05, 0.5]] : [[0, 0, 0.22, 0.95], [3, 12, 0.07, 0.6], [6, 7, 0.16, 0.78]];
  for (const h of [0, 8]) for (const [s, iv, d, v] of P) if (inr(s + h)) { let root = chordAt(b * BAR + h * S16)[0]; let m = root + iv; if (m > 54) m -= 12; if (h === 8 && s >= 6 && s < 7) { const nx = chordAt((b + 1) * BAR - 1e-3 + 0.01)[0]; m = nx + (nx > root ? -2 : 2); if (PROG[(b + 1) * 2] == null) m = root + 7; }
    bass(at(b, s + h) + J(3), m, d, vv(v), s === 6 ? -2 : 0); }
  const G = lv >= 2 ? [[2, 0.7], [5, 0.5], [10, 0.74], [13, 0.52], [14, 0.4]] : [[3, 0.56], [6, 0.66], [11, 0.54], [14, 0.66]];
  for (const [s, v] of G) if (inr(s)) { const c = chordAt(b * BAR + s * S16), tt = at(b, s) + J(4); c[1].forEach((m, i) => piano(tt + i * 0.0015, m, vv(v) * (i === 3 ? 1.08 : 0.9), 0.1 + 0.06 * (s % 8 === 6), -0.25 + 0.16 * i)); }
  if (lv >= 2) for (const s of [2, 6, 10, 14]) if (inr(s)) stab(at(b, s), chordAt(b * BAR + s * S16)[1], vv(lv >= 3 ? 0.8 : 0.5), s % 8 === 6 ? 0.14 : 0.09);
  if (lv >= 3) for (const [s, v, u] of [[0, 0.7, 0], [2, 0.5, 1], [3, 0.65, 0], [5, 0.45, 1], [6, 0.8, 0], [8, 0.65, 0], [10, 0.5, 1], [11, 0.7, 0], [13, 0.5, 1], [14, 0.8, 0]]) if (inr(s)) gtr(at(b, s), chordAt(b * BAR + s * S16)[1], vv(v), !!u, s % 8 === 6 ? 0.1 : 0.05);
}
for (let b = bGroove; b < bStop; b++) groove(b, b >= bDash ? 2 : 1, 0, b === bStop - 1 ? 12 : 16);
splash(bGroove * BAR, 0.3, 0.6); splash(bDash * BAR, 0.45, 0.8);
// marimba answers in the first half, in the gaps between the lines
for (const [b, s, m, v] of [[1, 14, 74, .5], [1, 15, 76, .55], [2, 9, 78, .5], [2, 10, 81, .6], [2, 13, 76, .5], [4, 3, 78, .6], [4, 4, 81, .5], [4, 6, 83, .7], [4, 9, 80, .6], [4, 10, 83, .5], [4, 13, 86, .6], [5, 10, 79, .55], [5, 11, 83, .6]]) marimba(at(b, s), m, v, 0.25);
hook(bDash * BAR, 0.95, { piano: 1, glint: 1 });
// the fill, the last hit with the card, then nothing
{ const b = bStop - 1; [[12, 57, .42, -.5], [12.5, 57, .24, -.35], [13, 54, .4, .3]].forEach(([s, m, v, p]) => tom(b * BAR + s * S16, m, v, p)); clap(at(b, 12), 0.75); snap(at(b, 13), 0.5);
  const t = C.card; kick(t, 1); clap(t, 0.9); bass(t, 45, 0.3, 1); const c = [67, 73, 78, 83]; c.forEach((m, i) => piano(t, m, 0.9, 0.4, -0.3 + 0.2 * i)); stab(t, c, 0.9, 0.3); splash(t, 0.5, 0.5); marimba(t, 91, 0.6, 0.2); }

// the drop, then the ride
const drop = bDrop * BAR; groove(bDrop, 3); groove(bRide, 4);
kick(drop, 0.5); clap(drop, 0.8); splash(drop, 1, 1.1); bass(drop, 26, 0.3, 0.55); [62, 66, 69, 71, 76, 81].forEach((m, i) => piano(drop, m, 0.95, 0.35, -0.5 + 0.2 * i)); stab(drop, [66, 69, 71, 76], 1, 0.2);
hook(drop, 1, { piano: 1, glint: 1 }); hook(bRide * BAR, 1, { piano: 1, glint: 1 }); splash(bRide * BAR, 0.6, 0.8);
const counter = (t0, v, list) => list.forEach(([s, m, a]) => glint(t0 + s * S16 + (s % 2 ? SWING * S16 : 0), m, v * a, s % 2 ? 0.5 : -0.45));
counter(drop, 0.5, [[12, 90, 1], [13, 88, .7], [15, 93, .9]]); counter(bRide * BAR, 0.62, [[4, 93, .7], [5, 90, .6], [7, 88, .8], [8, 90, .9]]);
pad(drop, bFull * BAR + 0.1, [54, 57, 61], t => 0.5 * smooth((t - drop) / 0.05) * smooth((bFull * BAR + 0.1 - t) / 0.1), t => 900 + 1300 * smooth((t - C.ride[0]) / (C.ride[1] - C.ride[0])));
{ for (let s = 11; s < 16; s++) { clap(at(bRide, s), 0.2 + 0.13 * (s - 11), 0.7); piano(at(bRide, s), 81 + [0, 2, 4, 5, 7][s - 11], 0.55 + 0.08 * (s - 11), 0.1); marimba(at(bRide, s), 69 + [0, 2, 4, 5, 7][s - 11], 0.8); } }

// full: one bright beat of arrival, then everything hangs as the camera pulls back
const F = bFull * BAR, hang = F + 2 * BEAT; kick(F, 1); clap(F, 0.95); splash(F, 0.9, 1.2); bass(F, 38, 0.3, 1); [62, 66, 69, 74, 78, 86].forEach((m, i) => piano(F, m, 0.95, 0.45, -0.5 + 0.2 * i)); stab(F, [66, 69, 74, 78], 1, 0.2);
for (let s = 2; s < 8; s++) shaker(at(bFull, s), [0.45, 0.24, 0.7, 0.3][(s + 2) % 4]); kick(at(bFull, 3), 0.5); snap(at(bFull, 4), 0.85); clap(at(bFull, 4), 0.6); bass(at(bFull, 3), 50, 0.07, 0.65); bass(at(bFull, 6), 45, 0.14, 0.8, -2); for (const s of [3, 6]) CH.D69[1].forEach((m, i) => piano(at(bFull, s), m, 0.6, 0.1, -0.25 + 0.16 * i));
kick(hang, 0.8); bass(hang, 43, 0.8, 0.7); [55, 62, 66, 69, 73, 78].forEach((m, i) => piano(hang + i * 0.012, m, 0.68, 1.5, -0.5 + 0.2 * i)); splash(hang, 0.5, 1.4);
pad(hang, C.impact, [55, 62, 66, 69, 73], t => 0.5 * smooth((t - hang) / 0.12) * (0.65 + 0.35 * smooth((t - C.suck[0]) / 0.5)) * smooth((C.impact - 0.012 - t) / 0.02), t => 1100 + 400 * Math.sin((t - hang) * 2) + 3600 * Math.pow(clamp((t - C.suck[0]) / (C.impact - C.suck[0])), 2));
snap(hang + 2 * BEAT, 0.95); clap(hang + 2 * BEAT, 0.7); kick(hang + 3 * BEAT + S16 * 2, 0.5); bass(hang + 2 * BEAT + S16 * 2, 43, 0.3, 0.75); bass(hang + 4 * BEAT, 45, 0.5, 0.8);
// half-time, but still bouncing: 16th shaker, skipping chord stabs, a bass pulse, then a roll into the impact
{ const q = s => hang + s * S16 + (s % 2 ? SWING * S16 : 0), end = (C.impact - hang) / S16;
  for (let s = 1; s < end - 1; s++) shaker(q(s) + J(4), vv([0.42, 0.24, 0.78, 0.32][s % 4]));
  for (const s of [3, 6, 11, 14, 19, 22]) if (s < end) { const c = chordAt(q(s)); stab(q(s), c[1], s % 8 === 6 ? 0.7 : 0.5, 0.09); gtr(q(s), c[1], 0.7, s % 8 === 3); c[1].forEach((m, i) => piano(q(s), m, 0.55, 0.09, -0.25 + 0.16 * i)); }
  for (const [s, m, d, v] of [[6, 55, 0.07, 0.6], [11, 50, 0.08, 0.6], [14, 43, 0.12, 0.75], [19, 57, 0.07, 0.65]]) bass(q(s), m, d, v, s === 14 ? -2 : 0);
  kick(q(11), 0.5); kick(q(16), 0.75); snap(q(4), 0.5); snap(q(12), 0.6);
  for (let k = 0; k < 6; k++) { const t = C.impact - (6 - k) * S16, v = 0.16 + 0.11 * k; clap(t + (k % 2 ? SWING * S16 : 0), v, 0.7); snap(t + (k % 2 ? SWING * S16 : 0), v * 0.8, k % 2 ? 0.4 : -0.4); } }
 hook(hang + 3 * BEAT, 0.72, { glint: 1 });
snap(hang + 5 * BEAT, 0.6);

// end card: three type hits, the hook, then the button
const hits = [C.impact, C.say, C.its];
hits.forEach((t, k) => { const c = chordAt(t), v = [1, 0.9, 1][k]; kick(t, v); clap(t, 0.95 * v); splash(t, [1, 0.5, 0.6][k], [1.3, 0.6, 0.8][k]); bass(t, c[0], 0.26, 1); bass(t, c[0] - 12 < 28 ? c[0] : c[0] - 12, 0.22, 0.4);
  [...c[1], c[2][1]].forEach((m, i) => piano(t, m, 0.92, 0.26, -0.5 + 0.22 * i)); stab(t, c[1], 0.95, 0.16); gtr(t, c[1], 0.8, false, 0.12); });
for (let h = 0; h < 4; h++) { const t = C.impact + h * 2 * BEAT, c = chordAt(t), q = s => t + s * S16 + (s % 2 ? SWING * S16 : 0);   // skipping groove between the hits
  for (let s = 0; s < 8; s++) shaker(q(s) + J(4), vv([0.5, 0.26, 0.86, 0.34][s % 4]));
  snap(q(4), 0.95); clap(q(4), 0.7); kick(q(3), 0.5); kick(q(6), h === 3 ? 0.7 : 0.55); if (h < 3) kick(q(4), 0.7); bass(q(3), c[0] + (c[0] < 42 ? 12 : 0), 0.07, 0.68); bass(q(6), c[0] + (c[0] > 42 ? -5 : 7), 0.13, 0.85, -2);
  for (const s of [2, 6]) { tamb(q(s), 0.5); stab(q(s), c[1], 0.65, 0.09); gtr(q(s), c[1], 0.7, s === 2); } for (const s of [3, 5]) c[1].forEach((m, i) => piano(q(s), m, 0.55, 0.09, -0.25 + 0.16 * i)); }
bass(C.small, 45, 0.2, 0.9); kick(C.small, 0.85); CH.A13[1].forEach((m, i) => piano(C.small, m, 0.7, 0.15, -0.3 + 0.2 * i));
counter(C.impact, 0.62, [[3, 90, .9], [5, 88, .7], [6, 93, 1], [11, 90, .8], [13, 88, .7], [14, 95, 1]]); hook(C.its, 1, { piano: 1, glint: 1 });
[[12, 79], [13, 81], [14, 85]].forEach(([s, m], i) => { marimba(C.its + s * S16 + (s % 2 ? SWING * S16 : 0), m, 0.6 + 0.1 * i, 0.2); });
{ const t = C.last; pad(t, C.duration - 0.3, [62, 66, 69, 76], x => 0.55 * smooth((x - t) / 0.05) * Math.exp(-(x - t) / 0.7), () => 1500); kick(t, 0.9); snap(t, 0.9); bass(t, 38, 0.5, 0.95); [62, 66, 69, 71, 76].forEach((m, i) => piano(t + i * 0.004, m, 0.8, 2.4, -0.45 + 0.2 * i)); marimba(t, 74, 0.9, -0.1); marimba(t, 86, 0.95, 0.15); glint(t, 98, 0.45, 0.3); glint(t + S16 * 3.15, 93, 0.25, -0.4); glint(t + S16 * 6, 98, 0.2, 0.45); }
log('music written');

// ---------- effects ----------
function whoosh(a, b, pk, level, o) {       // air past the ear: rises to the pass, then drops away in pitch, crossing the picture
  for (const side of [-1, 1]) { const r = R(), f1 = new SVF(), f2 = new SVF(), h = new SVF(o.hpf ?? 180, 0.7), p0 = o.pan[0], p1 = o.pan[1]; let g = [1, 1], f = 600; const gr = rng(99);
    const i0 = Math.round(a * SR), i1 = Math.round((b + 0.12) * SR); let n2 = 0;
    for (let i = i0; i < i1; i++) { const t = i / SR; if ((i & 31) === 0) { const x = t < pk ? (t - a) / (pk - a) : 1, y = t > pk ? (t - pk) / (b + 0.12 - pk) : 0;
        f = t < pk ? o.f[0] * Math.pow(o.f[1] / o.f[0], x * x) : o.f[1] * Math.pow(o.f[2] / o.f[1], smooth(y * 1.6)); f1.set(f * (1 + 0.02 * side), o.q ?? 1.6); f2.set(Math.min(13000, f * 2.6), 0.9);
        const pp = pans(lerp(p0, p1, smooth((t - pk) / (0.35 * (b - a)) + 0.5))); g[side < 0 ? 0 : 1] = pp[side < 0 ? 0 : 1] * Math.pow(x, 2.2) * Math.pow(1 - y, 2.4); n2 = gr(); }
      const n = r() * 2 - 1; f1.run(n); f2.run(n); const s = level * g[side < 0 ? 0 : 1] * h.run(f1.bp * 1.1 + f2.bp * (o.air ?? 0.45)); const c = side < 0 ? 0 : 1; fxr[c][i] += s; } }
}
function slap(t, v, pan, f = 130) {        // a sheet landing flat: contact, body, then a flick of the edge
  const r = R(), b1 = new SVF(650 + 150 * r(), 0.9), b2 = new SVF(2900, 0.8); let ph = 0;
  put(fxr, t, 0.24, pan, (i, s) => { ph += TAU * f * (1 + 0.7 * Math.exp(-s / 0.012)) / SR; const n = (r() * 2 - 1) * (Math.exp(-s / 0.007) + 0.28 * Math.exp(-s / 0.028) + (s > 0.048 ? 0.2 * Math.exp(-(s - 0.048) / 0.014) : 0)); b1.run(n); b2.run(n);
    return v * Math.min(1, i / 24) * (b1.bp * 0.9 + b2.bp * 0.6 + Math.sin(ph) * 0.4 * Math.exp(-s / 0.034)); }, 0.0005);
}
function pop(t, m, v, pan) { let ph = 0; const f = hz(m); put(fxr, t, 0.13, pan, (i, s) => { ph += TAU * f * (1 - 0.5 * Math.exp(-s / 0.011)) / SR; return v * 0.5 * Math.min(1, i / 60) * Math.exp(-Math.pow(s / 0.042, 1.4)) * (Math.sin(ph) + 0.22 * Math.sin(2 * ph) + 0.06 * Math.sin(3 * ph)); }); }
const tick = (t, v, pan, f = 2100) => { const r = R(); modal(fxr, t, [[f * (0.94 + 0.12 * r()), 0.006, 0.4], [f * 2.3, 0.003, 0.25], [310 + 60 * r(), 0.011, 0.3]], v, pan, { noise: 0.5, nf: 4200, nd: 45, at: 10, len: 0.07 }); };
function click(t, v, pan) {                // a real mouse button: down, then the lighter release
  modal(fx, t, [[2350, 0.005, 0.5], [4150, 0.0035, 0.5], [6800, 0.002, 0.35], [420, 0.009, 0.4]], v, pan, { noise: 0.9, nf: 5200, nd: 36, at: 5, len: 0.06 });
  modal(fx, t + 0.085, [[2900, 0.004, 0.4], [5100, 0.003, 0.4], [520, 0.006, 0.2]], v * 0.6, pan, { noise: 0.7, nf: 6000, nd: 28, at: 5, len: 0.05 }); }
function scribble(a, b, v, pan) {          // pen on paper, following the speed of the hand round one loop
  const r = R(), q = new SVF(), q2 = new SVF(5200, 0.9), n0 = rng(5); let g = 0, gt = 0, d = b - a;
  put(fxr, a, d, pan, (i, s) => { const x = s / d, sp = Math.pow(Math.sin(Math.PI * Math.pow(x, 0.75)), 0.6) * (0.6 + 0.4 * Math.abs(Math.sin(TAU * x * 1.25 + 0.5))); if (i % 190 === 0) gt = n0(); g += (gt - g) * 0.02; if ((i & 31) === 0) q.set(1800 + 1900 * sp, 1.3); const n = r() * 2 - 1; q.run(n); q2.run(n); return v * sp * (0.35 + 0.9 * g) * (q.bp + 0.4 * q2.bp) * Math.min(1, i / 300); });
}
whoosh(C.dive[0] - 0.2, C.dive[1], C.listWin - 0.06, 0.75, { f: [350, 2600, 900], pan: [-0.5, 0.5] });
slap(C.listWin, 0.9, -0.1, 147); tick(C.title, 0.25, -0.2); tick(C.title + 0.1, 0.22, -0.1);
C.items.forEach((t, i) => { pop(t, [81, 83, 86][i], 0.72, -0.25 + 0.1 * i); tick(t, 0.2, -0.2); });
pop(C.edit, 83, 0.6, 0); pop(C.edit + S16, 86, 0.72, 0.15);
whoosh(C.dash[0], C.dash[1], lerp(C.dash[0], C.dash[1], 0.62), 0.95, { f: [700, 4200, 1300], pan: [-0.85, 0.85], q: 2.2 });
slap(C.grab, 0.4, 0.5, 196); whoosh(C.grab + 0.1, C.snap, C.snap - 0.08, 0.5, { f: [900, 2400, 1600], pan: [0.6, 0], air: 0.7, hpf: 500 });
{ const t = C.snap; modal(fxr, t, [[hz(86), 0.05, 0.28], [hz(93), 0.035, 0.18], [1480, 0.008, 0.6], [3350, 0.005, 0.5], [294, 0.03, 0.5], [147, 0.045, 0.75]], 0.72, 0, { noise: 0.8, nf: 3900, nd: 60, at: 8 }); tick(t - 0.028, 0.35, 0.15, 2600); }
scribble(C.circle[0], C.circle[1], 0.6, 0.25);
whoosh(C.toNora[0], C.toNora[1], lerp(C.toNora[0], C.toNora[1], 0.6), 0.85, { f: [600, 3600, 1100], pan: [0.8, -0.8], q: 2 });
slap(C.msgWin, 0.9, 0.05, 165);
for (let k = 0; k < 18; k++) { const t = C.type + k * S16 * 0.5 + J(16); if (k % 5 !== 4 && t < C.type + 1.2) tick(t, 0.5 + 0.2 * hum(), -0.15 + k * 0.02, 1700 + 700 * hum()); }
slap(C.card, 1, 0, 98); modal(fxr, C.card, [[98, 0.05, 0.5], [196, 0.035, 0.45], [523, 0.014, 0.4]], 0.8, 0, { noise: 0.5, nf: 900, nd: 200 });
// the held bar: three dry ticks and one breath in
const held = stereo(); { for (let k = 1; k < 4; k++) modal(held, C.stop + k * BEAT, [[1850, 0.006, 0.4], [3900, 0.003, 0.2], [587, 0.012, 0.25]], 0.085, 0, { noise: 0.4, nf: 3800, nd: 40, at: 10, len: 0.08 });
  for (const c of [0, 1]) { const r = R(), q = new SVF(), a = C.click - 0.42, b = C.click - 0.03; for (let i = Math.round(a * SR); i < b * SR; i++) { const x = (i / SR - a) / (b - a); if ((i & 31) === 0) q.set(1300 + 2400 * x * x, 0.9); q.run(r() * 2 - 1); held[c][i] += 0.05 * Math.pow(x, 2.2) * smooth((1 - x) / 0.06) * q.bp; } } }
click(C.click, 1.5, 0);
// paper plane: a zip that loops round the head twice, with a fluttering fold
{ const [a, b] = C.plane; for (const c of [0, 1]) { const r = R(), q = new SVF(), q2 = new SVF(), h = new SVF(500, 0.7); let pf = 0;
    for (let i = Math.round(a * SR); i < b * SR; i++) { const t = i / SR, x = (t - a) / (b - a), th = TAU * 1.5 * Math.pow(x, 0.85); if ((i & 31) === 0) { const f = 1900 * Math.pow(2, 0.75 * Math.sin(th + 0.6) + 0.9 * x); q.set(f, 3.2); q2.set(f * 2.1, 1.6); }
      pf += 31 * (1 + 0.5 * Math.sin(th)) / SR; const near = 0.55 + 0.45 * Math.cos(th), p = pans(0.85 * Math.sin(th))[c], fl = 0.65 + 0.35 * Math.sin(TAU * pf), n = r() * 2 - 1; q.run(n); q2.run(n);
      fxr[c][i] += 1.9 * p * near * fl * smooth(x / 0.04) * Math.pow(1 - x, 0.8) * h.run(q.bp + 0.5 * q2.bp); } } }
slap(C.dlWin, 0.85, 0, 147);
// riding the bar: filtered air and a soft tone both climb two octaves, with a ladder of plucks on the swung grid
{ const [a, b] = C.ride; for (const c of [0, 1]) { const r = R(), q = new SVF(), h = new SVF(400, 0.7), l = new SVF(); let p = 0, p2 = 0;
    for (let i = Math.round(a * SR); i < b * SR; i++) { const t = i / SR, x = (t - a) / (b - a); if ((i & 31) === 0) { q.set(700 * Math.pow(12, x), 1.8); l.set(900 + 3000 * x, 0.8); }
      const f = hz(62 + 24 * Math.pow(x, 1.15)) * (c ? 1.004 : 0.996); p += f / SR; p2 += f * 1.5 / SR; q.run(r() * 2 - 1); const gate = 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.cos(TAU * (t / S16 - 0.1)), 1.5);
      l.run(Math.asin(Math.sin(TAU * p)) * 0.6 + 0.3 * Math.sin(TAU * p2)); fxr[c][i] += smooth((1 - x) / 0.015) * smooth(x / 0.08) * (0.5 * Math.pow(x, 1.8) * h.run(q.bp) + 0.045 * (0.35 + x) * gate * l.lp); } }
  const sc = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88, 90, 93, 95]; sc.forEach((m, i) => glint(at(bRide, i + 1), m + 12 > 100 ? m : m + 12, 0.26 + 0.016 * i, (i % 2 ? 1 : -1) * 0.45, fxr)); }
pop(C.full, 86, 0.85, 0); [98, 102, 105, 100, 107, 110].forEach((m, i) => glint(C.full + 0.04 + i * 0.052 + J(12), m, 0.4 - 0.045 * i, (i % 2 ? -1 : 1) * (0.3 + 0.1 * i), fxr));
whoosh(C.reveal[0] - 0.12, C.reveal[1], lerp(C.reveal[0], C.reveal[1], 0.16), 0.78, { f: [2600, 3200, 260], pan: [-0.2, 0.25], q: 1.1, air: 0.3, hpf: 130 });
// the world goes into the arch: a struck chord and cymbal, backwards
{ const [a, b] = [C.suck[0] - 0.25, C.impact - 0.012]; for (const c of [0, 1]) { const r = R(), q = new SVF(), l = new SVF(), h = new SVF(300, 0.7), os = [62, 66, 69, 71, 76].map(m => [r(), hz(m) * (1 + (c ? 1 : -1) * 0.0025) / SR]);
    for (let i = Math.round(a * SR); i < b * SR; i++) { const t = i / SR, u = b - t, e = (Math.exp(-u / 0.2) + 0.12 * Math.exp(-u / 0.5)) * smooth((t - a) / 0.2) * smooth(u / 0.006), x = (t - a) / (b - a); if ((i & 31) === 0) { q.set(500 + 6500 * x * x * x, 0.8); l.set(400 + 5000 * x * x, 0.8); }
      let s = 0; for (const o of os) { o[0] += o[1]; if (o[0] > 1) o[0] -= 1; s += 2 * o[0] - 1 - blep(o[0], o[1]); } l.run(s * 0.12); q.run(r() * 2 - 1); fxr[c][i] += 0.9 * e * (h.run(q.bp) * 0.85 + l.lp * 0.9); } } }
slap(C.impact, 1.2, 0, 82); { let ph = 0; put(fx, C.impact, 0.7, 0, (i, s) => { ph += TAU * (37 + 60 * Math.exp(-s / 0.05)) / SR; return 0.35 * Math.min(1, i / 60) * Math.exp(-s / 0.14) * Math.tanh(1.6 * Math.sin(ph)); }); }
tick(C.name, 0.3, 0); slap(C.say, 0.8, -0.15, 110); slap(C.its, 0.95, 0.15, 98); pop(C.small, 81, 0.4, 0); tick(C.small + 0.06, 0.2, 0.1);
click(C.last, 1.3, 0); pop(C.last + 0.02, 86, 0.35, 0);
log('effects written');

// ---------- rooms ----------
function reverb(inp, rt, size, damp, pre) {   // eight-line feedback delay network; the early taps keep it a small wooden room
  const D = [557, 683, 797, 911, 1049, 1181, 1303, 1433].map(d => Math.round(d * size)), M = 8, buf = D.map(d => new Float64Array(d)), ix = new Int32Array(M), lp = new Float64Array(M), g = D.map(d => Math.pow(10, -3 * d / (rt * SR))), al = 1 - Math.exp(-TAU * damp / SR), out = stereo(), v = new Float64Array(M), hl = new SVF(260, 0.7), hr = new SVF(260, 0.7), P = Math.round(pre * SR);
  const E = [[0.0031, 0.5, 0.2], [0.0067, 0.2, 0.45], [0.0113, 0.36, 0.15], [0.0158, 0.12, 0.32]].map(([t, a, b]) => [Math.round(t * SR), a, b]);
  for (let i = 0; i < N; i++) { const xl = i >= P ? hl.run(inp[0][i - P]) : 0, xr = i >= P ? hr.run(inp[1][i - P]) : 0; let s = 0, L = 0, Rr = 0;
    for (let j = 0; j < M; j++) { lp[j] += al * (buf[j][ix[j]] - lp[j]); v[j] = lp[j] * g[j]; s += v[j]; L += v[j] * (j & 1 ? -1 : 1); Rr += v[j] * (j & 2 ? -1 : 1); } s *= 2 / M;
    for (let j = 0; j < M; j++) { buf[j][ix[j]] = (v[j] - s) + ((j & 1) ? xr : xl) * (j & 4 ? -1 : 1) * 0.5; if (++ix[j] >= D[j]) ix[j] = 0; }
    for (const [d, a, b] of E) if (i >= d) { L += inp[0][i - d] * a * 0.5 + inp[1][i - d] * b * 0.5; Rr += inp[1][i - d] * a * 0.5 + inp[0][i - d] * b * 0.5; }
    out[0][i] = L; out[1][i] = Rr; }
  return out;
}

// ---------- loudness ----------
const biquad = (x, b0, b1, b2, a1, a2) => { const y = new Float64Array(x.length); let p = 0, q = 0; for (let i = 0; i < x.length; i++) { const v = x[i], o = b0 * v + p; p = b1 * v - a1 * o + q; q = b2 * v - a2 * o; y[i] = o; } return y; };
const kw = x => biquad(biquad(x, 1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585), 1, -2, 1, -1.99004745483398, 0.99007225036621);
const Lk = p => -0.691 + 10 * Math.log10(Math.max(p, 1e-15)), mean = a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
function lufs(chs) { const st = 4800, sums = []; for (const c of chs) { const y = kw(c); for (let b = 0; (b + 1) * st <= y.length; b++) { let s = 0; for (let i = b * st; i < (b + 1) * st; i++) s += y[i] * y[i]; sums[b] = (sums[b] ?? 0) + s / st; } }
  const bl = []; for (let i = 0; i + 4 <= sums.length; i++) bl.push((sums[i] + sums[i + 1] + sums[i + 2] + sums[i + 3]) / 4); const a = bl.filter(p => Lk(p) > -70), rel = Lk(mean(a)) - 10; return Lk(mean(a.filter(p => Lk(p) > rel))); }
const loudIn = (chs, a, b) => { let s = 0; const i0 = Math.round(a * SR), i1 = Math.round(b * SR); for (const c of chs) { const y = kw(c.subarray(i0, i1)); for (const v of y) s += v * v; } return Lk(s / (i1 - i0)); };
const speech = y => { const k = kw(y), fr = []; for (let i = 0; i + 480 <= k.length; i += 480) { let s = 0; for (let j = 0; j < 480; j++) s += 2 * k[i + j] ** 2; fr.push(s / 480); } const m = Math.max(...fr); return Lk(mean(fr.filter(p => p > m * 0.01))); };   // loudness of the spoken part only

// ---------- voice ----------
function readWav(f) { const b = fs.readFileSync(f); let p = 12, fm = null; while (p + 8 <= b.length) { const id = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4); if (id === 'fmt ') fm = { ch: b.readUInt16LE(p + 10), sr: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') { const by = fm.bits / 8, c = Math.floor(Math.min(n, b.length - p - 8) / by / fm.ch), x = new Float64Array(c); if (fm.sr !== SR) throw Error(f + ' is not 48 kHz'); for (let i = 0; i < c; i++) { const o = p + 8 + i * by * fm.ch; x[i] = fm.bits === 32 ? b.readFloatLE(o) : fm.bits === 16 ? b.readInt16LE(o) / 32768 : b.readIntLE(o, 3) / 8388608; } return x; } p += 8 + n + (n & 1); } throw Error(f); }
const vox = new Float64Array(N), VOICE = -14.5, lines = [];
for (const v of C.voice) {
  let y = readWav(path.join(ROOT, 'audio', v.id + '.wav')); const hp = new SVF(95, 0.707), mud = new SVF(330, 0.8), air = new SVF(4200, 0.6), pr = new SVF(2700, 0.8);
  for (let i = 0; i < y.length; i++) { let s = hp.run(y[i]); mud.run(s); pr.run(s); const a = air.run(s); y[i] = s - 0.25 * mud.bp + 0.3 * pr.bp + 0.4 * a; }
  let g = db(VOICE - speech(y)), e = 0; const at = Math.exp(-1 / (0.004 * SR)), re = Math.exp(-1 / (0.09 * SR)), th = db(-15); for (let i = 0; i < y.length; i++) y[i] *= g;
  for (let i = 0; i < y.length; i++) { const a = Math.abs(y[i]); e = a > e ? a + (e - a) * at : a + (e - a) * re; if (e > th) y[i] *= Math.pow(th / e, 0.55); }
  { const s = new SVF(5800, 0.7), o = new Float64Array(y.length); let q = 0, gg = 1; for (let i = 0; i < y.length; i++) { o[i] = s.run(y[i]); const a = Math.abs(o[i]); q = a > q ? a + (q - a) * 0.97 : a + (q - a) * 0.9993; gg += ((q > db(-24) ? Math.max(0.45, db(-24) / q) : 1) - gg) * 0.03; y[i] -= o[i] * (1 - gg) * 0.8; } }
  g = db(VOICE - speech(y)); const i0 = Math.round(v.at * SR), ez = 0.012 * SR;
  for (let i = 0; i < y.length && i0 + i < N; i++) vox[i0 + i] += Math.tanh(y[i] * g * 0.9) / 0.9 * Math.min(1, i / 96) * smooth((y.length - i) / ez);
  lines.push({ id: v.id, a: v.at, b: v.at + y.length / SR });
}
log('voice');

// ---------- balance ----------
// Each bus is set by loudness over the drop and ride, where all of them play, so the balance is a number and not a guess.
const BAL = { kick: -18.8, drums: -19.5, top: -24, bass: -21, keys: -18.5, stab: -22.5, gtr: -24, pad: -28 }, SEND = { kick: 0.03, drums: 0.14, top: 0.1, bass: 0, keys: 0.2, stab: 0.26, gtr: 0.2, pad: 0.3 };
const sc = new Float64Array(N); { let e = 0; const a = Math.exp(-1 / (0.002 * SR)), r = Math.exp(-1 / (0.07 * SR)), q = new SVF(120, 0.7); for (let i = 0; i < N; i++) { q.run(B.kick[0][i] + B.kick[1][i]); const x = Math.abs(q.lp); e = x > e ? x + (e - x) * a : x + (e - x) * r; sc[i] = e; } let m = 0; for (const x of sc) m = Math.max(m, x); for (let i = 0; i < N; i++) sc[i] = Math.min(1, sc[i] / (0.6 * m)); }
const music = stereo(), roomIn = stereo();
for (const [k, bus] of Object.entries(B)) { const g = db(BAL[k] - loudIn(bus, C.click, C.ride[1])), dk = { bass: 0.3, stab: 0.3, pad: 0.45, gtr: 0.15, keys: 0.12 }[k] ?? 0, drv = { kick: 2, drums: 1.6, bass: 1.5, keys: 1.2 }[k];
  for (let c = 0; c < 2; c++) for (let i = 0; i < N; i++) { let s = bus[c][i] * g; if (drv) { const u = drv * s; s = Math.tanh(u + 0.06 * u * u) / drv; } s *= 1 - dk * sc[i]; music[c][i] += s; roomIn[c][i] += s * SEND[k]; } }
const room = reverb(roomIn, 0.42, 0.8, 5200, 0.002), tail = reverb(roomIn.map(x => x.map((v, i) => { const t = i / SR; return v * Math.max(smooth((t - C.last + 0.015) / 0.015) * smooth((C.last + 1.5 - t) / 0.4), smooth((t - hang + 0.015) / 0.015) * smooth((C.impact - 0.03 - t) / 0.1)); })), 1.5, 1.3, 4800, 0.012);
const fxRoom = reverb(fxr, 0.5, 0.9, 6000, 0.004);
const gate = t => t < C.stop ? smooth((C.stop + 0.006 - t) / 0.012) : t < C.click - 0.004 ? 0 : 1, gateFx = t => t < C.stop ? 1 : t < C.click - 0.004 ? smooth((C.stop + 0.05 - t) / 0.05) : 1;   // dead stop, room included
const ride = curve([[0, 1.2], [C.items[0] - 0.02, 1.2], [C.items[0], 1.15], [bDash * BAR - 0.1, 1.15], [bDash * BAR, 1.08], [C.stop - BEAT, 1.02], [C.stop, 0.94], [C.click, 1.3], [C.click + BEAT, 1.2], [C.click + 2 * BEAT, 1.08], [C.ride[0], 1.08], [C.ride[1], 1.12], [hang, 1.1], [C.impact - 0.01, 1.1], [C.impact, 1.08], [C.last, 1.05]]);
const FXG = 0.78, end = t => smooth((C.duration - 0.3 - t) / (C.duration - 0.3 - C.last - 1));
// width: the sides come up above the bass only, so the fold to mono loses nothing
{ const h = new SVF(260, 0.7); for (let i = 0; i < N; i++) { const l = music[0][i] + 0.9 * room[0][i] + 0.6 * tail[0][i], r = music[1][i] + 0.9 * room[1][i] + 0.6 * tail[1][i], s = (l - r) / 2; const e = 0.75 * h.run(s); music[0][i] = l + e; music[1][i] = r - e; } }
const knee = x => { const a = Math.abs(x); return a < 0.4 ? x : Math.sign(x) * (0.4 + 0.3 * Math.tanh((a - 0.4) / 0.3)); };   // rounds the tallest music peaks, so the limiter never has to lean on the voice
const stem = { voice: stereo(), music: stereo(), fx: stereo() };
for (let c = 0; c < 2; c++) { const h1 = new SVF(32, 0.7), h2 = new SVF(32, 0.7), sh = new SVF(6500, 0.6);
  for (let i = 0; i < N; i++) { const t = i / SR, z = end(t); let m = h1.run(music[c][i]); m += 0.08 * sh.run(m); stem.music[c][i] = knee(m * ride(t)) * gate(t) * z;
    stem.fx[c][i] = FXG * z * (h2.run(fx[c][i] + fxr[c][i] + 0.22 * fxRoom[c][i]) * gateFx(t) + held[c][i]); stem.voice[c][i] = vox[i]; } }

// ---------- making space for speech ----------
// Only the band where words live moves. It is taken out with a zero-phase filter, by exactly as much as each line needs,
// so kick, bass and shaker keep the groove going underneath.
const BED = 8.6, FLOOR = db(-15);
const band = (x, lo, hi) => { const pass = y => { const h = new SVF(lo, 0.707), l = new SVF(hi, 0.707), o = new Float64Array(y.length); for (let i = 0; i < y.length; i++) { l.run(h.run(y[i])); o[i] = l.lp; } return o.reverse(); }; return pass(pass(x)); };
const pw = (chs, a, b) => { let s = 0; const i0 = Math.round(a * SR), i1 = Math.round(b * SR); for (const c of chs) for (let i = i0; i < i1; i++) s += c[i] * c[i]; return s / (i1 - i0); };
const VB = stem.voice.map(x => band(x, 300, 4000)), dry = { music: stem.music, fx: stem.fx }, mid = { music: dry.music.map(x => band(x, 190, 6200)), fx: dry.fx.map(x => band(x, 190, 6200)) };
for (const l of lines) l.g = 0.6;
for (let pass = 0; pass < 6; pass++) {
  const env = new Float64Array(N).fill(1), A = Math.round(0.045 * SR), Z = Math.round(0.1 * SR);
  for (const l of lines) { const i0 = Math.round(l.a * SR), i1 = Math.round((l.b - 0.02) * SR); for (let i = Math.max(0, i0 - A); i < Math.min(N, i1 + Z); i++) { const x = i < i0 ? smooth((i - i0 + A) / A) : i < i1 ? 1 : smooth((i1 + Z - i) / Z); env[i] = Math.min(env[i], lerp(1, l.g, x)); } }
  for (const k of ['music', 'fx']) stem[k] = dry[k].map((x, c) => x.map((v, i) => { const e = k === 'fx' ? Math.sqrt(env[i]) : env[i]; return (v - (1 - e) * mid[k][c][i]) * lerp(1, e, 0.1); }));   // effects give way half as much
  const bed = [0, 1].map(c => band(stem.music[c].map((v, i) => v + stem.fx[c][i]), 300, 4000));
  for (const l of lines) { l.r = 10 * Math.log10(pw(VB, l.a, l.b) / pw(bed, l.a, l.b)); if (pass < 5) l.g = clamp(l.g * db((l.r - BED) * 0.9), FLOOR, 0.8); }
}
log('voice over bed, 300-4000 Hz: ' + lines.map(l => `${l.id} ${l.r.toFixed(1)} (${todb(l.g).toFixed(1)})`).join(', '));
for (const s of Object.values(stem)) for (const c of s) { const h = new SVF(18, 0.7); for (let i = 0; i < N; i++) c[i] = h.run(c[i]) * Math.min(1, i / 48, (N - 1 - i) / 4800); }

// ---------- master: one gain, then a 4x look-ahead limiter shared by the stems, so they still sum to the mix ----------
const LU = -14.5, CEIL = db(-1.7), PH = [1, 2, 3].map(p => { const h = []; for (let k = -15; k <= 16; k++) { const d = p / 4 - k; h.push(Math.sin(Math.PI * d) / (Math.PI * d) * (0.5 + 0.5 * Math.cos(Math.PI * d / 16.5))); } return h; });
const raw = [0, 1].map(c => stem.voice[c].map((v, i) => v + stem.music[c][i] + stem.fx[c][i]));
function limiter(g) {
  const need = new Float64Array(N).fill(1), fl = CEIL * 0.75;
  for (const x of raw) for (let i = 16; i < N - 17; i++) { let p = Math.abs(x[i]) * g; if (p > fl || Math.abs(x[i + 1]) * g > fl) for (const h of PH) { let s = 0; for (let k = 0; k < 32; k++) s += h[k] * x[i - 15 + k]; p = Math.max(p, Math.abs(s) * g); } if (p > CEIL) need[i] = Math.min(need[i], CEIL / p); }
  const LA = 72, mn = new Float64Array(N), q = new Int32Array(N); let h = 0, e = 0;
  for (let i = 0; i < N + LA; i++) { if (i < N) { while (e > h && need[q[e - 1]] >= need[i]) e--; q[e++] = i; } while (q[h] < i - 2 * LA) h++; if (i >= LA) mn[i - LA] = need[q[h]]; }
  const rel = Math.exp(-1 / (0.06 * SR)); let v = 1; for (let i = 0; i < N; i++) { v = Math.min(mn[i], 1 - (1 - v) * rel); mn[i] = v; }
  const o = new Float64Array(N); let s = LA; for (let i = -LA; i < N; i++) { s += mn[i + LA] ?? 1; if (i - LA - 1 >= -LA) s -= mn[i - LA - 1] ?? 1; if (i >= 0) o[i] = Math.min(1, s / (2 * LA + 1)); } return o;
}
let gain = db(LU - lufs(raw)), lim;
for (let k = 0; k < 4; k++) { lim = limiter(gain); const L = lufs(raw.map(x => x.map((s, i) => s * gain * lim[i]))); let mx = 1, n = 0, w = 0; lim.forEach((v, i) => { if (v < mx) { mx = v; w = i / SR; } if (v < 0.944) n++; }); log(`master ${k}: ${L.toFixed(2)} LUFS, gain ${todb(gain).toFixed(1)} dB, limiter max ${todb(mx).toFixed(1)} dB at ${w.toFixed(2)} s, over 0.5 dB for ${(100 * n / N).toFixed(1)}%`); if (Math.abs(L - LU) < 0.05) break; gain *= db(LU - L); }
function write(name, chs) { const b = Buffer.alloc(44 + N * 6); b.write('RIFF', 0); b.writeUInt32LE(36 + N * 6, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 6, 28); b.writeUInt16LE(6, 32); b.writeUInt16LE(24, 34); b.write('data', 36); b.writeUInt32LE(N * 6, 40);
  for (let i = 0, p = 44; i < N; i++) for (let c = 0; c < 2; c++, p += 3) b.writeIntLE(Math.round(clamp(chs[c][i], -1, 0.9999999) * 8388607), p, 3); fs.writeFileSync(path.join(ROOT, 'work', name), b); }
fs.mkdirSync(path.join(ROOT, 'work'), { recursive: true });
const done = {}; for (const [k, s] of Object.entries(stem)) { done[k] = s.map(x => x.map((v, i) => v * gain * lim[i])); write(`stem_${k}.wav`, done[k]); }
write('mix.wav', [0, 1].map(c => done.voice[c].map((v, i) => v + done.music[c][i] + done.fx[c][i])));
if (process.env.BUSES) for (const [k, b] of Object.entries(B)) write(`bus_${k}.wav`, b.map(x => x.map(v => v * 0.3)));
log('written work/mix.wav');
