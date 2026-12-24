# WaytoAGI · AI 拆开看

给中文 AI 解说视频用的 Codex Skill。用可复现的小实验讲清模型能力，或将已有方形视频套入《AI 拆开看》栏目包框，同步导出 9∶16 和 3∶4 两版。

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

## 批量制作

准备 30 fps 方形视频、混音和[按帧编写的字幕时间线](references/timeline.json)。本地合成需要 Python 3、Node.js、Playwright、桌面 Chrome 和 FFmpeg。详见[合成说明](references/frame.md)。没有预制动态包框时，渲染脚本可以用内置编辑器生成。

- [编导和验收要求](SKILL.md)
- [《汉字宇宙》旁白节奏示例，单位为秒](references/hanzi.json)
- [女声 B 的本机配置说明](references/voice-b.md)

公开包不含 VoxCPM2 模型、女声 B 参考录音及其本地配置文件。没有这些资源时，可以提供自己的已授权配音或使用原声，无法仅靠本仓库生成栏目原声。发布作品前请确认素材和品牌使用授权。
