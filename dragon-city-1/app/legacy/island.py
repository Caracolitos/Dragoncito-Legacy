"""0.23 helpers. Shares a namespace with the bundled adapter. All operations
work on a private player object and publish once through the worker transaction.
Time is stored in epoch seconds, never as a countdown that stops on exit."""
def _items23(p):
    return p['map']['items']

def _inventory(p):
    m=p['map']
    if m.get('store') in (None,[]):m['store']={}
    inv=m['store']
    if inv.get('items') in (None,[]):inv['items']={}
    inv.setdefault('dragons',[])
    return inv

def _flag(row,db,prop):
    return db.get(row[0],{}).get('properties',{}).get(prop)

def _busy_dragons(p):
    return {n for j in (p['map'].get('work') or {}).values() for n in j[:1 if len(j)==4 else 2]}

def _training_time(c,attack):
    attacks=c.get('attacks',{})
    info=attacks.get(str(attack)) or attacks.get(attack)
    need(info and 'training_time' in info,'Ataque de entrenamiento desconocido.')
    return integer(info['training_time'])

def _training(p,c,db,cmd,a,now):
    m=p['map'];key=str(integer(a[0],1));row=m['items'].get(key)
    need(row and row[0]==22 and not props(row).get('tb'),'Centro de entreno no disponible.')
    if m.get('work')==[]:m['work']={}
    jobs=m.setdefault('work',{});job=jobs.get(key)
    if cmd=='start_training':
        uid=integer(a[1],1);attack=integer(a[2],1);slot=integer(a[3],0,3)
        if job and len(job)==4 and job[:2]==[uid,attack] and job[3]==slot:return
        need(not job and uid in _free23(p),'El centro o el dragón está ocupado.')
        dragon=next(u for u in m['dragons'] if u['id']==uid)
        need(attack in db[dragon['type']].get('trainable_attacks',[]),'El dragón no puede aprender ese ataque.')
        _training_time(c,attack)
        jobs[key]=[uid,attack,now,slot]
        dragon['work_id']=int(key)
        return
    if not job:return
    need(len(job)==4,'El trabajo no es un entrenamiento.')
    uid,attack,start,slot=job
    dragon=next((u for u in m['dragons'] if u['id']==uid),None)
    need(dragon is not None,'Falta el dragón del entrenamiento.')
    left=start+_training_time(c,attack)-now
    if left>0:
        need(cmd=='speed_training','El entrenamiento sigue en curso.')
        money(p,{'c':(left+3599)//3600},-1)
    if not isinstance(dragon.get('attack'),list):dragon['attack']=list(db[dragon['type']].get('attacks') or [])
    while len(dragon['attack'])<=slot:dragon['attack'].append(-1)
    dragon['attack'][slot]=attack
    dragon['work_id']=[]
    del jobs[key]

def _free23(p):
    blocked=_busy_dragons(p)
    f=local(p).get('fight')
    if f and f.get('phase')=='active':blocked.update(q['id'] for q in f['us'])
    return {d['id'] for d in p['map'].get('dragons',[]) if not d.get('work_id') and d['id'] not in blocked}

def _maxlv(p,db):
    return max([10]+[int(_flag(r,db,'max_dragon_level') or 0) for r in _items23(p).values() if not props(r).get('tb')])

def _food23(c,d):
    level=level_from_xp(d.get('xp'))
    return next((x['food'] for x in c['dragon_feed_costs'] if x['level']==level),None)

def _incubator23(p,db):
    for k,row in _items23(p).items():
        if _flag(row,db,'incubator') and not props(row).get('tb'):
            return k,integer(_flag(row,db,'capacity') or 1,1)
    return None,0

def _uid23(p,building_id=False):
    m=p['map'];used={int(k) for k in m['items']}
    used.update(d['id'] for group in ('dragons','eggs') for d in m.get(group,[]))
    pos=max([0]+[int(k) for k in m['items']])+1 if building_id else random.randint(1000000,16000000)
    if building_id:pos=max(pos,int((p.get('nextUid') or {}).get('building',1)))
    while pos in used:pos+=1
    return pos

def _residents11(p):
    groups={}
    for d in p['map'].get('dragons',[]):
        groups.setdefault(str(d.get('habitatId',0)),[]).append(d)
    return groups

def _income23(p,db,k,now,residents=None,display=False):
    row=_items23(p)[k];a=props(row)
    limit=int(_flag(row,db,'max_gold') or 0)
    if not limit or a.get('tb'):return (0,0,0) if display else (0,0)
    rate=0;first=now
    for d in (p['map'].get('dragons',[]) if residents is None else residents.get(k,())):
        if residents is None and str(d.get('habitatId',0))!=k:continue
        obj=db.get(d['type'],{})
        rate+=int(obj.get('starting_coins',0))+int(obj.get('coins_added',0))*(level_from_xp(d.get('xp'))-1)
        first=min(first,d.get('ts') or now)
    since=max(a.get('lat') or first,row[3] or 0)
    bank=local(p).get('bank23',{}).get(k,0)
    earned,part=divmod(max(0,now-since)*rate,60)
    amount=min(limit,max(0,bank+int(earned)))
    return (amount,rate,part) if display else (amount,rate)

def _settle23(p,db,k,now,income=None):
    row=_items23(p).get(str(k))
    if not row or db.get(row[0],{}).get('group_type')!='HABITAT':return
    value=income if income is not None else _income23(p,db,str(k),now)[0]
    if len(row)==6:row.append({})
    if not isinstance(row[6],dict):row[6]={}
    row[6].update(lat=now)
    local(p).setdefault('bank23',{})[str(k)]=value

def _validate23(p,c,db,cmd,a,tutorial,now):
    m=p['map'];rows=m['items'];z=p['playerInfo']
    if cmd in ('store_item','place_stored_item','place_stored_egg'):_inventory(p)
    if cmd in ('sell_dragon','dragonarium_push'):
        unit=next((u for u in m.get('dragons',[]) if u['id']==integer(a[0])),None)
        if unit:
            need(unit['id'] in _free23(p),'Ese dragón está ocupado.')
            _settle23(p,db,unit.get('habitatId'),now)
    if cmd=='dragonarium_pull':
        group,index=integer(a[1]),integer(a[2])
        tabs=p['privateState'].get('dragonarium',[])
        need(group<len(tabs) and index<len(tabs[group]),'El dragón ya no está en el Dragonario.')
        unit=tabs[group][index]
        need(str(unit['id'])==str(a[0]),'La selección del Dragonario cambió.')
        habitat(p,db,a[3],unit['type'])
        _settle23(p,db,a[3],now)
    if cmd=='feed_dragon':
        unit=next((x for x in m.get('dragons',[]) if x['id']==integer(a[0])),None)
        need(unit and unit['id'] in _free23(p),'El dragón está ocupado o no se encuentra.')
        need(level_from_xp(unit.get('xp'))<_maxlv(p,db),'Necesitas un templo de mayor nivel o ya alcanzaste el máximo.')
        qty=_food23(c,unit)
        need(qty is not None and z['food']>=qty,'Falta comida para la siguiente ración.')
        if not tutorial:_settle23(p,db,unit.get('habitatId'),now)
    if cmd=='breed_dragon':
        row=rows.get(str(a[0]))
        need(row and _flag(row,db,'breeding') and row[0]!=175,'Elige un centro de cría activo.')
        if not (m.get('work') or {}).get(str(a[0])):
            need({integer(a[1]),integer(a[2])}<=_free23(p),'Hay un dragón ocupado.')
            for d in m.get('dragons',[]):
                if d['id'] in a[1:3]:need(db[d['type']].get('can_breed',1),'Este dragón no admite cría.')
            if integer(a[3],0,1):need(z['cash']>=val(c,'RARITY_BOOST_COST',5),'Faltan gemas para el potenciador.')
    if cmd=='hatch_egg' and not tutorial and any(str(e['id'])==str(a[0]) for e in m.get('eggs',[])):
        _settle23(p,db,a[2],now)
    if cmd=='move_dragon':
        need(integer(a[0]) in _free23(p),'El dragón está ocupado.')
        d=next(q for q in m['dragons'] if str(q['id'])==str(a[0]))
        _settle23(p,db,d.get('habitatId'),now)
        _settle23(p,db,a[1],now)
    if cmd=='place_stored_egg':
        need(_room(p,db),'La torre está llena o en obras.')
        need(not any(str(d['id'])==str(a[0]) for d in m.get('eggs',[])+m.get('dragons',[])),'Huevo duplicado.')
        m.setdefault('eggs',[])
    if cmd in ('buy','place_stored_item'):
        model=db.get(integer(a[1]),{})
        if str(a[0]) not in rows:
            built={v[0] for v in rows.values() if not props(v).get('tb')}
            need(set(model.get('properties',{}).get('required_items',[]))<=built,'Construye primero el edificio requerido.')
            if cmd=='place_stored_item':
                need(_inventory(p)['items'].get(str(a[1]),0)>0,'No queda este objeto en el inventario.')
                limit=model.get('building_limit_same_id',-1)
                if limit>0:need(sum(r[0]==model['id'] for r in rows.values())<limit,'Límite del edificio alcanzado.')
    if cmd=='finish_breeding2' and (m.get('work') or {}).get(str(a[0])):
        row=rows.get(str(a[2]))
        need(row and _flag(row,db,'incubator') and not props(row).get('tb'),'La torre no está disponible.')
    if cmd=='activate' and len(a)>1 and a[1]:
        row=rows.get(str(a[0]))
        if row and db[row[0]]['group_type']=='FARM':
            need(integer(a[1])<=3*int(_flag(row,db,'multiCollectable') or 1),'Mejora la granja para este cultivo.')


_TASKS23=(('feed','Da cuatro raciones',4,{'g':300}),('farm','Recoge dos cosechas',2,{'f':80}),
          ('breed','Inicia un cruce',1,{'g':500}),('hatch','Coloca una cría',1,{'x':100}),
          ('build','Construye o decora',1,{'f':50}),('win','Gana un duelo de liga o Coliseo',1,{'c':1}))

def _today23(p):
    n=int(time.time())//86400
    s=local(p)
    if s.get('day23',{}).get('date',-1)<n:s['day23']=dict(date=n,counts={},claimed=[])
    return s['day23']

def _count23(p,key,num=1):
    day=_today23(p);counts=day['counts']
    if day['date']==int(time.time())//86400:counts[key]=counts.get(key,0)+num

def _after23(before,p,cmd,a):
    b=before['map'];m=p['map']
    if cmd=='feed_dragon' and before['playerInfo']['food']>p['playerInfo']['food']:_count23(p,'feed')
    if cmd=='breed_dragon' and len(m.get('work') or {})>len(b.get('work') or {}):_count23(p,'breed')
    if cmd=='collect' and a[1:2]==['fc'] and p['playerInfo']['food']>before['playerInfo']['food']:
        _count23(p,'farm')
        note_gather(p,'FARM',a[0])
    if cmd=='hatch_egg' and len(m.get('dragons',[]))>len(b.get('dragons',[])):_count23(p,'hatch')
    if cmd=='buy' and len(m['items'])>len(b['items']):_count23(p,'build')
    if (cmd=='end_tournament' and int(a[0])==1) or (cmd in ('end_attack','end_attack_f') and int(a[2])==1):_count23(p,'win')
    if cmd=='collect' and len(a)>1 and type(a[1]) in (int,float):
        row=m['items'].get(str(a[0]))
        if row and p['playerInfo']['gold']>before['playerInfo']['gold']:note_gather(p,'HABITAT',a[0])
        if row and props(row).get('lat')!=props(b['items'][str(a[0])]).get('lat'):
            local(p).get('bank23',{}).pop(str(a[0]),None)
    if cmd in ('store_item','sell') and str(a[0]) not in m['items']:
        local(p).get('bank23',{}).pop(str(a[0]),None)

def _dragon23(q):
    return dict(type=q['id'],name=q['name'],art=q.get('img_name',''),elements=q.get('attributes',[]),seconds=q.get('hatching_time',0))

def _centers23(p,db):
    return [(k,row) for k,row in _items23(p).items() if _flag(row,db,'breeding') and row[0]!=175 and not props(row).get('tb')]


def _panel_view23(p,c,db,mode,page,now):
    z=p['playerInfo'];m=p['map'];rows=m['items'];s=local(p)
    out=dict(serial=s.get('seq23',0),now=now)
    if mode=='admin':
        if page=='lab':
            free=_free23(p)
            out['roster']=[dict(**_dragon23(db[x['type']]),id=x['id'],nickname=x.get('name',''),free=x['id'] in free,lv=level_from_xp(x.get('xp',0)),xp=x.get('xp',0)) for x in m.get('dragons',[]) if x['type'] in db]
            out['structures']=[dict(model=v['id'],name=v['name'],lv=v.get('min_level',1),group=v['group_type'],amount=_inventory(p)['items'].get(str(v['id']),0)) for v in db.values() if _supported1(v)]
            return out
        out.update(balances={k:z[k] for k in ('cash','gold','food','xp')},history=s.get('audit23',[]),
                   dragons=[_dragon23(it) for it in db.values() if it.get('group_type')=='DRAGON' and it.get('attributes')] if page=='world' else [],
                   zones=_zones23(c,p),timers=_timers23(p,c,db,now))
        return out
    if page=='missions':
        out['next']=next((r['xp_required'] for r in c['levels'] if r['level']==z['level']+1),None)
        day=_today23(p);done=_seed_goals(p)['claimed'];goals=[]
        for n,data in enumerate(p['privateState'].get('goals',[])):
            g=c['goals'].get(str(n))
            if not g or not isinstance(data,list) or n in done:continue
            v=_proof(p,c,g)
            if v is None:continue
            goals.append(dict(id=n,title=g.get('headline') or g.get('definicion'),progress=v,target=g.get('steps',1),reward=g.get('reward_canvas') or g.get('reward',{})))
        out.update(tasks=[dict(id=k,title=t,target=n,progress=day['counts'].get(k,0),claimed=k in day['claimed'],reward=r) for k,t,n,r in _TASKS23],
                   day=day['date'],goals=goals,points=p['privateState'].get('achievement_points',0))
    if page in ('dragons','eggs'):
        free=_free23(p);units=[];sites=[];jobs=[]
        residents=_residents11(p);occupied={}
        for d in m.get('dragons',[]):
            it=db.get(d['type'])
            if not it:continue
            home=str(d.get('habitatId',0));occupied[home]=occupied.get(home,0)+1
            units.append(dict(**_dragon23(it),id=d['id'],nickname=d.get('name',''),home=home,
                              lv=level_from_xp(d.get('xp')),xp=d.get('xp',0),food=_food23(c,d),
                              free=d['id'] in free,breed=bool(it.get('can_breed',1))))
        for k,row in rows.items():
            it=db.get(row[0],{})
            if it.get('group_type')!='HABITAT' or props(row).get('tb'):continue
            balance,rate,part=_income23(p,db,k,now,residents,display=True)
            sites.append(dict(key=k,name=it['name'],element=it['element_type'],capacity=_flag(row,db,'capacity'),
                              occupied=occupied.get(k,0),amount=balance,rate=rate,part=part,limit=_flag(row,db,'max_gold')))
        for k,row in _centers23(p,db):
            job=(m.get('work') or {}).get(k)
            jobs.append(dict(key=k,name=db[row[0]]['name'],end=job[2]+job[3] if job else None,
                             child=db.get(job[4],{}).get('name','Cría') if job else None))
        out.update(sites=sites,units=units,centers=jobs,maxlv=_maxlv(p,db),capacity=_incubator23(p,db)[1])
        if page=='eggs':
            out['eggs']=[dict(**_dragon23(db[e['type']]),id=e['id'],nickname=e.get('name'),end=e['ts']+db[e['type']].get('hatching_time',0)) for e in m.get('eggs',[]) if e['type'] in db]
            stock={}
            for x in _inventory(p)['dragons']:
                n=x.get('iid')
                if x.get('lvl',0)==0 and n in db:stock[n]=stock.get(n,0)+1
            out['stock']=[dict(**_dragon23(db[n]),count=stock[n]) for n in sorted(stock)]
            # Give the shop enough data to warn before charging for an egg.
            out['habitats']=[dict(model=i['id'],name=i['name'],element=i['element_type'],lv=i.get('min_level',1))
                             for i in db.values() if i.get('group_type')=='HABITAT' and i.get('in_store') and i.get('costs')]
            out['shop']=[dict(**_dragon23(q),price=q['costs']) for q in db.values() if q.get('group_type')=='DRAGON' and q.get('in_store') and q.get('costs') and z['level']>=q.get('in_store_min_level',0)]

    if page=='farms':
        out['crops']=[dict(id=j+1,price=cost,seconds=int(val(c,'COLLECT_MINUTES')[j]*60),
                           food=val(c,'COLLECT_VALUES')[j],xp=val(c,'COLLECT_XP')[j])
                      for j,cost in enumerate(val(c,'COLLECT_PRICE'))]
        out['farms']=[]
        for k,row in rows.items():
            it=db.get(row[0],{})
            if it.get('group_type')!='FARM' or props(row).get('tb'):continue
            crop=props(row).get('cp',0)
            out['farms'].append(dict(key=k,name=it['name'],choices=_flag(row,db,'multiCollectable')*3,crop=crop,
                                     end=row[3]+out['crops'][crop-1]['seconds'] if crop else None))
    if page=='build':
        store=_inventory(p)['items']
        out['tiles']=m['expansions'];out['objects']=[];out['models']=[]
        counts={};totals={};built=set();limits=val(c,'LIMITS',{})
        for r in rows.values():
            group=db.get(r[0],{}).get('group_type')
            totals[group]=totals.get(group,0)+1
            counts[r[0]]=counts.get(r[0],0)+1
            if not props(r).get('tb'):built.add(r[0])
        for k,row in rows.items():
            it=db.get(row[0],{})
            w,h=it.get('width',1),it.get('height',1)
            if row[4]%2:w,h=h,w
            out['objects'].append(dict(key=k,name=it.get('name',k),x=row[1],y=row[2],w=w,h=h,model=row[0],
                                       decor=it.get('group_type') in ('DECO','BOOSTER') and not props(row).get('tb')))
        for n,it in db.items():
            group=it.get('group_type')
            if group not in ('DECO','HABITAT','BUILDING','BOOSTER','FARM','SOCIAL BUILDING'):continue
            qty=store.get(str(n),0)
            if not qty and not (it.get('in_store') and it.get('costs')):continue
            unavailable=''
            limit=it.get('building_limit_same_id',-1)
            missing=[v for v in it.get('properties',{}).get('required_items',[]) if v not in built]
            if missing:
                unavailable='Construye primero '+', '.join(db.get(v,{}).get('name',str(v)) for v in missing)+'.'
            elif limit>0 and counts.get(n,0)>=limit:
                unavailable='Límite de este edificio · '+str(counts[n])+'/'+str(limit)
            elif group in limits:
                cap=get_element_limit(c,group,z['level'])
                used=totals.get(group,0)
                if used>=cap:
                    following=min((int(k) for k,v in limits[group].items() if int(k)>z['level'] and v>used),default=0)
                    unavailable='Límite alcanzado · '+str(used)+'/'+str(cap)
                    if following:unavailable+=' · Siguiente plaza en nivel '+str(following)
            out['models'].append(dict(model=n,group=group,name=it['name'],art=it.get('img_name',''),count=qty,blocked=unavailable,
                                      lv=it.get('min_level',1),price=it.get('costs',{}),seconds=it.get('build_time',0),
                                      w=it.get('width',1),h=it.get('height',1)))
    return out


def _zones23(c,p):
    skip=set(val(c,'DEACTIVATED_EXPANSIONS_CANVAS',[]));out={}
    for t in c['expansions']:
        n=t['islandID'];k=t['id']
        if n>=0 and k not in skip and k not in p['map']['expansions']:out.setdefault(n,[]).append(k)
    return [dict(zone=n,tiles=v) for n,v in sorted(out.items())]

def _timers23(p,c,db,now):
    out=[]
    def add(kind,key,name,end):
        if end>now:out.append(dict(kind=kind,key=str(key),name=name,end=int(end)))
    for k,r in _items23(p).items():
        title=db.get(r[0],{}).get('name',k)
        add('build',k,title,props(r).get('tb') or 0)
        cp=props(r).get('cp')
        if cp and db.get(r[0],{}).get('group_type')=='FARM':
            add('farm',k,title,r[3]+int(val(c,'COLLECT_MINUTES')[cp-1]*60))
    for k,j in (p['map'].get('work') or {}).items():
        if len(j)==4:
            add('training',k,'Entrenamiento · '+db[22]['name'],j[2]+_training_time(c,j[1]))
        else:
            add('breed',k,'Cruce · '+db.get(j[4],{}).get('name',''),j[2]+j[3])
    for e in p['map'].get('eggs',[]):
        it=db.get(e['type'],{})
        add('egg',e['id'],it.get('name','Huevo'),e.get('ts',0)+it.get('hatching_time',0))
    if not local(p).get('pending'):
        add('cup',0,'Descanso del Coliseo',int(p['privateState'].get('beginTournamentTs',0))+int(val(c,'TOURNAMENT_COOLDOWN',12)*3600))
    return out

def _supported1(v):
    return v.get('in_store')==1 and v.get('group_type') in ('BUILDING','FARM','HABITAT','BOOSTER') and v.get('width',0)>0 and v.get('height',0)>0

def _admin23(p,c,db,a,now):
    s=local(p);z=p['playerInfo'];m=p['map'];rows=m['items'];op=a['op']
    audit=s.setdefault('audit23',[]);entry=dict(op=op,ts=now)
    if op in ('wallet','reverse'):
        key=a['resource'];need(key in ('gold','food','xp'),'Recurso no válido.')
        before=z[key]
        if op=='reverse':
            need(audit and audit[-1]['op']=='wallet' and audit[-1]['resource']==key and audit[-1]['after']==before,'El saldo ya cambió.')
            after=audit[-1]['before']
        else:
            n=integer(a['amount'],0,9007199254740991)
            after={'add':before+n,'subtract':before-n,'set':n}.get(a['operation'])
        maxval=9007199254740991 if key=='xp' else 2147483647
        minval=0
        if key=='xp':
            minval=next((r['xp_required'] for r in c['levels'] if r['level']==z['level']),0)
        need(after!=before and type(after) is int and minval<=after<=maxval,'Valor fuera del rango de este nivel.')
        z[key]=after
        entry.update(resource=key,before=before,after=after,title={'gold':'Oro','xp':'XP','food':'Comida'}[key])
    elif op=='dragonLevel':
        key=integer(a['key'],1)
        dragon=next((q for q in m.get('dragons',[]) if q['id']==key),None)
        need(dragon and key in _free23(p),'Ese dragón está ocupado.')
        need(dragon.get('xp',0)==a['xp'] and dragon['type'] in db,'El dragón ha cambiado.')
        lv=integer(a['level'],1,40)
        old=level_from_xp(dragon.get('xp',0))
        need(lv!=old,'El dragón ya tiene ese nivel.')
        _settle23(p,db,dragon.get('habitatId'),now)
        dragon['xp']=(lv-1)*4
        entry.update(title=db[dragon['type']]['name']+' · '+str(old)+' → '+str(lv))
    elif op=='structure':
        n=integer(a['model']);obj=db.get(n,{})
        need(_supported1(obj),'Edificio no compatible.')
        items=_inventory(p)['items']
        limit=int(obj.get('building_limit_same_id') or -1)
        qty=integer(items.get(str(n),0),0,499)
        need(limit<=0 or sum(v[0]==n for v in rows.values())+qty<limit,'Ya alcanzaste el máximo de este edificio.')
        items[str(n)]=qty+1
        entry.update(title='Inventario · '+obj['name'])
    elif op=='finishAll':
        expected=a.get('entries')
        need(isinstance(expected,list) and 0<len(expected)<=15000,'Sin esperas seleccionadas.')
        current=_timers23(p,c,db,now)
        allowed={(v['kind'],v['key'],v['end']) for v in expected}
        targets=[v for v in current if (v['kind'],v['key'],v['end']) in allowed]
        need(targets,'Las esperas ya han finalizado.')
        for row in targets:_adjust1(p,c,db,row,0,now)
        entry.update(title='Esperas finalizadas · '+str(len(targets)))
    elif op=='give':
        n=integer(a['model']);it=db.get(n,{})
        need(it.get('group_type')=='DRAGON' and it.get('attributes'),'No hay datos para ese dragón.')
        stock=_inventory(p)['dragons']
        need(len(stock)<500,'Almacén de dragones lleno.')
        stock.append(dict(iid=n,lvl=0))
        entry.update(title='Inventario · '+it['name'])
    elif op=='zone':
        zone=integer(a['zone'],0,99)
        choices=[v for v in _zones23(c,p) if v['zone']<=zone]
        need(any(v['zone']==zone for v in choices),'Ya está desbloqueada.')
        cells=[k for v in choices for k in v['tiles']]
        m['expansions'].extend(cells)
        entry.update(title='Hasta isla '+str(zone+1)+' · +'+str(len(cells))+' parcelas')

    elif op=='timer':
        row=next((r for r in _timers23(p,c,db,now) if r['kind']==a['kind'] and r['key']==a['key'] and r['end']==a['end']),None)
        need(row,'El tiempo ya cambió. Actualiza la lista.')
        left=integer(a['seconds'],0,2592000)
        _adjust1(p,c,db,row,left,now)
        entry.update(title=row['name']+' · '+str(left)+' s')
    else:raise RuleError('Acción de desarrollo desconocida.')
    audit.append(entry);s['audit23']=audit[-60:]

def _adjust1(p,c,db,row,left,now):
        m=p['map'];rows=m['items']
        key=row['key'];kind=row['kind'];end=now+left
        # Keep the original duration, shift the start in its native representation.
        if kind=='build':
            props(rows[key])['tb']=end
            if not left:building(p,c,'finish_building',[key,0],db,now,False)
        if kind=='farm':
            r=rows[key];r[3]=end-int(val(c,'COLLECT_MINUTES')[props(r)['cp']-1]*60)
        if kind=='training':
            j=m['work'][key];j[2]=end-_training_time(c,j[1])
            if not left:_training(p,c,db,'finish_training',[key],now)
        if kind=='breed':
            j=m['work'][key];j[2]=end-j[3];rows[key][3]=j[2]
        if kind=='egg':
            e=next(x for x in m['eggs'] if str(x['id'])==key);e['ts']=end-db[e['type']]['hatching_time']
        if kind=='cup':p['privateState']['beginTournamentTs']=end-int(val(c,'TOURNAMENT_COOLDOWN',12)*3600)

def _cmd23(p,cmd,args):
    # One packet for all rations. Preconditions are checked before any writes.
    ops=args if cmd=='feed_dragon' else [args]
    packets=[dict(cmd=cmd,args=a,number=random.getrandbits(31),time=int(time.time())) for a in ops]
    status,_,_=_dispatch('/static/dragoncity/srv/packet.php','POST','',urlencode(dict(data=json.dumps(dict(commands=packets)))))
    err=_message()
    if status!=200 or err:
        save_player(p,_uid)
        raise RuleError(err or 'El juego rechazó el cambio.')
    return load_player(_uid)


def _play23(p,c,db,a,now):
    m=p['map'];rows=m['items'];z=p['playerInfo'];op=a['op'];key=str(a.get('key',''))
    if op=='feed':
        u=next((x for x in m.get('dragons',[]) if str(x['id'])==key),None)
        need(u and u['xp']==a['xp'],'El dragón ha cambiado.')
        qty=integer(a['qty'],1,4-u['xp']%4)
        price=_food23(c,u)
        need(price and z['food']>=price*qty,'Comida insuficiente.')
        return _cmd23(p,'feed_dragon',[[u['id']] for _ in range(qty)])
    if op=='collectGold':
        total=0;residents=_residents11(p) if key=='all' else None
        for k,r in rows.items():
            if key not in ('all',k) or db.get(r[0],{}).get('group_type')!='HABITAT':continue
            gold,_=_income23(p,db,k,now,residents)
            if not gold:continue
            note_gather(p,'HABITAT',k)
            _settle23(p,db,k,now,income=gold);local(p)['bank23'].pop(k,None);props(r).pop('ar',None);r[3]=now;total+=gold
        need(total>0,'Todavía no hay oro disponible.')
        money(p,{'g':total})
    elif op=='cross':
        need(not (m.get('work') or {}).get(key),'El centro ya está ocupado.')
        return _cmd23(p,'breed_dragon',[integer(key),integer(a['first']),integer(a['second']),0])
    elif op=='transfer':
        tower,capacity=_incubator23(p,db)
        need(tower and len(m.get('eggs',[]))<capacity,'Sin plazas en la torre.')
        need((m.get('work') or {}).get(key),'El huevo ya fue trasladado.')
        return _cmd23(p,'finish_breeding2',[int(key),_uid23(p),int(tower)])
    elif op=='incubate':
        n=integer(a['model']);it=db.get(n,{})
        need(it.get('group_type')=='DRAGON' and _room(p,db),'Comprueba el dragón y la capacidad de la torre.')
        if a.get('inventory'):
            stock=_inventory(p)['dragons']
            ix=next((j for j,d in enumerate(stock) if d.get('iid')==n and not d.get('lvl')),None)
            need(ix is not None,'Este huevo no está en el inventario.')
            stock.pop(ix)
            m.setdefault('eggs',[]).append(dict(id=_uid23(p),type=n,name=it['name'],xp=0,ts=now,hatched=False))
        else:
            need(it.get('in_store') and z['level']>=it.get('in_store_min_level',0) and it.get('costs'),'Este huevo no está a la venta.')
            return _cmd23(p,'buy_egg',[_uid23(p),n])
    elif op=='hatch':
        egg=next((e for e in m.get('eggs',[]) if str(e['id'])==key),None)
        need(egg,'El huevo ya salió de la torre.')
        name=str(a.get('name','')).strip() or egg.get('name') or 'Dragón'
        need(len(name)<=32 and not re.search(r'[<>;\x00-\x1f]',name),'Escribe un nombre sencillo.')
        return _cmd23(p,'hatch_egg',[int(key),int(key),integer(a['home']),name])

    elif op in ('plant','harvest'):
        r=rows.get(key)
        need(r and db[r[0]].get('group_type')=='FARM' and not props(r).get('tb'),'Granja no disponible.')
        if op=='plant':return _cmd23(p,'activate',[int(key),integer(a['crop'],1,9)])
        need(props(r).get('cp'),'La granja está vacía.')
        return _cmd23(p,'collect',[int(key),'fc'])
    elif op=='place':
        n=integer(a['model']);obj=db.get(n,{})
        need(obj.get('group_type') in ('DECO','BOOSTER','HABITAT','FARM','BUILDING','SOCIAL BUILDING'),'Objeto no disponible.')
        x,y=integer(a['x']),integer(a['y'])
        new=_uid23(p,True)
        if a.get('inventory'):
            need(z['level']>=obj.get('min_level',1),'Falta nivel para colocar este edificio.')
            p=_cmd23(p,'place_stored_item',[new,n,x,y])
            if isinstance(p.get('nextUid'),dict):p['nextUid']['building']=new+1
        else:
            need(obj.get('in_store') and obj.get('costs'),'Este edificio requiere una mejora.')
            return _cmd23(p,'buy',[new,n,x,y,0,0,1])
    elif op=='putAway':
        need(rows.get(key) and db[rows[key][0]].get('group_type') in ('DECO','BOOSTER'),'Selecciona una decoración o cristal.')
        return _cmd23(p,'store_item',[int(key)])
    elif op=='daily':
        day=_today23(p)
        need(day['date']==a['day']==now//86400 and key not in day['claimed'],'Objetivo ya cobrado o caducado.')
        task=next((t for t in _TASKS23 if t[0]==key),None)
        need(task and day['counts'].get(key,0)>=task[2],'Objetivo incompleto.')
        money(p,task[3]);day['claimed'].append(key)
        state=p['privateState'];state['achievement_points']=state.get('achievement_points',0)+35
    elif op=='mission':
        visible=_panel_view23(p,c,db,'land','missions',now)['goals']
        need(any(str(x['id'])==key and x['progress']>=x['target'] for x in visible),'Objetivo no disponible.')
        _goal(p,c,[int(key)])
    elif op=='level':
        return _cmd23(p,'level_up',[z['level']+1])
    else:raise RuleError('Operación desconocida.')
    return p


def _island23(p,c,a):
    db=catalog(c);acting=a['op']!='view';now=int(time.time())
    try:
        if acting:
            need(a.get('serial')==local(p).get('seq23',0),'Esta pantalla cambió. Pulsa actualizar.')
            if a['mode']=='admin':_admin23(p,c,db,a,now)
            else:
                need(int(p['playerInfo'].get('completed_tutorial',0))>0,'Termina el tutorial en Jugar antes de modificar la isla.')
                p=_play23(p,c,db,a,now)
            local(p)['seq23']=a['serial']+1
            check_save(p,_uid)
        result=_panel_view23(p,c,db,a['mode'],a['page'],now)
        if acting:save_player(p,_uid)
        return jsonify(dict(data=result))
    except RuleError as e:
        return jsonify(dict(error=str(e)))


def _goods23(market,uid):
    # Keep the first 8 offers and their sold flags on upgrades.
    if market.get('stock23'):return market
    db=catalog(load_game_config(uid))
    level=load_player(uid)['playerInfo']['level']
    rng=random.Random(str(market.get('generated_at',0))+'|'+str(uid))
    offers=market['offers']
    for group,points in [('HABITAT',140),('DECO',70)]:
        pool=[it for it in db.values() if it.get('group_type')==group and it.get('in_store')
              and it.get('costs',{}).get('g') and it.get('min_level',1)<=level]
        if pool:
            it=rng.choice(pool)
            offers.append(dict(id=1+max((o['id'] for o in offers),default=0),type='habitat',group=group,
                               habitat_id=it['id'],cost=points,name=it['name'],img=it.get('img_name',''),sold=False))
    market['stock23']=True
    with open(_market_path(uid),'w',encoding='utf-8') as f:json.dump(market,f,ensure_ascii=False)
    return market

