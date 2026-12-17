import AsyncStorage from '@react-native-async-storage/async-storage';
import {genId} from './timelogLocal';
export const SUBTASKS_KEY='ximi_todo_subtasks_v1';
export type Subtask={id:string;todoId:string;text:string;completedOn:string[]};
let queue:Promise<unknown>=Promise.resolve();
export async function allSubtasks():Promise<Subtask[]>{
  const raw=await AsyncStorage.getItem(SUBTASKS_KEY);
  if(raw===null)return [];
  const rows=JSON.parse(raw);
  if(!Array.isArray(rows)||rows.some(r=>!r||typeof r.id!=='string'||typeof r.todoId!=='string'||typeof r.text!=='string'||!Array.isArray(r.completedOn)))
    throw new Error('子任务暂时读取失败，旧记录已保留。');
  return rows;
}
function mutate(todoId:string,change:(rows:Subtask[])=>Subtask[]):Promise<Subtask[]>{
  const p=queue.then(async()=>{
    const all=await allSubtasks();
    const next=change(all.filter(s=>s.todoId===todoId));
    await AsyncStorage.setItem(SUBTASKS_KEY,JSON.stringify([...all.filter(s=>s.todoId!==todoId),...next]));
    return next;
  });
  queue=p.catch(()=>{});return p;
}
export const addSubtask=(todoId:string,label:string)=>mutate(todoId,rows=>{
  const text=label.trim();if(!text)return rows;
  if(rows.length>=20)throw new Error('一条事项最多二十个子任务。');
  return [...rows,{id:genId(),todoId,text:text.slice(0,120),completedOn:[]}];
});
export const setSubtaskDone=(todoId:string,id:string,occurrence:string,done:boolean)=>mutate(todoId,rows=>rows.map(r=>r.id===id?
  {...r,completedOn:done?[...new Set([...r.completedOn,occurrence])]:r.completedOn.filter(x=>x!==occurrence)}:r));
export const deleteSubtask=(todoId:string,id:string)=>mutate(todoId,rows=>rows.filter(r=>r.id!==id));
