import {createAsyncStorage} from '@react-native-async-storage/async-storage';
import {db} from './localdb';
import type {Fragment} from './fragments';
import {genId} from './timelogLocal';
import {loadDiaries} from './scheduleLocal';
import {buildLocalDraft, LIFE_KINDS, lifeDay,parseLifeDate,type JournalEntry,type LifePost,type LocalDraft} from './lifeJournalModel';

const POST='ximi_life_post_v1:', DRAFT='ximi_life_draft_v1:';
const lifeStore=createAsyncStorage('ximi_life_content_v1');
const media=createAsyncStorage('ximi_life_media_v1');
let writes:Promise<unknown>=Promise.resolve();
const serial=<T>(work:()=>Promise<T>):Promise<T>=>{const p=writes.then(work);writes=p.catch(()=>{});return p;};
async function readPosts():Promise<LifePost[]> {
  const keys=(await lifeStore.getAllKeys()).filter(k=>k.startsWith(POST));
  if(!keys.length)return [];
  const batches=await Promise.all(Array.from({length:Math.ceil(keys.length/150)},(_,i)=>lifeStore.getMany(keys.slice(i*150,i*150+150))));
  return batches.flatMap(batch=>Object.values(batch).flatMap(raw=>{
    // A concurrent delete can race a read-only feed refresh.
    if(raw==null)return [];
    const p=JSON.parse(raw) as LifePost|null;
    if(!p||typeof p.id!=='string'||typeof p.text!=='string'||!Number.isFinite(Date.parse(p.at))||
      !LIFE_KINDS.includes(p.kind)||!Array.isArray(p.photos)||p.photos.some(x=>typeof x!=='string')||p.source!=='manual'){
      throw new Error('生活记录暂时无法读取，原内容已保留');
    }
    return [p];
  }));
}
export async function listLifePosts():Promise<LifePost[]> {
  const [manual,legacy]=await Promise.all([readPosts(),db.from('fragments').select('*').order('at',{ascending:false})]);
  if(legacy.error)throw new Error(legacy.error.message);
  const older=((legacy.data??[]) as Fragment[]).filter(f=>typeof f.text==='string'&&Number.isFinite(Date.parse(f.at)))
    .map((f):LifePost=>({id:`fragment:${f.id}`,text:f.text,at:f.at,kind:f.face||f.state?'心情':'日常',photos:[],source:'fragment'}));
  return [...manual,...older];
}
// Keep each database value small for Android cursor windows. Publish the manifest last.
const CHUNK=480000, MAX_PARTS=24;
const partKey=(id:string,i:number)=>id+'.chunk.'+i;
function partCount(raw:string|null){
  if(!raw?.startsWith('chunks:'))return 0;
  const n=Number(raw.slice(7));
  if(!Number.isInteger(n)||n<1||n>MAX_PARTS)throw new Error('照片分段无法读取');
  return n;
}
export async function readLifePhoto(id:string){
  const raw=await media.getItem(id),n=partCount(raw);
  if(!n)return raw?.startsWith('data:image/')?raw:null;
  const chunks:string[]=[];
  for(let i=0;i<n;i++){
    const value=await media.getItem(partKey(id,i));
    if(!value)return null;
    chunks.push(value);
  }
  return chunks[0].startsWith('data:image/')?chunks.join(''):null;
}
async function erasePhoto(id:string){
  const n=partCount(await media.getItem(id));
  for(let i=0;i<n;i++)await media.removeItem(partKey(id,i));
  await media.removeItem(id);
}
export async function saveLifePhoto(base64:string,mime:string):Promise<string>{
  if(!base64)throw new Error('未读取到照片，请重新选取。');
  const id=genId();
  const safe=base64.startsWith('/9j/')?'image/jpeg':/^image\/(jpeg|jpg|png|webp|gif|heic)$/i.test(mime)?mime:'image/jpeg';
  const data='data:'+safe+';base64,'+base64,n=Math.ceil(data.length/CHUNK);
  if(n>MAX_PARTS)throw new Error('单张照片超过 8 MB，请换一张较小的照片。');
  try{
    if(n===1)await media.setItem(id,data);
    else {
      for(let i=0;i<n;i++)await media.setItem(partKey(id,i),data.slice(i*CHUNK,(i+1)*CHUNK));
      await media.setItem(id,'chunks:'+n);
    }
    return id;
  }catch{
    for(let i=0;i<n;i++)await media.removeItem(partKey(id,i)).catch(()=>{});
    throw new Error('照片保存失败，请检查剩余存储空间。');
  }
}
export const putLifePost=(input:Omit<LifePost,'id'|'source'>,id?:string)=>serial(async()=>{
  const current=await readPosts();
  if(!id&&input.origin==='chatgpt_import'&&input.importKey){
    const prior=current.find(p=>p.origin==='chatgpt_import'&&p.importKey===input.importKey);
    if(prior)return prior;
  }
  if(id&&!current.some(p=>p.id===id))throw new Error('这条记录已经移除');
  if(!input.text.trim()&&!input.photos.length&&!input.food)throw new Error('写一句话或选一张照片');
  if(!Number.isFinite(Date.parse(input.at)))throw new Error('日期或时间无效');
  const prior=current.find(p=>p.id===id);
  const post:LifePost={...prior,...input,text:input.text.trim(),id:id??genId(),source:'manual'};
  await lifeStore.setItem(POST+post.id,JSON.stringify(post));
  for(const photo of prior?.photos??[])if(!post.photos.includes(photo))await erasePhoto(photo).catch(()=>{});
  return post;
});
export const dropLifePost=(id:string)=>serial(async()=>{
  const rows=await readPosts();
  const target=rows.find(p=>p.id===id);if(!target)return;
  await lifeStore.removeItem(POST+id);
  for(const photo of target.photos)await erasePhoto(photo).catch(()=>{});
});
export const releaseUnusedPhotos=(ids:string[])=>serial(async()=>{
  if(!ids.length)return;
  const used=new Set((await readPosts()).flatMap(p=>p.photos));
  const notes=(await lifeStore.getAllKeys()).filter(k=>k.startsWith(NOTE_PHOTOS));
  for(const key of notes)for(const id of await readNotePhotos(key.slice(NOTE_PHOTOS.length)))used.add(id);
  for(const id of ids)if(!used.has(id))await erasePhoto(id).catch(()=>{});
});
const noteKey=(day:string)=>`ximi_life_handwritten_v1:${day}`;
export const readHandwritten=async(day:string)=>await lifeStore.getItem(noteKey(day))??'';
export const saveHandwritten=(day:string,text:string)=>serial(()=>lifeStore.setItem(noteKey(day),text));
export const appendDraftToHandwritten=(day:string,text:string,expected?:string)=>serial(async()=>{
  const before=await readHandwritten(day);
  if(expected!==undefined&&before!==expected)throw new Error('手写内容有变化，请保存后再追加。');
  if(before===text||before.endsWith('\n\n'+text))return before;
  const result=before.trim()?before+'\n\n'+text:text;
  if(result.length>32000)throw new Error('追加后将超过 32000 字，请精简整理稿后重试。');
  await lifeStore.setItem(noteKey(day),result);return result;
});
export async function getLifeDraft(day:string):Promise<LocalDraft|null> {
  const raw=await lifeStore.getItem(DRAFT+day);
  if(raw===null)return null;
  const draft=JSON.parse(raw) as LocalDraft;
  if(!draft||typeof draft.text!=='string'||!['local','edited','dismissed'].includes(draft.origin)||typeof draft.signature!=='string'){
    throw new Error('整理稿暂时无法读取，原内容已保留');
  }
  return draft;
}
export const editLifeDraft=(day:string,text:string|null,model?:string)=>serial(async()=>{
  await getLifeDraft(day); // Keep an unreadable existing draft intact.
  const next:LocalDraft={text:text??'',model:text===null?undefined:model,origin:text===null?'dismissed':'edited',signature:'',updatedAt:new Date().toISOString()};
  await lifeStore.setItem(DRAFT+day,JSON.stringify(next));return next;
});
export const refreshLifeDrafts=(posts:LifePost[],today:string,forceDay?:string)=>serial(async()=>{
  const byDay=new Map<string,LifePost[]>();
  for(const p of posts){
    const day=lifeDay(p.at);
    if(forceDay?day!==forceDay:day>=today)continue;
    const list=byDay.get(day)??[];list.push(p);byDay.set(day,list);
  }
  if(forceDay&&!byDay.has(forceDay))byDay.set(forceDay,[]);
  // Recheck days whose original source records have since been removed.
  if(!forceDay){
    for(const key of await lifeStore.getAllKeys()){
      if(!key.startsWith(DRAFT))continue;
      const day=key.slice(DRAFT.length);
      if(day<today&&!byDay.has(day))byDay.set(day,[]);
    }
  }
  let picked:LocalDraft|null=null;
  const updates:Record<string,string>={};
  for(const [day,rows] of byDay){
    const draft=await getLifeDraft(day);
    if(draft&&draft.origin!=='local'&&!forceDay)continue;
    const next=buildLocalDraft(rows);
    if(draft?.origin==='local'&&draft.signature===next.signature){picked=draft;continue;}
    if(!next.text&&!draft)continue;
    picked={...next,origin:'local',updatedAt:new Date().toISOString()};
    updates[DRAFT+day]=JSON.stringify(picked);
  }
  if(Object.keys(updates).length)await lifeStore.setMany(updates);
  return forceDay?picked:null;
});

export async function readLegacyDiary(day:string):Promise<string> {
  return (await loadDiaries()).find(d=>d.date===day)?.content??'';
}

const NOTE_PHOTOS='ximi_life_note_photos_v1:';
function parsePhotos(raw:string|null){
  const photos=raw==null?[]:JSON.parse(raw);
  if(!Array.isArray(photos)||photos.some(id=>typeof id!=='string'))throw new Error('日记照片列表无法读取，原内容已保留。');
  return photos as string[];
}
export async function readNotePhotos(day:string){
  return parsePhotos(await lifeStore.getItem(NOTE_PHOTOS+day));
}
export const changeNotePhotos=(day:string,added:string[],removed?:string)=>serial(async()=>{
  const photos=await readNotePhotos(day);
  const next=[...new Set([...photos.filter(id=>id!==removed),...added])];
  if(next.length>9)throw new Error('每篇手写日记最多九张照片。');
  await lifeStore.setItem(NOTE_PHOTOS+day,JSON.stringify(next));
  if(removed&&photos.includes(removed))await erasePhoto(removed).catch(()=>{});
  return next;
});

// No separate persistent search index: a removal or edit is visible on the next open.
export const readJournalHistory=(posts:LifePost[])=>serial(async()=>{
  const entries=new Map<string,JournalEntry>();
  const entry=(day:string)=>{
    const current=entries.get(day)??{day,note:'',draft:'',legacy:'',photos:[],posts:[]};
    entries.set(day,current);
    return current;
  };
  for(const post of posts)entry(lifeDay(post.at)).posts.push(post);
  for(const old of await loadDiaries())if(parseLifeDate(old.date))entry(old.date).legacy=old.content;
  const prefixes=[noteKey(''),DRAFT,NOTE_PHOTOS];
  const keys=(await lifeStore.getAllKeys()).filter(k=>prefixes.some(prefix=>k.startsWith(prefix)));
  for(let i=0;i<keys.length;i+=40){
    const batch=await lifeStore.getMany(keys.slice(i,i+40));
    for(const [key,raw] of Object.entries(batch)){
      if(!raw)continue;
      const day=key.slice(-10);
      if(!parseLifeDate(day))continue;
      if(key===noteKey(day))entry(day).note=raw;
      if(key===NOTE_PHOTOS+day)entry(day).photos=parsePhotos(raw);
      if(key===DRAFT+day){
        const draft=JSON.parse(raw) as LocalDraft;
        if(draft.origin!=='dismissed'&&typeof draft.text==='string')entry(day).draft=draft.text;
      }
    }
  }
  return [...entries.values()];
});
