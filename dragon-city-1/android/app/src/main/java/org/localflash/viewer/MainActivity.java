package org.localflash.viewer;

import android.app.*;
import android.content.*;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.*;
import android.widget.*;
import org.json.*;
import java.nio.charset.StandardCharsets;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final String HOME="/app/legacy/home.html", LEGACY_PREFS="legacy-local";
    private static final int GAME_TREE = 104, FILE = 101, TREE = 102, EXPORT = 103, MAX_FILES = 10000, MAX_DEPTH = 24;
    private static final long MAX_BYTES = 128L * 1024 * 1024;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile Map<String, Entry> entries = Collections.emptyMap();
    private volatile String selectionId="",activeScope="";
    private volatile TraceLedger trace=new TraceLedger("");
    private volatile RuntimeLedger runtime=new RuntimeLedger("",trace.snapshot().id);
    private Uri activeTree;
    private int activeGrantFlags;
    private static final int MAX_PROJECTS=12;
    private static final String PROJECTS="flash-local-projects-v13";
    private WebView web;
    private long generation;
    private TextView status;
    private Button select;
    private LinearLayout toolbar;
    private HorizontalScrollView toolbarScroll;
    private static final int SAVE_IMPORT=105;
    private ValueCallback<Uri[]> savePicker;
    private boolean exportingSave;
    private String pendingExport;
    private boolean exporting=false;
    private boolean immersive = false;
    private static class Entry {
        final Uri uri; final String path; final long size;
        Entry(Uri uri, String path, long size) { this.uri=uri; this.path=path; this.size=size; }
    }
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(0xff111620);
        if (android.os.Build.VERSION.SDK_INT >= 30) root.setOnApplyWindowInsetsListener((v,insets)-> {
            android.graphics.Insets bars=insets.getInsets(android.view.WindowInsets.Type.systemBars()|android.view.WindowInsets.Type.displayCutout());
            v.setPadding(bars.left,bars.top,bars.right,bars.bottom); return insets;
        });
        toolbar = new LinearLayout(this); toolbar.setGravity(android.view.Gravity.CENTER_VERTICAL); toolbar.setPadding(8,2,8,2);
        Button game = new Button(this); game.setText("Jugar"); game.setOnClickListener(v -> openLegacy()); toolbar.addView(game);
        Button projects = new Button(this); projects.setText("Proyectos"); projects.setOnClickListener(v -> showProjects()); toolbar.addView(projects);
        Button open = new Button(this); open.setText("Abrir archivo"); open.setOnClickListener(v -> pick(false)); toolbar.addView(open);
        Button folder = new Button(this); folder.setText("Abrir carpeta"); folder.setOnClickListener(v -> pick(true)); toolbar.addView(folder);
        select = new Button(this); select.setText("Elegir"); select.setEnabled(false); select.setOnClickListener(v -> showEntries()); toolbar.addView(select);
        Button close = new Button(this); close.setText("Cerrar"); close.setOnClickListener(v -> reset()); toolbar.addView(close);
        Button export = new Button(this); export.setText("Exportar"); export.setOnClickListener(v -> exportReport()); toolbar.addView(export);
        Button full = new Button(this); full.setText("Pantalla"); full.setOnClickListener(v -> setViewerImmersive(true)); toolbar.addView(full);
        status = new TextView(this); status.setText("Solo en este dispositivo"); status.setTextColor(0xffb7c8da); status.setSingleLine(true); status.setEllipsize(android.text.TextUtils.TruncateAt.END);
        status.setMaxWidth((int)(220*getResources().getDisplayMetrics().density));toolbar.addView(status,new LinearLayout.LayoutParams(-2,-2));
        toolbarScroll=new HorizontalScrollView(this);toolbarScroll.setFillViewport(true);toolbarScroll.setHorizontalScrollBarEnabled(false);
        toolbarScroll.addView(toolbar,new ViewGroup.LayoutParams(-2,-2));root.addView(toolbarScroll,new LinearLayout.LayoutParams(-1,-2));
        web = new WebView(this); web.setBackgroundColor(Color.BLACK);
        WebSettings s=web.getSettings(); s.setJavaScriptEnabled(true); s.setBuiltInZoomControls(false); s.setDisplayZoomControls(false); s.setSupportZoom(false); s.setDomStorageEnabled(true); s.setUseWideViewPort(true); s.setLoadWithOverviewMode(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false); s.setSupportMultipleWindows(false);
        s.setMediaPlaybackRequiresUserGesture(true); s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setAllowFileAccessFromFileURLs(false); s.setAllowUniversalAccessFromFileURLs(false);
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(!inGame()||savePicker!=null||params.getMode()!=FileChooserParams.MODE_OPEN)return false;
                savePicker=callback;
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType("*/*");
                try{startActivityForResult(intent,SAVE_IMPORT);}
                catch(ActivityNotFoundException e){savePicker=null;callback.onReceiveValue(null);}
                return true;
            }
            @Override public boolean onConsoleMessage(ConsoleMessage message){
                if(message!=null)runtime.record(message.messageLevel().name(),message.message(),message.sourceId(),message.lineNumber());
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u=request.getUrl();
                if(!trusted(u)||!"GET".equals(request.getMethod()))return true;
                String path=u.getPath();
                if(!request.isForMainFrame())
                    return !inGame()||!("/app/legacy/market.html".equals(path)||"/app/legacy/minigames.html".equals(path));
                if(inGame()&&("/app/legacy/screen/on".equals(path)||"/app/legacy/screen/off".equals(path))){
                    getSharedPreferences(LEGACY_PREFS,MODE_PRIVATE).edit().putBoolean("fullscreen",path.endsWith("/on")).apply();
                    setViewerImmersive(true);return true;
                }
                if("/app/legacy/choose".equals(path)&&inGame()){pickGame();return true;}
                if("/app/legacy/backup".equals(path)&&inGame()&&request.hasGesture()){
                    exportSave();return true;
                }
                if(HOME.equals(path))return false;
                if("/app/viewer.html".equals(path)){
                    if(inGame())setViewerImmersive(false);
                    return false;
                }
                return true;
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap favicon) {
                Uri u=Uri.parse(url);
                if(trusted(u)&&"/app/viewer.html".equals(u.getPath())){
                    trace=new TraceLedger(u.getQueryParameter("entry"));
                    runtime=new RuntimeLedger(u.getQueryParameter("entry"),trace.snapshot().id);
                }
            }
            @Override public void onPageFinished(WebView view, String url) {
                Uri u=Uri.parse(url);
                if (trusted(u)&&HOME.equals(u.getPath()))setViewerImmersive(true);
                if (trusted(u) && "/app/viewer.html".equals(u.getPath())) {
                    String requested=u.getQueryParameter("entry");
                    if (requested!=null && entries.containsKey(requested)) status.setText(requested);
                    else if (requested==null && !entries.isEmpty()) status.setText(entries.size()+" archivo(s) local(es)");
                }
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u=req.getUrl();
                TraceLedger ledger=trace;long started=System.nanoTime();
                String encoded=u.getEncodedPath(),path=u.getPath();
                boolean inspect=false;
                for(Map.Entry<String,String> h:req.getRequestHeaders().entrySet())
                    if("X-FlashLab-Purpose".equalsIgnoreCase(h.getKey())&&"inspection".equals(h.getValue()))inspect=true;
                if(!trusted(u)||!"GET".equals(req.getMethod())){
                    String origin=trusted(u)?encoded:(u.getScheme()==null?"unknown":u.getScheme())+"://"+(u.getHost()==null?"(sin host)":u.getHost());
                    ledger.record(origin,"blocked",403,elapsed(started),false);
                    return response(403,"Forbidden","Solicitud bloqueada");
                }
                if(path==null)return response(404,"Not Found","Ruta no disponible");
                if(path.startsWith("/app/")){
                    if("/app/catalog.json".equals(path))return catalogResponse();
                    if("/app/trace.json".equals(path))return traceResponse();
                    if("/app/runtime.json".equals(path))return runtimeResponse();
                    WebResourceResponse r=appAsset(path);
                    if(r.getStatusCode()!=200)ledger.record(encoded,"app",r.getStatusCode(),elapsed(started),false);
                    return r;
                }
                if(!path.startsWith("/local/")){
                    ledger.record(encoded,"blocked",403,elapsed(started),false);
                    return response(403,"Forbidden","Ruta bloqueada");
                }
                Entry item=entries.get(path.substring(7));
                if(item==null){ledger.record(encoded,"local",404,elapsed(started),inspect);return response(404,"Not Found","Archivo no seleccionado");}
                try {
                    InputStream in=getContentResolver().openInputStream(item.uri);
                    if(in==null){ledger.record(encoded,"local",404,elapsed(started),inspect);return response(404,"Not Found","Archivo no disponible");}
                    ledger.record(encoded,"local",200,elapsed(started),inspect);
                    return new WebResourceResponse(mime(item.path),null,200,"OK",headers(),new BoundedInput(in));
                }catch(Exception e){ledger.record(encoded,"local",404,elapsed(started),inspect);return response(404,"Not Found","Error de lectura");}
            }
        });
        root.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);openLegacy();
    }


    private static long elapsed(long started){return Math.max(0,(System.nanoTime()-started)/1000000);}
    private WebResourceResponse traceResponse(){
        try{
            TraceLedger.Snapshot snap=trace.snapshot();
            JSONArray list=new JSONArray();
            for(TraceLedger.Row r:snap.rows){
                JSONObject item=new JSONObject();item.put("path",r.path);item.put("kind",r.kind);item.put("attempts",r.attempts);
                item.put("ok",r.ok);item.put("missing",r.missing);item.put("blocked",r.blocked);item.put("error",r.error);
                item.put("lastCode",r.lastCode);item.put("firstMs",r.firstMs);item.put("lastMs",r.lastMs);item.put("totalOpenMs",r.totalOpenMs);list.put(item);
            }
            JSONObject out=new JSONObject();out.put("schema",1);out.put("sessionId",snap.id);out.put("entry",snap.entry);
            out.put("scope",activeScope);out.put("ageMs",snap.ageMs);out.put("observed",snap.observed);
            out.put("overflow",snap.overflow);out.put("inspectionExcluded",snap.inspectionExcluded);out.put("paths",list);
            byte[] raw=out.toString().getBytes(StandardCharsets.UTF_8);
            return new WebResourceResponse("application/json","UTF-8",200,"OK",headers(),new ByteArrayInputStream(raw));
        }catch(Exception e){return response(500,"Internal Error","Traza no disponible");}
    }
    private static JSONObject runtimeJson(RuntimeLedger.Snapshot snap)throws JSONException{
        JSONArray list=new JSONArray();
        for(RuntimeLedger.Row row:snap.rows){
            JSONObject item=new JSONObject();item.put("level",row.level);item.put("message",row.message);
            item.put("source",row.source);item.put("line",row.line);item.put("firstMs",row.firstMs);
            item.put("lastMs",row.lastMs);item.put("count",row.count);list.put(item);
        }
        JSONObject out=new JSONObject();out.put("schema",1);out.put("entry",snap.entry);out.put("sessionId",snap.id);
        out.put("ageMs",snap.ageMs);out.put("total",snap.total);out.put("dropped",snap.dropped);out.put("rows",list);
        return out;
    }
    private WebResourceResponse runtimeResponse(){
        try{
            return new WebResourceResponse("application/json","UTF-8",200,"OK",headers(),new ByteArrayInputStream(runtimeJson(runtime.snapshot()).toString().getBytes(StandardCharsets.UTF_8)));
        }catch(Exception e){return response(500,"Internal Error","Diagnóstico no disponible");}
    }
    // Fallback captured natively even when the diagnostics script cannot initialize.
    // Always snapshot at export, before opening the document picker.
    private String appendRuntimeExport(String report,String url)throws JSONException{
        JSONObject doc=new JSONObject(report),current=doc.getJSONObject("current");
        RuntimeLedger.Snapshot snap=runtime.snapshot();
        String requested=Uri.parse(url).getQueryParameter("entry");
        boolean same=Objects.equals(requested==null?"":requested,snap.entry);
        JSONObject extra=same?runtimeJson(snap):new JSONObject().put("status","session-mismatch");
        extra.put("note","Consola nativa en el momento de exportar; puede solaparse con la copia del visor.");
        doc.put("nativeRuntimeExport",extra);
        return doc.toString(2);
    }
    private List<ProjectSpec> readProjects(){
        ArrayList<ProjectSpec> list=new ArrayList<>();
        try{
            JSONArray arr=new JSONArray(getSharedPreferences(PROJECTS,MODE_PRIVATE).getString("items","[]"));
            for(int i=0;i<arr.length()&&list.size()<MAX_PROJECTS;i++){
                try{
                    JSONObject p=arr.getJSONObject(i);
                    ProjectSpec spec=new ProjectSpec(p.getString("id"),p.getString("scope"),p.getString("tree"),p.getString("name"),p.getString("entry"),p.optString("base"),p.optString("document"),p.optBoolean("fullscreen"));
                    Uri tree=Uri.parse(spec.tree);
                    if("content".equals(tree.getScheme())&&DocumentsContract.isTreeUri(tree))list.add(spec);
                }catch(Exception ignored){}
            }
        }catch(Exception ignored){}
        return list;
    }
    private boolean writeProjects(List<ProjectSpec> projects){
        try{
            JSONArray arr=new JSONArray();
            for(ProjectSpec p:projects){
                JSONObject item=new JSONObject();item.put("id",p.id);item.put("scope",p.scope);item.put("tree",p.tree);item.put("name",p.name);
                item.put("entry",p.entry);item.put("base",p.base);item.put("document",p.document);item.put("fullscreen",p.fullscreen);arr.put(item);
            }
            return getSharedPreferences(PROJECTS,MODE_PRIVATE).edit().putString("items",arr.toString()).commit();
        }catch(Exception e){return false;}
    }
    private boolean hasReadGrant(Uri tree){
        for(UriPermission p:getContentResolver().getPersistedUriPermissions())
            if(p.isReadPermission()&&p.getUri().equals(tree))return true;
        return false;
    }
    private void showProjects(){
        List<ProjectSpec> list=readProjects();
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);box.setPadding(16,8,16,8);
        TextView hint=new TextView(this);hint.setText(list.isEmpty()?"Abre una carpeta y un documento, después guarda el proyecto.":"Elige un proyecto guardado. Mantén pulsado para eliminarlo.");box.addView(hint);
        ListView rows=new ListView(this);box.addView(rows,new LinearLayout.LayoutParams(-1,0,1));
        ArrayList<String> labels=new ArrayList<>();for(ProjectSpec p:list)labels.add(p.name+"\n"+p.entry+(hasReadGrant(Uri.parse(p.tree))?"":" · permiso ausente"));
        rows.setAdapter(new ArrayAdapter<>(this,android.R.layout.simple_list_item_1,labels));
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Proyectos locales").setView(box)
            .setPositiveButton("Guardar actual",(d,w)->saveCurrentProject()).setNegativeButton("Cerrar",null).create();
        rows.setOnItemClickListener((a,v,i,id)->{ProjectSpec p=list.get(i);dialog.dismiss();launchProject(p);});
        rows.setOnItemLongClickListener((a,v,i,id)->{ProjectSpec p=list.get(i);dialog.dismiss();confirmDelete(p);return true;});
        dialog.show();dialog.getWindow().setLayout(Math.min(getResources().getDisplayMetrics().widthPixels-48,900),getResources().getDisplayMetrics().heightPixels*3/4);
    }
    private void launchProject(ProjectSpec p){
        Uri tree=Uri.parse(p.tree);
        if(!hasReadGrant(tree)){new AlertDialog.Builder(this).setTitle("Permiso no disponible")
            .setMessage("Vuelve a elegir la carpeta y guarda el proyecto de nuevo. No se buscarán archivos fuera de tu selección.")
            .setPositiveButton("Abrir carpeta",(d,w)->pick(true)).setNegativeButton("Cancelar",null).show();return;}
        loadSelection(tree,true,Intent.FLAG_GRANT_READ_URI_PERMISSION,p);
    }
    private void saveCurrentProject(){
        Uri tree=activeTree;String url=web.getUrl();
        if(tree==null||url==null){Toast.makeText(this,"Abre una carpeta y un documento primero",Toast.LENGTH_LONG).show();return;}
        Uri current=Uri.parse(url);String entry=current.getQueryParameter("entry");
        if(!trusted(current)||!"/app/viewer.html".equals(current.getPath())||!ProjectSpec.validEntry(entry)||!entries.containsKey(entry)||!viewable(entry)){
            Toast.makeText(this,"Abre un documento de la carpeta",Toast.LENGTH_LONG).show();return;
        }
        List<ProjectSpec> list=readProjects();ProjectSpec existing=null;
        for(ProjectSpec p:list)if(p.tree.equals(tree.toString())&&p.entry.equals(entry)){existing=p;break;}
        final ProjectSpec prior=existing;
        if(prior==null&&list.size()>=MAX_PROJECTS){Toast.makeText(this,"Máximo 12 proyectos; elimina uno antes de guardar",Toast.LENGTH_LONG).show();return;}
        LinearLayout form=new LinearLayout(this);form.setOrientation(LinearLayout.VERTICAL);form.setPadding(20,12,20,12);
        EditText name=new EditText(this);name.setSingleLine();name.setHint("Nombre");name.setText(prior!=null?prior.name:entry.substring(entry.lastIndexOf('/')+1));form.addView(name);
        CheckBox full=new CheckBox(this);full.setText("Abrir en pantalla completa");full.setChecked(prior!=null&&prior.fullscreen);form.addView(full);
        TextView note=new TextView(this);note.setText("Se conserva el permiso de lectura de esta carpeta y el contexto actual. No se copian archivos.");form.addView(note);
        new AlertDialog.Builder(this).setTitle(prior==null?"Guardar proyecto":"Actualizar proyecto").setView(form)
          .setPositiveButton("Guardar",(d,w)->{
            if(activeTree==null||!activeTree.equals(tree)||!url.equals(web.getUrl())){Toast.makeText(this,"Cambió la selección",Toast.LENGTH_LONG).show();return;}
            boolean newlyGranted=false;
            try{
                if(!hasReadGrant(tree)){
                    if((activeGrantFlags&Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)==0)throw new SecurityException("No hay permiso persistente");
                    getContentResolver().takePersistableUriPermission(tree,Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    newlyGranted=true;
                }
                if(!hasReadGrant(tree))throw new SecurityException("No se pudo conservar el permiso");
                List<ProjectSpec> saved=readProjects();
                String scope=prior!=null?prior.scope:ProjectSpec.scopeFor(tree.toString(),saved);
                // Preserve the current scope when it is the first saved project for a tree.
                if(prior==null&&saved.stream().noneMatch(p->p.tree.equals(tree.toString()))&&!activeScope.isEmpty())scope=activeScope;
                ProjectSpec p=new ProjectSpec(prior!=null?prior.id:UUID.randomUUID().toString(),scope,tree.toString(),name.getText().toString(),entry,current.getQueryParameter("base"),current.getQueryParameter("document"),full.isChecked());
                saved.removeIf(q->q.id.equals(p.id));saved.add(0,p);
                if(saved.size()>MAX_PROJECTS||!writeProjects(saved))throw new IOException("Guardado fallido");
                activeScope=scope;status.setText("Proyecto guardado");Toast.makeText(this,"Proyecto guardado",Toast.LENGTH_SHORT).show();
            }catch(Exception e){
                if(newlyGranted&&readProjects().stream().noneMatch(p->p.tree.equals(tree.toString())))
                    try{getContentResolver().releasePersistableUriPermission(tree,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(Exception ignored){}
                Toast.makeText(this,"No se pudo conservar el proyecto. Revisa el permiso de la carpeta.",Toast.LENGTH_LONG).show();
            }
          }).setNegativeButton("Cancelar",null).show();
    }
    private void confirmDelete(ProjectSpec p){
        new AlertDialog.Builder(this).setTitle("Eliminar proyecto").setMessage("Se borra la configuración guardada, no los archivos. Si ningún otro proyecto usa la carpeta, también se libera su permiso de lectura.")
          .setPositiveButton("Eliminar",(d,w)->{
            List<ProjectSpec> list=readProjects();list.removeIf(q->q.id.equals(p.id));
            if(!writeProjects(list)){Toast.makeText(this,"No se pudo eliminar",Toast.LENGTH_LONG).show();return;}
            if(!p.tree.equals(remembered())&&list.stream().noneMatch(q->q.tree.equals(p.tree))){
                Uri tree=Uri.parse(p.tree);
                if(tree.equals(activeTree))reset();
                try{if(hasReadGrant(tree))getContentResolver().releasePersistableUriPermission(tree,Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(Exception ignored){}
            }
            showProjects();
          }).setNegativeButton("Cancelar",(d,w)->showProjects()).show();
    }

    private static boolean trusted(Uri u) {
        return "https".equals(u.getScheme()) && "appassets.androidplatform.net".equals(u.getHost()) && u.getPort()==-1 && u.getUserInfo()==null;
    }
    private WebResourceResponse appAsset(String path) {
        String name=path.substring(5);
        // No native filesystem access: only bundled viewer files.
        if (name.isEmpty() || name.length()>180) return response(404,"Not Found","Recurso ausente");
        for(String piece:name.split("/",-1)) if(!segment(piece))return response(403,"Forbidden","Ruta bloqueada");
        if (!name.startsWith("legacy/") && !name.startsWith("ruffle/") && !name.startsWith("ruffle-next/") && !name.equals("fonts/local-fonts.swf") && !Arrays.asList("viewer.html","viewer.js","viewer.css","swf-inspector.js","inspect-worker.js","catalog.js","dependencies.js","runtime.js","engine.js").contains(name))
            return response(404,"Not Found","Recurso ausente");
        String type;
        switch(ext(name)) {
            case "html": type="text/html";break; case "js": type="application/javascript";break;
            case "css": type="text/css";break; case "wasm": type="application/wasm";break; case "swf": type="application/x-shockwave-flash";break;
            case "py": type="text/plain";break; case "zip": type="application/zip";break; case "json": type="application/json";break;default:type="application/octet-stream";
        }
        try { return new WebResourceResponse(type,type.startsWith("text/")||type.equals("application/javascript")?"UTF-8":null,200,"OK",headers(),getAssets().open(name)); }
        catch(IOException e){return response(404,"Not Found","Recurso ausente");}
    }
    private WebResourceResponse catalogResponse() {
        // Snapshot of the user's current SAF selection, never filesystem URIs.
        Map<String,Entry> snapshot=entries;
        try {
            JSONArray list=new JSONArray();
            for(Entry entry:snapshot.values()){
                JSONObject item=new JSONObject();
                item.put("path",entry.path);item.put("size",entry.size);item.put("viewable",viewable(entry.path));
                list.put(item);
            }
            JSONObject out=new JSONObject();out.put("schema",1);out.put("selectionId",selectionId);out.put("scope",activeScope);out.put("count",list.length());out.put("files",list);
            byte[] raw=out.toString().getBytes(StandardCharsets.UTF_8);
            if(raw.length>8*1024*1024)return response(413,"Payload Too Large","Índice excesivo");
            return new WebResourceResponse("application/json","UTF-8",200,"OK",headers(),new ByteArrayInputStream(raw));
        }catch(Exception e){return response(500,"Internal Error","Índice no disponible");}
    }
    private void setViewerImmersive(boolean enabled) {
        immersive=enabled;toolbarScroll.setVisibility(enabled?View.GONE:View.VISIBLE);
        boolean hideBars=enabled&&(!inGame()||getSharedPreferences(LEGACY_PREFS,MODE_PRIVATE).getBoolean("fullscreen",true));
        getWindow().getDecorView().setSystemUiVisibility(hideBars?(
            View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY):0);
        
    }
    @Override protected void onPause(){
        if(web!=null&&inGame())web.evaluateJavascript("window.sleepLegacy?.()",null);
        super.onPause();
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        if(focused&&web!=null&&inGame())setViewerImmersive(true);
    }
    @Override public void onBackPressed() {
        if(inGame()){
            final String url=web.getUrl();
            web.evaluateJavascript("typeof window.legacyBack==='function' && window.legacyBack()", handled->{
                if(!isDestroyed()&&url.equals(web.getUrl())&&!"true".equals(handled))finish();
            });
            return;
        }
        if(immersive){setViewerImmersive(false);return;}
        if(web!=null&&!entries.isEmpty()&&Uri.parse(web.getUrl()==null?"":web.getUrl()).getQueryParameter("entry")!=null){reset();return;}
        if(web!=null&&web.getUrl()!=null&&web.getUrl().startsWith(ORIGIN+"/app/viewer.html")){openLegacy();return;}
        super.onBackPressed();
    }
    private void exportSave(){
        if(!inGame()||pendingExport!=null||exporting)return;
        String url=web.getUrl();exporting=true;exportingSave=true;
        web.evaluateJavascript("typeof window.__exportBuffer==='string'?window.__exportBuffer.length:0",value->{
            try{
                int length=Integer.parseInt(value);
                if(length<=0||length>4000000)throw new IOException();
                collectExport(url,new StringBuilder(length),length);
            }catch(Exception e){exportFailure();}
        });
    }
    private void exportReport() {
        final String url=web.getUrl();
        if(url==null||!trusted(Uri.parse(url))||!"/app/viewer.html".equals(Uri.parse(url).getPath()))return;
        if(pendingExport!=null||exporting)return;
        exportingSave=false;exporting=true;
        web.evaluateJavascript("typeof exportWorkbench==='function'?(window.__exportBuffer=exportWorkbench()).length:0", value->{
            try{
                int length=Integer.parseInt(value);
                if(length<=0||length>4_000_000)throw new IOException("Informe fuera del límite");
                collectExport(url,new StringBuilder(length),length);
            }catch(Exception e){exportFailure();}
        });
    }
    private void collectExport(String url,StringBuilder report,int length) {
        if(isDestroyed()||!url.equals(web.getUrl())){exportFailure();return;}
        int start=report.length();
        if(start==length){
            web.evaluateJavascript("delete window.__exportBuffer",null);
            try{
                if(exportingSave){
                    JSONObject check=new JSONObject(report.toString());
                    if(!"legacy-local-20".equals(check.getString("format"))||!check.has("body"))throw new IOException();
                    pendingExport=report.toString();
                }else pendingExport=appendRuntimeExport(report.toString(),url);exporting=false;
                Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE,exportingSave?"Legacy-partida-"+System.currentTimeMillis()+".json":"Informe-SWF.json");
                startActivityForResult(i,EXPORT);
            }catch(Exception e){exportFailure();}
            return;
        }
        int end=Math.min(length,start+32768);
        web.evaluateJavascript("window.__exportBuffer.slice("+start+","+end+")",value->{
            try{
                Object part=new JSONArray("["+value+"]").get(0);
                if(!(part instanceof String)||((String)part).length()!=end-start)throw new IOException("Fragmento inválido");
                report.append((String)part);
                collectExport(url,report,length);
            }catch(Exception e){exportFailure();}
        });
    }
    private void exportFailure(){
        pendingExport=null;exporting=false;
        if(web!=null&&!isDestroyed())web.evaluateJavascript("delete window.__exportBuffer",null);
        if(exportingSave)Toast.makeText(this,"No se pudo preparar la copia",Toast.LENGTH_SHORT).show();
        exportingSave=false;status.setText("No se pudo preparar el archivo");
    }
    private static Map<String,String> headers(){Map<String,String> values=new HashMap<>();values.put("Cache-Control","no-store");values.put("X-Content-Type-Options","nosniff");return values;}
    private static WebResourceResponse response(int code,String reason,String body) {
        return new WebResourceResponse("text/plain","UTF-8",code,reason,
            Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(body.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }
    private static class BoundedInput extends FilterInputStream {
        private long remaining=MAX_BYTES;
        BoundedInput(InputStream in){super(in);}
        @Override public int read() throws IOException { if(remaining==0) return -1; int n=super.read(); if(n>=0)remaining--; return n; }
        @Override public int read(byte[] b,int off,int len)throws IOException { if(remaining==0)return -1; int n=super.read(b,off,(int)Math.min(len,remaining)); if(n>0)remaining-=n; return n; }
        @Override public long skip(long n)throws IOException { long skipped=super.skip(Math.min(n,remaining)); remaining-=skipped; return skipped; }
    }
    private static String ext(String n){int i=n.lastIndexOf('.'); return i<0?"":n.substring(i+1).toLowerCase(Locale.ROOT);}
    private static boolean viewable(String n){return Arrays.asList("swf","png","jpg","jpeg","gif","webp").contains(ext(n));}
    private static boolean supported(String n){return viewable(n)||Arrays.asList("json","xml","txt","bin","dat","mo","mp3").contains(ext(n));}
    private static String mime(String n){
        switch(ext(n)){case "swf":return "application/x-shockwave-flash";case "png":return "image/png";case "jpg":case "jpeg":return "image/jpeg";case "gif":return "image/gif";case "webp":return "image/webp";case "json":return "application/json";case "xml":return "text/xml";case "txt":return "text/plain";case "mp3":return "audio/mpeg";default:return "application/octet-stream";}
    }
    private static boolean segment(String s){return s!=null&&s.length()<=500&&!s.isEmpty()&&!s.equals(".")&&!s.equals("..")&&!s.contains("/")&&!s.contains("\\")&&!s.contains("%")&&!s.matches(".*[\\x00-\\x1f\\x7f].*");}
    private void reset(){if(immersive)setViewerImmersive(false);generation++;entries=Collections.emptyMap();selectionId="";activeScope="";activeTree=null;activeGrantFlags=0;trace=new TraceLedger("");runtime=new RuntimeLedger("",trace.snapshot().id); select.setEnabled(false);status.setText("Solo en este dispositivo");web.stopLoading();web.loadUrl(ORIGIN+"/app/viewer.html");}
    private boolean inGame(){
        String url=web.getUrl();
        if(url==null)return false;
        Uri u=Uri.parse(url);
        return trusted(u)&&HOME.equals(u.getPath());
    }
    private void showLegacy(){
        setViewerImmersive(true);
        web.stopLoading();
        web.loadUrl(ORIGIN+HOME);
    }
    private String remembered(){
        return getSharedPreferences(LEGACY_PREFS,MODE_PRIVATE).getString("tree","");
    }
    private static boolean canLaunch(Map<String,Entry> files){
        for(String p:files.keySet()){
            if(!p.equals("flash/DCLoader.swf")&&!p.endsWith("/flash/DCLoader.swf"))continue;
            String root=p.substring(0,p.length()-"flash/DCLoader.swf".length());
            if((files.containsKey(root+"assets/locale/es.mo")||files.containsKey(root+"assets/locale/en.mo"))
               &&files.containsKey(root+"web/srv/get_player_info.json")&&files.containsKey(root+"web/srv/get_game_config.json")
               &&files.containsKey(root+"flash/Base_sec_2.1.2c.swf")&&files.containsKey(root+"assets/fonts/en_ArialRoundedBold.swf"))return true;
        }
        return false;
    }
    private void openLegacy(){
        if(activeTree!=null&&canLaunch(entries)){rememberTree(activeTree);showLegacy();return;}
        String saved=remembered();
        if(!saved.isEmpty()&&hasReadGrant(Uri.parse(saved))){
            loadSelection(Uri.parse(saved),true,Intent.FLAG_GRANT_READ_URI_PERMISSION,null,true);
        }else showLegacy();
    }
    private void rememberTree(Uri tree){
        String prev=remembered();
        try{
            if(!hasReadGrant(tree))getContentResolver().takePersistableUriPermission(tree,Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if(!hasReadGrant(tree))throw new SecurityException();
            getSharedPreferences(LEGACY_PREFS,MODE_PRIVATE).edit().putString("tree",tree.toString()).apply();
        }catch(Exception e){
            Toast.makeText(this,"Al reiniciar tendrás que elegir de nuevo la carpeta.",Toast.LENGTH_LONG).show();return;
        }
        if(!prev.isEmpty()&&!prev.equals(tree.toString())&&readProjects().stream().noneMatch(p->p.tree.equals(prev)))
            try{getContentResolver().releasePersistableUriPermission(Uri.parse(prev),Intent.FLAG_GRANT_READ_URI_PERMISSION);}catch(Exception ignored){}
    }
    private void pickGame(){
        Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        try{startActivityForResult(i,GAME_TREE);}catch(ActivityNotFoundException e){
            Toast.makeText(this,"El selector de carpetas no está disponible.",Toast.LENGTH_LONG).show();
        }
    }
    private void pick(boolean folder){
        Intent intent=new Intent(folder?Intent.ACTION_OPEN_DOCUMENT_TREE:Intent.ACTION_OPEN_DOCUMENT);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|(folder?Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION:0));
        if(!folder){intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType("*/*");}
        try{startActivityForResult(intent,folder?TREE:FILE);}catch(ActivityNotFoundException e){status.setText("Selector no disponible");}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==SAVE_IMPORT){
            ValueCallback<Uri[]> receiver=savePicker;savePicker=null;
            Uri picked=result==RESULT_OK&&data!=null?data.getData():null;
            if(receiver!=null)receiver.onReceiveValue(inGame()&&picked!=null&&"content".equals(picked.getScheme())?new Uri[]{picked}:null);
            return;
        }
        if(request==GAME_TREE){
            if(result==RESULT_OK&&data!=null&&data.getData()!=null)
                loadSelection(data.getData(),true,data.getFlags(),null,true);
            else if(!inGame())openLegacy();
            return;
        }
        if(request==EXPORT){
            final boolean save=exportingSave;exportingSave=false;
            final String report=pendingExport;pendingExport=null;
            if(result==RESULT_OK&&data!=null&&data.getData()!=null&&report!=null){
                Uri dest=data.getData();
                worker.execute(()->{try(OutputStream stream=getContentResolver().openOutputStream(dest,"wt")){
                    if(stream==null)throw new IOException("Sin acceso al destino");
                    stream.write(report.getBytes(StandardCharsets.UTF_8));
                }catch(Exception e){runOnUiThread(()->Toast.makeText(this,"No se pudo guardar el archivo",Toast.LENGTH_LONG).show());return;}
                runOnUiThread(()->Toast.makeText(this,save?"Partida exportada":"Informe exportado",Toast.LENGTH_SHORT).show());});
            }
            return;
        }
        if(result!=RESULT_OK||data==null||data.getData()==null||(request!=FILE&&request!=TREE))return;
        loadSelection(data.getData(),request==TREE,data.getFlags(),null);
    }
    private void loadSelection(Uri uri,boolean folder,int grantFlags,ProjectSpec project){
        loadSelection(uri,folder,grantFlags,project,false);
    }
    private void loadSelection(Uri uri,boolean folder,int grantFlags,ProjectSpec project,boolean game){
        if(game){
            generation++;setViewerImmersive(true);web.stopLoading();
            web.loadUrl(ORIGIN+HOME+"?loading=1");
        }else reset();
        final long token=generation;status.setText("Leyendo selección…");
        worker.execute(()->{
            try {
                TreeMap<String,Entry> found=new TreeMap<>();
                if(!folder){
                    try(Cursor c=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){
                        if(c==null||!c.moveToFirst())throw new IOException("Sin acceso al archivo");
                        String name=c.getString(0);long size=c.isNull(1)?-1:c.getLong(1);
                        if(!segment(name)||!viewable(name)||size>MAX_BYTES)throw new IOException("Formato, nombre o tamaño no admitido");
                        found.put(name,new Entry(uri,name,size));
                    }
                }else{
                    index(uri,DocumentsContract.getTreeDocumentId(uri),"",found,new HashSet<>(),0,new int[]{0});
                }
                if(found.isEmpty())throw new IOException("No se encontraron archivos admitidos");
                runOnUiThread(()->{
                    if(token!=generation||isFinishing()||isDestroyed())return;
                    if(game&&!canLaunch(found)&&canLaunch(entries)){
                        showLegacy();
                        Toast.makeText(this,"Faltan archivos del juego. Conservamos la carpeta anterior.",Toast.LENGTH_LONG).show();
                        return;
                    }
                    entries=Collections.unmodifiableMap(found);selectionId=UUID.randomUUID().toString();
                    if(folder){activeTree=uri;activeGrantFlags=grantFlags;activeScope=project!=null?project.scope:ProjectSpec.scopeFor(uri.toString(),readProjects());}
                    else activeScope=selectionId;
                    select.setEnabled(true);status.setText(found.size()+" archivo(s) local(es)");
                    if(game){
                        if(canLaunch(found))rememberTree(uri);
                        showLegacy();
                    }else if(!folder)showFile(found.firstEntry().getValue());
                    else if(project!=null){
                        Entry selected=found.get(project.entry);
                        if(selected!=null&&viewable(selected.path))showFile(selected,project.base,project.document,project.fullscreen);
                        else{status.setText("El documento guardado ya no está disponible");web.loadUrl(ORIGIN+"/app/viewer.html");Toast.makeText(this,"Elige otro documento en la carpeta",Toast.LENGTH_LONG).show();}
                    }else web.loadUrl(ORIGIN+"/app/viewer.html");
                });
            }catch(Exception e){runOnUiThread(()->{if(token==generation&&!isDestroyed()){
                status.setText("No se pudo abrir la selección: "+e.getMessage());
                if(game){showLegacy();Toast.makeText(this,"No se pudo leer la carpeta. Selecciona la que contiene el juego y sus archivos SWF.",Toast.LENGTH_LONG).show();}
            }});}
        });
    }
    private void index(Uri tree,String parent,String prefix,Map<String,Entry> found,Set<String> visited,int depth,int[] count)throws IOException{
        if(depth>MAX_DEPTH||!visited.add(parent))return;
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,parent);
        String[] columns={DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE,DocumentsContract.Document.COLUMN_SIZE};
        try(Cursor c=getContentResolver().query(children,columns,null,null,null)){
            if(c==null)return;
            while(c.moveToNext()){
                if(++count[0]%250==0){
                    final int total=count[0];final long current=generation;
                    runOnUiThread(()->{if(current==generation&&!isDestroyed()&&inGame()&&web.getUrl().contains("loading=1"))
                        web.evaluateJavascript("window.indexProgress?.("+total+")",null);});
                }
                if(count[0]>MAX_FILES)throw new IOException("Carpeta demasiado grande; elige una subcarpeta");
                String id=c.getString(0),name=c.getString(1),type=c.getString(2);long size=c.isNull(3)?-1:c.getLong(3);
                if(!segment(name))continue;
                String path=prefix+name;if(path.length()>500)continue;
                if(DocumentsContract.Document.MIME_TYPE_DIR.equals(type))index(tree,id,path+"/",found,visited,depth+1,count);
                else if(supported(name)&&size<=MAX_BYTES){
                    if(found.containsKey(path))throw new IOException("Nombres duplicados");
                    found.put(path,new Entry(DocumentsContract.buildDocumentUriUsingTree(tree,id),path,size));
                }
            }
        }
    }
    private void showEntries(){
        List<String> names=new ArrayList<>(); for(String path:entries.keySet())if(viewable(path))names.add(path);
        if(names.isEmpty()){status.setText("No hay SWF ni imágenes");return;}
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);
        EditText filter=new EditText(this);filter.setSingleLine();filter.setHint("Buscar archivo");box.addView(filter);
        ListView list=new ListView(this);box.addView(list,new LinearLayout.LayoutParams(-1,0,1));
        ArrayAdapter<String> adapter=new ArrayAdapter<>(this,android.R.layout.simple_list_item_1,names);list.setAdapter(adapter);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Elegir SWF o imagen").setView(box).setNegativeButton("Cancelar",null).create();
        filter.addTextChangedListener(new android.text.TextWatcher(){public void beforeTextChanged(CharSequence s,int st,int c,int a){} public void onTextChanged(CharSequence s,int st,int before,int c){adapter.getFilter().filter(s);}public void afterTextChanged(android.text.Editable e){}});
        list.setOnItemClickListener((p,v,pos,id)->{String name=adapter.getItem(pos);dialog.dismiss();Entry entry=entries.get(name);if(entry!=null)showFile(entry);});
        dialog.show();dialog.getWindow().setLayout(Math.min(getResources().getDisplayMetrics().widthPixels-48,900),getResources().getDisplayMetrics().heightPixels*3/4);
    }
    private void showFile(Entry entry){showFile(entry,"automatic","isolated",false);}
    private void showFile(Entry entry,String base,String document,boolean full){
        final long token=++generation; status.setText("Comprobando archivo…");
        worker.execute(()->{
            try(InputStream in=getContentResolver().openInputStream(entry.uri)){
                if(in==null)throw new IOException("Sin acceso");
                byte[] head=new byte[12];int n=0;while(n<head.length){int r=in.read(head,n,head.length-n);if(r<=0)break;n+=r;}
                if(!valid(entry.path,head,n))throw new IOException("Cabecera no válida");
                runOnUiThread(()->{if(token!=generation||isFinishing()||isDestroyed()||entries.get(entry.path)!=entry)return;status.setText(entry.path);
                    Uri url=Uri.parse(ORIGIN+"/app/viewer.html").buildUpon().appendQueryParameter("entry",entry.path)
                        .appendQueryParameter("base",ProjectSpec.base(base)).appendQueryParameter("document",ProjectSpec.document(document))
                        .appendQueryParameter("view",full?"play":"normal").build();
                    web.loadUrl(url.toString());
                    if(full)setViewerImmersive(true);});
            }catch(Exception e){runOnUiThread(()->{if(token==generation&&!isDestroyed())status.setText("Error: "+e.getMessage());});}
        });
    }
    private static boolean valid(String path,byte[] b,int n){
        if(n<8)return false;
        switch(ext(path)){
            case "swf": long declared=(b[4]&255L)|((b[5]&255L)<<8)|((b[6]&255L)<<16)|((b[7]&255L)<<24);return (b[0]=='F'||b[0]=='C'||b[0]=='Z')&&b[1]=='W'&&b[2]=='S'&&declared>=8&&declared<=MAX_BYTES;
            case "png":return Arrays.equals(Arrays.copyOf(b,8),new byte[]{(byte)137,80,78,71,13,10,26,10});
            case "jpg":case "jpeg":return b[0]==(byte)255&&b[1]==(byte)216;
            case "gif":return b[0]=='G'&&b[1]=='I'&&b[2]=='F'&&b[3]=='8';
            case "webp":return n>=12&&b[0]=='R'&&b[1]=='I'&&b[2]=='F'&&b[3]=='F'&&b[8]=='W'&&b[9]=='E'&&b[10]=='B'&&b[11]=='P';
            default:return false;
        }
    }
    @Override protected void onDestroy(){worker.shutdownNow();if(web!=null){web.stopLoading();web.destroy();}super.onDestroy();}
}
