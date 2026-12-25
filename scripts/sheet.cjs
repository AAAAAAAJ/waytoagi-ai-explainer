#!/usr/bin/env node
'use strict'
// Contact sheets for self review.
// node sheet.cjs VIDEO --storyboard storyboard.json --out sheet.png    one row per beat, plus a list of frozen shots
// node sheet.cjs VIDEO --out sheet.png [--every 60]                    evenly spaced frames
// node sheet.cjs --compare a.png b.png [c.png] --out compare.png       candidates side by side, full size and phone size
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
const FPS = 30, usage = 'node sheet.cjs VIDEO [--storyboard FILE] [--every 60] --out PNG  |  --compare A.png B.png --out PNG'

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]))
const uri = f => 'data:image/' + (/\.jpe?g$/i.test(f) ? 'jpeg' : /\.webp$/i.test(f) ? 'webp' : 'png') + ';base64,' + fs.readFileSync(f).toString('base64')
const ffmpeg = args => {
  const r = spawnSync(process.env.FFMPEG || 'ffmpeg', ['-hide_banner', '-nostdin', ...args], {encoding:'utf8', maxBuffer:1 << 28})
  if (r.error || r.status) throw Error('FFmpeg 出错 ' + (r.error?.message || r.stderr.slice(-400)))
  return r.stderr
}

function grab(video, frames, dir) {
  const wanted = [...new Set(frames)].sort((a, b) => a - b)
  ffmpeg(['-v','error','-i',video,'-vf',`fps=${FPS},select='${wanted.map(n => `eq(n,${n})`).join('+')}',scale=-2:480`,'-fps_mode','passthrough','-q:v','3',path.join(dir,'%04d.jpg')])
  const map = new Map()
  wanted.forEach((n, i) => { const f = path.join(dir, String(i + 1).padStart(4, '0') + '.jpg'); if (fs.existsSync(f)) map.set(n, uri(f)) })
  return map
}

function frozen(video) {
  const log = ffmpeg(['-i',video,'-an','-vf','freezedetect=n=0.0015:d=2.5','-f','null','-'])
  const all = k => [...log.matchAll(new RegExp('freeze_' + k + ': ([\\d.]+)', 'g'))].map(m => Number(m[1]))
  const start = all('start'), length = all('duration')
  return start.map((s, i) => [s, length[i]])
}

async function shoot(html, out, width) {
  const paths = [__dirname, process.cwd(), path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]
  const {chromium} = require(require.resolve('playwright', {paths}))
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'})
  try {
    const page = await browser.newPage({viewport:{width, height:800}, offline:true})
    await page.setContent(`<!DOCTYPE html><meta charset=utf-8><style>*{box-sizing:border-box;margin:0}body{background:#fff;color:#15171e;font:15px/1.5 "PingFang SC","Noto Sans SC",sans-serif;padding:20px}
      .r{display:grid;grid-template-columns:230px 1fr;gap:16px;padding:12px 0;border-top:1px solid #d5d8de}.r b{font-size:17px}.r p{color:#555b68;font-size:13px}.f{display:flex;gap:6px;align-items:flex-start}
      .f figure{position:relative;max-width:calc((100% - 6px * (var(--n) - 1)) / var(--n))}.f img{display:block;max-width:100%;max-height:300px}.f figcaption{position:absolute;left:0;bottom:0;background:#000b;color:#fff;font-size:11px;padding:1px 6px}.dark{background:#15171e;color:#fff;padding:1px 7px;border-radius:3px;font-size:12px}
      .c{display:flex;gap:20px;align-items:flex-start}.c>div{flex:1;min-width:0}.c img.big{width:100%;display:block}.c img.small{width:120px;display:block;margin-top:14px}</style>${html}`)
    await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())))
    fs.mkdirSync(path.dirname(path.resolve(out)), {recursive:true})
    await page.screenshot({path:out, fullPage:true})
    console.log(out)
  } finally { await browser.close() }
}

async function main() {
  const pos = [], opt = {every:60}
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--compare') opt.compare = true
    else if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]
    else pos.push(argv[i])
  }
  if (!opt.out) throw Error(usage)
  if (opt.compare) {
    if (pos.length < 2) throw Error(usage)
    const html = pos.map((f, i) => `<div><b>${'ABCDEFGH'[i]}</b> ${esc(path.basename(f))}<img class=big src="${uri(f)}"><img class=small src="${uri(f)}"></div>`).join('')
    return shoot(`<div class=c>${html}</div>`, opt.out, Math.min(2000, 620 * pos.length))
  }
  if (pos.length !== 1) throw Error(usage)
  const video = pos[0]
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sheet-'))
  try {
    let rows
    if (opt.storyboard) {
      const d = JSON.parse(fs.readFileSync(opt.storyboard, 'utf8').replace(/^\uFEFF/, ''))
      rows = d.beats.map((b, i) => ({...b, name:`${i + 1}　${b.role}`, at:[0, .25, .5, .75, 1].map(k => Math.min(b.end - 1, Math.round(b.start + k * (b.end - b.start))))}))
    } else {
      const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(spawnSync(process.env.FFMPEG || 'ffmpeg', ['-hide_banner','-i',video], {encoding:'utf8'}).stderr)
      if (!m) throw Error('读不到视频时长')
      const n = Math.floor((m[1] * 3600 + m[2] * 60 + Number(m[3])) * FPS), step = Math.max(1, Number(opt.every))
      const at = Array.from({length:Math.ceil(n / step)}, (_, i) => i * step)
      rows = Array.from({length:Math.ceil(at.length / 6)}, (_, i) => ({name:'', at:at.slice(i * 6, i * 6 + 6)}))
    }
    const pics = grab(video, rows.flatMap(r => r.at), dir)
    const html = rows.map(r => `<div class=r><div><b>${esc(r.name)}</b> ${r.ground === 'dark' ? '<span class=dark>黑底</span>' : ''}<div>${esc(r.line)}</div><p>${esc(r.action)}</p></div><div class=f style="--n:${r.at.length}">${r.at.map(n =>
      `<figure><img src="${pics.get(n) || ''}"><figcaption>${(n / FPS).toFixed(1)}s</figcaption></figure>`).join('')}</div></div>`).join('')
    await shoot(html, opt.out, 1360)
    const stops = frozen(video)
    if (stops.length) for (const [s, d] of stops) console.log(`画面停住 ${s.toFixed(1)}s 起${d ? '，长 ' + d.toFixed(1) + ' 秒' : '，直到片尾'}`)
    else console.log('没有超过 2.5 秒的静止画面')
  } finally { fs.rmSync(dir, {recursive:true}) }
}
main().catch(e => { console.error(e.message); process.exitCode = 1 })
