"""Reading, measuring and drawing sounds."""
import numpy as np, subprocess, sys
from PIL import Image, ImageDraw
R=44100
def load(path, rate=R):
    b=subprocess.run(['ffmpeg','-v','error','-i',path,'-ac','1','-ar',str(rate),'-f','f32le','-'],capture_output=True).stdout
    return np.frombuffer(b,'<f4').astype(np.float64)
def rms(x): return float(np.sqrt((x**2).mean())) if len(x) else 0
def db(v): return 20*np.log10(max(v,1e-9))
def env(x,ms=10):
    k=int(R*ms/1000); n=len(x)//k; return np.sqrt((x[:n*k].reshape(n,k)**2).mean(1))
def spec(x,w=520,h=150,lo=40,hi=16000):
    N=2048; hop=max(1,(len(x)-N)//w) if len(x)>N+w else 1
    if len(x)<N+w: x=np.r_[x,np.zeros(N+w-len(x))]
    win=np.hanning(N); S=np.abs(np.fft.rfft(np.stack([x[i*hop:i*hop+N]*win for i in range(w)]),axis=1))
    f=np.geomspace(lo,hi,h); S=S[:,np.clip((f/R*N).astype(int),0,N//2)]
    d=20*np.log10(S/N*4+1e-9); return np.clip((d+95)/75,0,1).T[::-1]
def sheet(items,path,cols=4,w=520,h=150):
    rows=-(-len(items)//cols); im=Image.new('RGB',(cols*(w+4),rows*(h+4))); g=ImageDraw.Draw(im)
    for i,(name,x) in enumerate(items):
        s=spec(x,w,h); rgb=np.stack([np.clip(s*1.9-.4,0,1),np.clip(s*1.6-.55,0,1),np.clip(.25+.9*np.sin(s*3.1),0,1)*.6],-1); X,Y=(i%cols)*(w+4),(i//cols)*(h+4)
        im.paste(Image.fromarray((rgb*255).astype('u1')),(X,Y)); e=np.interp(np.linspace(0,1,w),np.linspace(0,1,max(2,len(env(x,5)))),env(x,5) if len(env(x,5))>1 else [0,0]); m=max(e.max(),1e-9)
        g.line([(X+k,Y+h-2-int(v/m*h*.8)) for k,v in enumerate(e)],fill='white'); g.text((X+4,Y+2),f'{name} {len(x)/R:.2f}s rms {db(rms(x)):.0f} peak {np.abs(x).max():.2f}',fill='yellow')
    im.save(path,quality=88)
if __name__=='__main__':
    import os; sheet([(os.path.basename(p)[:-4],load(p)) for p in sys.argv[2:]],sys.argv[1])
