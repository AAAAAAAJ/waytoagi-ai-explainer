#!/usr/bin/env node
'use strict'
// Text layers for the full-screen layout: captions, corner mark, opening title, closing lockup and cover.
// node overlay.cjs TIMELINE_JSON NEW_DIR [--ratio 9x16|3x4] [--cover HERO_1080x1920.png]
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const FPS = 30, assets = path.join(__dirname, '..', 'assets')
const usage = 'node overlay.cjs TIMELINE_JSON NEW_DIR [--ratio 9x16|3x4] [--cover HERO.png]'
// All positions use the 1080 x 1920 canvas. 3:4 keeps the middle 1440 rows, so it moves the top items down.
const RATIOS = {'9x16':{height:1920, crop:0, badge:272, kicker:374, title:456, cover:[396, 550]}, '3x4':{height:1440, crop:240, badge:306, kicker:392, title:470, cover:[418, 564]}}
const CAPTION = 1540, LOCKUP = 1566

function read(file) {
  const bytes = fs.readFileSync(file), d = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))
  const n = d.frames, bad = m => { throw Error(m) }, whole = v => Number.isSafeInteger(v)
  if (typeof d.title !== 'string' || !d.title.trim()) bad('缺少标题。')
  if (!whole(n) || n < 1) bad('frames 应为正整数。')
  let last = 0
  for (const [i, s] of (d.subs ||= []).entries()) {
    if (!whole(s.start) || !whole(s.end) || s.start < last || s.end <= s.start || s.end > n || typeof s.text !== 'string' || !s.text.trim()) bad(`第 ${i + 1} 条字幕的时间或文字无效。`)
    last = s.end
  }
  last = -1
  for (const g of d.grounds ||= [{start:0, tone:'light'}]) {
    if (!whole(g.start) || g.start <= last || g.start >= n || !['light', 'dark'].includes(g.tone)) bad('grounds 需按起始帧递增，tone 为 light 或 dark。')
    last = g.start
  }
  if (d.grounds[0]?.start !== 0) bad('grounds 第一项须从第 0 帧开始。')
  if (d.opening && !(whole(d.opening.end) && d.opening.end > 0 && d.opening.end <= n)) bad('opening.end 超出片长。')
  if (d.ending && !(whole(d.ending.start) && d.ending.start >= 0 && d.ending.start < n)) bad('ending.start 超出片长。')
  if (d.ending && d.subs.some(s => s.end > d.ending.start)) bad('片尾标识与最后一条字幕重叠，请提前收字幕。')
  for (const c of Object.values(d.marks ||= {})) if (!/^#[0-9a-f]{6}$/i.test(c)) bad('marks 的颜色请写成 #RRGGBB。')
  return {bytes, d}
}

// Every stretch in which caption, tone and corner mark stay the same becomes one picture.
function states({frames, subs, grounds, ending}) {
  const cuts = [...new Set([0, frames, ...subs.flatMap(s => [s.start, s.end]), ...grounds.map(g => g.start), ...(ending ? [ending.start] : [])])].sort((a, b) => a - b)
  return cuts.slice(0, -1).map((a, i) => ({start:a, end:cuts[i + 1], sub:subs.findIndex(s => s.start <= a && a < s.end), tone:grounds.filter(g => g.start <= a).at(-1).tone, badge:!ending || a < ending.start}))
}

async function launch() {
  const paths = [__dirname, process.cwd(), path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node')]
  let file
  try { file = require.resolve('playwright', {paths}) } catch { throw Error('找不到 Playwright，请在项目目录安装 playwright 后重试。') }
  const {chromium} = require(file)
  return chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'})
}

// Runs inside the editor page, which already holds the embedded title font and the AI 拆开看 wordmark.
async function setup({logos, marks}) {
  if (wtFont.status !== 'loaded' || !art.seriesArt?.naturalWidth) throw Error('母版字体或栏目字标没有加载。')
  const INK = '#15171E', c = document.createElement('canvas'), g = c.getContext('2d'), logo = {}
  for (const [k, u] of Object.entries(logos)) { logo[k] = new Image(); logo[k].src = u; await logo[k].decode() }
  const word = {dark:art.seriesArt}, w = document.createElement('canvas'), wg = w.getContext('2d')
  w.width = art.seriesArt.naturalWidth; w.height = art.seriesArt.naturalHeight; wg.drawImage(art.seriesArt, 0, 0); wg.globalCompositeOperation = 'source-in'; wg.fillStyle = INK; wg.fillRect(0, 0, w.width, w.height); word.light = w
  const names = Object.keys(marks).sort((a, b) => b.length - a.length), split = names.length && new RegExp('(' + names.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')')
  const code = z => `700 ${z * .84}px Menlo,"WT Noto",monospace`
  // One line of text. Marked words sit on their own colour so they stay readable on any ground.
  function line(s, y, size, {font, color, max = 944, min = 46, field, glow}) {
    const parts = (split ? s.split(split) : [s]).filter(Boolean).map(t => ({t, mark:marks[t]}))
    parts.forEach((p, i) => { if (!p.mark) { if (parts[i - 1]?.mark) p.t = p.t.trimStart(); if (parts[i + 1]?.mark) p.t = p.t.trimEnd() } })
    const lay = z => { let x = 0; for (const p of parts) { g.font = p.mark ? code(z) : font(z); p.w = g.measureText(p.t).width + (p.mark ? z * .52 : 0); p.gap = p.mark ? z * .16 : 0; x += p.gap + p.w + p.gap } return x }
    let z = size, wide = lay(z); if (wide > max) { z = z * max / wide; wide = lay(z) }
    if (z < min) throw Error(field + '太长，字号会小于 ' + min + ' px，请按语意拆分。')
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'
    const blank = (p, right) => { if (p.mark) return 0; g.font = font(z); const m = g.measureText(p.t); return right ? m.width - m.actualBoundingBoxRight : -m.actualBoundingBoxLeft }
    let x = 540 - wide / 2 + (blank(parts.at(-1), true) - blank(parts[0], false)) / 2
    for (const p of parts) { x += p.gap
      if (p.mark) { g.save(); g.fillStyle = p.mark; g.beginPath(); g.roundRect(x, y - z * .6, p.w, z * 1.2, z * .26); g.fill(); g.font = code(z); g.fillStyle = '#FFFFFF'; g.fillText(p.t, x + z * .26, y + z * .28); g.restore() }
      else { g.save(); g.font = font(z); g.fillStyle = color; for (const [b, o, k] of glow || []) { g.shadowBlur = b; g.shadowOffsetY = o; g.shadowColor = k; g.fillText(p.t, x, y + z * .36) } if (!glow) g.fillText(p.t, x, y + z * .36); g.restore() }
      x += p.w + p.gap }
  }
  const caption = z => `600 ${z}px ` + subFace, heavy = z => `700 ${z}px ` + titleFace
  // WaytoAGI logo, divider, AI 拆开看. k = 1 is the size used at the end of an episode.
  function lockup(x, y, k, tone, centred) {
    const lw = 364.2 * k, lh = 73 * k, sw = 214 * k, sh = sw * w.height / w.width, gap = 27 * k, wide = lw + gap * 2 + sw; if (centred) x -= wide / 2
    g.imageSmoothingQuality = 'high'; g.drawImage(logo[tone], x, y - lh / 2, lw, lh); g.fillStyle = tone === 'dark' ? '#FFFFFFAD' : INK + '80'; g.fillRect(x + lw + gap - Math.max(1, k), y - 21 * k, Math.max(1.5, 1.6 * k), 42 * k); g.drawImage(word[tone], x + lw + gap * 2, y - sh / 2 + k, sw, sh)
  }
  const tones = {light:{color:INK, glow:[[16, 0, '#FFFFFF66']]}, dark:{color:'#FFF475', glow:[[14, 4, '#030409EE'], [4, 1, '#03040CED']]}}
  window.fullLayer = async ({kind, height, crop, y, tone, text, badge, kicker, lines, hero}) => {
    c.width = 1080; c.height = height; g.setTransform(1, 0, 0, 1, 0, -crop)
    if (kind === 'state') { if (badge) lockup(62, badge, .6, tone); if (text) line(text, y, 56, {font:caption, ...tones[tone], field:`字幕「${text}」`}) }
    if (kind === 'title') { if (kicker) line(kicker, y[0], 40, {font:caption, color:tones[tone].color, min:30, field:'开场小标题'}); line(text, y[1], 78, {font:heavy, color:tones[tone].color, min:52, field:'标题'}) }
    if (kind === 'ending') lockup(540, y, 1, tone, true)
    if (kind === 'cover') { const i = new Image(); i.src = hero; await i.decode(); const k = Math.max(1080 / i.width, 1920 / i.height); g.drawImage(i, 540 - i.width * k / 2, 960 - i.height * k / 2, i.width * k, i.height * k); lockup(62, badge, .6, tone); lines.forEach((s, j) => line(s, y[j], j ? 124 : 82, {font:heavy, color:tones[tone].color, min:52, field:'封面大字'})) }
    return c.toDataURL('image/png').split(',')[1]
  }
}

async function main(argv) {
  const pos = [], opt = {}
  for (let i = 0; i < argv.length; i++) argv[i].startsWith('--') ? opt[argv[i].slice(2)] = argv[++i] : pos.push(argv[i])
  if (pos.length !== 2 || (opt.ratio && !RATIOS[opt.ratio])) throw Error(usage)
  const dir = path.resolve(pos[1])
  if (fs.existsSync(dir)) throw Error('输出目录已存在，请选择新路径。')
  const {bytes, d} = read(pos[0]), list = states(d), files = new Map([['timeline.json', bytes]])
  const uri = f => 'data:image/' + ({'.svg':'svg+xml', '.jpg':'jpeg', '.jpeg':'jpeg', '.webp':'webp'}[path.extname(f).toLowerCase()] || 'png') + ';base64,' + fs.readFileSync(f).toString('base64')
  const tone = f => d.grounds.filter(x => x.start <= f).at(-1).tone, plan = {}
  const browser = await launch()
  try {
    const page = await browser.newPage({offline:true})
    await page.goto(pathToFileURL(path.join(assets, 'editor.html')).href)
    await page.waitForFunction(() => window.isReady, undefined, {timeout:60000})
    await page.evaluate(setup, {marks:d.marks, logos:{light:uri(path.join(assets, 'logo-light.svg')), dark:uri(path.join(assets, 'logo-dark.svg'))}})
    for (const [ratio, r] of Object.entries(RATIOS)) {
      if (opt.ratio && opt.ratio !== ratio) continue
      const put = async (name, o) => files.set(ratio + '/' + name, Buffer.from(await page.evaluate(x => window.fullLayer(x), {height:r.height, crop:r.crop, ...o}), 'base64'))
      const lines = ['ffconcat version 1.0'], name = s => `s-${s.tone}-${s.badge ? 'b' : 'n'}-${String(s.sub + 1).padStart(3, '0')}.png`
      for (const s of list) {
        if (!files.has(ratio + '/' + name(s))) await put(name(s), {kind:'state', y:CAPTION, tone:s.tone, text:d.subs[s.sub]?.text, badge:s.badge && r.badge})
        lines.push(`file ${name(s)}`, `option framerate ${FPS}`, `duration ${((s.end - s.start) / FPS).toFixed(9)}`)
      }
      files.set(ratio + '/states.ffconcat', Buffer.from([...lines, `file ${name(list.at(-1))}`, `option framerate ${FPS}`, ''].join('\n')))
      plan[ratio] = {states:'states.ffconcat'}
      if (d.opening) { await put('title.png', {kind:'title', y:[r.kicker, r.title], tone:tone(0), text:d.title.trim(), kicker:d.opening.kicker}); plan[ratio].title = {file:'title.png', end:d.opening.end} }
      if (d.ending) { await put('ending.png', {kind:'ending', y:LOCKUP, tone:tone(d.ending.start)}); plan[ratio].ending = {file:'ending.png', start:d.ending.start} }
      if (opt.cover) await put('../封面-' + ratio + '.png', {kind:'cover', y:r.cover, badge:r.badge, tone:'light', lines:d.cover?.lines || [d.title.trim()], hero:uri(opt.cover)})
    }
  } finally { await browser.close() }
  files.set('layers.json', Buffer.from(JSON.stringify(plan, null, 1)))
  for (const [f, b] of files) { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), {recursive:true}); fs.writeFileSync(p, b, {flag:'wx'}) }
  console.log(`已导出 ${Object.keys(plan).join(' 和 ')} 满屏文字层，每版 ${list.length} 段。\n${dir}`)
}
main(process.argv.slice(2)).catch(e => { console.error(e.message.split('\n')[0].replace(/^page\.\w+: (Error: )?/, '')); process.exitCode = 1 })
