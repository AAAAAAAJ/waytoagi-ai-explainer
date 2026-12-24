#!/usr/bin/env python3
"""Assemble an AI 拆开看 episode from the source cut, a frame timeline and an optional final mix."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess as sp
import sys

ROOT = Path(__file__).resolve().parents[1]
STUDIO = Path.home() / 'Documents/Codex'
MASTER = STUDIO / 'AI拆开看/默认包框/透明包框'
RENDER = {'9x16': (1920, 480), '3x4': (1440, 240)}
FPS = 30


def ffmpeg_path():
    for p in [os.getenv('FFMPEG'), shutil.which('ffmpeg'), STUDIO/'2026-12-16/clipo-study/ffmpeg']:
        if p and shutil.which(str(p)):
            return str(shutil.which(str(p)))
    raise ValueError('需要 FFmpeg，可用 FFMPEG 指定可执行文件。')


def read_timeline(path):
    d = json.loads(path.read_text(encoding='utf-8-sig'))
    if not isinstance(d, dict):
        raise ValueError('请使用 references/timeline.json 的逐帧格式。')
    title, n, subs = d.get('title'), d.get('frames'), d.get('subs', [])
    if not isinstance(title,str) or not title.strip() or len(title.splitlines()) != 1 or sum(1 if ord(c)<128 else 2 for c in title)>22:
        raise ValueError('标题须为一行，1 至 11 个全角字宽。')
    if type(n) is not int or n < 1 or not isinstance(subs,list):
        raise ValueError('frames 须为正整数，subs 须为数组。')
    prev = 0
    for i,s in enumerate(subs,1):
        if not isinstance(s,dict):
            raise ValueError(f'第 {i} 条字幕格式无效。')
        a,b,t = s.get('start'), s.get('end'), s.get('text')
        if not (type(a) is int and type(b) is int and prev <= a < b <= n):
            raise ValueError(f'第 {i} 条字幕时间无效，请检查起止帧、重叠及总帧数。')
        if not isinstance(t,str) or not t.strip() or '\n' in t or '\r' in t:
            raise ValueError(f'第 {i} 条字幕需要一行非空文字。')
        prev = b
    return title.strip(), n, subs


def stamp(frame):
    seconds, ms = divmod(round(frame*1000/FPS), 1000)
    minutes, sec = divmod(seconds, 60)
    return f'{minutes//60:02}:{minutes%60:02}:{sec:02},{ms:03}'


def cues(folder, subs, n):
    # Only the caption strip is sampled, so title.png is fully transparent in the gaps.
    lines = ['ffconcat version 1.0']
    def hold(name, count):
        if count:
            lines.extend([f'file {name}', 'option framerate 30', f'duration {count/FPS:.9f}'])
    at = 0
    for j,s in enumerate(subs,1):
        hold('title.png', s['start']-at)
        hold(f'sub{j:03d}.png', s['end']-s['start'])
        at = s['end']
    hold('title.png', n-at)
    lines += ['file title.png','option framerate 30']
    file = folder/'cues.ffconcat'
    file.write_text('\n'.join(lines)+'\n',encoding='utf8')
    return file


def assemble(args, ffmpeg, graphics, overlays, output, ratio, title, n, subs):
    h,y = RENDER[ratio]
    layout = graphics/ratio
    framing = overlays/f'动态包框-{ratio}.mov'
    cues_path = cues(layout, subs, n)
    # Map BT.601/709 as declared by the source. Preserve the full source composition.
    filters = (f'[0:v]setpts=PTS-STARTPTS,fps=30,scale=956:956:force_original_aspect_ratio=decrease:force_divisible_by=2:out_color_matrix=bt709:out_range=tv,'
               f'format=yuv420p,setsar=1,pad=956:956:(ow-iw)/2:(oh-ih)/2:0x08090D,pad=1080:{h}:62:{y}:0x08090D[base];'
               '[1:v]format=yuva420p[glass];[base][glass]overlay=shortest=1[border];'
               '[2:v]scale=out_color_matrix=bt709,format=yuva420p[title];[border][title]overlay=0:0[header];'
               f'[3:v]crop=1080:160:0:{y+952},scale=out_color_matrix=bt709,format=yuva420p[sub];'
               f'[header][sub]overlay=0:{y+952}[v]')
    flags = [ffmpeg,'-nostdin','-v','error','-xerror','-n','-i',str(args.video),'-stream_loop','-1','-threads','4','-i',str(framing),
             '-i',str(layout/'title.png'),'-f','concat','-safe','0','-i',str(cues_path)]
    if args.audio:
        flags.extend(['-i',str(args.audio)])
    flags.extend(['-filter_complex_threads','3','-filter_complex',filters,'-map','[v]'])
    if not args.silent:
        flags += ['-map','4:a:0' if args.audio else '0:a:0?','-c:a','aac','-ar','48000','-b:a','192k']
    dest = output/f'{args.name}-{ratio}.mp4'
    staging = graphics.parent/dest.name
    flags += ['-t',str(n/FPS),'-c:v','libx264','-crf','16','-preset','veryfast','-threads','6','-r','30',
              '-pix_fmt','yuv420p','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
              '-map_metadata','-1','-metadata','title='+title,'-metadata','artist=WaytoAGI · AI 拆开看',
              '-movflags','+faststart','-progress','pipe:1','-nostats',str(staging)]
    log = sp.run(flags,check=True,stdout=sp.PIPE,text=True).stdout
    counts = [int(s.split('=')[1]) for s in log.splitlines() if s.startswith('frame=')]
    if not counts or counts[-1]!=n:
        raise ValueError(f'输出帧数与时间线不符，实得 {counts[-1] if counts else 0}，预期 {n}。请核对源视频时长。')
    sp.run([ffmpeg,'-v','error','-nostdin','-xerror','-i',str(staging),'-f','null','-'],check=True)
    metadata = dict(title=title, series='AI 拆开看', category='品牌与教学', version=ratio, kind='栏目短片')
    if args.episode: metadata['episode']=args.episode
    dest.with_suffix('.work.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
    staging.replace(dest)
    if args.cover:
        shutil.copyfile(graphics/f'封面-{ratio}.png',output/f'封面-{ratio}.png')
    print(f'{dest}  {n} 帧，{n/FPS:.2f} 秒，已完整解码。',flush=True)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('video',type=Path,help='未叠加包框的画面，推荐 956 × 956')
    p.add_argument('timeline',type=Path,help='30 fps 帧时间线 JSON')
    p.add_argument('out',type=Path,help='尚不存在的单期输出目录')
    p.add_argument('--name',default='AI拆开看',help='成片文件名前缀')
    p.add_argument('--episode',help='已确认的期号')
    p.add_argument('--ratio',choices=['both',*RENDER],default='both')
    p.add_argument('--cover',type=Path,help='封面方图')
    p.add_argument('--frames-dir',type=Path,help='含动态包框的目录')
    audio=p.add_mutually_exclusive_group()
    audio.add_argument('--audio',type=Path,help='以成品混音替换视频原声')
    audio.add_argument('--silent',action='store_true',help='输出无声版')
    args=p.parse_args()
    if not args.name.strip() or '/' in args.name or '\\' in args.name:
        p.error('--name 只能是文件名前缀')
    if args.out.exists(): p.error('输出目录已存在，请使用新目录。')
    for path in (args.video,args.timeline,args.audio,args.cover):
        if path is not None and not path.is_file(): p.error(f'缺少文件 {path}')
    title,n,subs=read_timeline(args.timeline)
    ffmpeg=ffmpeg_path()
    ratios=list(RENDER) if args.ratio=='both' else [args.ratio]
    frame_dir=args.frames_dir or MASTER
    need_frames=any(not (frame_dir/f'动态包框-{r}.mov').is_file() for r in ratios)
    if need_frames and args.frames_dir: p.error('指定目录中缺少所选比例的动态包框。')
    work=args.out/'work'
    output=args.out/'export'
    args.out.mkdir(parents=True)
    work.mkdir(); output.mkdir()
    layers=work/'layers'
    node=shutil.which('node') or 'node'
    gfx=[node,str(ROOT/'scripts/graphics.cjs'),str(args.timeline),str(layers)]
    if args.cover: gfx.append(str(args.cover))
    if args.ratio != 'both': gfx.extend(['--ratio',args.ratio])
    sp.run(gfx,check=True)
    if need_frames:
        frame_dir=work/'frames'
        sp.run([node,str(ROOT/'scripts/frames.cjs'),str(frame_dir)],env=dict(os.environ,FFMPEG=ffmpeg),check=True)
    for r in ratios:
        assemble(args,ffmpeg,layers,frame_dir,output,r,title,n,subs)
    if subs:
        text=''.join(f"{i}\n{stamp(s['start'])} --> {stamp(s['end'])}\n{s['text']}\n\n" for i,s in enumerate(subs,1))
        (output/(args.name+'.srt')).write_text(text,encoding='utf-8-sig')
    if args.cover:
        shutil.copyfile(layers/'封面-可编辑.html',output/'封面-可编辑.html')


if __name__=='__main__':
    try: main()
    except (ValueError,OSError,sp.CalledProcessError) as err:
        sys.exit(str(err) if not isinstance(err,sp.CalledProcessError) else f'子进程出错，返回码 {err.returncode}。请查看上一行。')
