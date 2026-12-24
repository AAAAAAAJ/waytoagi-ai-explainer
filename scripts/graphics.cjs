#!/usr/bin/env node
'use strict';
// node graphics.cjs TIMELINE_JSON NEW_DIR [SQUARE_IMAGE]
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const usage = 'node graphics.cjs TIMELINE_JSON NEW_DIR [SQUARE_IMAGE] [--ratio 9x16|3x4]';
const editor = path.join(__dirname, '..', 'assets', 'editor.html');
const ratios = [['9x16', 1920], ['3x4', 1440]];

function timeline(bytes) {
  const data = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  const { title, subs = [], frames } = data || {};
  function singleLine(text, field) {
    if (typeof text !== 'string' || !text.trim() || /[\r\n\u000b\u000c\u0085\u2028\u2029]/u.test(text))
      throw Error(field + '必须为非空的单行文字。');
  }
  singleLine(title, '标题');
  const units = Array.from(title.trim()).reduce((n, c) => n + (c.codePointAt(0) < 128 ? 0.5 : 1), 0);
  if (units > 11) throw Error('标题超过 11 个全角字宽，请精简。');
  if (!Array.isArray(subs)) throw Error('subs 应为数组，无字幕可省略。');
  if (frames !== undefined && (!Number.isSafeInteger(frames) || frames <= 0)) throw Error('frames 应为正整数。');
  let last = 0;
  for (const [i, cue] of subs.entries()) {
    const field = '第 ' + (i + 1) + ' 条字幕';
    singleLine(cue?.text, field);
    if (cue.start === undefined && cue.end === undefined) continue;
    if (!Number.isSafeInteger(cue.start) || !Number.isSafeInteger(cue.end) ||
        cue.start < last || cue.end <= cue.start || (frames !== undefined && cue.end > frames))
      throw Error(field + '帧区间无效，需按时间排列、互不重叠且不越界。');
    last = cue.end;
  }
  return { title: title.trim(), texts: subs.map(cue => cue.text) };
}

async function launch() {
  // 支持脚本或当前工程内安装的 Playwright，也可使用 Codex 自带的运行环境。
  const paths = [__dirname, process.cwd(), path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node')];
  let modulePath;
  try { modulePath = require.resolve('playwright', { paths }); }
  catch { throw Error('找不到 Playwright，请在项目目录安装 playwright 后重试。'); }
  const { chromium } = require(modulePath);
  if (process.env.CHROME_PATH) return chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
  try { return await chromium.launch({ channel: 'chrome', headless: true }); }
  catch (error) {
    if (!fs.existsSync(chromium.executablePath())) throw error;
    return chromium.launch({ executablePath: chromium.executablePath(), headless: true });
  }
}

async function prepare(page, input, image) {
  await page.goto(pathToFileURL(editor).href);
  await page.waitForFunction(() => window.isReady, undefined, { timeout: 90000 });
  await page.evaluate(async ({ title, texts, photo }) => {
    $('animate').checked = false;
    $('preview').value = 'all';
    counter = 0;
    hdr.title = title;
    if (photo) {
      await loadOne('photo', photo);
      if (art.photo.naturalWidth !== art.photo.naturalHeight) throw Error('主图宽高不相等，请使用正方形图片。');
      source.photo = photo;
      mode = 'cover';
      $('page').value = mode;
    }
    build();
    if (wtFont.status !== 'loaded' || !titleGuard()) throw Error('请检查标题及母版字体。');
    if (window.brandLayout?.logoScale !== 1.58) throw Error('请使用底部联名标识等字高版编辑器。');
    g.save();
    g.font = '700 56px ' + titleFace;
    g.letterSpacing = '-.85px';
    if (g.measureText(title).width > 616) throw Error('标题在母版中超过 616 px，请精简。');
    g.font = '600 49px ' + subFace;
    g.letterSpacing = '.38px';
    texts.forEach((s, i) => {
      if (g.measureText(s).width > 944) throw Error('第 ' + (i + 1) + ' 条字幕在母版中超过 944 px，请按语意拆分。');
    });
    g.restore();
  }, { ...input, photo: image });
}

async function textLayer(page, height, text) {
  const data = await page.evaluate(({ height, text }) => {
    tight = height === 1440;
    g.save();
    g.resetTransform();
    g.clearRect(0, 0, C.width, C.height);
    if (text === null) drawTitle();
    else captionText(text);
    g.restore();
    const out = document.createElement('canvas');
    out.width = C.width;
    out.height = height;
    out.getContext('2d').drawImage(C, 0, tight ? -240 : 0);
    return out.toDataURL('image/png').split(',')[1];
  }, { height, text });
  return Buffer.from(data, 'base64');
}

async function covers(page, title, photo, files, sizes) {
  // 使用编辑器自己的导出按钮，保留两套封面预设的棱镜、联名、定格帧与可编辑图层。
  await page.evaluate(() => paint());
  async function download(button) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator(button).click()]);
    return fs.readFileSync(await download.path());
  }
  for (const [ratio, height] of sizes) {
    const png = await download(height === 1920 ? '#export' : '#crop');
    if (png.readUInt32BE(16) !== 1080 || png.readUInt32BE(20) !== height) throw Error('封面画布尺寸不符。');
    files.set('封面-' + ratio + '.png', png);
  }
  const html = await download('#save');
  await page.goto('about:blank');
  await page.setContent(html.toString('utf8'));
  await page.waitForFunction(() => window.isReady, undefined, { timeout: 90000 });
  const ok = await page.evaluate(({ title, photo }) =>
    mode === 'cover' && $('headline').value === title && source.photo === photo &&
    !$('animate').checked && counter === 0 && window.brandLayout?.logoScale === 1.58 &&
    layers.logo[2] === 1555, { title, photo });
  if (!ok) throw Error('封面副本中的主图、标题、联名标识或预设未通过重开检查。');
  files.set('封面-可编辑.html', html);
}

async function run(args) {
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) return console.log(usage);
  const option = args.indexOf('--ratio');
  const sizes = option < 0 ? ratios : ratios.filter(([ratio]) => ratio === args[option + 1]);
  if (!sizes.length) throw Error(usage);
  if (option >= 0) args.splice(option, 2);
  if (args.length < 2 || args.length > 3 || args.some(s => !s)) throw Error(usage);
  const [input, dest, image] = args;
  const dir = path.resolve(dest);
  if (fs.lstatSync(dir, { throwIfNoEntry: false })) throw Error('输出目录已存在，请选择新路径。');
  const bytes = fs.readFileSync(input);
  const spec = timeline(bytes);
  let photo = null;
  if (image) {
    const ext = path.extname(image).toLowerCase();
    const mime = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp' }[ext];
    if (!mime) throw Error('主图支持 PNG、JPEG 或 WebP。');
    photo = 'data:image/' + mime + ';base64,' + fs.readFileSync(image).toString('base64');
  }
  const files = new Map([['timeline.json', bytes]]);
  const browser = await launch();
  try {
    const page = await browser.newPage({ acceptDownloads: true, offline: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await prepare(page, spec, photo);
    for (const [ratio, height] of sizes) {
      files.set(ratio + '/title.png', await textLayer(page, height, null));
      for (const [i, text] of spec.texts.entries()) {
        const name = 'sub' + String(i + 1).padStart(3, '0') + '.png';
        files.set(ratio + '/' + name, await textLayer(page, height, text));
      }
    }
    if (photo) await covers(page, spec.title, photo, files, sizes);
    if (errors.length) throw Error(errors.join('\n'));
  } finally { await browser.close(); }

  // 所有渲染与复核成功后才创建目录。并发运行也不会覆盖已有文件。
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  fs.mkdirSync(dir);
  for (const [ratio] of sizes) fs.mkdirSync(path.join(dir, ratio));
  for (const [name, buffer] of files) fs.writeFileSync(path.join(dir, name), buffer, { flag: 'wx' });
  console.log('已导出 ' + sizes.map(([r])=>r).join(' 和 ') + ' 图层，每版 1 个标题、' + spec.texts.length +
    ' 条字幕' + (photo ? '，含封面及可编辑副本' : '') + '。\n' + dir);
}
run(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
