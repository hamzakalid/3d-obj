import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from carlib import *
for p,n in (('p1','Compact Body'),('p1','Hatchback Body'),('p1','Sedan Body'),('p1','minivan body'),('p1','SUV Body'),('p2','postvan'),('p2','citybus')):
    g,A=car(p,n);q=[q for q in A if not q['wheel']][0];P,F=q['P'],q['F'];fn=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]);ar=np.linalg.norm(fn,axis=1)/2;nn=fn/np.maximum(2*ar[:,None],1e-12);c=P[F].mean(1)
    top=(nn[:,1]>.75)&(c[:,1]>.25)&(c[:,1]<1.2)&(np.abs(c[:,0])<.75*(1 if n!='citybus' else 2)); 
    if n!='citybus': top&=(np.abs(c[:,2])<1.7)
    print('==',n,P.min(0).round(2),P.max(0).round(2))
    key=np.round(np.c_[c[top][:,0]/.3,c[top][:,1]/.08,c[top][:,2]/.35]);U,inv=np.unique(key,axis=0,return_inverse=True);inv=inv.ravel();a=np.bincount(inv,ar[top])
    rows=[(np.average(c[top][inv==k],axis=0,weights=ar[top][inv==k]).round(2).tolist(),a[k].round(3)) for k in range(len(U)) if a[k]>.03 and (n=='citybus' or np.average(c[top][inv==k][:,0])>0)]
    print(sorted(rows,key=lambda r:-r[0][2])[:40])
