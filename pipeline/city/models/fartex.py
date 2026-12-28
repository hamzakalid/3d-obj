import numpy as np,sys
from PIL import Image
sys.path.insert(0,'work/things/src')
B='work/things/'
FAR=['street_lime','park_oak','olive','umbrella_pine','cypress','date_palm']
A=np.zeros((1024,1024,4),'f4');W,H=256,1024/3
for i,id in enumerate(FAR):
    for v in(0,1):
        k,w=[np.asarray(Image.open(B+f'work/far/{id}_{v}_{b}.png').convert('RGB')).astype('f4') for b in(0,1)];a=np.clip(255-(w-k).mean(-1),0,255);c=(i*2+v)%4;r=(i*2+v)//4;y0,y1=round(r*H),round((r+1)*H)
        m=np.concatenate([k,a[...,None]],-1);m=np.stack([np.asarray(Image.fromarray(m[...,j]).resize((W,y1-y0),Image.LANCZOS)) for j in range(4)],-1);al=np.clip(m[...,3:],0,255);rgb=np.where(al>3,m[...,:3]/np.maximum(al/255,.012),0);w8=(al>90);mean=(rgb*w8).sum((0,1))/max(w8.sum(),1)
        # spread the colour of the leaves into the gaps
        R=np.where(al>90,rgb,0);Q=(al>90).astype('f4')
        for s in(1,2,4,8,16,32,64):
            q=Q.copy();n=R*Q
            for ax in(0,1):
                q=q+np.roll(q,s,ax)+np.roll(q,-s,ax);n=n+np.roll(n,s,ax)+np.roll(n,-s,ax)
            R=np.where(Q>0,R,np.where(q>0,n/np.maximum(q,1e-6),0));Q=np.maximum(Q,(q>0))
        R=np.where(Q>0,R,mean);al=np.clip((al-40)*1.35,0,255);A[y0:y1,c*W:(c+1)*W]=np.concatenate([np.clip(R,0,255),al],-1)
im=Image.fromarray(A.astype('u1'));im.save(B+'out/tex/trees_far.webp',quality=82,method=6,exact=True);bg=Image.new('RGB',im.size,(120,140,170));bg.paste(im,(0,0),im);bg.save(B+'work/trees_far.jpg')
import os;print('trees_far',os.path.getsize(B+'out/tex/trees_far.webp'))
