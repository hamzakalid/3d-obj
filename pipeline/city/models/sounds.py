"""Cuts, cleans, loops and mixes the sounds of the city; what no free recording gave is made here. Writes mono mp3 and work/sounds.json."""
import numpy as np,sys,os,json,subprocess,wave
sys.path.insert(0,'work/things/src')
from sndlook import load
from fsd import D
B='work/things/';O=B+'out/sound/';os.makedirs(O,exist_ok=True);os.makedirs(B+'work/wav',exist_ok=True);R=44100;rng=np.random.default_rng(12);LIST=[]
def clip(n,a=0,b=None):
    x,r=load(B+f'dl/fsd/clips/{n}.wav');assert r==R,(n,r);x=x[int(a*R):None if b is None else int(b*R)];return x-x.mean()
def filt(x,lo=0,hi=1e9,soft=.25):
    """keeps lo..hi Hz with soft edges"""
    n=len(x);p=min(n,R//4);y=np.concatenate([x[:p][::-1],x,x[-p:][::-1]]);F=np.fft.rfft(y);f=np.fft.rfftfreq(len(y),1/R)+1e-9;g=np.ones(len(f))
    if lo: g*=1/(1+(lo/f)**(2/soft))**.5
    if hi<1e9: g*=1/(1+(f/hi)**(2/soft))**.5
    return np.fft.irfft(F*g,len(y))[p:p+n]
def loop(x,sec,xf=1.5):
    """a piece of `sec` seconds whose end runs into its start"""
    n,k=int(sec*R),int(xf*R);assert len(x)>=n+k,(len(x)/R,sec,xf);y=x[:n].copy();t=np.linspace(0,1,k);y[:k]=x[:k]*np.sin(t*np.pi/2)+x[n:n+k]*np.cos(t*np.pi/2);return y
def rms(x): return np.sqrt((x**2).mean())
def calm(x,win=.05,limit=2.5):
    """pulls down short peaks far above their surroundings"""
    k=int(win*R);n=len(x)//k+1;e=np.array([rms(x[i*k:(i+1)*k]) if len(x[i*k:(i+1)*k]) else 0 for i in range(n)]);m=np.median(e);g=np.minimum(1,limit*m/np.maximum(e,1e-9));return x*np.interp(np.arange(len(x)),(np.arange(n)+.5)*k,g)
def norm(x,db): return x/rms(x)*10**(db/20)
def noise(sec): return rng.normal(0,1,int(sec*R))
def pink(sec):
    n=int(sec*R);F=np.fft.rfft(rng.normal(0,1,n));f=np.arange(len(F))+1.;return np.fft.irfft(F/np.sqrt(f),n)
def tile(x,sec): n=int(sec*R);return np.tile(x,int(np.ceil(n/len(x))))[:n]
def fade(x,a=.004,b=.05): x=x.copy();i,j=int(a*R),int(b*R);x[:i]*=np.linspace(0,1,i);x[-j:]*=np.linspace(1,0,j)**1.5;return x
OWN=dict(author='made here (numpy)',licence='CC0-1.0',address='')
def out(id,x,src=(),looped=False,kbit=64,peak=.89,rate=32000,note=''):
    x=x/max(np.abs(x).max()/peak,1e-9) if not looped else x*min(1,peak/np.abs(x).max());pad=int(.1*R) if looped else 0;y=np.concatenate([x[-pad:],x,x[:pad]]) if looped else x
    w=B+f'work/wav/{id}.wav';h=wave.open(w,'wb');h.setnchannels(1);h.setsampwidth(2);h.setframerate(R);h.writeframes((np.clip(y,-1,1)*32767).astype('<i2').tobytes());h.close()
    subprocess.run(['ffmpeg','-v','error','-y','-i',w,'-ac','1','-ar',str(rate),'-b:a',f'{kbit}k','-map_metadata','-1',O+id+'.mp3'],check=True)
    e=dict(id=id,file=f'sound/{id}.mp3',seconds=round(len(x)/R,2),bytes=os.path.getsize(O+id+'.mp3'),loop=[.1,round(.1+len(x)/R,4)] if looped else None,rms=round(float(20*np.log10(rms(x))),1),parts=[dict(author=D[s]['uploader'],title=D[s]['title'],licence='CC0-1.0' if 'zero' in D[s]['license'] else 'CC-BY-'+D[s]['license'].split('/by/')[1].strip('/'),address=f'https://freesound.org/s/{s}/') for s in src] or [OWN])
    if note: e['note']=note
    LIST.append(e);print(f"{id:16s}{e['seconds']:6.1f} s {e['bytes']//1024:4d} KB rms {e['rms']}",'loop' if looped else '',','.join(src))
# --- places
a=norm(filt(calm(clip('337635',.6,23.2)),50,9000),-26);b=norm(filt(calm(clip('380772',2,27)),50,9000),-25)
out('city_day',loop(a,20,2)+loop(b,20,4)*.9+norm(filt(tile(loop(pink(12),10,1.5),20),40,220),-34),('337635','380772'),True)
a=norm(filt(clip('212146',.5,27),40,5000),-29);c=norm(filt(clip('275640'),2500,12000),-40);out('city_night',loop(a,20,3)+tile(loop(c,3.2,.35),20),('212146','275640'),True)
a=norm(filt(clip('98450',.1,8.7),1300,14000),-28);b=norm(filt(clip('391277',.1,9.7),1700,14000),-31);y=np.zeros(17*R);t=loop(a,8,.5);y[:8*R]+=t*np.hanning(8*R)**.3;u=loop(b,8.8,.7);y[int(8.1*R):int(8.1*R)+len(u)]+=u*np.hanning(len(u))**.3;out('park_birds',y+norm(filt(tile(loop(pink(9),8.5,.4),17),500,3000),-52),('98450','391277'),True)
a=norm(filt(clip('392647',.2,27.8),45,13000),-24);out('sea_waves',loop(a,23,4),('392647',),True)
a=norm(filt(calm(clip('387955',2.5,24)),120,14000),-24);out('fountain',loop(a,14,3),('387955',),True)
def crowd():
    m=norm(filt(calm(clip('260121',0,17),.05,3),130,3200),-26);y=loop(m,14,2.5);k=len(y);z=y+np.roll(y[::1],int(4.7*R))*.8+np.roll(y,int(9.2*R))*.7;q=norm(filt(calm(clip('333395',.8,8.0),.05,3),150,2800),-30);q=loop(q,6.2,.9);z=z+tile(np.r_[q,q*0][:7*R],14)*0+np.roll(tile(q,14)*np.hanning(k)**.25,int(2.3*R))*.8
    # voices smeared in time, so that no word can be understood
    n=int(.35*R);e=rng.normal(0,1,n)*np.exp(-np.arange(n)/(.09*R));e/=np.sqrt((e**2).sum());w=np.fft.irfft(np.fft.rfft(z)*np.fft.rfft(np.r_[e,np.zeros(k-n)]),k);return norm(z*.35+w*.8,-23)
out('market_murmur',crowd(),('260121','333395'),True,note='several murmurs laid over each other and smeared; no word can be made out by design')
a=norm(filt(clip('371719',.1,10.5),90,12000),-26);out('wind_leaves',loop(a,8.5,1.8),('371719',),True)
# --- driving
a=norm(filt(clip('332850',9.2,17.3),40,9000),-22);out('engine_idle',loop(a,6,1.2),('332850',),True,note='engine standing; play at rate 1')
a=norm(filt(clip('370320',0,6.2),40,9000),-20);out('engine_run',loop(a,5.2,.6),('370320',),True,note='about 2200 turns a minute; playbackRate = turns / 2200, from .45 to 1.9')
a=norm(filt(clip('60044',.1,6.2),90,7000),-26);t=tile(loop(pink(5.8),5,.6),5);out('tyre_roll',loop(a,5,.8)*.6+norm(filt(t,250,2200),-25)*.8,('60044',),True,note='volume by speed')
a=norm(filt(clip('54909',.1,11.6),35,8000),-21);out('bus_engine',loop(a,10,1.2),('54909',),True)
x=clip('125520',.17,1.05);out('horn',fade(filt(x,150,12000),.004,.12),('125520',),kbit=80)
t=np.arange(int(.9*R))/R;h=filt(noise(.9),900,9000)*(1-np.exp(-t*90))*np.exp(-t*4.2)+filt(noise(.9),60,260)*np.exp(-((t-.55)/.03)**2)*2.2;out('bus_door_air',fade(h),kbit=80)
x=clip('242815',.92,1.55);y=clip('242815',3.45,4.35);out('car_door_open',fade(filt(x,60),.004,.1),('242815',),kbit=80);out('car_door_close',fade(filt(y,45),.004,.2),('242815',),kbit=80)
x=clip('383595',0,1.6);out('bicycle_bell',fade(x,.001,.5),('383595',),kbit=80)
# --- people
def cut(n,lo,at,ln,g=1.):
    x=filt(clip(n),lo);i=int(at*R);k=int(ln*R);return fade(x[i:i+k],.003,.08)*g
def onsets(n,lo,gap=.22,num=8):
    x=filt(clip(n),lo);k=R//200;e=np.array([rms(x[i:i+k]) for i in range(0,len(x)-k,k)]);o=[];E=e.copy()
    while len(o)<num and E.max()>0:
        i=int(E.argmax());o.append(i*k/R);E[max(0,i-int(gap*200)):i+int(gap*200)]=0
    return sorted(o)
def pitch(x,f): return np.interp(np.arange(0,len(x)-1,f),np.arange(len(x)),x)
o=onsets('422756',60,.2,2);p=onsets('422762',60,.2,2);print('stone',o,p)
S=[cut('422756',60,max(0,o[0]-.02),.34),cut('422762',60,max(0,p[0]-.02),.34)];S+=[pitch(S[0],1.07),pitch(S[1],.93)]
for i,x in enumerate(S): out(f'step_stone_{i+1}',x*(1+0*i),('422756' if i%2==0 else '422762',),kbit=80,peak=.6,note='' if i<2 else 'pitch shifted')
o=onsets('167157',90,.40,4);print('grass',o)
for i,a in enumerate(o): out(f'step_grass_{i+1}',cut('167157',90,max(0,a-.03),.42 if i!=1 else .29),('167157',),kbit=80,peak=.6)
for i in range(4): # sand: soft grains pushed aside, heel then sole
    n=int(.42*R);t=np.arange(n)/R;g=np.zeros(n);k=2600;q=np.r_[rng.normal(.075,.026,k//3),rng.normal(.21,.045,k-k//3)];q=q[(q>0)&(q<.40)];g[(q*R).astype(int)]=rng.normal(0,1,len(q))*rng.random(len(q))**2
    x=filt(g,500,5200)*1.0;v=noise(.42)[:n]*(np.exp(-((t-.075)/.028)**2)*.7+np.exp(-((t-.215)/.055)**2));x=x/rms(x)+filt(v,280,2600)/rms(v)*1.1+filt(noise(.42)[:n],45,130)*np.exp(-((t-.07)/.022)**2)*3.0;out(f'step_sand_{i+1}',fade(pitch(x,rng.uniform(.92,1.08))),kbit=80,peak=.45,note='made here')
x=clip('263033',.95,2.6);out('door',fade(filt(x,50),.01,.35),('263033',),kbit=80)
def bell(f,sec,amp=1): t=np.arange(int(sec*R))/R;return amp*sum(a*np.sin(2*np.pi*f*m*t+p)*np.exp(-t*d) for m,a,d,p in((1,1,3.2,0),(2.0,.35,4.6,.4),(3.01,.14,7.5,1),(4.2,.05,12,2)))*(1-np.exp(-t*260))
y=np.zeros(int(1.9*R))
for s,f,a in((0,659.26,.8),(.11,987.77,.9),(.24,1318.51,.7)): b=bell(f,1.6,a);i=int(s*R);y[i:i+len(b)]+=b[:len(y)-i]
r=np.zeros_like(y);n=int(1.2*R);ir=filt(rng.normal(0,1,n)*np.exp(-np.arange(n)/(.28*R)),300,5000);ir/=np.sqrt((ir**2).sum());r=np.fft.irfft(np.fft.rfft(np.r_[y,np.zeros(n)])*np.fft.rfft(np.r_[ir,np.zeros(len(y))]),len(y)+n)[:len(y)];out('chime_found',fade(y+r*.16,.001,.35),kbit=80,peak=.7,rate=44100,note='E5, B5, E6 rising')
json.dump(LIST,open(B+'work/sounds.json','w'),indent=1,ensure_ascii=False);print(len(LIST),'sounds',sum(e['bytes'] for e in LIST)//1024,'KB')
