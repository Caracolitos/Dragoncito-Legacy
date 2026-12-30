'use strict';
const $=id=>document.getElementById(id);
const stage=$('stage'), stateEl=$('state'), logEl=$('log');
const events=[], counts={ok:0,missing:0,blocked:0,error:0};
const missingPaths=new Map(), MAX_MISSING=256;let overflowMissing=0, baseMode='automatic', basePath=null, documentMode='isolated', documentPath='/app/';
const begun=performance.now();
let player=null, api=null, fileInfo=null, movieInfo=null, selectedPath=null, onSelectedResponse=null, entry=null, reportDirty=false, loadedData=false;
const safeText=(s,n=250)=>String(s).replace(/[\x00-\x1f\x7f]/g,' ').slice(0,n);
const cleanPath=url=>url.origin===location.origin?safeText(url.pathname,500):safeText(url.origin,180);
// The following inspection and reporting features do not load or assemble other SWFs.
const resources=new Map(), MAX_RESOURCES=512, HISTORY_KEY='flash-local-workbench-v13-reports';
let resourceOverflow=0, resourceDirty=true, inspection=null, measurement=null, imageInfo=null;
const milestones={firstReadMs:null,initialLoadMs:null,metadataMs:null,loadedDataMs:null,imageDecodedMs:null};
function recordResource(event){
 if(!event.path||!['ok','runtime','missing','blocked','error'].includes(event.kind)||(event.code===undefined&&event.kind!=='blocked'&&event.kind!=='error'))return;
 const key=event.path;let item=resources.get(key);
 if(!item){
  if(resources.size>=MAX_RESOURCES){resourceOverflow++;return;}
  item={path:key,attempts:0,ok:0,missing:0,blocked:0,error:0,lastKind:'runtime',lastCode:null,totalResponseMs:0,timedAttempts:0};
  resources.set(key,item);
 }
 item.attempts++;
 if(event.code>=200&&event.code<300)item.ok++;
 if(event.code===404)item.missing++;
 if(event.kind==='blocked')item.blocked++;
 if(event.kind==='error')item.error++;
 item.lastKind=event.code===404?'missing':event.kind;item.lastCode=event.code??null;
 if(Number.isFinite(event.durationMs)){item.totalResponseMs+=event.durationMs;item.timedAttempts++;}
 resourceDirty=true;
}
function refreshResources(){
 if(!resourceDirty)return;resourceDirty=false;
 $('resourcecount').textContent=resources.size+(resourceOverflow?'+':'');
 const q=$('resourcequery').value.toLowerCase(),filter=$('resourcefilter').value;
 const selected=[...resources.values()].filter(r=>(!q||r.path.toLowerCase().includes(q))&&(filter==='all'||filter==='local'&&r.path.startsWith('/local/')||filter==='problems'&&['missing','blocked','error'].includes(r.lastKind)));
 const list=$('resourcelist'), fragment=document.createDocumentFragment();
 for(const r of selected.slice(0,150)){
  const row=document.createElement('li');row.dataset.kind=r.lastKind;
  const tag=document.createElement('span');tag.className='tag';tag.textContent=r.lastCode===null?(r.lastKind==='blocked'?'DEN':'ERR'):String(r.lastCode);
  const detail=document.createElement('span');detail.className='detail';detail.textContent=r.path;
  const sub=document.createElement('small');sub.textContent=r.attempts+' intento(s) · '+r.ok+' correctos'+(r.missing?' · '+r.missing+' con 404':'');detail.append(sub);
  row.append(tag,detail);fragment.append(row);
 }
 if(!selected.length){const row=document.createElement('li');row.textContent='Sin coincidencias.';fragment.append(row);}
 if(selected.length>150){const row=document.createElement('li');row.textContent='Mostrando 150 de '+selected.length+'; usa el filtro.';fragment.append(row);}
 list.replaceChildren(fragment);
}
for(const id of ['resourcefilter','resourcequery'])$(id).addEventListener(id==='resourcequery'?'input':'change',()=>{resourceDirty=true;refreshResources();});
$('resourcebox').addEventListener('toggle',()=>{resourceDirty=true;refreshResources();});
function nowMs(){return Math.round(performance.now()-begun);}
function mark(name){if(milestones[name]===null){milestones[name]=nowMs();reportDirty=true;}}
const STRUCT_LIMIT=32*1024*1024;
async function readBounded(stream,limit){
 if(!stream)throw new Error('Respuesta sin flujo');
 const reader=stream.getReader(), chunks=[];let total=0, completed=false;
 try{
  while(true){
   const {value,done}=await reader.read();if(done){completed=true;break;}
   total+=value.byteLength;if(total>limit)throw new Error('Tamaño superior al límite de inspección');
   chunks.push(value);
  }
  const out=new Uint8Array(total);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.byteLength;}return out;
 }finally{if(!completed)void reader.cancel().catch(()=>{});}
}
async function inspectLocal(path,externalSignal){
 const controller=new AbortController(),signal=controller.signal;
 const forward=()=>controller.abort();
 if(externalSignal?.aborted)controller.abort();else externalSignal?.addEventListener('abort',forward,{once:true});
 const timeout=setTimeout(()=>controller.abort(),45000),t=performance.now();
 try{
  const r=await nativeFetch(new URL(path,location.origin).href,{method:'GET',cache:'no-store',signal,headers:{'X-FlashLab-Purpose':'inspection'}});
  if(!r.ok)return {status:'unavailable',message:'Lectura de inspección: '+r.status};
  const bytes=await readBounded(r.body,STRUCT_LIMIT+17);
  if(signal.aborted)throw new Error('Inspección cancelada');
  const result=await new Promise((resolve,reject)=>{
   let worker;
   const stop=()=>{cleanup();reject(new Error('Inspección cancelada o límite temporal alcanzado'));};
   const cleanup=()=>{worker?.terminate();signal.removeEventListener('abort',stop);};
   try{
    worker=new Worker('/app/inspect-worker.js');
    worker.onmessage=e=>{cleanup();resolve(e.data);};
    worker.onerror=()=>{cleanup();reject(new Error('No se pudo iniciar el inspector'));};
    signal.addEventListener('abort',stop,{once:true});
    if(signal.aborted){stop();return;}
    worker.postMessage(bytes.buffer,[bytes.buffer]);
   }catch(e){cleanup();reject(e);}
  });
  return {...result,elapsedMs:Math.round(performance.now()-t)};
 }catch(e){return {status:signal.aborted?'cancelled':'unavailable',message:safeText(e.message||e)};}
 finally{clearTimeout(timeout);externalSignal?.removeEventListener('abort',forward);}
}
function showInspection(){
 const out=$('structure');
 if(!inspection){out.textContent='Sin inspección.';return;}
 if(inspection.status!=='valid'){out.textContent=inspection.message||inspection.status;return;}
 const c=inspection.categories;
 out.textContent=['Estructura válida · '+inspection.signature+' · '+inspection.tags+' etiquetas superiores',
  'Formas: '+c.shapes+' · Fuentes: '+c.fonts+' · Sprites: '+c.sprites,
  'Mapas de bits: '+c.bitmaps+' · Bloques ABC: '+c.abc+' · Acciones: '+c.actions,
  'Etiquetas de sonido: '+c.soundTags+' (solo recuento)',
  'Fotogramas declarados: '+inspection.framesDeclared+' · '+inspection.fpsNominal+' fps nominales',
  'Etiquetas ImportAssets/ImportAssets2: '+(inspection.importTags??0),
  ...(inspection.declaredImports||[]).slice(0,15).map(x=>'Referencia declarada (no solicitada): '+x.reference)].join('\n');
}
$('inspect').onclick=async()=>{
 if(!selectedPath||!entry||!entry.toLowerCase().endsWith('.swf'))return;
 $('inspect').disabled=true;$('structure').textContent='Analizando…';
 try{
  inspection=await inspectLocal(selectedPath);
  report('inspect','Inspección: '+inspection.status,selectedPath);
 }finally{showInspection();$('inspect').disabled=false;reportDirty=true;}
};
$('measure').onclick=()=>{
 if(document.hidden)return;
 $('measure').disabled=true;$('performance-result').textContent='Midiendo cadencia del navegador…';
 const times=[],start=performance.now();let prev=null,aborted=false;
 function step(t){
  if(document.hidden)aborted=true;
  if(prev!==null&&times.length<5000)times.push(t-prev);prev=t;
  if(!aborted&&performance.now()-start<5000){requestAnimationFrame(step);return;}
  const duration=Math.round(performance.now()-start),sorted=times.slice().sort((a,b)=>a-b),q=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))]??null;
  measurement={status:aborted?'interrupted':'complete',durationMs:duration,samples:times.length,meanBrowserCadenceHz:times.length?Math.round(10000*times.length/times.reduce((a,b)=>a+b,0))/10:null,p95FrameIntervalMs:q(.95)===null?null:Math.round(q(.95)*10)/10,intervalsAbove50Ms:times.filter(x=>x>50).length,jsHeapBytes:performance.memory?.usedJSHeapSize??null,deviceMemoryGiB:navigator.deviceMemory??null,note:'Cadencia de callbacks del navegador; no FPS del SWF ni memoria total.'};
  $('performance-result').textContent=(aborted?'Interrumpida':'Medición completa')+' · '+duration+' ms\nMuestras: '+times.length+' · '+(measurement.meanBrowserCadenceHz??'N/D')+' Hz de cadencia\nIntervalo p95: '+(measurement.p95FrameIntervalMs??'N/D')+' ms · >50 ms: '+measurement.intervalsAbove50Ms+(measurement.jsHeapBytes?'\nHeap JS informado: '+Math.round(measurement.jsHeapBytes/1048576)+' MiB (no memoria total)':'')+(measurement.deviceMemoryGiB?'\nRAM aproximada del dispositivo: '+measurement.deviceMemoryGiB+' GiB (estimación del navegador)':'');
  $('measure').disabled=false;reportDirty=true;
 }
 requestAnimationFrame(step);
};
function readHistory(){
 try{const parsed=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]');return Array.isArray(parsed)?parsed.filter(x=>x&&typeof x==='object'&&typeof x.savedAt==='string'&&x.report&&typeof x.report==='object').slice(0,12):[];}catch(e){return [];}
}
function refreshHistory(){
 const h=readHistory();$('historycount').textContent=h.length;$('clear-history').disabled=!h.length;
 const list=$('historylist'),doc=document.createDocumentFragment();
 for(const item of h){
  const button=document.createElement('button');button.type='button';button.textContent=safeText(item.report.entry||'Sin archivo',160);
  const sub=document.createElement('small');sub.textContent=new Date(item.savedAt).toLocaleString()+' · '+safeText(item.report.state||'',80);button.append(sub);
  button.onclick=()=>{$('saved-report').hidden=false;$('saved-report').value=JSON.stringify(item.report,null,2);$('select-saved').hidden=false;};
  doc.append(button);
 }
 list.replaceChildren(doc);
 if(!h.length){const p=document.createElement('p');p.textContent='Todavía no hay informes.';list.append(p);}
}
$('save-session').onclick=async()=>{
 if(!entry)return;
 $('save-session').disabled=true;
 if(typeof refreshNativeTrace==='function')await refreshNativeTrace();
 if(window.FlashLabRuntime)await window.FlashLabRuntime.refresh();
 try{
  const history=[{savedAt:new Date().toISOString(),report:makeReport()},...readHistory()].slice(0,12);
  while(history.length>1&&JSON.stringify(history).length>850000)history.pop();
  const serialized=JSON.stringify(history);if(serialized.length>850000)throw new Error('Informe superior al límite de guardado');
  localStorage.setItem(HISTORY_KEY,serialized);$('session-feedback').textContent='Informe guardado en el dispositivo.';refreshHistory();
 }catch(e){$('session-feedback').textContent='No se pudo guardar el informe: '+safeText(e.message||e,110);}
 finally{$('save-session').disabled=false;if(typeof renderDependencyGraph==='function')renderDependencyGraph();}
};
let clearArmed=false;
$('clear-history').onclick=()=>{
 if(!clearArmed){clearArmed=true;$('clear-history').textContent='Confirmar borrado';setTimeout(()=>{clearArmed=false;$('clear-history').textContent='Borrar historial';},5000);return;}
 try{localStorage.removeItem(HISTORY_KEY);$('saved-report').hidden=true;$('select-saved').hidden=true;refreshHistory();$('session-feedback').textContent='Historial borrado.';}catch(e){$('session-feedback').textContent='No se pudo borrar el historial.';}
 clearArmed=false;$('clear-history').textContent='Borrar historial';
};
$('select-saved').onclick=()=>{$('saved-report').focus();$('saved-report').select();};
refreshHistory();

function report(kind,message,path='',code=null,elapsed=null) {
  if(Object.prototype.hasOwnProperty.call(counts,kind)) counts[kind]++;
  if(kind==='missing'){
    const key=safeText(path,500);
    const existing=missingPaths.get(key);
    if(existing){existing.count++;existing.li.textContent=existing.count+' × '+key;}
    else if(missingPaths.size<MAX_MISSING){
      const li=document.createElement('li');li.textContent='1 × '+key;$('uniquelist').append(li);
      missingPaths.set(key,{count:1,li});
    }else overflowMissing++;
    $('uniquecount').textContent=String(missingPaths.size)+(overflowMissing?'+':'');
  }
  const event={ms:Math.round(performance.now()-begun),kind,message:safeText(message),path:safeText(path,500)};
  if(code!==null)event.code=code;
  if(elapsed!==null)event.durationMs=Math.round(elapsed);
  events.push(event); if(events.length>250)events.shift();recordResource(event);
  const li=document.createElement('li'); li.dataset.type=kind;
  li.textContent=[event.code,event.message,event.path,elapsed!==null?event.durationMs+' ms':''].filter(x=>x!=null&&x!=='').join(' · ');
  logEl.append(li);if(logEl.children.length>80)logEl.firstElementChild.remove();
  for(const key of ['ok','missing','blocked'])$(key).textContent=String(counts[key]);
  reportDirty=true;
}
function makeReport(){
  return {version:'0.17.0',entry,baseMode,basePath,documentMode,documentPath,state:stateEl.textContent,file:fileInfo,movie:movieInfo,loadedData,counts:{...counts},missingUnique:[...missingPaths].map(([path,v])=>({path,count:v.count})),overflowMissing,events:[...events],resources:[...resources.values()],resourceOverflow,milestones:{...milestones},image:imageInfo,inspection,measurement,dependencyGraph:typeof dependencySnapshot==='function'?dependencySnapshot():null,runtimeDiagnostics:window.FlashLabRuntime?window.FlashLabRuntime.snapshot():{status:'module-unavailable',note:'El módulo de diagnóstico no se inició. Consultar nativeExport si está disponible.'},note:'Resultados observados por el visor; no implican ejecución íntegra. El registro de solicitudes omite consultas URL; revisa mensajes de ejecución antes de compartir.'};
}
function exportReport(){
  $('report').value=JSON.stringify(makeReport(),null,2);
  reportDirty=false;
}
function status(message,error=false){stateEl.textContent=message;stateEl.dataset.error=String(error);reportDirty=true;}
function allowed(url){return url.origin===location.origin&&(url.pathname.startsWith('/local/')||url.pathname.startsWith('/app/'));}
function metadata(){
 const lines=[];
 if(fileInfo)lines.push('SWF '+fileInfo.version+' · '+fileInfo.signature+' · '+Math.round(fileInfo.declaredBytes/1024)+' KiB declarados');
 if(movieInfo){
   if(Number.isFinite(movieInfo.width)&&Number.isFinite(movieInfo.height))lines.push(movieInfo.width+' × '+movieInfo.height+' px');
   if(Number.isFinite(movieInfo.frameRate))lines.push(movieInfo.frameRate+' fps nominales');
   if(Number.isFinite(movieInfo.numFrames))lines.push(movieInfo.numFrames+' fotogramas declarados');
   if(typeof movieInfo.isActionScript3==='boolean')lines.push(movieInfo.isActionScript3?'ActionScript 3':'ActionScript 1/2');
 }
 if(loadedData)lines.push('Evento loadeddata recibido');
 $('metadata').textContent=lines.join('\n')||'Metadatos pendientes.';
 reportDirty=true;
}
async function inspectHeader(response){
  if(!response.body)return;
  const reader=response.body.getReader(), head=new Uint8Array(8);
  let n=0;
  try{
    while(n<8){const {value,done}=await reader.read();if(done)break;const k=Math.min(value.length,8-n);head.set(value.subarray(0,k),n);n+=k;}
    if(n!==8)throw new Error('Cabecera incompleta');
    const signature=String.fromCharCode(...head.subarray(0,3));
    if(!['FWS','CWS','ZWS'].includes(signature))throw new Error('Firma SWF no válida');
    fileInfo={signature,version:head[3],declaredBytes:new DataView(head.buffer).getUint32(4,true)};
    metadata();
  }catch(e){report('error','No se pudo inspeccionar cabecera');}
  finally{void reader.cancel().catch(()=>{});}
}
function passiveRootFallback(u){
  if(baseMode!=='root'||!selectedPath||u.origin!==location.origin||u.pathname===selectedPath)return null;
  const dir=selectedPath.slice(0,selectedPath.lastIndexOf('/')+1);
  if(dir==='/local/'||!dir.startsWith('/local/')||!u.pathname.startsWith(dir))return null;
  // A single, explicitly selected local-directory fallback for passive resources.
  // Never alias /app, external origins, SWF code, or unselected files.
  const relative=u.pathname.slice(dir.length);
  if(!relative||!/\.(json|xml|txt|bin|dat|png|jpe?g|gif|webp)$/i.test(relative))return null;
  const fallback=new URL('/local/'+relative,location.origin);
  if(!fallback.pathname.startsWith('/local/')||fallback.pathname===u.pathname)return null;
  fallback.search=u.search;
  return fallback;
}
const nativeFetch=window.fetch.bind(window);
window.fetch=async(input,init)=>{
  const u=new URL(typeof input==='string'||input instanceof URL?String(input):input.url,document.baseURI);
  const method=String(init?.method||input?.method||'GET').toUpperCase();
  const path=cleanPath(u), t=performance.now();
  if(!allowed(u)||method!=='GET'){report('blocked',method+' bloqueado',path);throw new Error('Solicitud fuera del visor local');}
  try{
    let r=await nativeFetch(input,init), effective=u;
    const fallback=r.status===404?passiveRootFallback(u):null;
    if(fallback){
      report('runtime','Ruta inicial ausente; reintento local autorizado',path,404,performance.now()-t);
      if(r.body)void r.body.cancel().catch(()=>{});
      effective=fallback;
      r=await nativeFetch(input instanceof Request?new Request(fallback.href,input):fallback.href,init);
    }
    const local=effective.pathname.startsWith('/local/');
    const kind=r.ok?(local?'ok':'runtime'):r.status===404?'missing':r.status===403?'blocked':'error';
    report(kind,r.ok?'Lectura':'Respuesta no satisfactoria',cleanPath(effective),r.status,performance.now()-t);
    if(u.pathname===selectedPath){
      if(r.ok)mark('firstReadMs');
      onSelectedResponse?.(r.ok);
      if(r.ok&&!fileInfo)void inspectHeader(r.clone());
    }
    return r;
  }catch(e){report('error','Error de lectura',path,null,performance.now()-t);if(u.pathname===selectedPath)onSelectedResponse?.(false);throw e;}
};
window.RufflePlayer=window.RufflePlayer||{};
window.RufflePlayer.config={publicPath:new URL('/app/ruffle/',location.origin).href,allowScriptAccess:false,autoplay:'on',unmuteOverlay:'hidden',allowNetworking:'internal',openUrlMode:'deny',splashScreen:false};
function makePath(name){
 const p=name.split('/');
 if(p.some(s=>!s||s==='.'||s==='..'||/[\\%\x00-\x1f\x7f]/.test(s)))throw new Error('Ruta no válida');
 return '/local/'+p.map(encodeURIComponent).join('/');
}
function readMetadata(){
 try{
  const raw=api?.metadata;
  if(raw){
   movieInfo={};
   for(const key of ['width','height','frameRate','numFrames','swfVersion','isActionScript3','backgroundColor','uncompressedLength'])if(typeof raw[key]==='number'||typeof raw[key]==='boolean')movieInfo[key]=raw[key];
   metadata();
  }
 }catch(e){report('error','Metadatos de Ruffle no disponibles');}
}
function updateControls(){
 if(!api)return;
 $('toggle').disabled=false;$('restart').disabled=false;
 $('toggle').textContent=api.isPlaying?'Pausar':'Reproducir';
}
$('toggle').onclick=()=>{
 if(!api)return;
 try{if(api.isPlaying){api.suspend();report('runtime','Pausa solicitada');}else{api.resume();report('runtime','Reanudación solicitada');}updateControls();}catch(e){report('error','Control de reproducción no disponible');}
};
$('restart').onclick=()=>location.reload();
$('applybase').onclick=()=>{
 if(!entry)return;
 const u=new URL(location.href);
 const mode=$('basemode').value, doc=$('docmode').value;
 if(!['automatic','file','root'].includes(mode)||!['isolated','file','root'].includes(doc))return;
 u.searchParams.set('base',mode);u.searchParams.set('document',doc);
 location.replace(u.href);
};
$('expand').onclick=()=>{$('layout').classList.add('expanded');$('restore').hidden=false;};
$('restore').onclick=()=>{$('layout').classList.remove('expanded');$('restore').hidden=true;};
$('reportbox').addEventListener('toggle',()=>{if($('reportbox').open)exportReport();});
$('copy').onclick=()=>{exportReport();$('report').focus();$('report').select();};
window.addEventListener('error',e=>{if(window.FlashLabRuntime)window.FlashLabRuntime.record('browser-event','error',e.message||'Error de ejecución del visor');
 const startup=String(e.message||'').match(/(?:Identifier|variable) ['"]([A-Za-z_$][\w$]{0,80})['"] has already been declared/i);
 report('error',startup?'Declaración duplicada en el visor: '+startup[1]:'Error de ejecución del visor');});
window.addEventListener('unhandledrejection',e=>{if(window.FlashLabRuntime)window.FlashLabRuntime.record('browser-event','error',e.reason?.message||'Promesa de ejecución no resuelta');report('error','Promesa de ejecución no resuelta');});
setInterval(()=>{if($('reportbox').open&&reportDirty&&document.activeElement!==$('report'))exportReport();if(api)updateControls();if($('resourcebox').open)refreshResources();},500);
async function start(){
 entry=new URLSearchParams(location.search).get('entry');if(!entry)return;
 if(new URLSearchParams(location.search).get('view')==='play'){$('layout').classList.add('expanded');$('restore').hidden=false;}
 $('name').textContent=entry;$('save-session').disabled=false;
 const url=makePath(entry);
 if(/\.swf$/i.test(entry)){
  $('structurebox').hidden=false;
  const requestedMode=new URLSearchParams(location.search).get('base');
  baseMode=['file','root'].includes(requestedMode)?requestedMode:'automatic';
  basePath=baseMode==='root'?'/local/':baseMode==='file'?url.slice(0,url.lastIndexOf('/')+1):null;
  const requestedDoc=new URLSearchParams(location.search).get('document');
  documentMode=['file','root'].includes(requestedDoc)?requestedDoc:'isolated';
  documentPath=documentMode==='root'?'/local/':documentMode==='file'?url.slice(0,url.lastIndexOf('/')+1):'/app/';
  if(documentMode!=='isolated'){
    // A standard same-origin document base for resources selected by the user.
    // No alias is made for absolute /app URLs or external URLs.
    const base=document.createElement('base');
    base.href=new URL(documentPath,location.origin).href;
    document.head.prepend(base);
    report('runtime','Contexto relativo local',documentPath);
  }
  $('docmode').value=documentMode;
  $('docpath').textContent='Documento: '+documentPath;
  $('basebox').hidden=false;$('basemode').value=baseMode;
  $('basepath').textContent=basePath?'Base local: '+basePath+(baseMode==='root'?' · reintento único para datos e imágenes locales':''):'Base que determine Ruffle';
  status('Inicializando Ruffle…');if(window.FlashLabEngine){const chosen=await window.FlashLabEngine.load();report('runtime','Motor local: '+chosen.version);}player=window.RufflePlayer.newest().createPlayer();api=player.ruffle();
  player.addEventListener('loadedmetadata',()=>{mark('metadataMs');readMetadata();report('runtime','Metadatos de Ruffle recibidos');});
  player.addEventListener('loadeddata',()=>{mark('loadedDataMs');loadedData=true;readMetadata();report('runtime','Evento loadeddata recibido');metadata();updateControls();});
  stage.replaceChildren(player);
  selectedPath=new URL(url,location.href).pathname;
  let timer;
  const received=new Promise((resolve,reject)=>{onSelectedResponse=ok=>ok?resolve():reject(new Error('No se pudo leer el SWF'));timer=setTimeout(()=>reject(new Error('No se confirmó lectura')),25000);});
  try{await Promise.all([received,api.load({url,...(window.FlashLabRuntime?window.FlashLabRuntime.loadOptions():{}),...(basePath?{base:new URL(basePath,location.origin).href}:{}),allowScriptAccess:false,allowNetworking:'internal',openUrlMode:'deny'})]);}
  finally{clearTimeout(timer);onSelectedResponse=null;}
  if(window.FlashLabRuntime)window.FlashLabRuntime.attachTrace();
  mark('initialLoadMs');status('SWF aceptado por Ruffle');report('runtime','Carga inicial resuelta; no implica ejecución completa.');readMetadata();updateControls();
  setTimeout(()=>{if(!loadedData)report('runtime','Sin evento loadeddata tras 15 s; revisar el escenario.');},15000);
 }else if(/\.(png|jpe?g|gif|webp)$/i.test(entry)){
  const img=new Image();img.alt='Imagen seleccionada';stage.replaceChildren(img);
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('No se pudo decodificar la imagen'));img.src=url;});
  mark('imageDecodedMs');imageInfo={width:img.naturalWidth,height:img.naturalHeight};status('Imagen cargada: '+img.naturalWidth+' × '+img.naturalHeight);$('metadata').textContent='Imagen · '+img.naturalWidth+' × '+img.naturalHeight+' px';
  report('ok','Decodificación completada',url); 
 }else throw new Error('Formato no admitido para visualización');
}
window.addEventListener('DOMContentLoaded',()=>{if(!window.FlashLabRuntime){report('error','Módulo de diagnóstico de ejecución no disponible');if($('runtime-state'))$('runtime-state').textContent='El módulo de diagnóstico no se inició; la consola nativa se incluirá al exportar.';}start().catch(e=>{status('No se completó la carga',true);report('error','Carga inicial fallida: '+safeText(e.message||e));});});
