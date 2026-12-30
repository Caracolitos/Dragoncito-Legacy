'use strict';
// The v17 "files" store stays in place. Files, a complete previous revision and
// both manifests move in one transaction. Do not hold a transaction across WASM.
let head=null,activeFiles=new Map(),repaired=false,justRecovered=false;
const decoder=new TextDecoder('utf-8',{fatal:true}),encoder=new TextEncoder();
function database(name){
 return new Promise((ok,fail)=>{
  const req=indexedDB.open(name,2);
  req.onupgradeneeded=()=>{for(const key of ['files','previous','revision'])if(!req.result.objectStoreNames.contains(key))req.result.createObjectStore(key);};
  req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();ok(req.result);};
  req.onerror=()=>fail(req.error);
  req.onblocked=()=>fail(new Error('Cierra las otras ventanas de esta partida.'));
 });
}
function readState(name){
 return new Promise((ok,fail)=>{
  const tx=db.transaction([name,'revision'],'readonly');
  const files=new Map(),meta=tx.objectStore('revision').get('head');
  const r=tx.objectStore(name).openCursor();
  r.onsuccess=()=>{const c=r.result;if(c){files.set(c.key,c.value);c.continue();}};
  tx.oncomplete=()=>ok({files,meta:meta.result||null});
  tx.onabort=()=>fail(new Error('No se pudo leer la partida.'));
 });
}
async function digest(bytes){
 const v=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return [...v].map(n=>n.toString(16).padStart(2,'0')).join('');
}
async function inspect(files,expected){
 const manifest={};
 if(!files.has(uid+'.json'))throw new Error('No se encontró el jugador.');
 for(const [key,value] of files){
  if(!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,148}$/.test(key)||!(value instanceof Uint8Array))throw new Error('Registro dañado.');
  if(key.endsWith('.json')){
   const raw=decoder.decode(value);
   if(key===uid+'.json'){if(!valid(raw,uid))throw new Error('Datos del jugador inválidos.');}
   else JSON.parse(raw);
  }
  const hash=await digest(value);
  if(expected&&expected[key]!==hash)throw new Error('Contenido dañado.');
  manifest[key]=hash;
 }
 if(expected&&Object.keys(expected).length!==files.size)throw new Error('Partida incompleta.');
 return manifest;
}
async function restore(options){
 const original=await readState('files');
 head=original.meta;activeFiles=original.files;
 if(!head&&!activeFiles.size){
  if(options.existing)throw new Error('No se encontró el guardado. Importa una copia desde Partidas.');
  return;
 }
 if(options.importText||options.newProfile)throw new Error('Ya existe un perfil con ese identificador.');
 try{
  await inspect(activeFiles,head?.hashes);
 }catch(e){
  if(!head?.backup)throw e;
  const prev=await readState('previous');
  if(prev.meta?.number!==head.number)throw new Error('El perfil cambió. Ábrelo otra vez.');
  await inspect(prev.files,head.backup);
  activeFiles=prev.files;
  repaired=justRecovered=true;
 }
 for(const [key,value] of activeFiles)fs.writeFile(root+uid+'/'+key,value);
}
async function commit(){
 const paths=[...new Set(JSON.parse(changes()).filter(k=>k.startsWith(uid+'/')).map(k=>k.slice(uid.length+1)))];
 if(!paths.length&&!repaired)return false;
 const next=new Map(activeFiles);
 const hashes={...(head&&!repaired?head.hashes:await (activeFiles.size?inspect(activeFiles):Promise.resolve({})))};
 const changed=[];
 for(const k of paths){
  const bytes=fs.readFile(root+uid+'/'+k);
  if(k===uid+'.json'&&!valid(decoder.decode(bytes),uid))throw new Error('Datos inválidos. Se conservó el último guardado.');
  if(k.endsWith('.json'))JSON.parse(decoder.decode(bytes));
  const hash=await digest(bytes);
  if(hash===hashes[k])continue;
  hashes[k]=hash;changed.push(k);next.set(k,bytes);
 }
 if(!changed.length&&head&&!repaired)return false;
 const initial=!head||repaired,prior=activeFiles.size?activeFiles:next;
 const updated={number:(head?.number||0)+1,hashes,backup:initial?(activeFiles.size?await inspect(activeFiles):hashes):head.hashes,
                changed,time:Date.now()};
 await new Promise((ok,fail)=>{
  const tx=db.transaction(['files','previous','revision'],'readwrite');
  const meta=tx.objectStore('revision'),files=tx.objectStore('files'),prev=tx.objectStore('previous');
  const q=meta.get('head');let conflict=false;
  q.onsuccess=()=>{
   if((q.result?.number||0)!==(head?.number||0)){conflict=true;tx.abort();return;}
   if(initial){
    files.clear();prev.clear();
    for(const [k,v] of next)files.put(v,k);
    for(const [k,v] of prior)prev.put(v,k);
   }else{
    // Previous already contains the penultimate version of every unchanged key.
    for(const k of head.changed)prev.put(activeFiles.get(k),k);
    for(const k of changed)files.put(next.get(k),k);
   }
   meta.put(updated,'head');
  };
  tx.oncomplete=ok;
  tx.onabort=()=>fail(new Error(conflict?'Otra sesión guardó antes. Vuelve al inicio.':'No se pudo guardar. Revisa el espacio libre.'));
 });
 head=updated;activeFiles=next;repaired=false;return true;
}
async function makeBackup(){
 const current=await readState('files');
 await inspect(current.files,current.meta.hashes);
 const get=k=>JSON.parse(decoder.decode(current.files.get(k)));
 const config={};
 for(const name of ['get_game_config.json','get_game_config_es.json']){
  if(current.files.has(name)){
   const original=get(name);
   config[name]={kompu_offers:original.kompu_offers,collect_game:original.collect_game};
  }
 }
 const body=JSON.stringify({player:get(uid+'.json'),market:current.files.has('market_data.json')?get('market_data.json'):null,config});
 const result=JSON.stringify({format:'legacy-local-20',body,sha256:await digest(encoder.encode(body))});
 if(encoder.encode(result).length>4000000)throw new Error('El archivo supera el límite de 4 MB.');
 return result;
}
async function restoreInput(raw){
 if(typeof raw!=='string'||encoder.encode(raw).length>4000000)throw new Error('Archivo demasiado grande.');
 let data=JSON.parse(raw),bundle;
 if(data.format==='legacy-local-20'){
  if(typeof data.body!=='string'||await digest(encoder.encode(data.body))!==data.sha256)throw new Error('Copia dañada. No se importó.');
  bundle=JSON.parse(data.body);data=bundle.player;
 }
 const source=JSON.stringify(data);
 if(!source||!valid(source,''))throw new Error('Selecciona una partida de Legacy válida.');
 const load=py.globals.get('_import_json');
 try{load(source);}finally{load.destroy();}
 if(bundle){
  const dir=root+uid+'/';
  if(bundle.market){
   const m=bundle.market,positive=n=>Number.isSafeInteger(n)&&n>0;
   if(!Array.isArray(m.offers)||m.offers.length>32||!positive(m.next_refresh_at)||
       m.offers.some(o=>!o||!positive(o.id)||!positive(o.cost)||typeof o.sold!=='boolean'||
         (!['gold','food','gems','dragon','habitat'].includes(o.type))||
         (o.type==='dragon'?!positive(o.dragon_id):o.type==='habitat'?!positive(o.habitat_id):!positive(o.amount)))||
       new Set(m.offers.map(o=>o.id)).size!==m.offers.length)throw new Error('Mercado inválido en la copia.');
   m.user_id=uid;
   fs.writeFile(dir+'market_data.json',JSON.stringify(bundle.market));
  }
  for(const name of ['get_game_config.json','get_game_config_es.json']){
   const cfg=bundle.config?.[name];
   if(!cfg||!fs.analyzePath(dir+name).exists)continue;
   const target=JSON.parse(fs.readFile(dir+name,{encoding:'utf8'}));
   for(const key of ['kompu_offers','collect_game'])if(Array.isArray(cfg[key]))target[key]=cfg[key];
   fs.writeFile(dir+name,JSON.stringify(target));
  }
  py.runPython("_GAME_CONFIG_CACHE.clear()\n_writes.update(_uid+'/'+k for k in os.listdir(os.path.join(SRV_DIR,_uid)))");
 }
}

