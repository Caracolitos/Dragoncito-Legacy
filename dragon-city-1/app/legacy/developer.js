'use strict';
// The separate checkpoint store never opens a profile for writing. A restore is
// an import into a distinct slot using the same validator as a JSON backup.
function checkpoint(id,raw){
 return new Promise((ok,fail)=>{
  const request=indexedDB.open('legacy-checkpoints',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('points');
  request.onerror=()=>fail(Error('No se pudo abrir el almacén de copias.'));
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction('points',raw?'readwrite':'readonly'),s=tx.objectStore('points');
   const req=raw?s.put({raw,ts:Date.now()},id):s.get(id);
   tx.oncomplete=()=>{db.close();ok(req.result);};
   tx.onabort=()=>{db.close();fail(Error('No se pudo confirmar la copia local.'));};
  };
 });
}
async function showRestore(card,reader,id,full){
 try{
  const point=await checkpoint(id);
  if(!point||!card.isConnected)return;
  const date=new Date(point.ts).toLocaleString('es-CR');
  card.append(section('Punto de restauración',date+(full?'':' · Se abrirá en otra partida.')));
  if(!full)card.append(action('Restaurar como copia',()=>reader(point.raw),'','restore1'));
  else{
   const download=node('a','primary','Guardar punto en JSON');
   download.id='exportPoint';download.href='/app/legacy/backup';
   download.onclick=()=>{window.__exportBuffer=point.raw;};
   card.append(download);
  }
 }catch(e){if(card.isConnected)feedback(e.message,true);}
}
async function makePoint(){
 if(mode!=='admin'||window.pendingHub||hubPage!=='lab')return;
 const last=await checkpoint(session.opts.id);
 if(!await confirm20('Crear punto de restauración',last?'Se reemplazará el punto anterior de este perfil.':'Podrás recuperarlo desde Partidas sin sobrescribir tu progreso.'))return;
 window.pendingHub=true;content.inert=true;el('tabs23').inert=true;
 try{
  const raw=await session.call('export');
  await checkpoint(session.opts.id,raw);
  feedback('Punto guardado. Puedes abrirlo desde Partidas.');
 }finally{window.pendingHub=false;content.inert=false;el('tabs23').inert=false;}
}
function developerLab(d){
 const editor=box('card',section('Nivel de dragón','Al cambiar de nivel se reinician las raciones de ese nivel.'));
 const target=pick23('ownedDragon',d.roster.map(x=>[x.id,(x.nickname||x.name)+' · '+x.name+' · Nv. '+x.lv]),focus23.pet,'Dragón de la isla');
 const level=pick23('level1',Array.from({length:40},(_,i)=>[i+1,'Nivel '+(i+1)]),1,'Nivel de destino');
 const result=box('hero23');
 const edit=action('Aplicar nivel',async()=>{
  const u=d.roster.find(r=>r.id===Number(target.value));
  if(await confirm20('Cambiar nivel',(u.nickname||u.name)+' · '+u.lv+' → '+level.value))
   await change23('dragonLevel',{key:u.id,xp:u.xp,level:Number(level.value)},'Nivel guardado.');
 },'primary','editLevel1');
 function update(event){
  const u=d.roster.find(r=>r.id===Number(target.value));
  if(!u)return;
  focus23.pet=u.id;
  if(event?.target!==level)level.value=String(Math.min(u.lv,40));
  edit.disabled=!u.free||u.lv===Number(level.value);
  result.replaceChildren(pic23(u),section(u.name,u.free?tags23(u):'Ocupado'));
 }
 target.onchange=level.onchange=update;update();
 if(d.roster.length)editor.append(target,result,box('horizontal',level,edit));
 else editor.append(node('p','muted','Primero coloca un dragón en un hábitat.'));
 const right=box('card',section('Edificios','Añade una unidad al inventario. La colocación respeta el nivel, el espacio y los límites de la isla.'));
 const list=pick23('structure1',d.structures.map(v=>[v.model,v.name+' · Nv. '+v.lv+' · ×'+v.amount]),focus23.building,'Edificio');
 const grant=action('Añadir al inventario',async()=>{
  const o=d.structures.find(v=>v.model===Number(list.value));
  focus23.building=o.model;
  if(await confirm20('Desbloquear edificio',o.name+' · Disponible para colocar a partir del nivel '+o.lv+'.'))
   await change23('structure',{model:o.model},'Objeto guardado en Mi isla → Construir → Inventario.');
 },'primary','grant1');
 right.append(list,grant,section('Copia de seguridad','Se mantiene un punto por perfil en este dispositivo.'),action('Crear punto de restauración',makePoint,'','point1'),
  action('Abrir visor SWF',async()=>{await session.call('adminSwitch',false);await session.call('stats');session.close();location.assign('/app/viewer.html');},'quiet','viewer'));
 content.append(box('cols',editor,right));
}
