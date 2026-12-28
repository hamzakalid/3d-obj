import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from glb import Glb; import numpy as np,math
B='work/things/'
PACK={'p1':'20f9af9b8a404d5cb022ac6fe87f21f5','p2':'8ff2a13f30914932a70c7950cfa58465'}
_g={}
def pack(p):
    if p not in _g: _g[p]=Glb(B+f'dl/obj/{PACK[p]}/model.glb')
    return _g[p]
def comps(P,F):
    _,w=np.unique(np.round(P*1e4).astype(int),axis=0,return_inverse=True);w=w.ravel();f=w[F];par=np.arange(w.max()+1)
    while True:
        m=par[f].min(1);new=par.copy()
        for k in range(3): np.minimum.at(new,f[:,k],m)
        new=new[new]
        if (new==par).all(): return par[f[:,0]]
        par=new
def car(p,name,scale=1.0):
    """Prims of one car in its own frame (x to its left, y up, z forward, ground 0), wheels of the pack found by nearness."""
    g=pack(p);A=[q for q in g.walk()];body=[q for q in A if q['path'][-1].startswith(name)]
    q0=[q for q in body if '_Body_0' in q['path'][-1] or p=='p2'][0];W=q0['W'];ax=[W[:3,i]/np.linalg.norm(W[:3,i]) for i in range(3)];f=-ax[1] if abs(ax[1][1])<.5 else -ax[2];up=np.array([0,1.,0]);R=np.c_[np.cross(up,f),up,f]
    if name.startswith('Coupe'): # stands askew in its own axes: the way in which its box is smallest, bonnet to the front
        Q=np.concatenate([q['P'] for q in body])@R;t=lambda d:np.array([[math.cos(d),0,math.sin(d)],[0,1,0],[-math.sin(d),0,math.cos(d)]]);d=min(np.radians(np.arange(45,135,.25)),key=lambda d:float(np.prod(np.ptp((Q@t(d))[:,[0,2]],axis=0))));R=R@t(d)
    P=np.concatenate([q['P'] for q in body])@R;c=(P.min(0)+P.max(0))/2;c[1]=0;h=(P.max(0)-P.min(0))/2
    out=[]
    for q in A:
        Q=q['P']@R-c;m=Q.mean(0);wheel=q['path'][-1].startswith('Wheel')
        if any(q is b for b in body) or (wheel and abs(m[0])<h[0]*1.05 and abs(m[2])<h[2]):
            out.append(dict(q,P=Q*scale,N=q['N']@R,wheel=wheel))
    return g,out
if __name__=='__main__':
    for p,n in (('p1','Compact Body'),('p1','Hatchback Body'),('p1','Sedan Body'),('p1','minivan body'),('p1','SUV Body'),('p2','postvan'),('p2','citybus')):
        g,A=car(p,n);print('==',n,[ (q['path'][-1],q['P'].mean(0).round(2).tolist()) for q in A if q['wheel']])
        q=[q for q in A if not q['wheel']][0];L=comps(q['P'],q['F'])
        for l in np.unique(L):
            s=q['F'][L==l];a,b=q['P'][s.ravel()].min(0),q['P'][s.ravel()].max(0);d=b-a;c=(a+b)/2
            if .3<d[1]<1.1 and .3<d[0]<1.6 and .3<d[2]<1.1 and abs(c[0])<.7 and b[1]>.8 : print('  seat?',len(s),c.round(2),d.round(2))
            if .25<d[0]<.5 and .2<d[1]<.5 and d[2]<.4 and len(s)>40 and b[1]>.6: print('  steer?',len(s),c.round(2),d.round(2))
