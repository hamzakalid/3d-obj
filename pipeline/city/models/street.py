"""The things that stand in the streets, the market, the park and at the sea, built from bars, boxes, turned and bent sheets."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from plants import *
V=dict(wood=(0,128),grey=(128,256),red=(256,320),teal=(320,384),canvas=(384,448),rattan=(448,512),thatch=(512,640),stone=(640,832))
slot('strip',.72,0,tex='street');slot('weave',.75,0,tex='street');slot('cloth',.92,0,tex='street');slot('cloth_paint',.92,0,tex='street',paint=1);slot('stonework',.86,0,tex='street');slot('fruit',.72,0,tex='street');slot('thatch',.98,0,tex='street')
slot('iron',.48,.55,color=(.075,.08,.085));slot('steel',.42,.85,color=(.60,.61,.62));slot('galv',.60,.65,color=(.50,.52,.53));slot('green',.45,.25,color=(.055,.16,.115));slot('paint',.42,.1,color=(.92,.92,.92),paint=1)
slot('white',.48,0,color=(.86,.86,.84));slot('black',.62,0,color=(.045,.045,.05));slot('concrete',.93,0,color=(.55,.53,.50));slot('redp',.40,.1,color=(.62,.055,.035));slot('yellow',.45,.1,color=(.86,.60,.06));slot('rubber2',.9,0,color=(.035,.035,.038));slot('chrome',.18,1,color=(.80,.80,.81));slot('terracotta',.88,0,color=(.60,.29,.17));slot('leather',.55,0,color=(.10,.065,.045))
slot('lamp',.30,0,color=(1.,.93,.78),emit=5);slot('sign',.45,0,tex='signs');slot('signa',.45,0,tex='signs',alpha=.5);slot('signlit',.40,0,tex='signs',emit=5)
for n,c,e in(('red',(.75,.05,.03),6),('amber',(.85,.42,.02),7),('green',(.04,.62,.30),8),('stop',(.75,.05,.03),9),('walk',(.04,.62,.30),10)): slot('light_'+n,.25,0,color=c,emit=e)
slot('light_rear',.25,0,color=(.70,.04,.03),emit=2);slot('light_head',.15,0,color=(.85,.87,.85),emit=1);slot('pane',.06,0,color=(.55,.66,.66),blend=2,opacity=.22);slot('water',.05,0,color=(.16,.34,.36),blend=2,opacity=.62);slot('spray',.25,0,color=(.88,.94,.96),blend=2,opacity=.30)
rng=np.random.default_rng(4)
def band(d,strip,u,v,shift=None):
    """u in strip lengths, v 0..1 across the strip"""
    a,b=V[strip];d['T']=np.c_[u+(rng.random() if shift is None else shift),(a+4+np.clip(v,0,1)*(b-a-8))/1024];return d
def plank(m,size,at=(0,0,0),M=None,strip='wood',slot='strip',bevel=.006,C=None,k=1.2,window=.6):
    """a piece of wood: grain along its longest side, each piece from another place of the picture"""
    t=Mesh();box(t,slot,size,(0,0,0),bevel);d=t.get();P,N=d['P'],np.abs(d['N']);l=int(np.argmax(size));o=[i for i in range(3) if i!=l];w=np.where(N[:,o[0]]>N[:,o[1]],P[:,o[1]]/size[o[1]],P[:,o[0]]/size[o[0]])+.5;s=rng.random()*(1-window);band(d,strip,P[:,l]/k,s+w*window);m.join(d,M,at,C=(rng.uniform(.88,1.10) if C is None else 1)*np.ones(3)*(1 if C is None else np.array(C)));return m
def cloth(m,fn,nu,nv,strip,slot='cloth',ru=1.,double=True,C=None,W=0,v=(0,1)):
    """a sheet of fabric; ru: strip lengths over its width"""
    t=Mesh();grid(t,slot,fn,nu,nv,W=W,C=C,double=double);d=t.get();T=d['T'];band(d,strip,T[:,0]*ru,v[0]+T[:,1]*(v[1]-v[0]),0);return m.join(d)
def turned(m,prof,n=20,at=(0,0,0),strip='stone',slot='stonework',ru=2,smooth=40,M=None,C=None,**k):
    t=Mesh();lathe(t,slot,prof,n,smooth=smooth,**k);d=t.get();R_=max(p[0] for p in prof);v=d['T'][:,1]*ru*1024/(192*2*math.pi*R_);v=np.abs((v+1)%2-1);band(d,strip,d['T'][:,0]*ru,v,0);return m.join(d,M,at,C=C)
def bar(m,path,r,n=6,strip='wood',C=None,**k):
    t=Mesh();tube(t,'strip',path,r,n,uv=(1,1),**k);d=t.get();band(d,strip,d['T'][:,1]*.8,np.abs((d['T'][:,0]*2+1)%2-1)*.35+rng.random()*.6);return m.join(d,C=C)
def panel(m,slot,at,right,up,w,h,px,off=0,S=1024):
    """a flat picture out of the signs sheet: px=(x0,y0,x1,y1)"""
    r=unit(np.array(right,float));u=unit(np.array(up,float));n=np.cross(r,u);c=np.array(at,float)+n*off;x0,y0,x1,y1=[v/S for v in px];m.add([c-r*w/2-u*h/2,c+r*w/2-u*h/2,c+r*w/2+u*h/2,c-r*w/2+u*h/2],[[0,1,2],[0,2,3]],slot,N=[n]*4,T=[[x0,y1],[x1,y1],[x1,y0],[x0,y0]]);return m
def disc(m,slot,at,r,n=20,px=None,M=None,C=None):
    a=np.linspace(0,2*np.pi,n,endpoint=False);P=np.c_[np.cos(a)*r,np.sin(a)*r,np.zeros(n)];P=np.r_[P,[[0,0,0]]];T=np.c_[np.cos(a),-np.sin(a)]*.496+.5;T=np.r_[T,[[.5,.5]]]
    if px: T=(np.array(px[:2])+T*(np.array(px[2:])-px[:2]))/1024
    R=np.eye(3) if M is None else M;m.add(P@R.T+at,[[n,i,(i+1)%n] for i in range(n)],slot,N=[R@[0,0,1.]]*(n+1),T=T,C=C);return m
AUTH=dict(source='made here with own Blender Python',author='made here',licence='CC0-1.0',address='')
def out(id,m,far=0,rays=28,reach=.9,strength=.75,ground=True,extra=None,solid=None,**k):
    d=m.get();sol=solid or {s for s in set(d['G']) if not SLOTS[s].get('blend') and s!='lamp'};a=np.array([g in sol for g in d['G']]);b=pick(d,a);occlusion(b,rays,reach,strength,ground,None,.18);q=Mesh().join(b)
    if (~a).any(): q.join(pick(d,~a))
    L=dict(near=q)
    if far:
        x=q.get();thin=np.array([SLOTS[s].get('blend',0)==0 for s in x['G']]);f_=Mesh().join(decimate(pick(x,thin),far,angle=50));wt=x['G']=='water';L['far']=f_.join(pick(x,wt)) if wt.any() else f_
    L.update(extra or {});save('vehicles' if id=='bicycle' else 'street',id,L,**{**AUTH,**k})
B={}
def thing(f): B[f.__name__]=f;return f
def bolts(m,r,y,n=4,slot='iron'):
    for i in range(n): a=(i+.5)*2*math.pi/n;lathe(m,slot,[(.016,0),(.016,.02),(0,.026)],6,at=(math.sin(a)*r,y,math.cos(a)*r))

@thing
def lamp_street():
    m=Mesh();box(m,'galv',(.34,.03,.34),(0,.015,0),.006);bolts(m,.20,.03,slot='galv');lathe(m,'galv',[(.095,.03),(.085,.12),(.082,1.1),(.070,1.16),(.042,7.0)],12);box(m,'galv',(.10,.32,.03),(0,.68,.072),.008)
    p=[(0,6.95,0),(0,7.25,.02),(0,7.45,.16),(0,7.52,.42),(0,7.54,1.05)];tube(m,'galv',p,[.042,.04,.036,.032,.030],10)
    box(m,'iron',(.24,.075,.62),(0,7.55,1.28),.03);box(m,'galv',(.16,.05,.30),(0,7.60,1.20),.02);box(m,'lamp',(.19,.016,.46),(0,7.507,1.31),.004)
    for i in range(6): box(m,'iron',(.012,.03,.26),(-.06+i*.024,7.60,1.42),0)
    out('lamp_street',m,far=90,lamp=[0,7.48,1.31],light='sign')
@thing
def lamp_lantern():
    m=Mesh();lathe(m,'green',[(.21,0),(.21,.06),(.17,.10),(.165,.42),(.13,.50),(.10,.56),(.11,.60),(.085,.66),(.062,.80),(.045,2.55),(.07,2.60),(.07,2.66),(.045,2.70),(.04,2.95),(.085,3.0),(.03,3.05)],14)
    for i in range(8): a=i*math.pi/4;tube(m,'green',[(math.sin(a)*.066,.82,math.cos(a)*.066),(math.sin(a)*.047,2.5,math.cos(a)*.047)],.008,4,caps=False)
    tube(m,'green',[(-.34,2.63,0),(.34,2.63,0)],.016,8)
    for s in(-1,1): lathe(m,'green',[(0,-.03),(.028,0),(0,.03)],8,at=(s*.35,2.63,0))
    def ring(y,r): return [np.array([sx*r,y,sz*r]) for sx,sz in((-1,-1),(1,-1),(1,1),(-1,1))]
    lo,hi=ring(3.08,.115),ring(3.46,.185)
    for i in range(4):
        j=(i+1)%4;tube(m,'green',[lo[i],hi[i]],.011,5);tube(m,'green',[lo[i],lo[j]],.011,5);tube(m,'green',[hi[i],hi[j]],.014,5);m.add([lo[i]*[.97,1,.97],lo[j]*[.97,1,.97],hi[j]*[.97,1,.97],hi[i]*[.97,1,.97]],[[0,2,1],[0,3,2]],'lamp',C=(1,1,1))
        for k in(-1,1): tube(m,'green',[(0,3.0,0),lo[i]],.010,4,caps=False)
    t=math.pi/4;lathe(m,'green',[(.29,3.465),(.27,3.50),(.10,3.66),(.075,3.68),(.075,3.76),(.03,3.80),(.012,3.86),(.022,3.90),(0,3.94)],4,M=rot('y',45),smooth=30)
    out('lamp_lantern',m,far=160,lamp=[0,3.28,0],light='sign')
@thing
def traffic_light():
    m=Mesh();lathe(m,'iron',[(.12,0),(.12,.30),(.075,.36),(.057,.42),(.052,3.45),(.03,3.48),(0,3.50)],14)
    def head(y,lights,z=.10,side=0,turn=0,r=.10):
        t=Mesh();n=len(lights);h=n*.29+.05;box(t,'black',(.29,h,.16),(0,0,0),.03);box(t,'black',(.44,h+.14,.012),(0,0,-.03),.004)
        for a,b,w,q in((0,(h+.14)/2-.012,.44,.024),(0,-(h+.14)/2+.012,.44,.024)): box(t,'white',(w,q,.004),(a,b,-.022),0)
        for s in(-1,1): box(t,'white',(.024,h+.14,.004),(s*.208,0,-.022),0)
        for i,l in enumerate(lights):
            c=np.array([0,(n-1)/2*.29-i*.29,.082]);lathe(t,'light_'+l,[(r,0),(r*.7,.018),(0,.026)],18,at=c,M=rot('x',90),smooth=80)
            a=np.radians(np.linspace(-20,200,13));P=[[math.cos(x)*(r+.012),math.sin(x)*(r+.012),z2*(1 if z2==0 else .55+.45*max(0,math.sin(x)))] for z2 in(0,.17) for x in a];F=[]
            for j in range(12): F+=[[j,j+1,j+14],[j,j+14,j+13],[j+1,j,j+14],[j+14,j,j+13]]
            t.add(np.array(P)+c,F,'black',smooth=60)
        for s in(-1,1): box(t,'iron',(.04,.03,.12),(0,s*h*.36,-.10),.006)
        m.join(t,rot('y',turn),rot('y',turn)@np.array([0,0,.16])+[0,y,0])
    head(2.95,['red','amber','green'])
    # people's light on the side, looking across the road
    t=Mesh();box(t,'black',(.27,.54,.15),(0,0,0),.03)
    for l,y in(('stop',.13),('walk',-.13)):
        lathe(t,'light_'+l,[(.092,0),(.06,.012),(0,.016)],16,at=(0,y,.077),M=rot('x',90),smooth=80);a=np.radians(np.linspace(0,180,9));P=[[math.cos(x)*.105,y+math.sin(x)*.105,z] for z in(.075,.17) for x in a];F=[]
        for j in range(8): F+=[[j,j+1,j+10],[j,j+10,j+9],[j+1,j,j+10],[j+10,j,j+9]]
        t.add(P,F,'black',smooth=60)
    for y in(-.2,.2): box(t,'iron',(.04,.03,.12),(0,y,-.10),.006)
    R=rot('y',90);m.join(t,R,R@np.array([0,0,.15])+[0,2.25,0]);box(m,'yellow',(.09,.17,.07),(.07,1.08,0),.012);lathe(m,'steel',[(.022,0),(.018,.012),(0,.014)],10,at=(.105,1.06,0),M=rot('z',-90))
    out('traffic_light',m,far=300,lights=dict(red=6,amber=7,green=8,stop=9,walk=10),note='cars see it from +z, walkers from +x')
@thing
def bench():
    m=Mesh();W=1.75;seat=[(.20,.43),(.10,.448),(0,.45),(-.10,.444),(-.19,.43)];back=[(-.262,.55,-14),(-.290,.66,-14),(-.318,.77,-14),(-.342,.875,-12)]
    for z,y in seat: plank(m,(W,.030,.085),(0,y,z),rot('x',(-z)*14),bevel=.008)
    for z,y,a in back: plank(m,(W,.085,.028),(0,y,z),rot('x',a),bevel=.008)
    for x in(-.68,.68):
        tube(m,'iron',[(x,.012,.24),(x,.22,.20),(x,.40,.225),(x,.42,.16),(x,.424,0),(x,.41,-.17),(x,.44,-.235),(x,.70,-.318),(x,.93,-.368)],.021,6,flat=(1.0,.8));tube(m,'iron',[(x,.40,-.17),(x,.20,-.24),(x,.012,-.33)],.021,6);tube(m,'iron',[(x,.40,.21),(x,.56,.25),(x,.655,.20),(x,.67,.05),(x,.655,-.12),(x,.62,-.285)],.017,6,flat=(1.4,.7));tube(m,'iron',[(x,.23,.20),(x,.27,0),(x,.22,-.23)],.013,5)
        for z in(.24,-.33): box(m,'iron',(.07,.014,.09),(x,.007,z),.003)
    tube(m,'iron',[(-.68,.265,0),(.68,.265,0)],.012,5);out('bench',m,far=220,seats=[dict(at=[x,.50,-.06],role='sit') for x in(-.5,0,.5)])
@thing
def bin():
    m=Mesh();lathe(m,'black',[(.19,.10),(.20,.78)],16);lathe(m,'black',[(.20,.80),(.10,.55),(0,.55)],16)
    for i in range(20): a=i*2*math.pi/20;plank(m,(.050,.70,.016),(math.sin(a)*.222,.44,math.cos(a)*.222),rot('y',math.degrees(a)),bevel=0)
    for y in(.13,.75): lathe(m,'iron',[(.234,y),(.238,y+.012),(.234,y+.03),(.21,y+.03)],20)
    lathe(m,'iron',[(.20,.80),(.245,.80),(.245,.83),(.17,.845),(.165,.80)],20);lathe(m,'iron',[(.10,0),(.10,.02),(.04,.03),(.04,.12),(.18,.12)],12)
    for i in range(3): a=i*2.094;tube(m,'iron',[(math.sin(a)*.21,.82,math.cos(a)*.21),(math.sin(a)*.21,1.02,math.cos(a)*.21)],.009,5)
    lathe(m,'iron',[(.25,1.01),(.25,1.03),(.12,1.08),(0,1.09)],20,smooth=50);lathe(m,'iron',[(.0,1.012),(.25,1.01)],20);out('bin',m,far=340)
@thing
def bollard():
    m=Mesh();lathe(m,'iron',[(.10,0),(.10,.04),(.072,.07),(.062,.12),(.055,.72),(.07,.74),(.07,.77),(.052,.79),(.06,.84),(.05,.90),(.028,.94),(0,.95)],14);lathe(m,'white',[(.0572,.62),(.0567,.68)],14);out('bollard',m)
@thing
def hydrant():
    m=Mesh();lathe(m,'redp',[(.15,0),(.15,.04),(.10,.045),(.095,.10),(.09,.48),(.125,.485),(.125,.53),(.10,.535),(.095,.60),(.075,.67),(.035,.71),(.03,.76),(0,.765)],16)
    for a,r,l in((90,.045,.17),(-90,.045,.17),(0,.062,.18)):
        R=rot('y',a)@rot('x',90);lathe(m,'redp',[(r,0),(r,l-.045),(r*1.35,l-.04),(r*1.35,l),(r*.5,l+.005),(r*.45,l+.035),(0,l+.036)],12,at=(0,.39,0),M=R)
    bolts(m,.125,.04,6,'redp');out('hydrant',m)
@thing
def bus_stop():
    m=Mesh();L,D,H=3.8,1.45,2.42
    for x in(-L/2+.08,0,L/2-.08): box(m,'iron',(.08,H,.08),(x,H/2,-D/2+.08),.008);box(m,'iron',(.16,.02,.16),(x,.01,-D/2+.08),.004)
    for s in(-1,1): box(m,'iron',(.07,H-.02,.07),(s*(L/2-.08),H/2,D/2-.30),.008)
    f=lambda u,v:((u-.5)*(L+.3),H+.02+.10*math.sin(v*math.pi)*.9+.05*v,-D/2-.06+v*(D+.22));grid(m,'white',f,1,8);grid(m,'galv',lambda u,v:np.array(f(1-u,v))-[0,.045,0],1,8)
    for v in(0,1): p=[f(u,v) for u in(0,1)];box(m,'iron',(L+.32,.10,.04),(0,p[0][1]-.02,p[0][2]),.008)
    for s in(-1,1):
        q=[f(.5+s*.5,v) for v in np.linspace(0,1,9)];tube(m,'iron',np.array(q)-[0,.022,0],.034,4,flat=(.7,1))
        t=np.array(f(.5,.45))
    for x0,x1 in((-L/2+.12,-.04),(.04,L/2-.12)):
        c=(x0+x1)/2;w=x1-x0;box(m,'iron',(w,.05,.05),(c,.30,-D/2+.08),.004);box(m,'iron',(w,.05,.05),(c,2.12,-D/2+.08),.004);box(m,'pane',(w-.01,1.77,.010),(c,1.21,-D/2+.08),0)
        for k in range(8): box(m,'white',(.05,.05,.002),(x0+w*(k+.5)/8,1.42,-D/2+.088),0)
    s=-1;box(m,'pane',(.010,1.77,D-.52),(-L/2+.08,1.21,-.11),0);box(m,'iron',(.05,.05,D-.45),(-L/2+.08,.30,-.11),.004);box(m,'iron',(.05,.05,D-.45),(-L/2+.08,2.12,-.11),.004)
    # a lit poster box closes the other end
    box(m,'iron',(.14,1.86,D-.42),(L/2-.08,1.21,-.11),.015);panel(m,'signlit',(L/2-.08-.074,1.21,-.11),(0,0,1),(0,1,0),.92,1.62,(256,0,376,168));panel(m,'signlit',(L/2-.08+.074,1.21,-.11),(0,0,-1),(0,1,0),.92,1.62,(256,0,376,168))
    for z in(-.50,-.36,-.22): plank(m,(2.3,.032,.115),(-.45,.46,z),bevel=.008)
    for x in(-1.4,.5): box(m,'iron',(.05,.05,.42),(x,.42,-.40),.006);box(m,'iron',(.05,.40,.05),(x,.21,-.40),.006)
    panel(m,'sign',(0,H-.02+.06,D/2+.185),(1,0,0),(0,1,0),.50,.21,(516,900,764,1020));panel(m,'sign',(-.94,1.35,-D/2+.09),(1,0,0),(0,1,0),.50,.70,(1,1,119,167))
    # the flag at the kerb
    x=L/2+.55;tube(m,'iron',[(x,0,.55),(x,2.95,.55)],.032,8);box(m,'iron',(.03,.44,.62),(x,2.68,.87),.004);panel(m,'sign',(x+.016,2.79,.87),(0,0,-1),(0,1,0),.60,.21,(516,900,764,1020));panel(m,'sign',(x-.016,2.79,.87),(0,0,1),(0,1,0),.60,.21,(516,900,764,1020))
    for s,sg in((1,-1),(-1,1)): panel(m,'sign',(x+s*.0165,2.57,.87),(0,0,sg),(0,1,0),.58,.18,(20,184,470,236))
    out('bus_stop',m,far=420,seats=[dict(at=[x,.53,-.38],role='sit') for x in(-1.2,-.5,.2)])
def crate(m,at,size=(.56,.17,.38),fill=None,M=None,slats=2,strip='wood'):
    t=Mesh();w,h,d=size
    for s in(-1,1):
        for i in range(slats): plank(t,(w,h/slats-.012,.012),(0,h*(i+.5)/slats,s*d/2),bevel=0);plank(t,(.012,h/slats-.012,d),(s*(w/2-.006),h*(i+.5)/slats,0),bevel=0)
        for q in(-1,1): plank(t,(.028,h,.028),(s*(w/2-.024),h/2,q*(d/2-.02)),bevel=0)
    plank(t,(w-.01,.010,d-.01),(0,.012,0),bevel=0)
    if fill is not None:
        a=np.random.default_rng(int(fill*7+at[0]*100)%999);n=(9,7);z=a.normal(0,.007,(n[1]+1,n[0]+1));f=lambda u,v:((u-.5)*(w-.03),h*.80+.052*math.sin(math.pi*u)**.6*math.sin(math.pi*v)**.6+z[round(v*n[1]),round(u*n[0])],(.5-v)*(d-.03));g=Mesh();grid(g,'fruit',f,*n);e=g.get();e['T']=np.c_[(fill*204+6+e['T'][:,0]*192)/1024,(836+(1-e['T'][:,1])*184)/1024];t.join(e)
    m.join(t,M,at)
def awn(m,W,D,H0,H1,z0,strip,ru,slot='cloth',val=.20,nu=None,scal=None):
    """striped roof from the wall side (z0,H0) down to the front, with a scalloped edge"""
    n=nu or 16;f=lambda u,v:((u-.5)*W,H0+(H1-H0)*v-.035*math.sin(math.pi*v)*(.6+.4*math.cos(u*W*7)),z0+D*v);cloth(m,f,n,4,strip,slot,ru)
    k=scal or 16;g=lambda u,v:((u-.5)*W,H1-v*val*(.72+.28*abs(math.sin(u*k*math.pi))),z0+D+.012*math.sin(u*k*2*math.pi)*v);cloth(m,g,k*4,1,strip,slot,ru,W=lambda u,v:.35*v,v=(.1,.9))
@thing
def stall(id='stall',strip='red',fills=(0,1,2,3,4,0,2,1)):
    m=Mesh();W,D=2.6,1.35
    for x in(-W/2+.06,W/2-.06):
        plank(m,(.07,2.42,.07),(x,1.21,-D/2+.06));plank(m,(.07,2.10,.07),(x,1.05,D/2-.06));plank(m,(.05,.05,D-.1),(x,2.06,0));plank(m,(.05,.05,D-.1),(x,.60,0))
    for y,z in((2.40,-D/2+.06),(2.08,D/2-.06),(.62,D/2-.06),(.90,-D/2+.06)): plank(m,(W,.06,.05),(0,y,z))
    for i in range(6): plank(m,(W-.02,.022,D/6-.008),(0,.66+(.30*(5-i)/5),-D/2+D*(i+.5)/6),rot('x',14),C=(.9,.9,.9))
    for i in range(4):
        x=(i-1.5)*.62
        for r in(0,1): z=.33-r*.46;crate(m,(x,.735+(.30*(.36-z)/1.0),z),fill=fills[i+r*4],M=rot('x',14))
    cloth(m,lambda u,v:((u-.5)*(W-.02),.655-v*.60,D/2+.035+.028*math.sin(u*46)*(v*.8+.1)+.02*math.sin(u*17)),44,3,'canvas',ru=1.2,C=(.62,.55,.42),W=lambda u,v:.10*v)
    awn(m,W+.34,D+.62,2.52,2.02,-D/2-.12,strip,1.0)
    for s in(-1,1): cloth(m,lambda u,v:(s*(W/2+.17),2.52-(.50*u)-v*(.10+.0*u),-D/2-.12+(D+.62)*u),6,1,strip,ru=.6,W=lambda u,v:.2*v)
    crate(m,(-.95,.0,-.05),(.56,.26,.38),None,rot('y',8));crate(m,(-.92,.26,-.03),(.56,.17,.38),1,rot('y',-5));crate(m,(1.62,0,.25),(.50,.28,.38),0,rot('y',72))
    t=.06;box(m,'steel',(.30,.05,.24),(.98,1.02,-.33),.01);tube(m,'steel',[(-.35,2.02,.35),(-.35,1.72,.35)],.004,4);lathe(m,'steel',[(.0,0),(.11,.03),(.13,.07)],14,at=(-.35,1.66,.35));lathe(m,'steel',[(.13,.07),(.11,.031),(0,.001)],14,at=(-.35,1.66,.35))
    out(id,m,far=700,reach=1.0,seller=[0,0,-1.05])
@thing
def stall_teal(): stall('stall_teal','teal',(4,2,1,0,3,3,4,1))
@thing
def crate_fruit(): m=Mesh();crate(m,(0,0,0),(.56,.26,.38),None);crate(m,(.01,.26,0),(.56,.17,.38),0,rot('y',4));out('crate_fruit',m)
@thing
def cafe_table():
    m=Mesh();lathe(m,'iron',[(.0,.712),(.33,.715)],24);turned(m,[(.33,.715),(.345,.72),(.345,.742),(.335,.748),(0,.748)],28,ru=1,C=(1.15,1.15,1.18));lathe(m,'iron',[(.055,.71),(.028,.66),(.026,.16),(.05,.12)],12)
    for i in range(3): a=i*2.094+.5;s,c=math.sin(a),math.cos(a);tube(m,'iron',[(s*.02,.16,c*.02),(s*.12,.12,c*.12),(s*.22,.035,c*.22),(s*.27,.012,c*.27)],[.020,.018,.016,.022],7)
    for x,z in((.12,.06),(-.13,-.07)): lathe(m,'white',[(.0,.752),(.045,.752),(.07,.765),(.072,.768),(.045,.760)],12,at=(x,0,z));lathe(m,'white',[(.024,.758),(.034,.79),(.037,.815),(.033,.815),(.028,.79),(0,.785)],12,at=(x,0,z));lathe(m,'leather',[(.034,.806),(0,.806)],10,at=(x,0,z))
    out('cafe_table',m,far=160)
@thing
def cafe_chair():
    m=Mesh();a=np.linspace(0,2*np.pi,17);o=lambda t:((abs(math.cos(t))**.8*math.copysign(1,math.cos(t)))*.215,(abs(math.sin(t))**.8*math.copysign(1,math.sin(t)))*.205)
    t=Mesh();P=[[o(x)[0]*k,.455-.012*(1-k),o(x)[1]*k] for k in(0,.5,1) for x in a];F=[]
    for i in range(2):
        for j in range(16): q=i*17+j;F+=[[q,q+18,q+1],[q,q+17,q+18]]
    for g,s in((F,1),([f[::-1] for f in F],-1)): t.add(P,g,'weave',smooth=80)
    d=t.get();band(d,'rattan',d['P'][:,0]*1.1,np.abs((d['P'][:,2]*3.2+1)%2-1),0);m.join(d);bar(m,[(o(x)[0],.452,o(x)[1]) for x in a[:-1]],.013,6,closed=True)
    for sx in(-1,1):
        bar(m,[(sx*.165,.44,.15),(sx*.185,.22,.175),(sx*.20,.0,.20)],.0125,6);bar(m,[(sx*.20,0,-.235),(sx*.185,.22,-.195),(sx*.175,.45,-.165),(sx*.178,.66,-.205),(sx*.15,.84,-.25)],.0125,6);bar(m,[(sx*.178,.23,.17),(sx*.185,.235,-.19)],.008,5)
    bar(m,[(-.15,.84,-.25),(-.11,.885,-.262),(0,.90,-.268),(.11,.885,-.262),(.15,.84,-.25)],.0125,6);bar(m,[(-.18,.24,.17),(.18,.24,.17)],.008,5);bar(m,[(-.176,.58,-.19),(0,.58,-.215),(.176,.58,-.19)],.009,5)
    cloth(m,lambda u,v:((u-.5)*.31*(1-.10*v),.585+v*.27,-.205-.055*v-.022*math.sin(math.pi*u)),6,4,'rattan','weave',.35)
    out('cafe_chair',m,far=260,reach=.5,seats=[dict(at=[0,.53,-.03],role='sit')])
def umbrella_(m,r,H,rib=8,strip='canvas',slot='cloth_paint',tilt=0,ru=None,wood=True):
    n=rib;top=H;low=H-r*.42;t=Mesh()
    for i in range(n):
        a0,a1=i*2*math.pi/n,(i+1)*2*math.pi/n;p=lambda a,k,y:np.array([math.sin(a)*r*k,y,math.cos(a)*r*k])
        f=lambda u,v:(lambda k:p(a0,k,0)*(1-u)+p(a1,k,0)*u+UP*(top-(top-low)*k**1.18-.05*r*math.sin(math.pi*u)*k*k))(max(v,.02))
        cloth(t,f,3,4,strip if ru else 'canvas',slot,(ru or 1)/n);g=lambda u,v:np.array(f(u,1))+[0,-v*.16*(1-.35*math.sin(math.pi*u)**2),0];cloth(t,g,4,1,strip if ru else 'canvas',slot,(ru or 1)/n,W=lambda u,v:.4*v)
        (bar(t,[p(a0,.03,top-.035),p(a0,.97,low+.004)],.009,4,caps=False) if wood else tube(t,'white',[p(a0,.03,top-.035),p(a0,.97,low+.004)],.009,4,caps=False));tube(t,'white',[(0,top-r*.42,0),p(a0,.52,top-(top-low)*.52**1.18-.02)],.006,4,caps=False)
    lathe(t,'iron',[(.05,top-.02),(.045,top+.03),(.012,top+.05),(0,top+.12)],8);m.join(t)
@thing
def parasol():
    m=Mesh();umbrella_(m,1.45,2.75);tube(m,'white',[(0,.05,0),(0,2.72,0)],.024,8);lathe(m,'concrete',[(.30,0),(.30,.05),(.27,.08),(.05,.09),(.045,.32),(0,.32)],16);out('parasol',m,far=200,paint=[.80,.30,.16],reach=1.2,strength=.5)
@thing
def beach_umbrella(): m=Mesh();umbrella_(m,1.05,2.15,strip='teal',slot='cloth',ru=1,wood=False);tube(m,'white',[(0,-.35,0),(0,2.12,0)],.016,8);out('beach_umbrella',m,far=300,strength=.5)
@thing
def lounger():
    m=Mesh()
    for i in range(9): plank(m,(.60,.022,.105),(0,.33,.88-i*.125),bevel=.005,strip='wood')
    for i in range(6): a=math.radians(38);plank(m,(.60,.022,.105),(0,.345+math.sin(a)*(i+.5)*.122,-.18-math.cos(a)*(i+.5)*.122),rot('x',38),bevel=.005)
    for s in(-1,1):
        plank(m,(.035,.075,1.98),(s*.325,.29,.0),bevel=.006);plank(m,(.030,.05,.74),(s*.285,.545,-.455),rot('x',38),bevel=.005)
        for z in(.84,-.80): plank(m,(.05,.28,.06),(s*.325,.14,z),bevel=.006)
    cloth(m,lambda u,v:((u-.5)*.56,.35+.018*math.sin(math.pi*u)**.4+(0 if v<.60 else (v-.60)*.97*2*.62),.93-(v*1.84 if v<.60 else 1.10+(v-.60)*2*.76)),4,16,'canvas','cloth_paint',.6,double=False)
    out('lounger',m,far=200,paint=[.92,.90,.84],seats=[dict(at=[0,.45,-.10],role='recline')])
@thing
def planter():
    m=Mesh();turned(m,[(.36,0),(.38,.03),(.46,.10),(.50,.46),(.53,.48),(.54,.56),(.50,.57),(.46,.56),(.45,.50)],26,ru=1);lathe(m,'soil',[(.455,.50),(0,.52)],16)
    L=Leaves('ash',(0,.45,0),(.62,.62,.62),.8);g=np.random.default_rng(3)
    for i in range(150):
        a=i*2.39996;e=math.asin(min(1,(i+.5)/150));o=np.array([math.sin(a)*math.cos(e),math.sin(e),math.cos(a)*math.cos(e)]);q=np.array([0,.50,0])+o*[.33,.36,.33]*g.uniform(.6,1);d=unit(o+UP*.4+g.normal(0,.35,3));L.card(q-d*.08,d,np.cross(d,o)+g.normal(0,.3,3),.36*g.uniform(.8,1.2),g.uniform(.8,1.25),(.05,.3))
    L.into(m);x=Leaves('daisy',(0,.2,0),(.9,.9,.9),.8)
    for i in range(12): a=i*2.4;x.card(np.array([math.sin(a)*.34,.50,math.cos(a)*.34]),UP+[math.sin(a)*.5,0,math.cos(a)*.5],(math.cos(a),0,-math.sin(a)),.34,1.1,(.02,.3),aspect=1)
    x.into(m);out('planter',m,far=130,solid={'stonework','soil'},source='stone made here; leaves from ez-tree (MIT) and drawn here',author='made here; leaf picture: ez-tree, Daniel Greenheck',licence='CC0-1.0 and MIT',address='https://github.com/dgreenheck/ez-tree')
@thing
def fountain():
    m=Mesh();n=40;turned(m,[(2.62,0),(2.62,.10),(2.50,.12),(2.46,.18),(2.46,.40),(2.56,.45),(2.60,.50),(2.60,.55),(2.52,.58),(2.24,.58),(2.18,.55),(2.18,.12),(0,.12)],n,ru=4,smooth=35)
    turned(m,[(.55,.12),(.55,.30),(.46,.36),(.30,.42),(.22,.60),(.20,.95),(.26,1.05),(.34,1.10),(.62,1.18),(.92,1.34),(1.0,1.42),(1.0,1.48),(.95,1.49),(.80,1.42),(.40,1.34),(.18,1.33)],28,ru=2,smooth=50)
    turned(m,[(.18,1.33),(.20,1.42),(.12,1.52),(.11,1.80),(.18,1.88),(.38,1.96),(.50,2.06),(.50,2.10),(.46,2.10),(.30,2.03),(.08,2.02),(.07,2.18),(.12,2.24),(.10,2.32),(.03,2.38),(0,2.40)],22,ru=1,smooth=50)
    lathe(m,'water',[(2.19,.44),(0,.44)],n);lathe(m,'water',[(.955,1.455),(0,1.455)],24);lathe(m,'water',[(.47,2.075),(0,2.075)],18)
    for r,y,y1,q,k in((1.0,1.47,.45,.30,14),(.50,2.09,1.46,.16,8)): # thin falling sheets
        for i in range(k):
            a=i*2*math.pi/k+.1;w=.16 if r>.6 else .11
            def f(u,v,a=a): b=a+(u-.5)*w/r*(1-.25*v);t=v;R=r+q*math.sqrt(t)*.55;return (math.sin(b)*R,y-(y-y1)*t*t if t<1 else y1,math.cos(b)*R)
            grid(m,'spray',f,2,7,C=lambda u,v:(1,1,1))
    for i in range(6): a=i*math.pi/3;p=[(math.sin(a)*(.0+.02+.30*t),2.36+1.5*t*.62-2.1*t*t*.62,math.cos(a)*(.02+.30*t)) for t in np.linspace(0,1,7)];tube(m,'spray',p,[.012,.012,.013,.015,.018,.022,.026],5,caps=False)
    out('fountain',m,far=700,reach=1.4,water=[0,.44,0],radius=2.62)
@thing
def bike_rack():
    m=Mesh()
    for i in range(5):
        x=(i-2)*.75;tube(m,'steel',[(x,0,-.36),(x,.62,-.36)]+[(x,.62+math.sin(a)*.16,-.20-math.cos(a)*.16) for a in np.radians([30,60,90])]+[(x,.78,.20)]+[(x,.62+math.cos(a)*.16,.20+math.sin(a)*.16) for a in np.radians([30,60,90])]+[(x,0,.36)],.024,8,caps=False)
        for z in(-.36,.36): lathe(m,'steel',[(.06,0),(.055,.012),(.024,.014)],10,at=(x,0,z))
    out('bike_rack',m,far=120)
def pole(m,h,r=.03): tube(m,'galv',[(0,0,0),(0,h,0)],r,8);lathe(m,'black',[(r*1.05,h-.005),(r*.9,h+.015),(0,h+.018)],8);box(m,'galv',(.13,.012,.13),(0,.006,0),.003)
def roundsign(id,px,sq=False):
    m=Mesh();pole(m,2.75);y=2.42;r=.30
    if sq:
        k=np.radians(np.linspace(0,90,4));c=[(sx,sy) for sx,sy in((1,1),(-1,1),(-1,-1),(1,-1))];poly=[(sx*(r-.045)+.045*math.cos(a+i*math.pi/2),sy*(r-.045)+.045*math.sin(a+i*math.pi/2)) for i,(sx,sy) in enumerate(c) for a in k];prism(m,'galv',poly,.012,(0,y,.045));q=np.array(poly);T=(np.array(px[:2])+(np.c_[q[:,0],-q[:,1]]/(2*r)*.985+.5)*256)/1024;m.add(np.c_[q[:,0],q[:,1]+y,np.full(len(q),.0522)],[[0,i,i+1] for i in range(1,len(q)-1)],'sign',N=[[0,0,1]]*len(q),T=T)
    else: lathe(m,'galv',[(0,-.006),(r,-.006),(r,.006),(0,.006)],28,at=(0,y,.045),M=rot('x',90));disc(m,'sign',(0,y,.0522),r,28,px)
    for s in(-.14,.14): box(m,'galv',(.10,.03,.05),(0,y+s,.018),.004)
    out(id,m,far=60)
@thing
def sign_noentry(): roundsign('sign_noentry',(0,640,256,896))
@thing
def sign_30(): roundsign('sign_30',(512,640,768,896))
@thing
def sign_crossing(): roundsign('sign_crossing',(256,640,512,896),True)
@thing
def sign_parking(): roundsign('sign_parking',(768,640,1024,896),True)
@thing
def sign_harbour():
    m=Mesh();pole(m,2.9,.035);box(m,'galv',(.95,.23,.02),(.50,2.68,0),.004);panel(m,'sign',(.50,2.68,.0105),(1,0,0),(0,1,0),.93,.215,(6,900,506,1020));panel(m,'sign',(.50,2.68,-.0105),(-1,0,0),(0,1,0),.93,.215,(6,900,506,1020));out('sign_harbour',m,note='the plate can carry any street name: one picture 512 x 128')
@thing
def fence_iron():
    m=Mesh();L=2.0;box(m,'iron',(.06,1.38,.06),(-L/2,.69,0),.006);lathe(m,'iron',[(.045,1.38),(.05,1.40),(.02,1.43),(.036,1.48),(0,1.53)],8,at=(-L/2,0,0))
    for y in(.16,1.10): box(m,'iron',(L,.035,.014),(0,y,0),0)
    for i in range(15):
        x=-L/2+L*(i+1)/16;tube(m,'iron',[(x,.05,0),(x,1.22,0)],.0085,4,caps=False);lathe(m,'iron',[(.008,1.21),(.022,1.25),(0,1.34)],4,at=(x,0,0))
    out('fence_iron',m,far=120,length=2.0,note='repeat every 2 m along x; the post stands at -1')
@thing
def railing_sea():
    m=Mesh();L=2.0
    prism(m,'white',[(.10,0),(.10,.02),(.035,.04),(.028,.98),(-.028,.98),(-.05,.04),(-.10,.02),(-.10,0)],.05,(-L/2,0,0),rot('y',90),smooth=40)
    for i in range(4): tube(m,'steel',[(-L/2,.22+i*.19,.0),(L/2,.22+i*.19,.0)],.010,6,caps=False)
    plank(m,(L,.045,.11),(0,1.0,0),bevel=.014,window=.9);out('railing_sea',m,far=70,length=2.0,note='repeat every 2 m along x; the post stands at -1')
@thing
def awning(id='awning',strip='red'):
    m=Mesh();awn(m,3.0,1.25,.0,-.55,.03,strip,1.4,scal=18,val=.22)
    for s in(-1,1): tube(m,'white',[(s*1.44,-.05,.02),(s*1.44,-.57,1.25)],.014,6);tube(m,'white',[(s*1.44,-.62,.02),(s*1.44,-.57,1.25)],.012,6)
    tube(m,'white',[(-1.48,-.565,1.262),(1.48,-.565,1.262)],.018,8);box(m,'white',(3.02,.10,.09),(0,.03,.045),.02);out(id,m,ground=False,strength=.5,mount='wall: z = 0 is the wall, y = 0 the upper edge; hang at about 2.9 m')
@thing
def awning_teal(): awning('awning_teal','teal')
@thing
def awning_plain():
    m=Mesh();awn(m,3.0,1.25,.0,-.55,.03,'canvas',1.4,slot='cloth_paint',scal=18,val=.22)
    for s in(-1,1): tube(m,'white',[(s*1.44,-.05,.02),(s*1.44,-.57,1.25)],.014,6);tube(m,'white',[(s*1.44,-.62,.02),(s*1.44,-.57,1.25)],.012,6)
    tube(m,'white',[(-1.48,-.565,1.262),(1.48,-.565,1.262)],.018,8);box(m,'white',(3.02,.10,.09),(0,.03,.045),.02);out('awning_plain',m,ground=False,strength=.5,paint=[.15,.30,.20],mount='wall: z = 0 is the wall, y = 0 the upper edge; hang at about 2.9 m')
@thing
def aircon():
    m=Mesh();box(m,'white',(.82,.56,.29),(0,.36,.22),.018);lathe(m,'black',[(.205,.0),(0,.0)],22,at=(-.14,.36,.366),M=rot('x',90))
    for r in(.21,.165,.12,.075,.035): lathe(m,'white',[(r+.005,.010),(r,.018),(r-.005,.010)],22 if r>.1 else 12,at=(-.14,.36,.360),M=rot('x',90))
    for i in range(6): a=i*math.pi/3;R=rot('z',math.degrees(a));box(m,'white',(.012,.21,.006),R@np.array([0,.105,0])+[-.14,.36,.376],0,R)
    for i in range(5): R=rot('z',i*72);m.add([R@np.array(p)+[-.14,.36,.3675] for p in((-.03,.03,0),(.05,.03,.004),(.09,.17,.006),(-.02,.19,0))],[[0,1,2],[0,2,3]],'galv')
    for i in range(9): box(m,'white',(.15,.010,.010),(.30,.18+i*.045,.367),0)
    for s in(-.28,.28): box(m,'galv',(.035,.035,.42),(s,.06,.21),.003);box(m,'galv',(.035,.40,.035),(s,-.12,.018),.003);tube(m,'galv',[(s,-.28,.03),(s,.05,.36)],.012,4)
    tube(m,'white',[(.38,.22,.10),(.44,.18,.10),(.45,.02,.06),(.45,-.35,.03)],.022,7);out('aircon',m,ground=False,mount='wall: z = 0 is the wall')
@thing
def dish():
    m=Mesh();R=rot('x',-32);c=np.array([0,1.02,.10]);p=[(r,.62*r*r) for r in np.linspace(0.001,.40,7)]
    t=Mesh();lathe(t,'galv',[(r,y-.012) for r,y in p],24,smooth=80,M=rot('x',90));lathe(t,'white',p[::-1],24,smooth=80,M=rot('x',90));lathe(t,'white',[(.398,.095),(.408,.098),(.402,.105)],24,M=rot('x',90));tube(t,'galv',[(0,-.38,.10),(0,-.30,.36),(0,-.06,.46)],.010,5);lathe(t,'black',[(.0,0),(.028,.0),(.028,.05),(.018,.06),(.018,.12),(0,.12)],10,at=(0,-.02,.42),M=rot('x',90));box(t,'galv',(.10,.16,.06),(0,0,-.04),.008);m.join(t,R,c)
    tube(m,'galv',[(0,0,0),(0,1.02,0)],.022,8);box(m,'galv',(.22,.012,.22),(0,.006,0),.003)
    for a in(0,120,240): q=rot('y',a)@np.array([0,0,.32]);tube(m,'galv',[(0,.55,0),q],.010,4)
    out('dish',m,far=110,mount='roof')
@thing
def water_tank():
    m=Mesh();h=.55;P=[(.0,h+.03),(.52,h+.03),(.56,h+.06)]
    for i in range(6): y=h+.10+i*.19;P+=[(.575,y),(.575,y+.10),(.555,y+.125),(.555,y+.165)]
    P+=[(.56,h+1.26),(.50,h+1.36),(.30,h+1.44),(.22,h+1.45),(.22,h+1.50),(.20,h+1.52),(0,h+1.53)];lathe(m,'white',P,26,smooth=45,C=(.92,.95,1.0))
    for x in(-.42,.42):
        for z in(-.42,.42): box(m,'galv',(.05,h,.05),(x,h/2,z),.004)
        box(m,'galv',(.05,.05,1.0),(x,h,0),.004);tube(m,'galv',[(x,.05,-.42),(x,h-.05,.42)],.012,4)
    for z in(-.42,-.14,.14,.42): box(m,'galv',(1.0,.04,.05),(0,h+.018,z),.004)
    tube(m,'galv',[(.57,h+.16,0),(.68,h+.16,0),(.70,h+.12,0),(.70,.05,0),(.70,.03,.3),(.70,.03,.9)],.016,6);out('water_tank',m,far=420,mount='roof')
@thing
def kiosk():
    m=Mesh();W,D,H=2.5,1.9,2.45;z=D/2
    box(m,'iron',(W+.06,.10,D+.06),(0,.05,0),.01);box(m,'paint',(W,.86,.07),(0,.53,z-.035),.008);box(m,'paint',(W,H-.1,.07),(0,H/2+.05,-z+.035),.008)
    for s in(-1,1): box(m,'paint',(.07,H-.1,D-.14),(s*(W/2-.035),H/2+.05,0),.008);box(m,'paint',(.16,H-.1,.08),(s*(W/2-.08),H/2+.05,z-.04),.01)
    for s in(-1,1):
        for y0,h in((.17,.62),(.98,1.30)): # raised frames on the panels
            for k in(-1,1): box(m,'paint',(.02,h,.05),(s*(W/2+.006),y0+h/2,k*(D/2-.22)),.004);box(m,'paint',(.02,.05,D-.40),(s*(W/2+.006),y0+h/2+k*(h/2),0),.004)
    for x in(-.62,.0,.62):
        for k in(-1,1): box(m,'paint',(.05,.56,.02),(x+k*.255,.54,z+.006),.004);box(m,'paint',(.56,.05,.02),(x,.54+k*.27,z+.006),.004)
    plank(m,(W+.02,.045,.52),(0,.985,z+.06),bevel=.01,window=.9);box(m,'paint',(W,.24,.09),(0,H-.07,z-.045),.008);box(m,'black',(W-.14,.02,D-.14),(0,.11,0),0);box(m,'white',(W-.14,.02,D-.14),(0,H-.02,0),0)
    # shelves with goods
    g=np.random.default_rng(6);cols=[(.75,.12,.10),(.95,.70,.12),(.10,.35,.55),(.12,.45,.28),(.90,.88,.80),(.85,.42,.12),(.45,.12,.35)]
    for y in(1.12,1.46,1.80):
        plank(m,(W-.2,.025,.26),(0,y,-z+.22),bevel=0);x=-W/2+.18
        while x<W/2-.50:
            c=cols[g.integers(7)];w=g.uniform(.07,.13);h=g.uniform(.12,.26);k=int(g.integers(1,4))
            for j in range(k): 
                if g.random()<.5: box(m,'white',(w,h,.12),(x+w/2,y+.013+h/2,-z+.22),0,C=np.array(c)/.86)
                else: lathe(m,'white',[(w*.42,0),(w*.42,h*.7),(w*.16,h*.86),(w*.16,h),(0,h)],8,at=(x+w/2,y+.013,-z+.22),C=np.array(c)/.86)
                x+=w+.008
            x+=.03
    for i in range(9): x=-.98+i*.245;c=cols[i%7];box(m,'white',(.20,.27,.012),(x,.98-.20,z+.30),0,rot('x',-14),C=np.array(c)/.86);box(m,'white',(.15,.05,.004),(x,.86,z+.330),0,rot('x',-14))
    box(m,'galv',(W-.1,.012,.05),(0,.645,z+.30),0);tube(m,'galv',[(-W/2+.1,.62,z+.05),(-W/2+.1,.64,z+.33),(W/2-.1,.64,z+.33),(W/2-.1,.62,z+.05)],.008,4)
    crate(m,(.80,1.01,z+.02),(.50,.13,.30),0);crate(m,(.22,1.01,z+.02),(.50,.13,.30),1);lathe(m,'pane',[(.085,1.01),(.09,1.24),(.06,1.27)],12,at=(-.85,0,z+.05));lathe(m,'yellow',[(.075,1.012),(.08,1.18),(0,1.20)],10,at=(-.85,0,z+.05));lathe(m,'redp',[(.065,1.27),(.065,1.30),(0,1.31)],10,at=(-.85,0,z+.05))
    # roof
    box(m,'iron',(W+.30,.07,D+.30),(0,H+.04,0),.015);t=Mesh();lathe(t,'paint',[(.98,0),(.94,.05),(.70,.22),(.20,.38),(.12,.40),(.12,.46),(0,.50)],4,M=rot('y',45),smooth=20);m.join(t,np.diag([(W+.2)/1.38,1,(D+.2)/1.38]),(0,H+.075,0))
    awn(m,W-.02,.80,H-.13,H-.42,z+.01,'red',1.2,scal=14,val=.16);box(m,'iron',(1.06,.42,.05),(0,H+.27,D/2+.10),.01);panel(m,'signlit',(0,H+.27,D/2+.1255),(1,0,0),(0,1,0),1.0,.375,(772,934,1020,1024-6))
    out('kiosk',m,far=900,paint=[.07,.24,.19],seller=[0,.12,.1],reach=1.1)
@thing
def slide():
    m=Mesh();H=1.55
    for x in(-.36,.36):
        for z in(-.42,.42): tube(m,'paint',[(x,0,z),(x,H+.95,z)],.035,10);lathe(m,'yellow',[(.045,-.01),(.05,.02),(.03,.055),(0,.065)],10,at=(x,H+.95,z))
        for y in(.32,.62,.92): tube(m,'paint',[(x,H+y,-.42),(x,H+y,.42)],.017,6)
        tube(m,'paint',[(x*.86,0,-1.02),(x*.86,H+.0,-.46)],.022,8);tube(m,'paint',[(x*.86,.42,-1.16),(x*.86,H+.42,-.62),(x*.86,H+.60,-.44)],.016,6);tube(m,'paint',[(x*.86,.42,-1.16),(x*.86,.42,-.87)],.014,6)
    for i in range(6): y=H*(i+.7)/6.5;z=-1.02+.56*y/H;plank(m,(.60,.03,.13),(0,y,z),bevel=.006)
    for i in range(6): plank(m,(.72,.035,.135),(0,H-.02,-.36+i*.145),bevel=.006)
    c=lambda t:(H+.0-(H-.30)*(t*1.10 if t<.80 else .88+(1-(1-(t-.80)/.20)**2)*.12) if t>0 else H,.42+2.35*t)
    def ch(u,v): y,z=c(v);x=(u-.5)*2;return (.27*math.copysign(min(1,abs(x)*1.55),x),y+(max(0,abs(x)-.62)/.38)*.20,z)
    grid(m,'steel',ch,10,14,smooth=50);grid(m,'yellow',lambda u,v:np.array(ch(1-u,v))-[0,.014,0],10,14,smooth=50)
    for s in(0,1): tube(m,'yellow',[np.array(ch(s,v))+[0,.004,0] for v in np.linspace(0,1,12)],.020,6)
    for x in(-.24,.24): tube(m,'paint',[(x,0,2.45),(x,.34,2.45)],.022,8)
    tube(m,'paint',[(-.30,H+.80,.42),(.30,H+.80,.42)],.02,6);out('slide',m,far=320,paint=[.70,.10,.06],path=[[0,round(c(t)[0],3),round(c(t)[1],3)] for t in np.linspace(0,1,8)])
@thing
def swing():
    m=Mesh();H=2.25;L=1.75
    for s in(-1,1):
        for z in(-.95,.95): tube(m,'paint',[(s*L*1.06,0,z),(s*L,H,0)],.038,10);lathe(m,'iron',[(.07,0),(.07,.015),(.04,.02)],10,at=(s*L*1.06,0,z))
        tube(m,'paint',[(s*L*1.03,1.05,-.51),(s*L*1.03,1.05,.51)],.022,8)
    tube(m,'paint',[(-L-.08,H,0),(L+.08,H,0)],.042,12);piv=[]
    for x in(-.75,.75):
        for q in(-.23,.23): box(m,'steel',(.03,.07,.05),(x+q,H-.055,0),.004)
        piv.append([x,H-.09,0])
    t=Mesh();l=H-.09-.46
    for q in(-.23,.23):
        for i in range(14): y0=-l*i/14;tube(t,'steel',[(q,y0,0),(q,y0-l/14*.96,0)],.0065,4,caps=False,flat=(1.7,.5) if i%2 else (.5,1.7))
    a=np.linspace(-1,1,7);grid(t,'rubber2',lambda u,v:((u-.5)*.48,-l-.035*math.cos((u-.5)*math.pi),(.5-v)*.19),8,1);grid(t,'rubber2',lambda u,v:((u-.5)*.48,-l-.017-.035*math.cos((u-.5)*math.pi),(v-.5)*.19),8,1)
    for z in(-.095,.095): grid(t,'rubber2',lambda u,v:((u-.5)*.48*(1 if z>0 else -1),-l-.017*(1-v)-.035*math.cos((u-.5)*math.pi),z),8,1)
    out('swing',m,far=140,paint=[.08,.22,.42],extra=dict(seat=t),swings=piv,note='level "seat" hangs from each point in `swings` and turns about x',seats=[dict(at=[x,.50,0],role='swing') for x in(-.75,.75)])
@thing
def boat():
    m=Mesh();L=4.5;hw=lambda t:.80*max(0,1-abs((t-.44)/.60)**2.6)**.62 if t<1 else 0
    w=lambda t:.80*(math.sin(math.pi*min(1,.30+.70*t))**.72) if t>.2857 else .80*(.74+.26*math.sin(t/.2857*math.pi/2));sh=lambda t:.62+.34*t**3+.10*(1-t)**3;keel=lambda t:.10+.45*max(0,t-.72)**2/.0784*.72+.05*(1-t)**2
    def hull(u,v,inn=0): # u from the left edge over the keel to the right edge, v from stern to bow
        t=v;x=(u-.5)*2;s=abs(x);b=max(w(t)-inn,.012);k=keel(t)+inn*1.2;h=sh(t);e=s**.80;X=b*math.sin(min(1,e)*math.pi/2)**.85;Y=k+(h-k)*(s**2.2)*(.62+.38*s);return (math.copysign(X,x),Y,-L/2+L*t+ (.10*(Y-k) if t>.9 else 0))
    n=18;S=7
    for sd in(0,1): # planks: each overlaps the next, so that the hull shows lines
        for j in range(S):
            a,b=j/S,(j+1)/S+.012
            def pl(u,v,a=a,b=b): q=(a+(b-a)*u)*.5;x=(.5-q) if sd else(.5+q);p=np.array(hull(x,v));o=.012*(1-u);n_=np.array([math.copysign(1,x-.5)*.6,-.5,0]);return p+n_*o
            t=Mesh();grid(t,'paint' if j>1 else 'strip',(lambda u,v:pl(u,v)) if not sd else (lambda u,v:pl(1-u,v)),1,n);d=t.get()
            if j<=1: band(d,'grey',d['P'][:,2]*.6,d['T'][:,0],0);d['C']=d['C']*[.45,.16,.12]
            m.join(d)
    t=Mesh();grid(t,'strip',lambda u,v:hull(1-u,v,.022),14,n);d=t.get();band(d,'wood',d['P'][:,2]*.6,np.abs((d['T'][:,0]*9)%2-1),0);m.join(d)
    q=[np.array(hull(0,v)) for v in np.linspace(0,1,n+1)];r=[np.array(hull(1,v)) for v in np.linspace(0,1,n+1)]
    for p in(q,r): t=Mesh();tube(t,'strip',p,.026,6,flat=(1.3,.8));d=t.get();band(d,'wood',d['P'][:,2]*.6,d['T'][:,0]%1,0);m.join(d)
    tr=[np.array(hull(u,0)) for u in np.linspace(0,1,13)];c=np.mean(tr,0);c[1]=.42;m.add(np.r_[tr,[c]],[[13,i,i+1] for i in range(12)]+[[13,12,0]],'paint',smooth=20);m.add(np.r_[tr,[c]]+[0,0,.03],[[13,i+1,i] for i in range(12)]+[[13,0,12]],'paint',smooth=20)
    for z in(-1.75,-.35,.85): t_=(z+L/2)/L;b=min(w(t_-.035),w(t_+.035))-.055;plank(m,(2*b,.032,.25),(0,.47,z),bevel=.006)
    for i in range(5): plank(m,(.13,.016,2.1),((i-2)*.13,.225,-.45),bevel=0,strip='grey')
    for s in(-1,1): # oars laid inside
        bar(m,[(s*.34,.52,-1.6),(s*.13,.53,.82)],.019,6,C=(.8,.7,.5));plank(m,(.13,.018,.62),(s*.108,.53,1.09),rot('y',-s*4.9),bevel=.005,strip='wood');lathe(m,'steel',[(.02,0),(.02,.05),(.03,.06),(.03,.09)],8,at=(s*.775,.63,-.15))
    bar(m,[(.0,1.0,2.12),(0,.80,1.95),(.18,.50,1.55),(.02,.485,1.35),(-.16,.485,1.5),(0,.485,1.62)],.013,5,C=(.9,.85,.7))
    out('boat',m,far=420,paint=[.10,.36,.50],reach=.7,ground=False,waterline=.28,seats=[dict(at=[0,.55,-.35],role='row')])
@thing
def palm_kiosk():
    m=Mesh();n=6;R0=1.55
    def bark(p,r,sides=9): t=Mesh();tube(t,'bark_palm',p,r,sides,uv=(1.2,1.1),caps=False);m.join(t)
    for i in range(n): a=(i+.5)*2*math.pi/n;bark([(math.sin(a)*R0,0,math.cos(a)*R0),(math.sin(a+.02)*R0,2.35,math.cos(a+.02)*R0)],[.085,.070])
    g=np.random.default_rng(2)
    for lay,(r0,y0,r1,y1) in enumerate(((2.15,2.12,1.15,2.78),(1.55,2.52,.62,3.14),(.95,2.92,.02,3.62))): # layers of thatch, ragged at the lower edge
        k=30;jag=g.uniform(-.07,.07,k*2+1);jag[-1]=jag[0]
        f=lambda u,v:(lambda a,r,y:(math.sin(a)*r,y,math.cos(a)*r))(u*2*math.pi,r0+(r1-r0)*v+(jag[round(u*k*2)]*.8 if v==0 else 0),y0+(y1-y0)*v+.08*math.sin(math.pi*v)+(jag[round(u*k*2)] if v==0 else 0))
        cloth(m,f,k*2,3,'thatch','thatch',ru=1.6-lay*.4,v=(1,0),double=True,C=lambda u,v:(.86+.14*(1-v),)*3)
    for i in range(6): a=(i+.5)*2*math.pi/6;bar(m,[(math.sin(a)*1.75,2.22,math.cos(a)*1.75),(0,3.45,0)],.03,5,caps=False,C=(.55,.42,.28))
    # counter with a front of reeds, open at the back
    for i in range(66):
        a=math.radians(-140+280*i/65);x,z=math.sin(a)*1.38,math.cos(a)*1.38;t=Mesh();tube(t,'strip',[(x,0,z),(x,1.02,z)],.052,5,caps=False,flat=(1,.8));d=t.get();band(d,'rattan' if 0 else 'thatch',d['T'][:,1]*.0+d['T'][:,0]*.06,d['T'][:,1]%1,g.random());m.join(d,C=(1.05,.95,.75))
    A=np.radians(np.linspace(-142,142,25));P=[];F=[]
    for a in A:
        for r,y in((1.18,1.02),(1.18,1.07),(1.56,1.07),(1.56,1.02)): P.append((math.sin(a)*r,y,math.cos(a)*r))
    for i in range(24):
        for j,k in((0,1),(1,2),(2,3),(3,0)): q,e=i*4,i*4+4;F+=[[q+j,q+k,e+k],[q+j,e+k,e+j]]
    F+=[[0,3,2],[0,2,1],[96,98,99],[96,97,98]];t=Mesh();t.add(P,F,'strip',smooth=30);d=t.get();a=np.arctan2(d['P'][:,0],d['P'][:,2]);r=np.hypot(d['P'][:,0],d['P'][:,2]);band(d,'wood',a*1.2,(r-1.18)/.38,0);m.join(d)
    for a,k in((-60,0),(-25,1)): crate(m,(math.sin(math.radians(a))*1.32,1.07,math.cos(math.radians(a))*1.32),(.36,.12,.26),k,rot('y',a))
    for i in range(5): a=.35+i*.16;lathe(m,'pane',[(.030,0),(.036,.13)],10,at=(math.sin(a)*1.40,1.072,math.cos(a)*1.40));lathe(m,'yellow',[(.028,.004),(.032,.10),(0,.10)],8,at=(math.sin(a)*1.40,1.072,math.cos(a)*1.40),C=[(1,1,1),(1,.55,.4),(.9,1.1,.5)][i%3])
    out('palm_kiosk',m,far=900,reach=1.2,seller=[0,0,0],source='made here with own Blender Python')
@thing
def tree_grate():
    m=Mesh();S=1.3
    for s in(-1,1): box(m,'concrete',(S+.16,.05,.08),(0,.012,s*(S/2+.04)),.008);box(m,'concrete',(.08,.05,S),(s*(S/2+.04),.012,0),.008)
    box(m,'soil',(S,.01,S),(0,-.001,0),0)
    for i in range(23):
        z=-S/2+S*(i+.5)/23;h=.24
        if abs(z)<h: b=math.sqrt(h*h-z*z);w=S/2-b;box(m,'iron',(w,.02,.028),(-(b+w/2),.016,z),0);box(m,'iron',(w,.02,.028),(b+w/2,.016,z),0)
        else: box(m,'iron',(S,.02,.028),(0,.016,z),0)
    for x in(-S/2+.02,-.32,.32,S/2-.02): box(m,'iron',(.03,.021,S),(x,.0165,0),0)
    lathe(m,'iron',[(.235,.006),(.235,.030),(.265,.030),(.265,.006)],24);out('tree_grate',m,reach=.2)
LO=False
@thing
def bicycle():
    global LO,tube,lathe,box
    if not LO: # the far picture is built from the same plan with fewer sides and without the thin parts
        LO=True;t0,l0,b0=tube,lathe,box
        def tube(m,slot,path,r,n=8,**k):
            p=np.array(path,float)
            if np.max(r)<.0062: return m
            if k.get('closed'): p=p[::2];k['flat']=None
            elif len(p)>4: p=p[::max(1,len(p)//4)]
            return t0(m,slot,p,r if np.isscalar(r) else float(np.mean(r)),3,**{**k,'caps':False})
        def lathe(m,slot,prof,n=16,**k): return l0(m,slot,prof,5,**k)
        def box(m,slot,size,at=(0,0,0),bevel=.01,**k): return b0(m,slot,size,at,0,**k)
        far=bicycle();tube,lathe,box=t0,l0,b0;LO=False
    m=Mesh();Rw=.335;zr,zf=-.52,.53;y0=Rw
    def wheel(z):
        t=Mesh();a=np.linspace(0,2*np.pi,29)[:-1];tube(t,'rubber2',[(0,math.sin(x)*(Rw-.016),math.cos(x)*(Rw-.016)) for x in a],.016,7,closed=True);tube(t,'chrome',[(0,math.sin(x)*(Rw-.038),math.cos(x)*(Rw-.038)) for x in a],.010,5,closed=True,flat=(1.1,.7))
        for i in range(28): b=i*2*math.pi/28;q=b+(.55 if i%4<2 else -.55);s=.028 if i%2 else -.028;tube(t,'steel',[(s,math.sin(q)*.022,math.cos(q)*.022),(0,math.sin(b)*(Rw-.044),math.cos(b)*(Rw-.044))],.0013,3,caps=False)
        tube(t,'chrome',[(-.05,0,0),(.05,0,0)],.018,8);m.join(t,None,(0,y0,z))
    wheel(zr);wheel(zf)
    bb=np.array([0,.29,-.075]);seat=np.array([0,.80,-.245]);head=np.array([0,.86,.335]);h2=np.array([0,.70,.385]);T=lambda a,b,r=.016,n=9,sl='paint':tube(m,sl,[a,b],r,n,caps=False)
    T(bb,seat);T(head-[0,.03,.0],bb*[1,1,1]+[0,.02,.02],.018);T(seat-[0,.03,-.01],head-[0,.025,0],.014);tube(m,'paint',[head+[0,.03,-.01],h2-[0,.02,-.006]],.021,10)
    for s in(-1,1):
        T(bb+[s*.03,0,0],[s*.055,y0,zr],.009,7);T(seat+[s*.012,-.05,0],[s*.055,y0,zr],.008,7);tube(m,'paint',[h2+[s*.045,-.03,.01],h2+[s*.05,-.16,.045],[s*.05,y0+.05,zf-.02],[s*.05,y0,zf]],[.014,.013,.010,.009],8)
        tube(m,'chrome',[head+[0,.12,-.03],head+[s*.06,.16,-.025],head+[s*.20,.17,-.06],head+[s*.28,.16,-.17]],.011,8);tube(m,'leather',[head+[s*.263,.162,-.145],head+[s*.30,.157,-.245]],.0165,8)
        # crank and pedal
        d=np.array([0,-.12,.115])*s;tube(m,'chrome',[bb+[s*.05,0,0],bb+[s*.068,0,0]+d],.009,6);box(m,'rubber2',(.085,.020,.075),bb+[s*.115,0,0]+d,.006)
    tube(m,'paint',[h2+[-.05,-.03,.01],h2+[.05,-.03,.01]],.015,8);tube(m,'chrome',[head,head+[0,.13,-.03]],.012,8);tube(m,'chrome',[bb-[.055,0,0],bb+[.055,0,0]],.02,10);tube(m,'chrome',[seat,seat+[0,.13,-.035]],.012,8)
    # saddle
    sd=seat+[0,.155,-.045];g=lambda u,v:(lambda w,z:((u-.5)*2*w,sd[1]+.012*math.sin(v*math.pi)-.042*abs((u-.5)*2)**2.4+.012*(1-v),sd[2]+z))(.018+.072*max(0,1-v*1.45)**1.2+.004,-.12+.26*v);grid(m,'leather',lambda u,v:g(1-u,v)[:3],2 if LO else 8,3 if LO else 8);grid(m,'leather',lambda u,v:np.array(g(u,v))-[0,.02,0],2 if LO else 8,3 if LO else 8)
    # chain wheel, chain and guard, mudguards, carrier, basket, lamp, bell
    R=rot('z',-90);lathe(m,'chrome',[(.085,0),(.088,.003),(.085,.006),(.055,.006),(.055,0)],20,at=bb+[.036,0,0],M=R);c1=bb+[.042,0,0];c2=np.array([.042,y0,zr])
    a1=np.linspace(-.5*math.pi,.5*math.pi,4 if LO else 8);loop=[c1+[0,math.sin(x)*.108,math.cos(x)*.108] for x in a1]+[c2+[0,math.sin(x)*.052,-math.cos(x)*.052] for x in a1[::-1]];P=np.array(loop);k=len(P);cen=(c1+c2)/2;F=[[k,i,(i+1)%k] for i in range(k)];Q=np.r_[P,[cen]];m.add(Q+[.012,0,0],[[a,c,b] for a,b,c in F],'paint',smooth=30);m.add(Q-[.006,0,0],F,'paint',smooth=30);PP=np.r_[P+[.012,0,0],P-[.006,0,0]];m.add(PP,sum([[[i,(i+1)%k,(i+1)%k+k],[i,(i+1)%k+k,i+k]] for i in range(k)],[]),'paint',smooth=60)
    for z,(b0,b1) in((zr,(20,200)),(zf,(15,150))): 
        t=Mesh();a=np.radians(np.linspace(b0,b1,15));r=Rw+.022;f=lambda u,v:(lambda b:((u-.5)*.055,math.sin(b)*(r-.010*abs(u-.5)**2*8),-math.cos(b)*(r-.010*abs(u-.5)**2*8)))(a[round(v*14)]);sg=1 if z==zr else -1
        grid(t,'paint',f,1 if LO else 4,7 if LO else 14,double=True);m.join(t,np.diag([1,1,1]) if z==zr else rot('y',0),(0,y0,z))
    for s in(-1,1): tube(m,'black',[(s*.06,.71,-.29),(s*.065,.715,-.78),(s*.03,.715,-.82)],.006,5);tube(m,'black',[(s*.06,y0,zr),(s*.065,.71,-.68)],.005,5)
    for i in range(5): tube(m,'black',[(-.062,.715,-.38-i*.09),(.062,.715,-.38-i*.09)],.004,4)
    lathe(m,'chrome',[(0,-.05),(.03,-.04),(.042,0),(.044,.005)],12,at=h2+[0,-.02,.075],M=rot('x',90));lathe(m,'light_head',[(.042,0),(0,.008)],12,at=h2+[0,-.02,.08],M=rot('x',90));box(m,'light_rear',(.05,.035,.015),(0,.69,-.835),.004)
    # wicker basket
    b=np.array([0,head[1]+.03,head[2]+.24]);t=Mesh();o=lambda x,k:np.array([math.copysign(abs(math.cos(x))**.5,math.cos(x))*(.17*k),0,math.copysign(abs(math.sin(x))**.5,math.sin(x))*(.115*k)]);a=np.linspace(0,2*np.pi,21);f=lambda u,v:b+o(a[round(u*20)],.80+.2*v)+[0,-.10+.20*v,0]
    grid(t,'strip',f,10 if LO else 20,1 if LO else 2,double=True);d=t.get();band(d,'rattan',d['T'][:,0]*1.2,d['T'][:,1],0);m.join(d);t=Mesh();q=[b+o(x,.80)+[0,-.10,0] for x in a[:-1]];t.add(np.r_[q,[b-[0,.10,0]]],sum([[[20,i,(i+1)%20],[20,(i+1)%20,i]] for i in range(20)],[]),'strip');d=t.get();band(d,'rattan',d['P'][:,0]*1.2,(d['P'][:,2]*4)%1,0);m.join(d);bar(m,[b+o(x,1.0)+[0,.10,0] for x in a[:-1]],.010,5,closed=True)
    tube(m,'chrome',[(-.03,y0-.02,zr+.02),(-.12,.02,zr+.12)],.007,5)
    if LO: return m
    out('bicycle',m,extra=dict(far=far),paint=[.10,.30,.27],reach=.3,strength=.55,seats=[dict(at=[0,.985,-.30],role='ride')],lean=0)
@thing
def menu_board():
    m=Mesh()
    for s in(1,-1):
        R=rot('y',0 if s>0 else 180)@rot('x',-12);c=np.array([0,.48,s*.105]);plank(m,(.60,.92,.022),c,R,bevel=.005);panel(m,'sign',c+R@np.array([0,.02,.0118]),R@np.array([1,0,0]),R@np.array([0,1,0]),.55,.77,(129,1,247,167))
    tube(m,'steel',[(-.26,.36,.13),(-.26,.36,-.13)],.004,4);out('menu_board',m)
if __name__=='__main__':
    w=[a for a in sys.argv[1:]]
    for n,f in B.items():
        if w and n not in w: continue
        f()
    (HERE/'work'/'slots_street.json').write_text(json.dumps(SLOTS))
