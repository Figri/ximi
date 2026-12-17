import {gzipSync, Gunzip, strFromU8, strToU8} from 'fflate';
type Obj=Record<string,unknown>;
export const SNAPSHOT_KEYS={
  timelog_categories_v1:'id',timelog_tags_v1:'id',timelog_logs_v1:'id',
  todo_categories_v1:'id',ximi_todo_subtasks_v1:'id',todo_items_v1:'id',todo_completions_v1:'id',
  schedule_template_versions_v1:'id',schedule_template_items_v1:'id',schedule_items_v1:'id',
  schedule_checks_v1:'id',schedule_diary_v1:'date',water_log_v1:'id',
} as const;
export const SNAPSHOT_PREFS=['ximi_appearance_v1','ximi_private_profile_v1','ui_settings_v1'] as const;
export const SNAPSHOT_TABLES=['fragments','os_reviews','cards','actions','completions','cats','cat_events','body_records','state_events'] as const;
export type Snapshot={app:'ximi-os-private';version:1;createdAt:string;life:Record<string,string>;media:Record<string,string>;prefs?:Record<string,string>;chat:Record<string,string>;lists:Record<string,Obj[]>;tables:Record<string,Obj[]>};
const plain=(x:unknown):x is Obj => !!x&&typeof x==='object'&&!Array.isArray(x);
const UUID='[a-f0-9-]{30,40}';
const day='\\d{4}-\\d{2}-\\d{2}';
const LIFE_KEY=new RegExp('^(ximi_life_post_v1:'+UUID+'|ximi_life_(?:handwritten|draft|note_photos)_v1:'+day+')$');
const MEDIA_KEY=new RegExp('^'+UUID+'(?:\\.chunk\\.\\d{1,4})?$');
const CHAT_KEY=/^chat:[A-Za-z0-9_:.-]{1,302}$/;
const isDate=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v);
export const publicSnapshotKey=(group:'life'|'media'|'chat',key:string)=>({life:LIFE_KEY,media:MEDIA_KEY,chat:CHAT_KEY}[group]).test(key);
export function mergeSnapshotRows(existing:Obj[],incoming:Obj[],identity:string,clean:(r:Obj)=>Obj=(r=>r)){
  const byId=new Map(existing.map(r=>[r[identity],r])),added:Obj[]=[];
  let kept=0;
  for(const src of incoming){
    const id=src[identity];
    if(byId.has(id)){kept++;continue;}
    const row=clean(src);byId.set(id,row);added.push(row);
  }
  return {rows:[...existing,...added],added,kept};
}
const within=(x:unknown,n:number)=>typeof x==='string'&&x.length<=n;
const mediaId=(x:unknown)=>typeof x==='string'&&new RegExp('^'+UUID+'$').test(x);
function validateGroup(group:'life'|'media'|'chat',raw:unknown):Record<string,string>{
  if(!plain(raw))throw new Error('备份分区缺失。');
  const out:Record<string,string>={};
  for(const [k,v] of Object.entries(raw)){
    if(!publicSnapshotKey(group,k)||!within(v,800_000))throw new Error('备份包含未知字段或过长记录。');
    const text=String(v);
    if(group==='media'){
      if(k.includes('.chunk.')){
        if(!/^[A-Za-z0-9+/=,;:.-]+$/.test(text))throw new Error('照片分片格式无效。');
      } else if(!/^chunks:[1-9]\d{0,2}$/.test(text)&&!/^data:image\/(?:jpeg|png|webp|gif|heic|jpg);base64,[A-Za-z0-9+/=]+$/i.test(text))throw new Error('照片格式无效。');
    } else if(group==='chat'){
      const c:unknown=JSON.parse(text);
      if(!plain(c)||'chat:'+c.id!==k||!within(c.title,250)||!within(c.text,32_000)||typeof c.at!=='string'||!Number.isFinite(Date.parse(c.at)))throw new Error('聊天历史项格式无效。');
    } else if(k.includes('_post_')){
      const p:unknown=JSON.parse(text);
      if(!plain(p)||k!==`ximi_life_post_v1:${p.id}`||p.source!=='manual'||!within(p.text,32_000)||typeof p.at!=='string'||!Number.isFinite(Date.parse(p.at))||typeof p.kind!=='string'||!Array.isArray(p.photos)||p.photos.length>6||!p.photos.every(mediaId))throw new Error('生活记录格式无效。');
    } else if(k.includes('_draft_')){
      const d:unknown=JSON.parse(text);
      if(!plain(d)||!within(d.text,400_000)||!within(d.signature,600_000)||!['local','edited','dismissed'].includes(String(d.origin)))throw new Error('整理稿格式无效。');
    } else if(k.includes('_note_photos_')){
      const d:unknown=JSON.parse(text);
      if(!Array.isArray(d)||d.length>12||!d.every(mediaId))throw new Error('日记照片项目格式无效。');
    } else if(!within(text,32_000))throw new Error('手写日记过长。');
    out[k]=text;
  }
  return out;
}
function rowGroup(raw:unknown,allowed:Record<string,string>):Record<string,Obj[]>{
  if(!plain(raw))throw new Error('备份记录分区不完整。');
  const out:Record<string,Obj[]>={};
  for(const [key,value] of Object.entries(raw)){
    const identity=Object.hasOwn(allowed,key)?allowed[key]:null;
    if(!identity||!Array.isArray(value)||value.length>60_000||value.some(r=>!plain(r)||typeof r[identity]!=='string'||!String(r[identity]).length||String(r[identity]).length>180||(identity==='date'&&!isDate(r[identity]))))throw new Error('备份记录格式无效。');
    for(const r of value){
      if(key==='timelog_logs_v1'&&(!(Date.parse(String(r.start_time))<Date.parse(String(r.end_time)))||!Array.isArray(r.tag_ids)))throw new Error('时间记录字段无效。');
      if(key==='todo_items_v1'&&(!isDate(r.date)||!within(r.content,10_000)||!['none','daily','weekly','monthly'].includes(String(r.repeat_type))||typeof r.done!=='boolean'))throw new Error('事项字段无效。');
      if(key==='todo_completions_v1'&&(!isDate(r.date)||typeof r.todo_id!=='string'))throw new Error('事项完成记录无效。');
    }
    out[key]=value as Obj[];
  }
  return out;
}
const MAX=24*1024*1024;
const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function encode64(data:Uint8Array){
  let s='';for(let i=0;i<data.length;i+=3){const a=data[i],b=data[i+1]??0,c=data[i+2]??0;s+=chars[a>>2]+chars[((a&3)<<4)|(b>>4)]+(i+1<data.length?chars[((b&15)<<2)|(c>>6)]:'=')+(i+2<data.length?chars[c&63]:'=');}return s;
}
function decode64(t:string){
  if(!t||t.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(t))throw new Error('备份文本无效。');
  const out=new Uint8Array(t.length/4*3-(t.endsWith('==')?2:t.endsWith('=')?1:0));
  for(let i=0,j=0;i<t.length;i+=4){
    const a=chars.indexOf(t[i]),b=chars.indexOf(t[i+1]),c=Math.max(0,chars.indexOf(t[i+2])),d=Math.max(0,chars.indexOf(t[i+3]));
    out[j++]=a*4+(b>>4);if(j<out.length)out[j++]=(b&15)*16+(c>>2);if(j<out.length)out[j++]=(c&3)*64+d;
  }
  return out;
}
export function compactSnapshot(f:Snapshot):string{
  const json=strToU8(JSON.stringify(f));if(json.length>MAX)throw new Error('完整备份已超过 24 MB。');
  return 'XIMI1.'+encode64(gzipSync(json));
}
function safePrefs(data:unknown):Record<string,string>{
  if(data===undefined)return {};
  if(!plain(data))throw new Error('备份外观设置无效。');
  const out:Record<string,string>={};
  for(const [key,value] of Object.entries(data)){
    if(!(SNAPSHOT_PREFS as readonly string[]).includes(key)||typeof value!=='string'||value.length>100_000)throw new Error('备份设置格式无效。');
    if(key==='ximi_appearance_v1'&&!['clean','magazine','cat'].includes(value))throw new Error('备份主题无效。');
    if(key!=='ximi_appearance_v1'&&!plain(JSON.parse(value)))throw new Error('备份个人设置格式无效。');
    out[key]=value;
  }
  return out;
}
export function readSnapshot(input:string):Snapshot {
  input=input.trim();
  if(input.length>MAX)throw new Error('备份文件超过 24 MB。');
  let text=input;
  if(input.startsWith('XIMI1.')){
    const bytes=decode64(input.slice(6)),parts:Uint8Array[]=[];
    let total=0;
    const stream=new Gunzip(chunk=>{total+=chunk.length;if(total>MAX)throw new Error('压缩备份解开后超过 24 MB。');parts.push(chunk);});
    for(let i=0;i<bytes.length;i+=1024) stream.push(bytes.subarray(i,i+1024),i+1024>=bytes.length);
    const raw=new Uint8Array(total);let off=0;for(const p of parts){raw.set(p,off);off+=p.length;}text=strFromU8(raw);
  }
  const d:unknown=JSON.parse(text);
  if(!plain(d)||d.app!=='ximi-os-private'||d.version!==1||typeof d.createdAt!=='string'||!Number.isFinite(Date.parse(d.createdAt)))throw new Error('这不是当前版本的西米 OS 私人备份。');
  return {app:d.app,version:d.version,createdAt:d.createdAt,prefs:safePrefs(d.prefs),life:validateGroup('life',d.life),media:validateGroup('media',d.media),chat:validateGroup('chat',d.chat),
    lists:rowGroup(d.lists,SNAPSHOT_KEYS),tables:rowGroup(d.tables,Object.fromEntries(SNAPSHOT_TABLES.map(t=>[t,'id'])))};
}
