import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {zipSync,strToU8} from 'fflate';
import ts from 'typescript';
const require=createRequire(import.meta.url);
function load(path){
 const js=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 const mod={exports:{}};new Function('require','module','exports',js)(require,mod,mod.exports);return mod.exports;
}
const i=load('lib/chatExportImport.ts'),b=load('lib/privateSnapshotModel.ts');
const line=(id,role,text)=>({id,author:{role},content:{content_type:'text',parts:[text]},create_time:1797489300});
const secret=['ghp', 'x'.repeat(35)].join('_');
const raw=JSON.stringify([{id:'chat1',title:'模拟对话',current_node:'end',mapping:{
 start:{parent:null,message:line('m1','user','只保留用户原文')},
 ai:{parent:'start',message:line('a1','assistant','助手文字不进入')},
 old:{parent:'ai',message:line('o1','user','废弃分支不进入')},
 secret:{parent:'ai',message:line('s1','user',secret)},
 end:{parent:'secret',message:line('e1','user','最后的真实材料')},
}}]);
const zip=zipSync({'conversations.json':strToU8(raw),'not-part-of-import.txt':strToU8('无关文本')});
assert.equal(i.decodeChatExport(zip,'export.zip'),raw);
const preview=i.parseChatExport(raw);
assert.equal(preview.hidden,1);
assert.deepEqual(preview.rows.map(r=>r.text),['只保留用户原文','最后的真实材料']);
assert.throws(()=>i.decodeChatExport(zipSync({'archive/README.txt':strToU8('a')}),'missing.zip'),/找不到/);
assert.throws(()=>i.decodeChatExport(zipSync({'a/conversations.json':strToU8(raw),'b/conversations.json':strToU8(raw)}),'double.zip'),/多份/);
const base={app:'ximi-os-private',version:1,createdAt:'2026-12-17T08:30:00Z',life:{'ximi_life_handwritten_v1:2026-12-17':'我的原文'},
 media:{},chat:{},prefs:{ximi_appearance_v1:'cat'},lists:{todo_items_v1:[{id:'todo1',date:'2026-12-17',done:false,repeat_type:'none',content:'今天查看'}]},tables:{}};
const round=b.readSnapshot(b.compactSnapshot(base));assert.deepEqual(round,base);
const merged=b.mergeSnapshotRows([{id:'todo1',content:'本机编辑'}],[{id:'todo1',content:'旧版'},{id:'todo2',content:'补回'}],'id');
assert.equal(merged.kept,1);assert.deepEqual(merged.rows.map(r=>r.content),['本机编辑','补回']);
assert.throws(()=>b.readSnapshot(JSON.stringify({...base,life:{secure_key:'不要恢复的字段'}})),/未知字段/);
assert.throws(()=>b.readSnapshot(JSON.stringify({...base,prefs:{'os_sync_owner_v1':'fake'}})),/设置格式/);
assert.throws(()=>b.readSnapshot(JSON.stringify({...base,media:{'b6f15a76-cf37-4568-988a-b532b1e4f77a':'https://example.invalid'}})),/照片格式/);
console.log('✓ ZIP 只取导出正文、仅当前分支本人文字、跳过凭据；私人备份压缩往返、白名单与同 ID 不覆盖');
