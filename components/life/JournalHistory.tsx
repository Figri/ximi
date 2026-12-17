import {useEffect,useMemo,useState} from 'react';
import {FlatList,Modal,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useAppearance} from '../shell/Appearance';
import {LifePhoto} from './LifePhoto';
import {readJournalHistory} from '../../lib/lifeJournal';
import {calendarKeys,historyFilters,historyResults,parseLifeDate,shiftLifeDay,type JournalEntry,type HistoryFilter,type LifePost} from '../../lib/lifeJournalModel';

const ranges=['全部日期','近7天','本月','本年'] as const;
type Range=typeof ranges[number];

export function JournalHistory({day,posts,onPick,onClose}:{
  day:string;posts:LifePost[];onPick:(day:string)=>void;onClose:()=>void;
}){
  const theme=useAppearance();
  const [history,setHistory]=useState<JournalEntry[]>([]);
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState<HistoryFilter>('全部');
  const [range,setRange]=useState<Range>('全部日期');
  const [month,setMonth]=useState(day.slice(0,7));
  const [status,setStatus]=useState('读取日记…');
  useEffect(()=>{
    let active=true;
    readJournalHistory(posts).then(data=>{if(active){setHistory(data);setStatus('');}})
      .catch(()=>{if(active)setStatus('历史日记读取失败，请关闭后重试。');});
    return()=>{active=false;};
  },[posts]);
  const results=useMemo(()=>historyResults(history,query,filter,day).filter(r=>{
    if(range==='本年')return r.day.startsWith(day.slice(0,4));
    if(range==='本月')return r.day.startsWith(day.slice(0,7));
    if(range==='近7天')return r.day>=shiftLifeDay(day,-6)&&r.day<=day;
    return true;
  }),[history,query,filter,day,range]);
  const dates=new Map(results.map(r=>[r.day,r]));
  const keys=calendarKeys(month);
  const photoCount=results.reduce((n,r)=>n+r.photos.length,0);
  const postCount=results.reduce((n,r)=>n+r.posts.length,0);
  const counts=new Map<string,number>();
  for(const r of results)for(const post of r.posts)counts.set(post.kind,(counts.get(post.kind)??0)+1);
  const breakdown=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,4).map(([kind,n])=>kind+' '+n).join(' · ');
  function next(delta:number){
    const d=parseLifeDate(month+'-01')!;
    d.setMonth(d.getMonth()+delta);
    if(d.getFullYear()>9999||d.getFullYear()<1000)return;
    setMonth(String(d.getFullYear())+'-'+String(d.getMonth()+1).padStart(2,'0'));
  }
  function item(id:string,label:string,press:()=>void,selected=false){
    return <Pressable key={id} style={[s.chip,{backgroundColor:selected?theme.accent:theme.tint}]} accessibilityRole="button"
      accessibilityState={{selected}} testID={'life-history-'+id} onPress={press}>
      <Text style={{fontSize:13,color:selected?'white':theme.accent}}>{label}</Text>
    </Pressable>;
  }
  return <Modal visible animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={[s.screen,{backgroundColor:theme.background}]}>
      <View style={s.head}><Text style={{color:theme.text,fontSize:20,fontWeight:'700',fontFamily:theme.titleFont}}>日历与回忆</Text>{item('close','返回日记',onClose)}</View>
      <TextInput testID="life-history-query" style={[s.search,{backgroundColor:theme.card,color:theme.text}]}
        placeholderTextColor={theme.muted} placeholder="搜手写、旧日记、整理稿、动态或日期" value={query} onChangeText={setQuery}/>
      <FlatList data={results} testID="life-history-results" keyboardShouldPersistTaps="handled" keyExtractor={row=>row.day}
        ListHeaderComponent={<View style={{gap:8,paddingBottom:10}}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}}>
            {historyFilters.map(f=>item(f,f,()=>{setFilter(f);if(f==='那年今日')setRange('全部日期');},f===filter))}
          </ScrollView>
          <View style={s.head}>
            {item('prev','‹ 上月',()=>next(-1))}
            <Text style={{color:theme.text,fontSize:16,fontWeight:'600'}}>{month}</Text>
            {item('next','下月 ›',()=>next(1))}
          </View>
          <View style={[s.calendar,{backgroundColor:theme.card}]}>
            {Array.from('一二三四五六日').map(x=><Text key={x} style={[s.week,{color:theme.muted}]}>{x}</Text>)}
            {keys.map((k,i)=>{
              const match=dates.get(k);
              if(!k)return <View key={'blank'+i} style={s.cell}/>;
              return <Pressable key={k} onPress={()=>onPick(k)} accessibilityLabel={k+(match?' 有记录':'')} accessibilityRole="button" testID={'life-history-day-'+k}
                style={[s.cell,{backgroundColor:k===day?theme.tint:theme.card}]}>
                {filter==='照片'&&match?.photos[0]?<LifePhoto id={match.photos[0]} compact/>:null}
                <Text style={{fontSize:13,color:match?theme.accent:theme.muted,fontWeight:match?'700':'400'}}>{Number(k.slice(-2))}</Text>
                <View style={[s.dot,{backgroundColor:match?theme.accent:'transparent'}]}/>
              </Pressable>;
            })}
          </View>
          <Text style={{color:theme.muted,fontSize:12}}>圆点表示匹配的日期 · 点日期打开日记</Text>
          {filter!=='那年今日'&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:6}}>
            {ranges.map(r=>item(r,r,()=>setRange(r),r===range))}
          </ScrollView>}
          <Text style={{color:theme.muted,lineHeight:19}} testID="life-history-count">
            {status||('匹配 '+results.length+' 天 · 当日动态 '+postCount+' 条 · 照片 '+photoCount+' 张'+(breakdown?'\n'+breakdown:''))}
          </Text>
        </View>}
        ListEmptyComponent={!status?<Text style={{color:theme.muted}}>没有匹配的日记。</Text>:null}
        renderItem={({item:r})=><Pressable accessibilityRole="button" testID={'life-history-result-'+r.day}
          style={[s.row,{borderColor:theme.line}]} onPress={()=>onPick(r.day)}>
          {r.photos[0]&&<LifePhoto id={r.photos[0]}/>}
          <View style={{flex:1,gap:4}}>
            <Text style={{color:theme.accent,fontSize:13,fontWeight:'600'}}>{r.day}</Text>
            <Text style={{color:theme.text,lineHeight:21}} numberOfLines={3}>{r.preview}</Text>
          </View>
        </Pressable>}/>
    </SafeAreaView>
  </Modal>;
}
const s=StyleSheet.create({
  screen:{flex:1,paddingHorizontal:13,gap:10},head:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingTop:4},
  search:{minHeight:42,borderRadius:6,paddingHorizontal:10},chip:{paddingHorizontal:9,borderRadius:5,minHeight:36,justifyContent:'center'},
  row:{flexDirection:'row',gap:10,paddingVertical:11,borderTopWidth:StyleSheet.hairlineWidth},
  calendar:{flexDirection:'row',flexWrap:'wrap',borderRadius:6,overflow:'hidden',paddingVertical:4},
  cell:{width:'14.28%',minHeight:38,alignItems:'center',justifyContent:'center',gap:2,paddingVertical:2},
  dot:{width:4,height:4,borderRadius:2},week:{width:'14.28%',fontSize:12,textAlign:'center',paddingVertical:4},
});
