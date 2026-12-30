'use strict';
// Read-only observed relationships; never changes routing or loads candidate files.
let nativeTrace=null,traceState='waiting',tracePromise=null,traceUpdatedAt=null;
const GRAPH_MAX=512, catalogPathCache=new WeakMap();
function canonicalDependency(raw){
 if(typeof raw!=='string'||!raw||raw.length>600)return null;
 try{
  if(raw.startsWith('/')){
   const u=new URL(raw,location.origin);
   if(u.origin!==location.origin)return null;
   // Decode each segment and re-encode consistently for exact selected-path comparison.
   return u.pathname.split('/').map(s=>encodeURIComponent(decodeURIComponent(s))).join('/');
  }
  const u=new URL(raw);
  return u.origin==='null'?null:u.origin;
 }catch(e){return null;}
}
function numeric(value){return Number.isFinite(value)?Math.max(0,Math.floor(value)):0;}
function selectedCandidate(path,available,currentEntry){
 // Exact inventory match only: no suffix matching, no case-insensitive guesses, no aliases.
 const matches=[];
 if(path.startsWith('/local/')){
  if(available.has(path))matches.push({path,relation:'exact'});
  else if(currentEntry){
   const entryPath=makePath(currentEntry),dir=entryPath.slice(0,entryPath.lastIndexOf('/')+1);
   if(dir!=='/local/'&&path.startsWith(dir)){
    const root='/local/'+path.slice(dir.length);
    if(available.has(root))matches.push({path:root,relation:'root-relative'});
   }
  }
 }else if(path.startsWith('/app/')&&!(path.startsWith('/app/ruffle/')||path.startsWith('/app/ruffle-next/'))){
  const candidate='/local/'+path.slice(5);
  if(available.has(candidate))matches.push({path:candidate,relation:'catalog-relative'});
 }
 return matches;
}
function buildDependencyGraph({currentEntry,scope,localCatalog,viewerRows,nativeRows,saved,overflowNative=0,overflowViewer=0,nativeMeta=null}){
 let index=catalogPathCache.get(localCatalog);
 if(!index){index=new Map();for(const item of localCatalog){try{index.set(makePath(item.path),item);}catch(e){}}catalogPathCache.set(localCatalog,index);}
 const root=currentEntry?makePath(currentEntry):null;
 const map=new Map();let overflow=0;
 function add(row,source){
  const path=canonicalDependency(row.path);
  if(!path||path===root||(path.startsWith('/app/ruffle/')||path.startsWith('/app/ruffle-next/'))||['/app/viewer.html','/app/catalog.json','/app/trace.json','/app/runtime.json','/app/runtime.js','/app/engine.js','/app/fonts/local-fonts.swf','/app/viewer.js','/app/catalog.js','/app/dependencies.js','/app/viewer.css','/app/inspect-worker.js','/app/swf-inspector.js'].includes(path))return;
  let n=map.get(path);
  if(!n){if(map.size>=GRAPH_MAX){overflow++;return;}n={path,kind:path.startsWith('/local/')?'local':path.startsWith('/')?'app':'external',native:null,viewer:null};map.set(path,n);}
  n[source]={attempts:numeric(row.attempts),ok:numeric(row.ok),missing:numeric(row.missing),blocked:numeric(row.blocked),error:numeric(row.error),lastCode:Number.isInteger(row.lastCode)?row.lastCode:null};
 }
 for(const r of nativeRows)add(r,'native');
 for(const r of viewerRows)add(r,'viewer');
 const other=new Map();
 if(scope&&currentEntry){
  for(const item of saved){
   const report=item?.report,g=report?.dependencyGraph;
   if(!g||g.scope!==scope||!report.entry||report.entry===currentEntry||!Array.isArray(g.nodes))continue;
   for(const n of g.nodes){
    if(n.kind!=='local'||!n.opened)continue;
    const p=canonicalDependency(n.path);if(!p||!map.has(p))continue;
    let docs=other.get(p);if(!docs){docs=new Set();other.set(p,docs);}
    docs.add(safeText(report.entry,180));
   }

  }
 }
 const nodes=[];
 for(const n of map.values()){
  const evidence=[n.native,n.viewer].filter(Boolean);
  const opened=evidence.some(r=>r.ok>0),missing=evidence.some(r=>r.missing>0),blocked=evidence.some(r=>r.blocked>0),error=evidence.some(r=>r.error>0);
  const incidences=missing||blocked||error;
  const status=opened&&incidences?'mixed':blocked?'blocked':missing?'missing':error?'error':opened?'opened':'observed';
  const candidates=selectedCandidate(n.path,index,currentEntry);
  nodes.push({...n,status,opened,missing,blocked,error,candidates,sharedWith:n.kind==='local'&&opened?[...(other.get(n.path)||[])].slice(0,12):[]});
 }
 nodes.sort((a,b)=>Number(b.missing||b.blocked||b.error)-Number(a.missing||a.blocked||a.error)||a.path.localeCompare(b.path));
 const summary={observed:nodes.length,opened:nodes.filter(n=>n.opened).length,missing:nodes.filter(n=>n.missing).length,blocked:nodes.filter(n=>n.blocked).length,error:nodes.filter(n=>n.error).length,
  localExact:nodes.filter(n=>n.candidates.some(c=>c.relation==='exact')).length,locallyAvailableNotExact:nodes.filter(n=>n.candidates.some(c=>c.relation!=='exact')).length,shared:nodes.filter(n=>n.sharedWith.length).length};
 return {schema:1,entry:currentEntry||null,scope:scope||null,summary,nativeMeta,overflow:{native:numeric(overflowNative),viewer:numeric(overflowViewer),graph:overflow},nodes,note:'Relaciones desde el documento de la sesión; no identifica qué script o SWF hijo inició cada petición. Fuentes de observación separadas; no se suman. Apertura HTTP local no certifica lectura completa ni éxito de ActionScript.'};
}
function dependencySnapshot(){
 const consistent=nativeTrace&&nativeTrace.entry===(entry||'');
 const trace=consistent?nativeTrace:null;
 return buildDependencyGraph({currentEntry:entry,scope:trace?.scope||catalogScope||null,localCatalog:catalog,viewerRows:[...resources.values()],nativeRows:trace?.paths||[],saved:readHistory(),overflowNative:trace?.overflow||0,overflowViewer:resourceOverflow,nativeMeta:trace?{sessionId:trace.sessionId,ageMs:trace.ageMs,observed:trace.observed,inspectionExcluded:trace.inspectionExcluded,updatedAt:traceUpdatedAt}:null});
}
function renderDependencyGraph(){
 if(!$('dependencybox'))return;
 const g=dependencySnapshot(),s=g.summary;
 $('graph-count').textContent=s.observed+(g.overflow.graph||g.overflow.native||g.overflow.viewer?'+':'');
 $('graph-session').textContent=entry?'Entrada: '+entry+'\n'+(nativeTrace&&nativeTrace.entry===entry?(traceState==='unavailable'?'Última traza nativa (sin actualización)':'Traza nativa recibida')+' · '+nativeTrace.inspectionExcluded+' lecturas de inspección excluidas':traceState==='unavailable'?'Traza nativa no disponible; se muestran observaciones de JavaScript.':'Esperando traza nativa.')+'\n'+(loadedData?'Ruffle: loadeddata recibido':'Ruffle: sin loadeddata confirmado'):'Abre un documento para observar sus solicitudes.';
 $('graph-summary').textContent=s.opened+' abiertas · '+s.missing+' ausentes · '+s.blocked+' bloqueadas · '+s.error+' errores\n'+s.localExact+' rutas exactas en catálogo · '+s.locallyAvailableNotExact+' coincidencias de contexto · '+s.shared+' compartidas';
 const q=$('graph-query').value.toLowerCase().trim(),filter=$('graph-filter').value;
 const shown=g.nodes.filter(n=>(!q||n.path.toLowerCase().includes(q))&&(filter==='all'||filter==='local'&&n.kind==='local'||filter==='shared'&&n.sharedWith.length>0||filter==='problems'&&(n.missing||n.blocked||n.error)));
 const frag=document.createDocumentFragment();
 for(const n of shown.slice(0,100)){
  const li=document.createElement('li');li.dataset.status=n.status;
  const title=document.createElement('strong');title.textContent=n.status==='opened'?'ABIERTA':n.status==='mixed'?'MIXTA':n.status==='missing'?'AUSENTE':n.status==='blocked'?'BLOQUEADA':n.status==='error'?'ERROR':'OBSERVADA';
  const path=document.createElement('span');path.textContent=n.path;
  const info=document.createElement('small');
  const text=[];
  if(n.native)text.push('Android: '+n.native.attempts+' intento(s), último '+(n.native.lastCode??'N/D'));
  if(n.viewer)text.push('Visor: '+n.viewer.attempts+' intento(s), último '+(n.viewer.lastCode??'N/D'));
  for(const c of n.candidates)text.push((c.relation==='exact'?'Ruta exacta':'Coincidencia de contexto (sin redirección)')+': '+c.path);
  if(n.sharedWith.length)text.push('Otros documentos guardados: '+n.sharedWith.join(', '));
  info.textContent=text.join(' · ');
  li.append(title,path,info);frag.append(li);
 }
 if(!shown.length){const li=document.createElement('li');li.textContent='Sin coincidencias.';frag.append(li);}
 if(shown.length>100){const li=document.createElement('li');li.textContent='Mostrando 100 de '+shown.length+'; filtra o exporta el mapa.';frag.append(li);}
 $('graph-list').replaceChildren(frag);reportDirty=true;
}
async function refreshNativeTrace(){
 if(tracePromise)return tracePromise;
 // No external access: endpoint is an in-process Native WebView metadata response.
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3500);
 tracePromise=(async()=>{
  try{
   const r=await nativeFetch(new URL('/app/trace.json',location.origin).href,{cache:'no-store',signal:controller.signal});
   if(!r.ok)throw new Error('Traza no disponible');
   const data=JSON.parse(new TextDecoder().decode(await readBounded(r.body,1024*1024)));
   if(data.schema!==1||!Array.isArray(data.paths)||data.paths.length>512||typeof data.entry!=='string'||typeof data.scope!=='string')throw new Error('Traza inválida');
   if(data.entry===(entry||'')){
    nativeTrace=data;traceState='ready';traceUpdatedAt=new Date().toISOString();
   }else{nativeTrace=null;traceState='waiting';}
  }catch(e){traceState='unavailable';}
  finally{clearTimeout(timer);tracePromise=null;if(!$("layout").classList.contains("expanded")&&$("dependencybox").open)renderDependencyGraph();else reportDirty=true;}
 })();
 return tracePromise;
}
$('graph-filter').addEventListener('change',renderDependencyGraph);
$('graph-query').addEventListener('input',renderDependencyGraph);
$('graph-refresh').onclick=refreshNativeTrace;
$('graph-copy').onclick=async()=>{await refreshNativeTrace();$('graph-report').hidden=false;$('graph-report').value=JSON.stringify(dependencySnapshot(),null,2);$('graph-report').focus();$('graph-report').select();};
$('dependencybox').addEventListener('toggle',()=>{if($('dependencybox').open)void refreshNativeTrace();});
window.addEventListener('DOMContentLoaded',()=>{if(entry)void refreshNativeTrace();});
setInterval(()=>{if(entry&&!document.hidden)void refreshNativeTrace();},3000);
