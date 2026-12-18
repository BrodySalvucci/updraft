// The demo cut. One take: the camera chases Updraft's cursor across a desk of coloured paper.
// Everything is a pure function of time, so any frame can be drawn on its own.
const W = 1920, H = 1080, C = CUES, O = OUT, LV = LEVELS
const cv = document.getElementById('c'), main = cv.getContext('2d', { alpha: false, willReadFrequently: true })
let g = main
// ---------- maths
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, k) => a + (b - a) * k, P = (t, a, b) => cl((t - a) / (b - a)), TAU = Math.PI * 2
const sm = k => k * k * (3 - 2 * k), ss = k => k * k * k * (k * (6 * k - 15) + 10), io = k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, eo = k => 1 - (1 - k) ** 3, eo5 = k => 1 - (1 - k) ** 5, ei = k => k ** 3
const spring = (s, w = 17, d = 8.5) => s <= 0 ? 0 : 1 - Math.exp(-d * s) * Math.cos(w * s) // lands fast, with one small bounce
const rnd = s => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const hex = h => [h >> 16 & 255, h >> 8 & 255, h & 255], mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], k)), css = (c, a = 1) => `rgba(${c[0].toFixed(1)},${c[1].toFixed(1)},${c[2].toFixed(1)},${a})`
const INK = hex(0x2B2621), SOFT = hex(0x71675B), CLAY = hex(0xB9532F), POINT = hex(0xD2613A), LIGHT = hex(0xE08560), ON = hex(0xFFFAF2), SHEET = hex(0xFCF8F0), INSET = hex(0xEEE6D7), LINE = hex(0xDDD2BE), PAPER = hex(0xF6F0E5), FLOOR = hex(0xEADCC5), PEACH = hex(0xF0B58F), MOSS = hex(0x667A50), SUN = hex(0xF2C879)
// ---------- drawing
function ribbon(pts, w, col, alpha = 1, cap) {
  const n = pts.length, L = [], R = []; if (n < 2) return
  for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, h = w(i / (n - 1)) / 2; L.push([pts[i][0] - dy / d * h, pts[i][1] + dx / d * h]); R.push([pts[i][0] + dy / d * h, pts[i][1] - dx / d * h]) }
  g.fillStyle = css(col, alpha); g.beginPath(); g.moveTo(...L[0]); for (let i = 1; i < n; i++) g.lineTo(...L[i]); for (let i = n - 1; i >= 0; i--) g.lineTo(...R[i]); g.closePath(); g.fill()
  if (cap) for (const [p, u] of [[pts[0], 0], [pts[n - 1], 1]]) { g.beginPath(); g.arc(p[0], p[1], w(u) / 2, 0, TAU); g.fill() }
}
for (const id in O) if (O[id].g) for (const q of O[id].g) { const p = new Path2D(); for (const c of q.p) { p.moveTo(c[0], c[1]); for (let i = 2; i < c.length; i += 2) p.lineTo(c[i], c[i + 1]); p.closePath() } q.path = p }
function put(id, x, y, col, a = 1) { if (a <= 0) return; g.fillStyle = css(col, a); g.save(); g.translate(x, y); for (const q of O[id].g) g.fill(q.path); g.restore() }
// letters jump into place, one after another
function hop(id, x, y, t, when, col, { dur = .3, lift = .55, from = col } = {}) {
  O[id].g.forEach((q, i) => { const s = t - when(q, i); if (s <= 0) return; const k = spring(s * .42 / dur, 17, 9), z = O[id].size; g.save(); g.translate(x + q.x, y + (1 - k) * z * lift); g.scale(lerp(.75, 1, k), lerp(1.5, 1, k)); g.translate(-q.x, 0); g.fillStyle = css(mix(from, col, cl(s / dur)), cl(s / .07)); g.fill(q.path); g.restore() })
}
const typed = (id, x, y, t, t0, each, col) => O[id].g.forEach((q, i) => { if (t >= t0 + i * each) { g.fillStyle = css(col); g.save(); g.translate(x, y); g.fill(q.path); g.restore() } })
const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r) }
const shadow = (a, b, y) => { const z = Math.hypot(g.getTransform().a, g.getTransform().b); g.shadowColor = `rgba(43,26,14,${a})`; g.shadowBlur = b * z; g.shadowOffsetY = y * z } // canvas shadows ignore scale, so scale them here
const noShadow = () => { g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0 }
function win(x, y, w, h, title, t, t0, paint, { rot = 0, scale = 1 } = {}) { // a window that slams down
  const s = t - t0; if (s <= 0) return; const k = spring(s, 19, 9.5)
  g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(rot + (1 - k) * .12); g.scale(lerp(.55, 1, k) * scale, lerp(.55, 1, k) * scale); g.globalAlpha = cl(s / .06); g.translate(-w / 2, -h / 2)
  shadow(.28, 60, 24); g.fillStyle = css(SHEET); rr(0, 0, w, h, 30); g.fill(); noShadow()
  g.save(); rr(0, 0, w, h, 30); g.clip(); paint(); g.fillStyle = css(SHEET); g.fillRect(0, 0, w, 74); g.fillStyle = css(LINE); g.fillRect(0, 74, w, 2); for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(38 + i * 34, 37, 10, 0, TAU); g.fill() } put(title, 148, 48, SOFT); g.restore()
  g.restore()
}
function trim(pts, k) { if (k >= 1) return pts; const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const s = d.at(-1) * k, o = [pts[0]]; for (let i = 1; i < pts.length; i++) { if (d[i] <= s) o.push(pts[i]); else { const f = (s - d[i - 1]) / (d[i] - d[i - 1] || 1); o.push([lerp(pts[i - 1][0], pts[i][0], f), lerp(pts[i - 1][1], pts[i][1], f)]); break } } return o }
function pen(pts, k, col, w) { if (k <= 0) return; g.strokeStyle = css(col); g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); trim(pts, k).forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.stroke() }
function burst(x, y, t, t0, R, cols, n = 16, w = 14) { const s = (t - t0) / .55; if (s <= 0 || s >= .82) return; for (let i = 0; i < n; i++) { const a = TAU * (i + .3 * rnd(i)) / n, f = .65 + .5 * rnd(i + 40), a0 = R * f * eo(cl(s * 1.25 - .25)), a1 = R * f * eo(s), c = Math.cos(a), q = Math.sin(a); ribbon([[x + c * (90 + a0), y + q * (90 + a0)], [x + c * (90 + (a0 + a1) / 2), y + q * (90 + (a0 + a1) / 2)], [x + c * (90 + a1), y + q * (90 + a1)]], () => w * (1 - s), cols[i % cols.length], 1, true) } }
// ---------- the arch and its voice
const DUR = LV.dur, VO = C.voice
function level(t) { let v = 0; for (const q of VO) { const e = LV.e[q.id], i = Math.floor((t - q.at) * 100); if (i >= 0 && i < e.length) v = Math.max(v, e[i]) } return v }
const pathOf = pl => { const p = new Path2D(); for (const c of pl) { p.moveTo(c[0], c[1]); for (let i = 2; i < c.length; i += 2) p.lineTo(c[i], c[i + 1]); p.closePath() } return p }, ARCH = pathOf(O._arch), ARCHIN = pathOf(O._archIn)
function markPts(i, t, lv) { const tall = [.62, .92, .48][i] + lv * .2, X = 12 + 36 * (.24 + .26 * i), top = 18 + 40 * Math.max(.04, .96 - tall), bot = 18 + 40 * .94, h = bot - top, s = 36 * (.13 + lv * .1) * Math.sin(t * 5 + i * 1.3), a = [X, bot], b = [X - s, top + h * .66], c = [X + s * 1.5, top + h * .34], d = [X + 2.2, top], o = []; for (let k = 0; k <= 24; k++) { const u = k / 24, m = 1 - u; o.push([0, 1].map(j => m * m * m * a[j] + 3 * m * m * u * b[j] + 3 * m * u * u * c[j] + u * u * u * d[j])) } return o }
function arch(x, y, s, t, { body = 1, marks = 1, col = CLAY, mark = ON, lv = level(t), sx = 1, sy = 1 } = {}) { // x, y = centre
  g.save(); g.translate(x, y + 33 * s); g.scale(s * sx * (1 + lv * .05), s * sy * (1 + lv * .07)); g.translate(-30, -66); if (body > 0) { g.fillStyle = css(col, body); g.fill(ARCH); g.strokeStyle = css(mark, .35 * body); g.lineWidth = 1; g.stroke(ARCHIN) }
  if (marks > 0) for (let i = 0; i < 3; i++) ribbon(markPts(i, t, lv), () => 4.3, mark, marks, true); g.restore()
}
// ---------- where things are on the desk
const LIST = [-960, -460, 780, 860], MAPHOME = [2960, 90], MAPAT = [-130, -460], MW = 1090, MH = 860, MSG = [-200, -1900, 1060, 470], CARD = [-160, -2330, 980, 372], DL = [3030, -2010, 1340, 560], SPOT = [700, 520], BAR = [3110, -1560, 1180]
const prog = t => { const k = P(t, ...C.ride); return .08 + .92 * lerp(k, sm(k), .7) }, tipX = t => BAR[0] + BAR[2] * prog(t)
// ---------- the cursor's route: [from time, to time, x, y, bulge, loop radius]
const rowY = i => LIST[1] + 330 + i * 130
const ITEMX = LIST[0] + 130, after = (id, x) => x + O[id].width + 24
const ROUTE = [
  [.95, 1.5, LIST[0] + 130, LIST[1] + 120, -260, 0], [C.title, C.title + .26, LIST[0] + 56 + O.lt.width + 20, LIST[1] + 190, 0, 0],
  [1.86, 2.0, ITEMX + 30, rowY(0) + 6, 20, 0], [C.items[0], C.items[0] + .024 * O.i1.g.length, after('i1', ITEMX), rowY(0) + 6, 0, 0, 'type'], [2.36, 2.5, ITEMX + 30, rowY(1) + 6, 60, 0], [C.items[1], C.items[1] + .024 * O.i2.g.length, after('i2', ITEMX), rowY(1) + 6, 0, 0, 'type'], [2.86, 3.0, ITEMX + 30, rowY(2) + 6, 60, 0], [C.items[2], C.items[2] + .024 * O.i3.g.length, after('i3', ITEMX), rowY(2) + 6, 0, 0, 'type'],
  [4.2, C.edit, ITEMX + O.i3.width + 70, rowY(2) + 34, -120, 70], [5.2, 5.6, -330, 250, 90, 0],
  [C.dash[0], C.grab - .08, MAPHOME[0] + 420, MAPHOME[1] + 36, -520, 330], [C.grab, C.snap, MAPAT[0] + 420, MAPAT[1] + 36, 420, 0],
  [7.75, C.circle[0], 0, 0, -80, 0, 'ring'], [C.toNora[0], C.toNora[1], MSG[0] + 140, MSG[1] + 190, 640, 300], [10.0, 10.1, MSG[0] + 300, MSG[1] + 190, 0, 0], [10.1, C.type, MSG[0] + 84, MSG[1] + 320, 30, 0], [C.type, C.type + 1.14, MSG[0] + 60 + O.body.width + 24, MSG[1] + 320, 0, 0, 'type'],
  [11.85, 12.02, CARD[0] + 800, CARD[1] + 372, 60, 0], [12.08, 12.4, CARD[0] + 1260, CARD[1] + 690, 60, 0],
  [C.click + .12, C.ride[0] - .12, BAR[0] + BAR[2] * .08, BAR[1] - 8, -900, 420], [C.ride[0], C.ride[1], 0, 0, 0, 0, 'bar'],
  [C.full, C.full + .62, 4440, -1500, -200, 90], [C.reveal[0] - .1, C.reveal[1], 2150, 900, 900, 500], [20.05, 20.95, -300, -800, 250, 0], [20.95, 21.75, 1650, -760, -500, 0]]
const ringAt = k => { const a = -2.2 + k * TAU * 1.08, gk = 1 + .05 * k; return [MAPAT[0] + SPOT[0] + 205 * gk * Math.cos(a), MAPAT[1] + SPOT[1] + 20 + 150 * gk * Math.sin(a)] }
const rideY = t => BAR[1] - 8 - 26 * Math.abs(Math.sin((t - C.ride[0]) * TAU)) * (1 - P(t, 17.8, 18))
function cursor(t) {
  if (t >= C.circle[0] && t <= C.toNora[0]) return ringAt(io(P(t, ...C.circle)))
  let x = LIST[0] + 380, y = 620, last = 0, next = 99
  for (const r of ROUTE) {
    if (t < r[0]) { next = r[0]; break }
    let [a, b, tx, ty, bow, loop, kind] = r; if (kind === 'ring') [tx, ty] = ringAt(0)
    if (kind === 'bar') { if (t <= b) return [tipX(t), rideY(t)]; x = tipX(b); y = rideY(b); continue }
    if (a > C.circle[1] && a < C.circle[1] + .5) [x, y] = ringAt(1)
    const k = kind === 'type' ? P(t, a, b) : io(P(t, a, b)), dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1, b4 = 4 * k * (1 - k) * bow, th = TAU * ss(cl(P(t, a, b) * 1.3 - .15))
    const nx = x + dx * k - dy / d * b4, ny = y + dy * k + dx / d * b4
    if (t <= b) return [nx + loop * Math.sin(th), ny - loop * (1 - Math.cos(th))]
    x = tx; y = ty; last = b
  }
  const idle = sm(P(t, last, last + .3)) * (1 - sm(P(t, next - .15, next)))
  return [x + 5 * idle * Math.sin(t * 3.1), y + 6 * idle * Math.sin(t * 4.3)]
}
// ---------- the camera: springs after a target, leaning into its turns. [time, x, y, zoom, how much it follows the cursor]
const SHOTS = [[0, -480, -20, .62, 0], [.95, -570, -60, 1.0, .1], [2.0, -580, -90, 1.08, .1], [3.0, -570, -80, 1.14, .1], [4.35, -530, -70, 1.24, .12], [C.dash[0] - .1, 300, 0, .66, .94], [C.grab + .1, 300, 0, .74, .9], [C.snap - .15, 0, -10, .84, .05], [7.8, MAPAT[0] + SPOT[0], MAPAT[1] + SPOT[1] + 20, 1.85, .12], [C.toNora[0] - .05, 0, 0, .6, .93], [C.toNora[1] - .05, 330, -1640, 1.28, .12], [C.card - .05, 330, -1838, .84, 0], [C.wait, 330, -1842, .88, 0], [C.click, 330, -1842, .8, 0], [C.click + .2, 0, 0, .6, .95], [C.dlWin - .2, 3700, -1700, 1.1, .1], [C.ride[0] + .15, 3700, -1660, 1.16, .2], [C.full, 3700, -1700, 1.0, .05], [C.reveal[0], 1700, -565, .226, 0]]
const RATE = 240, CAM = (() => {
  const c = cursor(0); let s = SHOTS[0], i = 0, p = [s[1], s[2], Math.log(s[3]), 0], v = [0, 0, 0, 0]; const out = []
  for (let n = 0; n <= (C.duration + 1) * RATE; n++) {
    const t = n / RATE; while (i < SHOTS.length - 1 && SHOTS[i + 1][0] <= t) i++; s = SHOTS[i]; const q = cursor(t + .05), wide = s[3] < .3, still = t > C.stop && t < C.click
    const tgt = [lerp(s[1], q[0], s[4]), lerp(s[2], q[1], s[4]), Math.log(s[3]), 0], w = still ? 2.2 : wide ? 7 : s[4] > .6 ? 14 : 11, z = wide ? 1 : .82
    tgt[3] = cl(v[0] * Math.exp(p[2]) * 2.6e-5, -.13, .13)
    for (let j = 0; j < 4; j++) { const ww = j === 3 ? 9 : w; v[j] += (ww * ww * (tgt[j] - p[j]) - 2 * z * ww * v[j]) / RATE; p[j] += v[j] / RATE }
    out.push([...p])
  }
  return out
})()
function camera(t) { const i = cl(t * RATE, 0, CAM.length - 2), j = Math.floor(i), a = CAM[j], b = CAM[j + 1], f = i - j; const c = a.map((v, k) => lerp(v, b[k], f)); c[2] = Math.exp(c[2]); for (const [at, amp] of [[C.listWin, 10], [C.snap, 13], [C.msgWin, 10], [C.card + .05, 9], [C.click, 16], [C.dlWin, 10], [C.full, 14]]) { const s = t - at; if (s > 0 && s < .4) { c[1] += amp / c[2] * Math.exp(-13 * s) * Math.sin(s * 62) } } return c }
// ---------- the desk
function sheetOf(x, y, w, h, rot, col, seed) {
  g.save(); g.translate(x, y); g.rotate(rot); shadow(.16, 90, 30); g.fillStyle = css(col); rr(-w / 2, -h / 2, w, h, 130); g.fill(); noShadow(); rr(-w / 2, -h / 2, w, h, 130); g.clip()
  const c = mix(col, ON, .16); for (let i = 0; i < 7; i++) { const X = -w / 2 + w * (i + .5) / 7, o = []; for (let k = 0; k <= 30; k++) { const u = k / 30; o.push([X + 90 * Math.sin(u * 5 + i * .7 + seed) + 120 * u, h / 2 + 60 - (h + 120) * u]) } ribbon(o, u => 20 + 22 * Math.sin(u * 3 + i), c) } g.restore()
}
function desk(t) {
  g.fillStyle = css(FLOOR); g.fillRect(-9000, -9000, 20000, 20000)
  const f = mix(FLOOR, hex(0xD9C3A0), .5); for (let i = 0; i < 16; i++) { const X = -3600 + i * 720, o = []; for (let k = 0; k <= 40; k++) { const u = k / 40; o.push([X + 260 * Math.sin(u * 8 + i * .5) + 700 * u, 4200 - 9400 * u]) } ribbon(o, u => 50 + 34 * Math.sin(u * 5 + i), f, .6) }
  sheetOf(0, -20, 2420, 1440, -.02, PEACH, 0); sheetOf(3480, 480, 2260, 1560, .025, MOSS, 2); sheetOf(340, -1890, 2260, 1440, .015, CLAY, 4); sheetOf(3700, -1740, 2240, 1380, -.02, INK, 1)
}
function tree(x, y, s) { g.fillStyle = css(MOSS); g.beginPath(); g.moveTo(x, y - 34 * s); g.lineTo(x + 19 * s, y + 8 * s); g.lineTo(x - 19 * s, y + 8 * s); g.closePath(); g.fill(); g.fillRect(x - 3 * s, y + 6 * s, 6 * s, 12 * s) }
function mapArt(t) {
  g.fillStyle = css(hex(0xE9EAD2)); g.fillRect(0, 0, MW, MH)
  for (let i = 0; i < 6; i++) { g.strokeStyle = css(hex(0xD3D7B4)); g.lineWidth = 4; g.beginPath(); for (let k = 0; k <= 60; k++) { const a = k / 60 * TAU, r = 70 + i * 62, q = 1 + .12 * Math.sin(a * 3 + i * .3) + .07 * Math.cos(a * 5); g[k ? 'lineTo' : 'moveTo'](860 + r * q * 1.2 * Math.cos(a), 270 + r * q * .8 * Math.sin(a)) } g.stroke() }
  g.fillStyle = css(hex(0xBFD5CF)); g.beginPath(); for (let k = 0; k <= 60; k++) { const a = k / 60 * TAU, q = 1 + .13 * Math.sin(a * 2 + 1) + .06 * Math.sin(a * 5); g[k ? 'lineTo' : 'moveTo'](270 + 205 * q * Math.cos(a), 600 + 135 * q * Math.sin(a)) } g.fill()
  ribbon(Array.from({ length: 40 }, (_, k) => { const u = k / 39; return [-20 + 250 * u + 34 * Math.sin(u * 9), 190 + 330 * u] }), u => 18 + 14 * u, hex(0xBFD5CF)); put('lake', 270 - O.lake.width / 2, 612, hex(0x4F6E68))
  g.setLineDash([4, 20]); g.strokeStyle = css(CLAY); g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(390, 130); g.bezierCurveTo(620, 190, 420, 400, 560, 450); g.bezierCurveTo(640, 480, 640, 500, 700, 520); g.bezierCurveTo(900, 530, 840, 740, 1090, 760); g.stroke(); g.setLineDash([])
  ;[[110, 330, 1.1], [160, 290, .9], [480, 250, 1], [530, 290, 1.2], [960, 420, 1.1], [1010, 380, .9], [920, 640, 1.2], [520, 740, 1.1], [570, 770, .9], [870, 180, 1], [620, 170, .9], [60, 420, .8]].forEach(q => tree(...q))
  const [x, y] = SPOT; g.fillStyle = css(CLAY); g.beginPath(); g.moveTo(x, y - 58); g.lineTo(x + 56, y + 26); g.lineTo(x - 56, y + 26); g.closePath(); g.fill(); g.fillStyle = css(hex(0x7A3219)); g.beginPath(); g.moveTo(x, y - 24); g.lineTo(x + 18, y + 26); g.lineTo(x - 18, y + 26); g.closePath(); g.fill(); put('camp', x - O.camp.width / 2, y + 76, INK)
}
function world(t) {
  desk(t)
  // hidden until the camera pulls right back
  if (t > C.reveal[0] - .4) ['h1', 'h2', 'h3'].forEach((id, i) => hop(id, 2600, 190 + i * 370, t, (q, j) => C.reveal[0] + .45 + i * .2 + j * .025, ON, { dur: .34 }))
  if (t > C.reveal[0] - .4) hop('sent', 340 - O.sent.width / 2, -1740, t, (q, j) => C.reveal[0] + .35 + j * .025, ON, { dur: .34 })
  win(...LIST, 'notes', t, C.listWin, () => {
    typed('lt', 56, 190, t, C.title, .03, INK)
    ;['i1', 'i2', 'i3'].forEach((id, i) => { const s = t - C.items[i]; if (s <= 0) return; const y = 330 + i * 130, k = spring(s, 20, 9); g.strokeStyle = css(CLAY); g.lineWidth = 5; g.beginPath(); g.arc(76, y - 18, 20 * k, 0, TAU); g.stroke(); typed(id, 130, y, t, C.items[i], .024, INK) })
    const s = t - C.edit; if (s > 0) { const k = spring(s, 20, 8), x = 130 + O.i3.width + 22, w = O.x2.width + 44; g.save(); g.translate(x + w / 2, 572); g.scale(k, k); g.rotate((1 - k) * .5); g.fillStyle = css(CLAY); rr(-w / 2, -33, w, 66, 33); g.fill(); put('x2', -O.x2.width / 2, 14, ON); g.restore() }
  })
  // the map gets fetched
  const hold = P(t, C.grab, C.snap), q = cursor(t), q0 = cursor(t - .07), m = t < C.grab ? MAPHOME : t < C.snap ? [q[0] - 420, q[1] - 36] : MAPAT, sway = t > C.grab && t < C.snap + .5 ? cl((q[0] - q0[0]) * .0011, -.2, .2) * (t < C.snap ? 1 : Math.exp(-9 * (t - C.snap)) * Math.cos(24 * (t - C.snap))) : 0, sq = t > C.snap ? Math.exp(-11 * (t - C.snap)) * Math.sin(30 * (t - C.snap)) * .05 : 0
  win(m[0], m[1], MW, MH, 'map', t, -9, () => mapArt(t), { rot: sway, scale: 1 + .03 * Math.sin(Math.PI * hold) - sq })
  burst(MAPAT[0] - 25, -30, t, C.snap, 210, [ON, CLAY], 12, 12)
  if (t > C.circle[0]) pen(Array.from({ length: 80 }, (_, i) => ringAt(i / 79)), io(P(t, ...C.circle)), CLAY, 13)
  // the message, its approval, and the plane
  const fold = P(t, C.click + .04, C.click + .26)
  if (fold < 1) win(...MSG, 'msgs', t, C.msgWin, () => { put('to', 60, 190, SOFT); typed('nora', 124, 192, t, C.msgWin + .04, .04, INK); g.fillStyle = css(LINE); g.fillRect(60, 232, MSG[2] - 120, 2); typed('body', 60, 330, t, C.type, 1.14 / O.body.g.length, INK) }, { scale: 1 - .86 * ei(fold), rot: -1.1 * ei(fold) })
  if (t > C.card && t < C.click + .2) {
    const s = t - C.card, k = spring(s, 19, 10), out = ei(P(t, C.click + .03, C.click + .2)), [x, y, w, h] = CARD; g.save(); g.translate(x + w / 2, y + h / 2 - (1 - k) * 520); g.rotate((1 - k) * -.14); g.scale(1 - out, 1 - out); g.translate(-w / 2, -h / 2); shadow(.32, 70, 26); g.fillStyle = css(SHEET); rr(0, 0, w, h, 34); g.fill(); noShadow()
    put('rt', 52, 92, INK); put('rs', 52, 166, INK); put('ra', 52, 300, SOFT); const yw = O.cy.width + 68, nw = O.cn.width + 68, yx = w - 48 - yw, pr = t > C.click - .03 ? 1 : 0, hv = .5 + .5 * Math.sin((t - C.wait) * TAU)
    g.fillStyle = css(INSET); rr(yx - 20 - nw, 250, nw, 80, 20); g.fill(); put('cn', yx - 20 - nw + 34, 302, INK); if (t > C.wait) { g.strokeStyle = css(CLAY, .35 * hv); g.lineWidth = 12; rr(yx - 6, 244, yw + 12, 92, 26); g.stroke() } g.fillStyle = css(mix(CLAY, hex(0x84361C), pr)); rr(yx, 250, yw, 80, 20); g.fill(); put('cy', yx + 34, 302, ON); g.restore()
  }
  const pk = P(t, C.click + .16, C.plane[1]); if (pk > 0 && pk < 1) {
    const at = k => { const u = lerp(k, k * k, .35), th = TAU * ss(cl(u * 1.7 - .25)); return [330 + 5200 * u + 480 * Math.sin(th), -1700 - 900 * u - 300 * Math.sin(u * Math.PI) - 480 * (1 - Math.cos(th))] }, p = at(pk), n = at(pk + .01), a = Math.atan2(n[1] - p[1], n[0] - p[0])
    ribbon(Array.from({ length: 24 }, (_, i) => at(Math.max(0, pk - .13 * (1 - i / 23)))), u => 16 * u, ON, .75)
    g.save(); g.translate(...p); g.rotate(a); const z = 2.5 * spring(t - C.click - .16, 16, 9); g.scale(z, z); shadow(.25, 20, 12); g.fillStyle = css(SHEET); g.beginPath(); g.moveTo(95, 0); g.lineTo(-80, -58); g.lineTo(-48, 0); g.lineTo(-80, 46); g.closePath(); g.fill(); noShadow(); g.fillStyle = css(hex(0xE3D3BA)); g.beginPath(); g.moveTo(95, 0); g.lineTo(-48, 0); g.lineTo(-62, 30); g.closePath(); g.fill(); g.restore()
  }
  burst(CARD[0] + 830, CARD[1] + 290, t, C.click, 420, [ON, SUN, PEACH], 18, 16)
  // the download
  win(...DL, 'dls', t, C.dlWin, () => {
    put('file', 80, 200, INK); const p = prog(t), n = String(Math.round(prog(FT) * 100)); let w = [...n].reduce((a, d) => a + O['d' + d].width + 2, 0), x = DL[2] - 80 - O.pct.width - w - 8; for (const d of n) { put('d' + d, x, 240, p >= 1 ? CLAY : INK); x += O['d' + d].width + 2 } put('pct', x + 8, 240, SOFT)
    const bx = 80, by = 420, bw = BAR[2]; g.fillStyle = css(INSET); rr(bx, by, bw, 56, 28); g.fill(); g.save(); rr(bx, by, bw, 56, 28); g.clip(); g.fillStyle = css(CLAY); rr(bx, by, bw * p, 56, 28); g.fill(); g.globalAlpha = .5; for (let i = -2; i < 22; i++) { const X = bx + i * 70 + (t * 260) % 70; if (X < bx + bw * p - 40) { g.strokeStyle = css(LIGHT); g.lineWidth = 16; g.beginPath(); g.moveTo(X, by + 70); g.lineTo(X + 44, by - 14); g.stroke() } } g.restore()
  })
  burst(BAR[0] + BAR[2], BAR[1] + 20, t, C.full, 520, [SUN, LIGHT, ON], 22, 20)
}
function poly(p, s) { g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0] * s, q[1] * s) : g.moveTo(q[0] * s, q[1] * s)); g.closePath() }
function arrow(x, y, s, you, tilt = 0, press = 1, stretch = 0, dir = 0) {
  const p = you ? [[0, 0], [0, 17.1], [4.1, 13.4], [6.9, 19.7], [9.8, 18.4], [7.1, 12.3], [12.5, 12.3]] : [[0, 0], [17.5, 7.1], [9.8, 9.8], [7.1, 17.5]], c = you ? INK : POINT, w = you ? 1.2 : 2.6
  g.save(); g.translate(x, y); if (stretch) { g.rotate(dir); g.scale(1 + stretch, 1 - stretch * .45); g.rotate(-dir) } g.rotate(tilt); g.scale(press, press); g.lineJoin = 'round'; g.save(); g.shadowColor = 'rgba(30,16,8,.4)'; g.shadowBlur = 5 * s; g.shadowOffsetY = 2 * s; g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = (w + 3) * s; poly(p, s); g.stroke(); g.fill(); g.restore(); g.strokeStyle = g.fillStyle = css(c); g.lineWidth = w * s; poly(p, s); g.stroke(); g.fill(); g.restore()
}
const PRESS = [C.title, ...C.items, C.edit, C.grab, C.snap, C.circle[0], C.msgWin + .02, C.type - .02], pressAt = t => 1 - .22 * Math.max(0, ...PRESS.map(p => { const s = t - p; return s > -.06 && s < .16 ? Math.sin(Math.PI * (s + .06) / .22) : 0 }))
var CX = 960, CY = 490 // where the camera's centre sits on screen
const toScreen = (p, c) => { const x = (p[0] - c[0]) * c[2], y = (p[1] - c[1]) * c[2], a = Math.cos(c[3]), b = Math.sin(c[3]); return [CX + x * a - y * b, CY + x * b + y * a] }
function mouse(t, c) {
  if (t < .93) return; const now = cursor(t), was = cursor(t - .02), v = [(now[0] - was[0]) * c[2] / .02, (now[1] - was[1]) * c[2] / .02], sp = Math.hypot(...v), o = [], p = toScreen(now, c), z = 4.1 * spring(t - .93, 15, 9)
  for (let i = 52; i >= 0; i--) o.push(toScreen(cursor(Math.max(.95, t - i * .0055)), c)); for (const [w, col, off] of [[30, LIGHT, 0], [13, SUN, 0]]) { const a = cl((sp - 500) / 1400); if (a > 0) ribbon(o.map(q => [q[0] + 14, q[1] + 16]), u => w * u * u, col, a * .95) }
  arrow(p[0], p[1], z, false, cl(v[0] * 9e-5, -.5, .5), pressAt(t), cl((sp - 1400) / 12000, 0, .28), Math.atan2(v[1], v[0]))
  const pr = PRESS.find(q => t > q && t < q + .34); if (pr) { const k = P(t, pr, pr + .34); g.strokeStyle = css(POINT, 1 - k); g.lineWidth = 6; g.beginPath(); g.arc(p[0], p[1], lerp(14, 74, eo(k)), 0, TAU); g.stroke() }
}
// ---------- what is being said
const WORDS = VO.map(q => { const L = O['c_' + q.id], w = q.text.split(' '), tot = q.text.length; let n = 0; return w.map((s, i) => { const a = q.at + DUR[q.id] * .96 * n / tot; n += s.length + 1; const gs = L.g.filter(x => x.w === i), xs = gs.flatMap(x => x.p.flatMap(c => c.filter((_, j) => j % 2 === 0))); return { t: a, x0: Math.min(...xs), x1: Math.max(...xs), g: gs } }) })
function caption(t) {
  let i = -1; VO.forEach((q, j) => { if (t >= q.at - .05) i = j }); if (i < 0) return; const q = VO[i], end = Math.min(q.at + DUR[q.id] + .55, VO[i + 1] ? Math.max(q.at + DUR[q.id] - .06, VO[i + 1].at - .21) : 99, t < C.stop ? 11.7 : 99); if (t > end + .16) return
  const up = q.who === 'updraft', ws = WORDS[i], L = O['c_' + q.id], s = t - q.at + .05, k = spring(s, 18, 10), out = ei(P(t, end, end + .16)); let r = 0; ws.forEach(w => { const e = eo5(P(t, w.t - .05, w.t + .13)); r = lerp(r, w.x1, e) })
  const pad = 40, aw = 74, full = L.width + aw + pad * 2, x = 960 - full / 2, w = aw + pad * 2 + Math.max(0, r), y = 918, h = 108
  g.save(); g.translate(960, y + h / 2 + (1 - k) * 60 + out * 130); g.scale(lerp(.8, 1, k), lerp(.8, 1, k)); g.translate(-960, -y - h / 2); g.globalAlpha = cl(s / .05) * (1 - out); g.shadowColor = 'rgba(30,16,8,.3)'; g.shadowBlur = 40; g.shadowOffsetY = 12; g.fillStyle = css(up ? CLAY : INK); rr(x, y, w, h, 40); g.fill(); noShadow(); if (!up) { g.strokeStyle = css(ON, .25); g.lineWidth = 3; g.stroke() }
  arch(x + pad + 24, y + h / 2, 1.06, t, up ? { col: ON, mark: CLAY } : {})
  for (const W1 of ws) { const e = t - W1.t + .04; if (e <= 0) continue; const kk = spring(e, 20, 11), cx = (W1.x0 + W1.x1) / 2; g.save(); g.translate(x + pad + aw + cx, y + 73 + (1 - kk) * 26); g.scale(lerp(.7, 1, kk), lerp(.7, 1, kk)); g.translate(-cx, 0); g.fillStyle = css(ON, cl(e / .05)); for (const a of W1.g) g.fill(a.path); g.restore() }
  g.restore()
}
// ---------- start and finish happen inside the arch itself
const EX = 960, EY = 262, ES = 3.7
function endCard(t) {
  const c = [960, 590], s = t - C.impact
  hop('name', 960 - O.name.width / 2 - 4, 622, t, (q, i) => C.name + i * .035, INK, { dur: .34, from: CLAY })
  const tw = O.say.width + 17 + O.its.width, tx = 960 - tw / 2; hop('say', lerp(960 - O.say.width / 2, tx, io(P(t, C.its - .16, C.its + .06))), 756, t, (q, i) => C.say + i * .018, INK); hop('its', tx + O.say.width + 17, 756, t, (q, i) => C.its + i * .014, INK)
  const a = sm(P(t, C.small, C.small + .35)); put('pow', 960 - O.pow.width / 2, 830 + 14 * (1 - a), SOFT, a); put('ind', 960 - O.ind.width / 2, 1006, SOFT, a)
  // a last lap for the cursor, ending with a click on the arch
  const at = u => { const k1 = P(u, C.impact + .12, C.say - .05), k2 = P(u, C.say + .55, C.its + .05), k3 = P(u, C.last - .5, C.last - .06), e = io(k1), th = TAU * ss(k1); let x = lerp(EX, 1430, e) + 210 * Math.sin(th), y = lerp(EY, 470, e) - 150 * (1 - Math.cos(th)); const f = io(k2); x = lerp(x, tx + tw + 34, f) + 120 * Math.sin(Math.PI * f); y = lerp(y, 726, f); const h = io(k3); x = lerp(x, EX + 34, h) + 260 * Math.sin(Math.PI * h); y = lerp(y, EY + 20, h); const m = io(P(u, C.last + .3, C.last + .75)); x = lerp(x, 1150, m); y = lerp(y, EY + 62, m) - 40 * Math.sin(Math.PI * m); const lp = TAU * ss(P(u, C.last + 1.25, C.last + 1.95)); x += 70 * Math.sin(lp); y -= 60 * (1 - Math.cos(lp)); return [x, y + 4 * Math.sin(u * 4)] }
  burst(EX, EY, t, C.impact, 330, [CLAY, LIGHT, SUN, MOSS], 20, 16); burst(EX, EY, t, C.last, 280, [CLAY, SUN, MOSS, LIGHT], 18, 14)
  const b = Math.max(0, s) , sq = Math.exp(-8 * b) * Math.cos(22 * b) * .28, s2 = t - C.last, q2 = s2 > 0 ? Math.exp(-8 * s2) * Math.sin(26 * s2) * .16 : 0
  arch(EX, EY, ES, t, { sx: 1 + sq + q2, sy: 1 - sq - q2, lv: s2 > 0 ? .9 * Math.exp(-1.6 * s2) : 0 })
  if (s > .12) { const p = at(t), q = at(t - .02), v = [(p[0] - q[0]) / .02, (p[1] - q[1]) / .02], sp = Math.hypot(...v), o = []; for (let i = 24; i >= 0; i--) o.push(at(Math.max(C.impact + .12, t - i * .011))); const al = cl((sp - 300) / 900); if (al > 0) ribbon(o.map(q => [q[0] + 14, q[1] + 16]), u => 26 * u * u, LIGHT, al); arrow(p[0], p[1], 4.1 * spring(s - .12, 15, 9), false, cl(v[0] * 9e-5, -.45, .45), s2 > -.06 && s2 < .16 ? 1 - .25 * Math.sin(Math.PI * (s2 + .06) / .22) : 1) }
}
const grain = (() => { const c = document.createElement('canvas'); c.width = c.height = 480; const x = c.getContext('2d'), d = x.createImageData(480, 480); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < d.data.length; i += 4) { const v = (r() + r() + r()) / 3; d.data[i] = d.data[i + 1] = d.data[i + 2] = v > .5 ? 255 : 0; d.data[i + 3] = Math.abs(v - .5) * 46 } x.putImageData(d, 0, 0); return main.createPattern(c, 'repeat') })()
function draw(t) {
  g = main; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; noShadow(); g.fillStyle = css(PAPER); g.fillRect(0, 0, W, H)
  if (t >= C.impact) { endCard(t); return }
  const c = camera(t), dk = P(t, ...C.dive), sk = P(t, ...C.suck), inside = t >= C.dive[0]
  if (inside) {
    const s = t < 2 ? lerp(6, 46, ei(dk)) : lerp(46, ES, eo(sk)), y = t < 2 ? 460 : lerp(490, EY, sm(sk)), mask = dk < 1 || sk > 0, z = sk > 0 ? c[2] * lerp(1, .13, sm(sk)) : c[2]
    g.save(); if (mask) { g.translate(960, y); g.scale(s, s); g.translate(-30, -33); g.clip(ARCH); g.setTransform(1, 0, 0, 1, 0, 0) }
    const pr = P(t, C.stop, C.stop + .15) * (1 - P(t, C.click, C.click + .08)); g.translate(960, sk > 0 ? y : 490); g.rotate(c[3] + sk * sk * 1.2); g.scale(z, z); g.translate(-c[0], -c[1]); world(t); g.setTransform(1, 0, 0, 1, 0, 0)
    if (pr > 0) { g.fillStyle = `rgba(60,18,6,${.0 * pr})`; g.fillRect(0, 0, W, H) }
    g.save(); if (sk > 0) g.translate(0, y - 490); mouse(t, sk > 0 ? [c[0], c[1], z, c[3] + sk * sk * 1.2] : c); g.restore()
    if (mask) { const a = t < 2 ? 1 - sm(P(t, C.dive[0], C.dive[0] + .3)) : sm(P(sk, .45, .95)); g.fillStyle = css(CLAY, a); g.fillRect(0, 0, W, H) }
    g.restore(); if (mask && t < 2 && dk < .5) arch(960, 460, s, t, { body: 0, marks: 1 - sm(P(dk, 0, .4)) })
  } else { const k = spring(t + .02, 15, 8); arch(960, 460, 6, t, { sx: k * (2 - k) ** .4, sy: k }) }
  if (t > C.wait - .05 && t < C.click + .4) { const out = ei(P(t, C.click, C.click + .2)); g.save(); g.translate(0, out * 260); hop('wait', 960 - O.wait.width / 2, 1000, t, (q, i) => C.wait + i * .017, ON); g.restore() }
  // your own cursor
  const yk = P(t, C.click - .85, C.click - .12), tgt = toScreen([CARD[0] + CARD[2] - 48 - (O.cy.width + 68) / 2 + 20, CARD[1] + 300], c), st = [1440, 1150]; if (t > C.click - .85 && t < C.click + .5) { const e = io(yk), o = sm(P(t, C.click + .03, C.click + .25)), x = lerp(st[0], tgt[0], e) + 60 * Math.sin(Math.PI * e) + o * 500, y = lerp(st[1], tgt[1], e) + o * 900; arrow(x, y, 3.9, true, 0, 1 - .24 * Math.sin(Math.PI * P(t, C.click - .07, C.click + .15))) }
  caption(t)
  const a = sm(P(t, 1.6, 1.9)) * (1 - sm(P(t, 5.2, 5.5))); if (a > 0) { g.globalAlpha = a; g.fillStyle = css(SHEET, .9); rr(48, 1004, O.sim.width + 40, 44, 22); g.fill(); g.globalAlpha = 1; put('sim', 68, 1034, SOFT, a) }
}
// ---------- motion blur: average several moments of the same frame, more when the camera is quick
var FT = 0
const acc = new Uint16Array(W * H * 4)
function blurFor(t) { if (t < C.dive[0] || t >= C.impact) return t >= C.impact && t < C.impact + .03 ? 1 : 1; const a = camera(t), b = camera(t + 1 / 60), d = Math.hypot(b[0] - a[0], b[1] - a[1]) * a[2] + Math.abs(Math.log(b[2] / a[2])) * 800 + Math.abs(b[3] - a[3]) * 900, m = toScreen(cursor(t), a), q = toScreen(cursor(t + 1 / 60), b), mv = t > .95 ? Math.hypot(q[0] - m[0], q[1] - m[1]) * .6 : 0; return cl(Math.round(Math.max(d, mv, t > C.click && t < C.click + .4 ? 50 : 0) * .5 / 1.1), 1, 44) + (t > C.suck[0] ? 5 : 0) }
function seek(t) {
  FT = t
  const n = blurFor(t); if (n === 1) draw(t); else { acc.fill(0); let im; for (let i = 0; i < n; i++) { draw(Math.min(t + (i / n - .5) * .5 / 60, t < C.impact ? C.impact - 1e-4 : 99)); im = main.getImageData(0, 0, W, H); const d = im.data; for (let j = 0; j < d.length; j++) acc[j] += d[j] } const d = im.data; for (let j = 0; j < d.length; j++) d[j] = (acc[j] + n / 2) / n; main.putImageData(im, 0, 0) }
  g = main; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = .5; g.fillStyle = grain; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
}
function poster() { draw(7.3); put('name', 640, 236, INK) } // unblurred
// ---------- still pictures for the project page, in the film's own style
const size = (w, h) => { cv.width = w; cv.height = h; g = main; g.setTransform(1, 0, 0, 1, 0, 0); noShadow(); g.fillStyle = css(FLOOR); g.fillRect(0, 0, w, h) }
const finish = (w, h) => { g = main; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = .5; g.fillStyle = grain; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1 }
function view(w, h, c, t, extra) { size(w, h); CX = w / 2; CY = h / 2; FT = t; g.save(); g.translate(CX, CY); g.rotate(c[3]); g.scale(c[2], c[2]); g.translate(-c[0], -c[1]); world(t); if (extra) extra(); g.restore() }
const ART = {
  pointer(w, h) { const c = [-110, -40, .94, -.035], X = MAPAT[0], Y = MAPAT[1] + 60; view(w, h, c, 5.3, () => win(X, Y, 900, 740, 'you', 9, 0, () => { g.fillStyle = css(LINE); [[0, 640], [1, 760], [2, 560], [3, 700], [4, 380]].forEach(([i, l]) => { rr(70, 170 + i * 78, l, 26, 13); g.fill() }) })); arrow(...toScreen([X + 500, Y + 560], c), 4.2, true); arrow(...toScreen([ITEMX + O.i3.width + 150, rowY(2) + 70], c), 4.4, false); CX = 960; CY = 490; finish(w, h) },
  sketch(w, h) { const c = [MAPAT[0] + 545, -25, .98, .03]; view(w, h, c, 9.15); arrow(...toScreen(ringAt(1), c), 4.4, false, -.2); CX = 960; CY = 490; finish(w, h) },
  approval(w, h) { const c = [330, -1905, .92, -.02], t = 13.3; view(w, h, c, t); arrow(...toScreen([CARD[0] + CARD[2] - 110, CARD[1] + 318], c), 4.2, true); arrow(...toScreen([CARD[0] + 1170, CARD[1] + 660], c), 4.4, false); CX = 960; CY = 490; finish(w, h) },
  hero(w, h, social) {
    size(w, h); const k = social ? h / 640 * .62 : h / 1160, R = social ? w * .77 : w * .775, M = social ? 70 : 150
    g.save(); g.translate(R, h / 2); g.scale(k * .55, k * .55); const f = mix(FLOOR, hex(0xD9C3A0), .5); for (let i = 0; i < 9; i++) { const o = []; for (let j = 0; j <= 30; j++) { const u = j / 30; o.push([-5200 + i * 900 + 260 * Math.sin(u * 7 + i * .5) + 500 * u, 1500 - 3000 * u]) } ribbon(o, u => 50 + 34 * Math.sin(u * 5 + i), f, .6) }
    sheetOf(520, -640, 1500, 1050, .09, INK, 1); sheetOf(-330, 640, 1500, 1000, -.07, MOSS, 2); sheetOf(120, 40, 1560, 1120, .03, CLAY, 4); sheetOf(-40, -30, 900, 900, -.05, PEACH, 0)
    g.save(); g.translate(-40, -30); g.rotate(-.05); shadow(.3, 50, 22); arch(0, 0, 8.2, 2.2, { lv: 0, marks: 0 }); noShadow(); arch(0, 0, 8.2, 2.2, { lv: 0 }); g.restore()
    const o = []; for (let j = 0; j <= 40; j++) { const u = j / 40; o.push([-900 + 1330 * u, 860 - 520 * u - 330 * Math.sin(Math.PI * u) * (1 - u * .4)]) } ribbon(o, u => 60 * u * u, LIGHT, .95); ribbon(o, u => 26 * u * u, SUN, .95); g.restore()
    arrow(R + 232 * k, h / 2 + 176 * k, 6.4 * k * 1.3, false, .12)
    const z = social ? k * 1.14 : k * 1.3, y0 = social ? h * .47 : h * .47; g.save(); g.translate(M, y0); g.scale(z, z); put('name', -8, 0, INK); put('say', 0, 124, INK); put('its', O.say.width + 17, 124, INK); if (!social) { g.scale(1.25, 1.25); put('heroA', 0, 168, SOFT); put('heroB', 0, 210, SOFT) } g.restore(); finish(w, h)
  }
}
function art(name) { const [w, h] = name === 'hero' ? [2800, 1160] : name === 'social' ? [1280, 640] : [1800, 920]; name === 'social' ? ART.hero(w, h, true) : ART[name](w, h) }
window.art = art; window.poster = poster; window.seek = seek; window.ready = true
