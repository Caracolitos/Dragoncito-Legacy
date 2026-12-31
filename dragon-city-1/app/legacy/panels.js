'use strict';
// Only the selected menu session can write to its account. Changes are displayed
// after the worker confirms the IndexedDB transaction.
const content=el('content');
function node(tag,cls='',txt=''){
 const v=document.createElement(tag);v.className=cls;v.textContent=txt;return v;
}
function box(cls,...nodes){const out=node('div',cls);out.append(...nodes);return out;}
function action(label,onclick,cls='',id=''){
 const b=node('button',cls,label);if(id)b.id=id;b.type='button';
 b.onclick=async()=>{
  if(busy||b.disabled)return;
  try{await onclick();}catch(e){feedback(e.message,true);}
 };return b;
}
function feedback(msg='',bad=false){
 const v=el('feedback');v.hidden=!msg;v.classList.toggle('bad',bad);v.textContent=msg;
}
function confirm20(title,msg){
 const dlg=el('confirmBox');el('confirmTitle').textContent=title;el('confirmText').textContent=msg;
 dlg.returnValue='cancel';
 return new Promise(resolve=>{
  dlg.onclose=()=>resolve(dlg.returnValue==='accept');dlg.showModal();
 });
}
const amountFormat11=new Intl.NumberFormat('es-CR');
function qty(q){return amountFormat11.format(Number(q));}
function cost(obj){
 const units={g:'oro',gold:'oro',c:'gemas',cash:'gemas',f:'comida',food:'comida',xp:'XP',x:'XP',points:'puntos'};
 return Object.entries(obj||{}).filter(([k,v])=>units[k]&&v>0).map(([k,v])=>qty(v)+' '+(v===1&&units[k]==='gemas'?'gema':units[k])).join(' · ');
}
function clock(n){
 return n>=3600?Math.floor(n/3600)+' h '+Math.ceil(n%3600/60)+' min':n>=60?Math.ceil(n/60)+' min':n+' s';
}
function section(title,desc=''){
 const t=box('copy',node('h2','',title));if(desc)t.append(node('p','muted',desc));return t;
}
function line(title,desc,b){return box('line',section(title,desc),b);}
async function requestPanel(op='view',info={},success=''){
 if(window.pendingHub)return;
 window.pendingHub=true;
 content.inert=true;el('tabs23').inert=true;
 el('back').disabled=true;feedback();
 try{
  const res=await session.call('panel',{mode,op,...info});
  if(res.error){feedback(res.error,true);return;}
  if(info.page==='missions'||mode==='arena')await localLabels23(res.data);
  content.replaceChildren();
  if(info.page)render23(info.page,res.data);
  else{
   clearInterval(clock23);hubPage='base';
   if(hubTabs[mode])nav23('base');
   if(mode==='land')landView(res.data);
   if(mode==='arena'){
    arenaView(res.data);
    if(res.data.battle)arenaFx23(content.querySelector('.encounter'),res.data.battle,op);
   }
   if(mode==='admin')adminView(res.data);
  }
  if(success)feedback(success);
 }finally{window.pendingHub=false;content.inert=false;el('tabs23').inert=false;el('back').disabled=false;}
}
async function showHub(sectionName,recovery=null){
 const titles={saves:'Partidas',admin:'Desarrollador',land:'Mi isla',arena:'Torneos'};
 el('section-title').textContent=titles[sectionName]+(session?' · '+session.opts.name:'');
 el('panel').hidden=false;el('hub').hidden=false;
 if(sectionName==='admin')adminLock();
 else if(sectionName==='saves')savesView(recovery);
 else await requestPanel();
}

function adminLock(){
 el('tabs23').hidden=true;clearInterval(clock23);
 const toggle=action('Activar modo desarrollador',async()=>{
  if(!await confirm20('Activar para esta sesión','Podrás modificar los recursos, islas, tiempos e inventario de '+session.opts.name+'. El panel se bloqueará al salir.'))return;
  await session.call('adminSwitch',true);await requestPanel();
 },'primary','unlock');
 content.replaceChildren(box('card centered',node('span','eyebrow','PRUEBAS LOCALES'),section('Panel bloqueado','Los cambios de saldo afectan a la partida seleccionada. Requieren confirmación y quedan en el historial.'),toggle));
}
function adminView(data){
 const labels={add:'Sumar',subtract:'Restar',set:'Establecer',undo:'Revertir'};
 const amount=node('input');amount.id='amount';amount.inputMode='numeric';amount.type='text';amount.maxLength=10;amount.placeholder='Cantidad';amount.setAttribute('aria-label','Cantidad de gemas');
 const kind=node('select');kind.id='operation';kind.setAttribute('aria-label','Operación');
 for(const op of ['add','subtract','set'])kind.add(new Option(labels[op],op));
 const preview=node('p','preview');
 const run=async undo=>{
  const op=undo?'undo':kind.value;
  const n=Number(amount.value),after=calculate(undo);
  if(after===null||after===data.balance){feedback('Usa un entero que cambie el saldo sin dejarlo negativo.',true);return;}
  if(!await confirm20(labels[op]+' gemas',session.opts.name+' · '+qty(data.balance)+' → '+qty(after)+' gemas'))return;
  await requestPanel(op,{amount:n,expected:data.balance,version:data.version},'Saldo guardado en '+session.opts.name+'.');
 };
 const last=data.events.at(-1);
 function calculate(undo){
  if(undo)return last?.before??null;
  if(!/^\d{1,10}$/.test(amount.value)||Number(amount.value)>2147483647)return null;
  const n=Number(amount.value);
  const v=kind.value==='set'?n:data.balance+(kind.value==='add'?n:-n);
  return v>=0&&v<=2147483647?v:null;
 }
 function update(){
  const v=calculate(false);preview.textContent=v===null?'Saldo permitido de 0 a 2.147.483.647':'Nuevo saldo · '+qty(v)+' gemas';
  apply.disabled=v===null||v===data.balance;
 }
 const apply=action('Aplicar',()=>run(false),'primary','apply');
 kind.onchange=amount.oninput=update;update();
 const undo=action('Revertir último cambio',()=>run(true),'','undo');
 undo.disabled=!last||last.op==='undo'||last.after!==data.balance;
 const lock=action('Bloquear',async()=>{await session.call('adminSwitch',false);feedback();adminLock();},'quiet','lock');
 const history=box('card',box('spread',section('Historial'),lock));
 if(!data.events.length)history.append(node('p','muted','Todavía no hay cambios de gemas.'));
 for(const r of [...data.events].reverse()){
  history.append(box('logrow',section(labels[r.op],new Date(r.ts*1000).toLocaleString('es-CR')),node('b','',qty(r.before)+' → '+qty(r.after))));
 }
 content.append(box('cols',box('card',node('span','eyebrow','MODO DESARROLLADOR'),section(qty(data.balance)+' gemas'),box('horizontal',kind,amount),preview,apply,undo),history));
}

function savesView(recovery){
 const full=book.list.length>=12;
 const pick=node('input');pick.id='importFile';pick.type='file';pick.accept='.json,application/json';pick.hidden=true;
 const left=box('card',section('Copia local',recovery?'Recuperación de '+recovery.name:session?'Guarda una copia JSON de la partida seleccionada en tu teléfono.':'Elige una partida en el inicio para exportarla.'));
 if(session){
  left.append(section(session.opts.name,'Nivel '+stats.level+' · '+qty(stats.xp)+' XP · '+qty(stats.cash)+' gemas'));
  const prepare=action('Preparar copia',async()=>{
   prepare.disabled=true;
   try{
    window.__exportBuffer=await session.call('export');
    const link=node('a','primary','Guardar JSON');link.id='saveCopy';
    link.href='/app/legacy/backup';
    prepare.replaceWith(link);
   }catch(e){prepare.disabled=false;throw e;}
  },'primary','exportGame');
  left.append(prepare);
 }
 const right=box('card',section('Importar como otra partida','Selecciona un JSON de jugador compatible o una copia de esta versión. Los informes del visor no contienen la isla.'),pick,action('Elegir archivo JSON',()=>pick.click(),'','chooseSave'));
 if(full){
  right.querySelector('#chooseSave').disabled=true;
  right.prepend(node('p','note23','12 de 12 perfiles ocupados. Importar y restaurar requieren una plaza libre. Puedes exportar las copias sin sobrescribir partidas.'));
 }
 const reader=async raw=>{
  if(book.list.length>=12)throw new Error('Ya hay doce partidas. No se reemplazó ninguna.');
  let obj;
  try{obj=JSON.parse(raw);if(obj.format==='legacy-local-20')obj=JSON.parse(obj.body).player;}
  catch(e){throw new Error('El archivo no es una copia JSON válida.');}
  if(!obj?.playerInfo||!obj?.map?.items||!obj?.privateState)throw new Error('Elige un archivo de jugador con mapa y perfil.');
  const nm=String(obj.playerInfo.name||'Partida').replace(/[<>\x00-\x1f]/g,'').trim().slice(0,15)+' · copia '+(book.list.length+1);
  if(!await confirm20('Importar partida',nm+' · nivel '+Number(obj.playerInfo.level)+' · '+Number(obj.map.dragons?.length||0)+' dragones. Se guardará por separado.'))return;
  let id;do{id=String(100000000+crypto.getRandomValues(new Uint32Array(1))[0]%900000000);}while(book.list.some(p=>p.id===id));
  const s=new LegacySession(catalog,{id,name:nm,swf:version,lang:el('lang').value,section:'saves',importText:raw,newProfile:true});
  waitFor('Verificando la copia…');
  try{
   await s.open();
   keepBook({...book,active:id,list:[...book.list,{id,name:nm}]});
   location.reload();
  }catch(e){ready();feedback('No se importó la copia. '+e.message,true);}
  finally{s.close();}
 };
 pick.onchange=async()=>{
  const file=pick.files[0];pick.value='';
  if(!file)return;
  try{if(file.size>4000000)throw new Error('La copia supera los 4 MB.');await reader(await file.text());}
  catch(e){feedback(e.message,true);}
 };
 const root=new LegacySession(catalog,{swf:version,lang:el('lang').value});
 const saved=[...root.files].filter(k=>k.startsWith(root.prefix)&&/^web\/srv\/(\d{6,15})\/\1\.json$/.test(k.slice(root.prefix.length)));
 for(const k of full?[]:saved.slice(0,12)){
  const f=k.slice(root.prefix.length);
  right.append(action('Importar partida de la carpeta · '+(saved.indexOf(k)+1),async()=>{
   const r=await root.nativeFetch(root.resource(f));if(!r.ok)throw new Error('No se pudo abrir la partida.');
   const body=await r.text();if(body.length>4000000)throw new Error('Partida demasiado grande.');await reader(body);
  },'quiet'));
 }
 content.append(box('cols',left,right));
 if(session||recovery)showRestore(left,reader,recovery?.id||session.opts.id,full);
}

function landView(d){
 data23=d;viewTime=Date.now();
 const tutorialDone=Number(stats.completed_tutorial)>0;
 const refresh=action('Actualizar',()=>requestPanel(),'quiet','refreshLand');
 const left=box('card',box('spread',section('Nivel '+d.level,d.next?qty(d.xp)+' / '+qty(d.next)+' XP':'Nivel máximo'),refresh),
  node('p','money',qty(stats.gold)+' oro · '+qty(stats.food)+' comida'),
  node('p','muted','Granjas '+d.counts.FARM+'/'+d.limits.FARM+' · Hábitats '+d.counts.HABITAT+'/'+d.limits.HABITAT),
  section('Expansiones',d.slots+' parcelas propias'));
 const groups=new Map();
 if(!tutorialDone)left.append(node('p','note23','Termina el tutorial en Jugar para comprar parcelas y mejorar edificios.'));
 for(const opt of d.choices){
  if(!groups.has(opt.id))groups.set(opt.id,box('prices'));
  const price=cost({[opt.currency]:opt.price});
  const buy=action(price,async()=>{
   if(await confirm20('Comprar parcela '+opt.id,'Se descontarán '+price+' de '+session.opts.name+'.'))await requestPanel('expand',{choice:opt},'Parcela '+opt.id+' guardada. Entra en Jugar para verla.');
  },'pay');
  buy.disabled=!tutorialDone||(opt.currency==='g'?stats.gold:stats.cash)<opt.price;groups.get(opt.id).append(buy);
 }
 if(!groups.size)left.append(node('p','muted','No hay parcelas disponibles.'));
 for(const [id,actions] of groups)left.append(line('Parcela '+id,'Isla '+(d.choices.find(t=>t.id===id).zone+1),actions));
 const right=box('card',section('Construcción y mejoras','Los precios y requisitos corresponden a tu isla.'));
 for(const row of d.rows){
  const price=cost(row.price)||'Gratis';const op=row.end?'finish_building':'upgrade';
  const button=action(row.end?'Terminar':row.model===175?'Activar':'Mejorar',async()=>{
   if(row.end||await confirm20(row.upgrade,price+' · '+session.opts.name))await requestPanel(op,{id:row.id,model:row.model},'Cambios guardados.');
  });
  if(row.end)timed23(button,row.end,tutorialDone);
  else button.disabled=!tutorialDone||d.level<row.level||stats.gold<(row.price?.g||0)||stats.cash<(row.price?.c||0);
  const desc=row.end?'En construcción':'Niv. '+row.level+' · '+price;
  right.append(line(row.name+' · '+row.id,desc,button));
 }
 content.append(box('cols',left,right));watch23();
}

function portrait(d){
 const tile=node('span','portrait',d.name.replace(/^Dragón /i,'').slice(0,2).toUpperCase());
 if(!/^[\w-]+$/.test(d.art))return tile;
 const age=d.lv===0?0:d.lv>=7?3:d.lv>=4?2:1;
 for(const n of [age,1,0,2,3]){
  const key=session.paths.get(('assets/thumbs/'+d.art+'_'+n+'.jpg').toLowerCase());
  if(!key)continue;
  const img=node('img');img.alt='';img.loading='lazy';img.onerror=()=>img.remove();img.src=session.resource(key.slice(session.prefix.length));tile.append(img);break;
 }
 return tile;
}
function unitCard(d){
 const health=node('progress');health.max=d.maximum;health.value=d.hp;health.setAttribute('aria-label','Vida de '+d.name);
 return box('fighter',box('horizontal',portrait(d),section(d.nickname||d.name,element23(d.element)+' · Nv. '+d.lv+' · '+d.hp+' / '+d.maximum+' PV')),health);
}
function arenaView(d){
 if(d.battle){encounter(d.battle);return;}
 const chosen=new Set();
 const teams=box('card',section('Tu equipo','Elige hasta tres dragones. El orden de selección determina quién empieza.'));
 const events=box('card',section(d.title,'Torneo '+d.number+' · '+d.rivals.join(' y ')),node('p','money',cost(d.reward)));
 const buttons=[];
 const enter=(label,kind,id)=>{const b=action(label,async()=>{
  if(kind==='cup'&&!await confirm20(d.title,'El Coliseo iniciará su periodo de descanso al entrar.'))return;
  await requestPanel('start',{kind,team:[...chosen]});
 },kind==='practice'?'primary':'',id);buttons.push([kind,b]);return b;};
 const update=()=>{
  const allowed=chosen.size>0&&[...chosen].every(k=>d.roster.find(v=>v.id===k).lv>=4);
  for(const [kind,b] of buttons)b.disabled=!!d.pending||!chosen.size||(kind!=='practice'&&!allowed)||(kind==='cup'&&!!d.locked);
  for(const b of teams.querySelectorAll('[data-unit]')){
   const id=Number(b.dataset.unit);b.setAttribute('aria-pressed',chosen.has(id));
   b.querySelector('.position').textContent=chosen.has(id)?String([...chosen].indexOf(id)+1):'+';
  }
 };
 if(!d.roster.length)teams.append(node('p','muted','Termina el tutorial o espera a que haya dragones libres.'));
 for(const unit of d.roster){
  const b=action('',()=>{if(chosen.has(unit.id))chosen.delete(unit.id);else if(chosen.size<3)chosen.add(unit.id);update();},'selectUnit');
  b.dataset.unit=unit.id;b.append(portrait(unit),section(unit.nickname||unit.name,unit.name+' · Nv. '+unit.lv),node('span','position'));teams.append(b);
 }
 if(d.pending)events.append(action('Cerrar combate pendiente',async()=>{
  if(await confirm20('Cerrar sin premio','Se cerrará el combate Flash interrumpido. Los tiempos de espera siguen vigentes.'))await requestPanel('abandonFlash');
 }));
 events.append(enter('Entrenar sin premios','practice','practice'),enter('Entrar al Coliseo','cup','cup'));
 if(d.locked){
  const label=node('p','muted',d.locked);
  events.append(label);
  if(d.wait){
   const start=Date.now();label.dataset.ready='cup';
   label.tick=()=>{
    const remaining=Math.max(0,d.wait-Math.floor((Date.now()-start)/1000));
    if(!remaining){
     if(d.cooling)d.locked='';
     label.textContent=d.locked;update();return false;
    }
    const text=d.locked+' '+clock(remaining);
    if(label.textContent!==text)label.textContent=text;
    return true;
   };
   label.tick();
  }
 }
 events.append(enter('Liga local '+d.league+' · '+d.wins+'/7','league','league'),node('p','muted','El Coliseo y la liga requieren dragones de nivel 4 o superior.'));
 content.append(box('cols',teams,events));update();watch23();
}
function encounter(f){
 const me=f.us[f.u],enemy=f.them[f.v],ticket={key:f.key,turn:f.turn};
 const name={league:'Liga local',cup:'Coliseo',practice:'Entrenamiento'}[f.mode];
 const area=box('card encounter',box('spread',section(name+' · '+f.title),node('b','money','Turno '+f.turn)),
   box('duel',unitCard(me),unitCard(enemy)));
 const log=box('round');
 for(const s of f.log.slice(-2))log.append(node('p','muted',s));
 if(f.phase==='active'){
  const moves=box('moves');
  for(const m of me.moves){
   const label=m.name+' · '+element23(m.element)+(m.factor!==1?' ×'+m.factor:'');
   const b=action(label,()=>requestPanel('strike',{...ticket,move:m.id}),'strike');
   b.append(node('span','',m.damage?m.damage+' de daño':'Inmune'));moves.append(b);
  }
  area.append(moves);
  if(f.swap?.length)area.append(box('horizontal swaps23',...f.swap.map(index=>action('Relevo · '+(f.us[index].nickname||f.us[index].name),async()=>{
   if(await confirm20('Cambiar de dragón','El relevo consume un turno y el rival responde.'))await requestPanel('swap',{...ticket,index});
  },'quiet swap23'))));
  area.append(log,box('spread',node('p','muted','Tu equipo '+(f.u+1)+'/'+f.us.length+' · Rival '+(f.v+1)+'/'+f.them.length),
    action('Retirarse',async()=>{if(await confirm20('Retirarse','El combate terminará sin premio.'))await requestPanel('forfeit',ticket);},'quiet','retire')));
 }else{
  area.append(log,section(f.phase==='won'?'Victoria':'Derrota',cost(f.prize)||'Sin premio de recursos.'),action('Volver a Torneos',()=>requestPanel('close',ticket),'primary','doneBattle'));
 }
 content.append(area);
}

