# draws a waveform envelope with a 100 ms ruler, for marking word onsets
import sys,wave,struct,math
from PIL import Image,ImageDraw
for f in sys.argv[1:]:
    import subprocess; subprocess.run(['ffmpeg','-v','error','-y','-i',f'audio/{f}.wav','-c:a','pcm_s16le',f'work/{f}_16.wav'],check=True); w=wave.open(f'work/{f}_16.wav'); sr=w.getframerate(); d=struct.unpack(f'<{w.getnframes()}h',w.readframes(w.getnframes()))
    hop=sr//200; e=[]; z=[]
    for i in range(0,len(d)-hop,hop):
        s=d[i:i+hop]; e.append(20*math.log10(max(1,math.sqrt(sum(x*x for x in s)/hop))/32768)); z.append(sum((s[k]<0)!=(s[k+1]<0) for k in range(hop-1))/hop)
    im=Image.new('RGB',(1960,330),'white'); g=ImageDraw.Draw(im); L=len(e); X=lambda i:20+i/L*1920
    for i,v in enumerate(e): g.line((X(i),300,X(i),300-max(0,(v+65))*4.2),fill=(190,90,50) if z[i]<.22 else (60,110,170))
    for k in range(int(L/20)+1):
        x=X(k*20); g.line((x,300,x,312 if k%5 else 322),fill='black'); g.text((x+2,312),f'{k/10:.1f}',fill='black')
        g.line((x,0,x,300),fill=(225,225,225))
    g.text((20,2),f,fill='black'); im.save(f'work/{f}_env.png')
