"""The vehicles: exterior of Comrade1280's packs (CC BY 4.0), re-sorted into slots, with a cabin of our own that people can sit in."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from lib import *; import lib; from carlib import *
from mathutils.bvhtree import BVHTree
from mathutils import Vector
SAME={'cabrio':'coupe'} # the same car, cut open
MORE=('sport','coupe','pickup','offroad','wagon','police','ambulance','garbage','cabrio') # from the same two packs, in the second bundle
for id in ('compact','hatchback','saloon','minivan','suv','van','bus')+MORE:
    t=f'veh_{SAME.get(id,id)}';slot(f'paint:{id}',.32,0,tex=t,paint=1);slot(f'trim:{id}',.35,0,tex=t);slot(f'plastic:{id}',.65,0,tex=t);slot(f'chrome:{id}',.18,1,tex=t);slot(f'metal:{id}',.4,.9,tex=t);slot(f'rubber:{id}',.9,0,tex=t)
slot('rubber',.92,0,tex='veh_parts');slot('metal',.35,.9,tex='veh_parts')
slot('light_front',.08,0,tex='veh_parts',emit=1);slot('light_back',.12,0,tex='veh_parts',emit=2);slot('light_turn',.12,0,tex='veh_parts',emit=3);slot('light_reverse',.12,0,tex='veh_parts',emit=4)
slot('rim',.35,.9,tex='veh_rims');slot('rimrubber',.92,0,tex='veh_rims');slot('blue_a',.1,0,color=(.02,.09,.75),emit=6);slot('blue_b',.1,0,color=(.02,.09,.75),emit=7);slot('mark',.5,0,tex='signs2',blend=1);slot('dials',.3,0,tex='signs2',emit=5);slot('plate2',.5,0,tex='signs2')
slot('under',.95,0,color=(.045,.045,.05));slot('lining',.9,0,color=(.30,.30,.31));slot('dash',.75,0,color=(.10,.10,.11));slot('carpet',1,0,color=(.09,.09,.10));slot('fabric',.95,0,color=(.23,.24,.27));slot('leather',.6,0,color=(.50,.40,.30));slot('gauge',.5,0,color=(.06,.06,.07));slot('screen',.15,0,color=(.10,.22,.28),emit=5)
slot('plate',.5,0,tex='signs');slot('sign',.4,0,tex='signs',emit=5);slot('decal',.5,0,tex='signs',blend=1);slot('glass',.04,0,color=(.10,.13,.13),blend=2,opacity=.42)
SEATC=dict(cabrio='leather',sport='leather',coupe='leather',pickup='fabric',offroad='fabric',wagon='fabric',police='fabric',ambulance='fabric',garbage='fabric',compact='fabric',hatchback='fabric',saloon='leather',minivan='fabric',suv='leather',van='fabric',bus='fabric')

def cls(mr,uv,F,n=1024):
    """rough, metal of the middle of each face (median of seven points)"""
    a,b,c=uv[F[:,0]],uv[F[:,1]],uv[F[:,2]];w=[(1,1,1),(4,1,1),(1,4,1),(1,1,4),(2,2,1),(1,2,2),(2,1,2)];r=[]
    for x in w:
        p=(a*x[0]+b*x[1]+c*x[2])/sum(x)%1;r.append(mr[(p[:,1]*(n-1)).astype(int),(p[:,0]*(n-1)).astype(int)])
    return np.median(np.stack(r).astype(float)/255,0)
def sub(q,mask): return q['P'],q['F'][mask],q['N'],q['T']
def put(m,q,mask,slot,T=None,C=None):
    if not mask.any(): return
    F=q['F'][mask];u,i=np.unique(F.ravel(),return_inverse=True);m.add(q['P'][u],i.reshape(-1,3),slot,N=q['N'][u],T=(q['T'] if T is None else T)[u],C=C)
def quarter(T,k): return np.c_[(T[:,0]*.996+.002+k%2)/2,(T[:,1]*.996+.002+k//2)/2]
def cell(T,k): return np.c_[(T[:,0]*.996+.002+k%4)/4,(T[:,1]*.996+.002+k//4)/2]
def rect(m,slot,p,right,up,w,h,uv,off=0):
    right=np.array(right,float);up=np.array(up,float);n=np.cross(right,up);p=np.array(p,float)+n*off;x0,y0,x1,y1=[v/1024 for v in uv]
    P=[p-right*w/2-up*h/2,p+right*w/2-up*h/2,p+right*w/2+up*h/2,p-right*w/2+up*h/2];m.add(P,[[0,1,2],[0,2,3]],slot,N=[n]*4,T=[[x0,y1],[x1,y1],[x1,y0],[x0,y0]])
PLATES={'compact':(0,512),'hatchback':(256,512),'saloon':(512,512),'minivan':(768,512),'suv':(0,576),'van':(256,576),'bus':(512,576),'taxi':(768,576),
 'sport':(0,512),'coupe':(256,512),'pickup':(512,512),'offroad':(768,512),'wagon':(0,576),'police':(256,576),'ambulance':(512,576),'garbage':(768,576),'cabrio':(0,576)}

def screen_uv(x0,y0,x1,y1): a,b,c,d=[(v+q)/1024 for v,q in((x0,2),(y0,2),(x1,-2),(y1,-2))];return [[a,d],[c,d],[c,b],[a,b]]
def seat(m,x,y,z,w=.5,slot='fabric',lean=20,back=.62,head=True,depth=.48):
    """A seat whose hip point is x,y,z: cushion below, back rest behind."""
    box(m,slot,(w,.13,depth),(x,y-.135,z+.13),.045,M=rot('x',-7));R=rot('x',-lean)
    for s in(-1,1):
        box(m,slot,(.075,.15,depth*.9),(x+s*(w/2-.02),y-.115,z+.13),.035,M=rot('x',-7));box(m,slot,(.08,back*.75,.13),np.array([x+s*(w/2-.035),y-.06,z-.13])+R@np.array([0,back*.42,.035]),.035,M=R)
    box(m,slot,(w-.06,back,.11),np.array([x,y-.06,z-.15])+R@np.array([0,back/2,0]),.045,M=R)
    if head: box(m,slot,(.26,.17,.09),np.array([x,y-.06,z-.15])+R@np.array([0,back+.12,.01]),.04,M=R);[tube(m,'chrome2',[np.array([x+s*.06,y-.06,z-.15])+R@np.array([0,back-.02,0]),np.array([x+s*.06,y-.06,z-.15])+R@np.array([0,back+.06,0])],.006,5,caps=False) for s in(-1,1)]
    box(m,'dash',(w-.08,max(y-.2-FLOOR,.03),depth*.7),(x,(y-.2+FLOOR)/2,z+.1),.0)
slot('chrome2',.25,1,color=(.75,.75,.76))
def bench(m,y,z,w,slot,lean=22,n=3,back=.60):
    box(m,slot,(w,.14,.46),(0,y-.135,z+.12),.05,M=rot('x',-6));R=rot('x',-lean);box(m,slot,(w,back,.12),np.array([0,y-.06,z-.16])+R@np.array([0,back/2,0]),.05,M=R)
    for i in range(n): box(m,slot,(.24,.14,.08),np.array([(i-(n-1)/2)*w/n*.98,y-.06,z-.16])+R@np.array([0,back+.05,.01]),.035,M=R)
    box(m,'dash',(w,max(y-.2-FLOOR,.03),.36),(0,(y-.2+FLOOR)/2,z+.1),.0)
def wheelsteer(r=.185):
    m=Mesh();a=np.linspace(0,2*np.pi,25)[:-1];tube(m,'dash',np.c_[np.cos(a)*r,np.sin(a)*r,0*a],.0145,7,closed=True)
    box(m,'dash',(.13,.10,.045),(0,-.01,.012),.02)
    for t in(0,180,270): R=rot('z',t);box(m,'dash',(r-.03,.032,.014),R@np.array([r/2,0,.006]),.005,M=R)
    lathe(m,'dash',[(.028,0),(.028,.22)],8,M=rot('x',90),at=(0,0,.02));return m

CFG={ # scale, floor, hip height above the floor, z of the driver, rows behind [(z, width, seats)], half width of the cabin at the sill and floor
 'compact':(1.10,.27,.255,None,[(-.98,1.12,2)]),'hatchback':(1.07,.27,.26,None,[(-.93,1.30,3)]),'saloon':(1.07,.27,.26,None,[(-.87,1.36,3)]),
 'minivan':(1.04,.34,.40,None,[(-.62,1.36,3),(-1.52,1.30,3)]),'suv':(1.0,.40,.34,None,[(-.82,1.40,3)]),'van':(1.0,.55,.40,None,[]),
 'sport':(1.06,.17,.17,None,[]),'coupe':(1.07,.22,.22,None,[(-.78,1.10,2)]),'cabrio':(1.07,.22,.22,None,[(-.78,1.10,2)]),'pickup':(1.0,.44,.33,None,[]),'offroad':(1.02,.46,.33,None,[(-.72,1.10,2)]),'wagon':(1.07,.27,.26,None,[(-.87,1.36,3)]),
 'police':(1.04,.27,.27,None,[(-.87,1.36,3)]),'ambulance':(1.0,.66,.42,None,[]),'garbage':(1.0,.80,.45,None,[]),'bus':(1.06,.80,.52,None,[])}
def cut(d,planes,spare):
    """Takes away what lies beyond all of the planes (normal, distance), and cuts the triangles that cross their edges. spare: which triangles stay whatever happens."""
    V=np.c_[d['P'],d['N'],d['T'],d['C'],d['W']][d['F']];G=d['G'];k=spare(V[...,:3]);keep=[V[k]];kept=[G[k]];V=V[~k];G=G[~k]
    for n,far in planes:
        s=V[...,:3]@np.array(n,float)-far;up=s>0;c=up.sum(1);k=c==0;keep.append(V[k]);kept.append(G[k]);inn=[V[c==3]];gi=[G[c==3]]
        for one in(1,2): # corners beyond
            m=c==one;T=V[m];S=s[m];g=G[m];i=(up[m] if one==1 else ~up[m]).argmax(1);ix=np.arange(len(T))[:,None],(i[:,None]+[0,1,2])%3;T=T[ix];S=S[ix]
            a=T[:,0]+(T[:,1]-T[:,0])*(S[:,0]/(S[:,0]-S[:,1]))[:,None];b=T[:,0]+(T[:,2]-T[:,0])*(S[:,0]/(S[:,0]-S[:,2]))[:,None]
            tip=np.stack([T[:,0],a,b],1);rest=np.concatenate([np.stack([a,T[:,1],T[:,2]],1),np.stack([a,T[:,2],b],1)]);gg=np.concatenate([g,g])
            if one==1: inn.append(tip);gi.append(g);keep.append(rest);kept.append(gg)
            else: inn.append(rest);gi.append(gg);keep.append(tip);kept.append(g)
        V=np.concatenate(inn);G=np.concatenate(gi)
    V=np.concatenate(keep);G=np.concatenate(kept);Q=V.reshape(-1,V.shape[-1]);return dict(P=Q[:,:3],N=Q[:,3:6],T=Q[:,6:8],C=Q[:,8:11],W=Q[:,11],F=np.arange(len(Q)).reshape(-1,3),G=G)
def build(id,taxi=False):
    global FLOOR
    s,FLOOR,hy,_,rows=CFG[id];p,n=dict(compact=('p1','Compact Body'),hatchback=('p1','Hatchback Body'),saloon=('p1','Sedan Body'),minivan=('p1','minivan body'),suv=('p1','SUV Body'),van=('p2','postvan'),bus=('p2','citybus'),sport=('p1','Sport body'),coupe=('p1','Coupe Body'),cabrio=('p1','Coupe Body'),pickup=('p1','Pickup Body'),offroad=('p1','Offroad Body'),wagon=('p1','Wagon Body'),police=('p2','police_sedan'),ambulance=('p2','ambulance'),garbage=('p2','garbage_truck'))[id]
    g,A=car(p,n,s);mr=np.load(B+f'work/{SAME.get(id,id)}_mr.npy');col=np.load(B+f'work/{SAME.get(id,id)}_col.npy');lamp=np.load(B+f'work/lamps{1 if p=="p1" else 2}.npy');near=Mesh();wheels=[];wm=Mesh();wm2=Mesh();steer=None
    body=[q for q in A if not q['wheel']][0];cab=None
    for q in A:
        name=q['path'][-1];P,F=q['P'],q['F']
        if q['wheel']: continue
        if 'glass' in name.lower():
            if id=='police' and len(F)==124: x=P[F].mean(1)[:,0];put(near,q,x>0,'blue_a');put(near,q,x<=0,'blue_b');continue
            put(near,q,np.ones(len(F),bool),'glass' if not name.endswith('glass_0') or id!='bus' or len(F)>10 else 'gauge',C=None);continue
        if 'ptics' in name:
            r=cls(lamp,q['T'],F);z=P[F].mean(1)[:,2];blue=np.zeros(len(F),bool)
            if id in('police','ambulance'): # what flashes on the roof and in the grille, all in blue
                y=P[F].mean(1)[:,1];blue=(r[:,2]>.12)&(r[:,2]>r[:,0]*2)|((y>1.75)|(id=='ambulance')&(z>0))&(r[:,0]>.12)&(r[:,1]<r[:,0]*.4);x=P[F].mean(1)[:,0];put(near,q,blue&(x>0),'blue_a');put(near,q,blue&(x<=0),'blue_b');q=dict(q,F=F[~blue]);F=q['F'];r=r[~blue];z=z[~blue]
            red=(r[:,0]>.22)&(r[:,1]<r[:,0]*.33)&(r[:,2]<r[:,0]*.4);org=(r[:,0]>.35)&~red&(r[:,2]<r[:,0]*.45);T=cell(q['T'],0 if p=='p1' else 1)
            put(near,q,(z>0)&~org&~red,'light_front',T);put(near,q,org,'light_turn',T);put(near,q,red,'light_back',T);put(near,q,(z<=0)&~org&~red,'light_reverse',T);continue
        if 'decal' in name.lower(): continue
        r=cls(mr,q['T'],F);cl=(col[(q['T'][F].mean(1)[:,1]%1*1023).astype(int),(q['T'][F].mean(1)[:,0]%1*1023).astype(int)]/255.)
        L=comps(P,F);inn=(r[:,1]>.95)&((r[:,2]>.95)|(p=='p2'));wheelpart=np.zeros(len(F),bool);drop=np.zeros(len(F),bool)
        if p=='p2': # the wheels are part of the body here
            for l in np.unique(L):
                k=L==l;v=np.unique(F[k]);a,b=P[v].min(0),P[v].max(0)
                if k.sum()>15 and b[1]<1.0 and abs((a+b)[0])/2>.4 and b[2]-a[2]<1.0 and (b[0]-a[0])<.8 and (a[1]<.02 or (id=='van' and b[1]-a[1]<.4)): wheelpart|=k;wheels.append((k,a,b))
        # the pack's flat stand-in for the cabin goes: tray, half seats, half steering wheel
        fn=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);up=fn[:,1]/np.maximum(np.linalg.norm(fn,axis=1),1e-12);c=P[F].mean(1);big=None;LI=np.full(len(F),-1);LI[inn]=comps(P,F[inn])
        for l in np.unique(LI[inn]):
            k=LI==l;v=np.unique(F[k]);a,b=P[v].min(0),P[v].max(0);h=(b-a)
            if wheelpart[k].all() or b[1]<(.7 if id=='sport' else .95)*s: continue
            if h[2]>1.2*s and (h[1]>.3 and k.sum()>100 or id in MORE and h[1]>.25 and k.sum()>55 and abs((a+b)[0])<.1): cab=(a,b);tray=k&(up>.55)&(c[:,1]<a[1]+h[1]*.42);drop|=tray;big=k;tc=c[tray][:,1];ta=np.linalg.norm(fn[tray],axis=1);o=np.argsort(tc);trayy=tc[o][np.searchsorted(np.cumsum(ta[o]),ta.sum()*.35)];trayz=(P[np.unique(F[tray])].min(0),P[np.unique(F[tray])].max(0))
            elif .3<h[0]/s<.6 and k.sum()==60: steer=((a+b)/2,a,b);drop|=k
            elif a[1]>.6*s and (k.sum()<=20 or (id=='bus')) and not (h[0]<.25 and a[1]>1.05*s): drop|=k
        ex=~wheelpart&~drop
        met=r[:,2];ro=r[:,1];S=np.full(len(F),'plastic:'+id,object);S[(ro<.16)&(met<.3)]='paint:'+id;S[(ro>=.16)&(ro<.45)&(met<.3)]='trim:'+id;S[(met>.8)&(ro<.55)]='chrome:'+id;S[inn&(ro>.9)]='under'
        if id=='bus': S[(met>.8)]='metal:'+id
        lin=inn&(c[:,1]>(cab[0][1]-.02))&(big if big is not None else False);S[lin]='lining'
        for x in set(S[ex]): put(near,q,ex&(S==x),x)
        if wheels:
            fr=[w for w in wheels if (w[1]+w[2])[0]>0 and w[0].sum()>200 and (w[1]+w[2])[2]>0][0];bk=[w for w in wheels if (w[1]+w[2])[0]>0 and w[0].sum()>200 and (w[1]+w[2])[2]<0][0];pos=[]
            for W0,M in ((fr,wm),(bk,wm2)):
                k=W0[0].copy();ce=(W0[1]+W0[2])/2
                for w in wheels:
                    if w[0] is not W0[0] and np.linalg.norm(((w[1]+w[2])/2-ce))<.3: k|=w[0]
                x=ce.copy();T=np.where(r[:,2]>.5,1,0);Q=dict(q,P=P-x)
                for sl,ms in (('metal:'+id,met>.5),('rubber:'+id,met<=.5)): put(M,Q,k&ms,sl)
                pos.append(x)
            axles=[(pos[0],fr,'wheel')]+[(np.array([pos[1][0],pos[1][1],((w[1]+w[2])/2)[2]]),bk,'wheel2') for w in wheels if (w[1]+w[2])[0]>0 and w[0].sum()>400 and (w[1]+w[2])[2]<0]
            wheels=[dict(at=[float(sd*x[0]),float(x[1]),float(x[2])],radius=float((W0[2]-W0[1])[1]/2),side=sd,mesh=mn,steer=bool(x[2]>0)) for (x,W0,mn) in (axles if id in MORE else ((pos[0],fr,'wheel'),(pos[1],bk,'wheel2'))) for sd in(1,-1)]
    if not wheels:
        nm={'compact':2,'hatchback':3,'saloon':4,'minivan':5,'suv':6,'pickup':6,'wagon':4,'coupe':0,'cabrio':2,'offroad':1,'sport':2}[id];new=id in('coupe','cabrio','offroad','sport');wmr=np.load(B+f"work/wheel_{dict(pickup='suv',wagon='saloon',cabrio='sport').get(id,id)}_mr.npy");W=[q for q in A if q['wheel']]
        for q in W:
            if q['path'][-1].endswith('Body_0'): continue
            a,b=q['P'].min(0),q['P'].max(0);x=(a+b)/2;wheels.append(dict(at=[float(v) for v in x],radius=float((b-a)[1]/2),side=1 if x[0]>0 else -1,mesh='wheel',steer=bool(x[2]>0)))
        q=[q for q in W if q['P'][:,0].mean()>0 and q['P'][:,2].mean()>0 and not q['path'][-1].endswith('Body_0')][0]
        if id=='cabrio': big=(q['P'].max(0)-q['P'].min(0))[1];g2,A2=car('p1','Sport body',s);q=[o for o in A2 if o['wheel'] and o['P'][:,0].mean()>0 and o['P'][:,2].mean()>0 and not o['path'][-1].endswith('Body_0')][0];q=dict(q,P=q['P']*big/(q['P'].max(0)-q['P'].min(0))[1])
        x=(q['P'].min(0)+q['P'].max(0))/2;r=cls(wmr,q['T'],q['F']);Q=dict(q,P=q['P']-x);T=(quarter if new else cell)(np.clip(q['T'],0,1),nm);met=r[:,2]>.45;rc=np.linalg.norm(Q['P'][Q['F']].mean(1)[:,1:],axis=1);rm=np.linalg.norm(Q['P'][np.unique(Q['F'][met])][:,1:],axis=1).max();put(wm,Q,met,'rim' if new else 'metal',T);put(wm,Q,~met&(rc<rm*.97),'rimrubber' if new else 'rubber',T)
        rr=wheels[0]['radius'];x0,x1=Q['P'][:,0].min(),Q['P'][:,0].max();xm=Q['P'][np.unique(Q['F'][met])][:,0].max();w=x1-x0;ri=rm*.985
        pf=[(ri,x1-w*.10),(ri+(rr-ri)*.18,x1-w*.015),(ri+(rr-ri)*.55,x1),(rr-.022,x1-w*.05),(rr-.004,x1-w*.14),(rr,x1-w*.28),(rr,x0+w*.28),(rr-.012,x0+w*.10),(ri,x0+w*.04)]
        lathe(wm,'tyre',[(a,-b) for a,b in pf][::-1],28,M=rot('z',90),smooth=50)
    if id=='cabrio': d=cut(near.get(),[((0,1,0),.878),((0,-1.1,-1),-.56-.88*1.1),((0,0,1),-1.70)],lambda P:(np.abs(P[...,0])<.16).all(1)&(P[...,1]>1.05).all(1)&(P[...,2]>0).all(1)|(np.abs(P[...,0])>.795).all(1)&(P[...,2]>.12).all(1)&(P[...,1]<1.06).all(1));near=Mesh();near.join(d)
    # the cabin
    a,b=cab;sill=trayy;zf,zb=trayz[1][2],trayz[0][2];hw=min(-a[0],b[0])-.01
    sc,sa,sb=steer;cx=sc[0];top=np.array([cx,sb[1],sb[2]]);tilt=math.degrees(math.atan2(sb[2]-sa[2],sb[1]-sa[1])) if id!='bus' else 60
    R=rot('x',tilt);rad=.185 if id not in('bus',) else .24;sw=top-R@np.array([0,rad,0])
    if id=='bus': sw=np.array([cx,1.36,sc[2]]);
    hip=np.array([cx,FLOOR+hy,sw[2]-(.46 if id!='bus' else .42)]);m=near;cs=SEATC[id] if not taxi else 'leather'
    dd=near.get();shell=np.array([g.split(':')[0] in('paint','trim','plastic','chrome','metal') or g.startswith('light') for g in dd['G']]);bt=BVHTree.FromPolygons(dd['P'].tolist(),dd['F'][shell].tolist())
    def wall(y,z,sd=1): # how far out the cabin may go at this place, 3 cm inside the outer skin
        h=bt.ray_cast(Vector((0,y,z)),Vector((sd,0,0)));return hw*.72 if h[0] is None else max(min(hw,abs(h[0].x)-.035),.1)
    def end(x,y,z,sg): # the same towards the front or the back
        h=bt.ray_cast(Vector((x,y,sw[2]-.2 if id in MORE else 0 if not id=='van' else .8)),Vector((0,0,sg)));return z if h[0] is None else (max(z,h[0].z+.04) if sg<0 else min(z,h[0].z-.04))
    if id=='bus':
        F0=FLOOR;zb2,zf2=zb,zf
        grid(m,'carpet',lambda u,v:(lambda z:(wall(F0+.1,z)*(1-2*u),F0,z))(zb+(zf-.25-zb)*v),1,44);
        for sd in(1,-1): grid(m,'lining',lambda u,v:(lambda y,z:(sd*wall(y,z,sd),y,z))(F0+(sill-F0)*(v if sd>0 else 1-v),zb+(zf-.25-zb)*u),44,2)
        grid(m,'lining',lambda u,v:(hw*(2*u-1),F0+(sill-F0)*v,zb),1,1);grid(m,'dash',lambda u,v:(hw*.9*(1-2*u),F0+(sill-F0)*v,zf-.25),1,1)
        box(m,'dash',(1.8*hw,.10,.42),(0,sill-.03,zf-.3),.03);seat(m,cx,hip[1],hip[2],.48,'leather')
        seats=[dict(at=hip.round(3).tolist(),role='driver')]
        for k in range(8):
            z=2.35*s-k*.86
            for sd in(1,-1):
                if sd<0 and k in(3,4): continue # the middle door
                for j in(0,1):
                    x=sd*(hw-.27-j*.45);y=F0+.46;box(m,'fabric',(.42,.07,.42),(x,y-.075,z+.12),.03);R2=rot('x',-14);box(m,'fabric',(.42,.62,.06),np.array([x,y-.05,z-.10])+R2@np.array([0,.31,0]),.03,M=R2);tube(m,'grab',arc_path((x,y+.555,z-.265),.12,0,180,7),.012,5,caps=False);seats.append(dict(at=[round(x,3),round(y,3),round(z,3)],role='passenger'))
                box(m,'dash',(.06,.38,.3),(sd*(hw-.5),F0+.19,z+.1),0)
        for sd in(1,-1): tube(m,'grab',[(sd*.36,2.17,zb+.4),(sd*.36,2.17,zf-.9)],.016,6)
    else:
        van=id in('van','ambulance','garbage');zfl=min(zf-.05,sw[2]+.62);back=zb+.06;rear=(max(rows[-1][0],zb+.42)-.36) if rows else zb+.02;xw=lambda y: hw+.03*(sill-y)
        grid(m,'carpet',lambda u,v:(lambda z:(wall(FLOOR+.06,z)*(1-2*u),FLOOR,z))(rear+(zfl-rear)*v),1,8)
        for sd in(1,-1): # door linings with an arm rest
            f=lambda u,v:(lambda y,z:(sd*wall(y,z,sd),y,z))(FLOOR+(sill+.012-FLOOR)*(v if sd>0 else 1-v),rear+(zfl-rear)*u);grid(m,'lining',f,12,3,C=(.55,.55,.57));box(m,'lining',(.05,.07,.62),(sd*(hw-.012),hip[1]+.14,hip[2]+.12),.02,C=(.75,.75,.78));box(m,'dash',(.02,.05,.10),(sd*(hw-.01),hip[1]+.30,hip[2]+.36),.008)
        grid(m,'lining',lambda u,v:(lambda y:(lambda x:(x,y,end(x,y,rear,-1)))(wall(y,rear+.05)*(2*u-1)))(FLOOR+(sill-FLOOR)*v),6,3);zw=sw[2]+.13+.05;grid(m,'under',lambda u,v:(lambda y:(wall(y,zfl)*(1-2*u),y,zfl))(FLOOR+(sill-.05-FLOOR)*v),1,2)
        # dashboard: one profile across the car, a hood over the dials, vents, a screen
        d=sw[2]+.13;prof=[(zf+.02,sill+.005),(d+.10,sill+.015),(d+.02,sill-.02),(d,sill-.07),(d+.05,sill-.19),(d+.16,sill-.34),(zfl,sill-.40)]
        for i in range(len(prof)-1): (z0,y0),(z1,y1)=prof[i],prof[i+1];w0,w1=wall(y0-.02,z0),wall(y1-.02,z1);m.add([[w0,y0,z0],[-w0,y0,z0],[-w1,y1,z1],[w1,y1,z1]],[[0,1,2],[0,2,3]],'dash',C=(1.15,1.15,1.15) if i in(0,1) else (1,1,1))
        box(m,'dash',(.36,.10,.16),(cx,sill-.005,d+.05),.035);rectp=np.array([cx,sill-.025,d-.034]);m.add([rectp+[.15,-.04,0],rectp+[-.15,-.04,0],rectp+[-.15,.035,0],rectp+[.15,.035,0]],[[0,1,2],[0,2,3]],'dials',T=screen_uv(0,640,640,840))
        box(m,'dash',(.23,.14,.03),(0,sill-.05,d-.005),.01);m.add([[.1,sill-.105,d-.0215],[-.1,sill-.105,d-.0215],[-.1,sill+.005,d-.0215],[.1,sill+.005,d-.0215]],[[0,1,2],[0,2,3]],'dials',T=screen_uv(640,640,1024,850))
        for x in(-hw+.13,hw-.13): box(m,'gauge',(.15,.06,.02),(x,sill-.085,d+.005),.01)
        if not van: box(m,'dash',(.17,hip[1]-.06-FLOOR,.72),(0,(FLOOR+hip[1]-.06)/2,hip[2]+.16),.03);tube(m,'dash',[(0,hip[1]-.08,hip[2]+.36),(0,hip[1]+.06,hip[2]+.34)],[.010,.010],6);lathe(m,'dash',[(.0,-.03),(.022,-.015),(.026,.01),(.0,.03)],8,at=(0,hip[1]+.07,hip[2]+.34))
        xs=abs(cx);w=min(.50,hw-.10) if not van else .5
        seats=[]
        for x,role in((cx,'driver'),(-cx,'passenger')): seat(m,x,hip[1],hip[2],w,cs,**(dict(lean=27,back=.42) if id=='sport' else {}));seats.append(dict(at=[round(x,3),round(float(hip[1]),3),round(float(hip[2]),3)],role=role))
        for z,wd,k in rows:
            z=max(z*1.0,zb+.42);bench(m,hip[1]+.02,z,min(wd,2*hw-.06),cs,n=k)
            for i in range(k): seats.append(dict(at=[round((i-(k-1)/2)*min(wd,2*hw)/k*.96,3),round(float(hip[1])+.02,3),round(z,3)],role='passenger'))
            last=z
        if rows: grid(m,'lining',lambda u,v:(lambda z:(lambda x:(x,sill-.015,end(x,sill-.03,z,-1)))(wall(sill-.03,z)*(1-2*u)))(back+(last-.34-back)*v),6,6,C=(.6,.6,.62)) # the shelf behind the last row
    if id=='cabrio': # along the cut a dark rim, behind the seats a lid in the colour of the car and the folded roof
        def skin(y,z): h=bt.ray_cast(Vector((3,y,z)),Vector((-1,0,0)));return abs(h[0].x) if h[0] is not None else hw
        zs=np.linspace(-1.70,.55,24);xs2=[skin(.862,z) for z in zs]
        for sd in(1,-1): grid(m,'dash',lambda u,v:(lambda i:(sd*(xs2[i]-.004-.075*(v if sd>0 else 1-v)),.884-.004*abs(2*v-1),zs[i]))(int(round((1-u)*23))),23,2,C=(.5,.5,.5))
        grid(m,'paint:cabrio',lambda u,v:(lambda z,i:((xs2[i]-.05)*(1-2*u),.886+.035*(1-(2*u-1)**2)+.02*max(0,(-1.45-z)/.27),z))(zs[0]-.03+(zs[6]-zs[0])*v,int(round(v*6))),10,6,uv=(0,0));lid=m.T[-1];lid[:]=[.12,.52]
        up=[(y,.60-(y-.88)*1.1+.035) for y in np.linspace(.89,1.30,6)];frame=[(skin(y,z)-.028,y,z) for y,z in up] # the frame of the windscreen from behind
        tube(m,'dash',frame+[(frame[-1][0]-.07,1.325,.115)]+[(-(frame[-1][0]-.07),1.325,.115)]+[(-x,y,z) for x,y,z in frame[::-1]],.021,6,C=(.6,.6,.6));tube(m,'dash',[(0,1.32,.12),(0,1.25,.13)],.008,5)
        box(m,'roofcloth',(1.24,.15,.30),(0,.935,-1.21),.07);box(m,'roofcloth',(1.16,.06,.2),(0,1.0,-1.22),.03)
    # number plates and lettering, laid on the body by a ray
    d=near.get();sel=np.array([not g.startswith('glass') for g in d['G']]);t=BVHTree.FromPolygons(d['P'].tolist(),d['F'][sel].tolist());zmin,zmax=d['P'][:,2].min(),d['P'][:,2].max();u,v=PLATES[id if not taxi else 'taxi'];uv=(u+1,v+1,u+255,v+63)
    def ray(o,di): h=t.ray_cast(Vector(o),Vector(di));return None if h[0] is None else (np.array(h[0]),np.array(h[1]))
    PY=dict(compact=(.42,.50),hatchback=(.40,.545),saloon=(.42,.60),minivan=(.47,.80),suv=(.55,.74),sport=(.30,.42),coupe=(.42,.60),cabrio=(.42,.60),pickup=(.55,.62),offroad=(.60,.70),wagon=(.42,.60),police=(.42,.62),ambulance=(.62,.62),garbage=(.70,.75),van=(.60,.62),bus=(.62,.72))[id]
    for z,di,y in((zmax+1,(0,0,-1),PY[0]*s),(zmin-1,(0,0,1),PY[1]*s)):
        hs=[ray((x,y+dy,z),di) for x in(-.2,0,.2) for dy in(-.04,.04)];hs=[h for h in hs if h is not None]
        if hs:
            zz=max(h[0][2] for h in hs) if di[2]<0 else min(h[0][2] for h in hs);sg=-di[2];box(near,'plastic2',(.50,.125,.012),(0,y,zz+sg*.004),.004);rect(near,'plate2' if id in MORE else 'plate',(0,y,zz+sg*.0115),(sg,0,0),(0,1,0),.47,.1175,uv)
    if id=='bus':
        rect(near,'sign',(0,2.31*s,4.348*s),(1,0,0),(0,.824,-.566),.80*s,.118*s,(60,185,430,240),.008)
        for sd in(1,-1):
            o=ray((sd*3,1.60*s*.72,-.9*s),(-sd,0,0))
            if o is not None: rect(near,'decal',(o[0][0],1.16*s,-.9*s),(0,0,-sd),(0,1,0),.26,.21,(170,340,315,475),.004)
        o=ray((-.55*s,1.16*s,-9),(0,0,1));rect(near,'decal',(-.55*s,1.155*s,o[0][2]-.012),(-1,0,0),(0,1,0),.23,.19,(170,340,315,475),.0)
    if id=='van':
        for sd in(1,-1):
            h0=ray((sd*3,1.33,-1.65),(-sd,0,0));h1=ray((sd*3,1.72,-1.65),(-sd,0,0));up=h1[0]-h0[0];up/=np.linalg.norm(up);n=np.cross((0,0,-sd),up);mid=(h0[0]+h1[0])/2;hs=[ray((sd*3,y,z),(-sd,0,0)) for y in np.linspace(1.33,1.74,6) for z in np.linspace(-2.1,-1.2,7)];o=max((h[0]-mid)@n for h in hs if h is not None);rect(near,'decal',mid,(0,0,-sd),up,1.0,.50,(512,0,1024,256),o+.003)
    def side(sd,y0,y1,z0,z1,uv,off=.004): # a picture flat on one side, just outside the furthest point of the sheet under it
        h0=ray((sd*3,y0,(z0+z1)/2),(-sd,0,0));h1=ray((sd*3,y1,(z0+z1)/2),(-sd,0,0));up=h1[0]-h0[0];up/=np.linalg.norm(up);n=np.cross((0,0,-sd),up);mid=(h0[0]+h1[0])/2;hs=[ray((sd*3,y,z),(-sd,0,0)) for y in np.linspace(y0,y1,4) for z in np.linspace(z0,z1,7)];o=max((h[0]-mid)@n for h in hs if h is not None);rect(near,'mark',mid,(0,0,-sd),up,z1-z0,y1-y0,uv,o+off)
    if id=='police':
        for sd in(1,-1): side(sd,.62,.80,-.95,.75,(0,0,1024,110));side(sd,.42,.54,-.95,.75,(0,256,1024,340))
    if id=='ambulance':
        for sd in(1,-1): side(sd,2.05,2.22,-1.95,-.5,(0,128,1024,250))
        o=ray((0,1.7,-9),(0,0,1));rect(near,'mark',(0,2.14,o[0][2]-.03),(-1,0,0),(0,1,0),1.5,.18,(0,128,1024,250),.0)
    if taxi:
        h=ray((0,3,.05),(0,-1,0))[0];y=h[1];box(near,'plastic2',(.62,.03,.17),(0,y+.012,.05),.01);box(near,'signbox',(.56,.13,.13),(0,y+.09,.05),.03)
        for sg in(1,-1): rect(near,'sign',(0,y+.09,.05+sg*.066),(sg,0,0),(0,1,0),.48,.11,(512,258,1024,382),.001)
        for sd in(1,-1):
            h0=ray((sd*3,.60,.35),(-sd,0,0));h1=ray((sd*3,.74,.35),(-sd,0,0));up=h1[0]-h0[0];up/=np.linalg.norm(up);rect(near,'decal',(h0[0]+h1[0])/2,(0,0,-sd),up,.66,.165,(512,384,1024,512),.006)
    st=wheelsteer(rad);sm=dict(at=[round(float(v),4) for v in sw],tilt=round(tilt,2))
    d=near.get();solid={g for g in d['G'] if g not in('glass','decal','mark','plate','plate2','sign','dials')};occlusion(d,40,.9,.75,True,solid,.12)
    for g,least in dict(lining=.5,dash=.42,fabric=.4,leather=.4,carpet=.4,gauge=.5,dials=1).items(): k=np.unique(d['F'][d['G']==g]);d['C'][k]=np.maximum(d['C'][k],least) # light comes in through the windows, which these rays do not know
    inside=np.isin(d['G'],['under']);W1=wm.get();occlusion(W1,24,.35,.6,False,None,.3);lv=dict(near=d,wheel=W1,steer=occlusion(st.get(),24,.2,.5,False))
    if wm2.n: lv['wheel2']=occlusion(wm2.get(),24,.35,.6,False,None,.3)
    # far: the outside only, glass closed, wheels fixed
    keep=np.array([g.split(':')[0] in('paint','trim','plastic','chrome','metal','sign','signbox','under') for g in d['G']]);c=d['P'][d['F']].mean(1);keep&=~((d['G']=='under')&(c[:,1]>.6));body=pick(d,keep);und=body['G']=='under';body['G'][und]='under'
    gl=pick(d,d['G']=='glass');gl['G'][:]='glass_far';F1=Mesh();F1.join(decimate(body,980));F1.join(decimate(gl,110));lm=pick(d,np.isin(d['G'],['light_front','light_back','light_turn','blue_a','blue_b']));F1.join(decimate(lm,110))
    F1.join(pick(d,np.isin(d['G'],['plate','plate2','decal','mark'])))
    for w in wheels:
        src=lv[w['mesh']];rr=w['radius'];wd=src['P'][:,0].max()-src['P'][:,0].min();metal=np.isin(src['G'],['metal','rim'] if p=='p1' else ['metal:'+id]);q=decimate(pick(src,metal),26) if metal.any() else None;M=np.eye(3) if w['side']>0 else rot('y',180)
        lathe(F1,'tyre',[(rr,-wd*.45),(rr,wd*.30),(rr*.93,wd*.45),(rr*.55,wd*.42)],12,M=M@rot('z',-90),at=w['at'],smooth=50)
        if q is not None: F1.join(q,M,np.array(w['at'])+M@np.array([.012,0,0]))
    lv['far']=F1.get()
    meta=dict(wheels=[dict(w,at=[round(x,4) for x in w['at']],radius=round(w['radius'],4)) for w in wheels],steering=sm,seats=seats,floor=round(FLOOR,3),paint=[.93,.62,.07] if taxi else None,source='Objaverse 1.0 (allenai/objaverse on huggingface.co), from Sketchfab',author='Comrade1280; cabin, plates, lettering and levels made here',licence='CC-BY-4.0',address='https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5' if p=='p1' else 'https://sketchfab.com/3d-models/generic-civil-service-vehicles-pack-8ff2a13f30914932a70c7950cfa58465')
    save('morecars' if id in MORE else 'vehicles','taxi' if taxi else id,lv,**meta)
    print('   hip',hip.round(2),'sill %.2f floor %.2f roof %.2f'%(sill,FLOOR,b[1]),'steer',sw.round(2),round(tilt),'cabin z',round(zb,2),round(zf,2),'hw',round(hw,2))
slot('roofcloth',.95,0,color=(.05,.05,.055));slot('plastic2',.6,0,color=(.06,.06,.065));slot('signbox',.4,0,color=(1,.96,.86),emit=5);slot('glass_far',.06,0,color=(.035,.045,.05));slot('tyre',.92,0,color=(.045,.045,.047));slot('grab',.5,0,color=(.85,.62,.10))
if __name__=='__main__':
    want=sys.argv[1:] or [i for i in CFG if i not in MORE]+['taxi']
    for id in want: build('saloon' if id=='taxi' else id,id=='taxi')
    (HERE/'work'/'slots_vehicles.json').write_text(json.dumps(SLOTS))
