# 栏目固定旁白 · WebXtract 女声 B

AJ 指定本栏目默认使用 VoxCPM2 女声 B。该音色由现有参考录音确定，不能只用“温暖女声”等文字重新生成。

## 告诉脚本文件在哪

需要两个文件夹：VoxCPM2-8bit 模型，以及含 settings.json 和 reference.wav 的声音文件夹。在 `~/.config/waytoagi-ai-explainer/voice.json` 写入它们的位置。

```json
{"model": "~/Models/VoxCPM2-8bit", "voice": "~/Models/voice-b"}
```

脚本依次查找 `VOICE_B_CONFIG` 环境变量指向的文件、上面这份配置、技能目录里的 `voice.json`。三处都没有时，使用原来的固定位置，相对于 ~/Documents/Codex：

- 模型为 2026-12-17/Tatami/film/series/lab/VoxCPM2-8bit
- 声音文件夹为 WebXtract-实测/raw/voice-b。备份在 2026-12-17/Tatami/film/series/lab/WaytoAGI-Voice-B

用装有 mlx-audio 和 scipy 的 Python 检查。缺哪一项会逐条列出，并说明怎么补。

```sh
PY="$HOME/Documents/Codex/2026-12-17/Tatami/film/voiceenv/bin/python"
SKILL="${CODEX_HOME:-$HOME/.codex}/skills/waytoagi-ai-explainer"
"$PY" "$SKILL/scripts/voice_b.py" --check
```

只使用校验值相同的录音，SHA-256 为 201e7f561155f649208bfa18c438b7388b77add491bf85843bcead38513fa337。对不上时脚本会停下，不会改用别的声音。这时先做带音乐、音效和字幕的无旁白版，等资源补齐再配。

## 合成

48 kHz，inference_timesteps 12，cfg_value 2.0，max_tokens 370，由 settings.json 提供。短句按连续意群合成，特别短的答案与前一句连读后再按原停顿切开。每个文件保留首尾呼吸。默认离线运行，不上传样本。

以下命令使用秒级时间表，每项为 [开始秒,结束秒,台词]，可由 `storyboard.py --rows` 导出。输出为从 00.wav 开始的分段干声，需要再按画面实际对齐。

```sh
"$PY" "$SKILL/scripts/voice_b.py" work/rows.json work/voice-b
SEED_DELTA=18 "$PY" "$SKILL/scripts/voice_b.py" work/rows.json work/retake 2 3
```

第二条合成命令仅用于示范重录第 3、4 段。试听每句，特别检查吞字、末字、数字、引用的单字、专有名词、声线漂移。核对字幕入点和揭晓时刻，先调整停顿，必要时少量保调变速。复用原混音里的音乐与音效独立分轨，避免叠上旧人声。仅更换音轨时复制原始视频流，分别核验时长、画幅、帧数与两版音轨一致性。
