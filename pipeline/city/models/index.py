"""Puts index.json, slots.json and the four bundles together from what the builders left in work/."""
import json,glob,os,struct
B='work/things/'
full=[json.load(open(f)) for f in sorted(glob.glob(B+'work/index/*.json'))]
slots={}
for f in sorted(glob.glob(B+'work/slots_*.json')): slots.update(json.load(open(f)))
used={p['slot'] for i in full for l in i['levels'] for p in l['parts']};slots={k:v for k,v in slots.items() if k in used}
json.dump(slots,open(B+'out/slots.json','w'),indent=1)
def draws(l): return len({(slots[p['slot']]['tex'],slots[p['slot']].get('blend',0),slots[p['slot']].get('alpha',0)) for p in l['parts']})
items=[]
for i in full:
    e={k:v for k,v in i.items() if k!='levels'};e['levels']={l['name']:dict(triangles=l['triangles'],vertices=l['vertices'],draws=draws(l)) for l in i['levels']};e['slots']=sorted({p['slot'] for l in i['levels'] for p in l['parts']})
    if 'wheels' in i: hi=i['box'][1][1];e['size'][1]=round(hi,3);e['box'][0][1]=0
    items.append(e)
T=sorted(os.path.basename(f)[:-5] for f in glob.glob(B+'out/tex/*.webp'))
TS={'bark_palm':'drawn here, CC0-1.0','leaves':'ez-tree twigs (MIT, Daniel Greenheck) with changed colours; olive drawn here','leaves2':'pine twig from ez-tree (MIT, Daniel Greenheck); the rest drawn here','trees_far':'pictures of the trees made here','street':'drawn here, CC0-1.0','signs':'drawn here with the fonts Barlow Semi Condensed and Noto Kufi Arabic (OFL-1.1)'}
def tsrc(t): return TS.get(t) or ('ez-tree 1.1.0 (MIT); the photograph is from Poly Haven (CC0), named in the list of ez-tree, colours calmed' if t.startswith('bark') else 'Comrade1280, CC-BY-4.0, paint made neutral, marks painted out')
snd=json.load(open(B+'work/sounds.json')) if os.path.exists(B+'work/sounds.json') else []
def bundle(name,files):
    table={};data=b'';
    for k,p in files: b=open(p,'rb').read();table[k]=[len(data),len(b)];data+=b
    h=json.dumps(table).encode();open(B+f'out/{name}.paks','wb').write(struct.pack('<I',len(h))+h+data);return len(h)+4+len(data)
size={k:bundle(k,[(i['id'],B+f"out/{k}/{i['id']}.pak") for i in items if i['kind']==k]) for k in('vehicles','plants','street')}
if snd: size['sounds']=bundle('sounds',[(e['id'],B+'out/'+e['file']) for e in snd])
json.dump(dict(units='metres, y up, forward +z, origin on the ground in the middle; +x is the left side of a vehicle',lights=['none','front','back','turn','reverse','sign','red','amber','green','stop','walk'],bundles=size,textures=T,textureSource={t:tsrc(t) for t in T},items=items,sounds=snd),open(B+'out/index.json','w'),indent=1,ensure_ascii=False)
print(len(items),'items',len(slots),'slots',len(T),'textures',sum(os.path.getsize(B+f'out/tex/{t}.webp') for t in T)//1024,'KB;',{k:v//1024 for k,v in size.items()},'KB; index',os.path.getsize(B+'out/index.json')//1024,'KB')
