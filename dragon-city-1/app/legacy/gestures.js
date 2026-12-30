'use strict';
// Send gestures to the SWF camera. The WebView and the HUD keep their native size.
function islandControls(player,settings){
 const touches=new Map(),synthetic=new WeakSet(),controller=new AbortController();
 let origin=null,drag=false,multi=false,distance=0,remainder=0,canvas=null,raf=0,when=0,focus=null;
 const stride=Math.log(1.145)/settings.sensitivity;
 const record=(e)=>({x:e.clientX,y:e.clientY,id:e.pointerId});
 const span=()=>{const [p,q]=touches.values();focus={x:(p.x+q.x)/2,y:(p.y+q.y)/2,id:p.id};return Math.max(1,Math.hypot(p.x-q.x,p.y-q.y));};
 function send(type,pt,held=false,sign=0){
  if(!canvas?.isConnected)return;
  const init={clientX:pt.x,clientY:pt.y,button:type==='pointermove'?-1:0,buttons:held?1:0,bubbles:true,cancelable:true,composed:true,view:window};
  const event=type==='wheel'?new WheelEvent(type,{...init,deltaMode:1,deltaY:sign*3}):
    new PointerEvent(type,{...init,pointerId:pt.id,isPrimary:true,pointerType:'mouse',pressure:held?0.5:0});
  synthetic.add(event);canvas.dispatchEvent(event);
 }
 function wheel(now){
  raf=0;
  if(!multi||!focus||touches.size!==2||Math.abs(remainder)<stride)return;
  if(now-when>=55){
   const dir=Math.sign(remainder);
   send('pointermove',focus);send('wheel',focus,false,-dir);
   remainder-=dir*stride;when=now;
  }
  if(Math.abs(remainder)>=stride)raf=requestAnimationFrame(wheel);
 }
 function stopDrag(){
  if(drag&&origin){
   const outside={x:-20,y:-20,id:origin.id};
   send('pointermove',outside,true);send('pointerup',outside);
  }
  drag=false;origin=null;
 }
 function reset(){
  stopDrag();touches.clear();multi=false;focus=null;distance=0;remainder=0;
  cancelAnimationFrame(raf);raf=0;
 }
 function onPointer(e){
  if(e.pointerType!=='touch'||synthetic.has(e))return;
  const start=e.type==='pointerdown';
  if(start){
   if(!e.composedPath().includes(player)||!settings.pinch||document.querySelector('dialog[open]'))return;
   const surface=player.shadowRoot?.querySelector('canvas');
   if(!surface||!e.composedPath().includes(surface))return;
   canvas=surface;
  }else if(!touches.has(e.pointerId))return;
  if(e.cancelable)e.preventDefault();
  e.stopImmediatePropagation();
  const point=record(e);
  if(start){
   touches.set(e.pointerId,point);
   try{canvas.setPointerCapture(e.pointerId);}catch{}
   if(touches.size===1){origin=point;multi=false;return;}
   // A second contact must not activate a waiting tap, even if motion is tiny.
   stopDrag();multi=true;distance=span();remainder=0;when=0;return;
  }
  const ending=e.type==='pointerup'||e.type==='pointercancel';
  if(ending)touches.delete(e.pointerId);else touches.set(e.pointerId,point);
  if(multi){
   if(ending){
    cancelAnimationFrame(raf);raf=0;remainder=0;
    if(touches.size===2)distance=span();
    if(!touches.size)reset();
   }else if(touches.size===2){
    const next=span(),inc=Math.log(next/distance);distance=next;
    if(inc*remainder<0&&Math.abs(remainder)>stride)remainder=0;
    remainder=Math.max(-4*stride,Math.min(4*stride,remainder+inc));
    if(!raf)wheel(performance.now());
   }
   return;
  }
  if(e.type==='pointercancel'){reset();return;}
  if(!origin)return;
  const scale=window.visualViewport?.scale||1;
  if(!drag&&(ending||Math.hypot(point.x-origin.x,point.y-origin.y)*scale>6)){
   send('pointermove',origin);send('pointerdown',origin,true);drag=true;
  }
  if(ending){
   send('pointerup',point);drag=false;origin=null;
  }else if(drag)send('pointermove',point,true);
 }
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])
  window.addEventListener(type,onPointer,{capture:true,passive:false,signal:controller.signal});
 window.addEventListener('blur',reset,{signal:controller.signal});
 return {reset,close(){controller.abort();reset();}};
}
