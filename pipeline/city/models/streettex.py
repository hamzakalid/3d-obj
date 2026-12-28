"""One sheet of materials for the street things: strips that repeat to the side. All drawn here."""
import numpy as np,math,os
from PIL import Image,ImageDraw,ImageFilter
B='work/things/';rng=np.random.default_rng(3)
def noise(h,w,sy,sx,seed,oct=4):
    """soft noise, repeating sideways; sy, sx: size of the largest grain in pixels"""
    g=np.random.default_rng(seed);o=np.zeros((h,w));a=1;t=0
    for k in range(oct):
        ny,nx=max(2,int(h/sy*2**k)+1),max(2,int(round(w/sx*2**k)));v=g.random((ny+1,nx));v=np.c_[v,v[:,:1]];y=np.linspace(0,ny-1e-6,h)*.999;x=np.linspace(0,nx-1e-6,w,endpoint=False);i,j=y.astype(int),x.astype(int);fy=(y-i)[:,None];fx=(x-j)[None];fy=fy*fy*(3-2*fy);fx=fx*fx*(3-2*fx)
        o+=a*((v[i][:,j]*(1-fx)+v[i][:,j+1]*fx)*(1-fy)+(v[i+1][:,j]*(1-fx)+v[i+1][:,j+1]*fx)*fy);t+=a;a*=.55
    return o/t
W=1024;A=np.zeros((1024,1024,3))
def wood(h,c1,c2,seed,crack=.0):
    n=noise(h,W,h/7,520,seed,5);ring=.5+.5*np.sin((np.linspace(0,1,h)[:,None]*26+n*13)*2);fine=noise(h,W,3,180,seed+1,3);t=np.clip(.55*ring*.6+.55*fine+.25*(n-.5),0,1)[...,None];c=np.array(c1)*(1-t)+np.array(c2)*t
    d=noise(h,W,2.2,240,seed+2,2);c=c*(1-crack*np.clip((d-.68)*8,0,1))[...,None];return c
A[0:128]=wood(128,(112,68,38),(172,118,72),1,.35);A[128:256]=wood(128,(120,110,98),(176,166,150),5,.6)
def fabric(h,cols,n):
    x=np.arange(W);k=(x*n//W)%2;c=np.array(cols)[k][None].repeat(h,0).astype(float);w=.95+.05*np.sin(x*math.pi/1.5)[None,:,None]*np.sin(np.arange(h)*math.pi/1.5)[:,None,None];s=.90+.2*noise(h,W,40,120,17+n)[...,None];return c*w*s
A[256:320]=fabric(64,[(176,48,40),(236,228,210)],16);A[320:384]=fabric(64,[(18,96,104),(236,228,210)],16);A[384:448]=fabric(64,[(226,224,218),(226,224,218)],16)
# woven rattan
y,x=np.mgrid[0:64,0:W];c=((x//8+y//8)%2);s=np.where(c==0,np.sin((y%8+.5)/8*math.pi),np.sin((x%8+.5)/8*math.pi));A[448:512]=(np.array([186,142,88])*(.45+.55*s[...,None])*(.9+.2*noise(64,W,10,20,4)[...,None]))
# thatch: long dry leaves hanging down
im=Image.new('RGB',(W,128),(92,74,46));d=ImageDraw.Draw(im)
for i in range(4200):
    a=rng.uniform(0,W);b=rng.uniform(-30,110);l=rng.uniform(30,80);s=rng.normal(0,7);k=rng.uniform(.6,1.25);c=tuple(int(np.clip(v*k,0,255)) for v in ((172,146,98) if rng.random()<.8 else (128,108,74)))
    for o in(-W,0,W): d.line([a+o,b,a+s+o,b+l],fill=c,width=int(rng.integers(1,4)))
A[512:640]=np.asarray(im)
# limestone
n=noise(192,W,60,90,31,6);f=noise(192,W,5,5,32,3);p=np.clip((noise(192,W,9,9,33,3)-.66)*7,0,1);A[640:832]=np.array([206,192,166])*(.80+.26*n+.10*(f-.5))[...,None]*(1-.35*p)[...,None]
# fruit seen from above: 5 fields of 204 px
def fruit(kind,S=408,h=384):
    im=Image.new('RGB',(S,h),(38,26,18));r0={'orange':30,'lemon':26,'tomato':27,'aubergine':24,'date':9}[kind];base={'orange':(232,122,22),'lemon':(240,206,52),'tomato':(200,34,24),'aubergine':(62,24,66),'date':(96,46,20)}[kind];P=[]
    for ly in range(3 if kind!='date' else 5):
        for j in range(-1,int(h/(r0*1.55))+2):
            for i in range(-1,int(S/(r0*1.9))+2): P.append((ly,i*r0*1.9+(j%2)*r0+(ly%2)*r0*.9+rng.normal(0,r0*.18),j*r0*1.62+rng.normal(0,r0*.18)))
    a=np.asarray(im).astype('f4').copy();yy,xx=np.mgrid[0:h,0:S]
    for ly,x,y in P:
        if ly and rng.random()<.25: continue
        r=r0*rng.uniform(.9,1.1);an=rng.uniform(0,3.14);e={'lemon':.76,'aubergine':.5,'date':.6}.get(kind,.97);k=rng.uniform(.88,1.08);hu=rng.normal(0,.05);R=r*(1.7 if kind=='aubergine' else 1.25 if e<.8 else 1)
        x0,x1,y0,y1=[int(v) for v in(max(0,x-R-2),min(S,x+R+2),max(0,y-R-2),min(h,y+R+2))]
        if x1<=x0 or y1<=y0: continue
        X=xx[y0:y1,x0:x1]-x;Y=yy[y0:y1,x0:x1]-y;u=(X*math.cos(an)+Y*math.sin(an))/R;v=(-X*math.sin(an)+Y*math.cos(an))/(R*e);q=u*u+v*v;m=np.clip((1-q)*R*.5,0,1);z=np.sqrt(np.clip(1-q,0,1));sh=.28+.78*z;hi=np.clip(1-((X/R+.25)**2+(Y/R+.3)**2)*14,0,1)*(.30 if kind!='date' else .12)
        c=np.array(base)*np.array([1,1+hu*2,1])*k;px=np.clip(c[None,None]*sh[...,None]+hi[...,None]*200,0,255)
        if kind=='tomato': st=np.clip(1-(X**2+Y**2)/(r*.22)**2,0,1);px=px*(1-st[...,None])+np.array([70,110,40])*st[...,None]
        s=a[y0:y1,x0:x1];sha=np.clip(1.25-q*.9,0,1)[...,None]*.35;s[:]=s*(1-sha);s[:]=s*(1-m[...,None])+px*m[...,None]
    return np.asarray(Image.fromarray(a.astype('u1')).resize((204,192),Image.LANCZOS))
for i,k in enumerate(('orange','lemon','tomato','aubergine','date')): A[832:1024,i*204:i*204+204]=fruit(k)
im=Image.fromarray(np.clip(A,0,255).astype('u1'));im.save(B+'out/tex/street.webp',quality=80,method=6);im.save(B+'work/street.jpg');print('street',os.path.getsize(B+'out/tex/street.webp')//1024,'KB')
