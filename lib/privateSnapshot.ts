import AsyncStorage,{createAsyncStorage} from '@react-native-async-storage/async-storage';
import {db,readTable} from './localdb';
import {SYNC_RESTORE_BLOCK,pauseOsSync} from './osSync';
import {mergeSnapshotRows,publicSnapshotKey,SNAPSHOT_KEYS,SNAPSHOT_PREFS,SNAPSHOT_TABLES,compactSnapshot,type Snapshot} from './privateSnapshotModel';
import {useDataBus} from './dataBus';

const spaces={life:createAsyncStorage('ximi_life_content_v1'),media:createAsyncStorage('ximi_life_media_v1'),chat:createAsyncStorage('ximi_chat_history_v1')};
const beforeRestore=createAsyncStorage('ximi_private_restore_checkpoint_v1');
type Rows=Record<string,unknown>[];
const LOCAL_CHUNK=200_000;
async function readList(key:string):Promise<Rows>{
  const raw=await AsyncStorage.getItem(key);if(raw===null)return [];
  const rows=JSON.parse(raw);
  if(!Array.isArray(rows)||rows.some(r=>!r||typeof r!=='object'))throw new Error('本机记录暂时无法读取，备份操作已取消。');
  return rows;
}
async function readGroup(group:keyof typeof spaces){
  const store=spaces[group], keys=(await store.getAllKeys()).filter(k=>publicSnapshotKey(group,k));
  const result:Record<string,string>={};
  for(let i=0;i<keys.length;i+=40){
    const batch=await store.getMany(keys.slice(i,i+40));
    for(const[k,v]of Object.entries(batch))if(v!==null)result[k]=v;
  }
  return result;
}
export async function makePrivateSnapshot(includeHistory=false):Promise<Snapshot>{
  const lists:Snapshot['lists']={}, tables:Snapshot['tables']={}, prefs:Record<string,string>={};
  for(const key of SNAPSHOT_PREFS){const value=await AsyncStorage.getItem(key);if(value!==null)prefs[key]=value;}
  for(const key of Object.keys(SNAPSHOT_KEYS))lists[key]=await readList(key);
  for(const key of SNAPSHOT_TABLES)tables[key]=await readTable(key);
  const [life,media,chat]=await Promise.all([readGroup('life'),readGroup('media'),includeHistory?readGroup('chat'):{}]);
  return {app:'ximi-os-private',version:1,createdAt:new Date().toISOString(),life,media,chat,lists,tables,prefs};
}
export function snapshotCount(s:Snapshot):number{
  return Object.keys(s.life).length+Object.keys(s.chat).length+Object.keys(s.prefs??{}).length+Object.values(s.lists).reduce((n,x)=>n+x.length,0)+Object.values(s.tables).reduce((n,x)=>n+x.length,0);
}
async function saveCheckpoint(snapshot:Snapshot){
  const text=compactSnapshot(snapshot),stamp=new Date().toISOString(), keys:string[]=[];
  for(let i=0;i<text.length;i+=LOCAL_CHUNK){
    const key='part:'+stamp+':'+i;
    await beforeRestore.setItem(key,text.slice(i,i+LOCAL_CHUNK));keys.push(key);
  }
  const previous=await beforeRestore.getItem('latest');
  await beforeRestore.setItem('latest',JSON.stringify(keys));
  if(previous){
    try{
      const old=JSON.parse(previous);
      if(Array.isArray(old)&&old.every(k=>typeof k==='string'&&k.startsWith('part:')))await beforeRestore.removeMany(old);
    }catch{} // Orphaned prior checkpoint doesn't affect the verified newest copy.
  }
}
export async function readPrivateRecoveryCopy():Promise<string|null>{
  const raw=await beforeRestore.getItem('latest');if(!raw)return null;
  const keys=JSON.parse(raw) as string[];
  const chunks:string[]=[];
  for(const k of keys){
    const part=await beforeRestore.getItem(k);
    if(part===null)throw new Error('恢复前的留底文件不完整。');
    chunks.push(part);
  }
  return chunks.join('');
}
let restoring=false;
export async function mergePrivateSnapshot(incoming:Snapshot){
  if(restoring)throw new Error('已有备份正在恢复。');
  restoring=true;
  try{
    // A safety copy must succeed before any record is changed.
    await saveCheckpoint(await makePrivateSnapshot(true));
    await pauseOsSync();
    await AsyncStorage.setItem(SYNC_RESTORE_BLOCK,new Date().toISOString());
    let added=0,kept=0;
    for(const key of SNAPSHOT_PREFS){
      const value=incoming.prefs?.[key];if(value===undefined)continue;
      if(await AsyncStorage.getItem(key)!==null){kept++;continue;}
      await AsyncStorage.setItem(key,value);added++;
    }
    for(const group of ['media','life','chat'] as const){
      const store=spaces[group];
      for(const [key,value]of Object.entries(incoming[group])){
        if(!publicSnapshotKey(group,key))continue;
        if(await store.getItem(key)!==null){kept++;continue;}
        await store.setItem(key,value);added++;
      }
    }
    for(const [key,identity]of Object.entries(SNAPSHOT_KEYS)){
      const rows=incoming.lists[key];if(!rows?.length)continue;
      const result=mergeSnapshotRows(await readList(key),rows,identity,row=>key==='todo_items_v1'
        ?{...row,reminder_enabled:false}:key==='schedule_items_v1'?{...row,remind_at:null}:row);
      if(result.added.length)await AsyncStorage.setItem(key,JSON.stringify(result.rows));
      added+=result.added.length;kept+=result.kept;
    }
    for(const key of SNAPSHOT_TABLES){
      const rows=incoming.tables[key];if(!rows?.length)continue;
      const result=mergeSnapshotRows(await readTable(key),rows,'id');
      if(result.added.length){
        const {error}=await db.from(key).insert(result.added);
        if(error)throw new Error(`合并 ${key} 时出错。已有记录均保留，重试会跳过已导入项。`);
      }
      added+=result.added.length;kept+=result.kept;
    }
    useDataBus.getState().bump();return {added,kept};
  }finally{restoring=false;}
}
