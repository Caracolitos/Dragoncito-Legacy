'use strict';
class LegacySession {
 constructor(catalog,options,update){
  this.files=new Set(catalog.map(v=>v.path));this.update=update;
  const roots=[...this.files].filter(p=>/^(?:.*\/)?flash\/DCLoader\.swf$/.test(p)).sort((a,b)=>a.length-b.length);
  const path=roots.find(p=>{
   const base=p.slice(0,-'flash/DCLoader.swf'.length);
   return ['flash/'+options.swf,'assets/fonts/en_ArialRoundedBold.swf','web/srv/get_game_config.json','web/srv/get_player_info.json'].every(k=>this.files.has(base+k))&&['es','en'].some(lang=>this.files.has(base+'assets/locale/'+lang+'.mo'));
  })||roots[0];
  if(!path)throw new Error('Elige la carpeta que reúne los archivos SWF y los demás recursos. Si solo ves archivos SWF, selecciona la carpeta superior.');
  this.prefix=path.slice(0,-'flash/DCLoader.swf'.length);this.paths=new Map();
  for(const f of this.files)if(f.startsWith(this.prefix)){
   const key=f.slice(this.prefix.length).toLowerCase();
   this.paths.set(key,this.paths.has(key)?null:f);
  }
  this.opts={...options,root:'/local/'+this.prefix.split('/').map(encodeURIComponent).join('/'),data:[]};
  for(const f of ['get_game_config.json','get_game_config_es.json','get_player_info.json','get_player_info_1.2.0.json','get_pvp_isle.json','pvp_players_info.json'])
    if(this.files.has(this.prefix+'web/srv/'+f))this.opts.data.push(f);
  for(const f of ['flash/'+options.swf,'web/srv/get_game_config.json','web/srv/get_player_info.json'])if(!this.files.has(this.prefix+f))throw new Error('Faltan archivos esenciales. Selecciona la carpeta completa del juego.');
  if(!this.files.has(this.prefix+'assets/locale/'+options.lang+'.mo'))this.opts.lang='en';
  this.nativeFetch=window.fetch.bind(window);this.index=0;this.pending=new Map();this.readCount=0;this.missing=new Set();this.lastWrite=0;this.lastAction=0;this.failure=null;this.actions=0;
 }
 call(task,arg){
  return new Promise((resolve,reject)=>{
   if(!this.worker)return reject(new Error('Partida cerrada'));
   const id=++this.index;this.pending.set(id,{resolve,reject,path:arg?.path});
   this.worker.postMessage({id,task,arg});
  });
 }
 async open(){
  this.worker=new Worker('/app/legacy/worker.js');
  this.worker.onmessage=({data})=>{
   const req=this.pending.get(data.id);if(!req)return;this.pending.delete(data.id);
   if(!data.ok){this.failure=data.error;req.reject(new Error(data.error));this.onError?.(data.error);return;}
   if(data.recovered)this.recovered=true;
   this.revision=data.revision;
   if(data.warning){this.warning=data.warning;this.onWarning?.(data.warning);}
   if(data.saved){
    this.lastWrite=Date.now();
    if(req.path?.endsWith('/packet.php'))this.lastAction=this.lastWrite;
   }this.update?.(data.stats,data.saved);req.resolve(data.response);
  };
  this.worker.onerror=e=>{this.close();console.error('Inicialización de partida',e.message);};
  await this.call('boot',this.opts);delete this.opts.importText;
 }
 close(){
  this.worker?.terminate();this.worker=null;
  for(const p of this.pending.values())p.reject(new Error('No se pudo iniciar el módulo local'));this.pending.clear();
 }
 resource(path){return new URL(this.opts.root+path,location.origin).href;}
 async dispatch(path,method,query,body){
  const [status,mime,content]=await this.call('request',{path,method,query,body});
  if(path.endsWith('packet.php')&&status===200)this.actions++;console.info('LOCAL',path,status,content.length);return new Response(content,{status,headers:{'Content-Type':mime+'; charset=utf-8'}});
 }
 async route(input,init){
  const url=new URL(input instanceof Request?input.url:String(input),document.baseURI);
  const method=String(init?.method||input.method||'GET').toUpperCase();
  if(!['GET','POST'].includes(method)||url.username||url.password||!['http:','https:'].includes(url.protocol))throw new Error('Solo lecturas y acciones locales.');
  const local=url.origin===location.origin;
  if(local&&method==='GET'&&/^\/app\/(?:ruffle(?:-next)?|fonts)\//.test(url.pathname))return this.nativeFetch(url.href);
  let path=decodeURIComponent(url.pathname);
  if(/[\\\x00-\x1f]/.test(path)||path.split('/').some(p=>p==='..'||p==='.'))throw new Error('Ruta no válida');
  if(local&&path.startsWith('/local/'+this.prefix))path='/'+path.slice(7+this.prefix.length);
  if((local||url.hostname==='static.socialpointgames.com')&&/^\/static\/dragoncity\/(?:srv\/[\w.]+|deity_world\/track\/(?:watch-tutorial|open))$/.test(path)){
   let body='';
   if(method==='POST'){
    body=input instanceof Request&&!init?.body?await input.clone().text():await new Response(init?.body||'').text();
    if(body.length>2000000)throw new Error('Datos de partida excesivos');
   }
   return this.dispatch(path,method,url.search.slice(1),body);
  }
  if(!local){
   if(!['sp-translations.socialpointgames.com','graph.facebook.com','static.socialpointgames.com'].includes(url.hostname))throw new Error('Acceso externo desactivado');
   if(url.hostname!=='static.socialpointgames.com')path='/domains/'+url.hostname+path;
  }
  if(method!=='GET')throw new Error('Acción local no disponible');
  const rel=path.replace(/^\/(?:static\/dragoncity\/)?/,'');
  if(!/^(?:flash|assets|domains)\//.test(rel))throw new Error('Recurso fuera de la carpeta de juego');
  const target=this.files.has(this.prefix+rel)?this.prefix+rel:this.paths.get(rel.toLowerCase());
  if(!target){if(this.missing.size<80&&!this.missing.has(rel))console.warn('Falta',rel);if(this.missing.size<80)this.missing.add(rel);return new Response('Ausente',{status:404});}
  this.readCount++;
  this.onRead?.(this.readCount);
  if(this.opts.audio&&/^assets\/sounds\/[^/]+\.mp3$/i.test(rel)){
   const song=/\/(?:MAIN\d+|dc_deus_Island_music|SongColisseum_\d+)\.mp3$/i.test(rel);
   if(!this.opts.audio[song?'music':'fx'])return quietClip(song);
  }
  const r=await this.nativeFetch(new URL('/local/'+target.split('/').map(encodeURIComponent).join('/'),location.origin).href);
  return r;
 }
}

// Synthetic silence. An empty or missing file triggers an ActionScript I/O error.
function quietClip(song){
 const chunk=Uint8Array.from(atob('//sQxAADwAABpAAAACAAADSAAAAETEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+xLEKYPAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+xDEU4PAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVQ=='),c=>c.charCodeAt(0));
 const buf=new Uint8Array(chunk.length*(song?420:3));
 for(let i=0;i<buf.length;i+=chunk.length)buf.set(chunk,i);
 return new Response(buf,{headers:{'Content-Type':'audio/mpeg'}});
}
