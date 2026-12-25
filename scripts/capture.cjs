#!/usr/bin/env node
'use strict'
// Render a deterministic web page to video, or save single frames.
// node capture.cjs PAGE.html OUT.mp4 --frames 1800 [--size 956x956] [--from 0] [--to 1800] [--jobs 2]
// node capture.cjs PAGE.html OUT.png --still 240 [--size 956x956]
//
// The page provides
//   window.ready            a Promise that settles once every asset is loaded
//   window.renderFrame(n)   draws frame n. The same n must always give the same picture
//   window.frameCanvas      optional canvas. Reading it is faster than a page screenshot
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const {spawn, spawnSync} = require('node:child_process')
const {once} = require('node:events')

const usage = 'node capture.cjs PAGE.html OUT.mp4 --frames N [--size 956x956] [--from A] [--to B] [--jobs 2] [--query s]  |  PAGE.html OUT.png --still N'
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css',
  '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp',
  '.woff2':'font/woff2', '.ttf':'font/ttf', '.otf':'font/otf', '.glb':'model/gltf-binary'}

function options(argv) {
  const pos = [], opt = {size:'956x956', from:0, jobs:2, query:''}
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) { pos.push(argv[i]); continue }
    const key = argv[i].slice(2), value = argv[++i]
    if (!['frames','size','from','to','jobs','still','query'].includes(key) || value === undefined) throw Error(usage)
    opt[key] = ['size','query'].includes(key) ? value : Number(value)
  }
  if (pos.length !== 2) throw Error(usage)
  const m = /^(\d+)x(\d+)$/.exec(opt.size)
  if (!m || m[1] % 2 || m[2] % 2) throw Error('--size 需要偶数宽高，例如 1080x1920')
  for (const k of ['frames','from','to','jobs','still'])
    if (opt[k] !== undefined && (!Number.isInteger(opt[k]) || opt[k] < 0)) throw Error('--' + k + ' 须为非负整数')
  return {page:path.resolve(pos[0]), out:path.resolve(pos[1]), ...opt, w:+m[1], h:+m[2]}
}

function playwright() {
  const paths = [__dirname, process.cwd(), path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]
  try { return require(require.resolve('playwright', {paths})).chromium }
  catch { throw Error('找不到 Playwright，请在项目目录安装 playwright 后重试。') }
}

async function serve(root) {
  // Module scripts do not load from file://, so serve the page folder on this machine only.
  const server = http.createServer((req, res) => {
    if (req.url === '/favicon.ico') return res.writeHead(204).end()
    const file = path.normalize(path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)))
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end()
    res.writeHead(200, {'content-type':types[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control':'no-store'})
    fs.createReadStream(file).pipe(res)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server
}

async function open(browser, url, o) {
  const page = await browser.newPage({viewport:{width:o.w, height:o.h}, deviceScaleFactor:1})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url)
  try { await page.waitForFunction(() => window.ready && typeof window.renderFrame === 'function', undefined, {timeout:30000}) }
  catch { throw Error('页面需要提供 window.ready 和 window.renderFrame。' + errors.join(' ')) }
  await page.evaluate(() => window.ready)
  if (errors.length) throw Error('页面报错 ' + errors.join(' '))
  page.errors = errors
  return page
}

async function grab(page, n, type) {
  const data = await page.evaluate(async ({n, type}) => {
    await window.renderFrame(n)
    const c = window.frameCanvas
    if (!c) return null
    const blob = await new Promise(done => c.toBlob(done, type, 1))
    const url = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob) })
    return url.slice(url.indexOf(',') + 1)
  }, {n, type})
  if (page.errors.length) throw Error('第 ' + n + ' 帧出错 ' + page.errors[0])
  return data ? Buffer.from(data, 'base64') : page.screenshot(type === 'image/png' ? {type:'png'} : {type:'jpeg', quality:100})
}

async function part(browser, url, o, from, to, file, tick) {
  const page = await open(browser, url, o)
  const ff = spawn(process.env.FFMPEG || 'ffmpeg', ['-v','error','-y','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','-',
    '-vf','scale=in_range=pc:in_color_matrix=bt601:out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-c:v','libx264','-crf','12','-preset','veryfast','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',file],
    {stdio:['pipe','inherit','inherit']})
  const closed = once(ff, 'close')
  for (let n = from; n < to; n++) {
    if (!ff.stdin.write(await grab(page, n, 'image/jpeg'))) await once(ff.stdin, 'drain')
    tick()
  }
  ff.stdin.end()
  const [code] = await closed
  await page.close()
  if (code) throw Error('FFmpeg 编码失败')
}

async function main() {
  const o = options(process.argv.slice(2))
  if (!fs.existsSync(o.page)) throw Error('找不到页面 ' + o.page)
  const server = await serve(path.dirname(o.page))
  const url = `http://127.0.0.1:${server.address().port}/${encodeURIComponent(path.basename(o.page))}${o.query ? '?' + o.query : ''}`
  const args = process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : ['--ignore-gpu-blocklist']
  const launch = process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}
  const browser = await playwright().launch({...launch, headless:true, args})
  try {
    fs.mkdirSync(path.dirname(o.out), {recursive:true})
    if (o.still !== undefined) {
      const page = await open(browser, url, o)
      fs.writeFileSync(o.out, await grab(page, o.still, 'image/png'))
      return console.log(o.out)
    }
    const to = o.to ?? o.frames
    if (!to || to <= o.from) throw Error(usage)
    if (fs.existsSync(o.out)) throw Error('输出文件已存在 ' + o.out)
    const total = to - o.from, jobs = Math.max(1, Math.min(o.jobs, Math.ceil(total / 30)))
    const tmp = fs.mkdtempSync(path.join(path.dirname(o.out), '.capture-'))
    let done = 0
    const began = Date.now()
    const tick = () => { if (++done % 300 === 0 || done === total) console.log(`${done} / ${total} 帧，${Math.round((Date.now() - began) / 1000)} 秒`) }
    const cut = i => o.from + Math.round(total * i / jobs)
    const files = Array.from({length:jobs}, (_, i) => path.join(tmp, i + '.mp4'))
    await Promise.all(files.map((f, i) => part(browser, url, o, cut(i), cut(i + 1), f, tick)))
    const list = path.join(tmp, 'list.txt')
    fs.writeFileSync(list, files.map(f => `file '${path.basename(f)}'`).join('\n'))
    const r = spawnSync(process.env.FFMPEG || 'ffmpeg', ['-v','error','-f','concat','-safe','0','-i',list,'-c','copy','-movflags','+faststart',o.out], {stdio:'inherit'})
    if (r.status) throw Error('拼接失败，分段保留在 ' + tmp)
    fs.rmSync(tmp, {recursive:true})
    console.log(o.out)
  } finally { await browser.close(); server.close() }
}
main().catch(e => { console.error(e.message); process.exitCode = 1 })
