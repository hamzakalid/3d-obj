"""A small reader of .glb files: nodes with world matrices, primitives as numpy arrays, images as bytes."""
import json,struct,numpy as np
CT={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class Glb:
    def __init__(s,path):
        d=open(path,'rb').read(); assert d[:4]==b'glTF'
        at=12; s.bin=b''
        while at<len(d):
            n,t=struct.unpack('<II',d[at:at+8]); c=d[at+8:at+8+n]; at+=8+n
            if t==0x4E4F534A: s.j=json.loads(c)
            elif t==0x004E4942: s.bin=c
    def view(s,i):
        v=s.j['bufferViews'][i]; o=v.get('byteOffset',0); return s.bin[o:o+v['byteLength']],v.get('byteStride')
    def acc(s,i):
        a=s.j['accessors'][i]; raw,st=s.view(a['bufferView']); dt=np.dtype(CT[a['componentType']]); n=NC[a['type']]; o=a.get('byteOffset',0)
        if st and st!=dt.itemsize*n:
            x=np.stack([np.frombuffer(raw,dt,n,o+k*st) for k in range(a['count'])])
        else: x=np.frombuffer(raw,dt,a['count']*n,o).reshape(-1,n)
        if a.get('normalized'): x=x/np.iinfo(dt).max
        return x.astype(np.float64) if dt.kind=='f' or a.get('normalized') else x
    def image(s,i):
        im=s.j['images'][i]; return s.view(im['bufferView'])[0],im.get('mimeType')
    def tex(s,i): return s.j['textures'][i].get('source')
    def walk(s):
        """yields (names path, mesh name, primitive dict with world-space P,N,T,F, material index)"""
        def mat(n):
            if 'matrix' in n: return np.array(n['matrix'],float).reshape(4,4).T
            M=np.eye(4); 
            if 'rotation' in n:
                x,y,z,w=n['rotation']; M[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]
            if 'scale' in n: M[:3,:3]*=np.array(n['scale'])
            M[:3,3]=n.get('translation',[0,0,0]); return M
        out=[]
        def go(i,M,path):
            n=s.j['nodes'][i]; W=M@mat(n); path=path+[n.get('name','')]
            if 'mesh' in n:
                for p in s.j['meshes'][n['mesh']]['primitives']:
                    if p.get('mode',4)!=4: continue
                    A=p['attributes']; P=s.acc(A['POSITION']); P=P@W[:3,:3].T+W[:3,3]
                    R=np.linalg.inv(W[:3,:3]).T; N=s.acc(A['NORMAL'])@R.T if 'NORMAL' in A else None
                    if N is not None: N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
                    F=s.acc(p['indices']).reshape(-1,3).astype(int) if 'indices' in p else np.arange(len(P)).reshape(-1,3)
                    if np.linalg.det(W[:3,:3])<0: F=F[:,::-1]
                    out.append(dict(path=path,mesh=s.j['meshes'][n['mesh']].get('name'),P=P,N=N,T=s.acc(A['TEXCOORD_0']) if 'TEXCOORD_0' in A else None,F=F,mat=p.get('material'),W=W))
            for c in n.get('children',[]): go(c,W,path)
        for r in s.j['scenes'][s.j.get('scene',0)]['nodes']: go(r,np.eye(4),[])
        return out
