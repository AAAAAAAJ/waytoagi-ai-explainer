# 《AI 拆开看》底部联名包框

这一页讲包框版，用于给已有方片套版。新做的整期默认用 [满屏版](full.md)。

用 [版式预览](layout.png) 确认位置。WebXtract 仅作版式示例。先准备无旧标题、旧字幕或旧 Logo 的方窗内容。整屏成片重新套版前，先从源工程取方片或按实际窗口裁切，保留原声。避免把整张竖屏塞入方窗。

## 正片合成

从本期项目目录运行，SKILL 指向技能目录。需要 Python 3、Node.js、Playwright、Chrome 和 FFmpeg。脚本可查找 Codex 自带的 Playwright。可用 FFMPEG 环境变量指定 FFmpeg 的路径。

```sh
SKILL="${CODEX_HOME:-$HOME/.codex}/skills/waytoagi-ai-explainer"
python3 "$SKILL/scripts/render.py" work/square.mp4 work/timeline.json 本期成片 --name 本期片名 --audio work/mix.wav --cover work/hero.png
```

- [时间线示例](timeline.json) 使用「汉字宇宙」的真实时间点。新主题重写 title 和 subs，frames 为正整数总帧数。每条字幕含 start、end、text。30 fps，首帧为 0，含起帧、不含止帧，可留空档。无字幕时 subs 写成空数组。按实际语音校对。标题上限 11 个全角字宽，文字层按 616 像素标题区、944 像素单行字幕区检查。超宽时改短或重新断句。
- 最后一项位置参数是全新目录。未给 --audio 时保留方片原声，--audio 使用已混好的音轨替换原声，--silent 输出静音。脚本只合成已有音画。方片和混音需覆盖本期时长。--cover 接受正方形 PNG、JPEG 或 WebP，省略时只做正片。--ratio 9x16 或 --ratio 3x4 可单独交付一种比例。已知期号可加 --episode。
- export 目录包含成片、同名 .work.json、相应 SRT，以及指定主图时的封面和可编辑副本。work/layers 留存文字层。检查导出数量、时长、音频和最后一句字幕。主素材不足时先修复源片。
- 默认复用 ~/Documents/Codex/AI拆开看/默认包框/透明包框 下的 MOV。也可用 --frames-dir 指定。默认路径不存在时脚本会从内置编辑器离线生成两版透明框，保存到本期 work/frames。可指定该目录以供后续各期复用。

## 只做包框、封面或图层

```sh
node "$SKILL/scripts/frames.cjs" work/透明包框
node "$SKILL/scripts/graphics.cjs" work/timeline.json work/text work/hero.png
```

两个命令独立执行，都需全新输出目录。第一个命令生成两张透明 PNG 和两段 5.2 秒、156 帧的 ProRes 4444 透明 MOV。第二个命令导出两版标题、字幕、静态封面和可编辑 HTML。只做封面时 JSON 只需 title。要单一比例的封面或文字，在 graphics.cjs 命令末尾追加 --ratio 3x4 或 --ratio 9x16。省略主图只导出文字图层。也可在 [编辑器](../assets/editor.html) 中切换「单期封面」「正片」「透明视频框」，选择主图或字幕图层后替换，导出静态 PNG 或另存可编辑副本。

## 图片序列合成

已有逐帧方图时，先用 graphics.cjs 生成 work/text。以下命令另需 sharp。BASE 指向含「透明包框」子目录的母版目录。按需用 NODE_PATH 加载本机依赖。先准备 export 目录和同名 .work.json，避免覆盖旧成片。

```sh
BASE="$HOME/Documents/Codex/AI拆开看/默认包框"
for r in 9x16 3x4; do
  node "$SKILL/scripts/brand.cjs" "$BASE" 'work/square/%04d.jpg' work/mix.wav work/text "$r" "export/本期-$r.mp4"
done
```

方片序列从 0000.jpg 开始，图片张数与 frames 匹配。旧式旁白节奏表 hanzi.json 使用秒，不能用作此处的帧时间线。

## 版式核对

| 比例 | 画布 | 方窗左上 | 标题左缘与中心高度 | 字幕中心 | 联名中心 |
|---|---|---|---|---|---|
| 9∶16 | 1080 × 1920 | 62, 480 | 62, 362 | 540, 1512 | 540, 1616 |
| 3∶4 | 1080 × 1440 | 62, 240 | 62, 132 | 540, 1272 | 540, 1367 |

两种正片共用 956 × 956 的方窗。标题基准 56 像素，字幕 49 像素、暖黄 #FFF475。底部整组可见宽约 626 像素，英文大写约 40 像素，中文约 42 像素。无字幕时整组位置保持不变。封面使用编辑器的独立预设，3∶4 使用对应紧凑构图。
