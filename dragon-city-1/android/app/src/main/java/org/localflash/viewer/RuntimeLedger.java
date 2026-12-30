package org.localflash.viewer;

import java.util.*;
import java.util.regex.Pattern;

/** Bounded per-document WebView console observations, without a JavaScript bridge. */
public final class RuntimeLedger {
    public static final int MAX=160;
    private static final Pattern URL=Pattern.compile("(?i)https?://[^\\s\"'<>]+");
    private static final Pattern PRIVATE=Pattern.compile("(?i)(?:content|file|data|blob)://?[^\\s\"'<>]+");
    private static final Pattern SECRET=Pattern.compile("(?i)([\\\"']?(?:access[_-]?token|refresh[_-]?token|token|password|passwd|secret|cookie|authorization|session[_-]?id|api[_-]?key)[\\\"']?\\s*[:=]\\s*)(?:Bearer\\s+)?(?:\"[^\"]*\"|'[^']*'|[^\\s,;}]+)");
    private static final Pattern EMAIL=Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final Pattern LONG=Pattern.compile("[A-Za-z0-9_+/=-]{64,}");
    public static String clean(String value) {
        if(value==null)return "";
        // Oversized input is omitted rather than truncated before redaction.
        if(value.length()>8192)return "[mensaje extenso omitido]";
        String s=value.replaceAll("[\\x00-\\x1f\\x7f]"," ");
        s=PRIVATE.matcher(s).replaceAll("[URI privada]");
        java.util.regex.Matcher m=URL.matcher(s);StringBuffer b=new StringBuffer();
        while(m.find()){
            String u=m.group();String out="[URL]";
            try{
                java.net.URI p=new java.net.URI(u);
                if(p.getHost()!=null)out=p.getScheme()+"://"+p.getHost()+("appassets.androidplatform.net".equals(p.getHost())?Objects.toString(p.getRawPath(),""):"");
            }catch(Exception ignored){}
            m.appendReplacement(b,java.util.regex.Matcher.quoteReplacement(out));
        }
        m.appendTail(b);s=b.toString();
        s=SECRET.matcher(s).replaceAll("$1[omitido]");
        s=s.replaceAll("(?i)\\bBearer\\s+[^\\s,;}]+","Bearer [omitido]");
        s=EMAIL.matcher(s).replaceAll("[correo]");
        s=LONG.matcher(s).replaceAll("[cadena extensa]");
        return s.length()<=300?s:s.substring(0,300)+"…";
    }
    public static final class Row {
        public final String level,message,source;public final int line;public final long firstMs;
        public long lastMs,count;
        Row(String l,String m,String s,int n,long t){level=l;message=m;source=s;line=n;firstMs=t;lastMs=t;}
        Row(Row r){this(r.level,r.message,r.source,r.line,r.firstMs);lastMs=r.lastMs;count=r.count;}
    }
    public static final class Snapshot {
        public final String entry,id;public final long ageMs,total,dropped;public final List<Row> rows;
        Snapshot(String e,String i,long a,long t,long d,List<Row> r){entry=e;id=i;ageMs=a;total=t;dropped=d;rows=Collections.unmodifiableList(r);}
    }
    private final String entry,id;private final long start=System.nanoTime();
    private final LinkedHashMap<String,Row> rows=new LinkedHashMap<>();
    private long total,dropped;
    public RuntimeLedger(String entry,String id){this.entry=entry==null?"":entry;this.id=id;}
    private long age(){return Math.max(0,(System.nanoTime()-start)/1000000);}
    public synchronized void record(String level,String message,String source,int line){
        total++;String l=level==null?"log":level.toLowerCase(Locale.ROOT);
        if(!Arrays.asList("error","warning","log","debug","tip").contains(l))l="log";
        String m=clean(message),s=clean(source);int n=Math.max(0,line);String key=l+"\n"+m+"\n"+s+"\n"+n;
        Row r=rows.get(key);
        if(r==null){if(rows.size()>=MAX){dropped++;return;}r=new Row(l,m,s,n,age());rows.put(key,r);}
        r.count++;r.lastMs=age();
    }
    public synchronized Snapshot snapshot(){
        List<Row> copy=new ArrayList<>();for(Row r:rows.values())copy.add(new Row(r));
        return new Snapshot(entry,id,age(),total,dropped,copy);
    }
}
