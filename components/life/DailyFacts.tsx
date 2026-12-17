import {useEffect,useMemo,useState} from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import type {TimeCategory} from '../../types';
import {loadLogs,readList} from '../../lib/timelogLocal';
import {loadItems,loadCompletions} from '../../lib/todoLocal';
import {diaryIntervals,lifeDay,lifeClock,nutritionSummary,type LifePost} from '../../lib/lifeJournalModel';
import {useAppearance} from '../shell/Appearance';

async function readFacts(day:string){
  const [logs,categories,todos,events]=await Promise.all([loadLogs(),readList<TimeCategory>('timelog_categories_v1'),loadItems(),loadCompletions()]);
  const {intervals,minutes}=diaryIntervals(day,logs,categories??[]);
  const repeated=new Map(todos.filter(t=>t.repeat_type!=='none').map(t=>[t.id,t.content]));
  const done=todos.flatMap(t=>t.repeat_type==='none'&&t.done&&t.completed_at&&lifeDay(t.completed_at)===day?[{text:t.content,at:t.completed_at}]:[]);
  for(const event of events){
    const text=repeated.get(event.todo_id);
    if(text&&event.created_at&&lifeDay(event.created_at)===day)done.push({text,at:event.created_at});
  }
  return {intervals,minutes,done:done.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))};
}
export function DailyFacts({day,entries,version}:{day:string;entries:LifePost[];version:number}){
  const t=useAppearance();
  const [facts,setFacts]=useState<Awaited<ReturnType<typeof readFacts>>|null>(null);
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>{
    let active=true;
    readFacts(day).then(data=>{if(active)setFacts(data);}).catch(()=>{if(active)setFacts(null);});
    return()=>{active=false;};
  },[day,version]);
  const lines=useMemo(()=>{
    const rows=entries.filter(p=>!p.exclude);
    const counts=new Map<string,number>();
    rows.forEach(p=>counts.set(p.kind,(counts.get(p.kind)??0)+1));
    return [[...counts].map(([kind,n])=>kind+' '+n+' 条').join(' · '),nutritionSummary(rows)].filter(Boolean);
  },[entries]);
  const label=[facts?.intervals.length?'计时 '+facts.minutes+' 分钟':'',facts?.done.length?'完成事项 '+facts.done.length+' 项':''].filter(Boolean).join(' · ');
  return <View style={{gap:4}}>
    <Text style={[s.meta,{color:t.muted}]}>本机整理 · 凌晨 2 点至次日 2 点前 · 错过时下次打开补齐</Text>
    {lines.map(text=><Text key={text} style={[s.meta,{color:t.text}]}>{text}</Text>)}
    {!!label&&<Pressable accessibilityRole="button" testID="life-facts-toggle" onPress={()=>setExpanded(x=>!x)} style={{paddingVertical:7}}>
      <Text style={{color:t.accent,fontWeight:'600'}}>{label} · {expanded?'收起':'看明细'}</Text>
    </Pressable>}
    {expanded&&facts&&<View testID="life-facts-detail" style={{gap:4}}>
      {facts.intervals.length>0&&<Text style={[s.meta,{color:t.muted}]}>时间记录 · 跨日分段，重叠只计一次</Text>}
      {facts.intervals.map(({from,to,name},i)=><Text key={'time'+i} style={[s.meta,{color:t.text}]}>{lifeClock(from)} 至 {lifeClock(to)}　{name}</Text>)}
      {facts.done.length>0&&<Text style={[s.meta,{color:t.muted}]}>事项 · 按勾选时间</Text>}
      {facts.done.map(({text,at},i)=><Text key={'todo'+i} style={[s.meta,{color:t.text}]}>{lifeClock(at)}　{text}</Text>)}
    </View>}
  </View>;
}
const s=StyleSheet.create({meta:{fontSize:13,lineHeight:19}});
