import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import ts from 'typescript';
process.env.TZ = 'Asia/Shanghai';
const require = createRequire(import.meta.url);
const cache = new Map(), data = new Map();
let failRemove = false;
const storage = {
  getItem: async key => data.get(key) ?? null,
  setItem: async (key,value) => { data.set(key,value); },
  removeItem: async key => { if (failRemove && key === 'ximi_running_time_session_v1') { failRemove = false; throw Error('simulated exit after write'); } data.delete(key); },
};
function load(path) {
  if (cache.has(path)) return cache.get(path).exports;
  const mod = {exports:{}};cache.set(path,mod);
  const js = ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const customRequire = name => name==='@react-native-async-storage/async-storage' ? storage : name.startsWith('.') ? load(resolve(dirname(path), name+'.ts')) : require(name);
  new Function('require','module','exports',js)(customRequire,mod,mod.exports);
  return mod.exports;
}
const {startTimeSession,readTimeSession,changeTimeSession,finishTimeSession}=load(resolve('lib/timeTimer.ts'));
const timers=load(resolve('lib/timeTimerMath.ts'));
const {workspaceTodos}=load(resolve('lib/todoWorkspace.ts'));
const {nextTodoOccurrence}=load(resolve('lib/todo.ts'));

assert.deepEqual(timers.uncoveredTimerSlices([{start:0,end:20000}],[{start:4000,end:8000},{start:7000,end:12000}]),[{start:0,end:4000},{start:12000,end:20000}]);
assert.deepEqual(timers.uncoveredTimerSlices([{start:0,end:999}],[]),[]);
const realNow=Date.now;
let now=Date.parse('2026-12-17T23:59:50+08:00');
Date.now=()=>now;
try {
  const first=await startTimeSession('测试计时',null);
  assert.equal((await startTimeSession('重复点击',null)).id,first.id);
  now+=15_000;
  await changeTimeSession(first.id,'pause');
  now+=20_000;
  assert.equal(timers.elapsedTimerMs(await readTimeSession(),now),15_000);
  await changeTimeSession(first.id,'resume');
  now+=10_000;
  failRemove=true;
  await assert.rejects(finishTimeSession(first.id),/simulated exit/);
  const initialRows=JSON.parse(data.get('timelog_logs_v1'));
  assert.equal(initialRows.length,2);
  assert.equal((await readTimeSession()).finishing,true);
  const result=await finishTimeSession(first.id);
  assert.equal(result.written,2);
  assert.deepEqual(JSON.parse(data.get('timelog_logs_v1')),initialRows);
  assert.equal(await readTimeSession(),null);
  console.log('✓ 数据已保存但计时未清空时，重试不叠加记录');

  const bad='{"broken":';
  data.set('timelog_logs_v1',bad);
  const second=await startTimeSession('备用',null);
  now+=3000;
  await assert.rejects(finishTimeSession(second.id));
  assert.equal(data.get('timelog_logs_v1'),bad);
  assert.equal((await readTimeSession()).finishing,true);
  console.log('✓ 历史数据无法读取时，保留原数据并保留本次计时');
} finally { Date.now=realNow; }

const today='2026-12-17';
const repeated={id:'r',date:today,content:'每天',repeat_type:'daily',done:false,reminder_enabled:true,reminder_time:'21:00',created_at:'d',sort_order:0};
const done={id:'c',todo_id:'r',date:today};
const inbox={...repeated,id:'i',inbox:true};
const exact=new Date('2026-12-17T18:00:00+08:00');
assert.equal(nextTodoOccurrence(repeated,exact,[done]).toISOString(),'2026-12-18T13:00:00.000Z');
assert.equal(nextTodoOccurrence({...repeated,repeat_type:'none',done:true},exact),null);
assert.equal(nextTodoOccurrence(inbox,exact),null);
assert.deepEqual(workspaceTodos([repeated,inbox],[done],today,'today').map(x=>[x.item.id,x.done]),[['r',true]]);
assert.deepEqual(workspaceTodos([repeated,inbox],[done],today,'tomorrow').map(x=>[x.item.id,x.done]),[['r',false]]);
assert.deepEqual(workspaceTodos([repeated,inbox],[done],today,'inbox').map(x=>x.item.id),['i']);
console.log('✓ 收集项未安排前不进日历或提醒，重复事项只跳过已完成的那一天');
