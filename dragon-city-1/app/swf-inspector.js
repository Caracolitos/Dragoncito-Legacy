/* Bounded structural SWF reader. No script, image or audio extraction.
 * LZMA1 decoder implements the range coding and state machines of the format.
 * Its output is bounded by the SWF declared length (32 MiB). */
'use strict';
const LIMIT=32*1024*1024;
const fail=message=>{throw new Error(message);};
function probs(n){const a=new Uint16Array(n);a.fill(1024);return a;}
function decodeLzma(input, outputLength, prop, dictionary) {
 if(!Number.isInteger(outputLength)||outputLength<1||outputLength>LIMIT)fail('Longitud LZMA fuera del límite');
 const lc=prop%9, lp=Math.floor(prop/9)%5, pb=Math.floor(prop/45);
 if(pb>4||lc+lp>4||dictionary>64*1024*1024)fail('Propiedades LZMA fuera del límite');
 dictionary=Math.max(dictionary,4096);
 if(input.length<5||input[0]!==0)fail('Flujo LZMA incompleto');
 let ip=1,range=0xffffffff,code=0;
 const next=()=>{if(ip>=input.length)fail('Flujo LZMA truncado');return input[ip++];};
 for(let i=0;i<4;i++)code=((code<<8)|next())>>>0;
 const norm=()=>{if(range<0x01000000){range=(range<<8)>>>0;code=((code<<8)|next())>>>0;}};
 function bit(p,i){const old=p[i],bound=((range>>>11)*old)>>>0;let b;
  if(code<bound){range=bound;p[i]=old+((2048-old)>>>5);b=0;}
  else{range=(range-bound)>>>0;code=(code-bound)>>>0;p[i]=old-(old>>>5);b=1;}
  norm();return b;
 }
 function tree(p,off,n){let m=1;for(let i=0;i<n;i++)m=(m<<1)|bit(p,off+m);return m-(1<<n);}
 function reverse(p,off,n){let m=1,result=0;for(let i=0;i<n;i++){let b=bit(p,off+m);m=(m<<1)|b;result|=b<<i;}return result;}
 function direct(n){let value=0;for(let i=0;i<n;i++){range>>>=1;let b=0;if(code>=range){code=(code-range)>>>0;b=1;}value=value*2+b;norm();}return value;}
 const posStates=1<<pb, posMask=posStates-1, literalMask=(1<<lp)-1;
 const match=probs(12*posStates), rep=probs(12),g0=probs(12),g1=probs(12),g2=probs(12),rep0long=probs(12*posStates);
 const literal=probs(0x300<<(lc+lp)),slots=probs(4*64),distances=probs(114),align=probs(16);
 const lenProbs=()=>({choice:probs(2),low:probs(posStates*8),mid:probs(posStates*8),high:probs(256)});
 const matchLen=lenProbs(),repLen=lenProbs();
 function length(p,ps){return bit(p.choice,0)===0?tree(p.low,ps*8,3):bit(p.choice,1)===0?8+tree(p.mid,ps*8,3):16+tree(p.high,0,8);}
 const out=new Uint8Array(outputLength);let pos=0,state=0,r0=0,r1=0,r2=0,r3=0;
 while(pos<outputLength){
  const ps=pos&posMask;
  if(bit(match,state*posStates+ps)===0){
   const prev=pos?out[pos-1]:0,ctx=((pos&literalMask)<<lc)+(prev>>>(8-lc)),base=ctx*0x300;
   let symbol=1;
   if(state>=7){
    if(r0>=pos||r0>=dictionary)fail('Distancia de literal LZMA inválida');
    let mb=out[pos-r0-1];
    while(symbol<256){const expected=(mb>>>7)&1;mb=(mb<<1)&255;const b=bit(literal,base+((1+expected)<<8)+symbol);symbol=(symbol<<1)|b;if(expected!==b)break;}
   }
   while(symbol<256)symbol=(symbol<<1)|bit(literal,base+symbol);
   out[pos++]=symbol&255;state=state<4?0:state<10?state-3:state-6;continue;
  }
  let count;
  if(bit(rep,state)===1){
   if(bit(g0,state)===0){
    if(bit(rep0long,state*posStates+ps)===0){state=state<7?9:11;count=1;}
   }else{
    let d;
    if(bit(g1,state)===0)d=r1;
    else {if(bit(g2,state)===0)d=r2;else{d=r3;r3=r2;}r2=r1;}
    r1=r0;r0=d;
   }
   if(count===undefined){count=length(repLen,ps)+2;state=state<7?8:11;}
  }else{
   r3=r2;r2=r1;r1=r0;
   count=length(matchLen,ps)+2;state=state<7?7:10;
   const slot=tree(slots,Math.min(count-2,3)*64,6);
   if(slot<4)r0=slot;
   else{
    const n=(slot>>1)-1;let d=(2|(slot&1))*2**n;
    if(slot<14)d+=reverse(distances,d-slot-1,n);
    else d+=direct(n-4)*16+reverse(align,0,4);
    r0=d;
   }
  }
  if(r0>=pos||r0>=dictionary||count>outputLength-pos)fail('Referencia o longitud LZMA inválida');
  for(let i=0;i<count;i++){out[pos]=out[pos-r0-1];pos++;}
 }
 return out;
}
async function readBounded(stream,limit){
 if(!stream)fail('Respuesta sin flujo');
 const reader=stream.getReader(),chunks=[];let total=0,complete=false;
 try{while(true){const {value,done}=await reader.read();if(done){complete=true;break;}total+=value.byteLength;if(total>limit)fail('Tamaño superior al límite de inspección');chunks.push(value);}
 const out=new Uint8Array(total);let offset=0;for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.byteLength;}return out;
 }finally{if(!complete)void reader.cancel().catch(()=>{});}
}
function swfTags(raw){
 if(!raw.length)fail('Falta cabecera de película');
 const v=new DataView(raw.buffer,raw.byteOffset,raw.byteLength),rectBytes=Math.ceil((5+4*(raw[0]>>3))/8);
 if(rectBytes+4>raw.length)fail('Cabecera de película incompleta');
 const categories={shapes:0,fonts:0,sprites:0,bitmaps:0,abc:0,actions:0,soundTags:0,frames:0};
 const sets={shapes:[2,22,32,83],fonts:[10,48,75,91],sprites:[39],bitmaps:[6,20,21,35,36,90],abc:[72,82],actions:[12,59],soundTags:[14,18,19,45],frames:[1]};
 const lookup=new Map();for(const [key,codes] of Object.entries(sets))for(const code of codes)lookup.set(code,key);
 let p=rectBytes+4,n=0,end=false,importTags=0,importOverflow=0;const declaredImports=[];
 while(p+2<=raw.length){const tag=v.getUint16(p,true),code=tag>>>6;let len=tag&63;p+=2;
  if(len===63){if(p+4>raw.length)fail('Etiqueta larga truncada');len=v.getUint32(p,true);p+=4;}
  if(p+len>raw.length)fail('Etiqueta truncada');if(++n>1000000)fail('Demasiadas etiquetas');
  if(lookup.has(code))categories[lookup.get(code)]++;
  if(code===57||code===71){
   importTags++;
   if(declaredImports.length>=64)importOverflow++;
   else{
    const stop=Math.min(p+len,p+501);let e=p;while(e<stop&&raw[e]!==0)e++;
    if(e>p&&e<stop){
     try{
      let ref=new TextDecoder('utf-8',{fatal:true}).decode(raw.subarray(p,e));
      if(/^[a-z][a-z0-9+.-]*:|^\/\//i.test(ref)){const u=new URL(ref,'https://example.invalid');ref=u.origin==='null'?'[origen no HTTP]':u.origin;}
      else ref=ref.split(/[?#]/,1)[0];
      ref=ref.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,500);
      if(ref)declaredImports.push({tag:code,reference:ref});
     }catch(e){importOverflow++;}
    }else importOverflow++;
   }
  }
  p+=len;if(code===0){if(len!==0)fail('Etiqueta End inválida');end=true;break;}
 }
 if(!end)fail('Falta etiqueta End');
 return {status:'valid',tags:n,categories,framesDeclared:v.getUint16(rectBytes+2,true),fpsNominal:v.getUint16(rectBytes,true)/256,trailingBytes:raw.length-p,importTags,declaredImports,importOverflow};
}
async function inspectBytes(b){
 if(!(b instanceof Uint8Array))b=new Uint8Array(b);
 if(b.length<8||b.length>LIMIT+17)fail('Cabecera incompleta o tamaño excesivo');
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),signature=String.fromCharCode(...b.subarray(0,3)),declared=v.getUint32(4,true);
 if(declared<8||declared>LIMIT)fail('Longitud declarada fuera del límite');
 let raw;
 if(signature==='FWS')raw=b.subarray(8);
 else if(signature==='CWS'){
  if(typeof DecompressionStream!=='function')fail('WebView no admite descompresión deflate');
  raw=await readBounded(new Blob([b.subarray(8)]).stream().pipeThrough(new DecompressionStream('deflate')),declared-8);
 }else if(signature==='ZWS'){
  if(b.length<22)fail('Cabecera ZWS incompleta');
  const compressed=v.getUint32(8,true);
  // In archival files this field may include or exclude the five property bytes.
  if(compressed!==b.length-17&&compressed!==b.length-12)fail('Longitud comprimida ZWS no coincide');
  raw=decodeLzma(b.subarray(17),declared-8,b[12],v.getUint32(13,true));
 }else fail('Firma SWF no válida');
 if(raw.length+8!==declared)fail('No coincide la longitud declarada');
 return {...swfTags(raw),signature,version:b[3],declaredBytes:declared,storedBytes:b.length};
}
if(typeof module!=='undefined')module.exports={inspectBytes,decodeLzma,swfTags};
