import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import ts from 'typescript';
process.env.TZ='Asia/Shanghai';
const require=createRequire(import.meta.url),cache=new Map(),databases=new Map();
let draftWrites=0;
function createAsyncStorage(name){
  const data=databases.get(name)??new Map();
  databases.set(name,data);
  return {
    getItem:async k=>data.get(k)??null,
    setItem:async(k,v)=>{data.set(k,v);if(k.includes('draft'))draftWrites++;},
    removeItem:async k=>data.delete(k),
    getMany:async keys=>Object.fromEntries(keys.map(k=>[k,data.get(k)??null])),
    setMany:async values=>{for(const[k,v]of Object.entries(values)){data.set(k,v);if(k.includes('draft'))draftWrites++;}},
    getAllKeys:async()=>[...data.keys()],
  };
}
const legacy=[{id:'old',at:'2026-12-17T17:21:00Z',text:'旧随心记'}];
const query={select:()=>query,order:async()=>({data:legacy,error:null})};
function load(path){
  if(cache.has(path))return cache.get(path).exports;
  const m={exports:{}};cache.set(path,m);
  const js=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
  const custom=name=>name==='@react-native-async-storage/async-storage'?{createAsyncStorage}:name==='./localdb'?{db:{from:()=>query}}:
    name==='./scheduleLocal'?{loadDiaries:async()=>[{date:'2026-12-17',content:'旧日记'}]}:name==='./timelogLocal'?{genId:()=>String(Math.random())}:
    name.startsWith('.')?load(resolve(dirname(path),name+'.ts')):require(name);
  new Function('require','module','exports',js)(custom,m,m.exports);return m.exports;
}
const life=load(resolve('lib/lifeJournal.ts'));
const model=load(resolve('lib/lifeJournalModel.ts'));
assert.equal(model.lifeDay('2026-12-18T01:59:59+08:00'),'2026-12-17');
assert.equal(model.lifeDay('2026-12-18T02:00:00+08:00'),'2026-12-18');
assert.equal(model.parsePostMoment('2026-02-30','01:02'),null);
assert.equal(model.parsePostMoment('2026-02-28','25:02'),null);
assert.equal(model.shiftLifeDay('2026-12-31',1),'2027-01-01');
const day='2026-12-17',today='2026-12-18';
const post={at:'2026-12-18T01:20:00+08:00',text:'合乎原话的一句',kind:'日常',photos:[]};
await life.putLifePost(post);
await life.putLifePost(post);
await life.putLifePost({...post,at:'2026-12-17T22:20:00+08:00'});
await life.putLifePost({...post,text:'私密标记',exclude:true});
await life.putLifePost({...post,text:'新日期',at:'2026-12-18T02:00:00+08:00'});
await life.saveHandwritten(day,'原手写句');
const original=await life.listLifePosts();
assert.equal(model.groupLifePosts(original,'','照片').length,0);
await life.refreshLifeDrafts(original,today);
assert.equal((await life.getLifeDraft(day)).text,'合乎原话的一句\n\n合乎原话的一句\n\n旧随心记');
assert.equal(await life.getLifeDraft(today),null);
const writes=draftWrites;
await life.refreshLifeDrafts(original,today);
assert.equal(draftWrites,writes);
assert.equal(await life.readHandwritten(day),'原手写句');
assert.equal(await life.readLegacyDiary(day),'旧日记');
await life.editLifeDraft(day,'我的修改');
await life.putLifePost({...post,text:'迟到补记'});
await life.refreshLifeDrafts(await life.listLifePosts(),today);
assert.equal((await life.getLifeDraft(day)).text,'我的修改');
assert.equal(await life.appendDraftToHandwritten(day,'我的修改'),'原手写句\n\n我的修改');
assert.equal(await life.appendDraftToHandwritten(day,'我的修改'),'原手写句\n\n我的修改');
await life.editLifeDraft(day,null);
await life.refreshLifeDrafts(await life.listLifePosts(),today);
assert.equal((await life.getLifeDraft(day)).origin,'dismissed');
assert.equal(await life.readHandwritten(day),'原手写句\n\n我的修改');
const restore=await life.refreshLifeDrafts(await life.listLifePosts(),today,day);
assert.equal(restore.origin,'local');
assert.match(restore.text,/迟到补记/);
assert.doesNotMatch(restore.text,/私密标记/);
console.log('✓ 02:00 日界、补跑幂等、精准去重、晚到内容、排除项、手写保护、整理稿编辑与删除保护');
const food=model.parseFood({name:'    面条 ',meal:'午餐',estimated:true,source:'manual',kcal:'0',carbs:'.5',fat:''});
assert.equal(food.kcal,0);assert.equal(food.carbs,.5);assert.equal(food.fat,undefined);
assert.deepEqual(model.parseFood(model.foodForm(food)),food);
assert.equal(model.parseFood(model.foodForm()),undefined);
for(const raw of ['-2','1e3','Infinity','45克','1.2.3'])assert.throws(()=>model.parseFood({...model.foodForm(),fat:raw}));
const ai=model.parseFoodVision('```json\n{"name":"番茄","kcal":200.11,"protein":null,"fat":"很多","carbs":0}\n```','GPT');
assert.deepEqual(ai,{name:'番茄',kcal:200.1,carbs:0,source:'vision',estimated:true,model:'GPT'});
assert.throws(()=>model.parseFoodVision('{"name":null,"kcal":0}','GPT'));
assert.match(model.nutritionSummary([{...post,food:ai},{...post,food:{...ai,kcal:100},exclude:true}]),/热量约 200.1/);
const imp={...post,text:'首次导入',kind:'饮食',origin:'chatgpt_import',importKey:'synthetic-msg-44',food};
const [a,b]=await Promise.all([life.putLifePost(imp),life.putLifePost(imp)]);
assert.equal(a.id,b.id);
await life.putLifePost({...post,text:'改了',food},a.id);
const c=await life.putLifePost(imp);
assert.equal(c.text,'改了');
assert.equal(model.groupLifePosts(await life.listLifePosts(),'面条','ChatGPT')[0].data.length,1);
await assert.rejects(life.appendDraftToHandwritten(day,'覆盖测试','旧的手写稿'));
assert.equal(await life.readHandwritten(day),'原手写句\n\n我的修改');
console.log('✓ 可编辑营养、估算和零值、无效模型结果、导入并发去重与保留修改、手写冲突保护');
const photo='iVBOR'+('a'.repeat(1420000));
const id=await life.saveLifePhoto(photo,'image/png');
assert.equal(await life.readLifePhoto(id),'data:image/png;base64,'+photo);
await life.changeNotePhotos(day,[id]);
await life.releaseUnusedPhotos([id]);
assert.ok(await life.readLifePhoto(id));
const history=await life.readJournalHistory(await life.listLifePosts());
assert.equal(model.historyResults(history,'原手写句','照片',today)[0].day,day);
assert.equal(model.historyResults(history,'旧日记','全部',today)[0].day,day);
assert.equal(model.historyResults(history,'私密标记','全部',today).length,0);
assert.equal(model.historyResults(history,'','那年今日','2027-12-17')[0].day,day);
assert.equal(model.calendarKeys('2028-02').at(-1),'2028-02-29');
await life.changeNotePhotos(day,[],id);
assert.equal(await life.readLifePhoto(id),null);
assert.equal(databases.get('ximi_life_media_v1').size,0);
const intervals=model.diaryIntervals(day,[
  {start_time:day+'T01:00:00+08:00',end_time:day+'T02:30:00+08:00'},
  {start_time:day+'T02:15:00+08:00',end_time:day+'T03:00:00+08:00'},
  {start_time:today+'T01:45:00+08:00',end_time:today+'T02:59:00+08:00'},
],[]);
assert.equal(intervals.minutes,75);
console.log('✓ 大图分片、日记附件移除、历史检索、往年今日、闰月、跨日重叠时间');
