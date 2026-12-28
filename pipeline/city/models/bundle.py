"""Puts the vehicles into public/city/cars: models.paks (as made), looks.webp (all their pictures as one strip), cars.json (sizes, seats, wheels, surfaces), credits.json."""
import json, shutil
from PIL import Image
T='work/things/out/'; O='/home/user/3d-obj/public/city/cars/'
full=json.load(open(T+'index.json')); slots=json.load(open(T+'slots.json')); cars=[i for i in full['items'] if i['kind']=='vehicles']
LAYERS=['veh_compact','veh_hatchback','veh_saloon','veh_minivan','veh_suv','veh_van','veh_bus']
strip=Image.new('RGBA',(1024,1024*10))
for i,n in enumerate(LAYERS): strip.paste(Image.open(f'{T}tex/{n}.webp').convert('RGBA'),(0,1024*i))
parts=Image.open(T+'tex/veh_parts.webp').convert('RGBA'); strip.paste(parts.crop((0,0,1024,1024)),(0,1024*7)); strip.paste(parts.crop((1024,0,2048,1024)),(0,1024*8))
strip.paste(Image.open(T+'tex/signs.webp').convert('RGBA'),(0,1024*9))
strip.save(O+'looks.webp',quality=86,method=6)
used={s for c in cars for s in c['slots']}
keep=('id','size','box','wheels','steering','seats','floor','paint')
json.dump(dict(layers=LAYERS+['veh_parts','veh_parts','signs'],cars=[{k:c[k] for k in keep if k in c} for c in cars],slots={k:v for k,v in slots.items() if k in used}),open(O+'cars.json','w'),separators=(',',':'))
seen={}
for c in cars:
    title=(c['address'].rstrip('/').split('/')[-1].rsplit('-',1)[0].replace('-',' ').capitalize()) if c['address'] else 'Bicycle'
    seen.setdefault((title,c['author'],c['licence'],c['address']),[]).append(c['id'])
json.dump([dict(id=', '.join(v),title=k[0],author=k[1],licence=k[2],address=k[3]) for k,v in seen.items()]+[dict(id='signs',title='Lettering on plates, taxi, van and bus',author='made here with Barlow Semi Condensed and Noto Kufi Arabic',licence='OFL-1.1',address='https://github.com/google/fonts')],open(O+'credits.json','w'),indent=1,ensure_ascii=False)
shutil.copy(T+'vehicles.paks',O+'models.paks')
