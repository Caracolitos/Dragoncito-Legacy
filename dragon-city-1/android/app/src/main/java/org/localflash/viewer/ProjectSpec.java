package org.localflash.viewer;

import java.util.*;

/** Project configuration is metadata only; URI grant handling belongs to Android. */
public final class ProjectSpec {
    public final String id,scope,tree,name,entry,base,document;
    public final boolean fullscreen;
    public ProjectSpec(String id,String scope,String tree,String name,String entry,String base,String document,boolean fullscreen){
        if(!uuid(id)||!uuid(scope)||tree==null||!tree.startsWith("content://")||tree.length()>3000||!validEntry(entry))throw new IllegalArgumentException("Proyecto inválido");
        this.id=id;this.scope=scope;this.tree=tree;this.name=label(name);this.entry=entry;
        this.base=base(base);this.document=document(document);this.fullscreen=fullscreen;
    }
    private static boolean uuid(String s){try{return UUID.fromString(s).toString().equals(s);}catch(Exception e){return false;}}
    public static String base(String value){return "file".equals(value)||"root".equals(value)?value:"automatic";}
    public static String document(String value){return "file".equals(value)||"root".equals(value)?value:"isolated";}
    public static String label(String value){
        String s=value==null?"":value.replaceAll("[\\x00-\\x1f\\x7f]"," ").trim();
        if(s.isEmpty())s="Proyecto Flash";return s.length()>80?s.substring(0,80):s;
    }
    public static boolean validEntry(String value){
        if(value==null||value.isEmpty()||value.length()>500)return false;
        for(String s:value.split("/",-1))if(s.isEmpty()||s.equals(".")||s.equals("..")||s.contains("\\")||s.contains("%")||s.matches(".*[\\x00-\\x1f\\x7f].*"))return false;
        String lower=value.toLowerCase(Locale.ROOT);
        return lower.endsWith(".swf")||lower.endsWith(".png")||lower.endsWith(".jpg")||lower.endsWith(".jpeg")||lower.endsWith(".gif")||lower.endsWith(".webp");
    }
    public static String scopeFor(String tree,List<ProjectSpec> saved){
        for(ProjectSpec spec:saved)if(spec.tree.equals(tree))return spec.scope;
        return UUID.randomUUID().toString();
    }
}
