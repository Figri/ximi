import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import assert from 'node:assert/strict';
import ts from 'typescript';
process.env.TZ='Asia/Shanghai';
const cache=new Map();
function load(path){
  if(cache.has(path))return cache.get(path);
  const m={exports:{}};
  const out=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const dependency=s=>['./todoLocal','./timelogLocal','./timelogSync'].includes(s)?{}:load(resolve(dirname(path),s+'.ts'));
  new Function('require','module','exports',out)(dependency,m,m.exports);
  cache.set(path,m.exports);
  return m.exports;
}
const {dateSpan,moveSpan,collect,series,measure,sleepComparison,display}=load(resolve('lib/lifeAnalysis.ts'));
const {occursOnDate}=load(resolve('lib/todo.ts'));
const all={occurs:occursOnDate,posts:[],logs:[],categories:[],items:[],checks:[],cards:[],habits:[],body:[],states:[],water:[]};
const now=new Date('2026-12-18T13:00:00+08:00');
const day='2026-12-17',day2='2026-12-18';
const span=dateSpan('日',day);
const sample=(info,period=span)=>collect({...all,...info},period,now);
assert.equal(dateSpan('月','2024-02-01').last,'2024-02-29');
assert.equal(dateSpan('周','2026-12-31').last,'2027-01-03');
assert.equal(moveSpan('周',dateSpan('周','2026-12-31'),1).first,'2027-01-04');
assert.equal(moveSpan('年',dateSpan('年',day),-1).first,'2025-01-01');
assert.deepEqual(moveSpan('自选',dateSpan('自选',day,day2),-1),{first:'2026-12-15',last:'2026-12-16'});
assert.throws(()=>dateSpan('自选','2026-02-30',day2));
assert.throws(()=>dateSpan('自选',day2,day));
assert.throws(()=>dateSpan('自选','2020-01-01',day2));
assert.equal(measure([], 'water'),null);
assert.equal(display(null,'kcal'),'—');
assert.equal(display(0,'kcal'),'0 千卡');
assert.equal(display(0.1,'time'),'<1 分钟');
const post={kind:'饮食',at:day2+'T01:59:59+08:00',text:'早餐',photos:['img']};
const food=sample({posts:[
 {...post,id:'a',food:{kcal:0,estimated:true}},
 {...post,id:'b',food:{protein:11.3,carbs:0}},
 {...post,id:'c',exclude:true,text:'隐藏',food:{kcal:111}},
 {...post,id:'d',at:day2+'T02:00:00+08:00'},
 {...post,id:'e',kind:'消费',text:'想买 25 元'},
 {...post,id:'f',kind:'消费',text:'实付 25.01 元'},
]});
assert.equal(measure(food,'post'),4);
assert.equal(measure(food,'meal'),2);
assert.equal(measure(food,'photo'),4);
assert.equal(measure(food,'protein'),11.3);
assert.equal(measure(food,'fat'),null);
assert.equal(measure(food,'kcal'),0);
assert.equal(measure(food,'cost'),25.01);
assert.equal(food.filter(r=>r.estimated).length,1);
assert.equal(JSON.stringify(food).includes('隐藏'),false);
const logs={categories:[{id:'s',name:'睡觉'},{id:'r',name:'跑步'}],logs:[
  {id:'a',category_id:'s',start_time:day+'T23:45:00+08:00',end_time:day2+'T07:45:00+08:00'},
  {id:'b',category_id:'s',start_time:day+'T23:50:00+08:00',end_time:day2+'T07:43:00+08:00'},
  {id:'c',category_id:'r',start_time:day+'T13:30:00+08:00',end_time:day+'T14:20:00+08:00'},
  {id:'d',category_id:'r',start_time:'bad',end_time:day+'T14:20:00+08:00'},
]};
assert.equal(measure(sample(logs),'time'),185);
assert.equal(measure(sample(logs),'exercise'),50);
assert.equal(measure(sample(logs),'sleep'),null);
assert.equal(measure(sample(logs,dateSpan('日',day2)),'sleep'),480);
assert.equal(measure(sample(logs,dateSpan('日',day2)),'time'),345);
assert.equal(measure(sample(logs,dateSpan('周',day)),'time'),530);
assert.equal(series(sample(logs),dateSpan('年',day),'time').length,12);
assert.equal(series(sample(logs),dateSpan('周',day),'time')[0].value,null);
const daily=sample({
  items:[
    {id:'a',date:day,repeat_type:'daily',content:'重复'},
    {id:'b',date:day,repeat_type:'none',inbox:true,content:'想法'},
    {id:'c',date:'2026-12-20',repeat_type:'none',content:'未来'},
  ],
  checks:[{todo_id:'a',date:day},{todo_id:'a',date:day}],
  body:[{kind:'period',date:day,end_date:day2},{kind:'period_day',date:day,checked:false},
    {kind:'weight',date:day,value:51},{kind:'weight',date:day2,value:52}],
  cards:[{id:'habit',type:'habit',name:'睡前阅读'}],
  habits:[{id:'h',card_id:'habit',record_date:day,completed_at:now.toISOString()},{id:'undo',card_id:'habit',undone:true,completed_at:now.toISOString()}],
  water:[{id:'w',at:day2+'T01:05:00+08:00'}],
},dateSpan('周',day));
assert.equal(measure(daily,'period'),1);
assert.equal(measure(daily,'weight'),51.5);
assert.equal(measure(daily,'habit'),1);
assert.equal(measure(daily,'water'),500);
assert.equal(measure(daily,'done'),1);
assert.equal(daily.filter(r=>r.source==='事项').length,2);
assert.equal(measure(daily.filter(r=>r.day===day2),'done'),0);
assert.equal(measure(sample({body:[{kind:'period',date:day,end_date:null}]},dateSpan('周',day)),'period'),1);
assert.match(sleepComparison(daily).detail,/至少/);
const pairs={categories:logs.categories,logs:[],states:[]};
for(let d=10;d<=15;d++){
  const prefix='2026-12-'+d+'T';
  pairs.logs.push({id:'x'+d,category_id:'s',start_time:prefix+'02:00:00+08:00',end_time:prefix+(d<13?'08':'10')+':00:00+08:00'});
  pairs.states.push({id:'f'+d,state:d<13?'疲惫':'一般',at:prefix+'11:00:00+08:00'});
  pairs.states.push({id:'n'+d,state:'疲惫',at:prefix+'03:00:00+08:00'});
}
const report=sleepComparison(sample(pairs,dateSpan('月',day)));
assert.match(report.detail,/3\/3 天/);
assert.match(report.detail,/0\/3 天/);
assert.equal(report.refs.length,12);
console.log('PASS 分析模型｜范围与跨年、凌晨换日、排除隐私、金额/营养、重叠时长、重复事项、经期、习惯、睡眠配对');
