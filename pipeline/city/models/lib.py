"""Meshes by material slot, primitives, ambient occlusion, levels of detail and the .pak writer for the things of the city.
Metres, y up, forward +z. Runs in Blender's Python (numpy, bpy, mathutils)."""
import bpy,sys,json,math
from pathlib import Path
import numpy as np
sys.path.insert(0,'/home/user/3d-obj/pipeline')
sys.dont_write_bytecode=True
from pak import write_pak
HERE=Path(__file__).resolve().parent.parent; OUT=HERE/'out'

# slot: roughness, metalness, paint (tinted by the game), light group (0 none, 1 front, 2 back and brake, 3 indicator, 4 reverse, 5 sign or lamp), base colour (linear-looking sRGB), texture, look
S=lambda rough,metal=0,color=(1,1,1),tex=None,paint=0,emit=0,**k: dict(rough=rough,metal=metal,color=color,tex=tex,paint=paint,emit=emit,**k)
SLOTS={}
def slot(name,*a,**k): SLOTS[name]=S(*a,**k)

class Mesh:
    def __init__(s): s.P=[];s.N=[];s.T=[];s.C=[];s.W=[];s.F=[];s.G=[];s.n=0
    def add(s,P,F,slot,N=None,T=None,C=None,W=None,smooth=None):
        """P n x 3, F m x 3; without N: normals from faces, smooth below `smooth` degrees (None: flat)."""
        P=np.asarray(P,float).reshape(-1,3);F=np.asarray(F,int).reshape(-1,3)
        if T is None: T=np.zeros((len(P),2))
        T=np.asarray(T,float)
        if N is None:
            fn=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); ar=np.linalg.norm(fn,axis=1); keep=ar>1e-14; F,fn,ar=F[keep],fn[keep],ar[keep]; u=fn/ar[:,None]
            c=F.ravel(); P0=P
            if smooth is None: N=np.repeat(u,3,0)
            else:
                key=np.round(P0*2e4).astype(np.int64); _,w=np.unique(key,axis=0,return_inverse=True); w=w.ravel()[c]
                fi=np.repeat(np.arange(len(F)),3); order=np.argsort(w,kind='stable'); N=np.zeros((len(c),3)); cs=math.cos(math.radians(smooth))
                st=np.flatnonzero(np.r_[True,np.diff(w[order])>0]); en=np.r_[st[1:],len(order)]
                for a,b in zip(st,en):
                    q=order[a:b]; f=fi[q]; d=u[f]@u[f].T; N[q]=(d>=cs)@fn[f]
                N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
            P,T=P0[c],T[c]; C=None if C is None else np.broadcast_to(np.asarray(C,float),(len(P0),3))[c]; W=None if W is None else np.broadcast_to(np.asarray(W,float),(len(P0),))[c]
            F=np.arange(len(P)).reshape(-1,3)
        n=len(P); s.P.append(P); s.N.append(np.asarray(N,float)); s.T.append(T)
        s.C.append(np.broadcast_to(np.asarray((1,1,1) if C is None else C,float),(n,3)).copy()); s.W.append(np.broadcast_to(np.asarray(0 if W is None else W,float),(n,)).copy())
        s.F.append(F+s.n); s.G+= [slot]*len(F); s.n+=n; return s
    def get(s):
        if not s.F: return dict(P=np.zeros((0,3)),N=np.zeros((0,3)),T=np.zeros((0,2)),C=np.zeros((0,3)),W=np.zeros(0),F=np.zeros((0,3),int),G=np.array([],object))
        return dict(P=np.concatenate(s.P),N=np.concatenate(s.N),T=np.concatenate(s.T),C=np.concatenate(s.C),W=np.concatenate(s.W),F=np.concatenate(s.F),G=np.array(s.G,object))
    def join(s,o,M=None,t=(0,0,0),W=None,C=None):
        """Adds another Mesh or dict, turned by M and moved by t."""
        d=o.get() if isinstance(o,Mesh) else o; M=np.eye(3) if M is None else np.asarray(M,float)
        P=d['P']@M.T+np.asarray(t,float); N=d['N']@np.linalg.inv(M); N=N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12); F=d['F']
        if np.linalg.det(M)<0: F=F[:,::-1]
        s.P.append(P);s.N.append(N);s.T.append(d['T']);s.C.append(d['C'].copy() if C is None else d['C']*np.asarray(C));s.W.append(d['W'].copy() if W is None else np.full(len(P),W));s.F.append(F+s.n);s.G+=list(d['G']);s.n+=len(P);return s

def rot(ax,deg):
    a=math.radians(deg);c,s=math.cos(a),math.sin(a)
    return np.array({'x':[[1,0,0],[0,c,-s],[0,s,c]],'y':[[c,0,s],[0,1,0],[-s,0,c]],'z':[[c,-s,0],[s,c,0],[0,0,1]]}[ax])
def boxmap(P,F,scale=1.0):
    """uv from the main direction of each face (unshared vertices): returns P,F,T."""
    n=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);k=np.abs(n).argmax(1);Q=P[F.ravel()];kk=np.repeat(k,3)
    T=np.where((kk==0)[:,None],Q[:,[2,1]],np.where((kk==1)[:,None],Q[:,[0,2]],Q[:,[0,1]]))*scale
    return Q,np.arange(len(Q)).reshape(-1,3),T

def box(m,slot,size,at=(0,0,0),bevel=.01,M=None,C=None,uv=1.0,W=None,turn=False):
    """A box with chamfered, smoothly shaded edges (44 triangles; 12 without a bevel). at is its centre."""
    h=np.array(size,float)/2; b=min(bevel,h.min()*.9)
    if b<=0:
        c=np.array([[x,y,z] for x in(-1,1) for y in(-1,1) for z in(-1,1)],float)*h
        F=[[0,1,3],[0,3,2],[4,6,7],[4,7,5],[0,4,5],[0,5,1],[2,3,7],[2,7,6],[0,2,6],[0,6,4],[1,5,7],[1,7,3]]
        P,F,T=boxmap(c,np.array(F),uv); sm=None
        if turn: T=T[:,::-1]
        P=P@(np.eye(3) if M is None else M).T+at; return m.add(P,F,slot,T=T,C=C,W=W)
    V=[];N=[];ix={}
    for a in range(3):
        for s in(-1,1):
            for u in(-1,1):
                for v in(-1,1):
                    p=np.zeros(3);p[a]=s*h[a];p[(a+1)%3]=u*(h[(a+1)%3]-b);p[(a+2)%3]=v*(h[(a+2)%3]-b);n=np.zeros(3);n[a]=s;ix[a,s,u,v]=len(V);V.append(p);N.append(n)
    F=[]
    def quad(a,b,c,d):
        n=np.cross(np.subtract(V[b],V[a]),np.subtract(V[c],V[a]));o=np.add(V[a],V[c])
        q=[(a,b,c),(a,c,d)] if n@o>0 else [(a,c,b),(a,d,c)]; F.extend(q)
    for a in range(3):
        for s in(-1,1): quad(ix[a,s,-1,-1],ix[a,s,1,-1],ix[a,s,1,1],ix[a,s,-1,1])
        b1=(a+1)%3 # edge between faces a and b1, running along the third axis
        for s in(-1,1):
            for t in(-1,1): # face a: (u along b1, v along c); face b1: (u along c, v along a)
                quad(ix[a,s,t,-1],ix[a,s,t,1],ix[b1,t,1,s],ix[b1,t,-1,s])
    for x in(-1,1):
        for y in(-1,1):
            for z in(-1,1):
                t=[ix[0,x,y,z],ix[1,y,z,x],ix[2,z,x,y]];n=np.cross(np.subtract(V[t[1]],V[t[0]]),np.subtract(V[t[2]],V[t[0]]))
                F.append(t if n@np.array([x,y,z])>0 else t[::-1])
    P=np.array(V);N=np.array(N);F=np.array(F); k=np.abs(N).argmax(1)
    T=np.where((k==0)[:,None],P[:,[2,1]],np.where((k==1)[:,None],P[:,[0,2]],P[:,[0,1]]))*uv
    if turn: T=T[:,::-1]
    R=np.eye(3) if M is None else M
    return m.add(P@R.T+np.asarray(at,float),F,slot,N=N@R.T,T=T,C=C,W=W)

def lathe(m,slot,prof,n=16,at=(0,0,0),M=None,C=None,smooth=40,uv=(1,1),arc=360,cap=(False,False),W=None):
    """prof: [(radius,height)...] from bottom to top, turned about y."""
    prof=np.array(prof,float);k=len(prof);full=arc>=360;c=n+1
    a=np.radians(np.linspace(0,arc,c));P=np.array([[r*math.sin(t),y,r*math.cos(t)] for r,y in prof for t in a])
    L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(prof,axis=0),axis=1))];T=np.array([[j/n*uv[0],l*uv[1]] for l in L for j in range(c)])
    F=[]
    for i in range(k-1):
        for j in range(n):
            q=i*c+j; F+=[[q,q+1,q+c+1],[q,q+c+1,q+c]]
    P=list(P);T=list(T)
    for e,w in ((0,cap[0]),(k-1,cap[1])):
        if w:
            z=len(P);P.append([0,prof[e][1],0]);T.append([.5,.5])
            for j in range(n): F.append([z,e*c+j+1,e*c+j] if e==0 else [z,e*c+j,e*c+j+1])
    R=np.eye(3) if M is None else M
    return m.add(np.array(P)@R.T+np.asarray(at,float),F,slot,T=np.array(T),C=C,smooth=smooth,W=W)

def tube(m,slot,path,r,n=8,C=None,smooth=60,uv=(1,1),closed=False,caps=True,W=None,flat=None):
    """A round bar along a path; r a number or one per point. flat=(a,b): an oval cross section."""
    path=np.array(path,float);k=len(path);r=np.broadcast_to(np.asarray(r,float),(k,))
    d=np.roll(path,-1,0)-np.roll(path,1,0) if closed else np.gradient(path,axis=0);d/=np.maximum(np.linalg.norm(d,axis=1,keepdims=True),1e-12)
    up=np.array([0,1,0.]) if abs(d[0][1])<.9 else np.array([0,0,1.]);R=[]
    for i in range(k):
        x=np.cross(up,d[i]);x/=np.linalg.norm(x);y=np.cross(d[i],x);up=y;R.append((x,y))
    a=np.linspace(0,2*np.pi,n+1);sx,sy=flat or(1,1)
    P=[path[i]+r[i]*(math.cos(t)*sx*R[i][0]+math.sin(t)*sy*R[i][1]) for i in range(k) for t in a]
    L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))];T=[[j/n*uv[0],L[i]*uv[1]] for i in range(k) for j in range(n+1)]
    F=[]
    for i in range(k if closed else k-1):
        for j in range(n):
            q=i*(n+1)+j;o=((i+1)%k)*(n+1)+j;F+=[[q,q+1,o+1],[q,o+1,o]]
    if caps and not closed:
        for e,s in((0,-1),(k-1,1)):
            if r[e]<1e-5: continue
            z=len(P);P.append(path[e]);T.append([.5,.5])
            for j in range(n):
                q=e*(n+1)+j;F.append([z,q+1,q] if s<0 else [z,q,q+1])
    return m.add(P,F,slot,T=np.array(T),C=C,smooth=smooth,W=W)
def arc_path(c,r,a0,a1,n,plane='xy'):
    a=np.radians(np.linspace(a0,a1,n));u=np.cos(a)*r;v=np.sin(a)*r;z=np.zeros(n);c=np.array(c,float)
    return c+{'xy':np.c_[u,v,z],'zy':np.c_[z,v,u],'xz':np.c_[u,z,v]}[plane]
def prism(m,slot,poly,depth,at=(0,0,0),M=None,C=None,smooth=None,uv=1.0,W=None):
    """A flat outline in x,y (counter-clockwise) with thickness along z, centred."""
    from mathutils.geometry import tessellate_polygon
    from mathutils import Vector
    q=np.array(poly,float);n=len(q);tri=[list(t) for t in tessellate_polygon([[Vector((x,y,0)) for x,y in q]])]
    z2=lambda a,b:a[0]*b[1]-a[1]*b[0];tri=[t if z2(q[t[1]]-q[t[0]],q[t[2]]-q[t[0]])>0 else t[::-1] for t in tri]
    R=np.eye(3) if M is None else M;at=np.asarray(at,float);h=depth/2
    for s in(1,-1): m.add(np.c_[q,np.full(n,s*h)]@R.T+at,[t if s>0 else t[::-1] for t in tri],slot,T=q*uv,C=C,W=W)
    L=np.r_[0,np.cumsum(np.linalg.norm(np.roll(q,-1,0)-q,axis=1))];P=[];T=[];F=[]
    for i in range(n+1): P+=[[*q[i%n],h],[*q[i%n],-h]];T+=[[L[i]*uv,0],[L[i]*uv,depth*uv]]
    for i in range(n): a=2*i;F+=[[a,a+1,a+3],[a,a+3,a+2]]
    return m.add(np.array(P)@R.T+at,F,slot,T=np.array(T),C=C,smooth=smooth,W=W)
def grid(m,slot,fn,nu,nv,C=None,smooth=80,uv=(1,1),W=None,double=False):
    """A sheet fn(u,v)->xyz for u,v in 0..1."""
    P=np.array([fn(i/nu,j/nv) for j in range(nv+1) for i in range(nu+1)],float);T=np.array([[i/nu*uv[0],j/nv*uv[1]] for j in range(nv+1) for i in range(nu+1)])
    F=[]
    for j in range(nv):
        for i in range(nu): a=j*(nu+1)+i;F+=[[a,a+1,a+nu+2],[a,a+nu+2,a+nu+1]]
    if callable(W): W=np.array([W(i/nu,j/nv) for j in range(nv+1) for i in range(nu+1)])
    if callable(C): C=np.array([C(i/nu,j/nv) for j in range(nv+1) for i in range(nu+1)])
    m.add(P,F,slot,T=T,C=C,smooth=smooth,W=W)
    if double: m.add(P,np.array(F)[:,::-1],slot,T=T,C=C,smooth=smooth,W=W)
    return m

def occlusion(d,rays=48,reach=1.2,strength=.85,ground=True,solid=None,floor=.0):
    """Multiplies the vertex colours by how much sky each vertex sees within `reach` metres."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    if not len(d['P']): return d
    keep=np.ones(len(d['F']),bool) if solid is None else np.array([g in solid for g in d['G']])
    P=d['P'];F=d['F'][keep];t=BVHTree.FromPolygons(P.tolist(),F.tolist())
    rng=np.random.default_rng(1);z=rng.random(rays);a=np.arange(rays)*2.399963;r=np.sqrt(z);D=np.c_[r*np.cos(a),r*np.sin(a),np.sqrt(1-z)]
    key=np.round(np.c_[P*2000,d['N']*8]).astype(np.int64);U,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);out=np.zeros(len(U))
    for i,v in enumerate(first):
        n=d['N'][v];x=np.cross(n,[0,1,0] if abs(n[1])<.9 else [1,0,0]);x/=max(np.linalg.norm(x),1e-9);y=np.cross(n,x);w=D[:,:1]*x+D[:,1:2]*y+D[:,2:]*n;o=P[v]+n*.004;hit=0
        for q in w:
            h=t.ray_cast(Vector(o),Vector(q),reach)
            if h[0] is not None: hit+=1-h[3]/reach*.6
            elif ground and q[1]<0 and -o[1]/q[1]<reach: hit+=(1+o[1]/q[1]/reach)*.7
        out[i]=1-strength*hit/rays
    d['C']=d['C']*np.maximum(out[inv.ravel()],floor)[:,None];return d

def decimate(d,target,keep_uv=True,merge=1e-4,angle=40):
    """Collapses edges down to `target` triangles with Blender; slots, uv and colours are carried over."""
    import bpy
    n=len(d['F'])
    if n<=target: return d
    names=sorted(set(d['G']));me=bpy.data.meshes.new('d');key=np.round(d['P']/merge).astype(np.int64);_,first,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);inv=inv.ravel();Q=d['P'][first];F=inv[d['F']]
    ok=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2]);_,u,cn=np.unique(np.sort(F,1),axis=0,return_index=True,return_counts=True);G0=d['G'][(ok).nonzero()[0]] if len(ok)==len(d['G']) else d['G'];both={g for g in set(d['G']) if ((cn>1)&(d['G'][u]==g)).sum()>.5*(d['G'][u]==g).sum()};sel=np.zeros(len(F),bool);sel[u]=1;ok&=sel;F=F[ok];src=d['F'][ok]
    me.from_pydata(Q.tolist(),[],F.tolist());me.update()
    for x in names: me.materials.append(bpy.data.materials.get(x) or bpy.data.materials.new(x))
    me.polygons.foreach_set('material_index',[names.index(g) for g in d['G'][ok]]);c=src.ravel()
    uv=me.uv_layers.new(name='uv');uv.data.foreach_set('uv',d['T'][c].astype('f4').ravel())
    col=me.color_attributes.new('c','FLOAT_COLOR','CORNER');col.data.foreach_set('color',np.c_[d['C'][c],d['W'][c]].astype('f4').ravel())
    me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    ob=bpy.data.objects.new('d',me);bpy.context.scene.collection.objects.link(ob);mo=ob.modifiers.new('m','DECIMATE');mo.ratio=target/len(F);mo.use_collapse_triangulate=True
    w=ob.modifiers.new('s','EDGE_SPLIT') if angle else None
    if w: w.split_angle=math.radians(angle);w.use_edge_sharp=False
    e=ob.evaluated_get(bpy.context.evaluated_depsgraph_get());x=e.to_mesh();x.calc_loop_triangles();m=len(x.loop_triangles)
    L=np.zeros(m*3,'i4');x.loop_triangles.foreach_get('loops',L);V=np.zeros(m*3,'i4');x.loop_triangles.foreach_get('vertices',V);mi=np.zeros(m,'i4');x.loop_triangles.foreach_get('material_index',mi)
    co=np.zeros(len(x.vertices)*3,'f4');x.vertices.foreach_get('co',co);no=np.zeros(len(x.loops)*3,'f4');x.corner_normals.foreach_get('vector',no);t=np.zeros(len(x.loops)*2,'f4');x.uv_layers[0].data.foreach_get('uv',t);cc=np.zeros(len(x.loops)*4,'f4');x.color_attributes[0].data.foreach_get('color',cc);cc=cc.reshape(-1,4)[L]
    r=dict(P=co.reshape(-1,3)[V].astype(float),N=no.reshape(-1,3)[L].astype(float),T=t.reshape(-1,2)[L].astype(float),C=cc[:,:3].astype(float),W=cc[:,3].astype(float),F=np.arange(m*3).reshape(-1,3),G=np.array([names[i] for i in mi],object))
    e.to_mesh_clear();bpy.data.objects.remove(ob);bpy.data.meshes.remove(me)
    if both: # sheets that show both sides get their back again
        b=np.isin(r['G'],list(both));q=pick(r,b);q['N']=-q['N'];q['F']=q['F'][:,::-1];x=Mesh();x.join(r);x.join(q);r=x.get()
    return r

def pick(d,mask):
    F=d['F'][mask];u,i=np.unique(F.ravel(),return_inverse=True)
    return dict(P=d['P'][u],N=d['N'][u],T=d['T'][u],C=d['C'][u],W=d['W'][u],F=i.reshape(-1,3),G=d['G'][mask])
def tris(d): return len(d['F'])

ORDER=[]
def level(d,arrays,name):
    """Welds equal corners, sorts by slot and packs one level into arrays; returns its description."""
    order=sorted(set(d['G']),key=lambda g:(SLOTS[g].get('blend',0),SLOTS[g]['tex'] or '',g));Ps=[];parts=[];Is=[];at=0;nv=0;mats=[]
    lo,hi=d['P'].min(0),d['P'].max(0);c=(lo+hi)/2;sc=max((hi-lo).max()/2,1e-6)/32767;tm=max(np.abs(d['T']).max(),1e-6)/32767
    for g in order:
        s=SLOTS[g];F=d['F'][d['G']==g];u,i=np.unique(F.ravel(),return_inverse=True);col=np.clip(d['C'][u]*np.array(s['color']),0,1)
        q=np.c_[np.round((d['P'][u]-c)/sc),np.round(d['N'][u]*127),np.round(d['T'][u]/tm),np.round(col*255),np.round(np.clip(d['W'][u],0,1)*255)].astype(np.int32)
        q,j=np.unique(q,axis=0,return_inverse=True);i=j.ravel()[i].reshape(-1,3);i=i[(i[:,0]!=i[:,1])&(i[:,1]!=i[:,2])&(i[:,0]!=i[:,2])]
        # vertices in the order of their use, which gzip and the graphics card like
        seen,first=np.unique(i.ravel(),return_index=True);o=seen[np.argsort(first)];back=np.zeros(len(q),int);back[o]=np.arange(len(o));q=q[o];i=back[i]
        Ps.append(q);Is.append(i+nv);nv+=len(q);mats.append(np.tile([round(s['rough']*255),round(s['metal']*255),round(s['paint']*255),s['emit']],(len(q),1)))
        parts.append(dict(slot=g,start=at,count=i.size));at+=i.size
    V=np.concatenate(Ps);I=np.concatenate(Is);M=np.concatenate(mats)
    arrays.update({f'{name}_pos':V[:,:3].astype(np.int16),f'{name}_nor':V[:,3:6].astype(np.int8),f'{name}_uv':V[:,6:8].astype(np.int16),f'{name}_col':V[:,8:12].astype(np.uint8),f'{name}_mat':M.astype(np.uint8),f'{name}_idx':I.astype(np.uint16 if nv<65536 else np.uint32)})
    return dict(name=name,triangles=len(I),vertices=nv,parts=parts,at=[round(float(x),5) for x in c],scale=float(sc),uvScale=float(tm))
INDEX={}
def save(kind,id,levels,**meta):
    """levels: {name: mesh dict or Mesh}. Writes out/<kind>/<id>.pak and an entry for index.json."""
    arrays={};L=[]
    for n,d in levels.items(): L.append(level(d.get() if isinstance(d,Mesh) else d,arrays,n))
    first=next(iter(levels.values()));first=first.get() if isinstance(first,Mesh) else first;lo,hi=first['P'].min(0),first['P'].max(0)
    e=dict(id=id,kind=kind,size=[round(float(x),3) for x in hi-lo],box=[[round(float(x),3) for x in lo],[round(float(x),3) for x in hi]],levels=L,**meta)
    n=write_pak(OUT/kind/f'{id}.pak',e,arrays);e['bytes']=n;(HERE/'work'/'index').mkdir(exist_ok=True,parents=True);(HERE/'work'/'index'/f'{id}.json').write_text(json.dumps(e))
    print(f"{id:18s} size {e['size']} "+' '.join(f"{l['name']}={l['triangles']}" for l in L)+f' {n/1024:.0f} KB',flush=True)
