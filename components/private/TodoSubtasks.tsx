import {useEffect,useRef,useState} from 'react';
import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {router} from 'expo-router';
import type {WorkspaceTodo} from '../../lib/todoWorkspace';
import {addSubtask,allSubtasks,deleteSubtask,setSubtaskDone,type Subtask} from '../../lib/todoSubtasks';
import {sendTodoToTimer} from '../../lib/timerHandoff';
import {useAppearance} from '../shell/Appearance';

export function TodoSubtasks({row}:{row:WorkspaceTodo}){
  const {item,date}=row,theme=useAppearance(),occurrence=item.repeat_type==='none'?'once':date;
  const [items,setItems]=useState<Subtask[]>([]),[input,setInput]=useState(''),[remove,setRemove]=useState<string|null>(null);
  const [error,setError]=useState(''),[ready,setReady]=useState(false),[busy,setBusy]=useState(false);
  const lock=useRef(false);
  useEffect(()=>{let active=true;void allSubtasks().then(values=>{if(active){setItems(values.filter(s=>s.todoId===item.id));setReady(true);}})
    .catch(()=>{if(active)setError('子任务暂时读取失败。');});return()=>{active=false;};},[item.id]);
  async function action(work:()=>Promise<Subtask[]>){
    if(lock.current||!ready)return; lock.current=true;setBusy(true);setError('');
    try{setItems(await work());}catch(e){setError(e instanceof Error?e.message:'保存失败。');}
    finally{lock.current=false;setBusy(false);}
  }
  const control=(id:string,label:string,fn:()=>void,disabled=busy)=><Pressable accessibilityRole="button" testID={id} disabled={disabled}
    style={styles.button} onPress={fn}><Text style={{color:theme.accent,fontSize:13,fontWeight:'600',opacity:disabled?.5:1}}>{label}</Text></Pressable>;
  const add=()=>{if(input.trim())void action(async()=>{const rows=await addSubtask(item.id,input);setInput('');return rows;});};
  return <View style={[styles.wrap,{borderColor:theme.line}]} testID="todo-subtasks-panel">
    <View style={styles.row}><Text style={[styles.title,{color:theme.text}]}>子任务 · {items.filter(s=>s.completedOn.includes(occurrence)).length}/{items.length}</Text>
      {control('todo-subtasks-time','带到时间页',()=>{sendTodoToTimer(item.content);router.navigate('/time');})}</View>
    {items.map(s=>{
      const done=s.completedOn.includes(occurrence);
      return <View key={s.id} style={styles.row}>
        <Pressable accessibilityRole="checkbox" accessibilityLabel={s.text} accessibilityState={{checked:done,disabled:busy}} aria-checked={done}
          testID={`todo-subtask-check-${s.id}`} disabled={busy} style={styles.button} onPress={()=>void action(()=>setSubtaskDone(item.id,s.id,occurrence,!done))}>
          <Text style={{color:theme.accent,fontSize:17}}>{done?'✓':'○'}</Text></Pressable>
        <Text style={{flex:1,color:theme.text,textDecorationLine:done?'line-through':'none'}}>{s.text}</Text>
        {control(`todo-subtask-remove-${s.id}`,remove===s.id?'确认移除':'移除',()=>{
          if(remove!==s.id){setRemove(s.id);return;}void action(async()=>{const rows=await deleteSubtask(item.id,s.id);setRemove(null);return rows;});
        })}
      </View>;
    })}
    <View style={styles.row}><TextInput testID="todo-subtasks-input" maxLength={120} style={[styles.input,{backgroundColor:theme.background,color:theme.text}]}
      value={input} onChangeText={setInput} placeholder="写一个小步骤" placeholderTextColor={theme.muted} onSubmitEditing={add}/>
      {control('todo-subtasks-add','添加',add,busy||!ready||!input.trim())}</View>
    {!!error&&<Text style={{color:theme.muted}} accessibilityLiveRegion="polite">{error}</Text>}
  </View>;
}
const styles=StyleSheet.create({
  wrap:{borderTopWidth:1,paddingHorizontal:8,paddingBottom:7},row:{flexDirection:'row',alignItems:'center',gap:7},
  title:{flex:1,fontSize:13,fontWeight:'600'},button:{minHeight:40,minWidth:29,justifyContent:'center',paddingHorizontal:5},
  input:{flex:1,minWidth:0,minHeight:40,paddingHorizontal:7,borderRadius:5},
});
