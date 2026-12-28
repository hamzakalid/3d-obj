"""Trees and bushes: branches grown towards points in a crown (space colonisation), leaves as cards on the twigs. Vertex colour alpha = how far the wind moves a vertex."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from lib import *
R=json.load(open(HERE/'work'/'leaves.json'))
for b in('bark','bark_pine','bark_palm'): slot(b,.95,0,tex=b)
for k in('lime','oak','ash','olive'): slot('leaf:'+k,.88,0,tex='leaves',alpha=.42)
for k in('frond','pine','cypress','grass','drygrass','bougain','lavender','daisy'): slot('leaf:'+k,.88,0,tex='leaves2',alpha=.42)
slot('dates',.45,0,color=(.52,.26,.07));slot('fibre',.95,0,color=(.40,.31,.21));slot('soil',1,0,color=(.20,.15,.11))
UP=np.array([0,1.,0])
def unit(v): return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def cell(k,inset=.0025):
    x0,y0,x1,y1,r=R[k];return x0+inset,y0+inset,x1-inset,y1-inset,r
class Leaves:
    """Collects cards; normals lean outwards from the crown so that it is lit as one soft body."""
    def __init__(s,kind,centre,radius,round=.72): s.k=kind;s.c=np.array(centre,float);s.r=np.array(radius,float);s.round=round;s.P=[];s.N=[];s.T=[];s.C=[];s.W=[];s.F=[];s.n=0
    def card(s,base,d,side,size,tone=1,sway=(.4,1),fold=.0,droop=0.,aspect=None,kind=None,ny=1,tint=(1,1,1)):
        x0,y0,x1,y1,r=cell(kind or s.k);w=size*(aspect or r)/2;d=unit(np.array(d,float));side=np.array(side,float);side=unit(side-d*(side@d));n=np.cross(side,d);P=[];T=[];W=[]
        for j in range(ny+1):
            t=j/ny;m=base+d*size*t+np.array([0,-1,0])*droop*size*t*t
            for u in((-1,0,1) if fold else(-1,1)): P.append(m+side*w*u+n*(fold*w*abs(u)));T.append([x0+(x1-x0)*(u+1)/2,y1+(y0-y1)*t]);W.append(sway[0]+(sway[1]-sway[0])*t)
        k=3 if fold else 2;F=[]
        for j in range(ny):
            for i in range(k-1): a=j*k+i;F+=[[a,a+1,a+k+1],[a,a+k+1,a+k]]
        P=np.array(P);o=(P-s.c)/s.r;N=unit(unit(o+[0,.25,0])*s.round+n*(np.sign(n@o.mean(0)) or 1)*(1-s.round));depth=np.clip(np.linalg.norm(o,axis=1),0,1);ao=(.42+.58*depth**1.6)*(.86+.14*np.clip(o[:,1]+.4,0,1))
        s.P.append(P);s.N.append(N);s.T.append(T);s.W.append(W);s.C.append((ao*tone)[:,None]*np.array(tint));s.F.append(np.array(F)+s.n);s.n+=len(P)
    def into(s,m,slot=None):
        if s.n: m.add(np.concatenate(s.P),np.concatenate(s.F),slot or 'leaf:'+s.k,N=np.concatenate(s.N),T=np.concatenate(s.T),C=np.concatenate(s.C),W=np.concatenate(s.W))

def grow(rng,trunk,points,step,reach,kill,limit=1500,gravity=0.):
    """nodes, parents: from the trunk's polyline towards points"""
    N=[np.array(p,float) for p in trunk];par=[-1]+list(range(len(trunk)-1));A=np.array(points,float);start=len(trunk)
    for _ in range(400):
        if not len(A) or len(N)>limit: break
        X=np.array(N);D=np.linalg.norm(A[:,None]-X[None],axis=2);i=D.argmin(1);d=D[np.arange(len(A)),i];new=False;first=max(0,int(start*.0))
        for k in np.unique(i[d<reach]):
            if k<first: continue
            v=unit(A[(i==k)&(d<reach)]-X[k]).sum(0);v=unit(v+rng.normal(0,.12,3)+[0,gravity,0]);p=X[k]+v*step
            if np.linalg.norm(np.array(N)-p,axis=1).min()<step*.35: continue
            N.append(p);par.append(int(k));new=True
        A=A[np.linalg.norm(A[:,None]-np.array(N)[None],axis=2).min(1)>kill]
        if not new: reach*=1.35
        if reach>60: break
    return np.array(N),np.array(par)
def radii(N,par,tip,power=2.3,trunk=None):
    r=np.zeros(len(N));ch=[[] for _ in N]
    for i,p in enumerate(par):
        if p>=0: ch[p].append(i)
    order=[0]
    for i in order: order+=ch[i]
    for i in order[::-1]: r[i]=(sum(r[c]**power for c in ch[i]))**(1/power) if ch[i] else tip
    if trunk: r*=np.where(True,1,1)*trunk/r[0]*np.clip((r/r[0]),0,1)**0.0;r=np.maximum(r,tip*.7)
    return r,ch
def branches(m,N,par,r,ch,slot,H,rmin,sides,uv=.8,skip=1,smoothn=1,flare=None,C=None):
    """tubes along the heaviest child, side branches start inside their parent"""
    r0=r[0]
    def sway(i): return float(np.clip((1-r[i]/r0)**1.5*np.clip(N[i][1]/H,0,1)*.55,0,1))
    stack=[(0,-1)]
    while stack:
        i,p=stack.pop();line=[p] if p>=0 else [];k=i
        while True:
            line.append(k);c=sorted(ch[k],key=lambda j:-r[j])
            for j in c[1:]:
                if r[j]>rmin: stack.append((j,k))
            if not c or r[c[0]]<rmin: break
            k=c[0]
        if len(line)<2: continue
        idx=line[::skip]+([line[-1]] if (len(line)-1)%skip else []);path=N[idx].copy();rad=r[idx].copy()
        if p>=0: rad[0]=min(rad[0],r[i]*1.25)
        rad[-1]*=.5 if p>=0 else 1;big=rad.max();n=sides if big>r0*.6 else max(3,int(sides*.75)) if big>r0*.28 else max(3,int(sides*.5))
        W=np.repeat([sway(j) for j in idx],n+1);w0=m.n;circ=max(1,round(2*math.pi*big*uv*1.2));tube(m,slot,path,rad,n,uv=(circ,uv),caps=False,smooth=75,W=W,C=C)
slot('far',.8,0,tex='trees_far',alpha=.45)
FAR=['street_lime','park_oak','olive','umbrella_pine','cypress','date_palm'];FARS=HERE/'work'/'far.json'
def far_cards(id,near):
    d=near.get();h=float(d['P'][:,1].max());hx=[float(abs(d['P'][:,0]).max()),float(abs(d['P'][:,2]).max())];j=json.loads(FARS.read_text()) if FARS.exists() else {};j[id]=dict(hx=hx,h=h);FARS.write_text(json.dumps(j));m=Mesh();k=FAR.index(id)*2;w=d['P'][np.array([g.startswith('bark') for g in d['G']]).nonzero()[0]] if len(d['G'])==len(d['P']) else d['P'][np.unique(d['F'][np.array([g.startswith('bark') for g in d['G']])])];w=w[(w[:,1]<h*.5)&(np.hypot(w[:,0],w[:,2])<1.2)];off=np.array([float(np.median(w[:,2])),float(np.median(w[:,0]))]) if len(w) else np.zeros(2) # the two cards cross where the trunk stands
    for v in(0,1):
        c,r=(k+v)%4,(k+v)//4;e=.004;u0,u1,t0,t1=c/4+e,(c+1)/4-e,r/3+e,(r+1)/3-e;X=np.array([1,0,0]) if v==0 else np.array([0,0,-1]);P=[-X*hx[v],X*hx[v],X*hx[v]+UP*h,-X*hx[v]+UP*h];n=[unit(p*[.25,0,.25]/hx[v]+UP) for p in P];P=[p+(np.array([0,0,off[0]]) if v==0 else np.array([off[1],0,0])) for p in P];m.add(P,[[0,1,2],[0,2,3]],'far',N=n,T=[[u0,t1],[u1,t1],[u1,t0],[u0,t0]],W=[0,0,.5,.5],C=(.80,.80,.80))
    return m
def finish(id,near,mid,far_size,crown,source='made here',extra=None,author='made here (own generator)',licence='CC0-1.0',address='',**k):
    save('plants',id,dict(near=near,mid=mid,**(dict(far=far_cards(id,near)) if id in FAR else {})),sway='alpha of tone (vertex colour)',crown=crown,source=source,author=author,licence=licence,address=address,**k)
EZ=dict(source='branches grown here; leaf picture and bark from ez-tree 1.1.0 (npm @dgreenheck/ez-tree); bark photographs from Poly Haven (CC0): bark_willow_02, bark_brown_02',author='own generator; leaf picture: ez-tree, Daniel Greenheck',licence='MIT',address='https://github.com/dgreenheck/ez-tree')

def crown_points(rng,n,c,r,shell=.55,shape=None,low=-1):
    out=[]
    while len(out)<n:
        p=rng.uniform(-1,1,3);l=np.linalg.norm(p)
        if l>1 or l<shell*rng.random()**.35 or p[1]<low: continue
        q=np.array(c)+p*np.array(r)
        if shape is None or shape(p): out.append(q)
    return np.array(out)
def broadleaf(id,kind,seed,H,clear,cr,ch,trunk_r,npts,card,bark='bark',near_cards=1500,mid_cards=330,step=.42,tip=.012,lean=.0,twist=0.,low=-.75,round_=.72,shell=.55,tones=(.82,1.12),tint=(1,1,1),blobs=0,rmin=.02,droop=.12,meta=EZ):
    rng=np.random.default_rng(seed);cy=H-ch;c=np.array([lean,cy,0]);n=int(clear/step)+1
    trunk=[np.array([lean*(t/n)**1.5+twist*math.sin(t*1.1)*.12*min(1,t/3),clear*t/n,twist*(math.cos(t*.9)-1)*.10*min(1,t/3)]) for t in range(n+1)]
    if blobs: # several rounded masses instead of one egg: how old trees look
        pts=[];cs=[];
        for b in range(blobs):
            a=b*2.4+rng.random()*.6;h=rng.uniform(-.45,.62);rr=math.sqrt(max(0,1-h*h))*rng.uniform(.45,.66)*(1 if b else .1);bc=c+np.array([math.cos(a)*rr*cr,h*ch*.72,math.sin(a)*rr*cr]);br=np.array([cr*.46,ch*.40,cr*.46])*rng.uniform(.85,1.15);pts.append(crown_points(rng,npts//blobs,bc,br,.5));cs.append((bc,br))
        pts=np.concatenate(pts);pts=pts[pts[:,1]>clear*.92]
    else: pts=crown_points(rng,npts,c,(cr,ch,cr),shell,low=low)
    N,par=grow(rng,trunk,pts,step,cr*1.6,step*1.05);r,chi=radii(N,par,tip,2.25,trunk_r)
    r[:3]*=np.array([1.35,1.10,1.02])[:len(r[:3])]
    tips=np.array([i for i in range(len(N)) if i>len(trunk) and r[i]<trunk_r*.26]);
    def level(cards,size,sides,rm,skip):
        m=Mesh();branches(m,N,par,r,chi,bark,H,rm,sides,skip=skip);L=Leaves(kind,c,(cr*1.02,ch*1.05,cr*1.02),round_);g=np.random.default_rng(seed+5);w=np.array([1.6 if not chi[i] else 1. for i in tips]);w=w*(.3+np.linalg.norm((N[tips]-c)/[cr,ch,cr],axis=1));pick_=g.choice(tips,cards,p=w/w.sum())
        for i in pick_:
            o=unit(N[i]-c);d=unit(N[i]-N[par[i]]);d=unit(d*.55+o*.6+g.normal(0,.42,3)+[0,.10-droop,0]);sd=np.cross(d,unit(o+g.normal(0,.55,3)));s=size*g.uniform(.72,1.22);t=g.uniform(*tones);warm=g.uniform(-.05,.05)
            L.card(N[i]-d*s*.16+g.normal(0,.05*size,3),d,sd,s,t,(.45,.95),droop=g.uniform(0,droop),tint=np.array(tint)*[1+warm,1,1-warm],aspect=R[kind][4]*1.12)
        L.into(m);return m
    near=level(near_cards,card,9 if trunk_r<.4 else 11,rmin,1);bark_t=near.get()['F'][near.get()['G']==bark].shape[0]
    mid=level(mid_cards,card*1.95,5,rmin*3.4,2)
    occl=near.get();b=occl['G']==bark;d=pick(occl,b);occlusion(d,20,1.0,.45,True,{bark},.3)
    m2=Mesh();m2.join(d);m2.join(pick(occl,~b))
    finish(id,m2,mid,[round(float(v),2) for v in (np.ptp(occl['P'][:,0]),np.ptp(occl['P'][:,1]))],dict(at=[round(float(v),2) for v in c],radius=[cr,ch,cr],clear=clear),trunk=round(float(r[1]),3),**meta);print('    bark',bark_t,'nodes',len(N))

def cypress(id='cypress',H=9.5,R0=.78,seed=3):
    rng=np.random.default_rng(seed);prof=lambda t:R0*(np.sin(np.pi*min(1,(t*.93+.07))**.62)**.75)*(1-.25*t) # t 0..1 along the height
    def level(n,size,sides,ny):
        g=np.random.default_rng(seed);m=Mesh();tube(m,'bark',[(0,0,0),(0,.5,0),(0,2,0),(.02,H*.8,0)],[.17,.13,.11,.02],sides,uv=(1,.8),caps=False);L=Leaves('cypress',(0,H*.45,0),(R0*1.15,H*.6,R0*1.15),.80)
        core=[(max(.02,prof(t)*.62),.55+t*(H-1.0)) for t in np.linspace(0,.97,7)];lathe(m,'core',core,8 if ny>1 else 5,smooth=80,W=.3)
        for i in range(n):
            t=(i+g.random())/n;t=t**.92;a=i*2.39996+g.normal(0,.2);r=prof(t)*g.uniform(.72,.98);y=.35+t*(H-1.0);o=np.array([math.sin(a),0,math.cos(a)]);d=unit(UP+o*g.uniform(.12,.36)*(1-t*.6)+g.normal(0,.07,3));s=size*g.uniform(.8,1.2)*(1-.62*t**1.5)
            L.card(o*r*.78+UP*(y-s*.22),d,np.cross(d,o)+g.normal(0,.25,3),s,g.uniform(.80,1.25),(.10+.35*t,.18+.5*t),fold=-.35 if ny>1 else 0,ny=1)
        L.into(m);return m
    n=level(1050,1.25,8,2);k=level(330,1.9,5,1)
    finish(id,n,k,[round(2*R0*1.25,2),H],dict(at=[0,H/2,0],radius=[R0,H/2,R0],clear=.3),trunk=.15,author='made here (own generator, drawn leaves); bark via ez-tree',source='made here; bark from ez-tree 1.1.0 (MIT), a Poly Haven photograph (CC0)',licence='CC0-1.0 and MIT',address='https://github.com/dgreenheck/ez-tree')
slot('core',1,0,color=(.06,.09,.045))

def umbrella(id='umbrella_pine',H=11.5,seed=11):
    rng=np.random.default_rng(seed);cr,ch=4.6,1.75;cy=H-ch;c=np.array([.5,cy,.1]);cl=6.6;n=12
    trunk=[np.array([.5*(t/n)**1.7+.10*math.sin(t*.8),cl*t/n,.12*math.sin(t*.6)]) for t in range(n+1)]
    pts=np.array([p for p in crown_points(rng,520,c,(cr,ch,cr),.45,low=-.32)]);N,par=grow(rng,trunk,pts,.5,9,.55,gravity=.05);r,chi=radii(N,par,.012,2.2,.27);r[:3]*=[1.3,1.1,1.03];tips=np.array([i for i in range(len(N)) if i>n+1 and r[i]<.06])
    def level(cards,size,sides,rm,skip):
        m=Mesh();branches(m,N,par,r,chi,'bark_pine',H,rm,sides,skip=skip,uv=.7);L=Leaves('pine',c-[0,ch*.9,0],(cr*1.08,ch*2.0,cr*1.08),.70);g=np.random.default_rng(seed+1);w=.25+np.clip((N[tips][:,1]-cy)/ch+.55,0,2);p=g.choice(tips,cards,p=w/w.sum())
        for i in p:
            o=unit((N[i]-c)/[cr,ch,cr]);d=unit(o*[.75,.2,.75]+UP*.62+g.normal(0,.36,3));s=size*g.uniform(.75,1.2);L.card(N[i]-d*s*.2+g.normal(0,.09,3)*size,d,np.cross(d,o)+g.normal(0,.4,3),s,g.uniform(.80,1.18),(.35,.75),aspect=1.15)
        L.into(m);return m
    a=level(1750,.90,8,.032,1);b=level(430,1.7,5,.05,2);x=a.get()
    finish(id,a,b,[round(float(np.ptp(x['P'][:,0])),2),round(float(np.ptp(x['P'][:,1])),2)],dict(at=[.5,cy,.1],radius=[cr,ch,cr],clear=cl),trunk=.27,**EZ)

def palm(id='date_palm',H=8.6,seed=5,fronds=46,length=3.5):
    rng=np.random.default_rng(seed);n=16;tr=[np.array([.28*(t/n)**2,H*t/n,.06*math.sin(t*.5)]) for t in range(n+1)]
    def frond(L,m,a,el,ln,seg,tone,w=.62,sway=.9,kind='frond',tint=(1,1,1)):
        """a rib that rises and bends down; leaflets stand in a shallow V; two strips either side of the rib"""
        x0,y0,x1,y1,_=cell(kind);ym=(y0+y1)/2;o=np.array([math.sin(a),0,math.cos(a)]);sd=np.array([math.cos(a),0,-math.sin(a)]);p=top+o*.10+UP*(.05+.25*math.sin(el));e=el;P=[];T=[];W=[];Nn=[];C=[];tw=rng.normal(0,.25)
        for j in range(seg+1):
            t=j/seg;d=o*math.cos(e)+UP*math.sin(e);u=np.cross(d,sd);u=u if u[1]>0 or e>1.2 else -u;s2=sd*math.cos(tw*t)+u*math.sin(tw*t);hw=w*(.55+.45*math.sin(min(1,t*1.6)*math.pi/2))
            for k in(-1,0,1): P.append(p+s2*hw*k+u*(.30*hw*abs(k)));T.append([x0+(x1-x0)*t,ym+(y1-y0)/2*k]);W.append(.25+sway*.75*t**1.3);Nn.append(unit(u*.75+s2*k*.25+o*.15+UP*.25));C.append(np.array(tint)*tone*(.62+.38*min(1,t*2.2)))
            p=p+d*ln/seg;e-=(1.15+.55*(1-math.sin(max(0,el))))/seg*(.55+1.0*t)
        F=[]
        for j in range(seg):
            for k in(0,1): q=j*3+k;F+=[[q,q+1,q+4],[q,q+4,q+3]]
        m.add(P,F,'leaf:frond',N=Nn,T=T,C=C,W=W)
    top=tr[-1]
    def level(sides,seg,nf,skip,dates):
        nonlocal rng;rng=np.random.default_rng(seed);m=Mesh();rad=[.27]+[.205-.02*t/n for t in range(1,n+1)];idx=list(range(0,n+1,skip));W=np.repeat([.12*(i/n)**2 for i in idx],sides+1)
        tube(m,'bark_palm',np.array(tr)[idx],np.array(rad)[idx],sides,uv=(2,1.15),caps=False,W=W);lathe(m,'fibre',[(.19,-.55),(.29,-.25),(.31,.0),(.20,.22),(.05,.34)],sides,at=top,W=.12,C=(.8,.8,.8))
        if seg>3: # stumps of cut leaves below the crown
            for i in range(34): a=i*2.39996;y=-.10-i*.022;o=np.array([math.sin(a),0,math.cos(a)]);q=top+UP*y+o*.24;tube(m,'fibre',[q,q+o*.10+UP*.17],[.045,.022],4,W=.12,C=np.array([1.15,1.1,.95])*rng.uniform(.75,1.1),flat=(1.5,.7),caps=False)
        for i in range(nf):
            t=(i+.5)/nf;a=i*2.39996+rng.normal(0,.12);el=1.38-1.75*t**1.15+rng.normal(0,.06);frond(None,m,a,el,length*rng.uniform(.88,1.08)*(1-.12*(t<.15)),seg,rng.uniform(.85,1.15),w=.50 if seg>3 else .56,tint=(1,1,1) if t<.90 else (1.35,1.05,.62))
        for i in range(dates):
            a=i*1.62+.5;o=np.array([math.sin(a),0,math.cos(a)]);p0=top+UP*.05+o*.2;p1=top+o*.62-UP*.10;p2=top+o*.70-UP*.75;tube(m,'dates',[p0,p1,p1*.4+p2*.6+o*.03],[.018,.016,.02],4,C=(1.6,2.1,1.5),W=.2,caps=False)
            for j in range(26 if seg>3 else 5):
                h=rng.random();r=.13*math.sin(math.pi*(h*.8+.15));b=rng.uniform(0,6.28);q=p1*(1-h)+p2*h+np.array([math.cos(b)*r,0,math.sin(b)*r]);s=.026 if seg>3 else .075;lathe(m,'dates',[(0,-s*1.5),(s,-.3*s),(0,s*1.5)],4,at=q,C=np.array([1,1,1])*rng.uniform(.7,1.3),W=.25,smooth=80)
        return m
    a=level(12,7,fronds,1,4);b=level(6,3,30,4,0);x=a.get();k=x['G']=='bark_palm';d=pick(x,k);occlusion(d,20,1.,.5,True,None,.3);a=Mesh().join(d).join(pick(x,~k))
    finish(id,a,b,[round(float(np.ptp(x['P'][:,0])),2),round(float(np.ptp(x['P'][:,1])),2)],dict(at=[.28,H,0],radius=[3.4,2.2,3.4],clear=H-1.5),trunk=.2)

def shrub(id,kind,w,h,n,size,seed,mix=None,mixn=0,nmid=90,up=.5,meta={},box_=None,tones=(.8,1.15),coreC=(1,1,1),aspect=None):
    """a rounded bush; box_: a clipped hedge of that size instead"""
    def level(n,size,mixn):
        g=np.random.default_rng(seed);m=Mesh();c=np.array([0,h*.35,0]);L=Leaves(kind,c,(w/2,h*.65,w/2),.8);M=Leaves(mix,c,(w/2,h*.65,w/2),.8) if mix else None
        if box_: box(m,'core',(box_[0]-.02,h*.94,box_[2]-.20),(0,h*.47,0),0,W=0)
        else: lathe(m,'core',[(w*.10,0),(w*.32,h*.2),(w*.36,h*.45),(w*.22,h*.72),(0,h*.8)],7,smooth=80,C=coreC,W=.15)
        for i in range(n+mixn):
            t=M if i>=n else L;s=size*g.uniform(.75,1.2)
            if box_:
                bx,by,bz=box_;f=g.choice(3,p=[bz*by*2/(bx*by*2+bx*bz+bz*by*2),bx*by*2/(bx*by*2+bx*bz+bz*by*2),bx*bz/(bx*by*2+bx*bz+bz*by*2)]) if True else 0;p=np.array([g.uniform(-.5,.5)*bx,g.uniform(.04,1)*by,g.uniform(-.5,.5)*bz]);o=np.zeros(3)
                if f==0: sg=g.choice([-1,1]);p[0]=sg*(bx/2-.07);o[0]=sg
                elif f==1: sg=g.choice([-1,1]);p[2]=sg*(bz/2-.07);o[2]=sg
                else: p[1]=by-.07;o[1]=1
                d=unit(o*.35+g.normal(0,.6,3)+UP*.35);sd=np.cross(d,o+g.normal(0,.2,3));t.c=p-o*.8;t.r=np.array([.85]*3);b=p-d*s*.5;b=np.clip(b,[-bx/2,0,-bz/2],[bx/2,by,bz/2]);t.card(b,d,sd,s,g.uniform(*tones)*(.62+.38*min(1,p[1]/by*1.6)),(.02,.10))
            else:
                a=i*2.39996;y=(i%n+.5)/n if i<n else g.uniform(.25,1);e=math.asin(min(1,y));o=np.array([math.sin(a)*math.cos(e),math.sin(e),math.cos(a)*math.cos(e)]);p=np.array([o[0]*w*.36,h*.12+o[1]*h*.62,o[2]*w*.36])*g.uniform(.82,1.02);d=unit(o*.8+UP*up+g.normal(0,.35,3));t.card(p-d*s*.25,d,np.cross(d,o)+g.normal(0,.35,3),s,g.uniform(*tones),(.12,.55),aspect=aspect)
        L.into(m)
        if M: M.into(m)
        return m
    a=level(n,size,mixn);b=level(nmid,size*1.6,mixn//5);finish(id,a,b,[round(w,2),round(h,2)],dict(at=[0,h/2,0],radius=[w/2,h/2,w/2],clear=0),**meta)
def tuft(id,parts,seed,r=.0,meta={}):
    """crossed cards standing on the ground: (kind,count,size,spread)"""
    def level(f):
        g=np.random.default_rng(seed);m=Mesh()
        for kind,n,size,sp in parts:
            L=Leaves(kind,(0,-.4,0),(1.2,1.2,1.2),.85)
            for i in range(max(1,int(n*f))):
                a=i*2.39996+g.normal(0,.3);q=np.array([math.sin(a),0,math.cos(a)])*sp*math.sqrt((i+.5)/n);b=g.uniform(0,math.pi);sd=np.array([math.cos(b),0,math.sin(b)]);s=size*g.uniform(.75,1.2);L.card(q-UP*.035,UP+g.normal(0,.10,3),sd,s,g.uniform(.95,1.3),(.0,.9),aspect=1)
            L.into(m)
        return m
    a=level(1);b=level(.4);x=a.get();finish(id,a,b,[round(float(np.ptp(x['P'][:,0])),2),round(float(np.ptp(x['P'][:,1])),2)],None,**meta)
if __name__=='__main__':
    w=sys.argv[1:];do=lambda n:not w or n in w
    if do('street_lime'): broadleaf('street_lime','lime',21,8.2,2.5,2.35,3.0,.15,460,.74,near_cards=1900,mid_cards=430,step=.36,round_=.75,tones=(.85,1.15))
    if do('park_oak'): broadleaf('park_oak','oak',8,13.5,2.6,5.9,5.3,.46,760,1.45,near_cards=2050,mid_cards=440,step=.62,tip=.02,blobs=13,rmin=.085,tones=(.9,1.35))
    if do('olive'): broadleaf('olive','olive',2,4.9,1.15,2.2,1.75,.21,330,.80,near_cards=1500,mid_cards=380,step=.27,tip=.010,twist=1.6,blobs=7,rmin=.016,droop=.25,tones=(.85,1.2),meta=dict(author='made here (own generator, drawn leaves); bark via ez-tree',source='made here; bark from ez-tree 1.1.0 (MIT), a Poly Haven photograph (CC0)',licence='CC0-1.0 and MIT',address='https://github.com/dgreenheck/ez-tree'))
    if do('umbrella_pine'): umbrella()
    if do('cypress'): cypress()
    if do('date_palm'): palm()
    if do('bush'): shrub('bush','ash',1.7,1.25,520,.52,3,meta=EZ,tones=(.8,1.25))
    if do('bougainvillea'): shrub('bougainvillea','bougain',1.9,1.7,420,.52,4,mix='ash',mixn=90,meta=dict(author='made here (own generator, drawn flowers); green sprigs: ez-tree, Daniel Greenheck',source='made here; green sprigs from ez-tree 1.1.0 (MIT)',licence='CC0-1.0 and MIT',address='https://github.com/dgreenheck/ez-tree'),tones=(.85,1.1))
    if do('lavender'): tuft('lavender',[('lavender',16,.62,.26)],5)
    if do('hedge'): shrub('hedge','ash',2.0,1.05,1150,.36,6,box_=(2.0,1.05,.62),meta=EZ,nmid=230,tones=(.75,1.2))
    if do('flowers'): tuft('flowers',[('daisy',18,.42,.42),('grass',8,.26,.42)],7)
    if do('grass_tuft'): tuft('grass_tuft',[('grass',7,.40,.16)],8)
    if do('dry_grass'): tuft('dry_grass',[('drygrass',7,.62,.18)],9)
    (HERE/'work'/'slots_plants.json').write_text(json.dumps(SLOTS))
