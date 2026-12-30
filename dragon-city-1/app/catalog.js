'use strict';
// Same-origin native metadata endpoint. It only describes the current SAF selection.
let catalog=[],catalogId='',catalogScope='',catalogPage=0,catalogReady=false,batch=null,batchController=null;
const PAGE_SIZE=30,PROFILE_KEY='flash-workbench-v13-profiles',BATCH_KEY='flash-workbench-v13-batch';
const formatSize=n=>n<0?'tamaño desconocido':n>=1048576?(n/1048576).toFixed(1)+' MiB':Math.round(n/1024)+' KiB';
const kindOf=p=>/\.swf$/i.test(p)?'swf':/\.(png|jpe?g|gif|webp)$/i.test(p)?'image':'data';
function matches(type=true){
 const q=$('catalog-query').value.toLowerCase().trim(), kind=$('catalog-type').value;
 return catalog.filter(x=>(!q||x.path.toLowerCase().includes(q))&&(!type||kind==='all'||kindOf(x.path)===kind));
}
function catalogRender(){
 const files=matches(),pages=Math.max(1,Math.ceil(files.length/PAGE_SIZE));catalogPage=Math.min(catalogPage,pages-1);
 $('catalog-prev').disabled=catalogPage===0;$('catalog-next').disabled=catalogPage>=pages-1;
 $('catalog-page').textContent=(catalogPage+1)+' / '+pages+' · '+files.length;
 $('catalog-total').textContent=catalogReady?'('+catalog.length+')':'';
 const fragment=document.createDocumentFragment();
 for(const item of files.slice(catalogPage*PAGE_SIZE,(catalogPage+1)*PAGE_SIZE)){
  const li=document.createElement('li'),b=document.createElement(item.viewable?'button':'span');
  b.textContent=item.path;
  if(item.viewable){b.type='button';b.onclick=()=>{if(batchController)return;const u=new URL('/app/viewer.html',location.origin);u.searchParams.set('entry',item.path);location.assign(u.href);};}
  const info=document.createElement('small');info.textContent=kindOf(item.path).toUpperCase()+' · '+formatSize(item.size);b.append(info);li.append(b);fragment.append(li);
 }
 if(!files.length){const li=document.createElement('li');li.textContent='Sin coincidencias.';fragment.append(li);}
 $('catalog-list').replaceChildren(fragment);
 $('batch-run').disabled=!!batchController||!catalogReady||!matches().some(x=>kindOf(x.path)==='swf');
}
async function loadCatalog(){
 if(batchController)return;
 $('catalog-refresh').disabled=true;$('catalog-status').textContent='Leyendo índice local…';
 try{
  const r=await nativeFetch(new URL('/app/catalog.json',location.origin).href,{cache:'no-store'});
  if(!r.ok)throw new Error('Índice no disponible ('+r.status+')');
  const b=await readBounded(r.body,8*1024*1024),d=JSON.parse(new TextDecoder().decode(b));
  if(d.schema!==1||!Array.isArray(d.files)||d.files.length>10000||typeof d.selectionId!=='string')throw new Error('Índice no válido');
  const unique=new Set();catalog=[];
  for(const item of d.files){
   if(typeof item.path!=='string'||item.path.length>500||unique.has(item.path)||!Number.isFinite(item.size)||typeof item.viewable!=='boolean')continue;
   try{makePath(item.path);}catch(e){continue;}
   unique.add(item.path);catalog.push(item);
  }
  if(catalogId!==d.selectionId)batch=null;catalogId=d.selectionId;catalogScope=typeof d.scope==='string'?d.scope:d.selectionId;catalogReady=true;catalogPage=0;
  const counts={swf:0,image:0,data:0};for(const i of catalog)counts[kindOf(i.path)]++;
  $('catalog-status').textContent=catalog.length?counts.swf+' SWF · '+counts.image+' imágenes · '+counts.data+' datos':'Abre una carpeta desde la barra de Android.';
  try{const saved=JSON.parse(sessionStorage.getItem(BATCH_KEY)||'null');if(saved?.catalogId===catalogId&&Array.isArray(saved.results))batch=saved;}catch(e){}
 }catch(e){catalog=[];catalogReady=false;catalogId='';catalogScope='';batch=null;$('catalog-status').textContent=safeText(e.message||e);}
 finally{$('catalog-refresh').disabled=false;catalogRender();renderBatch();if(typeof renderDependencyGraph==='function')renderDependencyGraph();}
}
for(const id of ['catalog-query','catalog-type'])$(id).addEventListener(id==='catalog-query'?'input':'change',()=>{catalogPage=0;catalogRender();});
$('catalog-prev').onclick=()=>{catalogPage--;catalogRender();};
$('catalog-next').onclick=()=>{catalogPage++;catalogRender();};
$('catalog-refresh').onclick=loadCatalog;
$('catalog-back').onclick=()=>{if(!batchController)location.assign(new URL('/app/viewer.html',location.origin).href);};
function renderBatch(){
 const results=batch?.results||[],totals={valid:0,invalid:0,unavailable:0,cancelled:0};
 for(const item of results)totals[item.status]=(totals[item.status]||0)+1;
 $('batch-progress').max=batch?.planned||1;$('batch-progress').value=results.length;
 $('batch-summary').textContent=results.length?totals.valid+' válidos · '+totals.invalid+' inválidos · '+totals.unavailable+' no disponibles · '+totals.cancelled+' cancelados':'';
 $('batch-state').textContent=batch?results.length+' / '+batch.planned+' · '+(batch.status==='running'?'En curso':batch.status==='cancelled'?'Cancelado':'Completado'):'Sin lote ejecutado.';
 const frag=document.createDocumentFragment();
 // Most recent results, with errors prioritized on completion. Full list in report.
 const visible=batch?.status==='running'?results.slice(-20):[...results.filter(x=>x.status!=='valid'),...results.filter(x=>x.status==='valid')].slice(0,40);
 for(const item of visible){const li=document.createElement('li');li.dataset.status=item.status;li.textContent=item.status+' · '+item.path;const sub=document.createElement('small');sub.textContent=item.status==='valid'?item.signature+' · '+item.tags+' etiquetas · '+item.elapsedMs+' ms':item.message||'';li.append(sub);frag.append(li);}
 $('batch-list').replaceChildren(frag);
 $('batch-copy').disabled=!results.length||!!batchController;
 $('batch-stop').disabled=!batchController;
}
$('batch-run').onclick=async()=>{
 if(batchController||!catalogReady)return;
 const all=matches().filter(x=>kindOf(x.path)==='swf');
 const offset=Math.max(0,Math.min(all.length,Math.floor(Number($('batch-start').value)||1)-1));
 const limit=Math.min(2000,Math.max(1,Number($('batch-limit').value)||100)),files=all.slice(offset,offset+limit);
 if(!files.length){$('batch-state').textContent='No hay SWF en ese intervalo.';return;}
 const controller=new AbortController();batchController=controller;
 batch={version:'0.17.0',catalogId,createdAt:new Date().toISOString(),offset:offset+1,matched:all.length,planned:files.length,status:'running',results:[],note:'Inspección estructural; no acredita ejecución ni compatibilidad completa.'};
 $('batch-report').hidden=true;catalogRender();renderBatch();$('catalog-refresh').disabled=true;
 $('catalog-back').disabled=true;
 try{
  for(const file of files){
   if(controller.signal.aborted)break;
   let result;
   if(file.size>STRUCT_LIMIT+17)result={status:'unavailable',message:'Tamaño superior al límite de inspección'};
   else result=await inspectLocal(makePath(file.path),controller.signal);
   batch.results.push({path:file.path,...result});
   if(batch.results.length%5===0||result.status!=='valid'||batch.results.length===files.length)renderBatch();
  }
 }finally{
  batch.status=controller.signal.aborted?'cancelled':'complete';batchController=null;
  try{const json=JSON.stringify(batch);if(json.length<=2_000_000)sessionStorage.setItem(BATCH_KEY,json);else sessionStorage.removeItem(BATCH_KEY);}catch(e){}
  $('catalog-refresh').disabled=false;$('catalog-back').disabled=false;catalogRender();renderBatch();
 }
};
$('batch-stop').onclick=()=>batchController?.abort();
$('batch-copy').onclick=()=>{$('batch-report').hidden=false;$('batch-report').value=JSON.stringify(batch,null,2);$('batch-report').focus();$('batch-report').select();};
function profiles(){
 try{const p=JSON.parse(localStorage.getItem(PROFILE_KEY)||'[]');return Array.isArray(p)?p.filter(x=>x&&typeof x.name==='string'&&['automatic','file','root'].includes(x.base)&&['isolated','file','root'].includes(x.document)).slice(0,12):[];}catch(e){return [];}
}
function profileRender(selected=''){
 const sel=$('profile-list'),option=(text,value)=>{const o=document.createElement('option');o.textContent=text;o.value=value;return o;};
 sel.replaceChildren(option('Elegir perfil',''));
 for(const p of profiles())sel.append(option(p.name,p.name));
 sel.value=selected;$('profile-delete').disabled=!sel.value;
}
$('profile-save').onclick=()=>{
 const name=$('profile-name').value.trim().slice(0,60);
 if(!name){$('profile-status').textContent='Escribe un nombre.';return;}
 const list=profiles().filter(x=>x.name!==name);list.unshift({name,base:$('basemode').value,document:$('docmode').value});
 try{localStorage.setItem(PROFILE_KEY,JSON.stringify(list.slice(0,12)));profileRender(name);$('profile-status').textContent='Perfil guardado.';}
 catch(e){$('profile-status').textContent='No se pudo guardar el perfil.';}
};
$('profile-list').onchange=()=>{const p=profiles().find(x=>x.name===$('profile-list').value);$('profile-delete').disabled=!p;if(!p)return;$('profile-name').value=p.name;$('basemode').value=p.base;$('docmode').value=p.document;$('profile-status').textContent='Perfil seleccionado; pulsa Aplicar y recargar.';};
$('profile-delete').onclick=()=>{try{localStorage.setItem(PROFILE_KEY,JSON.stringify(profiles().filter(x=>x.name!==$('profile-list').value)));profileRender();$('profile-status').textContent='Perfil eliminado.';}catch(e){$('profile-status').textContent='No se pudo borrar.';}};
function exportWorkbench(){
 // Only metadata and report records, never user file bytes or SAF URIs.
 return JSON.stringify({version:'0.17.0',generatedAt:new Date().toISOString(),catalog:{count:catalog.length,swf:catalog.filter(x=>kindOf(x.path)==='swf').length},current:makeReport(),batch,history:readHistory(),profiles:profiles(),note:'Informes locales. No incluye archivos ni recursos. Los mensajes diagnósticos pueden contener valores de la aplicación; revisa antes de compartir.'},null,2);
}
window.exportWorkbench=exportWorkbench;
window.addEventListener('DOMContentLoaded',()=>{
 const active=new URLSearchParams(location.search).has('entry');$('catalog-back').hidden=!active;$('catalogbox').open=!active;
 profileRender();void loadCatalog();
});
