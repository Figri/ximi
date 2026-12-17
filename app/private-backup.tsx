import {useRef,useState} from 'react';
import {Clipboard,Platform,Pressable,ScrollView,Share,StyleSheet,Text,TextInput,View} from 'react-native';
import {router} from 'expo-router';
import {SafeAreaView} from 'react-native-safe-area-context';
import {colors} from '../constants/theme';
import {useAppearance} from '../components/shell/Appearance';
import {LocalDataFile} from '../components/private/LocalDataFile';
import {makePrivateSnapshot,mergePrivateSnapshot,readPrivateRecoveryCopy,snapshotCount} from '../lib/privateSnapshot';
import {compactSnapshot,readSnapshot,type Snapshot} from '../lib/privateSnapshotModel';

const NATIVE_TEXT_LIMIT=280_000;
const action=(id:string,label:string,fn:()=>void,disabled=false)=><Pressable testID={id} accessibilityRole="button" style={[styles.button,disabled&&styles.disabled]}
  disabled={disabled} onPress={fn}><Text style={styles.link}>{label}</Text></Pressable>;
export default function PrivateBackupScreen(){
  const appearance=useAppearance();
  const [chat,setChat]=useState(false),[raw,setRaw]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [preview,setPreview]=useState<Snapshot|null>(null),[confirm,setConfirm]=useState(false);
  const lock=useRef(false);
  async function run(work:()=>Promise<void>){
    if(lock.current)return;lock.current=true;setBusy(true);setMessage('');
    try{await work();}catch(e){setMessage(e instanceof Error?e.message:'操作未完成。');}
    finally{lock.current=false;setBusy(false);}
  }
  function inspect(text:string){
    setPreview(null);setConfirm(false);setMessage('');
    try{const data=readSnapshot(text);setPreview(data);}
    catch(e){setMessage(e instanceof SyntaxError?'备份文字格式有误。':e instanceof Error?e.message:'读取失败。');}
  }
  async function exportText(text:string,name:string){
    if(Platform.OS==='web'){
      const href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
      const a=document.createElement('a');a.href=href;a.download=name;document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(href),30_000);
      setMessage('备份下载已发起，请保存在私密位置。');return;
    }
    if(text.length>NATIVE_TEXT_LIMIT)throw new Error('此备份超过当前安卓版的文本分享上限，数据仍保留在本机。网页下载仅适用于网页端已有的记录。');
    await Share.share({title:name,message:text});
    setMessage('已打开系统分享；保存位置由你选择。');
  }
  return <SafeAreaView style={[styles.page,{backgroundColor:appearance.background}]}>
    <View style={styles.header}>{action('backup-back','返回',()=>router.canGoBack()?router.back():router.replace('/'),busy)}
      <Text style={[styles.title,{color:appearance.text,fontFamily:appearance.titleFont}]}>私人备份</Text></View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {!!message&&<Text testID="backup-message" style={styles.status} accessibilityLiveRegion="polite">{message}</Text>}
      <View style={[styles.panel,{backgroundColor:appearance.card}]}>
        <Text style={styles.heading}>导出本机记录</Text>
        <Text style={styles.copy}>包含生活、照片、日记、时间、事项和部分旧记录。账号凭据、应用密钥及「灵」的私人聊天锁定内容保持原样。</Text>
        <Pressable testID="backup-include-chat" accessibilityRole="checkbox" aria-checked={chat} onPress={()=>setChat(v=>!v)} style={styles.button}>
          <Text style={styles.link}>{chat?'✓':'○'} 包含手动导入的 ChatGPT 历史</Text>
        </Pressable>
        {action('backup-export','导出到私密位置',()=>void run(async()=>{
          const snapshot=await makePrivateSnapshot(chat);
          await exportText(compactSnapshot(snapshot),`西米OS-私人备份-${snapshot.createdAt.slice(0,10)}.ximi`);
        }),busy)}
        <Text style={styles.meta}>备份包含可阅读的个人信息，选择只有自己能访问的位置。</Text>
      </View>
      <View style={[styles.panel,{backgroundColor:appearance.card}]}>
        <Text style={styles.heading}>预览和恢复</Text>
        <Text style={styles.copy}>只补回本机缺少的项目，同一条以本机为准。操作前会保存本机副本，并暂停云同步，避免旧备份覆盖云端。</Text>
        {Platform.OS==='web'&&<LocalDataFile testID="backup-file" accept=".ximi,.txt,.json,text/plain" label="选择私人备份文件" disabled={busy}
          onError={setMessage} onPicked={bytes=>inspect(new TextDecoder().decode(bytes))}/>}
        <TextInput testID="backup-input" style={styles.input} value={raw} onChangeText={text=>{setRaw(text);setPreview(null);setConfirm(false);}} multiline
          autoCorrect={false} autoCapitalize="none" placeholder="或粘贴之前导出的备份文字"/>
        {action('backup-inspect','预览备份',()=>inspect(raw),busy||!raw.trim())}
        {!!preview&&<>
          <Text testID="backup-preview" style={styles.copy}>备份日期 {preview.createdAt.slice(0,10)} · {snapshotCount(preview)} 项记录</Text>
          {action('backup-restore',confirm?'确认合并，保留本机原记录':'开始合并',()=>{
            if(!confirm){setConfirm(true);return;}
            void run(async()=>{
              setConfirm(false);
              const result=await mergePrivateSnapshot(preview);
              setRaw('');setPreview(null);setMessage(`新增 ${result.added} 项，保留原有 ${result.kept} 项。`);
            });
          },busy)}
        </>}
      </View>
      <View style={[styles.panel,{backgroundColor:appearance.card}]}>
        <Text style={styles.heading}>恢复前的那份留底</Text>
        {action('backup-recovery','导出最近的留底副本',()=>void run(async()=>{
          const text=await readPrivateRecoveryCopy();if(text===null){setMessage('暂无恢复前的留底。');return;}await exportText(text,'西米OS-恢复前留底.ximi');
        }),busy)}
        {Platform.OS!=='web'&&action('backup-copy-recovery','复制留底文字',()=>void run(async()=>{
          const text=await readPrivateRecoveryCopy();
          if(text===null){setMessage('暂无恢复前的留底。');return;}
          if(text.length>NATIVE_TEXT_LIMIT)throw new Error('留底超过当前设备的安全复制上限，原副本仍在本机。');
          Clipboard.setString(text);setMessage('已复制，请粘贴到私密位置。');
        }),busy)}
      </View>
    </ScrollView>
  </SafeAreaView>;
}
const styles=StyleSheet.create({
  page:{flex:1,backgroundColor:colors.background},header:{flexDirection:'row',gap:10,alignItems:'center',paddingHorizontal:10},
  content:{padding:12,gap:11,paddingBottom:25},title:{fontSize:23,fontWeight:'700',color:colors.textPrimary},
  panel:{padding:12,gap:9,borderRadius:7,backgroundColor:colors.card},heading:{fontSize:16,fontWeight:'700',color:colors.textPrimary},
  copy:{fontSize:14,lineHeight:22,color:colors.textPrimary},meta:{fontSize:13,color:colors.textSecondary,lineHeight:20},
  status:{fontSize:14,color:colors.textPrimary,padding:6},button:{minHeight:43,justifyContent:'center',paddingHorizontal:5},
  link:{fontSize:14,fontWeight:'600',color:colors.purpleDark},disabled:{opacity:.45},
  input:{minHeight:82,borderRadius:6,padding:10,textAlignVertical:'top',backgroundColor:colors.background,color:colors.textPrimary},
});
