"""draws layers as they come out of the finished file, 2 x 2, lit, with the seam in the middle of the crop"""
import io,json,struct,sys,numpy as np; from PIL import Image,ImageDraw
R='work/surfaces/'; b=open(R+'out/surfaces.pak','rb').read(); n,=struct.unpack('<I',b[:4]); H=json.loads(b[4:4+n]); L=np.array([-.6,.5,.62]); L/=np.linalg.norm(L); o=[]
for m in H['materials']:
    g=lambda k:np.array(Image.open(io.BytesIO(b[4+n+m['blobs'][k][0]:4+n+sum(m['blobs'][k])])).convert('RGB')).astype(float)
    a=((g(0)/255)**2.2); s=g(1)[...,1]; h=g(2); assert a.shape==(512,512,3) and s.shape==(1536,512) and h.shape[0]==256
    if m['id'] not in sys.argv[1:]: continue
    xy=np.dstack([s[:512],s[512:1024]])/127.5-1; N=np.dstack([xy,np.sqrt(np.clip(1-(xy**2).sum(2),.01,1))]); c=np.roll(np.clip((a*np.clip(N@L,0,1)[...,None]*1.5)**(1/2.2),0,1),(256,256),(0,1))[96:416,96:416]
    im=Image.fromarray((c*255).astype(np.uint8)).resize((480,480),Image.LANCZOS); ImageDraw.Draw(im).text((5,4),m['id'],fill=(255,0,0)); o.append(np.array(im))
print(len(H['materials']),'layers read, all of the right size'); w=4
while len(o)%w: o.append(o[0]*0)
Image.fromarray(np.vstack([np.hstack(o[i:i+w]) for i in range(0,len(o),w)])).save(R+'work/fromfile.jpg',quality=92)
