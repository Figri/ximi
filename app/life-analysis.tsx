import {useCallback, useMemo, useRef, useState} from 'react';
import {FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {router,useFocusEffect} from 'expo-router';
import {SafeAreaView} from 'react-native-safe-area-context';
import {ProfileButton,useAppearance,useTabHome,type Appearance} from '../components/shell/Appearance';
import {LifePhoto} from '../components/life/LifePhoto';
import {useDataBus} from '../lib/dataBus';
import {lifeDay,parseLifeDate} from '../lib/lifeJournalModel';
import {readAnalysis} from '../lib/lifeAnalysisLocal';
import {collect,dateSpan,display,formats,group,has,measure,moveSpan,series,sleepComparison,
  type Finding,type Inputs,type Metric,type Period,type Sample,type Span} from '../lib/lifeAnalysis';

const periods:Period[]=['日','周','月','年','自选'];
const metrics=Object.keys(formats) as Metric[];
const label=({first,last}:Span)=>first===last?first:first+' 至 '+(first.slice(0,4)===last.slice(0,4)?last.slice(5):last);
const details:Partial<Record<Metric,string>>={
  time:'按 02:00 切分跨日记录。重叠时间在总计里只算一次。',
  sleep:'按醒来所属的生活日合计睡眠时长。来源为名称含「睡」的时间分类。',
  done:'按计划日统计截至当天的事项。重复事项逐日计算，收集箱单列。',
  habit:'按习惯打卡记录逐条计数，撤销的记录已排除。',
  exercise:'来自运动、跑步、步行、健身等时间分类。',
  water:'每杯 500 ml。旧版饮水记录只保留最近 120 天。',
  period:'只计已标记日期或明确的起止区间。未填结束日时仅计起始日。',
  cost:'只汇总消费动态中整条写作「支出 25 元」「实付 25」「花费 25」的金额。',
  tired:'仅统计「疲惫」「低动力」打点次数，未打点的日期留空。',
  meal:'每条饮食动态计一次。热量和营养只累计已填写部分。',
};
function presentation(rows:Sample[],m:Metric){
  const estimate=['kcal','carbs','protein','fat'].includes(m)&&rows.some(r=>has(r,m)&&r.estimated);
  return (estimate?'约 ':'')+display(measure(rows,m),m);
}
function sourcesFor(rows:Sample[],query:string):Finding[]{
  const posts=rows.filter(r=>r.post);
  const key=query.trim().toLowerCase();
  if(key){
    const refs=posts.filter(r=>r.note.toLowerCase().includes(key));
    return [{label:query,detail:new Set(refs.map(r=>r.day)).size+' 天 · '+refs.length+' 条',refs}];
  }
  const tags=new Map<string,Sample[]>();
  for(const r of posts){
    const words=new Set([...(r.note.match(/[#@][\w\u4e00-\u9fff]{1,20}/g)??[]),
      ...(r.note.match(/睡不着|失眠|出门|散步|上班|工作|学习|游戏|看剧|家务|运动|朋友|焦虑|开心|累|烦恼|担心|喜欢|想买|决定|灵感/g)??[])]);
    for(const w of words){const match=tags.get(w);if(match)match.push(r);else tags.set(w,[r]);}
  }
  return [...tags].map(([word,refs])=>({word,refs,count:new Set(refs.map(r=>r.day)).size}))
    .filter(v=>v.count>1).sort((a,b)=>b.count-a.count).slice(0,8)
    .map(({word,refs,count})=>({label:word,detail:count+' 天 · '+refs.length+' 条',refs}));
}
function breakdown(rows:Sample[],m:Metric):Finding[]{
  const tagged=rows.filter(r=>has(r,m)&&r.tag);
  if(!tagged.length)return [];
  const data=[...group(tagged,r=>r.tag!)].map(([tag,refs])=>({tag,refs,value:measure(refs,m)!})).sort((a,b)=>b.value-a.value);
  const total=data.reduce((n,r)=>n+r.value,0);
  return data.map(({tag,refs,value})=>({label:tag,detail:presentation(refs,m)+(total?' · '+Math.round(value*100/total)+'%':''),refs}));
}

export default function Analysis(){
  const tab=useTabHome(), theme=useAppearance();
  const s=useMemo(()=>styles(theme),[theme]);
  const version=useDataBus(st=>st.version);
  const scroll=useRef<ScrollView>(null);
  const [chart,setChart]=useState<'bars'|'calendar'>('bars');
  const [data,setData]=useState<Inputs|null>(null),[failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const [now,setNow]=useState(()=>new Date());
  const today=lifeDay(now);
  const [period,setPeriod]=useState<Period>('周');
  const [pinned,setPinned]=useState<Span|null>(null);
  const span=useMemo(()=>pinned??dateSpan(period,today),[pinned,period,today]);
  const [custom,setCustom]=useState<Span|null>(null),[error,setError]=useState('');
  const [selected,setSelected]=useState<Metric|null>(null);
  const [query,setQuery]=useState('');
  const [detail,setDetail]=useState<Finding|null>(null);
  useFocusEffect(useCallback(()=>{
    let active=true;
    setFailed(false);
    setDetail(null);
    void readAnalysis().then(v=>{if(active){setNow(new Date());setData(v);}})
      .catch(()=>{if(active){setData(null);setFailed(true);}});
    return ()=>{active=false;};
  },[version,retry]));
  const previous=useMemo(()=>moveSpan(period,span,-1),[period,span]);
  const rows=useMemo(()=>data?collect(data,span,now):[],[data,span,now]);
  const before=useMemo(()=>data?collect(data,previous,now):[],[data,previous,now]);
  const metric=selected??metrics.find(m=>rows.some(r=>has(r,m)))??'post';
  const trend=useMemo(()=>series(rows,span,metric),[rows,span,metric]);
  const calendar=chart==='calendar'&&period==='月';
  const daysOffset=(parseLifeDate(span.first)!.getDay()+6)%7;
  const current=useMemo(()=>rows.filter(r=>has(r,metric)),[rows,metric]);
  const prev=useMemo(()=>before.filter(r=>has(r,metric)),[before,metric]);
  const max=Math.max(0.01,...trend.map(t=>t.value??0));
  const days=new Set(current.map(r=>r.day)).size;
  const groups=useMemo(()=>breakdown(rows,metric),[rows,metric]);
  const topics=useMemo(()=>sourcesFor(rows,query),[rows,query]);
  const sleep=useMemo(()=>sleepComparison(rows),[rows]);
  const activeMetrics=useMemo(()=>metrics.filter(m=>rows.some(r=>has(r,m))||before.some(r=>has(r,m))),[rows,before]);
  const next=moveSpan(period,span,1);

  function switchTo(p:Period, dates:Span|null){
    setPeriod(p);setPinned(dates);setError('');setCustom(null);setSelected(null);
  }
  function apply(){
    if(!custom)return;
    try{
      if(custom.first<'1900-01-01'||custom.last>today)throw Error('日期范围为 1900-01-01 至 '+today);
      switchTo('自选',dateSpan('自选',custom.first,custom.last));
    }catch(e){setError(e instanceof Error?e.message:'请核对日期');}
  }
  const button=(id:string,text:string,action:()=>void,disabled=false)=>
    <Pressable testID={'analysis-'+id} accessibilityRole="button" disabled={disabled} style={[s.action,disabled&&{opacity:0.35}]} onPress={action}><Text style={s.link}>{text}</Text></Pressable>;
  const finding=(entry:Finding,id:string,ratio?:number)=><Pressable key={id} testID={'analysis-'+id}
    accessibilityRole="button" disabled={!entry.refs.length} onPress={()=>setDetail(entry)} style={s.finding}>
    <View style={s.row}><Text style={[s.body,{flex:1}]}>{entry.label}</Text>
      <Text style={s.meta}>{entry.detail}{entry.refs.length?'  ›':''}</Text></View>
    {ratio!=null&&<View style={s.track}><View style={{backgroundColor:theme.accent,height:5,width:(ratio*100+'%') as `${number}%`}}/></View>}
  </Pressable>;
  const source=(refs:Sample[],title:string)=>setDetail({label:title,detail:refs.length+' 条来源',refs});
  const total=groups.reduce((n,g)=>n+(measure(g.refs,metric)??0),0);
  return <SafeAreaView style={s.page} edges={tab?['top']:['top','bottom']}>
    <View style={[s.row,s.head]}>
      {!tab&&button('back','返回',()=>router.canGoBack()?router.back():router.replace('/'))}
      <Text style={s.title}>分析</Text><View style={s.row}>{button('current','本期',()=>switchTo(period==='自选'?'周':period,null))}<ProfileButton/></View>
    </View>
    <ScrollView ref={scroll} testID="analysis-scroll" keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingBottom:tab?110:36}}>
      <View style={s.box}>
        <View style={s.row}>{periods.map(p=><Pressable key={p} testID={'analysis-period-'+p} accessibilityRole="button"
          accessibilityState={{selected:custom?p==='自选':period===p}} style={[s.period,(custom?p==='自选':period===p)&&s.on]}
          onPress={()=>{if(p==='自选'){setCustom(span.last>today?{first:span.first,last:today}:span);setError('');}
            else switchTo(p,null);}}><Text style={s.body}>{p}</Text></Pressable>)}</View>
        {custom&&<>
          <View style={s.row}><TextInput style={s.input} accessibilityLabel="开始日期" testID="analysis-start" value={custom.first}
            placeholder="YYYY-MM-DD" maxLength={10} onChangeText={first=>setCustom({...custom,first})}/>
            <Text style={s.meta}>至</Text>
            <TextInput style={s.input} accessibilityLabel="结束日期" testID="analysis-end" value={custom.last}
              placeholder="YYYY-MM-DD" maxLength={10} onChangeText={last=>setCustom({...custom,last})}/>
            {button('apply','应用',apply)}</View>
          {!!error&&<Text testID="analysis-error" style={s.meta}>{error}</Text>}
        </>}
        <View style={s.row}>{button('prev','‹',()=>switchTo(period,previous),previous.first<'1900-01-01')}
          <Text testID="analysis-span" style={s.body}>{label(span)}</Text>
          {button('next','›',()=>switchTo(period,next),next.first>today)}</View>
      </View>
      {failed?<View style={s.box}><Text style={s.body}>本机记录读取失败</Text>{button('retry','重新读取',()=>setRetry(v=>v+1))}</View>:
      !data?<Text style={s.box}>正在读取本机数据…</Text>:<>
        {!rows.length&&<View style={s.box}><Text testID="analysis-empty" style={s.heading}>这个时段暂无记录</Text>
          <Text style={s.meta}>换个日期查看，或添加一条生活动态。</Text>
          {button('add','随手记录',()=>router.push({pathname:'/life',params:{compose:'1'}}))}</View>}
        {!!activeMetrics.length&&<View style={s.box}>
          <View style={s.row}><Text style={s.heading}>{formats[metric][0]}趋势</Text>
            {button('refs','查看来源  ›',()=>source(current,formats[metric][0]),!current.length)}</View>
          <Text testID="analysis-value" style={s.value}>{presentation(current,metric)}</Text>
          <Text style={s.meta}>{metric==='done'?'共安排 '+current.length+' 件，按计划日计 · ':''}
            {days?'有记录的日期共 '+days+' 天':'本期暂无该项记录'}</Text>
          <Pressable testID="analysis-compare" disabled={!prev.length} accessibilityRole="button"
            onPress={()=>source(prev,'上期 · '+label(previous))}>
            <Text style={s.meta}>上期 {label(previous)}　{presentation(prev,metric)}{prev.length?'  ›':''}</Text>
          </Pressable>
          {period==='月'&&<View style={s.row}>
            <Text style={s.meta}>{calendar?'颜色越深，记录值越高':'按日期对照'}</Text>
            {button('chart',calendar?'柱状图':'日历热力图',()=>setChart(calendar?'bars':'calendar'))}
          </View>}
          {calendar?<View style={{flexDirection:'row',flexWrap:'wrap'}}>
            {Array.from('一二三四五六日',w=><Text style={[s.tile,s.tick,{textAlign:'center'}]} key={w}>{w}</Text>)}
            {Array.from({length:daysOffset},(_,i)=><View key={i} style={s.tile}/>)}
            {trend.map(b=><Pressable testID={'analysis-day-'+b.key} accessibilityRole="button" disabled={!b.refs.length}
              accessibilityLabel={b.key+' '+presentation(b.refs,metric)} onPress={()=>source(b.refs,b.key+' · '+presentation(b.refs,metric))}
              key={b.key} style={[s.tile,{alignItems:'center',padding:2}]}>
              <View style={{borderRadius:4,width:'100%',height:40,justifyContent:'center',alignItems:'center',backgroundColor:theme.background}}>
                {b.value!=null&&<View style={[StyleSheet.absoluteFill,{backgroundColor:theme.accent,borderRadius:4,opacity:0.13+0.87*b.value/max}]}/>}
                <Text style={{fontSize:13,color:b.value==null?theme.muted:b.value/max>0.59?'white':theme.text}}>{Number(b.key.slice(-2))}</Text>
              </View>
            </Pressable>)}
          </View>:<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{flexGrow:1}}>
            {trend.map(b=><Pressable testID={'analysis-bar-'+b.key} accessibilityRole="button" disabled={!b.refs.length}
              accessibilityLabel={b.key+' '+presentation(b.refs,metric)} onPress={()=>source(b.refs,b.key+' · '+presentation(b.refs,metric))}
              key={b.key} style={s.bar}>
              <Text style={s.tick}>{b.value==null?'—':b.value===0?'0':b.value<0.1?'<0.1':Number(b.value.toFixed(1))}</Text>
              <View style={s.rail}><View style={{backgroundColor:theme.accent,width:'100%',height:b.value?Math.max(2,b.value*92/max):0}}/></View>
              <Text style={s.tick}>{b.label}</Text>
            </Pressable>)}
          </ScrollView>}
          <Text style={s.meta}>单位 · {formats[metric][1]}　{calendar?'点有颜色的日期查看记录':'横向滑动，点柱查看原记录'}</Text>
          {details[metric]&&<Text style={s.meta}>{details[metric]}</Text>}
          {['kcal','protein','carbs','fat'].includes(metric)&&<Text style={s.meta}>本期 {rows.filter(r=>has(r,'meal')).length} 条饮食中有 {current.length} 条填写了此项。约数含估算。</Text>}
          {groups.length>0&&<View>
            {groups.map(g=>finding(g,'group-'+g.label,total?(measure(g.refs,metric)??0)/total:0))}
            {metric==='time'&&<Text style={s.meta}>占比按各分类时长之和计算，跨分类重叠会分别计入。</Text>}
          </View>}
        </View>}
        {!!activeMetrics.length&&<View style={s.box}>
          <Text style={s.heading}>切换指标</Text>
          <View style={s.grid}>{activeMetrics.map(m=><Pressable key={m} accessibilityRole="button"
            accessibilityState={{selected:m===metric}} testID={'analysis-metric-'+m}
            onPress={()=>{setSelected(m);scroll.current?.scrollTo({y:0,animated:false});}} style={[s.cell,m===metric&&s.on]}>
            <Text style={s.meta}>{formats[m][0]}</Text><Text style={s.body}>{presentation(rows,m)}</Text>
          </Pressable>)}</View>
        </View>}
        <View style={s.box}>
          <Text style={s.heading}>记录里的线索</Text>
          <Pressable testID="analysis-sleep-state" accessibilityRole="button" disabled={!sleep.refs.length} onPress={()=>setDetail(sleep)}>
            <Text style={s.body}>{sleep.label}{sleep.refs.length?'  ›':''}</Text><Text style={s.meta}>{sleep.detail}</Text>
          </Pressable>
          <Text style={s.body}>多次提到</Text>
          <TextInput style={[s.input,{flex:undefined}]} testID="analysis-search" value={query} onChangeText={setQuery} maxLength={50}
            accessibilityLabel="查找提及" placeholder="人名、地点、烦恼或兴趣" placeholderTextColor={theme.muted}/>
          {topics.map((t,i)=>finding(t,'topic-'+i))}
          <Text style={s.meta}>按生活动态原文检索。默认列出跨天出现的常用词、#标签和 @称呼，仅表示提及。</Text>
        </View>
        <View style={s.box}><Text style={s.heading}>统计范围</Text>
          <Text style={s.meta}>本机记录，凌晨 02:00 换日。事项、身体和补记习惯沿用所选日期。未记录的指标显示「—」或隐藏，排除整理的动态跳过。数字随记录更新。</Text>
          <Text style={s.meta}>{metrics.filter(m=>!activeMetrics.includes(m)).map(m=>formats[m][0]).join('、')||'各项都有记录'}{activeMetrics.length<metrics.length?' · 暂无数据':''}</Text>
          {button('refresh','刷新数据',()=>setRetry(v=>v+1))}</View>
      </>}
    </ScrollView>
    {detail&&<Modal visible onRequestClose={()=>setDetail(null)} animationType="slide">
      <SafeAreaView style={s.page}>
        <View style={[s.row,s.head]}><Text numberOfLines={2} style={[s.heading,{flex:1}]}>{detail.label}</Text>{button('close','关闭',()=>setDetail(null))}</View>
        <FlatList data={detail.refs} keyExtractor={r=>r.key} testID="analysis-sources"
          ListHeaderComponent={<Text style={[s.meta,{margin:16}]}>{detail.detail}</Text>}
          renderItem={({item:r})=><View style={s.box}>
            <View style={s.row}><Text style={s.meta}>{r.day} · {r.source}</Text>
              {r.post&&button('diary-'+r.key,'当天日记  ›',()=>{setDetail(null);router.push({pathname:'/life-diary',params:{day:r.day}});})}</View>
            <Text style={s.body}>{r.title}</Text>
            {!!r.note&&<Text selectable style={s.body}>{r.note}</Text>}
            {!!r.post?.photos.length&&<View style={s.grid}>{r.post.photos.map(id=><LifePhoto id={id} key={id}/>)}</View>}
          </View>}/>
      </SafeAreaView>
    </Modal>}
  </SafeAreaView>;
}

const styles=(t:Appearance)=>StyleSheet.create({
  page:{flex:1,backgroundColor:t.background},
  head:{paddingHorizontal:16,paddingVertical:6,backgroundColor:t.card},
  row:{flexDirection:'row',alignItems:'center',gap:7,justifyContent:'space-between'},
  title:{fontFamily:t.titleFont,color:t.text,fontWeight:'700',fontSize:23},
  heading:{fontFamily:t.titleFont,color:t.text,fontWeight:'600',fontSize:18},
  box:{backgroundColor:t.card,paddingHorizontal:16,paddingVertical:12,marginBottom:8,gap:8},
  period:{minHeight:40,flex:1,alignItems:'center',justifyContent:'center',borderRadius:5},
  on:{backgroundColor:t.tint},
  input:{minHeight:42,flex:1,borderWidth:1,borderColor:t.line,borderRadius:5,paddingHorizontal:7,color:t.text,fontSize:14},
  action:{minHeight:40,minWidth:38,alignItems:'center',justifyContent:'center'},
  link:{color:t.accent,fontWeight:'600',fontSize:15},
  body:{fontSize:15,lineHeight:22,color:t.text},
  meta:{fontSize:13,lineHeight:20,color:t.muted},
  value:{color:t.accent,fontSize:28,lineHeight:36,fontWeight:'600',fontVariant:['tabular-nums']},
  tile:{width:'14.28%'},
  grid:{flexDirection:'row',flexWrap:'wrap',gap:6},
  cell:{width:'48%',minHeight:62,padding:8,borderRadius:4,borderWidth:StyleSheet.hairlineWidth,borderColor:t.line},
  bar:{flexGrow:1,minWidth:44,paddingHorizontal:2,alignItems:'center',gap:4},
  rail:{width:18,height:92,backgroundColor:t.background,justifyContent:'flex-end',borderRadius:3,overflow:'hidden'},
  tick:{fontSize:11,fontVariant:['tabular-nums'],lineHeight:17,color:t.muted},
  finding:{paddingVertical:10,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:t.line,gap:6},
  track:{height:5,backgroundColor:t.tint,borderRadius:3,overflow:'hidden'},
});
