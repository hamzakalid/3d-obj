"""Puts the second set of vehicles into public/city/cars: morecars.paks, morelooks.webp (their pictures as one strip) and their lines in cars.json and credits.json. bundle2.py WORK OUT"""
import sys,json,struct
from PIL import Image
W,O=sys.argv[1]+'/',sys.argv[2]+'/'
IDS=['sport','coupe','pickup','offroad','wagon','police','ambulance','garbage','cabrio'];LAYERS=[f'veh_{i}' for i in IDS if i!='cabrio']+['veh_rims','signs2']
strip=Image.new('RGBA',(1024,1024*len(LAYERS)))
for i,n in enumerate(LAYERS): strip.paste(Image.open(W+('work/marks.png' if n=='signs2' else f'out/tex/{n}.webp')).convert('RGBA').resize((1024,1024)),(0,1024*i))
strip.save(O+'morelooks.webp',quality=86,method=6)
cars=[json.load(open(f'{W}work/index/{i}.json')) for i in IDS];slots=json.load(open(W+'work/slots_vehicles.json'))
def bundle(name,folder,ids):
    table={};data=b''
    for i in ids: b=open(f'{W}out/{folder}/{i}.pak','rb').read();table[i]=[len(data),len(b)];data+=b
    h=json.dumps(table).encode();open(O+name,'wb').write(struct.pack('<I',len(h))+h+data)
bundle('morecars.paks','morecars',IDS)
about=json.load(open(O+'cars.json'));old=[c for c in about['cars'] if c['id'] not in IDS]
if '--all' in sys.argv: bundle('models.paks','vehicles',[c['id'] for c in old]) # the first set as well
for c in cars: c['size'][1]=round(c['box'][1][1],3);c['box'][0][1]=0
keep=('id','size','box','wheels','steering','seats','floor','paint');used={p['slot'] for c in cars+[json.load(open(f"{W}work/index/{c['id']}.json")) for c in old] for l in c['levels'] for p in l['parts']}
base=[l for l in about['layers'] if l not in LAYERS]
json.dump(dict(layers=base+LAYERS,cars=old+[{k:c[k] for k in keep if k in c} for c in cars],slots={**about['slots'],**{k:v for k,v in slots.items() if k in used}}),open(O+'cars.json','w'),separators=(',',':'))
credits=[c for c in json.load(open(O+'credits.json')) if not c.get('more')]
for pack,title in (('20f9','Generic passenger car pack'),('8ff2','Generic civil service vehicles pack')):
    own=[c for c in cars if pack in c['address']];credits.append(dict(id=', '.join(c['id'] for c in own),title=title,author='Comrade1280; cabin, plates, lettering, colours and levels made here',licence='CC-BY-4.0',address=own[0]['address'],more=1))
json.dump(credits,open(O+'credits.json','w'),indent=1,ensure_ascii=False)
