"""Adapt the supplied community package. No SWF, PNG, music or player saves are embedded."""
from pathlib import Path
import ast,sys,zipfile,json,re
app=Path(__file__).resolve().parents[1]/'app/legacy'
if (app/'rules.py').exists():
    sys.exit('La extracción v17 sustituiría los cambios de este proyecto. Para compilar, usa build_standalone.sh.')
main=zipfile.ZipFile(sys.argv[1])
desktop=zipfile.ZipFile(sys.argv[2])
s=main.read('DragonCity-main/Dragon City.py').decode('utf-8-sig')
# Keep the existing gameplay and data functions. Strip desktop-specific imports,
# Flask wrappers, port listeners, host changes, updater, and administrative commands.
tree=ast.parse(s)
skip={'remove_hosts','add_hosts','socket_policy_server','delete_profile','shutdown_server','stream','serve_login','serve_game','serve_i18n','serve_flash','serve_assets','serve_swfobject','serve_crossdomain','serve_translations','fake_graph_picture','serve_minigames','serve_market','serve_tools','verify_structure','shorten_tournament','shorten_pvp','serve_ga_stub'}
lines=s.splitlines()
out=['"""Android adaptation of the community-provided Dragon City.py. See ORIGIN.md."""','import sys,os,math,random,time,traceback,json,hmac,hashlib,re,base64,shutil,threading,copy','from collections import deque','from types import SimpleNamespace','__file__ = "/legacy/legacy.py"','print=lambda *a,**kw: None']
count=0
for t in tree.body:
 if isinstance(t,ast.Assign):
  if t.lineno in [39,47,49,60]:continue
 elif isinstance(t,ast.FunctionDef):
  if t.name in skip:continue
  count+=1
 else:continue
 out.append('\n'.join(lines[t.lineno-1:t.end_lineno]))
code='\n\n'.join(out)+'\n'
assert 'app.run(' not in code and 'socket.' not in code and 'remove_hosts(' not in code and 'Flask(' not in code
ast.parse(code)
(app/'legacy.py').write_text(code)
print('Retained Python functions',count)
def gettemplate(name):
 return desktop.read('server/bin/templates/'+name).decode('utf-8-sig')
index=gettemplate('index.html')
flashvars=re.search(r'var flashVars = (\{.*?\});',index,re.S)[1]
vars_out="""'use strict';
// FlashVars adapted from the provided Desktop launcher template.
function launchVars(fb_sig_user,swf_version,language){
 const flashVars = """+flashvars+""";
 return Object.fromEntries(Object.entries(flashVars).map(([k,v])=>[k,String(v)]));
}
"""
(app/'launch-vars.js').write_text(vars_out)
for n in ('i18n.js','minigames.html','market.html'):
 (app/n).write_text(gettemplate(n))

import runpy
runpy.run_path(str(Path(__file__).with_name("adapt_templates.py")))
