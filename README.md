# WaytoAGI · AI 拆开看

给中文 AI 解说视频用的 Codex Skill。用可复现的小实验讲清模型能力，或将已有方形视频套入《AI 拆开看》栏目包框，同步导出 9∶16 和 3∶4 两版。

有两种版式。**满屏版**用于新做的整期，画面铺满，标识只在角标和片尾出现。

![满屏版的浅底、深底和 3∶4 画幅](references/layout-full.jpg)

**包框版**用于给已有方片套版。

![底部联名包框的两种画幅](references/layout.png)

## 直接试用

[下载完整 ZIP](https://github.com/AAAAAAAJ/waytoagi-ai-explainer/archive/refs/heads/main.zip)，解压后用桌面 Chrome 打开 [assets/editor.html](assets/editor.html)，替换标题、方图和字幕，预览两种比例。编辑器可以离线使用。

## 安装到 Codex

将解压出来的目录改名为 `waytoagi-ai-explainer`，放进 `~/.codex/skills/`。确认目录下直接包含 `SKILL.md`。也可以用 Git 安装到尚不存在的新目录。

```sh
git clone https://github.com/AAAAAAAJ/waytoagi-ai-explainer.git ~/.codex/skills/waytoagi-ai-explainer
```

新开一个 Codex 对话，试试下面的指令。

> 用 $waytoagi-ai-explainer 做一期「为什么离月亮最近的词是星星？」。先给我实验设计和分镜，等我提供数据再制作成片。

> 用 $waytoagi-ai-explainer 给现有方片套版，保留原声，分别导出 9∶16 和 3∶4。

## 从选题到成片

1. **写分镜。** 一件实物用到底，一句台词配一个动作，揭晓前让观众选一次。规则见[画面导演](references/director.md)，可以从[分镜样例](references/storyboard.example.json)改起。
2. **检查分镜。** 还有没核实的事实，或者两个镜头连不上，脚本会拦下。

   ```sh
   python3 scripts/storyboard.py work/storyboard.json --final --timeline work/timeline.json
   ```

3. **画网页动画，逐帧渲染。** 任何能按帧号画图的网页都可以，Canvas、SVG、Three.js 均可。

   ```sh
   node scripts/capture.cjs work/scene.html work/master.mp4 --frames 2340 --size 1080x1920
   ```

4. **看总览，做 A/B 比较。**

   ```sh
   node scripts/sheet.cjs work/master.mp4 --storyboard work/storyboard.json --out work/sheet.png
   node scripts/sheet.cjs --compare work/open-a.png work/open-b.png --out work/cmp.png
   ```

5. **合成两种画幅、字幕文件和封面。** 细节见[满屏版说明](references/full.md)。

   ```sh
   python3 scripts/render.py work/master.mp4 work/timeline.json 本期成片 --layout full --name 本期片名 --audio work/mix.wav --cover work/hero.png
   ```

## 给已有视频套包框

准备 30 fps 方形视频、混音和[按帧编写的字幕时间线](references/timeline.json)。本地合成需要 Python 3、Node.js、Playwright、桌面 Chrome 和 FFmpeg。详见[合成说明](references/frame.md)。没有预制动态包框时，渲染脚本可以用内置编辑器生成。

- [编导和验收要求](SKILL.md)
- [《汉字宇宙》旁白节奏示例，单位为秒](references/hanzi.json)
- [女声 B 的本机配置说明](references/voice-b.md)

公开包不含 VoxCPM2 模型、女声 B 参考录音及其本地配置文件。运行 `python3 scripts/voice_b.py --check` 会列出缺哪几项。没有这些资源时，可以先出无旁白版，或提供自己的已授权配音，无法仅靠本仓库生成栏目原声。发布作品前请确认素材和品牌使用授权。
