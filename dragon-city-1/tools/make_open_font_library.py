#!/usr/bin/env python3
"""Convert freely licensed TrueType glyph outlines into a Flash DefineFont2 library.
The original fonts are not renamed to proprietary font names. Requires fontTools.
Only Latin + extended Latin and common punctuation are embedded; not full Unicode.
"""
import struct,zlib,math,argparse
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
from fontTools.pens.boundsPen import BoundsPen
class Bits:
 def __init__(self):self.data=bytearray();self.acc=0;self.n=0
 def put(self,v,n):
  if n<0:raise ValueError(n)
  for i in range(n-1,-1,-1):
   self.acc=(self.acc<<1)|((v>>i)&1);self.n+=1
   if self.n==8:self.data.append(self.acc);self.acc=0;self.n=0
 def finish(self):
  if self.n:self.data.append(self.acc<<(8-self.n));self.acc=0;self.n=0
  return bytes(self.data)
def signed_bits(*values):
 return max(1,*(n.bit_length()+1 if n>=0 else (~n).bit_length()+1 for n in values))
def rect(x0,x1,y0,y1):
 b=Bits();n=signed_bits(x0,x1,y0,y1);b.put(n,5)
 for v in (x0,x1,y0,y1):b.put(v,n)
 return b.finish()
class FontShape(BasePen):
 def __init__(self,glyphset,units):
  super().__init__(glyphset);self.scale=1024/units;self.b=Bits();self.b.put(1,4);self.b.put(0,4);self.pos=(0,0);self.start=None
 def point(self,p):return round(p[0]*self.scale),round(-p[1]*self.scale)
 def _moveTo(self,p):
  p=self.point(p);self.b.put(0,1);self.b.put(5,5)
  n=signed_bits(*p);assert n<=31;self.b.put(n,5)
  self.b.put(p[0],n);self.b.put(p[1],n);self.b.put(1,1);self.pos=self.start=p
 def segment(self,p):
  dx,dy=p[0]-self.pos[0],p[1]-self.pos[1]
  if dx or dy:
   n=max(2,signed_bits(dx,dy));assert n<=17
   self.b.put(1,1);self.b.put(1,1);self.b.put(n-2,4);self.b.put(1,1);self.b.put(dx,n);self.b.put(dy,n)
  self.pos=p
 def _lineTo(self,p):self.segment(self.point(p))
 def _qCurveToOne(self,c,p):
  c,p=self.point(c),self.point(p)
  ds=(c[0]-self.pos[0],c[1]-self.pos[1],p[0]-c[0],p[1]-c[1]);n=max(2,signed_bits(*ds));assert n<=17
  self.b.put(1,1);self.b.put(0,1);self.b.put(n-2,4)
  for v in ds:self.b.put(v,n)
  self.pos=p
 def _curveToOne(self,*pts):raise ValueError("Only TrueType quadratic outlines")
 def _closePath(self):
  if self.start is not None:self.segment(self.start)
  self.start=None
 def _endPath(self):self.start=None
 def finish(self):self.b.put(0,6);return self.b.finish()
def tag(code,payload):
 n=len(payload);return struct.pack('<H',(code<<6)|min(n,63))+(struct.pack('<I',n) if n>=63 else b'')+payload
def font_tag(path,name,id,bold,italic):
 f=TTFont(path);cmap=f.getBestCmap();gs=f.getGlyphSet();units=f['head'].unitsPerEm;scale=1024/units
 chars=sorted(set(range(32,127))|set(range(160,384))|set(range(0x2000,0x2070))|{0x20ac,0x2122})
 chars=[c for c in chars if c in cmap];shapes=[];adv=[];bounds=[]
 for c in chars:
  g=cmap[c];pen=FontShape(gs,units);gs[g].draw(pen);shapes.append(pen.finish())
  adv.append(round(f['hmtx'][g][0]*scale));bp=BoundsPen(gs);gs[g].draw(bp)
  if bp.bounds:
   x0,y0,x1,y1=bp.bounds;bounds.append(rect(math.floor(x0*scale),math.ceil(x1*scale),math.floor(-y1*scale),math.ceil(-y0*scale)))
  else:bounds.append(rect(0,0,0,0))
 n=len(shapes);offsets=[];offset=4*(n+1)
 for g in shapes:offsets.append(offset);offset+=len(g)
 nm=name.encode('utf8');h=f['hhea'];ascent=max(0,round(h.ascent*scale));descent=max(0,round(-h.descent*scale));leading=round(h.lineGap*scale)
 result=struct.pack('<HBBB',id,0x8c|int(bold)|int(italic)*2,0,len(nm))+nm+struct.pack('<H',n)
 result+=struct.pack('<'+'I'*(n+1),*offsets,offset)+b''.join(shapes)
 result+=struct.pack('<'+'H'*n,*chars)+struct.pack('<HHh',ascent,descent,leading)+struct.pack('<'+'h'*n,*adv)+b''.join(bounds)+b'\0\0'
 f.close();print(name,path.name,n,'glyphs',len(result),'bytes')
 return tag(48,result)
def main():
 p=argparse.ArgumentParser();p.add_argument('font_dir',type=Path);p.add_argument('output',type=Path);a=p.parse_args()
 tags=[];i=0
 for family,label in [('Serif','Local Serif'),('Sans','Local Sans'),('Mono','Local Mono')]:
  for variant,bold,italic in [('Regular',False,False),('Bold',True,False),('Italic',False,True),('BoldItalic',True,True)]:
   i+=1;tags.append(font_tag(a.font_dir/f'Liberation{family}-{variant}.ttf',label,i,bold,italic))
 body=rect(0,6400,0,4800)+struct.pack('<HH',24*256,1)+tag(69,b'\0'*4)+b''.join(tags)+tag(1,b'')+tag(0,b'')
 a.output.write_bytes(b'CWS'+bytes([10])+struct.pack('<I',len(body)+8)+zlib.compress(body,9))
 print('Output:',a.output.stat().st_size,'bytes; font faces:',i)
if __name__=='__main__':main()
