# 栏目固定旁白 · WebXtract 女声 B

AJ 指定本栏目默认使用 VoxCPM2 女声 B。该音色由现有参考录音确定，不能只用“温暖女声”等文字重新生成。以下路径相对于 ~/Documents/Codex。

- 模型为 2026-12-17/Tatami/film/series/lab/VoxCPM2-8bit
- 原始配置和参考音为 WebXtract-实测/raw/voice-b/settings.json 和 reference.wav。备份在 2026-12-17/Tatami/film/series/lab/WaytoAGI-Voice-B。只使用校验值相同的录音。
- SHA-256 为 201e7f561155f649208bfa18c438b7388b77add491bf85843bcead38513fa337
- 48 kHz，inference_timesteps 12，cfg_value 2.0，max_tokens 370。短句按连续意群合成，特别短的答案与前一句连读后再按原停顿切开。每个文件保留首尾呼吸。默认离线运行，不上传样本。

以下命令使用秒级时间表，每项为 [开始秒,结束秒,台词]。输出为从 00.wav 开始的分段干声，需要再按画面实际对齐。

```sh
PY="$HOME/Documents/Codex/2026-12-17/Tatami/film/voiceenv/bin/python"
SKILL="$HOME/.codex/skills/waytoagi-ai-explainer"
"$PY" "$SKILL/scripts/voice_b.py" work/rows.json work/voice-b
SEED_DELTA=18 "$PY" "$SKILL/scripts/voice_b.py" work/rows.json work/retake 2 3
```

第二条合成命令仅用于示范重录第 3、4 段。试听每句，特别检查吞字、末字、数字、引用的单字、专有名词、声线漂移。核对字幕入点和揭晓时刻，先调整停顿，必要时少量保调变速。复用原混音里的音乐与音效独立分轨，避免叠上旧人声。仅更换音轨时复制原始视频流，分别核验时长、画幅、帧数与两版音轨一致性。
