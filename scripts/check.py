"""Check a timed script and export UTF-8 SRT. Python 3, standard library."""
import sys,json,pathlib,math
def stamp(s):
 m,ms=divmod(round(s*1000),1000)
 minutes,sec=divmod(m,60)
 return f'{minutes//60:02}:{minutes%60:02}:{sec:02},{ms:03}'
src,length,out=sys.argv[1:]
rows=json.loads(pathlib.Path(src).read_text(encoding='utf8'))
if not rows or not math.isfinite(float(length)):raise ValueError('无效时间表')
end=0
result=[]
for i,(a,b,line) in enumerate(rows,1):
 if not (end<=a<b<=float(length)) or not line.strip():raise ValueError(f'检查第 {i} 段的时间或台词')
 if len(line.strip('。？！'))/(b-a)>5.6:print('复听语速',i)
 if len(line)>16:
  cuts=[n+1 for n,ch in enumerate(line[:-1]) if ch in '？！。，']
  at=min(cuts,key=lambda n:abs(n-len(line)/2),default=len(line)//2)
  line=line[:at]+'\n'+line[at:]
 result.append(f'{i}\n{stamp(a)} --> {stamp(b)}\n{line}\n\n')
 end=b
pathlib.Path(out).write_text(''.join(result),encoding='utf8')
print(len(rows),'cues, last end',end)
