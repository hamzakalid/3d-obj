import json,csv,sys,re
D={}
for f in ('dev','eval'):
    m=json.load(open(f'work/things/dl/fsd/{f}_clips_info_FSD50K.json'))
    for r in csv.DictReader(open(f'work/things/dl/fsd/{f}.csv')):
        v=m.get(r['fname'])
        if v: D[r['fname']]=dict(v,set=f,labels=r['labels'].split(','))
def ok(v): return 'zero' in v['license'] or 'licenses/by/' in v['license']
def find(rx,lab=None,no=None,n=40):
    out=[]
    for k,v in D.items():
        if not ok(v): continue
        t=v['title']+' '+' '.join(v['tags'])+' '+v['description']
        if re.search(rx,t,re.I) and (not lab or any(l in v['labels'] for l in lab)) and not (no and re.search(no,t,re.I)): out.append((k,v))
    return out[:n]
if __name__=='__main__':
    for q,lab,no in [('city|urban|traffic|street',['Traffic_noise_and_roadway_noise','Vehicle'],'horn|siren'),('city.*night|night.*city',None,None),('park|garden|spring',['Chirp_and_tweet','Bird_vocalization_and_bird_call_and_bird_song','Bird'],'crow|gull'),
      ('beach|sea|ocean|shore',['Waves_and_surf','Ocean'],None),('fountain',None,None),('footstep|walk',['Walk_and_footsteps'],None),('horn',['Vehicle_horn_and_car_horn_and_honking'],None),('idle|engine',['Engine','Idling'],None),('bus',['Bus'],None),('market|bazaar|crowd|souk',['Crowd','Chatter','Human_group_actions'],None),('door',['Door'],None),('chime|bell|glass|ding',['Chime','Bell','Glass','Wind_chime'],None),('wind',['Wind'],None)]:
        r=find(q,lab,no,400); print('\n###',q,lab,len(r))
        for k,v in r[:28]: print(k,v['set'],'CC0' if 'zero' in v['license'] else 'BY',v['uploader'],'|',v['title'],'|',v['description'][:110].replace('\n',' '),'|',','.join(v['labels'][:4]))
