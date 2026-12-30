'use strict';
// There is no HTTP listener. The packaged Python module is called directly in the worker.
const base=new URL('./',self.location.href).href;
importScripts(base+'py/pyodide.js');
let py,fs,db,uid,run,stats,changes,transfer,initialized=false,blocked=false;
const root='/legacy/web/srv/';
importScripts(base+'storage.js');
let valid,panel,message,scope,adminEnabled=false;
async function loadFile(url,binary=false){
 const r=await fetch(url,{cache:'no-store'});
 if(!r.ok)throw new Error('Falta '+new URL(url,self.location.href).pathname.split('/').pop());
 return binary?new Uint8Array(await r.arrayBuffer()):r.text();
}
async function boot(options){
 if(py)throw new Error('Módulo ya iniciado');
 uid=String(options.id);scope=options.section;
 if(!/^\d{6,15}$/.test(uid)||!/^\/local\/(?:[^?#]+\/)?$/.test(options.root))throw new Error('Selección inválida');
 const inputs=['get_game_config.json','get_game_config_es.json','get_player_info.json','get_player_info_1.2.0.json','get_pvp_isle.json','pvp_players_info.json'];
 const [mod,src,bridge,rules,arena,island,files]=await Promise.all([
  loadPyodide({indexURL:base+'py/',fullStdLib:false,stdout:()=>{},stderr:line=>console.warn(String(line).slice(0,200))}),
  loadFile(base+'legacy.py'),loadFile(base+'adapter.py'),loadFile(base+'rules.py'),loadFile(base+'arena.py'),loadFile(base+'island.py'),
  Promise.all(inputs.filter(n=>options.data.includes(n)).map(async name=>[name,await loadFile(options.root+'web/srv/'+name,true)]))
 ]);
 py=mod;fs=py.FS;fs.mkdirTree(root+uid);
 for(const [name,bytes] of files)fs.writeFile(root+name,bytes);
 
 py.runPython(src);py.runPython(bridge);py.runPython(rules);py.runPython(arena);py.runPython(island);
 valid=py.globals.get('_validate_json');message=py.globals.get('_message');panel=py.globals.get('_panel_action');
 db=await database('flash-lab-save-v1-'+uid);await restore(options);
 changes=py.globals.get('_changed');stats=py.globals.get('_stats');run=py.globals.get('_dispatch');
 transfer=py.globals.get('_transfer_egg');
 const profile=py.globals.get('_profile');
 try{profile(uid,options.name,options.swf,options.lang);}finally{profile.destroy();}
 if(options.importText)await restoreInput(options.importText);
 initialized=true;
}
async function handle({id,task,arg}){
 try{
  if(blocked)throw new Error('Guardado interrumpido. Vuelve al menú.');
  let response=null;
  if(task==='boot')await boot(arg);
  else if(!initialized)throw new Error('La partida todavía no está lista.');
  else if(task==='adminSwitch'&&scope==='admin'){adminEnabled=arg===true;response=adminEnabled;}
  else if(task==='panel'&&['admin','arena','land'].includes(scope)&&arg?.mode===scope){
   if(scope==='admin'&&!adminEnabled)response={error:'Activa el modo desarrollador.'};
   else response=JSON.parse(panel(JSON.stringify(arg)));
  }else if(task==='export'&&(scope==='saves'||(scope==='admin'&&adminEnabled)))response=await makeBackup();
  else if(task==='request'){
   if(['admin','saves','arena','land'].includes(scope))throw new Error('Acción fuera del juego.');
   const result=run(arg.path,arg.method,arg.query,arg.body);
   try{response=result.toJs();}finally{result.destroy();}
  }else if(task==='transfer'){
   // Never persist a partially applied transfer or resume the old movie after one.
   try{response=transfer();}catch(e){blocked=true;throw e;}
  }else if(task!=='stats')throw new Error('Acción sin soporte');
  const state=JSON.parse(stats());
  const saved=await commit();
  if(task==='transfer'&&response&&!saved)throw new Error('No se confirmó el traslado.');
  self.postMessage({id,ok:true,response,saved,stats:state,warning:message(),recovered:justRecovered,revision:head?.number});
  justRecovered=false;
 }catch(e){blocked=true;console.error(String(e).slice(-800));self.postMessage({id,ok:false,error:String(e.message||e).slice(-240)});}
}
let queue=Promise.resolve();
self.onmessage=({data})=>{queue=queue.then(()=>handle(data));};
