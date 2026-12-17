import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Modal,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {router,useFocusEffect,useLocalSearchParams} from 'expo-router';
import {SafeAreaView} from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import {useAppearance,useTabHome,ProfileButton} from '../components/shell/Appearance';
import {JournalHistory} from '../components/life/JournalHistory';
import {DiaryRewrite} from '../components/life/DiaryRewrite';
import {DailyFacts} from '../components/life/DailyFacts';
import {LifePhoto} from '../components/life/LifePhoto';
import {changeNotePhotos,readNotePhotos,saveLifePhoto,releaseUnusedPhotos,appendDraftToHandwritten,editLifeDraft,getLifeDraft,listLifePosts,readHandwritten,readLegacyDiary,refreshLifeDrafts,saveHandwritten} from '../lib/lifeJournal';
import {foodLabel,lifeClock,lifeDay,parseLifeDate,shiftLifeDay,type LifePost,type LocalDraft} from '../lib/lifeJournalModel';
import {useDataBus} from '../lib/dataBus';

export default function LifeDiaryScreen(){
  const theme=useAppearance(),isTab=useTabHome();
  const styles=useMemo(()=>makeStyles(theme),[theme]);
  const [history,setHistory]=useState(false);
  const [photos,setPhotos]=useState<string[]>([]);
  const [remove,setRemove]=useState('');
  const [large,setLarge]=useState('');
  const [saving,setSaving]=useState<'pending'|'failed'|null>(null);
  const scroll=useRef<ScrollView>(null);
  const btn=(id:string,label:string,fn:()=>void,disabled=false)=><Pressable testID={id} accessibilityRole="button" disabled={disabled}
  onPress={fn} style={[styles.button,disabled&&styles.disabled]}><Text style={styles.link}>{label}</Text></Pressable>;

  const selection=useLocalSearchParams<{day?:string}>();
  const initial=typeof selection.day==='string'&&parseLifeDate(selection.day)?selection.day:lifeDay(new Date());
  const [day,setDay]=useState(initial);
  const [inputDay,setInputDay]=useState(initial);
  const [loaded,setLoaded]=useState('');
  const [posts,setPosts]=useState<LifePost[]>([]);
  const [note,setNote]=useState('');
  const [legacy,setLegacy]=useState('');
  const [draft,setDraft]=useState<LocalDraft|null>(null);
  const [edit,setEdit]=useState(false);
  const [draftModel,setDraftModel]=useState<string>();
  const [draftText,setDraftText]=useState('');
  const [status,setStatus]=useState('');
  const [confirm,setConfirm]=useState<'delete'|'refresh'|null>(null);
  const [busy,setBusy]=useState(false);
  const [appended,setAppended]=useState<string|null>(null);
  const lock=useRef(false),activeDay=useRef(day),typed=useRef(0),loadId=useRef(0);
  activeDay.current=day;
  const version=useDataBus(s=>s.version);
  useFocusEffect(useCallback(()=>{
    const id=++loadId.current;
    setLoaded('');setRemove('');setSaving(null);setEdit(false);setStatus('');setConfirm(null);setAppended(null);
    void (async()=>{
      try{
        const rows=await listLifePosts();
        await refreshLifeDrafts(rows,lifeDay(new Date()));
        const [text,current,old,pics]=await Promise.all([readHandwritten(day),getLifeDraft(day),readLegacyDiary(day),readNotePhotos(day)]);
        if(loadId.current!==id)return;
        setPosts(rows);setPhotos(pics);setNote(text);setDraft(current);setLegacy(old);setLoaded(day);
      }catch{if(loadId.current===id)setStatus('这一天暂时读取失败，切换日期后可重试。');}
    })();
    return()=>{loadId.current++;};
  },[day]));
  useEffect(()=>{
    if(!version||loaded!==day)return;
    let active=true;
    void Promise.all([listLifePosts(),getLifeDraft(day)]).then(([p,d])=>{
      if(active&&!lock.current){setPosts(p);setDraft(d);}
    }).catch(()=>{});
    return()=>{active=false;};
  },[version,day,loaded]);
  const entries=useMemo(()=>posts.filter(p=>lifeDay(p.at)===day).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)),[posts,day]);
  function g(k:string){
    if(lock.current)return;
    if(!parseLifeDate(k)){setStatus('日期请用 YYYY-MM-DD。');return;}
    if(saving){setStatus('请等待日记保存完成，失败时点保存重试。');return;}
    if(edit&&draftText!==draft?.text){setStatus('请保存整理稿或取消编辑后切换日期。');return;}
    setDay(k);setInputDay(k);setHistory(false);scroll.current?.scrollTo({y:0,animated:false});
  }
  function type(text:string){
    setSaving('pending');setNote(text);setAppended(null);const stamp=++typed.current;const key=day;setStatus('正在保存…');
    void saveHandwritten(day,text).then(()=>{if(activeDay.current===key&&typed.current===stamp){setSaving(null);setStatus('手写日记已保存。');}})
      .catch(()=>{if(activeDay.current===key&&typed.current===stamp){setSaving('failed');setStatus('手写日记保存失败，请点保存重试。');}});
  }
  async function action(work:()=>Promise<void>){
    if(lock.current||loaded!==day)return;
    lock.current=true;setBusy(true);setStatus('');setConfirm(null);
    try{await work();}catch(e){setStatus(e instanceof Error?e.message:'操作未完成，请重试。');}
    finally{lock.current=false;setBusy(false);}
  }
  function addPhoto(){
    void action(async()=>{
      const selected=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsMultipleSelection:true,selectionLimit:9-photos.length,quality:.45,base64:true});
      if(selected.canceled)return;
      const ids:string[]=[];
      try{
        for(const image of selected.assets.slice(0,9-photos.length))ids.push(await saveLifePhoto(image.base64??'',image.mimeType??'image/jpeg'));
        setPhotos(await changeNotePhotos(day,ids));setRemove('');setStatus('照片已保存到手写日记。');
      }catch(error){
        await releaseUnusedPhotos(ids).catch(()=>{});throw error;
      }
    });
  }
  function thumbnail(id:string){
    return <Pressable key={id} accessibilityRole="button" accessibilityLabel="打开日记照片" testID={'life-diary-view-'+id} onPress={()=>setLarge(id)}><LifePhoto id={id}/></Pressable>;
  }
  function generate(){
    if(draft?.origin==='edited'&&confirm!=='refresh'){setConfirm('refresh');return;}
    void action(async()=>{
      const rows=await listLifePosts();setPosts(rows);
      const d=await refreshLifeDrafts(rows,lifeDay(new Date()),day);setDraft(d);setEdit(false);
      setStatus(d?.text?'已整理当天文字记录。':'这一天暂时没有可整理的文字。');
    });
  }
  return <SafeAreaView edges={isTab?['top']:undefined} style={styles.screen}>
    <View style={styles.header}>{!isTab&&btn('life-diary-back','返回',()=>router.canGoBack()?router.back():router.replace('/'),busy)}<Text style={styles.title}>日记</Text>
      {btn('life-diary-history','日历与搜索',()=>setHistory(true),busy||!!saving||edit||loaded!==day)}
      {btn('life-diary-today','回到今天',()=>g(lifeDay(new Date())),busy)}{isTab&&<ProfileButton/>}</View>
    <View style={styles.dateRow}>{btn('life-diary-prev','‹ 前一天',()=>g(shiftLifeDay(day,-1)),busy)}
      <TextInput testID="life-diary-date" accessibilityLabel="日记日期" returnKeyType="go" onSubmitEditing={()=>g(inputDay)}
        style={styles.dateInput} value={inputDay} maxLength={10} onChangeText={setInputDay}/>
      {btn('life-diary-jump','跳转',()=>g(inputDay),busy)}
      {btn('life-diary-next','后一天 ›',()=>g(shiftLifeDay(day,1)),busy)}</View>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
      {!!status&&<Text testID="life-diary-status" accessibilityLiveRegion="polite" style={styles.meta}>{status}</Text>}
      {loaded===day&&<>
        <View style={styles.panel}>
          <Text style={styles.heading}>今天发生了什么</Text>
          <DailyFacts key={day} day={day} entries={entries} version={version}/>
          {!entries.length&&<Text style={styles.meta}>这天暂时没有生活动态。</Text>}
          {entries.map(p=><View key={p.id} style={styles.entry} testID={`life-diary-entry-${p.id}`}>
            <Text style={styles.meta}>{lifeClock(p.at)} · {p.kind} · {p.origin==='chatgpt_import'?'ChatGPT 导入':p.source==='fragment'?'原随心记':'手动记录'}{p.exclude?' · 不纳入整理':''}</Text>
            {!!p.text&&<Text style={styles.copy}>{p.text}</Text>}
            {p.food&&<Text style={styles.meta}>{foodLabel(p.food)}</Text>}
            {!!p.photos.length&&<View style={styles.photos}>{p.photos.map(thumbnail)}</View>}
          </View>)}
        </View>
        <View style={styles.panel}>
          <Text style={styles.heading}>我的日记</Text>
          <TextInput testID="life-diary-handwritten" accessibilityLabel="手写日记" style={styles.textArea} multiline maxLength={32000} value={note}
            onChangeText={type} editable={!busy} placeholder="写一两句，或把这一天慢慢写下来。" placeholderTextColor={theme.muted}/>
          {!!photos.length&&<View style={styles.photos}>{photos.map(id=><View key={id}>{thumbnail(id)}
            {btn('life-diary-remove-'+id,remove===id?'确认移除':'移除',()=>{
              if(remove!==id){setRemove(id);return;}
              void action(async()=>{setPhotos(await changeNotePhotos(day,[],id));setRemove('');setStatus('已移除日记照片。');});
            },busy)}
          </View>)}</View>}
          <View style={styles.actions}>
            {btn('life-diary-hand-save','保存',()=>type(note),busy)}
            {btn('life-diary-add-photo','添加日记照片',addPhoto,busy||photos.length>=9)}
          </View>
          {!!legacy&&<><Text style={styles.meta}>以前写在日程页的日记 · 原文</Text><Text testID="life-diary-legacy" style={styles.copy}>{legacy}</Text></>}
        </View>
        <View style={styles.panel}>
          <Text style={styles.heading}>帮我回顾</Text>
          <Text style={styles.meta}>{(edit?draftModel:draft?.model)?(edit?draftModel:draft?.model)+' 辅助整理':draft?.origin==='edited'?'已编辑的整理稿':'本地整理稿 · 只摘录当天的原文'} · 与手写日记分开保存</Text>
          {edit?<TextInput testID="life-diary-draft-input" value={draftText} onChangeText={setDraftText} editable={!busy}
            style={styles.textArea} multiline maxLength={32000}/>:<Text testID="life-diary-draft" style={styles.copy}>{draft?.text||'这天暂时没有整理稿。'}</Text>}
          {edit?<View style={styles.actions}>
            {btn('life-diary-draft-cancel','取消编辑',()=>setEdit(false),busy)}
            {btn('life-diary-draft-save','保存整理稿',()=>void action(async()=>{setDraft(await editLifeDraft(day,draftText,draftModel));setEdit(false);setStatus('整理稿已保存。');}),busy)}
          </View>:<View style={styles.actions}>
            {btn('life-diary-generate',confirm==='refresh'?'确认替换整理稿':draft?.text?'重新整理':'整理当天',generate,busy)}
            {!!draft?.text&&btn('life-diary-edit','编辑整理稿',()=>{setDraftModel(draft.model);setDraftText(draft.text);setEdit(true);},busy)}
            {!!draft?.text&&btn('life-diary-append',appended===draft.text?'已追加':'追加到我的日记',()=>void action(async()=>{
              const text=await appendDraftToHandwritten(day,draft.text,note);setNote(text);setAppended(draft.text);setStatus('已追加，原手写内容完整保留。');
            }),busy||!!saving||appended===draft.text)}
            {!!draft?.text&&btn('life-diary-delete',confirm==='delete'?'确认删除整理稿':'删除整理稿',()=>{
              if(confirm!=='delete'){setConfirm('delete');return;}
              void action(async()=>{setDraft(await editLifeDraft(day,null));setStatus('整理稿已删除，手写日记保留。');});
            },busy)}
          </View>}
          {!edit&&<DiaryRewrite key={day} entries={entries} disabled={busy} onUse={(text,model)=>{
            setConfirm(null);setDraftModel(model);setDraftText(text);setEdit(true);
          }}/>}
        </View>
      </>}
    </ScrollView>
    {history&&<JournalHistory day={day} posts={posts} onClose={()=>setHistory(false)} onPick={g}/>}
    <Modal visible={!!large} animationType="fade" onRequestClose={()=>setLarge('')}>
      <SafeAreaView style={{flex:1,backgroundColor:'#17161b'}}>
        <Pressable accessibilityRole="button" testID="life-diary-close-photo" onPress={()=>setLarge('')} style={{padding:16}}>
          <Text style={{color:'white'}}>关闭大图</Text>
        </Pressable>
        {!!large&&<LifePhoto id={large} large/>}
      </SafeAreaView>
    </Modal>
  </SafeAreaView>;
}

const makeStyles=(theme:ReturnType<typeof useAppearance>)=>StyleSheet.create({
 screen:{flex:1,backgroundColor:theme.background},header:{minHeight:52,flexDirection:'row',alignItems:'center',paddingHorizontal:9,gap:7},
 title:{flex:1,fontFamily:theme.titleFont,fontWeight:'700',fontSize:24,color:theme.text},heading:{fontSize:17,fontWeight:'700',color:theme.text},
 dateRow:{flexDirection:'row',alignItems:'center',gap:2,paddingHorizontal:7},dateInput:{flex:1,minHeight:40,minWidth:86,backgroundColor:theme.card,color:theme.text,textAlign:'center',borderRadius:6},
 button:{minHeight:39,paddingHorizontal:7,justifyContent:'center'},link:{color:theme.accent,fontWeight:'600',fontSize:13},disabled:{opacity:.5},
 body:{padding:12,gap:10,paddingBottom:90},panel:{backgroundColor:theme.card,padding:10,borderRadius:7,gap:8},
 meta:{color:theme.muted,fontSize:13,lineHeight:18},entry:{paddingVertical:5,gap:4},copy:{color:theme.text,fontSize:15,lineHeight:22},
 photos:{flexDirection:'row',flexWrap:'wrap',gap:4},textArea:{minHeight:95,padding:9,textAlignVertical:'top',backgroundColor:theme.background,borderRadius:6,color:theme.text},
 actions:{flexDirection:'row',flexWrap:'wrap',gap:3},
});
