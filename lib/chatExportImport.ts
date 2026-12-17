import {Unzip,UnzipInflate,strFromU8} from 'fflate';
export type ImportedChatLine={id:string;conversation:string;title:string;text:string;at:string};
export type ChatImportPreview={rows:ImportedChatLine[];hidden:number;skipped:number};
const MAX_BYTES=24*1024*1024,MAX_TEXT=32_000,MAX_MESSAGES=35_000;
const blocked=/(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\bgh[pousr]_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b|\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{18,}\b|\bAKIA[A-Z0-9]{16}\b|\bBearer\s+[A-Za-z0-9._~-]{20,})/i;
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:null;
const safeId=(v:unknown)=>typeof v==='string'&&/^[\w:.-]{1,150}$/.test(v)?v:null;
function iso(v:unknown){
  const t=typeof v==='number'?new Date(v<1e11?v*1000:v):typeof v==='string'&&/^\d{4}-\d\d-\d\dT/.test(v)?new Date(v):null;
  return t&&Number.isFinite(+t)&&t.getUTCFullYear()>=2000&&t.getUTCFullYear()<=2100?t.toISOString():null;
}
function threadMessages(c:Obj):Obj[]{
  const mapping=obj(c.mapping),active=safeId(c.current_node);
  if(!mapping||!active)return [];
  const output:Obj[]=[],seen=new Set<string>();
  let id:string|null=active;
  while(id&&!seen.has(id)){
    seen.add(id);
    const node=Object.hasOwn(mapping,id)?obj(mapping[id]):null;if(!node)break;
    const message=obj(node.message);if(message)output.push({...message,nodeId:id});
    id=safeId(node.parent);
  }
  return output.reverse();
}
export function parseChatExport(json:string):ChatImportPreview {
  if(!json||json.length>MAX_BYTES)throw new Error('导出文件过大，单次上限 24 MB。');
  const data:unknown=JSON.parse(json), top=obj(data);
  const conversations=Array.isArray(data)?data:top&&Array.isArray(top.conversations)?top.conversations:null;
  if(!conversations||(!conversations.length&&Array.isArray(data))||conversations.length>35_000)throw new Error('请选择 ChatGPT 导出的 conversations.json。');
  const result:ChatImportPreview={rows:[],hidden:0,skipped:0}, seen=new Set<string>();
  for(const raw of conversations){
    const c=obj(raw);if(!c){result.skipped++;continue;}
    const conversation=safeId(c.conversation_id??c.id);
    if(!conversation||!obj(c.mapping) || !safeId(c.current_node)){result.skipped++;continue;}
    const t=typeof c.title==='string'?c.title.trim().slice(0,250):'';
    const title=t&&!blocked.test(t)?t:'未命名聊天';
    for(const message of threadMessages(c)){
      if(obj(message.author)?.role!=='user')continue;
      const meta=obj(message.metadata),content=obj(message.content);
      if(meta?.is_visually_hidden_from_conversation===true||meta?.is_user_system_message===true)continue;
      if(!content||!['text','multimodal_text'].includes(String(content.content_type))||!Array.isArray(content.parts))continue;
      const text=content.parts.filter((p):p is string=>typeof p==='string').join('\n').trim();
      if(!text)continue;
      if(blocked.test(text)){result.hidden++;continue;}
      const node=safeId(message.id)??safeId(message.nodeId);
      const at=iso(message.create_time);
      if(!node||!at||text.length>MAX_TEXT){result.skipped++;continue;}
      const id=`${conversation}:${node}`;
      if(seen.has(id))continue;
      if(result.rows.length===MAX_MESSAGES)throw new Error('这份导出超过 3.5 万条文字记录的单次上限。');
      seen.add(id);result.rows.push({id,conversation,title,text,at});
    }
  }
  return result;
}
/** Read only the standard conversation export; discard all other ZIP members. */
export function decodeChatExport(bytes:Uint8Array,name:string):string {
  if(bytes.byteLength>MAX_BYTES)throw new Error('导出文件过大，单次上限 24 MB。');
  if(!name.toLowerCase().endsWith('.zip'))return strFromU8(bytes).replace(/^\uFEFF/,'');
  let answer:string|undefined,error:Error|undefined,matched=false;
  const unzip=new Unzip(file=>{
    if(!/(?:^|\/)conversations\.json$/i.test(file.name))return;
    if(matched)throw new Error('压缩包有多份 conversations.json，请只选一份。');
    matched=true;
    if(file.originalSize!==undefined&&file.originalSize>MAX_BYTES)throw new Error('聊天文件解压后超过 24 MB。');
    let total=0;const parts:Uint8Array[]=[];
    file.ondata=(err,chunk,final)=>{
      if(err){error=err;return;}
      total+=chunk.length;
      if(total>MAX_BYTES){error=new Error('聊天文件解压后超过 24 MB。');file.terminate();throw error;}
      parts.push(chunk);
      if(final){
        const out=new Uint8Array(total);
        let pos=0;for(const part of parts){out.set(part,pos);pos+=part.length;}
        answer=strFromU8(out).replace(/^\uFEFF/,'');
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  for(let off=0;off<bytes.length;off+=4096)unzip.push(bytes.subarray(off,off+4096),off+4096>=bytes.length);
  if(error)throw error;
  if(!answer)throw new Error('压缩包里找不到 conversations.json。');
  return answer;
}
