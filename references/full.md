# 《AI 拆开看》满屏版

新做的整期默认用满屏版。画面铺满，标识只出现在左上角标和片尾，见 [版式预览](layout-full.jpg)。已有成片换包框，继续用 [底部联名包框](frame.md)。

## 先出无字画面

按 [画面导演](director.md) 写好分镜并通过 `--final`，再做一张 1080 × 1920 的网页，逐帧渲染。3∶4 从中间裁出，上下各去掉 240 像素。命令从本期项目目录运行，`SKILL` 指向技能目录，需要 Python 3、Node.js、Playwright、Chrome 和 FFmpeg。

```sh
SKILL="${CODEX_HOME:-$HOME/.codex}/skills/waytoagi-ai-explainer"
node "$SKILL/scripts/capture.cjs" work/scene.html work/master.mp4 --frames 2340 --size 1080x1920 --jobs 3
node "$SKILL/scripts/capture.cjs" work/scene.html work/hero.png --still 9 --size 1080x1920
```

`--frames` 是总帧数，`--still 9` 只取第 9 帧，帧号从 0 数。封面主图可以另选机位，用 `--query` 切换。

网页需要提供两样东西，第三样可选。

- `window.ready` 是一个 Promise，字体、模型和贴图都加载完才完成。
- `window.renderFrame(n)` 画第 n 帧。同一个 n 每次画出同一张图，画面只由 n 决定，不用计时器和随机数。影片会分段同时渲染，第 n 帧不能依赖上一帧留下的状态。
- `window.frameCanvas` 指向画布。有它就直接读画布，比整页截图快。

`--query` 会原样加到网址后面，可以用它切换 A/B 两版或预览精度。

三个容易出错的地方：

- 一帧里多次采样做运动模糊时，硬切的前一帧不要采到切点之后，否则两个镜头会叠在一起。
- 移动平行光采样出柔和阴影时，关掉它的镜面高光，高光交给环境光，否则亮面会出现一圈碎光点。
- 大面积深色渐变，输出前加一级抖动，否则压缩后会出现色带。

## 合成两种画幅

```sh
python3 "$SKILL/scripts/render.py" work/master.mp4 work/timeline.json 本期成片 --layout full --name 本期片名 --audio work/mix.wav --cover work/hero.png
```

参数和 [包框版](frame.md) 相同，只是不需要 `--frames-dir`。`storyboard.py --timeline` 会写好 title、frames、subs、grounds 和 ending，其余字段按需补。

| 字段 | 作用 | 例子 |
|---|---|---|
| `grounds` | 底色从哪一帧变浅或变深，决定字幕和角标的颜色 | `[{"start":0,"tone":"light"},{"start":1560,"tone":"dark"}]` |
| `marks` | 给命令或产品名垫色块。底色鲜艳时，直接给字染色看不清 | `{"/goal":"#F5380B"}` |
| `opening` | 开场标题停到哪一帧，`kicker` 是标题上方的小字 | `{"end":90,"kicker":"Codex 的两个命令"}` |
| `ending` | 片尾标识从哪一帧出现，最后一条字幕要先结束，重叠时检查会拦下 | `{"start":2235}` |
| `cover` | 封面大字，第二行最大 | `{"lines":["/goal 和 /persistent","谁来叫醒它？"]}` |

只要文字层时，单独运行 `node "$SKILL/scripts/overlay.cjs" work/timeline.json work/text [--cover work/hero.png]`。

## 版式核对

| 比例 | 画布 | 角标左缘与中心 | 开场标题中心 | 字幕中心 | 片尾标识中心 | 主体放在 |
|---|---|---|---|---|---|---|
| 9∶16 | 1080 × 1920 | 62, 272 | 540, 456 | 540, 1540 | 540, 1566 | 高 440 至 1470 |
| 3∶4 | 1080 × 1440 | 62, 66 | 540, 230 | 540, 1300 | 540, 1326 | 高 200 至 1230 |

开场标题在位的几秒，主体上沿再往下让，放到画面高 540 以下。封面大字更大，主图的主体从高 680 以下开始。这两个高度按 1080 × 1920 的无字画面算，两种比例通用。

字幕 56 像素，最小 46，宽不超过 944。浅底用墨色字，深底用暖黄字加暗影。官方标识有深浅两版，按底色选用，不改色、不拉伸。
