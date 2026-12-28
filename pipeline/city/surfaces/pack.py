"""pack: head length (uint32 LE), head JSON, then WebP pictures. a = albedo (sRGB, 4:2:0 lossy), s = normal x, normal y, roughness as three grey pictures below each other, h = height at half size"""
import sys; sys.path.insert(0,'work/surfaces/work')
import io,json,struct,numpy as np,cv2; from PIL import Image
import phget; from spec import S
R='work/surfaces/'; Z=np.load(R+'work/layers512.npz'); I=json.load(open(R+'work/info512.json'))
def srgb(c): c=np.clip(c,0,1); return np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)
def u8(x): return np.clip(np.round(x*255),0,255).astype(np.uint8)
def enc(im,q): b=io.BytesIO(); Image.fromarray(im).save(b,'WEBP',method=6,quality=q); return b.getvalue()
def dec(b): return np.array(Image.open(io.BytesIO(b)).convert('RGB'))
def back(xy): xy=xy.astype(float)/127.5-1; return np.dstack([xy,np.sqrt(np.clip(1-(xy**2).sum(2),0,1))])
def seam(x):
    x=x.reshape(x.shape[0],x.shape[1],-1).astype(float); r=[]
    for ax in(0,1): r.append(np.abs(np.take(x,0,ax)-np.take(x,-1,ax)).mean()/max(np.percentile(np.abs(np.diff(x,axis=ax)).mean(2).mean(1-ax),95),1e-3))
    return max(r)
def credit(id,src):
    k,i=src.split(':')
    if k=='ph': m=phget.M[i]; return dict(source='Poly Haven',name=m['name'],author=', '.join(m['authors']),licence='CC0-1.0',address=m['source'])
    if k=='acg': return dict(source='ambientCG',name=i,author='Lennart Demes (ambientCG)',licence='CC0-1.0',address=f'https://ambientcg.com/view?id={i}')
    return dict(source='own',name=i,author='made for this project by our own code'+(', from the leaves of ambientCG LeafSet002 (CC0)' if i=='hedge' else ''),licence='CC0-1.0',address='https://ambientcg.com/view?id=LeafSet002' if i=='hedge' else '')
LOOSE='asphalt_fresh asphalt_worn granite concrete_rough concrete_smooth plaster_fine plaster_lime plaster_stained plaster_old marble roof_gravel grass_lawn grass_dry earth gravel_path sand_dry sand_wet rock hedge metal_painted water'.split()   # no pattern: may be shifted anywhere to hide the repeat
SNAP=dict(slabs_concrete=.6,slabs_mixed=.3,pavers_promenade=.2,tiles_turquoise=.1,tiles_white=.15,zellige=.24)   # regular pattern: may be shifted by whole multiples of this
def make(size,name,qa,capA,angT,capS):
    blobs=[];mats=[];pos=0;st=[]
    for d,(id,src,*_) in zip(I,S):
        g=lambda k:Z[f'{id}|{k}'].astype(np.float32); a,n,r,h=g('a'),g('n'),g('r'),g('h')
        if size!=512: f=lambda x:cv2.resize(x,(size,size),interpolation=cv2.INTER_AREA); a,n,r,h=map(f,(a,n,r,h))
        n=n/np.linalg.norm(n,axis=2,keepdims=True); A=u8(srgb(a)); P=np.vstack([np.clip(np.round(n[...,0]*127.5+127.5),0,255),np.clip(np.round(n[...,1]*127.5+127.5),0,255),u8(r)]).astype(np.uint8)
        q=qa+(6 if id=='zellige' else 0); b=enc(A,q)
        while len(b)>capA and q>62: q-=4; b=enc(A,q)
        smooth=d['bump']<3.6 and size==512; q2=94 if smooth else 72 if size==512 else 60
        while True:   # the lowest quality that keeps the normals within the wanted angle, inside the size limit
            s=enc(np.dstack([P]*3),q2); D=dec(s)[...,1]; ang=np.degrees(np.arccos(np.clip((back(np.dstack([D[:size],D[size:2*size]]))*n).sum(2),-1,1))); 
            if ang.mean()<=(angT if not smooth else .55) or q2>=(98 if smooth else 92): break
            nx=enc(np.dstack([P]*3),q2+4)
            if len(nx)>(capS if not smooth else 130e3): break
            q2+=4
        hh=enc(np.dstack([u8(cv2.resize(h,(size//2,)*2,interpolation=cv2.INTER_AREA))]*3),72)
        off=[]; 
        for x in (b,s,hh): off.append([pos,len(x)]); blobs.append(x); pos+=len(x)
        dA=dec(b); st.append((id,len(b),q,len(s),q2,float(ang.mean()),float(np.percentile(ang,99)),len(hh),seam(A),seam(dA),seam(np.dstack([P[:size],P[size:2*size]])),seam(np.dstack([D[:size],D[size:2*size]]))))
        m={k:d[k] for k in('id','layer','kind','metres','avg','rough','metal','tint')}; m['loose']=int(id in LOOSE); m['snap']=SNAP.get(id,0); m.update(credit(id,src)); m['blobs']=off; mats.append(m)
    head=json.dumps(dict(version=1,size=size,layers=len(mats),planes='a: albedo sRGB; s: normal x, normal y (OpenGL, y up), roughness, one below the other; h: height, half size',materials=mats),separators=(',',':'),ensure_ascii=False).encode()
    head+=b' '*(-len(head)%4); open(R+f'out/{name}.pak','wb').write(struct.pack('<I',len(head))+head+b''.join(blobs))
    for t in st if size==512 else []: print('%-18s a %4.0fk q%d  s %4.0fk q%d ang %.2f/%.1f h %3.0fk  seam a %.2f>%.2f n %.2f>%.2f'%(t[0],t[1]/1e3,t[2],t[3]/1e3,t[4],t[5],t[6],t[7]/1e3,*t[8:]))
    print(name,'albedo %.2f MB, surface %.2f MB, height %.2f MB, all %.2f MB; mean angle %.2f'%(sum(t[1] for t in st)/1e6,sum(t[3] for t in st)/1e6,sum(t[7] for t in st)/1e6,(pos+len(head))/1e6,np.mean([t[5] for t in st])))
    return mats
make(128,'surfaces-small',72,1e9,3.,1e9)
m=make(512,'surfaces',84,118e3,1.7,205e3)
json.dump([{k:v for k,v in x.items() if k!='blobs'} for x in m],open(R+'out/index.json','w'),indent=1,ensure_ascii=False)
