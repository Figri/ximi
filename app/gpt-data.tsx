import {useCallback,useMemo,useRef,useState} from 'react';
import {FlatList,KeyboardAvoidingView,Platform,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {router,useFocusEffect,useLocalSearchParams} from 'expo-router';
import {SafeAreaView} from 'react-native-safe-area-context';
import {colors} from '../constants/theme';
import {useAppearance} from '../components/shell/Appearance';
import {LocalDataFile} from '../components/private/LocalDataFile';
import {decodeChatExport,parseChatExport,type ChatImportPreview,type ImportedChatLine} from '../lib/chatExportImport';
import {removeSavedChat,retainChatExport,savedChatHistory} from '../lib/chatHistoryLocal';
import {osCloud,osProjectUrl} from '../lib/osCloud';
import {completeOsLogin,sendOsLoginEmail} from '../lib/osLogin';
import {enableOsSync,pauseOsSync,syncOs,syncStatus} from '../lib/osSync';
import {putLifePost} from '../lib/lifeJournal';
import {useDataBus} from '../lib/dataBus';

const short=(e:unknown,fallback:string)=>e instanceof Error?e.message:fallback;
const bt=(id:string,label:string,fn:()=>void,disabled=false)=><Pressable testID={id} accessibilityRole="button" disabled={disabled}
  onPress={fn} style={[styles.button,disabled&&styles.disabled]}><Text style={styles.link}>{label}</Text></Pressable>;
type SyncState=Awaited<ReturnType<typeof syncStatus>>;
type Mode='sync'|'import'|'history';

export default function GptDataScreen(){
  const appearance=useAppearance();
  const p=useLocalSearchParams<{authorization_id?:string}>();
  const requestId=typeof p.authorization_id==='string'?p.authorization_id:'';
  const [mode,setMode]=useState<Mode>('sync'),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  const [session,setSession]=useState(false),[configured,setConfigured]=useState(false),[sync,setSync]=useState<SyncState|null>(null);
  const [email,setEmail]=useState(''),[code,setCode]=useState(''),[confirm,setConfirm]=useState(false);
  const [raw,setRaw]=useState(''),[preview,setPreview]=useState<ChatImportPreview|null>(null);
  const [history,setHistory]=useState<ImportedChatLine[]>([]),[query,setQuery]=useState('');
  const [expanded,setExpanded]=useState<string|null>(null),[remove,setRemove]=useState<string|null>(null);
  const lock=useRef(false);

  const refresh=useCallback(async()=>{
    try{setSync(await syncStatus());}catch{setStatus('读取同步状态失败，数据未更改。');}
    void savedChatHistory().then(setHistory).catch(()=>{});
    try{
      const cloud=osCloud();setConfigured(true);
      setSession(!!(await cloud.auth.getSession()).data.session);
    }catch{setConfigured(false);setSession(false);}
  },[]);
  useFocusEffect(useCallback(()=>{void refresh();},[refresh]));
  async function run(work:()=>Promise<void>,redact=false){
    if(lock.current)return;lock.current=true;setBusy(true);setStatus('');
    try{await work();}catch(e){setStatus(redact?'云端操作未完成，请核对连接状态后重试。':short(e,'操作未完成。'));}
    finally{lock.current=false;setBusy(false);}
  }
  function inspect(body:string){
    setPreview(null);setStatus('');
    try{setPreview(parseChatExport(body));}catch(e){setStatus(e instanceof SyntaxError?'JSON 格式有误。':short(e,'无法读取文件。'));}
  }
  const filtered=useMemo(()=>{
    const q=query.trim().toLowerCase();
    return q?history.filter(r=>`${r.title} ${r.at} ${r.text}`.toLowerCase().includes(q)):history;
  },[history,query]);
  return <SafeAreaView style={[styles.page,{backgroundColor:appearance.background}]}>
    <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
      <View style={styles.header}>{bt('gpt-data-back','返回',()=>router.canGoBack()?router.back():router.replace('/'),busy)}<Text style={[styles.title,{color:appearance.text,fontFamily:appearance.titleFont}]}>GPT 数据</Text></View>
      <View style={styles.tabs}>
        {([['sync','授权互通'],['import','手动导入'],['history','本机历史']] as const).map(([id,label])=>
          <Pressable testID={`gpt-data-${id}`} key={id} accessibilityRole="button" aria-selected={mode===id}
            style={[styles.button,mode===id&&styles.selected]} onPress={()=>{if(!busy){setMode(id);setStatus('');}}}>
            <Text style={styles.link}>{label}</Text></Pressable>)}
      </View>
      {!!status&&<Text testID="gpt-data-status" accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>}
      {mode==='sync'&&<ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.panel,{backgroundColor:appearance.card}]}>
          <Text style={styles.heading}>已授权的记录互通</Text>
          <Text style={styles.copy}>随心记和复盘支持授权读写；时间、事项、习惯和心情只供查询。手写日记、照片和导入的历史聊天保存在本机。</Text>
          <Text style={styles.copy}>普通 ChatGPT 的各窗口历史无已验证的自动入口。授权互通和手动导入各自独立。</Text>
          <Text testID="gpt-sync-state" style={styles.meta}>{sync?.restoreBlocked?'备份恢复后暂停，需要核对两边数据':sync?.conflict?'检测到版本冲突，两份内容均保留':sync?.paused?'已暂停同步':sync?.connected?'已启用设备同步':'设备同步尚未启用'}</Text>
          <Text style={styles.meta}>最近成功 {sync?.lastSuccess?new Date(sync.lastSuccess).toLocaleString():'暂无记录'}</Text>
          {!configured&&<Text style={styles.meta}>当前安装包未配置连接服务；手动导入和本机记录可照常使用。</Text>}
        </View>
        {configured&&!session&&<View style={[styles.panel,{backgroundColor:appearance.card}]}>
          <Text style={styles.heading}>登录西米 OS 自己的云端账号</Text>
          <TextInput testID="gpt-sync-email" style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="邮箱地址"/>
          {bt('gpt-sync-send','发送登录邮件',()=>void run(async()=>{await sendOsLoginEmail(osCloud().auth,email);setStatus('登录邮件已发送。');},true),busy||!email.trim())}
          <TextInput testID="gpt-sync-code" style={styles.input} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} secureTextEntry placeholder="邮箱验证码或确认链接"/>
          {bt('gpt-sync-login','完成登录',()=>void run(async()=>{
            const cloud=osCloud();await completeOsLogin(cloud.auth,email,code,osProjectUrl());
            setCode('');setEmail('');await refresh();
            if(requestId&&Platform.OS==='web')router.replace({pathname:'/os-consent',params:{authorization_id:requestId}});
          },true),busy||!code.trim())}
        </View>}
        {configured&&session&&<View style={[styles.panel,{backgroundColor:appearance.card}]}>
          {(!sync?.connected||sync?.paused)?<>
            <Text style={styles.copy}>{confirm?'启用后会同步上面列出的数据范围。若只想看看，返回即可。':'打开前会再确认同步范围。'}</Text>
            {bt('gpt-sync-enable',confirm?'确认并同步':'开启或恢复同步',()=>{
              if(!confirm){setConfirm(true);return;}
              void run(async()=>{setConfirm(false);try{await enableOsSync();setStatus('设备同步完成。');}finally{await refresh();}},true);
            },busy||!!sync?.restoreBlocked||!!sync?.conflict)}
          </>:<>
            {bt('gpt-sync-run','立即同步',()=>void run(async()=>{try{await syncOs();setStatus('设备同步完成。');}finally{await refresh();}},true),busy||!!sync.restoreBlocked||!!sync.conflict)}
            {bt('gpt-sync-pause','暂停此设备同步',()=>void run(async()=>{await pauseOsSync();await refresh();setStatus('此设备已暂停。');}),busy)}
          </>}
          {bt('gpt-sync-sign-out','退出设备账号',()=>void run(async()=>{await pauseOsSync();const result=await osCloud().auth.signOut({scope:'local'});if(result.error)throw result.error;await refresh();setStatus('设备账号已退出，本机记录保留。');},true),busy)}
        </View>}
      </ScrollView>}
      {mode==='import'&&<ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.panel,{backgroundColor:appearance.card}]}>
          <Text style={styles.heading}>从自己的 ChatGPT 导出记录导入</Text>
          <Text style={styles.copy}>仅提取当前聊天分支中你发出的文字；AI 回复、附件和可识别的密钥内容跳过。先预览，确认后才保存到本机历史。</Text>
          {Platform.OS==='web'?<LocalDataFile testID="gpt-import-file" accept=".zip,.json,application/json,application/zip" label="选择导出 ZIP 或 conversations.json"
            disabled={busy} onError={setStatus} onPicked={(bytes,name)=>{try{inspect(decodeChatExport(bytes,name));}catch(e){setPreview(null);setStatus(short(e,'读取文件失败。'));}}}/>
            :<Text style={styles.meta}>安卓版的旧安装包可在下面粘贴 JSON 内容；文件选择入口在网页端。</Text>}
          <TextInput testID="gpt-import-json" style={[styles.input,styles.multi]} value={raw} onChangeText={text=>{setRaw(text);setPreview(null);}}
            multiline autoCorrect={false} autoCapitalize="none" placeholder="粘贴 conversations.json 内容"/>
          {bt('gpt-import-inspect','查看预览',()=>inspect(raw),busy||!raw.trim())}
          {preview&&<>
            <Text testID="gpt-import-preview" style={styles.copy}>{preview.rows.length} 条本人文字 · 跳过 {preview.hidden} 条疑似凭据 · 略过 {preview.skipped} 条无效内容</Text>
            {preview.rows.slice(0,3).map(m=><Text numberOfLines={2} key={m.id} style={styles.meta}>{m.title} · {m.text}</Text>)}
            {bt('gpt-import-confirm','确认保存到本机历史',()=>void run(async()=>{
              const n=await retainChatExport(preview.rows);setRaw('');setPreview(null);setHistory(await savedChatHistory());
              setMode('history');setStatus(`已新增 ${n} 条，重复记录已跳过。`);
            }),busy||!preview.rows.length)}
          </>}
        </View>
      </ScrollView>}
      {mode==='history'&&<>
        <TextInput testID="gpt-history-search" style={[styles.input,styles.search]} value={query} onChangeText={setQuery} placeholder="搜索本机聊天，包括日期"/>
        <FlatList data={filtered} keyExtractor={m=>m.id} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text style={styles.meta}>暂无匹配的本机历史。</Text>} renderItem={({item:m})=><View style={[styles.panel,{backgroundColor:appearance.card}]} testID={`gpt-history-row-${m.id}`}>
            <Text style={styles.heading}>{m.title}</Text><Text style={styles.meta}>{new Date(m.at).toLocaleString()} · ChatGPT 本机导入</Text>
            <Text style={styles.copy} numberOfLines={expanded===m.id?undefined:3}>{m.text}</Text>
            <View style={styles.tabs}>
              {bt(`gpt-history-expand-${m.id}`,expanded===m.id?'收起':'查看全文',()=>setExpanded(expanded===m.id?null:m.id))}
              {bt(`gpt-history-to-life-${m.id}`,'加入生活',()=>void run(async()=>{
                await putLifePost({text:m.text,at:m.at,kind:'日常',photos:[],origin:'chatgpt_import',importKey:m.id});
                useDataBus.getState().bump();setStatus('已加入生活。已添加过的记录保持一份。');
              }),busy)}
              {bt(`gpt-history-delete-${m.id}`,remove===m.id?'确认删除历史':'删除历史',()=>{
                if(remove!==m.id){setRemove(m.id);return;}
                void run(async()=>{await removeSavedChat(m.id);setHistory(await savedChatHistory());setRemove(null);setStatus('本机历史已删除。已转到生活的记录可在生活页单独删除。');});
              },busy)}
            </View>
          </View>}/>
      </>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}
const styles=StyleSheet.create({
  page:{flex:1,backgroundColor:colors.background},header:{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:10},
  title:{fontSize:23,color:colors.textPrimary,fontWeight:'700'},heading:{fontSize:16,color:colors.textPrimary,fontWeight:'600'},
  tabs:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',paddingHorizontal:8,gap:4},button:{minHeight:43,justifyContent:'center',paddingHorizontal:8,borderRadius:6},
  selected:{backgroundColor:colors.card},disabled:{opacity:.45},link:{color:colors.purpleDark,fontWeight:'600'},
  copy:{color:colors.textPrimary,lineHeight:22,fontSize:14},meta:{color:colors.textSecondary,lineHeight:20,fontSize:13},status:{paddingHorizontal:15,paddingTop:7,color:colors.textPrimary},
  content:{padding:12,gap:10},panel:{backgroundColor:colors.card,borderRadius:7,padding:12,gap:8},
  input:{minHeight:43,paddingHorizontal:9,backgroundColor:colors.background,color:colors.textPrimary,borderRadius:6},
  multi:{minHeight:95,textAlignVertical:'top',paddingTop:8},search:{marginHorizontal:12,marginTop:8,backgroundColor:colors.card},
});
