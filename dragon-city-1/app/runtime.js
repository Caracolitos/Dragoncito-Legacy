'use strict';
(() => {
// Diagnostic observers only: no changes to SWF bytes, services, or network policy.
const RUNTIME_PREFS='flash-local-runtime-settings';
const runtimeDefaults={engine:'nightly',fonts:'builtin',renderer:'auto',quality:'auto',logLevel:'warn',trace:true};
const runtimeLimits={engine:['stable','nightly'],fonts:['builtin','local'],renderer:['auto','wgpu-webgl','webgl','canvas'],quality:['auto','low','medium','high'],logLevel:['error','warn','info','debug']};
function validateRuntimeSettings(raw={}){
 const out={...runtimeDefaults};
 for(const k of Object.keys(runtimeLimits))if(runtimeLimits[k].includes(raw?.[k]))out[k]=raw[k];
 if(typeof raw?.trace==='boolean')out.trace=raw.trace;
 return out;
}
function getRuntimeSettings(){try{return validateRuntimeSettings(JSON.parse(localStorage.getItem(RUNTIME_PREFS)||'{}'));}catch(e){return {...runtimeDefaults};}}
const runtimeSettings=getRuntimeSettings();
const runtimeLoadOptions=()=>({logLevel:runtimeSettings.logLevel,...(runtimeSettings.fonts==='local'?{fontSources:[new URL('/app/fonts/local-fonts.swf',location.origin).href],defaultFonts:{sans:['Local Sans'],serif:['Local Serif'],typewriter:['Local Mono']}}:{}),...(runtimeSettings.renderer==='auto'?{}:{preferredRenderer:runtimeSettings.renderer}),...(runtimeSettings.quality==='auto'?{}:{quality:runtimeSettings.quality})});
function sanitizeDiagnostic(value){
 let s=String(value??'');
 if(s.length>8192)return '[mensaje extenso omitido]';
 return s.replace(/[\x00-\x1f\x7f]/g,' ')
  .replace(/(?:content|file|data|blob):\/?\/?[^\s"'<>]+/gi,'[URI privada]')
  .replace(/https?:\/\/[^\s"'<>]+/gi,u=>{try{const p=new URL(u);return p.origin+(p.hostname==='appassets.androidplatform.net'?p.pathname:'');}catch(e){return '[URL]';}})
  .replace(/(["']?(?:access[_-]?token|refresh[_-]?token|token|password|passwd|secret|cookie|authorization|session[_-]?id|api[_-]?key)["']?\s*[:=]\s*)(?:Bearer\s+)?(?:"[^"]*"|'[^']*'|[^\s,;}]+)/gi,'$1[omitido]')
  .replace(/\bBearer\s+[^\s,;}]+/gi,'Bearer [omitido]')
  .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,'[correo]')
  .replace(/[A-Za-z0-9_+/=-]{64,}/g,'[cadena extensa]').slice(0,300);
}
function classifyRuntime(level,text,source){
 const s=String(text);
 if(/\b(?:script (?:execution )?(?:timed out|timeout)|execution time limit|script timeout|script has exceeded)\b/i.test(s))return 'timeout';
 if(/\b(?:not implemented|unimplemented|unsupported|not supported|stubbed|stub implementation|encountered stub|unknown tag code)\b/i.test(s))return 'unsupported';
 if(/\b(?:AVM[12]|ActionScript)\b.*\b(?:error|exception|failed)\b|\b(?:TypeError|ReferenceError|VerifyError|ArgumentError|SecurityError|RangeError|Error)\s*:?\s*#\d{3,5}\b/i.test(s))return 'avm-error';
 if(/\b(?:WebGL|WebGPU|renderer|GPU context|context lost|canvas)\b/i.test(s))return 'renderer';
 if(/\b(?:CORS|CSP|Content Security Policy|networking|blocked|bloquead[oa]|cross-origin)\b/i.test(s))return 'network-policy';
 if(/\b(?:URLLoader|FetchError|error during.*load)\b/i.test(s))return 'load-error';
 if(/\b(?:unknown device font|font source|device font)\b/i.test(s))return 'font';
 if(/\b(?:Flash\s*Player Debug|debug player)\b/i.test(s))return 'debug-player';
 return source==='as-trace'?'trace':level==='error'?'other-error':'other';
}
function effectiveLevel(raw,text){const m=String(text).match(/^%c(ERROR|WARN|INFO|DEBUG|TRACE)%c/i);if(!m)return raw;return {ERROR:'error',WARN:'warning',INFO:'info',DEBUG:'debug',TRACE:'trace'}[m[1].toUpperCase()]||raw;}
const runtimeRows=new Map();let runtimeDropped=0,runtimeTotal=0,runtimeNative=null,runtimeLastPoll=null,runtimePollError=false,runtimePending=null;
let runtimeTraceState=runtimeSettings.trace?'pending':'disabled',traceAttachedMs=null;
const runtimeLabels={'timeout':'Límite de ejecución','unsupported':'API o función no compatible','avm-error':'Error AVM / ActionScript','renderer':'Renderizador','network-policy':'Política de red','debug-player':'Expectativa de depuración','trace':'Traza ActionScript','load-error':'Error de carga','font':'Fuente de dispositivo','other-error':'Otro error','other':'Otros mensajes'};
function recordRuntime(source,level,message){
 const text=sanitizeDiagnostic(message);
 if(!text)return;
 runtimeTotal++;
 const category=classifyRuntime(level,text,source),key=source+'\n'+level+'\n'+text;
 const prev=runtimeRows.get(key),t=nowMs();
 if(prev){prev.count++;prev.lastMs=t;}
 else if(runtimeRows.size<120)runtimeRows.set(key,{channel:source,level,category,message:text,count:1,firstMs:t,lastMs:t});
 else runtimeDropped++;
 reportDirty=true;
}
function attachRuntimeTrace(){
 if(!runtimeSettings.trace||runtimeTraceState==='attached')return;
 try{
  // The pinned API's setter forwards only to a live instance; run after load resolves.
  if(api&&'traceObserver' in api){api.traceObserver=message=>recordRuntime('as-trace','info',message);runtimeTraceState='attached';traceAttachedMs=nowMs();}
  else runtimeTraceState='unavailable';
 }catch(e){runtimeTraceState='failed';recordRuntime('viewer','warning','No se pudo conectar el observador de trazas');}
 reportDirty=true;
}
async function refreshRuntime(){
 if(runtimePending)return runtimePending;
 runtimePending=(async()=>{
  try{
   const r=await nativeFetch(new URL('/app/runtime.json',location.origin).href,{cache:'no-store',signal:AbortSignal.timeout?AbortSignal.timeout(4000):undefined});
   if(!r.ok)throw new Error('No disponible');
   const d=await r.json();
   if(d.schema!==1||d.entry!==(entry||'')||!Array.isArray(d.rows))throw new Error('Sesión no coincide');
   if(runtimeNative&&runtimeNative.sessionId!==d.sessionId)runtimeNative=null;
   runtimeNative={sessionId:String(d.sessionId||''),ageMs:Number(d.ageMs)||0,total:Number(d.total)||0,dropped:Number(d.dropped)||0,
    rows:d.rows.slice(0,160).map(row=>{const message=sanitizeDiagnostic(row.message),level=effectiveLevel(String(row.level||'log'),message);return {channel:'webview-console',level,category:classifyRuntime(level,message,'webview-console'),message,source:sanitizeDiagnostic(row.source),line:Number(row.line)||0,count:Number(row.count)||0,firstMs:Number(row.firstMs)||0,lastMs:Number(row.lastMs)||0};})};
   runtimeLastPoll=nowMs();runtimePollError=false;
  }catch(e){runtimePollError=true;}
  finally{reportDirty=true;if($('runtimebox').open)renderRuntime();}
 })();
 try{await runtimePending;}finally{runtimePending=null;}
}
function runtimeSnapshot(){
 const rows=[...(runtimeNative?.rows||[]),...Array.from(runtimeRows.values())],summary={};
 for(const r of rows){if(!summary[r.category])summary[r.category]={unique:0,occurrences:0};summary[r.category].unique++;summary[r.category].occurrences+=r.count;}
 const lastRead=events.filter(e=>['ok','missing','blocked','error'].includes(e.kind)&&e.path).at(-1)?.ms??null;
 let playing=null;try{if(api)playing=!!api.isPlaying;}catch(e){}
 const backend=(runtimeNative?.rows||[]).map(r=>r.message.match(/Used renderer:\s*([a-z0-9-]+)/i)?.[1]).find(Boolean)||null;
 return {settings:{...runtimeSettings},engine:window.FlashLabEngine?.snapshot()??null,actualRenderer:backend,trace:{status:runtimeTraceState,attachedMs:traceAttachedMs,note:'Se conecta después de crear la instancia; puede omitir trazas tempranas.'},
  native:{status:runtimePollError?'unavailable':runtimeNative?'observed':'pending',sessionId:runtimeNative?.sessionId??null,ageMs:runtimeNative?.ageMs??null,lastPollViewerMs:runtimeLastPoll,snapshotStalenessMs:runtimeLastPoll===null?null:nowMs()-runtimeLastPoll,total:runtimeNative?.total??null,dropped:runtimeNative?.dropped??null},
  browser:{total:runtimeTotal,dropped:runtimeDropped},summary,rows,launch:{elapsedMs:nowMs(),loadedData,playing,lastRequestViewerMs:lastRead,msSinceLastRequest:lastRead===null?null:nowMs()-lastRead,milestones:{...milestones}},
  note:'Clasificación por patrones, no diagnóstico causal. Relojes nativo y del visor independientes. Sin actividad de solicitud no significa bloqueo. El renderizador es una preferencia, no confirmación del backend. Los mensajes pueden contener datos de la aplicación: revisar antes de compartir.'};
}
function renderRuntime(){
 const d=runtimeSnapshot(),n=d.native;
 $('runtime-state').textContent='Motor: '+(d.engine?.packageVersion||'pendiente')+' · '+(d.engine?.phase||'pendiente')+'\nRenderizador: '+(d.actualRenderer||'sin confirmar')+'\nConsola: '+(n.status==='observed'?'disponible':n.status==='pending'?'pendiente':'no disponible')+' · '+(n.total??0)+' mensajes\nTrazas AS: '+runtimeTraceState+' · '+d.browser.total+' observaciones del visor\n'+(loadedData?'loadeddata recibido':'loadeddata pendiente')+' · '+(d.launch.playing===null?'sin estado de reproducción':d.launch.playing?'motor en reproducción':'motor pausado/inactivo')+'\n'+(d.launch.msSinceLastRequest===null?'Sin solicitudes registradas en JS':Math.round(d.launch.msSinceLastRequest/1000)+' s desde última solicitud JS')+(n.dropped||d.browser.dropped?'\nHay mensajes no conservados por límite.':'');
 const list=$('runtime-list'),filter=$('runtime-filter').value;
 const rows=d.rows.filter(r=>filter==='all'||filter==='issues'&&(r.level==='error'||r.level==='warning'||r.category==='unsupported'||r.category==='avm-error'||r.category==='timeout')||filter==='as-trace'&&r.channel==='as-trace'||r.category===filter);
 const frag=document.createDocumentFragment();
 for(const r of rows.slice(0,120)){
  const el=document.createElement('li'),label=document.createElement('strong'),msg=document.createElement('span'),small=document.createElement('small');
  label.textContent=r.level.toUpperCase()+' · '+(runtimeLabels[r.category]||r.category)+' · ×'+r.count;
  msg.textContent=r.message;small.textContent=r.channel+' · '+r.firstMs+'–'+r.lastMs+' ms'+(r.source?' · '+r.source+':'+r.line:'');
  el.dataset.level=r.level;el.append(label,msg,small);frag.append(el);
 }
 if(!rows.length){const el=document.createElement('li');el.textContent='Sin mensajes para este filtro.';frag.append(el);}
 if(rows.length>120){const el=document.createElement('li');el.textContent='Mostrando 120 de '+rows.length+'; el informe contiene el resto.';frag.append(el);}
 list.replaceChildren(frag);
}
for(const k of ['engine','fonts','renderer','quality','logLevel'])$('runtime-'+k).value=runtimeSettings[k];
$('runtime-trace').checked=runtimeSettings.trace;
$('runtime-apply').onclick=()=>{
 const next=validateRuntimeSettings({engine:$('runtime-engine').value,fonts:$('runtime-fonts').value,renderer:$('runtime-renderer').value,quality:$('runtime-quality').value,logLevel:$('runtime-logLevel').value,trace:$('runtime-trace').checked});
 try{localStorage.setItem(RUNTIME_PREFS,JSON.stringify(next));location.reload();}catch(e){$('runtime-state').textContent='No se pudo guardar la configuración.';}
};
$('runtime-reset').onclick=()=>{try{localStorage.removeItem(RUNTIME_PREFS);location.reload();}catch(e){$('runtime-state').textContent='No se pudo restablecer.';}};
$('runtime-refresh').onclick=()=>refreshRuntime();
$('runtime-filter').onchange=renderRuntime;
$('runtimebox').addEventListener('toggle',()=>{if($('runtimebox').open){renderRuntime();void refreshRuntime();}});
window.addEventListener('DOMContentLoaded',()=>{void refreshRuntime();});
setInterval(()=>{if(!document.hidden)void refreshRuntime();},3000);

window.FlashLabRuntime=Object.freeze({snapshot:runtimeSnapshot,refresh:refreshRuntime,record:recordRuntime,attachTrace:attachRuntimeTrace,loadOptions:runtimeLoadOptions,validateSettings:validateRuntimeSettings,classify:classifyRuntime,sanitize:sanitizeDiagnostic,settings:()=>({...runtimeSettings}),effectiveLevel});
})();
