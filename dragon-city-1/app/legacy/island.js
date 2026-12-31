'use strict';
const hubTabs={land:{base:'Resumen',dragons:'Dragones',eggs:'Cría y huevos',farms:'Granjas',build:'Construir',missions:'Misiones'},
 admin:{base:'Gemas',wallet:'Recursos',world:'Islas y dragones',timers:'Tiempos',lab:'Herramientas'}};
let hubPage='base',data23=null,clock23=0,focus23={},viewTime=0;
function nav23(page){
 const tabs=el('tabs23');
 tabs.replaceChildren();tabs.hidden=false;
 for(const [key,title] of Object.entries(hubTabs[mode])){
  const b=action(title,async()=>{await open23(key);},'tab23','tab-'+key);
  b.setAttribute('aria-pressed',page===key);tabs.append(b);
 }
 if(mode==='admin'&&page!=='base')tabs.append(action('Bloquear',async()=>{await session.call('adminSwitch',false);feedback();adminLock();},'quiet','secure23'));
 tabs.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function open23(page=hubPage){
 el('hub').scrollTop=0;
 return requestPanel('view',page==='base'?{}:{page});
}
function change23(op,args,msg){return requestPanel(op,{serial:data23.serial,page:hubPage,...args},msg);}
function accept23(label,title,desc,op,args,msg,cls='',id=''){
 return action(label,async()=>{if(await confirm20(title,desc))await change23(op,args,msg);},cls,id);
}
function pick23(id,options,selected,aria){
 const s=node('select','choice23');s.id=id;s.setAttribute('aria-label',aria);
 for(const [key,title] of options)s.add(new Option(title,String(key)));
 if([...s.options].some(o=>o.value===String(selected)))s.value=String(selected);
 return s;
}
function text23(id,prompt){
 const f=node('input','input23');f.id=id;f.placeholder=prompt;f.setAttribute('aria-label',prompt);f.autocomplete='off';return f;
}
function pic23(unit){
 if(unit.elements)return portrait({...unit,lv:unit.lv??0});
 const fallback=node('span','portrait mini23',unit.name.slice(0,2).toUpperCase());
 const key=session.paths.get(('assets/thumbs/'+unit.art+'.jpg').toLowerCase());
 if(key){const img=node('img');img.src=session.resource(key.slice(session.prefix.length));img.alt='';img.loading='lazy';img.onerror=()=>img.remove();fallback.append(img);}
 return fallback;
}
const keys23={e:'Tierra',f:'Fuego',w:'Mar',p:'Natura',el:'Eléctrico',i:'Hielo',m:'Metal',d:'Oscuro',l:'Legendario',pu:'Puro',li:'Luz',wr:'Bélico',ph:'Físico',ch:'Caos',dr:'Sueño',mg:'Magia',bt:'Belleza',so:'Alma',hp:'Feliz'};
const element23=k=>keys23[k]||k;
const cap23=(b,disabled)=>{b.disabled=!!disabled;return b;};
const tags23=d=>d.elements.map(element23).join(' · ');
// Use elapsed wall time so that Android sleep also advances a visible timer.
const elapsed23=()=>Math.max(0,Math.floor((Date.now()-viewTime)/1000));
const left23=end=>Math.max(0,end-data23.now-elapsed23());
function watch23(){
 const nodes=[...content.querySelectorAll('[data-ready]')].filter(b=>b.tick);
 if(!nodes.length)return;
 clock23=setInterval(()=>{
  if(document.hidden)return;
  let running=false;
  for(const b of nodes)if(b.isConnected&&b.tick())running=true;
  if(!running){clearInterval(clock23);clock23=0;}
 },1000);
}

function timed23(b,end,enabled=true){
 const run=()=>{
  const n=left23(end),text=n?clock(n):b.dataset.ready,disabled=n>0||!enabled;
  if(b.textContent!==text)b.textContent=text;
  if(b.disabled!==disabled)b.disabled=disabled;
  return n>0;
 };
 b.dataset.ready=b.textContent;b.tick=run;run();return b;
}
function render23(page,d){
 hubPage=page;data23=d;viewTime=Date.now();clearInterval(clock23);
 nav23(page);
 const views={dragons:flock23,eggs:nest23,farms:farms23,build:town23,missions:goals23,wallet:wallet23,world:world23,timers:timers23,lab:developerLab};
 const info=node('div','ribbon23');
 info.append(node('b','',qty(stats.gold)+' oro'),node('b','',qty(stats.food)+' comida'),node('b','',qty(stats.xp)+' XP'),action('Actualizar',()=>open23(),'quiet','reload23'));
 content.append(info);
 if(mode==='land'&&!Number(stats.completed_tutorial))content.append(node('p','note23','Termina el tutorial en Jugar para activar las acciones de la isla.'));
 views[page](d);
 watch23();
}
function flock23(d){
 const left=box('card',section('Dragones · '+d.units.length,'Nivel máximo actual '+d.maxlv));
 const right=box('card');
 let activeSite=null,siteInfo=null,collect=null;
 const earned=(h,seconds)=>Math.min(h.limit,h.amount+Math.floor(((h.part||0)+seconds*h.rate)/60));
 function siteTick(seconds){
  if(!activeSite)return;
  const h=activeSite,amount=earned(h,seconds);
  const text=qty(h.rate)+' oro/min · '+qty(amount)+' / '+qty(h.limit);
  if(siteInfo.textContent!==text)siteInfo.textContent=text;
  if(collect.disabled!==!amount)collect.disabled=!amount;
 }
 function show(u){
  focus23.dragon=u.id;right.replaceChildren();
  for(const b of left.querySelectorAll('[data-number]'))b.setAttribute('aria-pressed',Number(b.dataset.number)===u.id);
  const phase=u.lv<4?'Cría':u.lv<7?'Joven':'Adulto';
  right.append(box('hero23',pic23(u),section(u.nickname||u.name,u.name+' · '+phase+' · Nivel '+u.lv)),node('b','money',tags23(u)));
  const site=d.sites.find(h=>h.key===u.home);
  if(u.lv>=d.maxlv)right.append(node('p','muted',u.lv>=40?'Nivel máximo alcanzado.':'Construye el siguiente templo para seguir alimentando.'));
  else if(!u.free)right.append(node('p','muted','Este dragón está ocupado.'));
  else{
   const qtyLeft=4-u.xp%4;
   const steps=box('steps23');
   for(let i=0;i<4;i++)steps.append(node('i',i<u.xp%4?'on':''));
   const feed=(count,label,id)=>cap23(action(label+' · '+qty(count*u.food),()=>change23('feed',{key:u.id,qty:count,xp:u.xp},
    count===qtyLeft?'Nivel '+(u.lv+1)+' alcanzado.':'Ración entregada.'),count===1?'primary':'',id),stats.food<count*u.food);
   right.append(steps,node('p','muted','Cada ración cuesta '+qty(u.food)+' de comida.'),feed(1,'Alimentar','feed23'));
   if(qtyLeft>1)right.append(feed(qtyLeft,'Subir a nivel '+(u.lv+1),'grow23'));
  }
  activeSite=site;
  if(site){
   collect=action('Recoger',()=>change23('collectGold',{key:u.home},'Oro guardado.'));
   const info=line(site.name,' ',collect);
   siteInfo=info.querySelector('p');siteTick(elapsed23());right.append(info);
  }
 }
 const all=action('',()=>change23('collectGold',{key:'all'},'Oro de los hábitats recogido.'),'','gold23');
 all.dataset.ready='oro';
 all.tick=()=>{
  let total=0,producing=false;
  const seconds=elapsed23();
  for(const h of d.sites){
   const amount=earned(h,seconds);
   total+=amount;
   if(h.rate>0&&amount<h.limit)producing=true;
  }
  const label='Recoger todo · '+qty(total)+' oro';
  if(all.textContent!==label)all.textContent=label;
  if(all.disabled!==!total)all.disabled=!total;
  siteTick(seconds);
  return producing;
 };
 all.tick();left.append(all);
 const filter=text23('findUnit','Buscar por nombre o elemento');filter.value=focus23.filter||'';
 left.append(filter);const list=box('scroll23');left.append(list);
 const names=d.units.map(u=>[u.name,u.nickname,tags23(u)].join(' ').toLowerCase());
 function draw(){
  focus23.filter=filter.value;
  list.replaceChildren();
  const needle=filter.value.trim().toLowerCase();
  const chosen=d.units.filter((q,i)=>names[i].includes(needle));
  const frag=document.createDocumentFragment();
  for(const u of chosen){
   const b=action('',()=>show(u),'selectUnit');b.dataset.number=u.id;
   b.append(pic23(u),section(u.nickname||u.name,'Nv. '+u.lv+' · '+u.name));frag.append(b);
  }
  list.append(frag);
  if(chosen.length)show(chosen.find(u=>u.id===focus23.dragon)||chosen[0]);else{activeSite=null;right.replaceChildren(section('Sin resultados','Prueba otro nombre o coloca un huevo en un hábitat.'));}
 }
 filter.oninput=draw;draw();content.append(box('cols',left,right));
}
function catalog23(id,units,label,callback){
 const finder=text23('search'+id,'Buscar dragón');
 const select=pick23(id,[],null,label);
 const extra=box('horizontal');
 const all=[...new Set(units.flatMap(x=>x.elements))].sort((a,b)=>element23(a).localeCompare(element23(b)));
 const family=pick23(id+'Element',[['','Cualquier elemento'],...all.map(v=>[v,element23(v)])],focus23[id+'Element'],'Filtrar por elemento');
 const second=pick23(id+'Second',[['','Segundo elemento'],...all.map(v=>[v,element23(v)])],focus23[id+'Second'],'Segundo elemento');
 const plain=s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
 finder.value=focus23[id+'Text']||'';
 finder.placeholder='Nombre, número o elemento';
 function change(){
  const d=units.find(x=>x.type===Number(select.value));extra.replaceChildren();
  if(d)extra.append(pic23(d),section(d.name,tags23(d)),callback(d));
  else extra.append(node('p','muted','No hay coincidencias.'));
 }
 const searchIndex=units.map(q=>plain(q.name+' '+q.type+' '+tags23(q)));
 function filter(){
  const frag=document.createDocumentFragment();
  focus23[id+'Text']=finder.value;focus23[id+'Element']=family.value;focus23[id+'Second']=second.value;
  const terms=plain(finder.value).split(/\s+/);
  for(let i=0;i<units.length;i++){
   const q=units[i];
   if((!family.value||q.elements.includes(family.value))&&(!second.value||q.elements.includes(second.value))&&terms.every(w=>searchIndex[i].includes(w)))
    frag.append(new Option(q.name+' · '+q.type+(q.count?' × '+q.count:''),String(q.type)));
  }
  select.replaceChildren(frag);
  change();
 }
 select.onchange=change;finder.oninput=family.onchange=second.onchange=filter;filter();
 return box('stack23',section(label),finder,box('horizontal',family,second),select,extra);
}
function eggPurchase23(d,u,full){
 const compatible=h=>['all','*'].includes(h.element)||u.elements.includes(h.element);
 const available=d.sites.filter(compatible).reduce((n,h)=>n+Math.max(0,h.capacity-h.occupied),0);
 const first=d.habitats.filter(compatible).sort((a,b)=>a.lv-b.lv)[0];
 const price=cost(u.price)||(Object.values(u.price).length&&Object.values(u.price).every(x=>x===0)?'Gratis':'');
 const slots=d.capacity-d.eggs.length;
 let msg=available?'Plazas compatibles libres · '+available+'.':'Sin plazas compatibles libres.';
 if(!available){
  if(first)msg+=' '+first.name+' disponible desde nivel '+first.lv+'.';
  msg+=' El huevo ocupará '+(slots===1?'la última plaza':'una plaza')+' hasta que puedas colocarlo.';
 }
 const button=accept23(price||'Precio no disponible',u.name,(price||'')+' · '+clock(u.seconds)+'. '+msg,
  'incubate',{model:u.type},'Compra guardada.','','buyEgg23');
 return box('stack23',node('p','muted',full?'Torre llena.':msg),cap23(button,full||!price||!afford23(u.price)));
}
function nest23(d){
 const left=box('card',section('Torre Nidal',d.eggs.length+' de '+d.capacity+' plazas ocupadas'));
 const full=d.eggs.length>=d.capacity;
 for(const e of d.eggs){
  const row=box('stack23',box('hero23',pic23({...e,lv:0}),section(e.name,tags23(e))));
  const homes=d.sites.filter(h=>h.occupied<h.capacity&&(['all','*'].includes(h.element)||e.elements.includes(h.element)));
  const select=pick23('hab'+e.id,homes.map(h=>[h.key,h.name+' · '+h.key+' ('+h.occupied+'/'+h.capacity+')']),null,'Hábitat');
  const name=text23('egg'+e.id,'Nombre');name.maxLength=24;name.value=(e.nickname||e.name).slice(0,24);
  if(homes.length)row.append(name,select);else row.append(node('p','muted','Necesitas una plaza disponible en un hábitat compatible.'));
  const hatch=action('Eclosionar y colocar',()=>change23('hatch',{key:e.id,name:name.value,home:select.value},'Nuevo dragón en tu isla.'),'primary hatch23');
  row.append(timed23(hatch,e.end,homes.length));left.append(row);
 }

 if(!d.eggs.length)left.append(node('p','muted','Cuando haya huevos podrás elegir un nombre y un hábitat para cada cría.'));
 const right=box('card',section('Centros de cría','Elige dos dragones libres de nivel 4 o superior.'));
 if(!d.centers.length)right.append(node('p','muted','Construye la Montaña de cría.'));
 for(const site of d.centers){
  if(site.end){
   const b=action('Trasladar',()=>change23('transfer',{key:site.key},'Huevo trasladado a la torre.'),'primary transfer23');
   right.append(line(site.name,site.child+(full?' · Torre llena':''),timed23(b,site.end,!full)));
   continue;
  }
  const options=d.units.filter(q=>q.free&&q.breed&&q.lv>=4).map(u=>[u.id,(u.nickname||u.name)+' · Nv. '+u.lv+' · '+u.name]);
  if(options.length<2){right.append(section(site.name,'Faltan padres disponibles.'));continue;}
  const a=pick23('mom'+site.key,options,options[0][0],'Primer progenitor'),b=pick23('dad'+site.key,options,options[1][0],'Segundo progenitor');
  const start=action('Iniciar cruce',async()=>{
   if(await confirm20(site.name,a.selectedOptions[0].text+' y '+b.selectedOptions[0].text+' quedarán ocupados hasta trasladar el huevo.'))
    await change23('cross',{key:site.key,first:Number(a.value),second:Number(b.value)},'Cruce iniciado.');
  },'primary cross23');
  a.onchange=b.onchange=()=>{start.disabled=a.value===b.value;};
  right.append(box('stack23',section(site.name),a,b,start));
 }
 if(d.stock.length)left.append(catalog23('stock23',d.stock,'Inventario',u=>cap23(action('Incubar',()=>change23('incubate',{model:u.type,inventory:true},'Huevo en la torre.'),'','putEgg23'),full)));
 right.append(catalog23('shop23',d.shop,'Comprar huevo',u=>eggPurchase23(d,u,full)));
 content.append(box('cols',left,right));
}
function afford23(price){return stats.gold>=(price?.g||0)&&stats.cash>=(price?.c||0)&&stats.food>=(price?.f||0);}
function farms23(d){
 const farms=box('card',section('Cultivos','Cada mejora de granja permite sembrar tres cultivos más.'));
 const choose=box('card',section('Granjas · '+d.farms.length));
 if(!d.farms.length)choose.append(action('Ir a Construir',()=>open23('build')));
 for(const row of d.farms){
  const crop=d.crops[row.crop-1];
  if(crop)choose.append(line(row.name+' · '+row.key,qty(crop.food)+' comida · '+qty(crop.xp)+' XP',timed23(action('Cosechar',()=>change23('harvest',{key:row.key},'Cosecha recogida.'),'primary harvest23'),row.end)));

  else{
   const opt=d.crops.slice(0,row.choices);
   const pick=pick23('crop'+row.key,opt.map(q=>[q.id,qty(q.food)+' comida · '+clock(q.seconds)+' · '+cost(q.price)]),null,'Cultivo');
   const plant=action('Sembrar',async()=>{
    const chosen=d.crops[Number(pick.value)-1];
    if(await confirm20('Sembrar en '+row.name,cost(chosen.price)+' a cambio de '+qty(chosen.food)+' de comida y '+qty(chosen.xp)+' XP en '+clock(chosen.seconds)+'.'))
     await change23('plant',{key:row.key,crop:chosen.id},'Siembra guardada.');
   },'primary plant23');
   pick.onchange=()=>{plant.disabled=!afford23(d.crops[Number(pick.value)-1].price);};
   pick.onchange();choose.append(box('stack23',section(row.name+' · '+row.key),pick,plant));
  }
 }
 for(const q of d.crops)farms.append(line(qty(q.food)+' comida · '+clock(q.seconds),cost(q.price),node('b','money','+'+qty(q.xp)+' XP')));
 content.append(box('cols',choose,farms));
}
function goals23(d){
 const board=box('card',section('Jornada de la isla','Se renueva a las 00:00 UTC · Cada objetivo también entrega 35 puntos de mercado.'));
 const goals=box('card',section('Misiones de la isla',qty(d.points)+' puntos de mercado'));
 for(const [list,target,op] of [[d.tasks,board,'daily'],[d.goals,goals,'mission']]){
  for(const task of list){
   const n=Math.min(task.target,task.progress),granted=task.claimed;
   const b=cap23(action(granted?'Cobrado':n===task.target?'Cobrar':n+' / '+task.target,()=>change23(op,{key:task.id,day:d.day},'Premio guardado.'),n===task.target&&!granted?'primary claim23':'quiet'),granted||n<task.target);
   target.append(line(task.title,cost(task.reward),b));
  }
 }
 if(!d.goals.length)goals.append(node('p','muted','Aquí aparecen los objetivos activos que se pueden comprobar con los datos de la isla. Abre Jugar para ver los demás.'));
 if(d.next&&d.next<=stats.xp)goals.append(action('Subir al nivel '+(stats.level+1),()=>change23('level',{},'Nivel actualizado.'),'primary','level23'));
 content.append(box('cols',board,goals));
}
function wallet23(d){
 const form=box('card',section('Saldos del perfil','El cambio de XP conserva el nivel alcanzado. Las subidas se cobran en Misiones o en Jugar.'));
 const select=pick23('resource23',[['gold','Oro'],['food','Comida'],['xp','Experiencia']],focus23.resource,'Recurso');
 const op=pick23('op23',[['add','Sumar'],['subtract','Restar'],['set','Establecer']],null,'Tipo');
 const input=text23('value23','Cantidad entera');input.inputMode='numeric';input.maxLength=16;
 const preview=node('p','preview');
 const compute=()=>{
  const n=Number(input.value),value=d.balances[select.value];
  return op.value==='add'?value+n:op.value==='subtract'?value-n:n;
 };

 const b=action('Aplicar',async()=>{
  if(await confirm20('Cambiar '+select.selectedOptions[0].text,session.opts.name+' · '+preview.textContent))
   await change23('wallet',{resource:select.value,operation:op.value,amount:Number(input.value)},'Saldo actualizado.');
 },'primary','apply23');
 input.oninput=select.onchange=op.onchange=()=>{
  focus23.resource=select.value;
  const n=compute();b.disabled=!/^\d+$/.test(input.value)||!Number.isSafeInteger(n)||n<0||n===d.balances[select.value];
  preview.textContent=qty(d.balances[select.value])+(b.disabled?' actual':' → '+qty(n));
 };
 input.oninput();form.append(select,box('horizontal',op,input),preview,b);
 const last=d.history.at(-1);
 if(last?.op==='wallet'&&last.after===d.balances[last.resource])form.append(accept23('Revertir '+last.title,last.title,qty(last.after)+' → '+qty(last.before),'reverse',{resource:last.resource},'Saldo restaurado.','','reverse23'));
 const events=box('card',section('Historial de desarrollo','Los cambios de gemas tienen su propio historial.'));
 for(const x of [...d.history].reverse())events.append(line(x.title,new Date(x.ts*1000).toLocaleString('es-CR'),node('b','money',x.resource?qty(x.before)+' → '+qty(x.after):'')));
 content.append(box('cols',form,events));
}
function world23(d){
 const land=box('card',section('Desbloquear islas','Se incluyen las islas anteriores y se mantienen los obstáculos. La operación es permanente. Haz una copia en Partidas antes de continuar.'));
 let n=0;
 for(const z of d.zones){
  n+=z.tiles.length;
  land.append(line('Hasta la isla '+(z.zone+1),n+' nuevas parcelas',accept23('Desbloquear','Desbloqueo permanente',session.opts.name+' · Se añadirán '+n+' parcelas sin coste.','zone',{zone:z.zone},'Islas desbloqueadas.','unlockZone')));
 }
 if(!d.zones.length)land.append(node('p','muted','Todas las parcelas están disponibles.'));
 const inv=catalog23('dragon23',d.dragons,'Añadir al inventario',u=>accept23('Añadir',u.name,'Se guardará un huevo en el inventario de '+session.opts.name+'.','give',{model:u.type},'En Mi isla → Cría y huevos podrás incubarlo.','primary','give23'));
 content.append(box('cols',box('card',inv,node('p','muted','Cada confirmación añade una unidad. La torre y los hábitats mantienen su capacidad.')),land));
}
function timers23(d){
 const ct=box('card',section('Tiempos de espera','Indica los minutos restantes o finaliza la espera. Recoge las cosechas y los huevos en Mi isla.'));
 if(!d.timers.length)ct.append(node('p','muted','No hay esperas activas.'));
 if(d.timers.length)ct.append(accept23('Terminar todas · '+d.timers.length,'Finalizar las esperas','Se completarán las esperas activas de esta lista. Los huevos y las cosechas se recogen en Mi isla.','finishAll',{entries:d.timers},'Esperas finalizadas.','primary','finishAll1'));
 for(const t of d.timers){
  const v=text23('minutes'+t.kind+t.key,'Minutos');v.inputMode='numeric';v.maxLength=5;
  const name=t.name+' · '+t.key;
  const run=async seconds=>{
   if(!Number.isInteger(seconds)||seconds<0||seconds>43200*60){feedback('Usa entre 0 y 43.200 minutos.',true);return;}
   if(await confirm20(name,seconds?'Nuevo tiempo restante · '+clock(seconds):'La espera terminará ahora.'))await change23('timer',{...t,seconds},'Temporizador guardado.');
  };

  const edit=action('Ajustar',()=>run(/^\d+$/.test(v.value)?Number(v.value)*60:-1));
  const heading=section(name,clock(left23(t.end))),finish=action('Terminar',()=>run(0),'primary instant23');
  heading.dataset.ready='Listo';
  heading.tick=()=>{
   const remain=left23(t.end);
   const text=remain?clock(remain):'Listo',label=heading.querySelector('p');
   if(label.textContent!==text)label.textContent=text;
   if(finish.disabled!==!remain)v.disabled=edit.disabled=finish.disabled=!remain;
   return remain>0;
  };
  heading.tick();
  ct.append(box('line timer23',heading,v,edit,finish));
 }
 content.append(ct);
}
function town23(d){
 const groups={DECO:'Decoraciones',HABITAT:'Hábitats',BUILDING:'Edificios',FARM:'Granjas',BOOSTER:'Cristales','SOCIAL BUILDING':'Sociales',stock:'Inventario',placed:'Guardar decoración'};
 const left=box('card'),right=box('card'),detail=box('stack23'),grid=node('canvas','map23'),note=node('p','muted');
 const group=pick23('category23',Object.entries(groups),focus23.group||'DECO','Grupo');
 const model=pick23('model23',[],null,'Artículo');
 let current,cell,buy,bounds;
 left.append(section('Construir y decorar'),group,model,detail);
 right.append(section('Plano de parcelas','Toca una casilla verde para situar la esquina inferior derecha.'),grid,note);
 const mine=new Set(d.tiles),busyCells=new Set();
 for(const r of d.objects)for(let x=r.x-r.w+1;x<=r.x;x++)for(let y=r.y-r.h+1;y<=r.y;y++)busyCells.add(1000*y+x);
 const col=d.tiles.map(n=>(n-1)%10),row=d.tiles.map(n=>Math.floor((n-1)/10));
 const zone=pick23('sector23',[[0,'Vista completa'],...d.tiles.map(n=>[n,'Parcela '+n])],focus23.zone,'Zona');
 right.insertBefore(zone,grid);
 function inside(x,y){return x>=1&&y>=1&&x<=100&&y<=150&&mine.has(1+Math.floor((x-1)/10)+Math.floor((y-1)/10)*10);}
 // Table of occupied or locked squares. One rectangular query per candidate
 // retains the same placement order even for footprints spanning parcels.
 const stride=101,blocked=new Uint16Array(stride*151);
 for(let y=1;y<=150;y++){
  let rowSum=0;
  for(let x=1;x<=100;x++){
   if(!inside(x,y)||busyCells.has(y*1000+x))rowSum++;
   blocked[y*stride+x]=blocked[(y-1)*stride+x]+rowSum;
  }
 }
 function fits(x,y){
  if(!current||x<current.w||y<current.h||x>100||y>150)return false;
  const at=y*stride+x,above=at-current.h*stride;
  return blocked[at]-blocked[at-current.w]-blocked[above]+blocked[above-current.w]===0;
 }
 let mark=null;
 function draw(auto=false){
  const n=Number(zone.value),x0=n?((n-1)%10)*10+1:Math.min(...col)*10+1,y0=n?Math.floor((n-1)/10)*10+1:Math.min(...row)*10+1;
  const w=n?10:(Math.max(...col)+1)*10+1-x0,h=n?10:(Math.max(...row)+1)*10+1-y0;
  const step=Math.min(42,Math.floor(1100/Math.max(w,h)));
  const full=!bounds||bounds.zone!==n;
  bounds={x0,y0,w,h,zone:n};
  if(full){grid.width=w*step;grid.height=h*step;}
  const g=grid.getContext('2d');
  // The terrain is constant until the next committed placement. A touch
  // only invalidates the previous cursor rectangle, not the entire canvas.
  if(full||mark){
   const x1=full?x0:Math.max(x0,mark.x-mark.w+1),x2=full?x0+w-1:Math.min(x0+w-1,mark.x);
   const y1=full?y0:Math.max(y0,mark.y-mark.h+1),y2=full?y0+h-1:Math.min(y0+h-1,mark.y);
   if(!full)g.clearRect((x1-x0)*step,(y1-y0)*step,(x2-x1+1)*step,(y2-y1+1)*step);
   for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++){
    if(!inside(x,y))continue;
    g.fillStyle=busyCells.has(y*1000+x)?'#977a68':mine.has(n)||((Math.floor((y-1)/10)+Math.floor((x-1)/10))%2)?'#348066':'#3f9571';
    g.fillRect((x-x0)*step,(y-y0)*step,step-1,step-1);
   }
  }
  mark=null;
  if(auto&&current&&!cell){
   outer:for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++){
    if(fits(x,y)){cell={x,y};break outer;}
   }
  }
  if(!current||group.value==='placed'){note.textContent='Verde · Terreno libre. Marrón · Ocupado.';return;}
  const valid=cell&&fits(cell.x,cell.y);
  if(cell){
   mark={...cell,w:current.w,h:current.h};
   g.fillStyle=valid?'#fee377':'#f87171';
   g.fillRect((cell.x-x0-current.w+1)*step,(cell.y-y0-current.h+1)*step,current.w*step-1,current.h*step-1);
  }
  buy.disabled=!!current.blocked||!valid||stats.level<current.lv||(!current.count&&!afford23(current.price));
  note.textContent=current.blocked||( !cell?'Sin espacio en esta zona. Prueba otra parcela.':!valid?'Casillas ocupadas o fuera del terreno.':'Posición '+cell.x+', '+cell.y+' · Amarillo · '+current.name);
 }
 grid.onclick=event=>{
  const rect=grid.getBoundingClientRect();
  const {x0,y0,w,h}=bounds;
  cell={x:x0+Math.floor(w*(event.clientX-rect.left)/rect.width),y:y0+Math.floor(h*(event.clientY-rect.top)/rect.height)};
  draw();
 };
 zone.onchange=()=>{focus23.zone=zone.value;cell=null;draw(true);};
 function refresh(){
  focus23.model=model.value;cell=null;detail.replaceChildren();
  current=d.models.find(x=>String(x.model)===model.value);
  if(group.value==='placed'){
   const r=d.objects.find(r=>r.key===model.value);
   if(r)detail.append(accept23('Guardar en inventario',r.name,'Retirar del mapa y devolver al inventario.','putAway',{key:r.key},'Decoración guardada.','primary','away23'));
   else detail.append(node('p','muted','No hay decoraciones para guardar.'));
  }else if(current){
   const label=current.count?'Colocar · En inventario × '+current.count:'Comprar · '+cost(current.price);

   buy=action(label,async()=>{
    if(await confirm20(current.name,label+' · Posición '+cell.x+', '+cell.y))await change23('place',{...cell,model:current.model,inventory:!!current.count},'Objeto colocado. Abre Jugar para verlo en la isla.');
   },'primary','place23');
   detail.append(box('hero23',pic23(current),section(current.name,current.w+' × '+current.h+' · Nivel '+current.lv+' · '+(current.count?'En almacén':current.seconds?clock(current.seconds):'Instantáneo'))),buy);
   if(stats.level<current.lv)detail.append(node('p','muted','Aún no se ha alcanzado el nivel.'));
   if(!current.blocked)detail.append(action('Buscar espacio libre',()=>{zone.value='0';zone.onchange();},'quiet'));
  }else detail.append(node('p','muted','No hay artículos en esta categoría.'));
  draw(true);
 }
 group.onchange=()=>{
  focus23.group=group.value;model.replaceChildren();
  if(group.value==='placed'){
   for(const r of d.objects.filter(x=>x.decor))model.add(new Option(r.name+' · '+r.x+', '+r.y,r.key));
  }else{
   const arr=d.models.filter(x=>group.value==='stock'?x.count:x.group===group.value).sort((a,b)=>a.lv-b.lv||a.name.localeCompare(b.name));
   for(const it of arr)model.add(new Option(it.name+(it.count?' × '+it.count:''),String(it.model)));
  }
  if([...model.options].some(o=>o.value===focus23.model))model.value=focus23.model;
  refresh();
 };
 model.onchange=refresh;group.onchange();
 content.append(box('cols',left,right));
}


// All visual effects are transient. The outcome of the turn is already saved.
function arenaFx23(area,f,op){
 const path=session.paths.get('assets/images/en/bg-battle.jpg');
 if(path)area.style.setProperty('--battle23','url("'+session.resource(path.slice(session.prefix.length))+'")');
 if(!['strike','swap'].includes(op)||prefs.reduced||matchMedia('(prefers-reduced-motion: reduce)').matches||!area.animate)return;
 const fighters=area.querySelectorAll('.fighter');
 const color={f:'#ff902d',e:'#ffde7a',el:'#ffee6a',li:'#fff8a9',p:'#70fa91',w:'#3de9ff',i:'#c1faff',d:'#d385ff',m:'#cccbff',ph:'#fff5ea'};
 const bounds=area.getBoundingClientRect();
 const pos=k=>{
  const r=fighters[k].querySelector('.portrait').getBoundingClientRect();
  return [r.x+r.width/2-bounds.x,r.y+r.height/2-bounds.y];
 };
 function effect(x,y,tint,keyframes,duration,delay,dot=false){
  const obj=node('i',dot?'bolt23 spark23':'bolt23');
  obj.setAttribute('aria-hidden','true');
  Object.assign(obj.style,{left:x+'px',top:y+'px',color:tint});
  area.append(obj);
  const anim=obj.animate(keyframes,{duration,delay,fill:'both',easing:'ease-out'});
  anim.onfinish=anim.oncancel=()=>obj.remove();
 }
 (f.hits||[]).forEach((hit,i)=>{
  const target=Number(hit.enemy),attacker=1-target;
  const delay=410*i,[x,y]=pos(attacker),[tx,ty]=pos(target);
  const c=color[hit.element]||'#e7c4ff';
  fighters[attacker].querySelector('.portrait').animate([{transform:'scale(1)'},{transform:'scale(1.1)'},{transform:'scale(1)'}],{duration:260,delay});
  effect(x,y,c,[{opacity:0,transform:'scale(.1)'},{opacity:1,offset:.25},{opacity:1,transform:'translate('+(tx-x)+'px,'+(ty-y)+'px) scale(1.2)'}],260,delay);
  fighters[target].animate([{transform:'none'},{transform:'translateX('+(target?5:-5)+'px)',filter:'brightness(1.7)'},{transform:'none'}],{duration:200,delay:delay+250});
  for(let n=0;n<10;n++){
   const t=n*Math.PI/5,r=28+12*(n%2);
   effect(tx,ty,hit.value?c:'#fff',[{opacity:1,transform:'none'},{opacity:0,transform:'translate('+r*Math.cos(t)+'px,'+(r*Math.sin(t)+10)+'px) scale(.35)'}],330,delay+245,true);
  }
 });
}

// Optional GNU MO strings from the selected local game. Keep the original
// catalog label if a translation or the entire language pack is unavailable.
async function localLabels23(data) {
 const locale=session.opts.lang;
 if(locale!=='es')return;
 const path=session.paths.get('assets/locale/'+locale+'.mo');
 if(!path)return;
 if(!session.menuLabels){
  session.menuLabels=new Map();
  try{
   const response=await session.nativeFetch(session.resource(path.slice(session.prefix.length)));
   if(!response.ok)return;
   const buf=await response.arrayBuffer();
   if(buf.byteLength<28||buf.byteLength>4194304)return;
   const view=new DataView(buf),le=view.getUint32(0,true)===0x950412de;
   const word=offset=>view.getUint32(offset,le);
   if(word(0)!==0x950412de)return;
   const count=word(8),keys=word(12),values=word(16);
   if(count>30000||Math.max(keys,values)+count*8>buf.byteLength)return;
   const decoder=new TextDecoder('utf-8');
   function read(base){
    const length=word(base),start=word(base+4);
    if(!length||length>2048||start+length>buf.byteLength)return '';
    return decoder.decode(new Uint8Array(buf,start,length)).split('\0')[0];
   }
   for(let n=0;n<count;n++){
    const key=read(keys+n*8),value=read(values+n*8);
    if(key&&value)session.menuLabels.set(key,value);
   }
  }catch{session.menuLabels.clear();}
 }
 for(const row of [data,data.battle,...(data.goals||[])])if(row?.title)row.title=session.menuLabels.get(row.title)||row.title;
}
