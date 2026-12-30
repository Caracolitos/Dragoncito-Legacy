'use strict';
(() => {
 const variants=Object.freeze({
  stable:Object.freeze({id:'stable',version:'0.8.0',dir:'/app/ruffle/'}),
  nightly:Object.freeze({id:'nightly',version:'0.9.0-nightly.2026.12.29',dir:'/app/ruffle-next/'})
 });
 let selected=null, phase='not-started', pending=null;
 function select(value){return variants[value]||variants.stable;}
 function chosen(){return select(window.FlashLabRuntime?.settings()?.engine);}
 function load(){
  if(pending)return pending;
  selected=chosen();phase='loading';
  // Set the public path before the selected bundle initializes. All resources are offline APK assets.
  window.RufflePlayer=window.RufflePlayer||{};
  window.RufflePlayer.config={...window.RufflePlayer.config,publicPath:new URL(selected.dir,location.origin).href,allowScriptAccess:false,allowNetworking:'internal',openUrlMode:'deny',autoplay:'on',splashScreen:false};
  pending=new Promise((resolve,reject)=>{
   const script=document.createElement('script');script.src=new URL(selected.dir+'ruffle.js',location.origin).href;
   let finished=false;
   const finish=(ok,message)=>{
    if(finished)return;finished=true;clearTimeout(timeout);
    if(ok){phase='ready';resolve(selected);}
    else{phase='failed';reject(new Error(message+' · Elige el otro motor en Ejecución y compatibilidad.'));}
   };
   const timeout=setTimeout(()=>finish(false,'El motor no respondió a tiempo'),25000);
   script.onload=()=>finish(typeof window.RufflePlayer?.newest==='function','No se encontró la API de Ruffle');
   script.onerror=()=>finish(false,'No se pudo cargar el motor local');
   document.head.append(script);
  });
  return pending;
 }
 function snapshot(){const v=selected||chosen();return {requested:v.id,packageVersion:v.version,phase,assetDirectory:v.dir};}
 window.FlashLabEngine=Object.freeze({select,load,snapshot});
})();
