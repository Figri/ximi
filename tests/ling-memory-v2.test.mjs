import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url),root=resolve(dirname(new URL(import.meta.url).pathname),'..'),cache=new Map(),memory=new Map();
const storage={getItem:async k=>memory.get(k)??null,setItem:async(k,v)=>memory.set(k,v),getMany:async ks=>Object.fromEntries(ks.map(k=>[k,memory.get(k)??null])),setMany:async entries=>Object.entries(entries).forEach(([k,v])=>memory.set(k,v)),removeMany:async ks=>ks.forEach(k=>memory.delete(k))};
function load(path){const abs=resolve(root,path);if(cache.has(abs))return cache.get(abs).exports;const module={exports:{}};cache.set(abs,module);const code=ts.transpileModule(readFileSync(abs,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','module','exports',code)(name=>{if(name==='@react-native-async-storage/async-storage')return {__esModule:true,default:storage};if(name==='react-native')return {Platform:{OS:'web'},Linking:{}};if(name==='expo-notifications')return {};if(name==='expo/fetch')return {fetch:(...args)=>globalThis.fetch(...args)};if(name==='../aiSettings')return {secureStore:{get:async k=>memory.get('secure_'+k)??null,set:async(k,v)=>memory.set('secure_'+k,v)},getApiKey:async()=> 'test-key',getModelOption:async()=>null};if(abs.endsWith('/cloud.ts')&&name==='./settings')return {loadLingSettings:async()=>{},useLingSettings:{getState:()=>({model:'deepseek-chat'})}};if(abs.endsWith('/cloud.ts')&&name==='../notifications')return {};if(abs.endsWith('/service.ts')&&name==='./request')return {requestCompanion:async()=>({text:'{"items":[]}',usage:{}})};return name.startsWith('.')?load(resolve(dirname(abs),name+'.ts')):require(name);},module,module.exports);return module.exports;}
const {db,readTable}=load('lib/localdb.ts'),R=load('lib/ling/repository.ts'),M=load('lib/ling/memoryStore.ts');
// 迁移：老分类记忆并进长期记忆
await db.from('ling_memories').upsert([{id:'m1',text:'她喜欢下雨天',kind:'core',status:'active',source_ids:[],authority:'explicit',pinned:false},{id:'m2',text:'周日一起看电影的约定',kind:'agreement',status:'active',source_ids:[],authority:'explicit',pinned:false}]);
await M.migrateLegacyMemories();
const migrated=(await M.loadLongMemory()).content;
assert.ok(migrated.includes('下雨天')&&migrated.includes('看电影'),'迁移后长期记忆应包含老分类记忆');
assert.equal(await M.loadLongMemory().previous_snapshot,undefined,'首次迁移不产生快照');
console.log('✓ 老分类记忆一次性并进长期记忆，不丢内容');
// 快照回滚
await M.saveLongMemory('第一版长期记忆内容');
await M.saveLongMemory('第二版长期记忆内容');
assert.equal((await M.loadLongMemory()).previous_snapshot.content,'第一版长期记忆内容');
assert.equal(await M.rollbackLongMemory(),'第一版长期记忆内容');
assert.equal((await M.loadLongMemory()).content,'第一版长期记忆内容');
console.log('✓ 长期记忆保留上一版快照，可一键回滚');
// 注入：短日记阈值截断 + 框定语
for(let i=0;i<60;i++)await M.saveDiary(`2026-01-${String(i%28+1).padStart(2,'0')}`,('日记内容'+i+'。').repeat(300),'');
const inj=await M.buildMemoryInjection();
assert.ok(inj.text.includes('可能记得不全，也可能记岔了'),'注入带框定语');
assert.ok(inj.truncatedDays>0,'超阈值应截断最早的日记');
assert.ok(inj.truncatedDays<60,'应保留最新的部分日记');
assert.ok(Array.from(inj.text).length<M.SHORT_DIARY_LIMIT+5000,'总注入量应在合理范围内');
console.log('✓ 注入带「可能记岔」框定语，短日记超 8000 从最早截断并提示省略天数');
// 注入开关关闭时为空
const cfg=load('lib/ling/config.ts');
await cfg.saveCompanionConfig({...await cfg.loadCompanionConfig(),memoryInjection:false});
assert.equal((await M.buildMemoryInjection()).text,'');
await cfg.saveCompanionConfig({...await cfg.loadCompanionConfig(),memoryInjection:true});
console.log('✓ 注入开关关闭时不追加任何记忆');
// 窗口命名 mm/dd-n
const t1=await R.newThread(),t2=await R.newThread();
assert.match(t1.title,/^\d{2}\/\d{2}-\d+$/,'窗口名应为 mm/dd-n');
assert.match(t2.title,/^\d{2}\/\d{2}-\d+$/);
console.log('✓ 新窗口自动命名 mm/dd-n，按当天序号递增');
// 窗口置顶排最前
await R.toggleThreadFlag(t1.id,'pinned');
const listed=await R.listThreads();
assert.equal(listed[0].id,t1.id,'置顶的窗口排最前');
assert.ok(listed.find(t=>t.id===t1.id).pinned);
await R.toggleThreadFlag(t1.id,'pinned');
assert.equal((await R.listThreads())[0].id===t1.id,false,'取消置顶后不再排最前');
console.log('✓ 窗口置顶/取消置顶，置顶的排最前');
console.log('Screenshots: N/A');
