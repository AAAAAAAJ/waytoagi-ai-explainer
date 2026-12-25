#!/usr/bin/env python3
"""Render [start seconds,end seconds,text] rows offline with the fixed 女声 B reference.

python3 voice_b.py ROWS_JSON OUT_DIR [index ...]
python3 voice_b.py --check
"""
import hashlib
import importlib.util
import json
import os
import random
import sys
from pathlib import Path

REFERENCE = '201e7f561155f649208bfa18c438b7388b77add491bf85843bcead38513fa337'
SKILL = Path(__file__).resolve().parents[1]
USER = Path.home()/'.config/waytoagi-ai-explainer/voice.json'
OLD = Path.home()/'Documents/Codex'
KEYS = ('inference_timesteps', 'cfg_value', 'max_tokens')
HELP = f'''
怎么补齐
1. 从已有女声 B 的电脑拷来两个文件夹：VoxCPM2-8bit 模型，以及含 settings.json 和参考录音的 voice-b。
2. 新建 {USER}，写入两个路径：
   {{"model": "~/Models/VoxCPM2-8bit", "voice": "~/Models/voice-b"}}
3. 用装有 mlx-audio 和 scipy 的 Python 运行 voice_b.py --check。

现在也能继续：render.py 加 --silent 先出无声版，或用 --audio 换成已授权的配音。本脚本不会改用别的声音。'''


class Missing(Exception):
    pass


def config():
    """Paths come from VOICE_B_CONFIG, the user's config, the skill folder, then the original location."""
    env = os.environ.get('VOICE_B_CONFIG')
    found = Path(env).expanduser() if env else next((p for p in (USER, SKILL/'voice.json') if p.is_file()), None)
    if not found:
        return '默认位置', OLD/'2026-12-17/Tatami/film/series/lab/VoxCPM2-8bit', OLD/'WebXtract-实测/raw/voice-b'
    if not found.is_file(): raise Missing(f'VOICE_B_CONFIG 指向的文件不存在：{found}')
    try:
        data = json.loads(found.read_text(encoding='utf-8-sig'))
        model, voice = (found.parent/Path(data[k]).expanduser() for k in ('model', 'voice'))
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        raise Missing(f'配置读不出来：{found}\n需要 model 和 voice 两个路径（{type(e).__name__}: {e}）') from None
    return str(found), model, voice


def check():
    """Return model, reference and settings, or raise Missing with everything that is absent."""
    source, model, voice = config()
    gaps, settings, ref = [], {}, None
    if not (model.is_dir() and any(model.iterdir())): gaps.append(f'模型文件夹：{model}')
    try:
        settings = json.loads((voice/'settings.json').read_text(encoding='utf-8-sig'))
        ref = voice/settings['ref_audio']
        lost = [k for k in KEYS if k not in settings]
        if lost: gaps.append(f'settings.json 里的参数：{"、".join(lost)}')
    except OSError: gaps.append(f'声音设置：{voice/"settings.json"}')
    except (ValueError, KeyError, TypeError) as e: gaps.append(f'能读懂的声音设置：{voice/"settings.json"}（{type(e).__name__}: {e}）')
    if ref and not ref.is_file(): gaps.append(f'参考录音：{ref}')
    elif ref and hashlib.sha256(ref.read_bytes()).hexdigest() != REFERENCE: gaps.append(f'校验值一致的参考录音：{ref} 与栏目定稿的录音不同')
    gaps += [f'Python 组件：{m}（当前 Python 为 {sys.executable}）' for m in ('mlx', 'mlx_audio', 'numpy', 'scipy') if not importlib.util.find_spec(m)]
    if gaps: raise Missing(f'女声 B 还不能用，缺少以下内容（路径来自{source}）\n' + '\n'.join('- ' + g for g in gaps))
    return source, model, ref, settings


def main(argv):
    source, model_dir, ref, cfg = check()
    if argv == ['--check']: return print(f'女声 B 可用。\n配置 {source}\n模型 {model_dir}\n参考录音 {ref}，校验一致')
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', TOKENIZERS_PARALLELISM='false')
    import mlx.core as mx
    import numpy as np
    from mlx_audio.tts.utils import load_model
    from scipy.io.wavfile import write
    rows = json.loads(Path(argv[0]).read_text(encoding='utf-8-sig'))
    out = Path(argv[1])
    out.mkdir(exist_ok=True, parents=True)
    model = load_model(str(model_dir))
    for i, (a, b, text) in enumerate(rows):
        if argv[2:] and str(i) not in argv[2:]: continue
        dst = out/f'{i:02}.wav'
        if dst.exists(): raise FileExistsError(dst)
        seed = 1455 + 2*i + int(os.environ.get('SEED_DELTA', 0))
        mx.random.seed(seed); np.random.seed(seed); random.seed(seed)
        res = list(model.generate(text=text, ref_audio=str(ref), **{k: cfg[k] for k in KEYS}))
        x = np.concatenate([np.array(z.audio, dtype='float32').flatten() for z in res])
        sr = res[0].sample_rate
        write(dst, sr, x)
        print(i, len(x)/sr, b - a, text, flush=True)


if __name__ == '__main__':
    args = sys.argv[1:]
    if args != ['--check'] and (len(args) < 2 or args[0].startswith('-')): sys.exit(__doc__.strip())
    try: main(args)
    except Missing as e: sys.exit(str(e) + '\n' + HELP)
    except FileExistsError as e: sys.exit(f'{e} 已存在。请换一个输出目录，或先移走旧文件。')
