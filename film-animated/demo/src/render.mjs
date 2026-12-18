// node src/render.mjs stills 1.5 3 ...      -> work/stills/*.png
// node src/render.mjs sheet a b step name   -> contact sheet
// node src/render.mjs poster                -> out/poster.png
// node src/render.mjs art <folder>         -> the project page's pictures
// node src/render.mjs film [workers]        -> work/picture.mkv (lossless), in parallel
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const root = path.resolve(import.meta.dirname, '..'), work = root + '/work', FPS = 60
const read = f => fs.readFileSync(`${root}/src/${f}`, 'utf8'), cues = JSON.parse(read('cues.json'))
const html = `<!doctype html><meta charset=utf-8><style>body{margin:0}</style><canvas id=c width=1920 height=1080></canvas><script>const CUES=${read('cues.json')},OUT=${read('outlines.json')},LEVELS=${read('levels.json')};\n${read('stage.js')}</script>`
fs.mkdirSync(work, { recursive: true })
async function chrome() {
  const dir = fs.mkdtempSync(os.tmpdir() + '/updraft-film-'), page = dir + '/stage.html'; fs.writeFileSync(page, html)
  const p = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}/profile`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-extensions', '--force-color-profile=srgb', '--force-device-scale-factor=1', '--disable-background-timer-throttling', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const url = await new Promise((ok, no) => { let s = ''; p.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/[^\s]+/); if (m) ok(m[0]) }); setTimeout(() => no(Error('Chrome did not start: ' + s)), 30000).unref() })
  const ws = new WebSocket(url); await new Promise(ok => ws.onopen = ok); let id = 0; const wait = new Map
  ws.onmessage = e => { const m = JSON.parse(e.data); if (wait.has(m.id)) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(Error(m.error.message)) : ok(m.result) } }
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params, sessionId })) })
  const { targetId } = await send('Target.createTarget', { url: 'file://' + page }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const run = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value }
  for (let i = 0; ; i++) { if (await run('window.ready===true').catch(() => false)) break; if (i > 100) { throw Error(await run('seek(0)').catch(e => e.message)) } await new Promise(r => setTimeout(r, 100)) }
  const frame = async (t, type = 'image/png') => Buffer.from(await run(`${t === 'poster' ? 'poster()' : `seek(${t})`};new Promise(r=>c.toBlob(b=>{const f=new FileReader;f.onload=()=>r(f.result.slice(f.result.indexOf(',')+1));f.readAsDataURL(b)},'${type}',1))`), 'base64')
  return { frame, run, close: async () => { ws.close(); p.kill(); await new Promise(r => p.once('exit', r)); for (let i = 0; i < 20; i++) { try { fs.rmSync(dir, { recursive: true, force: true }); break } catch { await new Promise(r => setTimeout(r, 150)) } } } }
}
const [mode, ...a] = process.argv.slice(2)
if (mode === 'stills' || mode === 'sheet') {
  const ts = mode === 'stills' ? a.map(Number) : Array.from({ length: Math.round((a[1] - a[0]) / a[2]) + 1 }, (_, i) => +a[0] + i * a[2]), d = `${work}/${mode === 'stills' ? 'stills' : 'sheet_' + a[3]}`
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); const b = await chrome()
  try { for (const [i, t] of ts.entries()) fs.writeFileSync(`${d}/${mode === 'stills' ? t.toFixed(2) : String(i).padStart(3, '0')}.png`, await b.frame(t)) } finally { await b.close() }
  if (mode === 'sheet') { const cols = +(a[4] || 4), rows = Math.ceil(ts.length / cols); spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', d + '/%03d.png', '-vf', `scale=${Math.floor(1920 / cols)}:-1:flags=lanczos,tile=${cols}x${rows}:padding=4`, '-frames:v', '1', `${work}/${a[3]}.png`], { stdio: 'inherit' }); fs.rmSync(d, { recursive: true }); console.log(`${a[3]}: ` + ts.map(t => t.toFixed(2)).join(' ')) }
} else if (mode === 'poster') { const b = await chrome(); try { fs.writeFileSync(root + '/out/poster.png', await b.frame('poster')) } finally { await b.close() }
} else if (mode === 'art') { const b = await chrome(), run = b.run, out = path.resolve(a[0]); try { for (const [n, f] of [['hero', 'hero.png'], ['social', 'social-preview.png'], ['pointer', 'pointer.png'], ['sketch', 'sketch.png'], ['approval', 'approval.png']]) fs.writeFileSync(`${out}/${f}`, Buffer.from(await run(`art('${n}');new Promise(r=>c.toBlob(b=>{const f=new FileReader;f.onload=()=>r(f.result.slice(f.result.indexOf(',')+1));f.readAsDataURL(b)},'image/png'))`), 'base64')) } finally { await b.close() }
} else if (mode === 'film') {
  const n = +(a[0] || 7), total = Math.round(cues.duration * FPS), t0 = Date.now(); let done = 0
  const tick = setInterval(() => console.log(`${done}/${total} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s`), 15000)
  await Promise.all(Array.from({ length: n }, async (_, w) => {
    const from = Math.floor(total * w / n), to = Math.floor(total * (w + 1) / n), b = await chrome()
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', FPS, '-c:v', 'png', '-i', '-', '-c:v', 'libx264rgb', '-preset', 'ultrafast', '-crf', '0', `${work}/part${w}.mkv`], { stdio: ['pipe', 'inherit', 'inherit'] })
    try { for (let f = from; f < to; f++) { const p = await b.frame(f / FPS); if (!ff.stdin.write(p)) await new Promise(r => ff.stdin.once('drain', r)); done++ } } finally { await b.close() }
    ff.stdin.end(); await new Promise((ok, no) => ff.on('close', c => c ? no(Error('ffmpeg ' + c)) : ok()))
  }))
  clearInterval(tick); fs.writeFileSync(work + '/parts.txt', Array.from({ length: n }, (_, w) => `file part${w}.mkv`).join('\n'))
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-i', work + '/parts.txt', '-c', 'copy', work + '/picture.mkv'], { stdio: 'inherit' })
  for (let w = 0; w < n; w++) fs.rmSync(`${work}/part${w}.mkv`); console.log(`${total} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
}
process.exit(0)
