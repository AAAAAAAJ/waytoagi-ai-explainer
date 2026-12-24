// node brand.cjs <original frame directory> <square %04d.jpg sequence> <audio/video> <text directory> <ratio> <output.mp4>
const fs=require('fs'),path=require('path'),sharp=require('sharp'),{spawnSync}=require('child_process')
async function main(){
 const [base,frames,audio,text,ratio,out]=process.argv.slice(2)
 if(!['9x16','3x4'].includes(ratio)||!out)throw Error('Expected base, square pattern, audio, exported text dir, 9x16 or 3x4, output')
 const {subs,frames:n}=JSON.parse(fs.readFileSync(path.join(text,'timeline.json'),'utf8'))
 const dir=path.join(text,ratio),H=ratio==='9x16'?1920:1440,Y=H===1920?480:240,sy=Y+972
 const tmp=fs.mkdtempSync(path.join(dir,'seq-'))
 const png=i=>path.join(tmp,i+'.png')
 await sharp({create:{width:1080,height:120,channels:4,background:'#00000000'}}).png().toFile(png(-1))
 for(let i=0;i<subs.length;i++){
 let s=subs[i]
 if(!Number.isInteger(s.start)||!Number.isInteger(s.end)||s.start<(subs[i-1]?.end||0)||s.end<=s.start||s.end>n)throw Error('Invalid caption '+i)
 await sharp(path.join(dir,'sub'+String(i+1).padStart(3,'0')+'.png')).extract({left:0,top:sy,width:1080,height:120}).png().toFile(png(i))
 }
 for(let f=0;f<n;f++)fs.linkSync(png(subs.findIndex(s=>s.start<=f&&f<s.end)),path.join(tmp,'s'+String(f).padStart(5,'0')+'.png'))
 const graph='[0:v]scale=956:956,setsar=1,pad=1080:'+H+':62:'+Y+'[a];[a][1:v]overlay=0:0:shortest=1[b];[b][2:v]overlay=0:0[d];[d][3:v]overlay=0:'+sy+':shortest=1[v]'
 const cmd=['-v','error','-n','-framerate','30','-i',frames,'-stream_loop','-1','-i',path.join(base,'透明包框','动态包框-'+ratio+'.mov'),'-i',path.join(dir,'title.png'),'-framerate','30','-i',path.join(tmp,'s%05d.png'),'-i',audio,'-filter_complex',graph,'-map','[v]','-map','4:a:0','-t',String(n/30),'-c:v','libx264','-crf','16','-preset','fast','-pix_fmt','yuv420p','-c:a','aac','-b:a','224k','-movflags','+faststart',out]
 let r=spawnSync(process.env.FFMPEG||'ffmpeg',cmd,{stdio:'inherit'})
 if(r.status!==0)throw r.error||Error('encode failed')
}
main().catch(e=>{console.error(e);process.exitCode=1})
