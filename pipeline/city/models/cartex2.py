"""Pictures of the second set of vehicles: as cartex.py for the ones that people drive; those of the city's services keep a coat of their own."""
from cartex import *
P1={'sport':'Sport body','coupe':'Coupe Body','pickup':'Pickup Body','offroad':'Offroad Body','wagon':'Wagon Body'}
P2={'police':'police_sedan','ambulance':'ambulance','garbage':'garbage_truck'}
for id,(p,n) in {**{k:('p1',v) for k,v in P1.items()},**{k:('p2',v) for k,v in P2.items()}}.items():
    g,A=car(p,n);q=[q for q in A if not q['wheel']][0];m=g.j['materials'][q['mat']]['pbrMetallicRoughness']
    c=np.asarray(raw(p,g.tex(m['baseColorTexture']['index']))).astype('f4')/255;r=np.asarray(raw(p,g.tex(m['metallicRoughnessTexture']['index']))).astype('f4')/255
    if id=='sport': k=(r[...,1]<.2)&(r[...,2]>.6);r[k,1]=.1;r[k,2]=0 # its paint is given as metal
    np.save(B+f'work/{id}_mr.npy',(r*255).astype('u1'));np.save(B+f'work/{id}_col.npy',(c*255).astype('u1'))
    paint=(r[...,1]<.16)&(r[...,2]<.3);V=c.max(-1);out=c.copy()
    if p=='p1':
        M=paint.astype('f4');ref=np.median(V[paint&(V>np.percentile(V[paint],30))]);b=blur(V*M,28)/np.maximum(blur(M,28),1e-3);b=np.maximum(b,ref*.12)
        L=V/b;L=np.where(L>1,1+(L-1)*.35,L);out[paint]=np.clip(.86*L,0,1)[paint][:,None]*1.0
        dark=~paint&(r[...,2]<.7);out[dark]=np.clip(out[dark]*1.15+.012,0,1)
    elif id=='police': # white all over; the dark bonnet and boot become a deep blue
        d=paint&(V<.3);out[paint&~d]=np.clip(c[paint&~d]*1.12,0,.92);ref=np.median(V[d]);out[d]=np.clip(V[d]/ref,0,1.5)[:,None]*[.035,.10,.33];red=(c[...,0]>.3)&(c[...,1]<.1);out[red]=c[red][:,::-1]
    elif id=='garbage': gr=(c[...,1]>c[...,0]*1.25);out[gr]=np.clip(c[gr]*1.35,0,1)
    im=Image.fromarray((np.clip(out,0,1)*255+.5).astype('u1'));im.save(B+f'work/{id}_body.png');im.save(B+f'out/tex/veh_{id}.webp',quality=82,method=6);print(id,paint.mean().round(2),os.path.getsize(B+f'out/tex/veh_{id}.webp'))
W=Image.new('RGB',(1024,1024))
for k,(id,w,mat) in enumerate((('coupe','Wheel_F_',8),('offroad','Wheel_G_',17),('sport','Wheel_H_',29))):
    m=pack('p1').j['materials'][mat]['pbrMetallicRoughness'];a=np.asarray(raw('p1',pack('p1').tex(m['baseColorTexture']['index']))).astype('f4')/255;W.paste(Image.fromarray((np.clip(a*1.25+.018,0,1)*255).astype('u1')).resize((512,512),Image.LANCZOS),(k%2*512,k//2*512))
    np.save(B+f'work/wheel_{id}_mr.npy',np.asarray(raw('p1',pack('p1').tex(m['metallicRoughnessTexture']['index']))))
W.save(B+'out/tex/veh_rims.webp',quality=82,method=6)
