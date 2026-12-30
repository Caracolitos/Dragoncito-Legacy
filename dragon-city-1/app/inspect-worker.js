'use strict';
importScripts('/app/swf-inspector.js');
self.onmessage=async e=>{
 const t=performance.now();
 try{const result=await inspectBytes(new Uint8Array(e.data));self.postMessage({...result,ms:Math.round(performance.now()-t)});}
 catch(err){self.postMessage({status:'invalid',message:String(err.message||err).slice(0,200)});}
};
