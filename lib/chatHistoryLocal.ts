import {createAsyncStorage} from '@react-native-async-storage/async-storage';
import type {ImportedChatLine} from './chatExportImport';
const storage=createAsyncStorage('ximi_chat_history_v1');
const prefix='chat:';
let chain:Promise<unknown>=Promise.resolve();
export async function savedChatHistory():Promise<ImportedChatLine[]>{
  const keys=(await storage.getAllKeys()).filter(k=>k.startsWith(prefix));
  const result:ImportedChatLine[]=[];
  for(let i=0;i<keys.length;i+=100){
    const chunk=await storage.getMany(keys.slice(i,i+100));
    for(const val of Object.values(chunk))if(val){
      const p=JSON.parse(val) as ImportedChatLine;
      if(p&&typeof p.id==='string'&&typeof p.text==='string'&&Number.isFinite(Date.parse(p.at)))result.push(p);
    }
  }
  return result.sort((a,b)=>b.at.localeCompare(a.at));
}
export function retainChatExport(rows:ImportedChatLine[]):Promise<number>{
  const run=chain.then(async()=>{
    const prior=new Set(await storage.getAllKeys());let added=0;
    for(let i=0;i<rows.length;i+=100){
      const batch:Record<string,string>={};
      for(const row of rows.slice(i,i+100)){
        const k=prefix+row.id;
        if(!prior.has(k)){prior.add(k);batch[k]=JSON.stringify(row);added++;}
      }
      if(Object.keys(batch).length)await storage.setMany(batch);
    }
    return added;
  });
  chain=run.catch(()=>{});return run;
}
export function removeSavedChat(id:string):Promise<void>{
  const run=chain.then(()=>storage.removeItem(prefix+id));chain=run.catch(()=>{});return run;
}
