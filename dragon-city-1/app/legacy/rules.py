"""Local integrity and lifecycle checks around the supplied desktop commands.
Executed in the same Python namespace as legacy.py and adapter.py.
"""
class RuleError(ValueError):
    pass

def need(ok,message):
    if not ok: raise RuleError(message)

def integer(v,low=0,high=9007199254740991):
    if isinstance(v,str) and re.fullmatch(r'[0-9]{1,16}',v): v=int(v)
    need(type(v) is int and low<=v<=high,'Número fuera del intervalo permitido.')
    return v

def local(p):
    return p.setdefault('privateState',{}).setdefault('local20',{})

def props(row):
    return row[6] if len(row)>6 and isinstance(row[6],dict) else {}

# Never put derived data inside the signed or saved configuration.
_catalog_rows = None
_catalog_index = None
def catalog(c):
    global _catalog_rows, _catalog_index
    rows = c['items']
    if _catalog_rows is None or rows is not _catalog_rows[0] or len(rows) != _catalog_rows[1]:
        _catalog_index = {int(v['id']):v for v in rows}
        _catalog_rows = (rows,len(rows))
    return _catalog_index

def val(c,k,default=None):
    return c['globals'].get(k,{}).get('value',default)

def money(p,cost,sign=1):
    z=p['playerInfo']
    need(isinstance(cost,dict),'Importe desconocido.')
    changes={}
    for k,key in [('g','gold'),('c','cash'),('f','food'),('x','xp')]:
        n=integer(cost.get(k,0))
        if n:
            changes[key]=z[key]+sign*n
            need(0<=changes[key]<=9007199254740991,'Saldo insuficiente o fuera del límite.')
    z.update(changes)

def _verify_extension(st):
    if not st:return
    need(isinstance(st.get('receipts',{}),dict) and len(st.get('receipts',{}))<=384,'Registro de operaciones inválido.')
    need(isinstance(st.get('claimed',[]),list) and all(type(k) is int for k in st.get('claimed',[])),'Misiones inválidas.')
    for r in st.get('attempts',[]):
        integer(r['ts'])
    for r in st.get('gems',[]):
        integer(r['ts']);integer(r['before']);integer(r['after']);integer(r['seq'])
        need(r['op'] in ('add','subtract','set','undo'),'Cambio de gemas inválido.')
    integer(st.get('gemVersion',0))
    integer(st.get('seq23',0))
    audit=st.get('audit23',[])
    need(isinstance(audit,list) and len(audit)<=60,'Historial inválido.')
    for item in audit:
        integer(item['ts'])
        need(isinstance(item['title'],str) and item['op'] in ('wallet','reverse','give','zone','timer','structure','dragonLevel','finishAll'),'Cambio inválido.')
        if item['op'] in ('wallet','reverse'):
            need(item['resource'] in ('gold','food','xp'),'Recurso desconocido.')
            integer(item['before']);integer(item['after'])
    events=st.get('gather1',{})
    need(isinstance(events,dict) and set(events)<=set(['HABITAT','FARM']),'Registro de recogida inválido.')
    for sites in events.values():
        need(isinstance(sites,list) and len(sites)<=500 and len(sites)==len(set(sites)),'Recogidas inválidas.')
        for key in sites:integer(key,1)
    bank=st.get('bank23',{})
    need(isinstance(bank,dict),'Registro de oro inválido.')
    for k,v in bank.items():integer(k);integer(v)
    if 'day23' in st:
        day=st['day23'];integer(day['date'])
        valid={x[0] for x in _TASKS23}
        need(isinstance(day['counts'],dict) and isinstance(day['claimed'],list) and
             set(day['counts'])<=valid and set(day['claimed'])<=valid,'Registro diario inválido.')
        for n in day['counts'].values():integer(n)
    b=st.get('fight')
    if not b:return
    need(b['mode'] in ('cup','practice','league') and b['phase'] in ('active','won','lost'),'Combate inválido.')
    integer(b['turn'],1)
    need(isinstance(b['key'],str) and isinstance(b['log'],list) and isinstance(b['kills'],dict),'Combate incompleto.')
    for team,index in [('us','u'),('them','v')]:
        ranks=b[team]
        need(isinstance(ranks,list) and 1<=len(ranks)<=10,'Equipo inválido.')
        current=integer(b[index],0,len(ranks)-1)
        for d in ranks:
            integer(d['hp'],0,integer(d['maximum'],1));integer(d['lv'],1,100)
            need(isinstance(d['name'],str) and isinstance(d['moves'],list) and 1<=len(d['moves'])<=4,'Ataques inválidos.')
            for move in d['moves']:
                integer(move['id']);integer(move['power'],1)
                need(isinstance(move['element'],str) and isinstance(move['name'],str),'Ataque inválido.')
        if b['phase']=='active':
            need(ranks[current]['hp']>0,'Turno inválido.')


def check_save(p,uid=None):
    need(isinstance(p,dict) and all(isinstance(p.get(k),dict) for k in ['map','playerInfo','privateState']),'Partida incompleta.')
    m,z,ps=p['map'],p['playerInfo'],p['privateState']
    if uid: need(str(z.get('pid'))==str(uid),'El identificador del perfil no coincide.')
    for k in ['xp','level','gold','cash','food']:
        need(type(z.get(k)) is int,'Saldo o nivel inválido.')
        integer(z[k],1 if k=='level' else 0,999 if k=='level' else 9007199254740991)
    need(isinstance(m.get('items'),dict) and len(m['items'])<=15000 and isinstance(m.get('expansions'),list),'Mapa incompleto.')
    need(len(set(m['expansions']))==len(m['expansions']) and all(type(k) is int and 1<=k<=150 for k in m['expansions']),'Parcelas inválidas.')
    for k,row in m['items'].items():
        integer(k)
        need(isinstance(row,list) and len(row)>=6 and all(type(v) is int for v in row[:3]),'Edificio inválido.')
        integer(row[0]);integer(row[1],0,255);integer(row[2],0,255)
        if 'tb' in props(row):integer(props(row)['tb'])
        need(all(type(x) is int for x in row[3:6]),'Estado de construcción inválido.')
    seen=set()
    for key in ('dragons','eggs'):
        need(isinstance(m.get(key,[]),list),'Lista de dragones inválida.')
        for d in m.get(key,[]):
            need(isinstance(d,dict),'Registro inválido.')
            num=integer(d.get('id'),1);integer(d.get('type'),1)
            need(num not in seen,'Identificador de dragón repetido.')
            seen.add(num)
    need(isinstance(ps.get('goals',[]),list) and isinstance(ps.get('local20',{}),dict),'Estado de objetivos inválido.')
    need(isinstance(m.get('work',{}),dict) or m.get('work')==[],'Registro de cría inválido.')
    for key,job in (m.get('work') or {}).items():
        row=m['items'].get(str(key))
        if row and row[0]==22:
            need(isinstance(job,list) and len(job)==4,'Registro de entrenamiento incompleto.')
            for x in job[:3]:integer(x)
            integer(job[3],0,3)
            need(any(u['id']==job[0] for u in m.get('dragons',[])),'Falta el dragón del entrenamiento.')
        else:
            need(isinstance(job,list) and len(job)>=5,'Registro de cría incompleto.')
            for x in job[:5]:integer(x)
    _verify_extension(ps.get('local20'))
    return True

def _validate_json(raw,owner):
    try:
        p=json.loads(raw)
        check_save(p,owner or None)
        return True
    except Exception:
        return False

def _import_json(raw):
    p=json.loads(raw)
    check_save(p)
    p['playerInfo'].update(pid=_uid,name=_name)
    check_save(p,_uid)
    save_player(p,_uid)
    return _stats()

def footprint(it,x,y,frame):
    # In the original map the anchor is the far corner of the building.
    w,h=integer(it.get('width',1),1,30),integer(it.get('height',1),1,30)
    if frame%2:w,h=h,w
    return {(a,b) for a in range(x-w+1,x+1) for b in range(y-h+1,y+1)}

def placement(p,items,model,x,y,frame,exclude=None):
    m=p['map']; tiles=set(m['expansions'])
    area=footprint(model,integer(x,1,100),integer(y,1,150),integer(frame,0,32))
    need(all(a>=1 and b>=1 and 1+(a-1)//10+10*((b-1)//10) in tiles for a,b in area),'El edificio sale del terreno comprado.')
    for key,row in m['items'].items():
        if key==exclude:continue
        block=footprint(items.get(row[0],{}),row[1],row[2],int(row[4] or 0))
        need(area.isdisjoint(block),'Hay otro edificio u obstáculo en esas casillas.')

def unlocks(p,c):
    m=p['map'];owned=set(m['expansions'])
    tiles={e['id']:e for e in c['expansions'] if e['islandID']>=0}
    land={tiles[k]['islandID'] for k in owned if k in tiles}
    prices=c.get('expansion_prices',[])
    price=prices[len(owned)] if len(owned)<len(prices) else None
    islands=val(c,'ISLANDS_COSTS',[])
    unavailable=set(val(c,'DEACTIVATED_EXPANSIONS_CANVAS',[]))
    result=[]
    for k,e in tiles.items():
        if k in owned or k in unavailable:continue
        zone=e['islandID']
        if zone in land:
            if not price or not any(a in owned and t['islandID']==zone and abs(t['x']-e['x'])+abs(t['y']-e['y'])==1 for a,t in tiles.items()):continue
            cost={'g':price['coins'],'c':price['cash']}
            if price.get('neighbors',0)>len(p.get('neighbors',[])):cost.pop('g',None)
            new=False
        else:
            if zone>=len(islands) or zone!=max(land,default=-1)+1:continue
            if any(t['islandID']==zone-1 and a not in owned and a not in unavailable for a,t in tiles.items()):continue
            cost=islands[zone].get('value',islands[zone]);new=True
        for k2,n in cost.items():
            if k2 in ('c','g') and type(n) is int and n>0:
                result.append(dict(id=k,zone=zone,unlock=new,currency=k2,price=n))
    return result

def expansion(p,c,cmd,args):
    key=integer(args[0],1,150)
    if key in p['map']['expansions']:return
    choice=next((t for t in unlocks(p,c) if t['id']==key and
        ((cmd=='expand_island' and t['unlock'] and t['zone']==integer(args[1])) or
         (cmd!='expand_island' and not t['unlock'] and t['currency']==('g' if cmd=='expand_gold' else 'c')))),None)
    need(choice,'La parcela aún no está disponible con ese pago.')
    money(p,{choice['currency']:choice['price']},-1)
    p['map']['expansions'].append(key)

# Ruins have a fixed, floating position outside the purchasable plots.
_SANCTUARY=(175,176,177,178,179,180,197,198,199)

def _sync_sanctuary(p):
    # Older saves may have paid for activation without advancing the map ID.
    # Reconcile in memory and persist only on the next normal save.
    row=p.get('map',{}).get('items',{}).get('152')
    if not row or row[0] not in _SANCTUARY:return
    ps=p['privateState'];state=ps.get('breedingSanctuary') or {}
    if not state.get('activated') and row[0]==175:return
    level=max(_SANCTUARY.index(row[0]),int(state.get('level') or 1))
    level=min(level,len(_SANCTUARY)-1)
    row[0]=_SANCTUARY[level]
    state.update(activated=1,level=level)
    ps['breedingSanctuary']=state

def _sanctuary_price(p,c,row):
    if row[0]==175:return catalog(c)[176]['costs']
    state=p['privateState'].get('breedingSanctuary') or {}
    config=c.get('sanctuary_breeding',{}).get('upgrades_config',[])
    step=next((x for x in config if x['id']==state.get('level') and x['item_id']==row[0]),None)
    if not step:return None
    total=integer(step['rebuild_cost'])
    discount=int(state.get('stepsBought',0)*(total/integer(step['num_steps'],1)))
    return {'c':max(0,total-discount)}

def _sanctuary(p,c,activate):
    row=p['map']['items'].get('152')
    need(row and row[0] in _SANCTUARY,'No se encontró el santuario.')
    if activate and row[0]!=175:return
    need(activate==(row[0]==175),'Activa primero el santuario.')
    need(not props(row).get('tb') and '152' not in (p['map'].get('work') or {}),'Santuario ocupado.')
    db=catalog(c);current=db[row[0]];nxt=db.get(current.get('upgrades_to'))
    price=_sanctuary_price(p,c,row)
    need(nxt and price is not None,'Santuario al nivel máximo disponible.')
    need(p['playerInfo']['level']>=nxt.get('min_level',1),'Falta nivel para el santuario.')
    money(p,price,-1)
    state=p['privateState'].setdefault('breedingSanctuary',{})
    if activate:
        state.update(activated=1,level=1,stepsBought=0,userLevelLastStep=1,percentGoldLastStep=1)
    else:
        money(p,{'x':current.get('xp',0)})
        percent=c['sanctuary_breeding'].get('general_config',{}).get('PERCENT_OF_ACCUMULATED_GOLD',5)
        state.update(level=state['level']+1,stepsBought=0,userLevelLastStep=p['playerInfo']['level'],
                     percentGoldLastStep=round(p['playerInfo']['gold']*(percent/100)))
    row[0]=nxt['id']

def building(p,c,cmd,a,db,now,tutorial):
    m=p['map'];rows=m['items'];key=str(integer(a[0],1));level=p['playerInfo']['level']
    row=rows.get(key)
    if cmd=='buy':
        if row:
            need(row[0]==integer(a[1]),'Ya existe un objeto con ese identificador.')
            return
        model=db.get(integer(a[1]),{})
        group=model.get('group_type')
        need(group and group not in ('DRAGON','OBSTACLE','LAND') and model.get('in_store',1)==1 and 'costs' in model,'Este objeto no está disponible en la tienda.')
        need(level>=model.get('min_level',1),'Falta nivel para construir.')
        limit=model.get('building_limit_same_id',-1)
        if limit>0:need(sum(r[0]==model['id'] for r in rows.values())<limit,'Límite de este edificio alcanzado.')
        if group in val(c,'LIMITS',{}):
            need(sum(db.get(r[0],{}).get('group_type')==group for r in rows.values())<get_element_limit(c,group,level),'Límite de edificios de este nivel alcanzado.')
        x,y,stage,frame,flag=map(integer,a[2:7])
        placement(p,db,model,x,y,frame)
        money(p,model['costs'],-1)
        attrs={'ar':0,'lat':now} if group=='HABITAT' else {}
        row=[model['id'],x,y,stage,frame,flag,attrs]
        rows[key]=row
        if isinstance(p.get('nextUid'),dict):p['nextUid']['building']=max(int(p['nextUid'].get('building',0)),int(key)+1)
    else:
        need(row is not None and row[0] in db,'Edificio ausente.')
        model=db[row[0]]
        attrs=props(row)
        if cmd=='finish_building':
            if not attrs.get('tb'):return
            left=integer(attrs['tb'])-now
            if left>1 and not tutorial:
                need(len(a)>1 and a[1] in (1,True,'1'),'Construcción en curso.')
                if left>val(c,'BUILD_SPEEDUP_MIN_TIME',10):
                    minutes,unit=val(c,'BUILD_SPEEDUP_PRICING',[5,1])
                    money(p,{'c':math.ceil(left/(minutes*60))*unit},-1)
            attrs.pop('tb');row[3]=0
            money(p,{'x':model.get('xp',0)})
            return
        need(not attrs.get('tb'),'Termina antes la construcción.')
        if cmd in ('move','orient'):
            x,y,frame=map(integer,a[1:4]) if cmd=='move' else (row[1],row[2],integer(a[1]))
            placement(p,db,model,x,y,frame,key)
            row[1],row[2],row[4]=x,y,frame
            return
        need(not attrs.get('cp') and key not in (m.get('work') or {}),'El edificio está ocupado.')
        if key=='152' and row[0] in _SANCTUARY:
            _sanctuary(p,c,row[0]==175)
            return
        nxt=db.get(model.get('upgrades_to'))
        need(nxt and 'costs' in nxt and nxt['id']!=row[0],'Mejora no disponible.')
        need(level>=nxt.get('min_level',1),'Falta nivel para mejorar.')
        if model.get('properties',{}).get('incubator'):need(not m.get('eggs'),'La torre está ocupada.')
        placement(p,db,nxt,row[1],row[2],row[4],key)
        money(p,nxt['costs'],-1)
        row[0]=nxt['id'];model=nxt
        if len(row)<7:row.append(attrs)
        else:row[6]=attrs
    seconds=integer(model.get('build_time',0))
    if seconds:attrs['tb']=now+seconds
    else:money(p,{'x':model.get('xp',0)})

def habitat(p,db,dest,typ,moving=None):
    key=str(integer(dest,1));m=p['map'];row=m['items'].get(key)
    need(row and not props(row).get('tb'),'Hábitat sin terminar.')
    site=db.get(row[0],{});dragon=db.get(int(typ),{})
    need(site.get('group_type')=='HABITAT' and dragon.get('group_type')=='DRAGON','Hábitat incompatible.')
    need(site.get('element_type') in dragon.get('attributes',[]) or site.get('element_type') in ('all','*'),'Elemento incompatible.')
    total=sum(str(d.get('habitatId'))==key and str(d['id'])!=str(moving) for d in m.get('dragons',[]))
    need(total<int(site.get('properties',{}).get('capacity',0)),'No hay espacio en el hábitat.')

def _room(p,db):
    m=p['map']
    return any(not props(row).get('tb') and db.get(row[0],{}).get('properties',{}).get('incubator') and
               len(m.get('eggs',[]))<db[row[0]]['properties'].get('capacity',1) for row in m['items'].values())

def note_gather(p,kind,key):
    # The Flash client can send collect, complete_goal and set_goals in that order.
    # Use the successful collect as proof, even before its mission UI is saved.
    seen=local(p).setdefault('gather1',{}).setdefault(kind,[])
    n=integer(key,1)
    if n not in seen and len(seen)<500:seen.append(n)

def _proof(p,c,g):
    """Return progress for goals we can prove from the island. Transient
    events are still evaluated by the original client."""
    what=g.get('event_type');target=g.get('goal_target_id')
    m=p['map'];db=catalog(c);units=m.get('dragons',[])
    if what=='CollectBuilding' and target in ('HABITAT','FARM'):
        amount=len(local(p).get('gather1',{}).get(target,[]))
        prior=p['privateState'].get('goals',[])
        index=g['id']
        if index<len(prior) and isinstance(prior[index],list) and prior[index] and type(prior[index][0]) is int:
            amount=max(amount,prior[index][0])
        return amount
    if what=='BuyBuilding':
        def match(code):
            if isinstance(target,str):return db.get(code,{}).get('group_type')==target
            seen=set();target_id=target
            while target_id and target_id not in seen:
                if code==target_id:return True
                seen.add(target_id);target_id=db.get(target_id,{}).get('upgrades_to')
            return False
        if target=='-':return None
        total=0
        for row in m['items'].values():
            if match(row[0]):total+=1
        return total
    if what=='PlaceDragonWithId':return sum(d['type']==target for d in units)
    if what=='PlaceDragonWithElement' and isinstance(target,list):
        return sum(set(target)<=set(db.get(d['type'],{}).get('attributes',[])) for d in units)
    if what=='FeedDragon' and type(target) is int:
        return sum(level_from_xp(d.get('xp'))>=target for d in units)
    if what=='WinTournament':return int(int(p['privateState'].get('currentTournament',1))>target)
    if what=='WinLeague':return int(int(p['playerInfo'].get('pvpLevel',1))>target)
    if what=='BuyIsland':return int(any(r['islandID']==target and r['id'] in m['expansions'] for r in c['expansions']))
    if what=='StartBreed' and isinstance(target,str) and target!='-':
        elements={target,g.get('goal_target_id_2')}
        if '-' in elements:return None
        for job in (m.get('work') or {}).values():
            if len(job)<5:continue
            attrs={a for d in units if d['id'] in job[:2] for a in db.get(d['type'],{}).get('attributes',[])}
            if elements<=attrs:return 1
        return int(any(elements<=set(db.get(d['type'],{}).get('attributes',[])) for d in units+m.get('eggs',[])))
    return None


def _goal(p,c,a):
    n=integer(a[0],1,10000);k=str(n);ps=p['privateState'];g=c['goals'].get(k)
    need(g,'Misión desconocida.')
    done=local(p).setdefault('claimed',[])
    if n in done:return
    progress=_proof(p,c,g)
    if progress is not None:need(progress>=integer(g.get('steps',1),1),'El objetivo todavía no está cumplido.')
    else:
        goals=ps.get('goals',[])
        need(n<len(goals) and isinstance(goals[n],list),'La misión aún no está activa.')
    reward=g.get('reward_canvas') if isinstance(g.get('reward_canvas'),dict) else g.get('reward',{})
    money(p,reward)
    ps['achievement_points']=ps.get('achievement_points',0)+35
    done.append(n)
    records=ps.get('goals',[])
    if n<len(records) and isinstance(records[n],list) and len(records[n])>=2:records[n][1]=1

def _seed_goals(p):
    st=local(p)
    if 'claimed' not in st:
        st['claimed']=[n for n,s in enumerate(p['privateState'].get('goals',[])) if isinstance(s,list) and len(s)>1 and s[1]==1]
    return st


_fault=''
def _message():
    global _fault
    note=_fault
    _fault=''
    return note

def _before20(p,c,db,cmd,a,tutorial,now):
    m=p['map'];z=p['playerInfo'];ps=p['privateState'];st=local(p)
    if cmd in ('start_training','finish_training','speed_training'):
        _training(p,c,db,cmd,a,int(time.time()))
        return True
    if cmd=='speed_breeding':
        key=str(integer(a[0],1))
        job=(m.get('work') or {}).get(key)
        if not job:return True
        need(len(job)>=5 and key in m['items'],'Ese trabajo no es una cría.')
        clock=int(time.time())
        left=job[2]+job[3]-clock
        if left>0:
            money(p,{'c':(left+3599)//3600},-1)
            job[2]=clock-job[3]
        # Even an old, already accelerated job can have two different timestamps.
        m['items'][key][3]=job[2]
        return True
    _validate23(p,c,db,cmd,a,tutorial,now)
    if cmd in ('breeding_sanctuary_activate','breeding_sanctuary_upgrade'):
        _sanctuary(p,c,cmd=='breeding_sanctuary_activate')
        return True
    if cmd in ('expand_island','expand_gold','expand_cash'):
        expansion(p,c,cmd,a);return True
    if cmd in ('buy','move','orient','finish_building','upgrade'):
        building(p,c,cmd,a,db,now,tutorial);return True
    if cmd=='complete_goal':
        _goal(p,c,a);return True
    if cmd=='set_goals':
        idx=integer(a[0],1,10000);raw=json.loads(a[1])
        need(isinstance(raw,list) and len(raw)>=2 and len(raw)<=16,'Objetivo inválido.')
        if idx in st['claimed'] and raw[1]!=1:return True
    if cmd=='level_up':
        lv=integer(a[0],1,len(c['levels']))
        if lv<=z['level']:return True
        need(lv==z['level']+1 and z['xp']>=c['levels'][lv-1]['xp_required'],'Aún falta experiencia para ese nivel.')
    if cmd=='complete_tutorial':
        if integer(a[0])<=int(z.get('completed_tutorial',0)):return True
    if cmd=='weekly_reward':
        if int(ps.get('timeStampMondayBonus',0))//604800==(now//604800):return True
        choice=json.loads(a[0])
        integer(choice[0],0,len(val(c,'MONDAY_BONUS_REWARDS',[]))-1)
        if len(choice)>1:integer(choice[1],0,len(val(c,'MONDAY_BONUS_REWARDS_DRAGONS',[]))-1)
    if cmd=='complete_collection':
        coll=next((q for q in c['collections'] if q['id']==integer(a[0])),None)
        need(coll,'Colección desconocida.')
        if coll['id'] in ps.get('completedCollection',[]):return True
        owned={d['type'] for d in m.get('dragons',[])}
        for row in ps.get('dragonarium',[]):
            if isinstance(row,list):owned.update(k.get('type') for k in row if isinstance(k,dict))
        need(set(coll['dragon_ids'])<=owned,'Faltan dragones en la colección.')
    if cmd in ('store_item','sell'):
        key=str(a[0]);row=m['items'].get(key)
        if not row:return True
        need(not props(row).get('tb') and not props(row).get('cp') and key not in (m.get('work') or {}),'Edificio en uso.')
        need(not any(str(v.get('habitatId'))==key for v in m.get('dragons',[])),'Traslada primero a los dragones.')
        need(not db[row[0]].get('properties',{}).get('incubator'),'La torre no se puede retirar.')
    if cmd=='place_stored_item':
        item=db[integer(a[1])];key=str(integer(a[0],1))
        need(key not in m['items'] and z['level']>=item.get('min_level',1),'Ubicación inválida.')
        group=item.get('group_type')
        if group in val(c,'LIMITS',{}):
            need(sum(db.get(r[0],{}).get('group_type')==group for r in m['items'].values())<get_element_limit(c,group,z['level']),'Límite de edificios alcanzado.')
        placement(p,db,item,a[2],a[3],0)
    if cmd in ('activate','collect','speed_collect'):
        row=m['items'].get(str(a[0]))
        need(row and not props(row).get('tb'),'Edificio aún no disponible.')
        cfg=db[row[0]];attrs=props(row);crop=attrs.get('cp')
        if cmd=='activate' and cfg.get('group_type')=='FARM':
            if a[1]==0:
                need(not crop,'Queda un cultivo pendiente.')
                return True
            need(not crop,'La granja ya tiene un cultivo.')
            ix=integer(a[1],1,len(val(c,'COLLECT_PRICE')))-1
            money({'playerInfo':z.copy()},val(c,'COLLECT_PRICE')[ix],-1)
        if cmd=='collect' and len(a)>1:
            if a[1]=='fc':
                if not crop:return True
                need(tutorial or int(row[3])+int(val(c,'COLLECT_MINUTES')[crop-1]*60)<=now+1,'La cosecha todavía no está lista.')
            elif type(a[1]) in (int,float):
                capacity=cfg.get('properties',{}).get('max_gold',0)
                need(0<=a[1]<=capacity and capacity>0,'Cantidad de oro inválida.')
                if attrs.get('lat',0)>=now and not st.get('bank23',{}).get(str(a[0])):return True
        if cmd=='speed_collect' and (not crop or int(row[3])+int(val(c,'COLLECT_MINUTES')[crop-1]*60)<=now):return True
    if cmd=='buy_egg':
        if any(str(d['id'])==str(a[0]) for d in m.get('dragons',[])+m.get('eggs',[])):return True
        it=db[integer(a[1])]
        need(it.get('group_type')=='DRAGON' and _room(p,db) and 'costs' in it,'Revisa el huevo y la capacidad de la torre.')
        money({'playerInfo':z.copy()},it['costs'],-1)
    if cmd=='breed_dragon':
        key=str(a[0]);job=(m.get('work') or {}).get(key)
        if job and set(job[:2])==set(a[1:3]):return True
        need(not job and key in m['items'] and not props(m['items'][key]).get('tb'),'La montaña no está disponible.')
        parents={int(d['id']) for d in m.get('dragons',[]) if int(d.get('xp',0))>=12}
        wanted={integer(a[1]),integer(a[2])}
        need(len(wanted)==2 and wanted<=parents and wanted.isdisjoint(_busy_dragons(p)),'La cría requiere dos padres disponibles de nivel 4.')
        if m.get('work')==[]:m['work']={}
    if cmd=='finish_breeding2':
        job=(m.get('work') or {}).get(str(a[0]))
        if not job:return True
        need(len(job)>=5,'Ese trabajo no es una cría.')
        need(int(time.time())>=job[2]+job[3]-1 and _room(p,db),'Tiempo de cría pendiente o torre llena.')
        need(not any(str(d['id'])==str(a[1]) for d in m.get('dragons',[])+m.get('eggs',[])),'Huevo repetido.')
    if cmd in ('hatch_egg','speed_hatch'):
        egg=next((e for e in m.get('eggs',[]) if str(e['id'])==str(a[0])),None)
        if not egg:return True
        ready=int(egg['ts'])+db[egg['type']].get('hatching_time',0)<=now+1
        if cmd=='speed_hatch' and ready:return True
        if cmd=='hatch_egg':
            need(ready or tutorial,'El huevo sigue incubándose.')
            habitat(p,db,a[2],egg['type'])
    if cmd=='move_dragon':
        d=next((x for x in m.get('dragons',[]) if str(x['id'])==str(a[0])),None)
        need(d,'Dragón desconocido.')
        habitat(p,db,a[1],d['type'],d['id'])
    if cmd in ('begin_tournament','attack_player','end_attack','end_attack_f','end_tournament','admin_speed_tournament','IslandTournamentStartBattle','IslandTournamentEndBattle'):
        _battle_guard(p,c,cmd,a)
    if cmd=='combat_leagues_start_combat':
        league=ps.get('combatLeague',{})
        need(league and any(int(t)<now for t in league.get('cooldownsEndAt',[])),'No hay intentos de liga disponibles.')
    return False

def _cmd_key(d):
    if not d.get('time') and not d.get('number'):return None
    if d.get('cmd') in ('sync','ping'):return None
    return hashlib.sha256(json.dumps(d,sort_keys=True,separators=(',',':')).encode()).hexdigest()

def _remember(p,key,result):
    if not key:return
    receipts=local(p).setdefault('receipts',{})
    receipts[key]=result if len(str(result))<2000 else 'ok'
    if len(receipts)>384:receipts.pop(next(iter(receipts)))

def _attempt(payload):
    p=load_player(_uid);now=int(time.time());st=local(p)
    key=payload.get('attempt','');position=payload.get('position')
    if not (isinstance(key,str) and re.fullmatch('[0-9a-f]{32}',key) and type(position) in (float,int) and 0<=position<=100):
        return jsonify({'status':'error'}),400
    dist=abs(position-50)
    gems=3 if dist<=5 else 2 if dist<=15 else 1 if dist<=25 else 0
    if type(payload.get('gems')) is not int or payload['gems']!=gems:return jsonify({'status':'error'}),400
    recent=[x for x in st.get('attempts',[]) if now-x['ts']<86400]
    if key in st.get('attemptKeys',[]) or len(recent)>=3:return jsonify({'status':'error'}),409
    recent.append(dict(ts=now,id=key));st['attempts']=recent
    st['attemptKeys']=(st.get('attemptKeys',[])+[key])[-128:]
    money(p,{'c':gems})
    save_player(p,_uid)
    return jsonify(dict(status='ok',gems_earned=gems,new_cash=p['playerInfo']['cash']))

def _gem_edit(p,a):
    st=local(p);events=st.setdefault('gems',[]);z=p['playerInfo'];balance=z['cash']
    seq=st.get('gemVersion',0)
    need(a.get('expected')==balance and a.get('version')==seq,'El saldo cambió. Abre el panel otra vez.')
    kind=a['op']
    if kind=='undo':
        need(events and events[-1]['op']!='undo' and events[-1]['after']==balance,'El saldo cambió o ya se deshizo.')
        after=events[-1]['before']
    else:
        value=integer(a.get('amount'),0 if kind=='set' else 1,2147483647)
        need(kind in ('add','subtract','set'),'Operación desconocida.')
        after={'add':balance+value,'subtract':balance-value,'set':value}[kind]
    need(0<=after<=2147483647 and after!=balance,'El cambio debe dejar un saldo distinto entre 0 y 2147483647.')
    z['cash']=after
    events.append(dict(seq=seq+1,ts=int(time.time()),op=kind,before=balance,after=after))
    st['gems']=events[-40:];st['gemVersion']=seq+1

def _land_view(p,c):
    z=p['playerInfo'];lv=z['level'];db=catalog(c);now=int(time.time())
    rows=[];counts={'FARM':0,'HABITAT':0}
    for k,row in p['map']['items'].items():
        obj=db.get(row[0],{});group=obj.get('group_type')
        if group in counts:counts[group]+=1
        end=props(row).get('tb');new=db.get(obj.get('upgrades_to'))
        if not end and not new:continue
        price=new and new.get('costs',{})
        if k=='152' and row[0] in _SANCTUARY and not end:
            price=_sanctuary_price(p,c,row)
            if price is None:continue
        rows.append(dict(id=k,model=row[0],name=obj.get('name',k),end=end,left=max(0,int(end or 0)-now),
                         upgrade=new and new['name'],level=new and new['min_level'],price=price))
    return dict(now=now,rows=rows,slots=len(p['map']['expansions']),choices=unlocks(p,c),counts=counts,
                limits={g:get_element_limit(c,g,lv) for g in counts},level=lv,xp=z['xp'],
                next=next((r['xp_required'] for r in c['levels'] if r['level']==lv+1),None))

def _panel_action(text):
    a=json.loads(text);mode=a['mode'];op=a['op']
    p=load_player(_uid);c=load_game_config(_uid);st=local(p)
    if mode in ('land','admin') and a.get('page'):return _island23(p,c,a)
    try:
        if op!='view':
            if mode=='admin':_gem_edit(p,a)
            elif mode=='arena':p=_battle_action(p,c,a)
            elif mode=='land':
                need(int(p['playerInfo'].get('completed_tutorial',0))>0,'Termina el tutorial en Jugar antes de modificar la isla.')
                if op=='expand':
                    opt=a['choice']
                    need(opt in unlocks(p,c),'La oferta cambió. Actualiza el panel.')
                    expansion(p,c,'expand_island' if opt['unlock'] else ('expand_gold' if opt['currency']=='g' else 'expand_cash'),[opt['id'],opt['zone']])
                else:
                    need(op in ('upgrade','finish_building'),'Acción desconocida.')
                    need(p['map']['items'][a['id']][0]==a['model'],'El edificio cambió.')
                    building(p,c,op,[a['id'],0],catalog(c),int(time.time()),False)
            else:raise RuleError('Sección desconocida.')
            save_player(p,_uid)  # validates before writing
        if mode=='arena':out=_arena_view(p,c)
        elif mode=='admin':out=dict(version=st.get('gemVersion',0),events=st.get('gems',[]),balance=p['playerInfo']['cash'])
        elif mode=='land':out=_land_view(p,c)
        else:raise RuleError('Sección desconocida.')
        return jsonify({'data':out})
    except RuleError as error:
        if _writes:raise
        return jsonify({'error':str(error)})

