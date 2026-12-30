package org.localflash.viewer;

import java.util.*;

/** One page's bounded, thread-safe response-opening observations. No query or payload bytes. */
public final class TraceLedger {
    public static final int MAX=512;
    public static final class Row {
        public final String path,kind;
        public int attempts,ok,missing,blocked,error,lastCode;
        public long firstMs,lastMs,totalOpenMs;
        Row(String path,String kind,long ms){this.path=path;this.kind=kind;firstMs=ms;}
        Row(Row r){path=r.path;kind=r.kind;attempts=r.attempts;ok=r.ok;missing=r.missing;blocked=r.blocked;error=r.error;lastCode=r.lastCode;firstMs=r.firstMs;lastMs=r.lastMs;totalOpenMs=r.totalOpenMs;}
    }
    public static final class Snapshot {
        public final String id,entry;
        public final long ageMs,observed,overflow,inspectionExcluded;
        public final List<Row> rows;
        Snapshot(String id,String entry,long ageMs,long observed,long overflow,long inspectionExcluded,List<Row> rows){
            this.id=id;this.entry=entry;this.ageMs=ageMs;this.observed=observed;this.overflow=overflow;this.inspectionExcluded=inspectionExcluded;this.rows=Collections.unmodifiableList(rows);
        }
    }
    private final String id=UUID.randomUUID().toString(),entry;
    private final long start=System.nanoTime();
    private final Map<String,Row> rows=new LinkedHashMap<>();
    private long observed,overflow,inspectionExcluded;
    public TraceLedger(String entry){this.entry=entry==null?"":clean(entry);}
    private long age(){return Math.max(0,(System.nanoTime()-start)/1000000);}
    private static String clean(String value){
        if(value==null)return "";
        // Caller passes encoded path or origin, not a request URL.
        String v=value.replaceAll("[\\x00-\\x1f\\x7f]"," ");
        return v.length()<=520?v:v.substring(0,520);
    }
    public synchronized void record(String path,String kind,int status,long openMs,boolean inspection){
        if(inspection){inspectionExcluded++;return;}
        observed++;
        String key=clean(path);if(key.isEmpty())key="(sin ruta)";
        Row r=rows.get(key);
        if(r==null){if(rows.size()>=MAX){overflow++;return;}r=new Row(key,kind,age());rows.put(key,r);}
        if(r.attempts==Integer.MAX_VALUE)return;
        r.attempts++;
        if(status>=200&&status<300)r.ok++;
        else if(status==404)r.missing++;
        else if(status==403)r.blocked++;
        else r.error++;
        r.lastCode=status;r.lastMs=age();r.totalOpenMs+=Math.max(0,openMs);
    }
    public synchronized Snapshot snapshot(){
        List<Row> copy=new ArrayList<>(rows.size());for(Row r:rows.values())copy.add(new Row(r));
        return new Snapshot(id,entry,age(),observed,overflow,inspectionExcluded,copy);
    }
}
