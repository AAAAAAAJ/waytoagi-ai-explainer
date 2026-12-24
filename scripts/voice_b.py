"""Render [start seconds,end seconds,text] rows offline with the WebXtract reference."""
import os,sys,random,json,hashlib
from pathlib import Path
os.environ.update(HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1",TOKENIZERS_PARALLELISM="false")
import mlx.core as mx,numpy as np
from mlx_audio.tts.utils import load_model
from scipy.io.wavfile import write
base=Path.home()/'Documents/Codex'
assets=base/'WebXtract-实测/raw/voice-b'
cfg=json.loads((assets/'settings.json').read_text())
ref=assets/cfg['ref_audio']
if hashlib.sha256(ref.read_bytes()).hexdigest()!=cfg['reference_sha256'] or cfg['reference_sha256']!='201e7f561155f649208bfa18c438b7388b77add491bf85843bcead38513fa337':raise ValueError('女声 B 参考音校验失败')
model=load_model(str(base/'2026-12-17/Tatami/film/series/lab/VoxCPM2-8bit'))
rows=json.loads(Path(sys.argv[1]).read_text());out=Path(sys.argv[2]);out.mkdir(exist_ok=True,parents=True)
for i,(a,b,text) in enumerate(rows):
 if sys.argv[3:] and str(i) not in sys.argv[3:]:continue
 dst=out/f'{i:02}.wav'
 if dst.exists():raise FileExistsError(dst)
 seed=1455+2*i+int(os.environ.get('SEED_DELTA',0))
 mx.random.seed(seed);np.random.seed(seed);random.seed(seed)
 res=list(model.generate(text=text,ref_audio=str(ref),**{k:cfg[k] for k in ['inference_timesteps','cfg_value','max_tokens']}))
 x=np.concatenate([np.array(z.audio,dtype='float32').flatten() for z in res]);sr=res[0].sample_rate
 write(dst,sr,x);print(i,len(x)/sr,b-a,text,flush=True)
