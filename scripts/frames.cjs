#!/usr/bin/env node
// node frames.cjs NEW_DIR  |  Optional: FFMPEG=/path/to/ffmpeg
'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {spawn, spawnSync} = require('node:child_process')
const {once} = require('node:events')
const {pipeline} = require('node:stream/promises')
const {pathToFileURL} = require('node:url')

const home = os.homedir()
const runtime = path.join(home, '.cache/codex-runtimes/codex-primary-runtime/dependencies')
const editor = path.join(__dirname, '../assets/editor.html')

function findFFmpeg() {
  const local = ['.local/bin', 'bin'].map(bin => path.join(home, bin, 'ffmpeg'))
  local.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg')
  local.push(path.join(home, 'Documents/Codex/2026-12-16/clipo-study/ffmpeg'))
  for (const file of [process.env.FFMPEG, ...local, 'ffmpeg'].filter(Boolean)) {
    if (path.isAbsolute(file) && !fs.existsSync(file)) continue
    const probe = spawnSync(file, ['-hide_banner', '-encoders'], {encoding:'utf8', timeout:8000})
    if (probe.status === 0 && /\bprores_ks\b/.test(probe.stdout)) return file
  }
  throw Error('未找到包含 prores_ks 的 FFmpeg。请通过 FFMPEG 指定可执行文件。')
}

async function* render(page, compact, still) {
  for (let index = 0; index < 156; index++) {
    const data = await page.evaluate(({index, compact}) => {
      tight = compact
      reviewFrame('frame', index / 30)
      const dst = window.outputCanvas
      dst.height = compact ? 1440 : 1920
      const ctx = dst.getContext('2d')
      ctx.drawImage(C, 0, compact ? -240 : 0)
      if (!index && ctx.getImageData(540, dst.height/2, 1, 1).data[3] !== 0) {
        throw Error('方窗中心缺少透明通道')
      }
      return dst.toDataURL('image/png').split(',')[1]
    }, {index, compact})
    const png = Buffer.from(data, 'base64')
    if (!index) fs.writeFileSync(still, png, {flag:'wx'})
    yield png
  }
}

async function encode(page, ffmpeg, ratio, dir) {
  const still = path.join(dir, '静态包框-' + ratio + '.png')
  const movie = path.join(dir, '动态包框-' + ratio + '.mov')
  const child = spawn(ffmpeg, [
    '-v','error','-n','-f','image2pipe','-framerate','30','-c:v','png','-i','-',
    '-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuva444p10le',
    '-colorspace','bt709','-c:v','prores_ks','-profile:v','4','-alpha_bits','16',
    '-threads','6',movie
  ], {stdio:['pipe','inherit','inherit']})
  const stop = once(child, 'close')
  try {
    const [[status]] = await Promise.all([stop, pipeline(render(page, ratio === '3x4', still), child.stdin)])
    if (status !== 0) throw Error('FFmpeg 编码失败，退出码 ' + status)
    console.log(ratio, '已导出透明 PNG 和 156 帧 ProRes 4444')
  } catch (err) {
    if (child.exitCode === null) child.kill()
    throw err
  }
}

async function main() {
  if (process.argv.length !== 3 || !process.argv[2]) throw Error('用法  node frames.cjs 全新输出目录')
  const dir = path.resolve(process.argv[2])
  if (fs.existsSync(dir)) throw Error('请指定尚未创建的输出目录。已有文件将保留。')
  if (!fs.existsSync(editor)) throw Error('缺少 ../assets/editor.html')
  const ffmpeg = findFFmpeg()
  const paths = [__dirname, process.cwd(), path.join(runtime, 'node')]
  const {chromium} = require(require.resolve('playwright', {paths}))
  const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH,headless:true} : {channel:'chrome', headless:true})
  try {
    const page = await browser.newPage({offline:true})
    await page.goto(pathToFileURL(editor).href)
    await page.waitForFunction(() => window.isReady, undefined, {timeout:60000})
    await page.evaluate(() => {
      $('animate').checked = false
      mode = 'frame'
      conf.title = {hide:true}
      hdr.title = hdr.sub = ''
      hdr.motion = 1
      coverMode = false
      topY = 480
      mid = 978
      window.outputCanvas = document.createElement('canvas')
      window.outputCanvas.width = 1080
    })
    fs.mkdirSync(path.dirname(dir), {recursive:true})
    fs.mkdirSync(dir)
    for (const ratio of ['3x4','9x16']) await encode(page, ffmpeg, ratio, dir)
  } finally {
    await browser.close()
  }
}

main().catch(err => { console.error(err.message); process.exitCode = 1 })
