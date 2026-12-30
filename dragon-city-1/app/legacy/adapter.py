"""Bind existing handlers to messages in a dedicated Python/WASM worker."""
from urllib.parse import parse_qsl, urlencode
from types import SimpleNamespace
import builtins
_writes = set()
def open(path,mode="r",*args,**kwargs):
    if any(c in mode for c in "wa+x"):
        relative=os.path.relpath(os.fspath(path), SRV_DIR)
        if not re.fullmatch(r"[0-9]{1,18}/[A-Za-z0-9_.-]+",relative):
            raise ValueError("Unexpected file location")
        _writes.add(relative)
    return builtins.open(path,mode,*args,**kwargs)
def _changed():
    result=list(_writes)
    _writes.clear()
    return json.dumps(result)
def jsonify(value):
    return json.dumps(value, ensure_ascii=False, separators=(",",":"))
class _Response:
    def __init__(self,response,status=200,mimetype='text/plain'):
        self.body=response
        self.status=status
        self.mime=mimetype
        self.headers={}
app=SimpleNamespace(response_class=_Response)
def _profile(uid,name,swf,lang):
    global _uid, _name
    if not re.fullmatch(r'[0-9]{6,15}',uid) or not re.fullmatch(r'Base_sec_[0-9.]+[a-z]?\.swf',swf) or lang not in ('es','en'):
        raise ValueError('Perfil no válido')
    _uid=uid
    _name=name[:24]
    folder=os.path.join(SRV_DIR,uid)
    fresh=not os.path.exists(os.path.join(folder,uid+'.json'))
    player=load_player(uid,swf)
    if not player.get('playerInfo'):
        raise ValueError('No se pudo leer la plantilla')
    if fresh:
        player['playerInfo']['pid']=uid
        player['playerInfo']['name']=_name
        save_player(player,uid)
        for file in os.listdir(folder):
            _writes.add(uid+'/'+file)
    check_save(player,uid)
    resolve_user_config_filename(uid,lang)
    return _stats()
def _stats():
    player=load_player(_uid)
    p=player['playerInfo']
    status={k:p.get(k) for k in ('name','level','cash','gold','food','xp','completed_tutorial')}
    job=_breeding_job(player)
    status['eggWait']=max(0,job[3]-int(time.time())) if job else None
    status['attempts']=[r['ts'] for r in local(player).get('attempts',[]) if int(time.time())-r['ts']<86400]
    return jsonify(status)

def _breeding_job(player):
    """Find an existing mountain job and an empty, built tower. No game state changes."""
    m=player.get('map',{})
    items=m.get('items')
    work=m.get('work')
    if m.get('eggs')!=[] or not isinstance(items,dict) or not isinstance(work,dict) or not work:
        return None
    tower=next((key for key,row in items.items() if key.isdecimal() and isinstance(row,list)
                and len(row)>3 and row[0] in (1,55,56,57) and row[3]==0),None)
    if not tower or not isinstance(m.get('dragons'),list):
        return None
    parents={d.get('id') for d in m['dragons'] if isinstance(d,dict)}
    for key,job in work.items():
        item=items.get(key)
        if not (key.isdecimal() and isinstance(item,list) and len(item)>3 and item[0]==19 and
                isinstance(job,list) and len(job)>=5 and all(type(n) is int and n>0 for n in job[:5])):
            continue
        a,b,start,duration,offspring=job[:5]
        if a!=b and a in parents and b in parents:
            return key,tower,offspring,start+duration
    return None

def _transfer_egg():
    """Use the supplied command only when the saved breeding timer has expired."""
    player=load_player(_uid)
    job=_breeding_job(player)
    if not job or int(time.time())<job[3]:
        return False
    mountain,tower,offspring,_=job
    used={str(d['id']) for d in player['map']['dragons']} | set(player['map']['items'])
    egg=random.randint(1000000,16000000)
    while str(egg) in used:
        egg=random.randint(1000000,16000000)
    command={'number':1,'cmd':'finish_breeding2','args':[int(mountain),egg,int(tower)]}
    form=urlencode({'data':json.dumps({'commands':[command]})})
    status,_,_=_dispatch('/static/dragoncity/srv/packet.php','POST','',form)
    result=load_player(_uid)['map']
    eggs=result.get('eggs',[])
    if (status!=200 or mountain in result['work'] or len(eggs)!=1 or
        eggs[0].get('id')!=egg or eggs[0].get('type')!=offspring):
        raise ValueError('No se pudo verificar el traslado.')
    return True

def _dispatch(path,method,query,body):
    global request
    args=dict(parse_qsl(query,keep_blank_values=True,max_num_fields=200))
    if method not in ('GET','POST') or len(body)>2000000:
        raise ValueError('Petición inválida')
    payload={}
    if body.lstrip().startswith('{'):
        payload=json.loads(body)
        form={}
    else:
        form=dict(parse_qsl(body,keep_blank_values=True,max_num_fields=200))
    for field in ('USERID','id','user','user_id','fb_sig_user'):
        for obj in (form,args,payload):
            val=obj.get(field)
            if val is not None and val!='' and not re.fullmatch(r'[0-9]{1,18}',str(val)):
                raise ValueError('Identificador no válido')
    args['USERID']=_uid
    args['fb_sig_user']=_uid
    args['player_name']=_name
    payload['user_id']=_uid
    payload['fb_sig_user']=_uid
    request=SimpleNamespace(method=method,args=args,form=form,get_json=lambda **kw:payload)
    typ='text/plain'
    status=200
    if path=='/static/dragoncity/srv/packet.php':
        ret=packet_handler()
    elif re.fullmatch('/static/dragoncity/srv/(?:get_game_config|get_player_info|get_pvp_isle|get_pvp_isle_info)\\.(?:php|json)',path):
        ret=srv_handler(path.split('/')[-1])
    elif path=='/static/dragoncity/srv/track_game_status.php':
        ret=track_status_handler()
    elif path=='/static/dragoncity/srv/sync_error_track.php':
        ret=sync_error_handler()
    elif path in ('/static/dragoncity/deity_world/track/open','/static/dragoncity/deity_world/track/watch-tutorial'):
        ret=deity_world_track()
    elif path=='/minigame/reward' and method=='POST':
        typ='application/json'
        ret=_attempt(payload)
    elif path=='/market_data' and method=='GET':
        typ='application/json'
        ret=market_data_endpoint()
    elif path=='/market/redeem' and method=='POST':
        typ='application/json'
        ret=market_redeem()
    else:
        return [404,'text/plain','Ruta local no disponible']
    if isinstance(ret,_Response):
        return [ret.status,ret.mime,ret.body]
    if isinstance(ret,tuple):
        ret,status=ret[:2]
    return [status,typ,ret]
