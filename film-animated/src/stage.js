// The whole picture. Everything is a pure function of time: seek(t) draws one 1920 x 1080 frame.
const W = 1920, H = 1080, C = CUES, O = OUT, LV = LEVELS, K = C.type
const cv = document.getElementById('c'), main = cv.getContext('2d', { alpha: false, willReadFrequently: true })
let g = main

// ---------- small maths
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, k) => a + (b - a) * k
const P = (t, a, b) => cl((t - a) / (b - a))
const io = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, sm = k => k * k * (3 - 2 * k)
const ss = k => k * k * k * (k * (6 * k - 15) + 10), eo = k => 1 - Math.pow(1 - k, 3), eo5 = k => 1 - Math.pow(1 - k, 5), ei = k => k * k * k
const back = k => 1 + 2.1 * Math.pow(k - 1, 3) + 1.1 * Math.pow(k - 1, 2)
const keys = (t, list, e = ss) => { if (t <= list[0][0]) return list[0][1]; for (let i = 1; i < list.length; i++) if (t < list[i][0]) { const a = list[i - 1], b = list[i]; return lerp(a[1], b[1], (b[2] || e)(P(t, a[0], b[0]))) } return list.at(-1)[1] }
const rnd = s => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const hex = h => [h >> 16 & 255, h >> 8 & 255, h & 255], mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k))
const css = (c, a = 1) => `rgba(${c[0].toFixed(1)},${c[1].toFixed(1)},${c[2].toFixed(1)},${a})`

// ---------- colours, from the app
const PAPER = hex(0xF8F3E9), LINE = hex(0xDDD2BE), INK = hex(0x2B2621), SOFT = hex(0x71675B), CLAY = hex(0xB9532F), CLAYN = hex(0xE08560), ONCLAY = hex(0xFFFAF2), INSET = hex(0xEEE6D7), POINT = hex(0xCC613B), CREAM = hex(0xF3ECDF), SHEET = hex(0xFBF7EF)
const SKY = [ // time, top, bottom
  [0, 0xF5EFE4, 0xF1E8DA], [C.dusk[0], 0xF5EFE4, 0xF1E8DA], [lerp(...C.dusk, .45), 0xE6BE9F, 0xE59468], [lerp(...C.dusk, .75), 0x5A342C, 0x8E4A34], [C.dusk[1], 0x231F1C, 0x332A25], [C.dawn[0], 0x211D1A, 0x302721],
  [lerp(...C.dawn, .3), 0x43322C, 0x96563D], [lerp(...C.dawn, .62), 0xB98A72, 0xE7A781], [C.dawn[1], 0xF3DFCB, 0xF4CDAE], [C.pull[1], 0xF6EADA, 0xF5D5B9], [C.morph[1], 0xF6F0E5, 0xF2E9DB], [99, 0xF6F0E5, 0xF2E9DB]]
function sky(t) { let i = 1; while (i < SKY.length - 1 && SKY[i][0] < t) i++; const a = SKY[i - 1], b = SKY[i], k = sm(P(t, a[0], b[0])); return [mix(hex(a[1]), hex(b[1]), k), mix(hex(a[2]), hex(b[2]), k)] }
const nightAt = t => sm(P(t, lerp(...C.dusk, .5), C.dusk[1])) * (1 - sm(P(t, lerp(...C.dawn, .4), lerp(...C.dawn, .8))))

// ---------- strands of warm air
function ribbon(pts, width, col, alpha, cap) {
  const n = pts.length, L = [], R = []
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, w = width(i / (n - 1)) / 2
    L.push([pts[i][0] - dy / d * w, pts[i][1] + dx / d * w]); R.push([pts[i][0] + dy / d * w, pts[i][1] - dx / d * w])
  }
  if (typeof alpha === 'function') { const gr = g.createLinearGradient(...pts[0], ...pts[n - 1]); for (let i = 0; i <= 10; i++) gr.addColorStop(i / 10, css(col, cl(alpha(i / 10)))); g.fillStyle = gr } else g.fillStyle = css(col, alpha)
  g.beginPath(); g.moveTo(...L[0]); for (let i = 1; i < n; i++) g.lineTo(...L[i])
  if (cap) { const e = pts[n - 1], q = pts[n - 2], an = Math.atan2(e[1] - q[1], e[0] - q[0]); g.arc(e[0], e[1], width(1) / 2, an + Math.PI / 2, an - Math.PI / 2, true) }
  for (let i = n - 1; i >= 0; i--) g.lineTo(...R[i])
  if (cap) { const e = pts[0], q = pts[1], an = Math.atan2(e[1] - q[1], e[0] - q[0]); g.arc(e[0], e[1], width(0) / 2, an + Math.PI / 2, an - Math.PI / 2, true) }
  g.closePath(); g.fill()
}
const N = 32
function airPts(i, t, grow) { // the three tall opening strands
  const xb = 960 + (i - 1) * 120, h = [470, 640, 400][i] * grow, o = []
  for (let k = 0; k < N; k++) { const u = k / (N - 1); o.push([xb + (34 + 26 * u) * Math.sin(u * 4.4 + i * 1.5 - t * .95) * (.35 + u) + 20 * Math.sin(t * .4 + i), 1130 - h * u]) }
  return o
}
// The app's mark, in a box x,y,w,h
function markPts(i, time, level, act, x, y, w, h) {
  const tall = [.62, .92, .48][i] + level * .2, X = x + w * (.24 + .26 * i), top = y + h * Math.max(.04, .96 - tall), bot = y + h * .94, hh = bot - top
  const sway = w * (.13 + level * .1) * lerp(1, Math.sin(time * 3.4 + i * 1.3), act), a = [X, bot], b = [X - sway, top + hh * .66], c = [X + sway * 1.5, top + hh * .34], d = [X + w * .06, top], o = []
  for (let k = 0; k < N; k++) { const u = k / (N - 1), m = 1 - u; o.push([0, 1].map(j => m * m * m * a[j] + 3 * m * m * u * b[j] + 3 * m * u * u * c[j] + u * u * u * d[j])) }
  return o
}
// A wide field of rising air: each strand travels upward and fades at both ends
function field(t, amount, col, n, speed, lean, shape) {
  if (amount <= .002) return
  for (let i = 0; i < n; i++) {
    const r = rnd(i + 3), r2 = rnd(i + 57), r3 = rnd(i + 131), len = 420 + 620 * r2, span = H + len + 260
    const head = H + 130 + len - ((speed(t) * (.6 + .7 * r) + r3 * span * 3.1) % span) - len, x0 = -160 + (W + 320) * ((i + .5 * r) / n), o = []
    for (let k = 0; k < 26; k++) { const u = k / 25, y = head + len * (1 - u); o.push([x0 + lean * u + (30 + 40 * r) * Math.sin(y * .0056 + x0 * .0016 + r * .9 + t * .62), y]) }
    const a = amount * (.35 + .65 * r3) * (shape ? shape(x0 + lean / 2) : 1), w = 2.5 + 9 * r2 * r2
    ribbon(o, u => w * Math.sin(Math.PI * cl(u * .9 + .08)) + .6, col, u => a * Math.sin(Math.PI * u) * (1 - .35 * u))
  }
}
// A spoken word lets go of a strand, which travels off and becomes something
function wisp(t, t0, dur, from, to, bend, col, w = 7) {
  const h = eo(P(t, t0, t0 + dur)), q = sm(P(t, t0 + dur * .55, t0 + dur * 1.9)); if (h <= 0 || q >= 1) return
  const mx = (from[0] + to[0]) / 2 + bend, my = (from[1] + to[1]) / 2 + 40, o = []
  for (let k = 0; k < 30; k++) { const u = lerp(q, h, k / 29), m = 1 - u; o.push([m * m * from[0] + 2 * m * u * mx + u * u * to[0] + 14 * Math.sin(u * 9 - t * 4) * Math.sin(Math.PI * u), m * m * from[1] + 2 * m * u * my + u * u * to[1]]) }
  ribbon(o, u => .8 + w * Math.pow(u, .7) * (1 - .55 * u) * 1.5, col, u => .15 + .85 * u)
}

// ---------- type made of air
for (const id in O) if (O[id].g) for (const q of O[id].g) { const p = new Path2D(); for (const c of q.p) { p.moveTo(c[0], c[1]); for (let i = 2; i < c.length; i += 2) p.lineTo(c[i], c[i + 1]); p.closePath() } q.path = p }
function glyph(q, x, y, size, kin, kout, seed, t, col, from, soft) {
  if (kin <= 0 || kout >= 1) return
  if (kin >= 1 && kout <= 0) { g.fillStyle = css(col); g.translate(x, y); g.fill(q.path); g.translate(-x, -y); return }
  const a = 1 - eo(kin), b = kout * kout * (1.6 - .6 * kout), z = size / 128, amt = soft ? .45 : 1
  const sx = lerp(1, .16, a * amt) * lerp(1, .2, b), st = 1 + a * 2.1 * amt + b * 2.6, off = a * 46 * z * amt - b * 330 * (.6 + .4 * z) * (soft ? .42 : 1), am = (a * 26 + b * 46) * z
  const al = kin < 1 ? sm(cl(kin * 2.2)) : 1 - sm(P(kout, .3, 1))
  g.fillStyle = css(mix(col, from, cl(a * 1.3 + b * 1.5)), al); g.beginPath()
  for (const c of q.p) {
    for (let i = 0; i < c.length; i += 2) {
      const h = -c[i + 1], yy = -(h * st), X = x + q.x + (c[i] - q.x) * sx + am * Math.sin(h * .021 / z * st + seed * 1.7 - t * 2.2) * (.35 + h / size), Y = y + yy + off
      i ? g.lineTo(X, Y) : g.moveTo(X, Y)
    }
    g.closePath()
  }
  g.fill()
}
// tin(glyph, index) gives each letter its start; tout likewise
function line(id, x, y, t, { tin, din = .9, tout, dout = 1, col = INK, from = CLAY, soft = false, skip = -1 }) {
  const L = O[id]
  L.g.forEach((q, i) => { if (i === skip) return; glyph(q, x, y, L.size, P(t, tin(q, i), tin(q, i) + din), tout ? P(t, tout(q, i), tout(q, i) + dout) : 0, i, t, col, from, soft) })
}
const mid = id => (W - O[id].width) / 2
function typed(id, x, y, t, when, col) { O[id].g.forEach((q, i) => { const k = P(t, when(q, i), when(q, i) + .09); if (k > 0) { g.fillStyle = css(col, k); g.translate(x, y); g.fill(q.path); g.translate(-x, -y) } }) }
function put(id, x, y, col, a = 1) { if (a <= 0) return; g.fillStyle = css(col, a); g.translate(x, y); for (const q of O[id].g) g.fill(q.path); g.translate(-x, -y) }
const V = Object.fromEntries(C.voice.map(v => [v.id, v])), said = (id, i) => V[id].at + V[id].words[i][1]
// spoken words take shape as they are heard
function spoken(id, voice, first, x, y, t, out, col, from) { line(id, x, y, t, { tin: (q, i) => said(voice, first + q.w) - .07 + .012 * (i % 5), din: .42, tout: out == null ? null : (q, i) => out + i * .006, dout: .75, col, from, soft: true }) }
const wordX = (id, x, w) => { const s = O[id].g.filter(q => q.w === w); return x + (s[0].x + s.at(-1).x) / 2 }

// ---------- pen, sheets, pointers
function trim(pts, k) {
  if (k >= 1) return pts; let L = 0; const d = [0]; for (let i = 1; i < pts.length; i++) d.push(L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const s = L * k, o = [pts[0]]; for (let i = 1; i < pts.length; i++) { if (d[i] <= s) o.push(pts[i]); else { const f = (s - d[i - 1]) / (d[i] - d[i - 1] || 1); o.push([lerp(pts[i - 1][0], pts[i][0], f), lerp(pts[i - 1][1], pts[i][1], f)]); break } } return o
}
function pen(pts, k, col, w = 4, a = 1) { if (k <= 0) return; const p = trim(pts, k); g.strokeStyle = css(col, a); g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.stroke() }
const seg = (a, b, n = 14, wob = 1.6, s = 1) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [lerp(a[0], b[0], u) + wob * Math.sin(u * 7 + s) * Math.sin(Math.PI * u), lerp(a[1], b[1], u) + wob * Math.cos(u * 6 + s * 2) * Math.sin(Math.PI * u)] })
const quad = (a, c, b, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n, m = 1 - u; return [m * m * a[0] + 2 * m * u * c[0] + u * u * b[0], m * m * a[1] + 2 * m * u * c[1] + u * u * b[1]] })
function rr(x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r) }
const rectPts = (w, h, r) => { const o = []; const arc = (cx, cy, a) => { for (let i = 0; i <= 8; i++) o.push([cx + r * Math.cos(a + i / 8 * Math.PI / 2), cy + r * Math.sin(a + i / 8 * Math.PI / 2)]) }; arc(w - r, r, -Math.PI / 2); arc(w - r, h - r, 0); arc(r, h - r, Math.PI / 2); arc(r, r, Math.PI); o.push(o[0]); return [...o.slice(27), ...o.slice(1, 28)] }
const tmp = document.createElement('canvas'), tg = tmp.getContext('2d', { willReadFrequently: true }), tmp2 = document.createElement('canvas'), tg2 = tmp2.getContext('2d', { willReadFrequently: true })
// A sheet of paper: drawn by a strand, filled, and later carried off by the air, rippling
function sheet(x, y, w, h, t, t0, lift, paint, { dur = .46, side = 1, top = 22, far = 1250 } = {}) {
  const dk = io(P(t, t0, t0 + dur)), fill = sm(P(t, t0 + dur * .55, t0 + dur * 1.25)), lk = lift == null ? 0 : P(t, lift, lift + 1.7); if (dk <= 0 || lk >= 1) return
  const body = shadow => {
    if (fill > 0) { g.save(); if (shadow) { g.shadowColor = `rgba(43,30,20,${.17 * fill})`; g.shadowBlur = 34; g.shadowOffsetY = 12 } g.fillStyle = css(SHEET, fill); rr(0, 0, w, h, top); g.fill(); g.restore() }
    pen(rectPts(w, h, top), dk, mix(CLAY, LINE, sm(P(t, t0 + dur, t0 + dur + .5))), lerp(3.5, 1.6, sm(P(t, t0 + dur, t0 + dur + .5))))
    paint()
  }
  if (lk <= 0) { g.save(); g.translate(x, y); body(true); g.restore(); return }
  const m = 70, cw = Math.ceil(w + 2 * m), ch = Math.ceil(h + 2 * m); tmp.width = cw; tmp.height = ch
  const keep = g; g = tg; g.save(); g.translate(m, m); body(false); g.restore(); g = keep
  const e = lk * lk * (1.35 - .35 * lk), amp = 46 * sm(cl(lk * 2.4)), dx = side * (40 * Math.sin(lk * 4) + 190 * e), dy = -far * e
  g.save(); g.translate(x + w / 2 + dx, y + h / 2 + dy); g.rotate(side * (.16 * Math.sin(lk * 5) * sm(lk * 2 > 1 ? 1 : lk * 2) + .1 * e)); g.transform(1, 0, .12 * side * sm(lk), 1 - .22 * sm(lk), 0, 0)
  const st = 4, pad = 50; tmp2.width = cw; tmp2.height = ch + 2 * pad
  for (let i = 0; i < cw; i += st) { const u = i / cw, sw = Math.min(st + 1, cw - i); tg2.drawImage(tmp, i, 0, sw, ch, i, pad + amp * Math.sin(u * 5.2 - t * 5.5) * (.35 + .65 * (side > 0 ? 1 - u : u)), sw, ch) }
  g.shadowColor = 'rgba(43,30,20,.17)'; g.shadowBlur = 34; g.shadowOffsetY = 12; g.drawImage(tmp2, -cw / 2, -ch / 2 - pad)
  g.restore()
}
function poly(list, s) { g.beginPath(); list.forEach((p, i) => i ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s)); g.closePath() }
function arrow(x, y, s, a, style, press = 1) {
  if (a <= 0) return; g.save(); g.globalAlpha = a; g.translate(x, y); g.scale(press, press); g.lineJoin = 'round'
  const you = style === 'you', p = you ? [[1.5, 1.5], [1.5, 18.6], [5.6, 14.9], [8.4, 21.2], [11.3, 19.9], [8.6, 13.8], [14, 13.8]] : [[1.5, 1.5], [19, 8.6], [11.3, 11.3], [8.6, 19]], c = you ? INK : POINT, w = you ? 1.2 : 2.6
  g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 4 * s; g.shadowOffsetY = 1.2 * s; g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = (w + 2.8) * s; poly(p, s); g.stroke(); g.fill(); g.restore()
  g.strokeStyle = g.fillStyle = css(c); g.lineWidth = w * s; poly(p, s); g.stroke(); g.fill(); g.restore()
}
function ring(x, y, t, t0, col) { const k = P(t, t0, t0 + .5); if (k <= 0 || k >= 1) return; g.strokeStyle = css(col, .8 * (1 - k)); g.lineWidth = 3; g.beginPath(); g.arc(x, y, lerp(10, 46, eo(k)), 0, 7); g.stroke() }
function path(t, list) { return [keys(t, list.map(q => [q[0], q[1]])), keys(t, list.map(q => [q[0], q[2]]))] }

// ---------- the arch
const archPath = (pl, s) => { const p = new Path2D(); for (const c of pl) { p.moveTo(c[0] * s, c[1] * s); for (let i = 2; i < c.length; i += 2) p.lineTo(c[i] * s, c[i + 1] * s); p.closePath() } return p }
function level(t, who) { let v = 0; for (const q of C.voice) if (!who || q.who === who) { const e = LV[q.id], i = (t - q.at) * 100, j = Math.floor(i); if (j >= 0 && j < e.length - 1) v = Math.max(v, lerp(e[j], e[j + 1], i - j)) } return v }
const ACT = C.voice.map(v => [v.at - .1, v.at + v.end + .5])
const activity = t => Math.max(...ACT.map(([a, b]) => sm(P(t, a, a + .6)) * (1 - sm(P(t, b, b + .9)))))
function arch(x, y, s, t, { grow = 1, strands = true, col = CLAY, mark = ONCLAY, inner = 1, act = activity(t), lev = level(t), a = 1 } = {}) { // x = centre, y = top
  if (grow <= 0) return; const z = 1 + lev * .06; g.save(); g.globalAlpha = a; g.translate(x, y + 66 * s); g.scale(grow * z, grow * z); g.translate(-30 * s, -66 * s)
  g.fillStyle = css(col); g.fill(archPath(O._arch, s)); g.strokeStyle = css(mark, .35 * inner); g.lineWidth = s; g.stroke(archPath(O._archIn, s))
  if (strands) for (let i = 0; i < 3; i++) ribbon(markPts(i, t, lev, act, 12 * s, 18 * s, 36 * s, 40 * s), () => 36 * s * .12, mark, 1, true)
  g.restore()
}
const AX = 960, AY = 56, AS = 1.75

// ---------- the kite, the string, the hill
const KT = [0, -172, 0], KR = [130, -48, 1], KB = [0, 212, 0], KL = [-130, -48, 1], KC = [0, -48, 0]
function kite(t) { // where it is, and how it turns
  const L = C.liftOut, R = C.reveal, U = C.pull, S = C.push, M = C.morph, bob = sm(P(t, said('u1', 1) - .1, said('u1', 1) + .7)) * (1 - sm(P(t, L - .2, L + .6)))
  const x = keys(t, [[L, 1290], [L + 1.5, 1470, ei], [L + 2.5, 1590, eo], [R[0], 1500], [R[1], 900], [U[0], 890], [U[1], 610], [S[0], 606], [S[1], 960]])
  const y = keys(t, [[L, 384], [L + 1.5, -520, ei], [L + 2.5, -1120, eo], [R[0], -800], [R[1], 455], [U[0], 440], [U[1], 285], [S[0], 280], [S[1], 296]])
  const s = keys(t, [[L, 1], [R[0], 1.5], [R[1], 1.5], [U[0], 1.5], [U[1], .46], [S[0], .46], [S[1], .86]])
  const fl = sm(P(t, R[0], R[1])) * (1 - sm(P(t, S[0] + .6, M[0] + .3))), home = sm(P(t, S[0], S[1])), hang = sm(P(t, L, L + .8))
  return { x: x + fl * s * (16 * Math.sin(t * 1.3) + 7 * Math.sin(t * 2.9)), y: y + fl * s * (20 * Math.sin(t * 1.7 + 1) + 6 * Math.sin(t * 3.7)) - bob * (14 + 6 * Math.sin(t * 2.4)), s,
    rot: lerp(-.3 + hang * .06 * Math.sin(t * 1.9) + fl * (.1 * Math.sin(t * 1.25) + .035 * Math.sin(t * 3.3)) - .03 * bob, 0, home), yaw: lerp(hang * .5, 0, home) + fl * (.3 * Math.sin(t * .95 + .6)), pitch: fl * (.28 + .16 * Math.sin(t * 1.45)), bow: 44 * sm(P(t, L, R[1])) * (1 - home), fl, home }
}
function proj(p, q) { const z0 = p[2] * q.bow, cy = Math.cos(q.yaw), sy = Math.sin(q.yaw), cp = Math.cos(q.pitch), sp = Math.sin(q.pitch), X = p[0] * cy + z0 * sy, Z = -p[0] * sy + z0 * cy, Y = p[1] * cp - Z * sp, z = p[1] * sp + Z * cp, f = 900 / (900 + z), c = Math.cos(q.rot), s = Math.sin(q.rot); return [q.x + q.s * f * (X * c - Y * s), q.y + q.s * f * (X * s + Y * c), z] }
function shade(a, b, c) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], d = Math.hypot(...n) || 1; const s = n[2] < 0 ? -1 : 1; return (n[0] * -.45 + n[1] * -.6 + n[2] * .66) * s / d }
function tailPts(t, q) { const a = proj(KB, q), o = [a], len = 250 * q.s, n = 34, w = q.fl; let x = a[0], y = a[1]; for (let i = 1; i <= n; i++) { const u = i / n, an = Math.PI / 2 + lerp(.12, .62, w) - q.rot * .6 + lerp(.75, .62, w) * Math.sin(u * 6.5 - t * lerp(.0, 4.6, w) + .8) * Math.pow(u, .5); x += Math.cos(an) * len / n; y += Math.sin(an) * len / n; o.push([x, y]) } return o }
const resample = (pts, n) => { const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const L = d.at(-1), o = []; let j = 1; for (let i = 0; i < n; i++) { const s = L * i / n; while (d[j] < s) j++; const f = (s - d[j - 1]) / (d[j] - d[j - 1] || 1); o.push([lerp(pts[j - 1][0], pts[j][0], f), lerp(pts[j - 1][1], pts[j][1], f)]) } return o }
const ARCHPTS = (() => { const c = O._arch[0], p = []; for (let i = 0; i < c.length; i += 2) p.push([c[i] - 30, c[i + 1] - 33]); const an = q => (Math.atan2(q[0], -q[1]) + 2 * Math.PI) % (2 * Math.PI); p.sort((a, b) => an(a) - an(b)); const top = [0, -33]; return [top, ...p.filter(q => an(q) > .01 && an(q) < 6.27), top] })()
function morphed(d, k) { const dia = resample(d.map(p => [p[0], p[1]]), 200), ar = resample(ARCHPTS, 200); return dia.map((p, i) => [lerp(p[0], FX + ar[i][0] * FS, k), lerp(p[1], FY + (ar[i][1] + 33) * FS, k)]) }
const FS = 3.3, FX = 960, FY = 170 // the final arch: scale, centre x, top y

function hand(t) { // the lower end of the string
  const R = C.reveal, U = C.pull, S = C.push, hx = mid('hold') + O.hold.g.at(-1).x, home = [1752, 1120]
  const k = io(P(t, K.hold - .55, K.hold + .35)) * (1 - io(P(t, C.click + .15, C.click + 1.2))), pl = hill(t)
  let p = [lerp(home[0], hx, k), lerp(home[1], 921, k)]
  const r = sm(P(t, R[0], R[1])); p = [lerp(p[0], 1500, r), lerp(p[1], 1300, r)]
  const u = sm(P(t, U[0] - .1, U[0] + 1.3)); p = [lerp(p[0], pl.hand[0], u), lerp(p[1], pl.hand[1], u)]
  return { p, taut: k }
}
function hill(t) { const a = 1 - eo(P(t, C.pull[0] + .1, C.pull[1])), b = ei(P(t, C.push[0], C.push[1] - .3)), dy = 620 * a + 900 * b; return { dy, hand: [1403, ridge(1437, 940) + 4 - 102 + dy] } }
function stringPts(t, q) {
  const a = proj([0, lerp(206, -20, sm(P(t, C.liftOut, C.liftOut + 1.4))), 0], q), { p: b, taut } = hand(t), w = Math.max(q.fl, sm(P(t, C.gust, C.gust + 1.5)) * .5), settle = P(t, C.liftOut, C.liftOut + 2)
  const sg = lerp(lerp(84, 60, settle), 0, taut) * lerp(1, .8, q.fl) + w * 26 * Math.sin(t * 2.1), n = 60, o = [], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1
  const str = sm(P(t, said('u1', 5) - .08, said('u1', 5) + .3)) * (1 - sm(P(t, C.liftOut - .3, C.liftOut + .4)))
  const t0 = K.hold + .3, ring = (t > t0 ? taut * 6 * Math.exp(-(t - t0) * 3.5) * Math.sin((t - t0) * 26) : 0) + (t > C.click ? 13 * Math.exp(-(t - C.click) * 2.2) * Math.sin((t - C.click) * 30) : 0)
  const near = 1 - str * .8
  for (let i = 0; i <= n; i++) { const u = i / n, bow = Math.sin(Math.PI * u), k = sg * near * bow * (1 - .25 * u) + ring * bow + w * 7 * Math.sin(u * 14 - t * 5) * bow; o.push([a[0] + dx * u - dy / d * k * -1 * -1, a[1] + dy * u + dx / d * k]) }
  return o
}
const KS = C.kiteStart
function drawKite(t) {
  const q = kite(t), T = proj(KT, q), R = proj(KR, q), B = proj(KB, q), L = proj(KL, q), X = proj(KC, q), M = C.morph
  const st = (a, b) => sm(P(t, KS + a, KS + b)), done = t > KS + 3, mk = ss(P(t, M[0], M[1])), fly = t > C.liftOut + 1.4, ik = sm(P(t, C.fill + .55, C.fill + 1.25)), UMB = hex(0x9C4A2A), ink = !fly ? INK : ik < .5 ? mix(CREAM, UMB, ik * 2) : mix(UMB, hex(0x43200F), ik * 2 - 1)
  if (t < KS || (q.y < -380 && t < C.reveal[0])) { if (t < KS) return }
  // string
  const sp = stringPts(t, q), sk = st(1.3, 2.0), pull = ss(P(t, C.push[0] + 1.45, M[0] + .6)), sc = mix(CLAY, CLAYN, nightAt(t))
  if (pull < 1) { const p = sk < 1 ? trim(sp, sk) : trim(sp, 1 - pull); g.strokeStyle = css(sc); g.lineWidth = 3.2 + 1.2 * hand(t).taut; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); p.forEach((a, i) => i ? g.lineTo(...a) : g.moveTo(...a)); g.stroke() }
  if (q.y < -720) return
  // tail
  const tl = tailPts(t, q), tk = st(1.0, 1.6) * (1 - eo(P(t, C.push[0] + 1.1, M[0] + .35))), lw = Math.max(2.4, 4.4 * Math.sqrt(q.s))
  if (tk > .03) { pen(tl, tk, ink, lw * .8); [.3, .58, .86].forEach((u, j) => { const k = cl((tk - u) * 9); if (k <= 0) return; const i = Math.round(u * 34), a = tl[i], b = tl[Math.min(34, i + 1)], an = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, z = 25 * q.s * k; for (const s of [1, -1]) { g.save(); g.translate(...a); g.rotate(an); g.beginPath(); g.moveTo(0, 0); g.lineTo(s * z, -z * .45); g.lineTo(s * z * .86, z * .5); g.closePath(); g.lineJoin = 'round'; g.fillStyle = css(j === 1 ? CLAYN : CLAY); g.fill(); g.strokeStyle = css(ink); g.lineWidth = lw * .55; g.stroke(); g.restore() } }) }
  // sail: warm air fills it from the bottom up
  const f = sm(P(t, C.fill, C.fill + 1.25)); const w3 = p => [p[0], p[1], p[2] * q.bow]
  if (f > 0 && mk < .5) {
    g.save(); if (mk > 0) { const m = morphed([T, R, B, L, T], mk); g.beginPath(); m.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.fillStyle = css(CLAY); g.fill(); g.clip(); g.globalAlpha = 1 - mk * 2 } if (f < 1) { const y0 = Math.max(B[1], L[1], R[1]) + 30, y1 = T[1] - 40, y = lerp(y0, y1, f); g.beginPath(); g.moveTo(q.x - 400, y0 + 60); for (let i = 0; i <= 40; i++) { const x = q.x - 400 + i * 20; g.lineTo(x, y + 17 * Math.sin(x * .022 + t * 6)) } g.lineTo(q.x + 400, y0 + 60); g.closePath(); g.clip() }
    const base = [hex(0xD4744E), hex(0xB9532F), hex(0xC9623C), hex(0xE59A76)], V3 = [KT, KR, KB, KL].map(p => { const c = Math.cos(q.yaw), s = Math.sin(q.yaw), [x, y, z] = w3(p); return [x * c + z * s, y, -x * s + z * c] }), c3 = w3(KC), P2 = [T, R, B, L]
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, l = shade(c3, V3[i], V3[j]), c = mix(mix(base[i], l > .66 ? hex(0xF6C9A8) : hex(0x7E3118), cl(Math.abs(l - .66) * .9, 0, .5)), CLAY, mk > 0 ? cl(mk * 2.5) : 0); g.fillStyle = g.strokeStyle = css(c); g.lineWidth = 1; g.beginPath(); g.moveTo(...X.slice(0, 2)); seg(P2[i], P2[j], 14, 2.2 * q.s, i + 1).forEach(p => g.lineTo(...p)); g.closePath(); g.fill(); g.stroke() }
    g.restore()
  }
  if (mk <= 0) {
    const wob = done ? 0 : 1, e = [T, R, B, L, T], o = []; for (let i = 0; i < 4; i++) o.push(...seg(e[i], e[i + 1], 14, 2.2 * q.s, i + 1)); pen(o, st(0, .7), ink, lw)
    const fc = fly ? mix(ink, hex(0x5A2412), .8 * sm(P(t, C.fill + .55, C.fill + 1.25))) : ink; const via = (a, b) => [...seg(a, X, 8, q.s, 2), ...seg(X, b, 8, q.s, 4)]; pen(via(T, B), st(.65, .88), fc, lw * .8); pen(via(L, R), st(.85, 1.05), fc, lw * .8)
  } else {
    const m = morphed([T, R, B, L, T], mk)
    g.beginPath(); m.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); if (mk >= .5) { g.fillStyle = css(CLAY); g.fill() } g.lineJoin = 'round'; if (mk < .5) { g.strokeStyle = css(mix(ink, CLAY, cl(mk * 4)), 1 - cl(mk * 2)); g.lineWidth = lw; g.stroke() }
    if (mk < .4) { g.save(); g.clip(); for (const l of [[B, X, T], [L, X, R]]) pen(l.map(p => [p[0], p[1]]), 1, mix(hex(0x5A2412), CLAY, cl(mk * 3)), lw * .8, 1 - cl(mk * 2.6)); g.restore() }
    for (let i = 0; i < 3; i++) { const k = eo(P(t, M[0] + .78 + [.1, 0, .2][i], M[1] + .35 + [.1, 0, .2][i])); if (k > .06) ribbon(resample(trim(markPts(i, t, 0, finalAct(t), FX - 18 * FS, FY + 18 * FS, 36 * FS, 40 * FS), Math.max(.02, k)), 30), () => 36 * FS * .12 * sm(cl((k - .06) * 4)), ONCLAY, 1, true) }
    g.save(); g.translate(FX - 30 * FS, FY); g.strokeStyle = css(ONCLAY, .35 * sm(P(mk, .9, 1))); g.lineWidth = FS; g.stroke(archPath(O._archIn, FS)); g.restore()
  }
}
const finalAct = t => 1 - sm(P(t, C.small + 1.7, C.small + 4.7))
function sketchNotes(t) { // wind arrows and labels, drawn beside the kite
  const out = sm(P(t, C.liftOut - .1, C.liftOut + .5)), up = 260 * ei(P(t, C.liftOut - .1, C.liftOut + .9)); if (t < KS + 1.6 || out >= 1) return
  const wv = sm(P(t, said('u1', 1) - .08, said('u1', 1) + .25)) * (1 - sm(P(t, said('u1', 4), said('u1', 4) + .8)))
  for (let i = 0; i < 3; i++) {
    const k = sm(P(t, KS + 1.7 + i * .16, KS + 2.15 + i * .16)); if (k <= 0) continue
    const x0 = 1690 - i * 12, y0 = 300 + i * 62 - up, o = [], len = 176 - i * 14, sh = wv * 16 * Math.sin((t - said('u1', 1)) * 4.2); for (let j = 0; j <= 30; j++) { const u = j / 30; o.push([x0 - len * u - sh, y0 - 22 * u + 11 * Math.sin(u * 6.2 + i - (t > said('u1', 1) ? (t - said('u1', 1)) * 5 * wv : 0))]) }
    pen(o, k, CLAY, 4 + wv * 1.4, 1 - out); if (k > .9) { const e = o.at(-1), p = o.at(-4), an = Math.atan2(e[1] - p[1], e[0] - p[0]), h = (k - .9) * 10; for (const s of [.55, -.55]) pen([e, [e[0] - 18 * h * Math.cos(an + s), e[1] - 18 * h * Math.sin(an + s)]], 1, CLAY, 4 + wv * 1.4, 1 - out) }
  }
  const a = sm(P(t, KS + 2.2, KS + 2.6)) * (1 - out), b = sm(P(t, KS + 2.35, KS + 2.75)) * (1 - out)
  put('lwind', 1588, 246 - up, mix(INK, CLAY, wv), a); const sv = sm(P(t, said('u1', 5) - .08, said('u1', 5) + .25)); const ly = 694 - up * .4, lp = stringPts(t, kite(t)).find(p => p[1] >= ly) || [1462, ly]; put('lstring', lp[0] + 36, ly + 12, mix(INK, CLAY, sv), b)
}
function person(x, y, s, t, flip, reach, scarf) { // two small paper figures, seen from behind
  g.save(); g.translate(x, y); g.scale(s * flip, s); g.fillStyle = g.strokeStyle = css(INK); g.lineCap = g.lineJoin = 'round'
  g.lineWidth = 7; g.beginPath(); g.moveTo(-6, -30); g.lineTo(-8, 2); g.moveTo(6, -30); g.lineTo(9, 2); g.stroke()
  g.beginPath(); g.moveTo(-9, -82); g.quadraticCurveTo(0, -90, 9, -82); g.lineTo(17, -26); g.quadraticCurveTo(0, -20, -17, -26); g.closePath(); g.fill()
  g.beginPath(); g.ellipse(-1, -101, 11.5, 13, -.1, 0, 7); g.fill()
  g.lineWidth = 6.5; g.beginPath(); g.moveTo(-6, -76); if (reach) { g.quadraticCurveTo(-20, -74, -30, -92); g.moveTo(5, -76); g.quadraticCurveTo(-12, -66, -26, -84) } else g.quadraticCurveTo(-17, -62, -15, -44); g.stroke()
  g.strokeStyle = css(scarf); g.lineWidth = 6; g.beginPath(); g.moveTo(-8, -87); g.lineTo(8, -87); g.stroke(); g.lineWidth = 5; g.beginPath(); g.moveTo(7, -86); for (let i = 1; i <= 5; i++) g.lineTo(7 + 4.6 * i * -1 * flip * -1, -86 + 2.6 * Math.sin(i * .9 - t * 7) + i * .9); g.stroke()
  g.restore()
}
const ridge = (x, o) => o + 60 * Math.sin((x - 900) * .0021) - 58 * Math.exp(-Math.pow((x - 1440) / 430, 2))
function land(t) {
  const h = hill(t); if (t < C.pull[0] || h.dy > 800) return
  const draw = (f, c0, c1) => { const gr = g.createLinearGradient(0, 760 + h.dy, 0, 1080 + h.dy); gr.addColorStop(0, css(c0)); gr.addColorStop(1, css(c1)); g.fillStyle = gr; g.beginPath(); g.moveTo(-10, 1090); for (let x = -10; x <= W + 10; x += 10) g.lineTo(x, f(x)); g.lineTo(W + 10, 1090); g.fill() }
  draw(x => 862 + h.dy * .55 + 46 * Math.sin(x * .0026 + 1.2) + 14 * Math.sin(x * .0071), hex(0xEBB795), hex(0xE7AD88)); draw(x => 925 + h.dy * .78 + 40 * Math.sin(x * .0031 + 3.1), hex(0xD98F69), hex(0xD08057))
  const f = x => ridge(x, 940 + h.dy); draw(f, hex(0xB65A37), hex(0x98452A))
  g.strokeStyle = css(hex(0x8A3B22)); g.lineWidth = 2.2; g.lineCap = 'round'; for (let i = 0; i < 80; i++) { const x = rnd(i + 900) * W, d = rnd(i + 400), y = f(x) + 3 + d * d * 16, l = 12 + 12 * rnd(i), b = -7 - 6 * Math.sin(t * 2.6 + x * .008); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + b * .2, y - l * .6, x + b, y - l); g.stroke() }
  person(1437, f(1437) + 4, 1.12, t, 1, true, CLAYN); person(1516, f(1516) + 4, 1.0, t + 1, 1, false, hex(0xF3DFC6))
}

// ---------- the scenes
function opening(t) {
  // strands that gather into the arch
  const A = C.archForm, end = A + 1.6, G = eo(P(t, .4, 3.4)), body = back(P(t, A + .62, A + 1.42))
  if (t < end) {
    if (t > A + .62) arch(AX, AY, AS, t, { grow: body, strands: false, inner: sm(P(t, A + 1.2, end)) })
    for (let i = 0; i < 3; i++) {
      const m = ss(P(t, A + i * .06, A + 1.1 + i * .06)), air = airPts(i, t, G), mk = markPts(i, t, 0, activity(t), AX - 18 * AS, AY + 18 * AS, 36 * AS, 40 * AS), o = air.map((p, k) => [lerp(p[0], mk[k][0], m), lerp(p[1], mk[k][1], m)])
      const w1 = 36 * AS * .12, c = mix(CLAY, ONCLAY, sm(P(t, A + .78, A + 1.08)))
      ribbon(o, u => lerp(3 + 17 * Math.pow(Math.sin(Math.PI * cl(u * .8 + .12)), .8), w1, m), c, u => lerp((1 - u) * .62 * G, 1, sm(cl(m * 1.5))), true)
    }
  }
  // "A word is only warm air."  ->  "And warm air rises."
  if (t < K.line2out + 2.4) {
    const y = 470, sp = 34, w1 = O.l1a.width + sp + O.l1b.width, x1 = (W - w1) / 2, w2 = O.l2a.width + O.l2b.width + O.l2c.width + 2 * sp, x2 = (W - w2) / 2, s = .042
    const go = (d) => (q, i) => K.line2out + d + i * .035 + rnd(i + 7) * .1
    if (t < K.line2 + 2) line('l1a', x1, y, t, { tin: (q, i) => K.line1 + q.w * .16 + i * s, din: 1.15, tout: (q, i) => K.line2 - .35 + (10 - i) * .022, dout: .95 })
    const m = ss(P(t, K.line2 - .1, K.line2 + 1.05)), xa = x1 + O.l1a.width + sp, xb = x2 + O.l2a.width + sp
    line('l1b', lerp(xa, xb, m), y, t, { tin: (q, i) => K.line1 + 1.0 + i * s, din: 1.25, tout: (q, i) => i === O.l1b.g.length - 1 ? K.line2 - .3 : K.line2out + .16 + i * .035 + rnd(i + 7) * .1, dout: 1.25, col: CLAY })
    line('l2a', x2, y, t, { tin: (q, i) => K.line2 + .35 + i * s, din: 1, tout: go(.3), dout: 1.25 })
    line('l2c', xb + O.l2b.width + sp, y, t, { tin: (q, i) => K.line2 + .75 + i * .07, din: 1.2, tout: go(0), dout: 1.25 })
  }
}
const L1 = [mid('p1a'), 892], L2 = [mid('p1b'), 974]
function ask(t) {
  if (t < V.p1.at || t > C.liftOut + 2) return
  const out = V.u1.at - .25
  wisp(t, KS - .06, .42, [wordX('p1a', L1[0], 4), L1[1] - 50], proj(KT, kite(t)), 40, CLAY)
  const SX = 400, SY = 236, SW = 470, SH = 430, S = C.sheetStart
  wisp(t, S - .1, .4, [wordX('p1b', L2[0], 1), L2[1] - 52], [SX + 22, SY], -190, CLAY)
  const at = [.5, .8, 1.1, 1.35].map(v => S + v)
  sheet(SX, SY, SW, SH, t, S, C.liftOut, () => {
    typed('nt', 44, 92, t, (q, i) => at[0] + i * .05, INK)
    ;['n1', 'n2', 'n3'].forEach((id, j) => { const y = 176 + j * 74, a = sm(P(t, at[j + 1] - .05, at[j + 1] + .12)); g.strokeStyle = css(CLAY, a); g.lineWidth = 2.6; g.beginPath(); g.arc(58, y - 12, 12, 0, 7); g.stroke(); typed(id, 92, y, t, (q, i) => at[j + 1] + i * (j === 2 ? .017 : .04), INK) })
  }, { side: -1 })
  sketchNotes(t)
  const [px, py] = path(t, [[S + .1, 760, 720], [at[0], SX + 60, SY + 104], [at[0] + .22, SX + 148, SY + 100], [at[1], SX + 108, SY + 178], [at[1] + .22, SX + 196, SY + 178], [at[2], SX + 108, SY + 252], [at[2] + .2, SX + 198, SY + 252], [at[3], SX + 108, SY + 326], [at[3] + .26, SX + 336, SY + 326], [at[3] + 1.1, SX + 388, SY + 356]])
  const lf = C.liftOut; arrow(px, py + 0, 2.5, sm(P(t, S + .15, S + .45)) * (1 - sm(P(t, lf - .1, lf + .3))), 'updraft')
  spoken('p1a', 'p1', 0, ...L1, t, out, INK, CLAY); spoken('p1b', 'p1', 7, ...L2, t, out + .05, INK, CLAY)
  spoken('u1', 'u1', 0, mid('u1'), 934, t, C.liftOut, CLAY, CLAYN)
}
function stillTalking(t) { if (t < K.still - .1 || t > K.stillOut + 2) return; line('still', mid('still'), 600, t, { tin: (q, i) => K.still + q.w * .1 + i * .028, din: 1.05, tout: (q, i) => K.stillOut + i * .016 + rnd(i) * .08, dout: 1 }) }
function message(t) {
  if (t < V.p2.at || t > C.msgLift + 2.5) return
  const S = C.msgSheet, X = 560, Y = 476, Wd = 800, Hd = 270, sx = mid('p2'), w = i => said('p2', i) + .05
  wisp(t, S - .12, .42, [wordX('p2', sx, 0), 878], [X + 22, Y], -60, CLAY)
  sheet(X, Y, Wd, Hd, t, S, C.msgLift, () => {
    put('mto', 48, 86, SOFT, sm(P(t, S + .4, S + .6))); typed('mn', 100, 87, t, (q, i) => w(1) + .12 + i * .04, INK)
    g.fillStyle = css(LINE, sm(P(t, S + .45, S + .8))); g.fillRect(48, 122, (Wd - 96) * eo(P(t, S + .45, S + 1)), 1.6)
    const bx = 48, by = 194; typed('mb', bx, by, t, (q, i) => w(q.w + 2) + (i % 6) * .022, INK)
  }, { side: 1 })
  const veil = .55 * sm(P(t, C.card, C.card + .6)) * (1 - sm(P(t, C.click + .05, C.click + .4))); if (veil > 0) { g.fillStyle = css(hex(0xF8EFE4), veil); rr(X - 1, Y - 1, Wd + 2, Hd + 2, 23); g.fill() }
  // the card that waits
  const k = C.card, a = eo(P(t, k, k + .55)), gone = ei(P(t, C.click + .16, C.click + .55)), CW = 720, CH = 226, cx = 600, cy = 204
  if (t > k && gone < 1) {
    const s = lerp(.86, 1, a) * lerp(1, .12, gone); g.save(); g.globalAlpha = cl(a * 1.5) * (1 - gone * .9); g.translate(960, 172); g.scale(s, s); g.translate(-960, -172 - lerp(34, 0, a)); g.translate(cx, cy)
    g.save(); g.shadowColor = 'rgba(43,30,20,.2)'; g.shadowBlur = 38; g.shadowOffsetY = 12; g.fillStyle = css(SHEET); rr(0, 0, CW, CH, 24); g.fill(); g.restore(); g.strokeStyle = css(LINE); g.lineWidth = 1.6; rr(0, 0, CW, CH, 24); g.stroke()
    put('ct', 36, 60, INK); put('cs', 36, 110, INK); put('ca', 36, 178, SOFT)
    const nw = O.cn.width + 48, yw = O.cy.width + 48, yx = CW - 34 - yw, nx = yx - 14 - nw, pr = P(t, C.click - .02, C.click + .05)
    g.fillStyle = css(INSET); rr(nx, 142, nw, 54, 14); g.fill(); put('cn', nx + 24, 178, INK); g.fillStyle = css(mix(CLAY, hex(0x8F3C20), pr)); rr(yx, 142, yw, 54, 14); g.fill(); put('cy', yx + 24, 178, ONCLAY); g.restore()
  }
  const bx = X + 48, by = Y + 212, xw = i => X + 48 + O.mb.g.filter(q => q.w === i).at(-1).x + 18
  const [px, py] = path(t, [[S + .2, 1330, 820], [w(1), X + 110, Y + 100], [w(1) + .35, X + 212, Y + 100], [w(2), bx + 8, by], [w(2) + .3, xw(0), by], [w(3) + .12, xw(1), by], [w(4) + .25, xw(2), by], [w(5) + .1, xw(3), by], [w(6) + .08, xw(4), by], [w(7) + .22, xw(5), by], [k + .2, xw(5) + 20, by], [k + 1.1, 1262, Y + 196]])
  const lift = sm(P(t, C.msgLift, C.msgLift + .5)); arrow(px, py, 2.5, sm(P(t, S + .25, S + .55)) * (1 - lift), 'updraft')
  spoken('p2', 'p2', 0, sx, 930, t, V.p2.at + V.p2.end + .35, INK, CLAY)
  line('hold', mid('hold'), 928, t, { tin: (q, i) => K.hold + q.w * .13 + i * .03, din: 1.0, tout: (q, i) => K.holdOut + i * .016, dout: 1 })
  // your own cursor
  const yx = 1320 - 34 - (O.cy.width + 48) / 2 + 6, [ux, uy] = path(t, [[C.click - 1.45, 1700, 1120], [C.click - .22, yx, 376], [C.click + .5, yx, 376], [C.click + 1.5, 1700, 1140]])
  ring(yx + 2, 378, t, C.click, CLAY); arrow(ux, uy, 2.4, P(t, C.click - 1.5, C.click - 1.3) * (1 - P(t, C.click + 1.4, C.click + 1.6)), 'you', 1 - .12 * Math.sin(Math.PI * P(t, C.click - .07, C.click + .16)))
}
const speed = t => keys(t, [[0, 3], [C.dusk[0], 3], [C.gust, 4], [C.gust + .6, 6], [C.gust + 1.1, 9], [C.gust + 1.6, 12], [C.gust + 2.1, 14]], x => x)
function watch(t) {
  const pan = 1250 * ss(P(t, C.reveal[0], C.reveal[1])), n = nightAt(t); if (t < V.p3.at || pan > 1240) return
  const S = C.windSheet, X = 660, Y = 330, WW = 600, HH = 290; g.save(); g.translate(0, pan)
  // the moon goes up while nothing else does
  const mk = P(t, C.dusk[0] + 1.6, C.reveal[1]); if (mk > 0) { const x = lerp(150, 330, mk), y = lerp(900, 250, eo(mk)); const a = n * sm(cl(mk * 5)), gl = g.createRadialGradient(x, y, 30, x, y, 260); gl.addColorStop(0, css(CREAM, .13 * a)); gl.addColorStop(1, css(CREAM, 0)); g.fillStyle = gl; g.fillRect(x - 260, y - 260, 520, 520); g.fillStyle = css(hex(0xF1E3CC), a * .95); g.beginPath(); g.arc(x, y, 43, 0, 7); g.fill() }
  wisp(t, S - .02, .42, [wordX('p3', mid('p3'), 5), 800], [X + 22, Y], -120, CLAY)
  const away = io(P(t, K.barely - 1.2, K.barely - .3)) * (1 - eo(P(t, C.gust, C.gust + .7))), sc = lerp(1, .12, away)
  g.save(); g.translate(960, 172); g.scale(sc, sc); g.translate(-960, -172); g.globalAlpha = 1 - sm(P(away, .5, .96))
  sheet(X, Y, WW, HH, t, S, null, () => {
    const a = sm(P(t, S + .45, S + .8)); put('wt', 40, 62, SOFT, a); const v = Math.round(speed(t)), ds = String(v).split(''); let x = 38; for (const d of ds) { put('d' + d, x, 196, INK, a); x += O['d' + d].width + 2 } put('mph', x + 14, 194, SOFT, a)
    const o = [], x0 = 268, x1 = WW - 44, t0 = S + .6, t1 = C.reveal[0] + .8, e = cl((t - t0) / (t1 - t0)), m = Math.max(2, Math.round(160 * e)); for (let i = 0; i <= m; i++) { const u = e * i / m, tt = lerp(t0, t1, u), sp = speed(tt); o.push([lerp(x0, x1, u), 222 - sp * 9.4 - sp * .9 * Math.sin(tt * 6.1) - sp * .6 * Math.sin(tt * 10.7 + 1)]) }
    g.fillStyle = css(LINE, a); g.fillRect(x0, 236, x1 - x0, 1.6); if (t > t0) { pen(o, 1, CLAY, 4.2); const q = o.at(-1); g.fillStyle = css(CLAY); g.beginPath(); g.arc(q[0], q[1], 7, 0, 7); g.fill() }
  })
  if (n > 0 && t > C.dusk[0]) { g.fillStyle = css(hex(0x8A5A34), .2 * n); rr(X, Y, WW, HH, 22); g.fill() }
  g.restore()
  spoken('p3', 'p3', 0, mid('p3'), 856, t, V.p3.at + V.p3.end + .35, INK, CLAY)
  line('barely', mid('barely'), 600, t, { tin: (q, i) => K.barely + q.w * .1 + i * .024, din: 1.0, tout: (q, i) => K.barelyOut + i * .01, dout: .7, col: CREAM, from: CLAYN })
  spoken('u2', 'u2', 0, mid('u2'), 858, t, C.reveal[0] + .95, CLAYN, CREAM)
  g.restore()
}
function ending(t) {
  if (t < C.title - .2) return
  const z = 1
  line('name', mid('name') - 4, 598, t, { tin: (q, i) => C.title + i * .07, din: 1.3, soft: true })
  line('tag', mid('tag'), 736, t, { tin: (q, i) => C.tagline + q.w * .09 + i * .016 + (q.w > 1 ? .45 : 0), din: .9 })
  put('pow', mid('pow'), 808, SOFT, sm(P(t, C.small, C.small + .9))); put('ind', mid('ind'), 1006, SOFT, sm(P(t, C.small + .5, C.small + 1.4)))
}

// ---------- paper grain, fixed, so it sits in the sheet rather than crawling
const grain = (() => { const c = document.createElement('canvas'); c.width = c.height = 480; const x = c.getContext('2d'), d = x.createImageData(480, 480); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < d.data.length; i += 4) { const v = (r() + r() + r()) / 3; d.data[i] = d.data[i + 1] = d.data[i + 2] = v > .5 ? 255 : 0; d.data[i + 3] = Math.abs(v - .5) * 46 } x.putImageData(d, 0, 0); return main.createPattern(c, 'repeat') })()

let flowTable = null
function flowAt(t) { // distance travelled by the air: the integral of a smooth speed curve
  if (!flowTable) { flowTable = [0]; const v = s => keys(s, [[0, 90], [C.reveal[0], 160], [C.reveal[0] + 1.2, 560], [C.pull[1], 420], [C.morph[0], 360], [C.morph[1] + 1, 95], [99, 80]]); for (let i = 1; i <= C.duration * 100 + 200; i++) flowTable.push(flowTable[i - 1] + v(i / 100) / 100) }
  const i = t * 100, j = Math.floor(i); return lerp(flowTable[j], flowTable[j + 1], i - j)
}
function seek(t) {
  g = main; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1
  const [a, b] = sky(t), gr = g.createLinearGradient(0, 0, 0, H); const fine = c => `color(srgb ${c.map(v => (v / 255).toFixed(5)).join(' ')})`; gr.addColorStop(0, fine(a)); gr.addColorStop(1, fine(b)); g.fillStyle = gr; g.fillRect(0, 0, W, H) // fractional colour, so slow fades never step
  const lx = 620 + 260 * Math.sin(t * .07), li = g.createRadialGradient(lx, 260, 60, lx, 260, 1250); li.addColorStop(0, `rgba(255,252,244,${.5 * Math.max(1 - sm(P(t, C.dusk[0], C.dusk[0] + 1.3)), sm(P(t, lerp(...C.dawn, .5), C.dawn[1])))})`); li.addColorStop(1, 'rgba(255,252,244,0)'); g.fillStyle = li; g.fillRect(0, 0, W, H)
  // air in the finale and under the title
  const wind = sm(P(t, C.gust + .3, C.reveal[1])) * (1 - sm(P(t, C.push[0], C.morph[1] + .4))), calm = sm(P(t, C.morph[0], C.title + 2)), edge = x => .12 + .88 * sm(cl((Math.abs(x - 960) - 330) / 520))
  field(t, .62 * wind, mix(hex(0xE9A27E), hex(0xD98A66), sm(P(t, C.dawn[1] - 1, C.pull[1]))), 32, flowAt, -150, quiet)
  field(t, .34 * calm, CLAYN, 30, flowAt, -60, edge)
  land(t)
  if (t < C.archForm + 1.6) opening(t)
  ask(t); stillTalking(t)
  if (t >= C.archForm + 1.6 && t < C.reveal[1]) { const n = nightAt(t); arch(AX, AY + 1250 * ss(P(t, C.reveal[0], C.reveal[1])), AS, t, { col: mix(CLAY, CLAYN, n), mark: n < .5 ? mix(ONCLAY, hex(0x9A5033), n * 2) : mix(hex(0x9A5033), hex(0x2A1A12), n * 2 - 1) }) }
  message(t)
  if (t >= V.p3.at) watch(t)
  drawKite(t)
  ending(t)
  const s = sm(P(t, K.simulated, K.simulated + .5)) * (1 - sm(P(t, K.simulatedOut, K.simulatedOut + .5))); put('sim', 72, 1030, SOFT, s)
  g.globalCompositeOperation = 'soft-light'; g.globalAlpha = .55; g.fillStyle = grain; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
}
// The poster: the hill shot with the name set in its open sky
let quiet = null
function poster() { quiet = x => 1 - sm(P(x, 820, 1000)); seek(50.6); quiet = null; put('name', 1010, 330, INK); put('tag', 1016, 462, INK); put('ind', 72, 1032, hex(0xF6DCC4)) }
window.poster = poster; window.seek = seek; window.ready = true
