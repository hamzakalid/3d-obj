"""Leaf pictures: sprigs from ez-tree (MIT), the rest drawn here. Two atlases of 1024 px and small tiling barks."""
import numpy as np,math,os
from PIL import Image,ImageDraw,ImageFilter
B='work/things/';L=B+'dl/ez/package/src/lib/assets/'
rng=np.random.default_rng(7)
def bleed(im,n=12):
    """colour of the leaves spread into the empty part, so that no dark or white rim shows"""
    a=np.asarray(im).astype('f4');rgb=a[...,:3]*(a[...,3:]/255);w=a[...,3:]/255;R,W=rgb.copy(),w.copy()
    base=rgb.sum((0,1))/max(w.sum(),1);s=1
    for _ in range(n):
        k=Image.fromarray(np.clip(np.c_[R.reshape(-1,3),(W*255).reshape(-1,1)],0,255).reshape(*R.shape[:2],4).astype('u1')).filter(ImageFilter.BoxBlur(s));k=np.asarray(k).astype('f4');m=W[...,0]<.02;R[m]=k[...,:3][m];W[m]=k[...,3:][m]/255;s=min(s*2,32)
    out=np.where(W>.004,R/np.maximum(W,.004),base);return Image.fromarray(np.concatenate([np.clip(out,0,255),a[...,3:]],-1).astype('u1'))
def sprig(name,size,hsv=None,flip=False):
    im=Image.open(L+f'leaves/{name}_color.png').convert('RGBA');bb=im.getchannel('A').point(lambda v:255*(v>40)).getbbox();im=im.crop(bb);ratio=im.width/im.height;im=im.resize((size,size),Image.LANCZOS)
    if hsv:
        a=im.getchannel('A');h=np.asarray(im.convert('RGB').convert('HSV')).astype('f4');h[...,0]=(h[...,0]*hsv[0]+hsv[1])%256;h[...,1]=np.clip(h[...,1]*hsv[2],0,255);h[...,2]=np.clip(h[...,2]*hsv[3],0,255);im=Image.fromarray(h.astype('u1'),'HSV').convert('RGB');im.putalpha(a)
    return im,ratio
def leaf(d,x,y,ang,ln,wd,col,shape='lance',vein=True,shade=.8):
    """one leaf from its stalk at x,y; the left half a little darker, a light midrib"""
    n=14;t=np.linspace(0,1,n);w={'lance':np.sin(np.pi*t**.8)**.9,'oval':np.sin(np.pi*t**.75)**.7,'round':np.sin(np.pi*t**.6)**.55}[shape]*wd/2
    c,s=math.cos(ang),math.sin(ang);bend=np.sin(t*np.pi)*ln*.04*rng.choice([-1,1]);P=lambda k:[(x+c*ln*u-s*(k*v+b),y+s*ln*u+c*(k*v+b)) for u,v,b in zip(t,w,bend)]
    mid=P(0);a=tuple(int(v) for v in col);b=tuple(int(v*shade) for v in col)
    d.polygon(P(1)+mid[::-1],fill=a+(255,));d.polygon(P(-1)+mid[::-1],fill=b+(255,))
    if vein: d.line(mid,fill=tuple(int(min(255,v*1.25+18)) for v in col)+(255,),width=max(1,int(wd*.05)))
def var(c,k=.12): return np.clip(np.array(c)*(1+rng.normal(0,k))+rng.normal(0,4,3),0,255)
def olive(S=1024):
    im=Image.new('RGBA',(S,S),(0,0,0,0));d=ImageDraw.Draw(im)
    def twig(x,y,a,ln,k):
        n=int(ln/26);px,py=x,y
        for i in range(n):
            a+=rng.normal(0,.05);nx,ny=px+math.cos(a)*26,py+math.sin(a)*26;d.line([px,py,nx,ny],fill=(112,104,84,255),width=max(3,int(9-6*i/n)));px,py=nx,ny
            for sd in(-1,1): leaf(d,px,py,a+sd*rng.uniform(.55,1.0),rng.uniform(88,128)*(1-.3*i/n),rng.uniform(17,24),var((122,134,92) if rng.random()<.65 else (158,166,138)),shade=.84)
            if k and i in(4,9,14,19): twig(px,py,a+rng.choice([-1,1])*rng.uniform(.6,.9),ln*.42,0)
        leaf(d,px,py,a,110,20,var((130,142,100)))
    twig(S/2,S-6,-math.pi/2,S*.86,1);bb=im.getbbox();im=im.crop(bb);return im.resize((512,512),Image.LANCZOS),im.width/im.height
def frond(w=2048,h=512):
    """half a metre wide strip of a date palm leaf: the rib along the middle, leaflets to both sides, tip to the right"""
    im=Image.new('RGBA',(w,h),(0,0,0,0));d=ImageDraw.Draw(im);m=h/2
    N=92
    for i in range(N):
        u=.06+.94*i/N;x=u*w*.95
        for sd in(-1,1):
            ln=h*.62*min(1,(u-.02)*5)**.6*(1-.62*max(0,u-.55)/.45)*rng.uniform(.88,1.05);a=sd*(1.02-.55*u+rng.normal(0,.06));c=var((104,122,62) if rng.random()<.8 else (138,146,82),.10);leaf(d,x,m+sd*2,a,ln,h*.034,c,shade=.72,vein=False)
    d.polygon([(0,m-15),(w*.97,m-2),(w*.97,m+2),(0,m+15)],fill=(150,142,86,255));d.line([(0,m),(w*.97,m)],fill=(184,172,112,255),width=5)
    return im.resize((1024,256),Image.LANCZOS)
def cypress(S=768):
    im=Image.new('RGBA',(S,S),(0,0,0,0));d=ImageDraw.Draw(im)
    def spray(x,y,a,ln,k):
        n=max(3,int(ln/11))
        for i in range(n):
            x2,y2=x+math.cos(a)*11,y+math.sin(a)*11;c=tuple(int(v) for v in var((48,72,38),.18));r=max(4.5,11*(1-.55*i/n));d.line([x,y,x2,y2],fill=c+(255,),width=int(r));d.ellipse([x2-r*.75,y2-r*.75,x2+r*.75,y2+r*.75],fill=tuple(int(v*1.12) for v in c)+(255,));x,y=x2,y2;a+=rng.normal(0,.07)
            if k and i%2==0 and i<n-1: spray(x,y,a+rng.choice([-1,1])*rng.uniform(.45,.8),ln*.44*(1-i/n*.5),k-1)
    for j in range(5): spray(S/2+rng.normal(0,18),S-10,-math.pi/2+(j-2)*.17,S*.80*(1-.08*abs(j-2)),2)
    bb=im.getbbox();im=im.crop(bb);return im.resize((256,512),Image.LANCZOS),im.width/im.height
def grass(w=1024,h=1024,tall=1.0,dry=.15,seeds=False):
    im=Image.new('RGBA',(w,h),(0,0,0,0));d=ImageDraw.Draw(im)
    for i in range(130):
        x=w/2+rng.normal(0,w*.13);ln=h*rng.uniform(.35,.95)*tall;a=-math.pi/2+(x-w/2)/w*1.4+rng.normal(0,.16);c=var((150,146,84) if rng.random()<dry else (86,118,46),.16);k=9;p=[];wd=rng.uniform(7,13);q=[]
        for j in range(k):
            t=j/(k-1);r=wd*(1-t)**.7;p.append((x-r/2*1,h-2-0)) if j==0 else None;a+=rng.normal(0,.02)+(a+math.pi/2)*.09;x0=x if j==0 else x0+math.cos(a)*ln/k;y0=h-2 if j==0 else y0+math.sin(a)*ln/k;q.append((x0,y0,r))
        L1=[(x-r/2,y) for x,y,r in q];R1=[(x+r/2,y) for x,y,r in q];d.polygon(L1+R1[::-1],fill=tuple(int(v) for v in c)+(255,));d.line([(x,y) for x,y,r in q],fill=tuple(int(v*.78) for v in c)+(255,),width=2)
        if seeds and rng.random()<.18:
            x,y,_=q[-1]
            for s in range(9): X=x+rng.normal(0,5);d.ellipse([X-4,y+s*9-8,X+4,y+s*9+3],fill=(176,156,98,255))
    return im
def bloom(kind,S=512):
    im=Image.new('RGBA',(S,S),(0,0,0,0));d=ImageDraw.Draw(im)
    if kind=='bougain': # a flowering branch: papery bracts and leaves
        def tw(x,y,a,ln,k):
            n=int(ln/20)
            for i in range(n):
                a+=rng.normal(0,.09);x+=math.cos(a)*20;y+=math.sin(a)*20;d.ellipse([x-3,y-3,x+3,y+3],fill=(96,80,60,255));o=rng.uniform(0,6.3)
                if rng.random()<.35: leaf(d,x,y,a+rng.choice([-1,1])*rng.uniform(.6,1.3),60,34,var((74,104,48)),'oval')
                else:
                    c=var((196,36,112),.10)
                    for j in range(3): leaf(d,x,y,o+j*2.09+rng.normal(0,.2),rng.uniform(34,46),rng.uniform(30,38),c*rng.uniform(.86,1.1),'round',shade=.86)
                    d.ellipse([x-3,y-3,x+3,y+3],fill=(250,240,200,255))
                if k and i%3==1: tw(x,y,a+rng.choice([-1,1])*.8,ln*.45,0)
        for j in(-1,0,1): tw(S/2,S-4,-math.pi/2+j*.42,S*.86,1)
    elif kind=='lavender':
        for i in range(34):
            x=S/2+rng.normal(0,S*.09);a=-math.pi/2+(x-S/2)/S*2.2+rng.normal(0,.05);ln=S*rng.uniform(.6,.92);x2,y2=x+math.cos(a)*ln,S+math.sin(a)*ln;d.line([x,S,x2,y2],fill=tuple(int(v) for v in var((112,128,86)))+(255,),width=4)
            for t in np.linspace(.70,1,11):
                X,Y=x+math.cos(a)*ln*t,S+math.sin(a)*ln*t
                for s in(-1,1): r=rng.uniform(5,8)*(1.15-.5*(t-.7)/.3);X2=X+s*r*.8;d.ellipse([X2-r,Y-r,X2+r,Y+r*.8],fill=tuple(int(v) for v in var((118,92,168),.14))+(255,))
        for i in range(46): x=S/2+rng.normal(0,S*.11);leaf(d,x,S-2,-math.pi/2+(x-S/2)/S*2.6+rng.normal(0,.15),rng.uniform(90,210),9,var((122,136,98)))
    elif kind=='daisy':
        for i in range(24): x=S/2+rng.normal(0,S*.15);leaf(d,x,S-2,-math.pi/2+(x-S/2)/S*2.2+rng.normal(0,.2),rng.uniform(120,240),26,var((78,108,50)),'lance')
        for i in range(17):
            x=S/2+rng.normal(0,S*.05);X=S*rng.uniform(.1,.9);Y=S*rng.uniform(.08,.50);d.line([x,S,(x+X)/2+(X-x)*.2,(S+Y)/2,X,Y],fill=(92,120,60,255),width=4,joint='curve');k=[(248,246,238),(246,204,58),(232,120,60)][i%3];sq=rng.uniform(.55,.95);o=rng.uniform(0,1);r=rng.uniform(30,42)
            for j in range(13): t=o+j*2*math.pi/13;px,py=X+math.cos(t)*r,Y+math.sin(t)*r*sq;d.line([X,Y,px,py],fill=tuple(int(v) for v in np.clip(np.array(k)*rng.uniform(.86,1.02),0,255))+(255,),width=11);d.ellipse([px-5.5,py-5.5,px+5.5,py+5.5],fill=k+(255,))
            d.ellipse([X-11,Y-9,X+11,Y+9],fill=(206,146,30,255))
    return im
A=Image.new('RGBA',(1024,1024));R={}
def put(im,x,y,name,ratio): A.paste(bleed(im),(x,y));R[name]=[x/1024,y/1024,(x+im.width)/1024,(y+im.height)/1024,round(ratio,3)]
im,r=sprig('aspen',512,(0.55,46,.72,.62));put(im,0,0,'lime',r)
im,r=sprig('oak',512,(1,2,.86,.80));put(im,512,0,'oak',r)
im,r=sprig('ash',512,(1,-4,.74,.88));put(im,0,512,'ash',r)
im,r=olive();put(im,512,512,'olive',r)
A.save(B+'out/tex/leaves.webp',quality=80,method=6,exact=True);A.save(B+'work/leaves.png')
A=Image.new('RGBA',(1024,1024))
put(frond(),0,0,'frond',4.0)
im,r=sprig('pine',512,(1,-6,.80,.86));put(im,0,256,'pine',r)
im,r=cypress();put(im,512,256,'cypress',r)
put(grass().resize((256,256),Image.LANCZOS),768,256,'grass',1.0);put(grass(tall=1.0,dry=.55,seeds=True).resize((256,256),Image.LANCZOS),768,512,'drygrass',1.0)
put(bloom('bougain').resize((256,256),Image.LANCZOS),0,768,'bougain',1.0);put(bloom('lavender').resize((256,256),Image.LANCZOS),256,768,'lavender',1.0);put(bloom('daisy').resize((256,256),Image.LANCZOS),512,768,'daisy',1.0)
A.save(B+'out/tex/leaves2.webp',quality=80,method=6,exact=True);A.save(B+'work/leaves2.png')
import json;json.dump(R,open(B+'work/leaves.json','w'))
# barks: 512 px, tiling; colours calmed
def bark(src,name,mul,sat,n=True):
    im=Image.open(L+f'bark/{src}_color_1k.jpg').convert('RGB').resize((512,512),Image.LANCZOS);h=np.asarray(im).astype('f4');g=h.mean(-1,keepdims=True);h=(g+(h-g)*sat)*np.array(mul);Image.fromarray(np.clip(h,0,255).astype('u1')).save(B+f'out/tex/{name}.webp',quality=70,method=6)
    if n: Image.open(L+f'bark/{src}_normal_1k.jpg').convert('RGB').resize((512,512),Image.LANCZOS).save(B+f'out/tex/{name}_n.webp',quality=72,method=6)
bark('willow','bark',(1.0,.98,.94),.7);bark('oak','bark_pine',(1.22,1.02,.90),.85)
# palm trunk: rings of old leaf bases in a diamond pattern, drawn
S=512;im=Image.new('RGB',(S,S),(70,58,46));d=ImageDraw.Draw(im);rows=8;cols=5
for j in range(rows*2+3,-3,-1): # old leaf bases: broad scales with a cut, lighter upper edge, each over the one above it
    y=j*S/rows/2
    for i in range(-1,cols+1):
        x=(i+(j%2)*.5)*S/cols;w=S/cols*.53;hh=S/rows*1.15;c=np.array((132,112,88))*(1+.07*math.sin((i%cols)*5.1+(j%(rows*2))*3.7))
        for k in range(12):
            t=k/11;q=c*(1.12-.62*t);p=[(-1,-.10),(-.72,-.44),(0,-.56),(.72,-.44),(1,-.10),(.55,.30),(0,.52),(-.55,.30)];d.polygon([(x+px*w*(1-.55*t),y+py*hh*(1-.5*t)+t*hh*.16) for px,py in p],fill=tuple(int(v) for v in q))
        d.line([(x-.72*w,y-.44*hh),(x,y-.56*hh),(x+.72*w,y-.44*hh)],fill=(168,148,118),width=3)
a=np.asarray(im.filter(ImageFilter.GaussianBlur(1.1))).astype('f4')+rng.normal(0,9,(S,S,1))+np.repeat(rng.normal(0,9,(S//4,S,1)),4,0);Image.fromarray(np.clip(a,0,255).astype('u1')).save(B+'out/tex/bark_palm.webp',quality=72,method=6)
for f in sorted(os.listdir(B+'out/tex')): print(f,os.path.getsize(B+'out/tex/'+f)//1024,'KB')
W=Image.new('RGB',(1024*2+512,1024),(110,130,170))
for i,k in enumerate(('leaves','leaves2')): m=Image.open(B+f'work/{k}.png');W.paste(m,(1024*i,0),m)
for i,k in enumerate(('bark_palm','bark')): W.paste(Image.open(B+f'out/tex/{k}.webp'),(2048,512*i))
W.save(B+'work/leaves_v.jpg')
