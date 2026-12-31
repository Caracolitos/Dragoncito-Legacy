'use strict';
const el=id=>document.getElementById(id);
const PROFILE_KEY='legacy-profiles-1';
const version='Base_sec_2.1.2c.swf';
let catalog=[],book,session,game,stats,busy=false,mode='home',timer;
let eggTimer,warmDelay11;
function warmOnIdle11(){
 // Never run an extra VM while the user is playing or looking at an unlinked folder.
 clearTimeout(warmDelay11);
 if(!launchRoot || !(navigator.deviceMemory>=4))return;
 warmDelay11=setTimeout(()=>{
  if(mode==='home'&&!busy&&!document.hidden&&!parked11)warm11();
 },420);
}
window.addEventListener('pagehide',releaseIdle11);
function notice(message){
 el('warning').hidden=!message;
 el('warning').textContent=message;
}
function showSetup(message){
 el('menu').hidden=true;el('quick').hidden=true;el('admin').hidden=true;el('scan').hidden=true;el('setup').hidden=false;
 el('message').textContent=message;el('choose').hidden=false;
}
function renderProfiles(adding=false,preview=true){
 el('receipt').hidden=true;
 const fresh=adding||!book.list.length;
 el('newname').hidden=!fresh;el('profile').hidden=fresh;
 el('cancel').hidden=!fresh||!book.list.length;
 el('add').hidden=fresh||book.list.length>=12;
 el('profile').replaceChildren(...book.list.map(p=>new Option(p.name,p.id,false,p.id===book.active)));
 if(preview)profilePreview();
 if(adding){releaseIdle11();el('name').value='';el('name').focus();}
}
function current(){
 const newProfile=!el('newname').hidden;
 if(newProfile){
  if(book.list.length>=12)throw new Error('Ya hay 12 partidas.');
  let id;
  do{id=String(100000000+crypto.getRandomValues(new Uint32Array(1))[0]%900000000);}
  while(book.list.some(p=>p.id===id));
  const name=el('name').value.trim().replace(/[<>\x00-\x1f]/g,'').trim()||'Domador '+(book.list.length+1);
  book.list.push({id,name});book.active=id;
 }else book.active=el('profile').value;
 book.lang=el('lang').value;
 renderProfiles(false,false);
 return {...book.list.find(p=>p.id===book.active),lang:book.lang,swf:version,newProfile,existing:!newProfile};
}
function keepBook(value){
 const raw=JSON.stringify(value);
 localStorage.setItem(PROFILE_KEY,raw);
 try{localStorage.setItem(PROFILE_KEY+'-backup',raw);}catch(e){}
}
function readBook(){
 for(const key of [PROFILE_KEY,PROFILE_KEY+'-backup']){
  try{
   const saved=JSON.parse(localStorage.getItem(key));
   if(Array.isArray(saved?.list)&&saved.list.every(p=>/^\d{6,15}$/.test(p.id)&&typeof p.name==='string'))return saved;
  }catch(e){}
 }
 if(localStorage.getItem(PROFILE_KEY))throw new Error('Índice de partidas dañado. Conserva los datos de la aplicación.');
 return {list:[],lang:'es'};
}
async function init(){
 if(new URLSearchParams(location.search).has('loading')){el('welcome').textContent='Preparando tu aventura';return;}
 try{
  catalog=(await (await fetch('/app/catalog.json')).json()).files;
  if(!catalog.length)return showSetup('Elige la carpeta del juego que contiene los archivos SWF y sus recursos descomprimidos.');
  const root=new LegacySession(catalog,{lang:'es',swf:version});
  launchRoot=root;
  if(!root.paths.has('assets/fonts/en_arialroundedbold.swf'))throw new Error('Faltan recursos del juego. Comprueba que descomprimiste las dos partes en la misma carpeta.');
  if(!root.paths.has('assets/locale/'+root.opts.lang+'.mo'))throw new Error('Faltan los archivos de idioma. Revisa la carpeta del juego.');
  const img='assets/images/en/totalTournament/background.jpg';
  if(root.files.has(root.prefix+img)){
   document.documentElement.style.setProperty('--art','url("'+root.resource(img)+'")');
   el('home').classList.add('linked');
  }
  book=readBook();
  el('lang').value=book.lang;
  if(root.opts.lang!=='es'){el('lang').value='en';el('lang').options[0].disabled=true;}
  el('lang').options[1].disabled=!root.paths.has('assets/locale/en.mo');
  if(el('lang').selectedOptions[0]?.disabled)el('lang').value='es';
  renderProfiles();
  el('setup').hidden=true;el('menu').hidden=false;el('quick').hidden=false;el('admin').hidden=false;
  if(book.active&&sessionStorage.getItem('transferred')===book.active)el('receipt').hidden=false;
  sessionStorage.removeItem('transferred');
  warmOnIdle11();
 }catch(e){showSetup(/^(Falta|Elige|Selecciona|Índice|Los archivos)/.test(e.message)?e.message:'No se pudo leer la carpeta. Vuelve a seleccionarla.');}
}
function ready(){
 clearTimeout(timer);busy=false;el('busy').hidden=true;
}
function waitFor(message){
 el('launchBar').removeAttribute('value');busy=true;el('progress').textContent=message;el('busy').hidden=false;el('interrupt').hidden=true;
 clearTimeout(timer);timer=setTimeout(()=>el('interrupt').hidden=false,23000);
}
function refresh(st){
 stats=st;if(!st)return;
 clearTimeout(eggTimer);
 el('moveEgg').hidden=st.eggWait!==0||!!session.failure;
 el('tip').textContent=st.eggWait===0?'El traslado guarda la partida y vuelve al inicio.':
  st.eggWait>0?'La cría sigue en curso. Aquí podrás trasladar el huevo cuando termine.':
  'Para colocar un objeto, toca la casilla y vuelve a tocarla cuando se marque en verde.';
 if(st.eggWait>0&&el('pauseBox').open&&!busy){
  eggTimer=setTimeout(()=>{
   if(el('pauseBox').open&&!busy)session.call('stats').catch(()=>notice('No se pudo actualizar la cría.'));
  },Math.min(86400,st.eggWait)*1000+250);
 }
 el('balance').textContent=st.cash.toLocaleString('es')+' gemas';
 el('stats').textContent='Nivel '+st.level+' · '+st.gold+' oro · '+st.food+' comida · '+st.cash+' gemas';
 const saved=session.lastAction;
 el('saved').textContent=session.warning?session.warning:session.failure?'No se pudo confirmar el guardado.':(Number(st.completed_tutorial||0)===0)
  ? 'Antes de salir, termina el tutorial y pulsa GO en el primer objetivo. El juego guarda al llegar allí.'
  : saved?'Progreso guardado a las '+new Date(saved).toLocaleTimeString('es'):'Partida abierta en este dispositivo.';
}
async function launchIsland(){
 const base=document.createElement('base');base.href=session.resource('');document.head.prepend(base);
 window.fetch=(...args)=>session.route(...args);
 el('progress').textContent='Abriendo la isla…';
 el('launchBar').value=.15;
 session.onRead=n=>{
  if(n<100)el('launchBar').value=Math.min(.98,.3+.007*n);
  if(n===2)el('progress').textContent='Cargando tus dragones…';
  if(n===40)el('progress').textContent='Preparando la isla…';
 };
 // The desktop movie positions several dialogs against a 600-unit stage.
 // Set a minimum layout height, retaining the actual display aspect ratio.
 const w=window.innerWidth,h=window.innerHeight;
 const width=Math.ceil(Math.max(1024,w,626*w/h));
 document.querySelector('meta[name=viewport]').content='width='+width+',initial-scale='+(w/width).toFixed(5)+',user-scalable=no,viewport-fit=cover';
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 // Ruffle sizes the backing buffer from CSS pixels. Here the logical Flash
 // stage is deliberately larger than the mobile viewport. Avoid rendering
 // those pixels twice. High quality keeps the original supersampling.
 if(prefs.quality!=='high'&&window.visualViewport){
  const syncScale=()=>{
   const scale=window.visualViewport.scale;
   window.legacySurfaceScale=(scale>0&&scale<1)?scale:1;
  };
  syncScale();window.visualViewport.addEventListener('resize',syncScale,{passive:true});
 }
 const player=RufflePlayer.newest().createPlayer();
 player.id='DCLoader';el('field').hidden=false;el('field').append(player);game=player.ruffle();
 const {id,swf,lang}=session.opts;
 await game.load({
  url:session.resource('flash/DCLoader.swf'),base:session.resource(''),
  parameters:launchVars(id,swf,lang),preferredRenderer:'wgpu-webgl',
  allowNetworking:'internal',allowScriptAccess:false,autoplay:'on',openUrlMode:'deny',
  logLevel:'warn',unmuteOverlay:'hidden',quality:prefs.quality,volume:prefs.volume/100,contextMenu:'off'
 });
 controls=islandControls(player,prefs);
 game.volume=prefs.volume/100;
 const deadline=performance.now()+9000;
 while(session.readCount<3&&!session.failure&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,85));
 if(session.failure)throw Error('No se pudo abrir el último guardado.');
 el('launchBar').value=1;
 el('pause').hidden=false;el('title').textContent=session.opts.name;
}
function launchExtra(section){
 window.challengeAttempts=()=>stats.attempts||[];
 const {id,name,lang}=session.opts;
 window.legacyChildRequest=(path,method,body)=>{
  const url=new URL(path,location.origin);
  const key=method+' '+url.pathname;
  if(!['GET /market_data','POST /market/redeem','POST /minigame/reward'].includes(key)||
   url.origin!==location.origin||typeof body!=='string'||body.length>8192)throw new Error('Petición no permitida');
  return session.dispatch(url.pathname,method,url.search.slice(1),body);
 };
 window.legacyAsset=path=>{
  if(!/^\/assets\/(?:thumbs|mercado)\/[\w.-]+\.(?:png|jpg)$/i.test(path))return '';
  const target=session.paths.get(path.slice(1).toLowerCase());
  return target?'/local/'+target.split('/').map(encodeURIComponent).join('/'):'';
 };
 const frame=document.createElement('iframe');
 el('section-title').textContent=section==='market'?'Mercado':'Reflejo del dragón';
 frame.title=el('section-title').textContent;
 frame.src='/app/legacy/'+(section==='market'?'market':'minigames')+'.html?'+new URLSearchParams({fb_sig_user:id,player_name:name,language:lang});
 el('panel').append(frame);el('panel').hidden=false;
}
async function start(section){
 if(busy||mode!=='home')return;
 waitFor('Abriendo la partida local…');
 try{
  clearTimeout(warmDelay11);mode=section;
  if(section==='saves'&&!el('newname').hidden){
   await showHub(section);el('home').hidden=true;ready();return;
  }
  const profile=current();
  session=new LegacySession(catalog,{...profile,section,audio:{music:prefs.music,fx:prefs.fx}},refresh);
  session.onWarning=msg=>{notice(msg);clearTimeout(window.warnTime);window.warnTime=setTimeout(()=>notice(''),6500);};
  session.onError=()=>notice('Error al procesar la partida local. Abre el menú antes de salir.');
  if(section==='play'){
   // Start the player bundle alongside profile loading. The SWF still waits for a committed profile.
   window.FlashLabRuntime={settings:()=>({engine:'nightly'})};
   await Promise.all([session.open(),FlashLabEngine.load()]);
  }else if(section==='saves'){
   try{await session.open();}
   catch(e){
    // The import picker and independent checkpoints must not require a readable save.
    session.close();session=null;stats=null;
    await showHub('saves',profile);
    el('home').hidden=true;ready();
    feedback('No se pudo abrir '+profile.name+'. Puedes recuperar una copia en otro perfil. El original se conserva.',true);
    return;
   }
  }else await session.open();
  keepBook(book);
  if(session.recovered)session.onWarning('Se recuperó la copia anterior de esta partida.');
  if(section==='play')await launchIsland();
  else if(['challenge','market'].includes(section))launchExtra(section);
  else await showHub(section);
  el('home').hidden=true;ready();
 }catch(e){
  session?.close();clearTimeout(timer);el('interrupt').hidden=false;
  el('progress').textContent='No se pudo abrir la partida. '+(/^(No |La |El |Los |Falta|Cierra|Archivo|Datos|Ya |Selecciona|Contenido|Registro)/.test(e.message)?e.message.slice(0,135):'Revisa los archivos del juego en Ajustes.');
 }
}
function pause(){
 if(mode!=='play'||busy||el('pauseBox').open)return;
 el('leave').textContent='Volver al inicio';el('leave').dataset.confirm='';
 controls?.reset();el('pauseBox').querySelector('.zoomHint').hidden=!prefs.pinch;game.suspend();el('pauseBox').showModal();refresh(stats);
 session.call('stats').catch(()=>notice('No se pudo comprobar el archivo local.'));
}
function resume(){
 if(!game||busy)return;
 el('pauseBox').close();game.resume();
}
async function moveEgg(){
 if(mode!=='play'||busy||!el('pauseBox').open||stats?.eggWait!==0||session.failure)return;
 el('pauseBox').close();waitFor('Trasladando el huevo…');
 try{
  // The worker rechecks the saved parents, timer and tower before committing.
  const moved=await session.call('transfer');
  if(!moved){ready();el('pauseBox').showModal();refresh(stats);return;}
  session.close();
  try{sessionStorage.setItem('transferred',book.active);}catch(e){}
  location.reload();
 }catch(e){
  clearTimeout(timer);el('interrupt').hidden=false;
  el('progress').textContent='No se confirmó el traslado. Vuelve al inicio para abrir el último guardado.';
 }
}
function returnHome11(){
 // Only the internal, unmounted panels take this path. Flash and external frames
 // are still unloaded by a document navigation to stop all timers and listeners.
 clearInterval(clock23);clearTimeout(eggTimer);clearTimeout(window.warnTime);
 session=null;stats=null;data23=null;focus23={};hubPage='base';mode='home';
 window.__exportBuffer=null;el('confirmBox').onclose=null;
 el('panel').hidden=true;el('hub').hidden=true;el('tabs23').hidden=true;
 el('tabs23').replaceChildren();content.replaceChildren();el('hub').scrollTop=0;
 el('section-title').textContent='';el('balance').textContent='';
 el('back').disabled=false;feedback();notice('');el('home').hidden=false;
 book=readBook();renderProfiles();ready();
}
async function leave(){
 if(busy||window.pendingHub)return;
 if(!session){if(mode==='saves')returnHome11();else location.reload();return;}
 if(mode==='play'&&!Number(stats?.completed_tutorial)&&!el('leave').dataset.confirm){
  el('leave').dataset.confirm='yes';el('leave').textContent='Salir y perder el avance del tutorial';
  return;
 }
 el('pauseBox').close();waitFor('Cerrando la partida…');
 try{
  // The worker serializes changes. Wait for the last IndexedDB transaction.
  if(['admin','land','saves','arena'].includes(mode)){
   await session.park();returnHome11();return;
  }
  await session.call('stats');
  controls?.close();session.close();location.reload();
 }catch(e){
  clearTimeout(timer);el('interrupt').hidden=false;
  el('progress').textContent='No se pudo confirmar el último guardado. Al salir podrías perder los cambios recientes.';
 }
}
window.legacyBack=()=>{
 if(el('options1').open){el('options1').close();return true;}
 if(busy||window.pendingHub)return true;
 if(el('confirmBox').open){el('confirmBox').close('cancel');return true;}
 if(mode==='play'){if(el('pauseBox').open)resume();else pause();return true;}
 if(mode!=='home'){leave();return true;}
 if(!el('cancel').hidden){renderProfiles();return true;}
 return false;
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)window.sleepLegacy?.();});
el('pauseBox').addEventListener('cancel',e=>{e.preventDefault();resume();});
el('choose').onclick=el('change').onclick=()=>location.assign('/app/legacy/choose');

el('add').onclick=()=>renderProfiles(true);el('cancel').onclick=()=>renderProfiles();
for(const id of ['play','market','challenge','arena','land','saves','admin'])el(id).onclick=()=>start(id);
el('pause').onclick=pause;el('resume').onclick=resume;el('leave').onclick=el('back').onclick=leave;
el('moveEgg').onclick=moveEgg;
el('profile').onchange=()=>{releaseIdle11();el('receipt').hidden=true;book.active=el('profile').value;keepBook(book);profilePreview();};
el('interrupt').onclick=()=>location.reload();
