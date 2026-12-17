import type { Card, Completion, TimeCategory, TimeLog, TodoCompletion, TodoItem } from '../types';
import type { BodyRecord } from './body';
import type { StateEvent } from './states';
import { CUP_ML, type WaterEntry } from './waterPlan';
import { lifeClock, lifeDateKey, lifeDay, parseLifeDate, shiftLifeDay, type LifePost } from './lifeJournalModel';

export type Period = '日' | '周' | '月' | '年' | '自选';
export type Span = { first:string; last:string };
export function dateSpan(period: Period, anchor:string, end=anchor):Span {
  const date = parseLifeDate(anchor);
  if (!date || !parseLifeDate(end) || anchor>end) throw new Error('请填写有效的起止日期，格式为 YYYY-MM-DD');
  if (period==='自选') {
    if (end>shiftLifeDay(anchor,1095)) throw new Error('一次可查看 1096 天，请缩短日期范围');
    return {first:anchor,last:end};
  }
  if (period==='日') return {first:anchor,last:anchor};
  if (period==='周') {
    const first=shiftLifeDay(anchor,-((date.getDay()+6)%7));
    return {first,last:shiftLifeDay(first,6)};
  }
  const year=date.getFullYear(), month=date.getMonth();
  return period==='年' ? {first:year+'-01-01',last:year+'-12-31'} :
    {first:anchor.slice(0,7)+'-01',last:lifeDateKey(new Date(year,month+1,0))};
}
export function moveSpan(period:Period, span:Span, step:1|-1):Span {
  const edge=step<0?shiftLifeDay(span.first,-1):shiftLifeDay(span.last,1);
  if (period!=='自选') return dateSpan(period,edge);
  const width=Math.round((Date.parse(span.last)-Date.parse(span.first))/86400000);
  return step<0?{first:shiftLifeDay(edge,-width),last:edge}:{first:edge,last:shiftLifeDay(edge,width)};
}
export const formats = {
  post:['生活','条'], time:['时间','分钟'], done:['事项完成','件'], habit:['习惯','次'],
  sleep:['睡眠','分钟'], exercise:['运动','分钟'], mood:['状态','次'], tired:['疲惫或低动力','次'],
  water:['饮水','ml'], weight:['体重均值','kg'], period:['经期记录','天'], photo:['照片','张'],
  meal:['饮食','条'], kcal:['热量','千卡'], protein:['蛋白质','g'], carbs:['碳水','g'], fat:['脂肪','g'],
  cost:['明确支出','元'],
} as const;
export type Metric=keyof typeof formats;
export type Sample={
  key:string; day:string; source:'生活'|'时间'|'事项'|'状态'|'身体'|'饮水'|'习惯';
  title:string; note:string; values:Partial<Record<Metric,number>>;
  tag?:string; estimated?:boolean; post?:LifePost; interval?:[number,number]; dateTime?:number;
};
export type Inputs={
  posts:LifePost[]; logs:TimeLog[]; categories:TimeCategory[];
  items:TodoItem[]; checks:TodoCompletion[]; cards:Card[]; habits:Completion[];
  states:StateEvent[]; water:WaterEntry[]; body:(BodyRecord & {checked?:boolean})[];
  occurs:(item:TodoItem,date:Date)=>boolean;
};
export const has = (r:Sample,m:Metric) => r.values[m]!=null;
const valid = (s:string) => typeof s==='string' && Number.isFinite(Date.parse(s));
const nutrition=['kcal','protein','carbs','fat'] as const;
const between=(day:string,span:Span)=>day>=span.first&&day<=span.last;

export function collect(input:Inputs, span:Span, now:Date):Sample[] {
  const rows:Sample[]=[];
  const today=lifeDay(now);
  const days:string[]=[];
  for(let d=span.first;d<=span.last&&d<=today;d=shiftLifeDay(d,1))days.push(d);
  if(!days.length)return [];
  const range={first:span.first,last:days[days.length-1]};
  const earliest=+parseLifeDate(range.first)!;
  const boundary=+parseLifeDate(shiftLifeDay(range.last,1))!;
  const latest=Math.min(+now,boundary);
  const within=(at:string)=>valid(at)&&Date.parse(at)>=earliest&&Date.parse(at)<=+now&&Date.parse(at)<boundary;
  for(const p of input.posts){
    if(!p||p.exclude||!within(p.at)) continue;
    const values:Sample['values']={post:1};
    if(p.photos.length)values.photo=p.photos.length;
    const notes:string[]=[];
    if(p.kind==='饮食'){
      values.meal=1;
      if (p.food){
        const parts=[p.food.meal,p.food.name].filter(Boolean);
        for (const key of nutrition) {
          const v=p.food[key];
          if(typeof v==='number'&&Number.isFinite(v)&&v>=0){
            values[key]=v;
            parts.push(formats[key][0]+v+formats[key][1]);
          }
        }
        if(parts.length)notes.push((p.food.estimated?'含估算 · ':'')+parts.join(' · '));
      }
    }
    // Only explicit standalone bookkeeping lines count. Prices or plans embedded in prose never count.
    if(p.kind==='消费'){
      const line=p.text.trim().match(/^(?:支出|实付|花费)[\s:：]*[¥￥]?(\d{1,9}(?:\.\d{1,2})?)\s*元?\s*$/);
      if(line)values.cost=Number(line[1]);
    }
    if(p.text)notes.push(p.text);
    rows.push({key:'post:'+p.id,day:lifeDay(p.at),source:'生活',tag:p.kind,
      title:lifeClock(p.at)+' · '+p.kind+(p.origin==='chatgpt_import'?' · ChatGPT':''),
      note:notes.join('\n'),values,post:p,estimated:p.kind==='饮食'&&p.food?.estimated,dateTime:Date.parse(p.at)});
  }
  const category=new Map(input.categories.map(c=>[c.id,c.name]));
  for(const l of input.logs){
    if(!l||!valid(l.start_time)||!valid(l.end_time))continue;
    const a=Date.parse(l.start_time),b=Date.parse(l.end_time);
    if(a>=b||a>=latest||b<earliest)continue;
    const name=category.get(l.category_id??'')||'未分类';
    const title=name+' · '+lifeClock(l.start_time)+'–'+lifeClock(l.end_time);
    const note=l.description??'';
    const ref={source:'时间' as const,tag:name,title,note,dateTime:a};
    // Time allocation clips to the life day. Sleep is a second lens on the same record, by wake-up day.
    if(/睡/.test(name)&&b<=+now&&between(lifeDay(l.end_time),range)){
      rows.push({...ref,key:'sleep:'+l.id,day:lifeDay(l.end_time),values:{sleep:(b-a)/60000},interval:[a,b]});
    }
    let from=Math.max(earliest,a);
    while(from<Math.min(b,latest)){
      const day=lifeDay(new Date(from));
      const to=Math.min(b,latest,+parseLifeDate(shiftLifeDay(day,1))!);
      if(!(to>from))break;
      const values:Sample['values']={time:(to-from)/60000};
      if(/^(运动|健身|散步|锻炼|跑步|步行|瑜伽|骑行)$/.test(name))values.exercise=values.time;
      rows.push({...ref,key:'time:'+l.id+':'+day,day,values,interval:[from,to],
        note:[note,from!==a||to!==b?'本日计入 '+display(values.time!,'time'):''].filter(Boolean).join('\n')});
      from=to;
    }
  }
  const checks=new Set(input.checks.filter(Boolean).map(c=>c.todo_id+':'+c.date));
  const dates=days.map(day=>({day,date:parseLifeDate(day)!}));
  for(const item of input.items){
    if(!item||item.inbox||!parseLifeDate(item.date)||item.date>range.last)continue;
    const once=item.repeat_type==='none';
    if(once&&!between(item.date,range))continue;
    for(const {day,date} of once?[{day:item.date,date:parseLifeDate(item.date)!}]:dates){
      if(!input.occurs(item,date))continue;
      const done=once?item.done:checks.has(item.id+':'+day);
      rows.push({key:'todo:'+item.id+':'+day,day,source:'事项',values:{done:done?1:0},
        title:done?'已完成':day<today?'到期未完成':'待完成',note:item.content});
    }
  }
  const cards=new Map(input.cards.map(c=>[c.id,c]));
  for(const h of input.habits){
    if(!h||h.undone||!valid(h.completed_at))continue;
    const day=h.record_date||lifeDay(h.completed_at), card=cards.get(h.card_id);
    if(!card||card.type!=='habit'||card.display_type==='todo'||!between(day,range))continue;
    rows.push({key:'habit:'+h.id,day,source:'习惯',tag:card.name,title:card.name,note:h.notes??'',values:{habit:1}});
  }
  for(const s of input.states){
    if(!s||!s.state||!within(s.at))continue;
    const tired=s.state==='疲惫'||s.state==='低动力';
    rows.push({key:'state:'+s.id,day:lifeDay(s.at),source:'状态',tag:s.state,title:lifeClock(s.at)+' · '+s.state,
      note:s.note??'',values:tired?{mood:1,tired:1}:{mood:1},dateTime:Date.parse(s.at)});
  }
  for(const w of input.water){
    if(!w||!within(w.at))continue;
    rows.push({key:'water:'+w.id,day:lifeDay(w.at),source:'饮水',title:lifeClock(w.at)+' · '+CUP_ML+' ml',
      note:'',values:{water:CUP_ML},dateTime:Date.parse(w.at)});
  }
  const explicit=new Map(input.body.filter(b=>b?.kind==='period_day').map(b=>[b.date,b]));
  const period=new Map<string,string>();
  for(const b of input.body){
    if(!b||!parseLifeDate(b.date))continue;
    if(b.kind==='weight' && between(b.date,range)&&b.value!=null&&Number.isFinite(b.value)&&b.value>0){
      rows.push({key:'weight:'+b.id,day:b.date,source:'身体',title:b.value+' kg',note:b.note??'',values:{weight:b.value}});
    }
    if(b.kind==='period'){
      // Never extrapolate an open cycle into unrecorded days.
      const end=b.end_date&&parseLifeDate(b.end_date)?b.end_date:b.date;
      for(const d of days)if(d>=b.date&&d<=end&&!explicit.has(d))period.set(d,b.note??'');
    }
  }
  for(const [d,r] of explicit)if(r.checked&&between(d,range))period.set(d,r.note??'');
  for(const [day,note] of period)rows.push({key:'period:'+day,day,source:'身体',title:'经期',note,values:{period:1}});
  return rows.sort((a,b)=>b.day.localeCompare(a.day)||(b.dateTime??0)-(a.dateTime??0));
}

export function measure(rows:Sample[],m:Metric):number|null {
  const found=rows.filter(r=>has(r,m));
  if(!found.length)return null;
  if(m==='time'||m==='exercise'||m==='sleep'){
    const intervals=found.map(r=>r.interval!).sort((a,b)=>a[0]-b[0]);
    let end=-Infinity,total=0;
    for(const [a,b] of intervals){
      total+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b);
    }
    return total/60000;
  }
  const sum=found.reduce((total,r)=>total+r.values[m]!,0);
  return m==='weight'?sum/found.length:sum;
}

export function display(n:number|null,m:Metric) {
  if(n==null)return '—';
  if(formats[m][1]==='分钟'){
    if(n>0&&n<1)return '<1 分钟';
    const min=Math.round(n),h=Math.floor(min/60);
    return h?h+' 小时'+(min%60?' '+min%60+' 分':''):min+' 分钟';
  }
  return Number(n.toFixed(2))+' '+formats[m][1];
}

export function group(rows:Sample[],key:(r:Sample)=>string):Map<string,Sample[]>{
  const g=new Map<string,Sample[]>();
  for(const r of rows){
    const k=key(r);
    if(g.has(k))g.get(k)!.push(r);else g.set(k,[r]);
  }
  return g;
}

export function series(rows:Sample[],span:Span,m:Metric){
  const monthly=(Date.parse(span.last)-Date.parse(span.first))/86400000>=45;
  const stamp=(d:string)=>monthly?d.slice(0,7):d;
  const groups=group(rows.filter(r=>has(r,m)),r=>stamp(r.day));
  const bars=[];
  for(let day=span.first;day<=span.last;){
    const key=stamp(day),refs=groups.get(key)??[];
    bars.push({key,label:monthly?key.slice(5)+'月':key.slice(5).replace('-','/'),refs,value:measure(refs,m)});
    day=shiftLifeDay(monthly?dateSpan('月',day).last:day,1);
  }
  return bars;
}

export type Finding={label:string; detail:string; refs:Sample[]};
export function sleepComparison(rows:Sample[]):Finding {
  const pairs:{minutes:number;tired:boolean;refs:Sample[]}[]=[];
  for(const daily of group(rows,r=>r.day).values()){
    const sleeps=daily.filter(r=>has(r,'sleep'));
    const minutes=measure(sleeps,'sleep');
    if(minutes==null)continue;
    const wake=Math.max(...sleeps.map(r=>r.interval![1]));
    const after=daily.filter(r=>has(r,'mood')&&r.dateTime!>=wake);
    if(!after.length)continue;
    pairs.push({minutes,tired:after.some(r=>has(r,'tired')),refs:[...sleeps,...after]});
  }
  const sorted=pairs.map(p=>p.minutes).sort((a,b)=>a-b);
  const middle=sorted.length?(sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.floor(sorted.length/2)])/2:0;
  const smaller=pairs.filter(p=>p.minutes<middle),larger=pairs.filter(p=>p.minutes>=middle);
  const refs=pairs.flatMap(p=>p.refs);
  const label='睡眠与醒后状态';
  if(smaller.length<3||larger.length<3)return {label,refs,detail:'有 '+pairs.length+' 天同时记了睡眠和醒后状态。按睡眠时长分组，每组至少有 3 天才展示对比。'};
  const stat=(g:typeof pairs)=>g.filter(p=>p.tired).length+'/'+g.length+' 天';
  return {label,refs,detail:'以本期中位时长 '+display(middle,'sleep')+' 分组。短于它时，'+stat(smaller)+'记过疲惫或低动力；达到它时为 '+stat(larger)+'。仅对照记录，无法判断原因。'};
}
