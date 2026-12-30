"""Read-only aggregate inventory and SWF structural audit of supplied ZIPs.
No extracted assets, code, recordings or game/service emulation.
"""
from __future__ import annotations
import argparse, hashlib, io, json, lzma, pathlib, struct, zipfile, zlib
from collections import Counter
LIMIT=32*1024*1024
TAGS={'shapes':{2,22,32,83},'fonts':{10,48,75,91},'sprites':{39},'bitmaps':{6,20,21,35,36,90},'abc':{72,82},'actions':{12,59},'sound_tags':{14,18,19,45},'frames':{1}}
def parse(b):
 if len(b)<8 or b[:3] not in (b'FWS',b'CWS',b'ZWS'):raise ValueError('bad header')
 kind=b[:3].decode(); declared=struct.unpack_from('<I',b,4)[0]
 result={'signature':kind,'version':b[3],'declaredBytes':declared,'compressedBytes':len(b)}
 if declared<8:raise ValueError('invalid declared length')
 if declared>LIMIT:return {**result,'status':'over limit'}
 if kind=='FWS': raw=b[8:]
 elif kind=='CWS':
  d=zlib.decompressobj();raw=d.decompress(b[8:],LIMIT+1)
  if not d.eof or d.unconsumed_tail:raise ValueError('invalid compressed stream')
 else:
  if len(b)<17:raise ValueError('short ZWS header')
  prop=b[12];lc=prop%9;q=prop//9;lp=q%5;pb=q//5;dictionary=struct.unpack_from('<I',b,13)[0]
  if pb>4 or dictionary>64*1024*1024 or lc+lp>4:raise ValueError('invalid or large LZMA properties')
  d=lzma.LZMADecompressor(format=lzma.FORMAT_RAW,filters=[{'id':lzma.FILTER_LZMA1,'dict_size':max(4096,dictionary),'lc':lc,'lp':lp,'pb':pb}])
  raw=d.decompress(b[17:],max_length=LIMIT+1)
 if len(raw)+8!=declared:raise ValueError('length mismatch')
 if not raw:raise ValueError('missing movie header')
 rect=(5+4*(raw[0]>>3)+7)//8
 if rect+4>len(raw):raise ValueError('short movie header')
 fps,frames=struct.unpack_from('<HH',raw,rect);p=rect+4;counts=Counter();ended=False
 while p+2<=len(raw):
  h=struct.unpack_from('<H',raw,p)[0];p+=2;code=h>>6;length=h&63
  if length==63:
   if p+4>len(raw):raise ValueError('short long tag')
   length=struct.unpack_from('<I',raw,p)[0];p+=4
  if p+length>len(raw):raise ValueError('truncated tag')
  counts[code]+=1;p+=length
  if code==0:
   if length:raise ValueError('nonempty end tag')
   ended=True;break
 if not ended:raise ValueError('missing End tag')
 return {**result,'status':'valid','fpsNominal':fps/256,'framesDeclared':frames,'topLevelTags':sum(counts.values()),'categories':{k:sum(counts[v] for v in vs) for k,vs in TAGS.items()},'trailingBytes':len(raw)-p,'importTags':counts[57]+counts[71]}
def audit(path):
 with zipfile.ZipFile(path) as z:
  files=[i for i in z.infolist() if not i.is_dir()]
  ext=Counter(pathlib.PurePosixPath(i.filename).suffix.lower() or '(none)' for i in files)
  totals=Counter();versions=Counter();sigs=Counter();cats=Counter();exceptions=[];samples=[];declared=0
  swfs=[i for i in files if i.filename.lower().endswith('.swf')]
  for i in swfs:
   try:
    if i.file_size>LIMIT: totals['over limit']+=1;exceptions.append({'file':i.filename,'status':'compressed file over limit'});continue
    b=z.read(i);info=parse(b);totals[info['status']]+=1;versions[str(info['version'])]+=1;sigs[info['signature']]+=1;declared+=info['declaredBytes']
    if info['status']!='valid':exceptions.append({'file':i.filename,'status':info['status']})
    else:cats.update(info['categories'])
    if info['status']=='valid' and (info['categories']['fonts'] or info['categories']['abc'] or info['categories']['sprites']) and len(samples)<12:
     samples.append({'file':i.filename,'sha256':hashlib.sha256(b).hexdigest(),**info})
   except (ValueError,lzma.LZMAError,zlib.error,struct.error,zipfile.BadZipFile) as e:
    totals['invalid']+=1;exceptions.append({'file':i.filename,'status':str(e)})
  return {'archive':path.name,'files':len(files),'uncompressedArchiveBytes':sum(i.file_size for i in files),'extensionCounts':dict(ext.most_common()),'swfCount':len(swfs),'swfStatus':dict(totals),'versions':dict(versions),'signatures':dict(sigs),'declaredSwfBytes':declared,'topLevelCategoryTotals':dict(cats),'exceptionCount':len(exceptions),'exceptions':exceptions[:50],'samples':samples,'note':'Counts top-level SWF tags only; no gameplay or runtime compatibility inferred. Audio tags are counted, not extracted or played.'}
if __name__=='__main__':
 ap=argparse.ArgumentParser();ap.add_argument('archives',nargs='+',type=pathlib.Path);ap.add_argument('--output',type=pathlib.Path,required=True);args=ap.parse_args()
 reports=[]
 for p in args.archives:
  r=audit(p);reports.append(r);print(r['archive'],r['swfCount'],r['swfStatus'],flush=True)
 args.output.write_text(json.dumps(reports,ensure_ascii=False,indent=2)+'\n')
