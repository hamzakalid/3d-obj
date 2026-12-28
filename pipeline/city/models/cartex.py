"""Textures of the vehicles: the paint of the pack is made grey so that it can be tinted, and freed of its painted-in light; lamps, wheels and signs."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from carlib import *; import glob
from PIL import Image,ImageFilter
def raw(p,i): return Image.open(glob.glob(B+f'work/{p}/{i}.*')[0]).convert('RGB')
def blur(a,s):
    r=int(s*2.5);k=np.exp(-np.arange(-r,r+1)**2/2/s/s);k/=k.sum()
    for x in(0,1): a=np.apply_along_axis(lambda v:np.convolve(np.pad(v,r,mode='edge'),k,'valid'),x,a)
    return a
os.makedirs(B+'out/tex',exist_ok=True)
CARS={'compact':('p1','Compact Body'),'hatchback':('p1','Hatchback Body'),'saloon':('p1','Sedan Body'),'minivan':('p1','minivan body'),'suv':('p1','SUV Body'),'van':('p2','postvan'),'bus':('p2','citybus')}
if __name__=='__main__':
    for id,(p,n) in CARS.items():
        g,A=car(p,n);q=[q for q in A if not q['wheel']][0];m=g.j['materials'][q['mat']]['pbrMetallicRoughness']
        c=np.asarray(raw(p,g.tex(m['baseColorTexture']['index']))).astype('f4')/255;r=np.asarray(raw(p,g.tex(m['metallicRoughnessTexture']['index']))).astype('f4')/255
        np.save(B+f'work/{id}_mr.npy',(r*255).astype('u1'));np.save(B+f'work/{id}_col.npy',(c*255).astype('u1'))
        paint=(r[...,1]<.16)&(r[...,2]<.3);V=c.max(-1);out=c.copy()
        if id=='bus':
            blue=paint&(c[...,2]>c[...,0]*1.5)&(c[...,2]>.2);L=np.clip(V/.66,0,1.15);out[paint]=(np.clip(.86*L,0,1)[...,None]*[1,1,.985])[paint];out[blue]=np.clip(V/.55,0,1)[blue][:,None]*[.03,.36,.40]
        elif id=='van':
            yel=paint&(c[...,0]>.5)&(c[...,2]<.45);white=paint&(c.min(-1)>.6);L=np.clip(V/.45,.0,1.1);out[paint]=(np.clip(.88*L,0,1)[...,None]*[1,1,.985])[paint];out[yel]=np.clip(V/1.,0,1)[yel][:,None]*[.02,.40,.42];out[white]=c[white]*.9
        else:
            M=paint.astype('f4')
            if id=='suv': V=V*1.0
            ref=np.median(V[paint&(V>np.percentile(V[paint],30))]);b=blur(V*M,28)/np.maximum(blur(M,28),1e-3);b=np.maximum(b,ref*.12)
            L=V/b; L=np.where(L>1,1+(L-1)*.35,L);L=np.where(L>.62,1+(L-1)*.45,L) if id=='suv' else L; out[paint]=np.clip(.86*L,0,1)[paint][:,None]*1.0
        # dark plastics of the pack are nearly black: lift them a little so that they show form
        dark=~paint&(r[...,2]<.7);out[dark]=np.clip(out[dark]*1.15+.012,0,1)
        if id=='saloon': out[638:660,968:990]=out[612:634,968:990] # a small round mark on the boot lid
        im=Image.fromarray((out*255+.5).astype('u1'));im.save(B+f'work/{id}_body.png');im.save(B+f'out/tex/veh_{id}.webp',quality=82,method=6);print(id,paint.mean().round(2),os.path.getsize(B+f'out/tex/veh_{id}.webp'))
    # lamps (two layouts), five wheels, rest free: 2048 x 1024 in cells of 512
    W=Image.new('RGB',(2048,1024));cells={}
    def put(k,im,name): W.paste(im.convert('RGB').resize((512,512),Image.LANCZOS),(k%4*512,k//4*512));cells[name]=k
    put(0,raw('p1',6),'lamps1');put(1,raw('p2',4),'lamps2')
    mr={}
    for k,(name,w,mat) in enumerate((('wheel_compact','Wheel_C_',1),('wheel_hatchback','Wheel_B_',12),('wheel_saloon','Wheel_A_',28),('wheel_minivan','Wheel_D_',13),('wheel_suv','Wheel_E_',21))):
        m=pack('p1').j['materials'][mat]['pbrMetallicRoughness'];c=raw('p1',pack('p1').tex(m['baseColorTexture']['index']));a=np.asarray(c).astype('f4')/255;a=np.clip(a*1.25+.018,0,1);put(2+k,Image.fromarray((a*255).astype('u1')),name)
        np.save(B+f'work/{name}_mr.npy',np.asarray(raw('p1',pack('p1').tex(m['metallicRoughnessTexture']['index']))))
    W.save(B+'out/tex/veh_parts.webp',quality=82,method=6);W.save(B+'work/veh_parts.png');print('parts',os.path.getsize(B+'out/tex/veh_parts.webp'))
    D=Image.open(B+'work/decals.png');D.save(B+'out/tex/signs.webp',quality=88,method=6,exact=False);print('signs',os.path.getsize(B+'out/tex/signs.webp'))
    np.save(B+'work/lamps1.npy',np.asarray(raw('p1',6)));np.save(B+'work/lamps2.npy',np.asarray(raw('p2',4)))
