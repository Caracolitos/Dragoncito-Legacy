"""Offline tournament controls. The SWF has its own turn engine. The accessible
turn view uses the supplied stats, moves, element table, teams and rewards.
Its scaling and the opponent's move selection are local rules."""
def tournament_wait(p,c):
    ps=p['privateState']
    return max(0,int(ps.get('beginTournamentTs',0))+int(val(c,'TOURNAMENT_COOLDOWN',12)*3600)-int(time.time()))

def can_enter(p,c,ignore_wait=False):
    level=catalog(c)[20]['min_level']
    if p['playerInfo']['level']<level:return 'Se desbloquea en el nivel '+str(level)+' con el Coliseo.'
    if not any(row[0]==20 and not props(row).get('tb') for row in p['map']['items'].values()):return 'Construye y termina el Coliseo.'
    if not ignore_wait and tournament_wait(p,c):return 'Espera a que termine el descanso del Coliseo.'
    return ''

def _unit(d,c,db):
    typ=int(d['type']); model=db.get(typ,{})
    need(model.get('group_type')=='DRAGON','Faltan los datos de un dragón.')
    lv=level_from_xp(d.get('xp')) if 'xp' in d else integer(d.get('lvl',d.get('level',1)),1,100)
    cat=val(c,'FIGHT_CATEGORY_DRAGONS',{}).get(str(model.get('category',1)))
    if not cat:cat=val(c,'FIGHT_CATEGORY_DRAGONS')['1']
    ranks=val(c,'FIGHT_DRAGON_RANKS',[])
    rank=max([r['bonus'] for r in ranks if d.get('nbKill',0)>=r['kills']]+[1])
    moves=[]
    for ix,k in enumerate(d.get('attack') or model.get('attacks',[])):
        a=c.get('attacks',{}).get(str(k))
        if not a or ix>=4 or lv<(1,4,7,15)[ix]:continue
        dmg=a.get('canvas_damage') or a.get('damage')
        if type(dmg) is not int or dmg<=0:continue
        moves.append(dict(id=int(k),name=a['name'],element=a['element'],power=dmg))
    need(moves and model.get('attributes'),'Faltan ataques o elementos en la carpeta.')
    hp=round(cat['life']*(1+0.15*(lv-1))*rank)
    return dict(id=int(d.get('id',0)),type=typ,name=model['name'],nickname=str(d.get('name') or '')[:24],
                art=model.get('img_name',''),lv=lv,element=model['attributes'][0],hp=hp,maximum=hp,
                power=round(cat['attack']*(1+0.12*(lv-1))*rank),moves=moves)

def _damage(unit,target,move,c):
    factor=c['opposite_elements'].get(move['element'],{}).get(target['element'],1)
    if factor==0:return 0
    return max(1,round((move['power']+unit['power'])*(1+0.04*(unit['lv']-1))*factor))

def _roster(p,c):
    db=catalog(c);out=[]
    busy=_busy_dragons(p)
    for d in p['map'].get('dragons',[]):
        if d['id'] in busy or d.get('work_id'):continue
        try:out.append(_unit(d,c,db))
        except (RuleError,KeyError,TypeError,ValueError):continue
    return out

def _arena_view(p,c):
    state=local(p);b=state.get('fight')
    if b:
        view=copy.deepcopy(b)
        if b['phase']=='active':
            me=view['us'][view['u']];enemy=view['them'][view['v']]
            for move in me['moves']:
                move['damage']=_damage(me,enemy,move,c)
                move['factor']=c['opposite_elements'].get(move['element'],{}).get(enemy['element'],1)
            view['swap']=[n for n,d in enumerate(view['us']) if n>view['u'] and d['hp']>0]
        return dict(battle=view)
    ps=p['privateState'];idx=int(ps.get('currentTournament',1))
    t=c['tournaments'].get(str(idx),{})
    pending=state.get('pending',{})
    return dict(roster=_roster(p,c),number=idx,title=t.get('name','Serie terminada'),
                rivals=[catalog(c).get(q['type'],{}).get('name','Sin datos') for q in t.get('dragons',[])],
                reward=t.get('reward',{}).get('resources',{}),locked=can_enter(p,c) if t else 'Serie terminada.',
                cooling=bool(t and not can_enter(p,c,True)),wait=tournament_wait(p,c),pending=pending.get('mode'),league=p['playerInfo'].get('pvpLevel',1),
                wins=len(p['map'].get('universAttackWin',[])))

def _local_packet(cmd,args):
    global _arena_sending
    _arena_sending=True
    try:
        cmd_data={'number':random.randint(10000000,2000000000),'cmd':cmd,'args':args}
        result=_dispatch('/static/dragoncity/srv/packet.php','POST','',urlencode({'data':json.dumps({'commands':[cmd_data]})}))
        need(result[0]==200 and not _fault,'La partida no confirmó el combate.')
    finally:_arena_sending=False

_arena_sending=False
def _battle_guard(p,c,cmd,a):
    state=local(p); ps=p['privateState'];now=int(time.time())
    if cmd in ('begin_tournament','attack_player','IslandTournamentStartBattle'):
        need(not state.get('pending') and not state.get('fight'),'Ya hay un combate pendiente. Abre Torneos.')
        pending={'mode':cmd,'stamp':now,'local':_arena_sending}
        if cmd=='begin_tournament':
            idx=integer(ps.get('currentTournament',1),1)
            need(str(idx) in c['tournaments'],'Torneo desconocido.')
            reason=can_enter(p,c);need(not reason,reason)
            pending.update(number=idx,size=len(c['tournaments'][str(idx)]['dragons']))
        elif cmd=='attack_player':
            opp=str(integer(a[0],1));level=int(p['playerInfo'].get('pvpLevel',1))
            page,_=get_pvp_league_page(p,level)
            ix=next((ix for ix,r in enumerate(page) if str(r['id'])==opp),None)
            need(ix is not None and ix not in p['map'].get('universAttackWin',[]),'Rival inválido o vencido.')
            pending.update(target=opp,index=ix,size=len(build_pvp_team(opp,page[ix]['level'],c)))
        else:
            cfg=c.get('island_tournament',{}).get('variables',{})
            cost=cfg.get('ENERGY_BOOST_COST',6) if a[1] else cfg.get('ENERGY_COST',1)
            available=p.get('islandTournament',{}).get('energy',{}).get('amount',cfg.get('MAX_ENERGY',6))
            need(available>=cost,'Falta energía.')
            pending.update(target=str(a[0]),size=3)
        state['pending']=pending
    elif cmd in ('end_tournament','end_attack','end_attack_f','IslandTournamentEndBattle'):
        pending=state.get('pending',{})
        kind={'end_tournament':'begin_tournament','IslandTournamentEndBattle':'IslandTournamentStartBattle'}.get(cmd,'attack_player')
        need(pending.get('mode')==kind and pending.get('local')==_arena_sending,'El combate ya terminó o no está activo.')
        if kind=='begin_tournament':
            need(pending['number']==ps.get('currentTournament',1),'Torneo desactualizado.')
            win=integer(a[0],0,1);off=1
        else:
            need(str(a[0])==pending['target'],'Rival distinto al guardado.')
            if kind=='attack_player':
                need(integer(a[1])==pending['index'],'Posición de liga incorrecta.')
                win=integer(a[2],0,1);off=3
            else:win=bool(a[1]);off=2
        raw=a[off] if len(a)>off and a[off] else '{}'
        kills=json.loads(raw) if isinstance(raw,str) else raw
        allowed={str(d['id']) for d in p['map'].get('dragons',[])}
        need(isinstance(kills,dict) and set(kills)<=allowed and sum(integer(n) for n in kills.values())<=pending['size'],'Bajas inválidas.')
        if _arena_sending and win:need(sum(kills.values())==pending['size'],'El rival todavía tiene vida.')
        state.pop('pending')
    elif cmd=='admin_speed_tournament':
        need(tournament_wait(p,c)>0 and not state.get('pending'),'No hay un descanso en curso.')

def _start_fight(p,c,a):
    need(not local(p).get('fight') and not local(p).get('pending'),'Ya hay un combate en curso.')
    mode=a['kind'];need(mode in ('practice','cup','league'),'Modo desconocido.')
    selected=a['team'];by_id={d['id']:d for d in _roster(p,c)}
    need(1<=len(selected)<=3 and len(set(selected))==len(selected) and all(k in by_id for k in selected),'Selecciona entre uno y tres dragones disponibles.')
    us=[by_id[k] for k in selected];ps=p['privateState'];db=catalog(c)
    if mode!='practice':need(all(d['lv']>=4 for d in us),'El equipo necesita nivel 4.')
    idx=int(ps.get('currentTournament',1))
    extra={}
    if mode=='league':
        level=p['playerInfo'].get('pvpLevel',1)
        rivals,changed=get_pvp_league_page(p,level)
        pos=next((j for j in range(len(rivals)) if j not in p['map'].get('universAttackWin',[])),None)
        need(pos is not None,'No quedan rivales en esta página.')
        opp=rivals[pos];team=build_pvp_team(opp['id'],opp['level'],c)
        extra=dict(target=str(opp['id']),index=pos)
        title='Liga '+str(level)+' · '+str(opp['name'])
    else:
        t=c.get('tournaments',{}).get(str(idx))
        if not t and mode=='practice':t=c['tournaments'].get('1')
        need(t and t.get('dragons'),'No hay datos de este torneo.')
        team=t['dragons'];title=t['name']
        if mode=='cup':
            reason=can_enter(p,c);need(not reason,reason)
    enemies=[_unit(v,c,db) for v in team]
    need(enemies,'Este encuentro no tiene rivales.')
    if mode=='cup':_local_packet('begin_tournament',[])
    if mode=='league':
        if changed:save_player(p,_uid)
        _local_packet('attack_player',[extra['target']])
    p=load_player(_uid)
    fight=dict(key=str(random.getrandbits(80)),mode=mode,phase='active',title=title,turn=1,us=us,them=enemies,u=0,v=0,
               log=[],kills={},**extra)
    local(p)['fight']=fight
    return p

def _battle_action(p,c,a):
    f=local(p).get('fight');op=a['op']
    if op=='start':return _start_fight(p,c,a)
    if op=='abandonFlash':
        pending=local(p).get('pending')
        need(not f and pending and not pending['local'],'Sin encuentro pendiente.')
        local(p).pop('pending')
        return p
    need(f and f['key']==a.get('key') and f['turn']==a.get('turn'),'El turno cambió. Vuelve a abrir Torneos.')
    if op=='close':
        need(f['phase']!='active','Termina el combate antes de salir.')
        local(p).pop('fight')
        return p
    need(f['phase']=='active' and op in ('strike','forfeit','swap'),'El combate ya terminó.')
    f['hits']=[]
    def strike(left,right,move):
        harm=min(right['hp'],_damage(left,right,move,c))
        right['hp']-=harm
        f['hits'].append(dict(enemy=left is f['us'][f['u']],element=move['element'],value=harm))
        f['log'].append(left['name']+' · '+move['name']+' · −'+str(harm)+' PV')
        f['log']=f['log'][-4:]
    if op in ('swap','strike'):
        if op=='swap':
            ix=integer(a['index'],f['u']+1,len(f['us'])-1)
            need(f['us'][ix]['hp']>0,'Ese dragón está fuera de combate.')
            f['us'][ix],f['us'][f['u']]=f['us'][f['u']],f['us'][ix]
            f['log'].append('Relevo · '+f['us'][f['u']]['name'])
        me=f['us'][f['u']];enemy=f['them'][f['v']]
        if op=='strike':
            move=next((x for x in me['moves'] if x['id']==a['move']),None)
            need(move,'Ataque no disponible.')
            strike(me,enemy,move)
        if enemy['hp']==0:
            k=str(me['id']);f['kills'][k]=f['kills'].get(k,0)+1
            f['v']+=1
        else:
            hits=[x for x in enemy['moves'] if _damage(enemy,me,x,c)] or enemy['moves']
            hit=max(hits,key=lambda x:_damage(enemy,me,x,c)) if f['turn']%3==0 else hits[(f['turn']-1)%len(hits)]
            strike(enemy,me,hit)
            if me['hp']==0:f['u']+=1
    f['turn']+=1
    won=f['v']==len(f['them'])
    if not won and f['u']<len(f['us']) and op!='forfeit' and f['turn']<=150:return p
    f['phase']='won' if won else 'lost';f['u']=min(f['u'],len(f['us'])-1);f['v']=min(f['v'],len(f['them'])-1)
    before=p['playerInfo'];points=p['privateState'].get('achievement_points',0)
    if f['mode']!='practice':
        kills=json.dumps(f['kills'])
        if f['mode']=='cup':_local_packet('end_tournament',[int(won),kills])
        else:_local_packet('end_attack_f',[f['target'],f['index'],int(won),kills])
        p=load_player(_uid)
        need('pending' not in local(p),'Resultado sin confirmar.')
        local(p)['fight']=f
    f['prize']={k:p['playerInfo'][k]-before[k] for k in ('gold','cash','food','xp')}
    f['prize']['points']=p['privateState'].get('achievement_points',0)-points
    return p

