'use strict';
const prefKey='legacy-options-v1';
const prefs={pinch:true,sensitivity:1,music:true,fx:true,full:true,volume:85,quality:'medium',reduced:false};
let launchRoot=null,controls=null,previewNonce=0;
try{
 const saved=JSON.parse(localStorage.getItem(prefKey)||'{}');
 for(const k of Object.keys(prefs))if(typeof saved[k]===typeof prefs[k])prefs[k]=saved[k];
 if(![0.7,1,1.45].includes(prefs.sensitivity))prefs.sensitivity=1;
 if(!['low','medium','high'].includes(prefs.quality))prefs.quality='medium';
 prefs.volume=Math.min(100,Math.max(0,prefs.volume));
}catch{}
const iconPaths={
 gear:'M9 4l1-2h4l1 2 2 1 2-1 2 3-1 2 1 2h1v3l-2 1-1 2 1 2-3 2-2-1-1 2h-4l-1-2-2-1-2 1-2-3 1-2-1-2H2v-3l2-1 1-2-1-2 3-2 2 1ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
 book:'M12 6C8 3 5 4 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-3 0-6-1-10 2v15M5 9l4 1M5 13l4 1',
 isle:'M2 19q3 2 6 0 4 2 8 0 3 2 6 0M4 16q7-5 16 0H4Zm6-3q4-5 1-9m0 1Q6 3 3 9q2-2 7-1m1-3q5-5 9 1-5-1-7 1m0 0q4-1 5 5l-5-3',
 cup:'M7 3h10v5c0 5-3 7-5 7s-5-2-5-7V3Zm0 2H2c0 6 3 7 6 7m9-7h5q0 7-6 7m-4 3v4m-5 2h10M9 19h6',
 bolt:'M14 2 4 14h7l-1 8 10-13h-7l1-7Z',
 market:'M3 10l2-7h14l2 7q-2 4-5 1-4 3-8 0-3 3-5-1Zm1 3v8h16v-8M9 21v-6h6v6M10 3l-2 8m6-8 2 8',
 tools:'M14 9a6 6 0 0 1 7-7l-4 4 2 2 3-3q1 7-6 7L6 22l-4-4L12 8ZM3 2l4 2 4 5-2 2-5-4L3 2Zm13 12 5 5-2 2-5-5',
 folder:'M2 7V4h7l2 3h10v3M2 7v13h17l3-10H5l-3 9',
 check:'M3 12l6 6L21 5',
 play:'M6 3l14 9-14 9V3Z',plus:'M12 3v18M3 12h18'
};
for(const b of document.querySelectorAll('[data-icon]')){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
 const path=document.createElementNS(svg.namespaceURI,'path');
 path.setAttribute('d',iconPaths[b.dataset.icon]);svg.append(path);b.prepend(svg);
}
function savePrefs(){
 document.documentElement.classList.toggle('still',prefs.reduced);
 try{localStorage.setItem(prefKey,JSON.stringify(prefs));}catch{notice('No se pudieron guardar las preferencias.');}
}
function info1(){
 const count=catalog.filter(v=>v.path.startsWith(launchRoot?.prefix||'')&&/\.swf$/i.test(v.path)).length;
 el('infoFiles').textContent=qty(count)+' archivos SWF detectados.';
 el('infoSaves').textContent=book.list.length+' de 12 perfiles guardados.';
 el('create1').disabled=book.list.length>=12;
}
function prefTab(id){
 for(const s of document.querySelectorAll('[data-pref]'))s.hidden=s.dataset.pref!==id;
 for(const b of el('prefTabs').children)b.setAttribute('aria-pressed',b.id==='pref-'+id);
 el('prefContent').scrollTop=0;
}
for(const [key,title] of Object.entries({game:'Juego',av:'Audio y vídeo',files:'Recursos',saves:'Partidas',about:'Información'}))
 el('prefTabs').append(action(title,()=>prefTab(key),'tab23','pref-'+key));
el('settings').onclick=()=>{info1();prefTab('game');el('options1').showModal();};
el('closeOptions').onclick=()=>el('options1').close();
el('openSaves').onclick=()=>{el('options1').close();start('saves');};
el('create1').onclick=()=>{el('options1').close();renderProfiles(true);};
for(const [key,id] of Object.entries({pinch:'pinch1',sensitivity:'speed1',quality:'quality1',volume:'volume1',full:'full1',music:'music1',fx:'fx1',reduced:'reduced1'})){
 const input=el(id),attr=input.type==='checkbox'?'checked':'value';
 input[attr]=prefs[key];
 input.onchange=()=>{
  prefs[key]=typeof prefs[key]==='number'?Number(input.value):input[attr];
  savePrefs();el('speed1').disabled=!prefs.pinch;
  if(key==='full'&&/;\s*wv\)/.test(navigator.userAgent))location.assign('/app/legacy/screen/'+(prefs.full?'on':'off'));
 };
}
el('speed1').disabled=!prefs.pinch;
document.documentElement.classList.toggle('still',prefs.reduced);
el('lang').onchange=()=>{book.lang=el('lang').value;keepBook(book);};
el('verify1').onclick=async()=>{
 const b=el('verify1'),out=el('infoFiles');
 b.disabled=true;
 try{
  const r=launchRoot;
  const needed=['flash/DCLoader.swf','flash/'+version,'assets/fonts/en_ArialRoundedBold.swf','web/srv/get_game_config.json','web/srv/get_player_info.json','assets/locale/'+el('lang').value+'.mo'];
  for(const [i,name] of needed.entries()){
   out.textContent='Verificando archivos esenciales · '+(i+1)+' / '+needed.length;
   const resp=await r.nativeFetch(r.resource(name),{cache:'no-store'});
   if(!resp.ok)throw Error();
   if(name.endsWith('.json')){if(!(await resp.json()))throw Error();}
   else{
    const data=new Uint8Array(await resp.arrayBuffer());
    if(data.length<8||(name.endsWith('.swf')&&!/^[CFZ]WS$/.test(String.fromCharCode(...data.slice(0,3)))))throw Error();
   }
  }
  out.textContent='Archivos esenciales verificados. Hay '+qty(catalog.length)+' archivos en la carpeta.';
 }catch{out.textContent='Faltan recursos o no se pueden leer. Vuelve a elegir la carpeta del juego.';}
 finally{b.disabled=false;}
};
function profilePreview(){
 const id=el('profile').value,n=++previewNonce;
 el('levelChip').hidden=true;
 const img=el('avatar');img.src='/app/legacy/emblem.png';
 if(!id||el('profile').hidden||!launchRoot)return;
 // This small, read-only lookup avoids starting a second copy of the Python runtime.
 const r=indexedDB.open('flash-lab-save-v1-'+id);
 r.onupgradeneeded=()=>r.transaction.abort();
 r.onsuccess=()=>{
  const db=r.result;
  try{
   const req=db.transaction('files').objectStore('files').get(id+'.json');
   req.onsuccess=()=>{
    if(n!==previewNonce)return;
    try{
     const p=JSON.parse(new TextDecoder().decode(req.result)),level=p.playerInfo.level;
     if(!Number.isInteger(level)||level<1)return;
     el('levelChip').textContent='Nv. '+level;el('levelChip').hidden=false;
     const dragon=p.map?.dragons?.[0],age=dragon?.xp>=24?3:dragon?.xp>=12?2:1;
     const key=dragon&&[...launchRoot.paths.keys()].find(k=>k.startsWith('assets/thumbs/'+dragon.type+'_')&&k.endsWith('_'+age+'.jpg'));
     if(key){img.onerror=()=>{img.onerror=null;img.src='/app/legacy/emblem.png';};img.src=launchRoot.resource(launchRoot.paths.get(key).slice(launchRoot.prefix.length));}
    }catch{}
   };
  }finally{db.close();}
 };
}
window.indexProgress=count=>{
 el('message').textContent='Buscando archivos del juego · '+qty(count);
};
window.sleepLegacy=()=>{
 controls?.reset();
 if(mode==='admin'){
  if(el('confirmBox').open)el('confirmBox').close('cancel');
  if(session?.worker)session.call('adminSwitch',false).then(()=>{feedback();adminLock();}).catch(()=>{});
 }
 if(mode==='play')pause();
};
init();
