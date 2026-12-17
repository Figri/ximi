import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Modal,Pressable,ScrollView,SectionList,StyleSheet,Text,TextInput,View} from 'react-native';
import {router,useFocusEffect,useLocalSearchParams} from 'expo-router';
import {SafeAreaView} from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import {useAppearance,useTabHome,ProfileButton} from '../components/shell/Appearance';
import {FoodEditor} from '../components/life/FoodEditor';
import {LifePhoto} from '../components/life/LifePhoto';
import {dropLifePost,listLifePosts,putLifePost,refreshLifeDrafts,releaseUnusedPhotos,saveLifePhoto} from '../lib/lifeJournal';
import {foodForm,foodLabel,parseFood,groupLifePosts,LIFE_KINDS,lifeClock,lifeDateKey,lifeDay,parsePostMoment,type LifeKind,type LifePost} from '../lib/lifeJournalModel';
import {useDataBus} from '../lib/dataBus';
import {addItem} from '../lib/todo';

export default function LifeScreen(){
  const theme=useAppearance(),isTab=useTabHome();
  const styles=useMemo(()=>makeStyles(theme),[theme]);
  const compose=useLocalSearchParams<{compose?:string}>().compose;
  const opened=useRef(false);
  const [food,setFood]=useState(()=>foodForm());
  const link=(id:string,label:string,press:()=>void,opt?:{disabled?:boolean;strong?:boolean})=>
  <Pressable accessibilityRole="button" testID={id} disabled={opt?.disabled} onPress={press} style={[styles.button,opt?.strong&&styles.primary,opt?.disabled&&{opacity:.5}]}>
    <Text style={[styles.link,opt?.strong&&styles.white]}>{label}</Text>
  </Pressable>;

  const [posts,setPosts]=useState<LifePost[]>([]);
  const [ready,setReady]=useState(false);
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('全部');
  const [editor,setEditor]=useState<LifePost|'new'|null>(null);
  const [draft,setDraft]=useState('');
  const [kind,setKind]=useState<LifeKind>('日常');
  const [day,setDay]=useState('');
  const [clock,setClock]=useState('');
  const [photos,setPhotos]=useState<string[]>([]);
  const [exclude,setExclude]=useState(false);
  const [large,setLarge]=useState<string|null>(null);
  const [confirm,setConfirm]=useState(false);
  const [expanded,setExpanded]=useState<Record<string,boolean>>({});
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const temp=useRef<string[]>([]);
  const alive=useRef(true);
  const version=useDataBus(s=>s.version);
  const reload=useCallback(async()=>{
    try{
      const list=await listLifePosts();
      if(alive.current){setPosts(list);setReady(true);}
    }catch{if(alive.current)setMessage('生活记录暂时无法读取，返回后可重试。');}
  },[]);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;void releaseUnusedPhotos(temp.current).catch(()=>{});};},[]);
  useFocusEffect(useCallback(()=>{void reload();},[reload]));
  useEffect(()=>{if(version)void reload();},[version,reload]);
  const sections=useMemo(()=>groupLifePosts(posts,query,filter),[posts,query,filter]);

  useEffect(()=>{
    if(ready&&compose==='1'&&!opened.current){
      opened.current=true;enter('new');
    }
  },[ready,compose]);

  function enter(post:LifePost|'new'){
    const now=post==='new'?new Date():new Date(post.at);
    setFood(foodForm(post==='new'?undefined:post.food));setEditor(post);setDraft(post==='new'?'':post.text);setKind(post==='new'?'日常':post.kind);
    setDay(lifeDateKey(now));setClock(lifeClock(now));setPhotos(post==='new'?[]:post.photos);
    setExclude(post==='new'?false:!!post.exclude);setMessage('');setConfirm(false);
  }
  function close(){
    if(lock.current)return;
    void releaseUnusedPhotos(temp.current).catch(()=>{});temp.current=[];
    setEditor(null);setConfirm(false);setMessage('');
    if(compose==='1'&&router.canGoBack())router.back();
  }
  async function run(work:()=>Promise<void>){
    if(lock.current)return;
    lock.current=true;setBusy(true);setMessage('');
    try{await work();}catch(e){if(alive.current)setMessage(e instanceof Error?e.message:'操作未完成，请重试。');}
    finally{lock.current=false;if(alive.current)setBusy(false);}
  }
  function pick(camera=false){
    void run(async()=>{
      if(photos.length>=6)throw new Error('一条动态最多六张照片。');
      const options={mediaTypes:['images'] as ImagePicker.MediaType[],allowsMultipleSelection:!camera,selectionLimit:6-photos.length,quality:.45,base64:true};
      if(camera){
        const grant=await ImagePicker.requestCameraPermissionsAsync();
        if(!grant.granted)throw new Error('相机权限未打开，相册选图仍可用。');
      }
      const result=camera?await ImagePicker.launchCameraAsync(options):await ImagePicker.launchImageLibraryAsync(options);
      if(result.canceled)return;
      for(const asset of result.assets.slice(0,6-photos.length)){
        const id=await saveLifePhoto(asset.base64??'',asset.mimeType??'image/jpeg');
        if(!alive.current){await releaseUnusedPhotos([id]);return;}
        temp.current.push(id);setPhotos(current=>[...current,id]);
      }
    });
  }
  function saved(){
    setEditor(null);setConfirm(false);
    if(compose==='1'&&router.canGoBack())router.back();else void reload();
    useDataBus.getState().bump();
    void listLifePosts().then(p=>refreshLifeDrafts(p,lifeDay(new Date()))).catch(()=>{});
  }
  function submit(){
    if(!editor)return;
    const at=parsePostMoment(day,clock);
    if(!at){setMessage('日期和时间请用 YYYY-MM-DD、HH:MM。');return;}
    void run(async()=>{
      await putLifePost({text:draft,at:at.toISOString(),kind,photos,exclude,food:kind==='饮食'?parseFood(food):undefined},editor==='new'?undefined:editor.id);
      await releaseUnusedPhotos(temp.current).catch(()=>{});temp.current=[];saved();setMessage('动态已保存。');
    });
  }

  return <SafeAreaView edges={isTab?['top'] : undefined} style={styles.screen}>
    <View style={styles.top}>
      {!isTab&&link('life-back','返回',()=>router.canGoBack()?router.back():router.replace('/'))}
      <Text style={styles.heading}>生活</Text>
      {!isTab&&link('life-diary','日记',()=>router.push('/life-diary'))}
      {link('life-new',isTab?'记饮食':'＋ 记录',()=>{enter('new');if(isTab)setKind('饮食');},{strong:!isTab,disabled:!ready})}
      {isTab&&<ProfileButton/>}
    </View>
    <TextInput testID="life-search" style={styles.search} value={query} onChangeText={setQuery} placeholder="搜一句话或日期" placeholderTextColor={theme.muted}/>
    <View style={styles.filterRow}><ScrollView horizontal contentContainerStyle={styles.filters} showsHorizontalScrollIndicator={false}>
      {['全部','照片',...LIFE_KINDS,'ChatGPT'].map(f=><Pressable key={f} testID={`life-filter-${f}`} accessibilityRole="button" aria-selected={f===filter}
        style={[styles.chip,f===filter&&styles.primary]} onPress={()=>setFilter(f)}>
        <Text style={[styles.link,f===filter&&styles.white]}>{f}</Text>
      </Pressable>)}
    </ScrollView></View>
    {!!message&&!editor&&<Text style={styles.status} testID="life-status" accessibilityLiveRegion="polite">{message}</Text>}
    <SectionList testID="life-feed" contentContainerStyle={{paddingBottom:isTab?90:15}} sections={sections} keyExtractor={p=>p.id} stickySectionHeadersEnabled
      ListEmptyComponent={<Text style={styles.empty}>{ready?'这一栏暂时没有动态。':'正在读取生活记录…'}</Text>}
      renderSectionHeader={({section})=><View style={styles.section}>
        <Text testID={`life-day-${section.title}`} style={styles.dayTitle}>{section.title}  ·  {section.data.length} 条</Text>
        {link(`life-open-day-${section.title}`,'当天日记',()=>router.push({pathname:'/life-diary',params:{day:section.title}}))}
      </View>}
      renderItem={({item:p})=><View testID={`life-post-${p.id}`} style={styles.post}>
        <View style={styles.postHead}><Text style={styles.meta}>{lifeClock(p.at)} · {p.kind} · {p.origin==='chatgpt_import'?'ChatGPT 导入':p.source==='fragment'?'原随心记':'手动记录'}{p.exclude?' · 不纳入整理':''}</Text>
          {p.source==='manual'&&link(`life-edit-${p.id}`,'编辑',()=>enter(p))}</View>
        {!!p.text&&<Text style={styles.body} numberOfLines={expanded[p.id]?undefined:4}>{p.text}</Text>}
        {p.food&&<Text testID={`life-food-label-${p.id}`} style={[styles.meta,{lineHeight:19}]}>{foodLabel(p.food)}</Text>}
        {(p.text.length>65||p.text.split('\n').length>4)&&link(`life-expand-${p.id}`,expanded[p.id]?'收起':'展开',()=>setExpanded(x=>({...x,[p.id]:!x[p.id]})))}
        {!!p.photos.length&&<View style={styles.photos}>{p.photos.map(id=><Pressable key={id} testID={`life-show-photo-${id}`} accessibilityRole="button" onPress={()=>setLarge(id)}><LifePhoto id={id}/></Pressable>)}</View>}
        {!!p.text&&link(`life-to-todo-${p.id}`,'转事项',()=>void run(async()=>{
          await addItem({content:p.text.slice(0,180),date:lifeDay(new Date()),inbox:true});
          useDataBus.getState().bump();setMessage('已放入事项收集箱，等你安排。');
        }),{disabled:busy})}
      </View>}
    />
    <Modal visible={editor!==null} onRequestClose={close} animationType="slide">
      <SafeAreaView style={styles.screen}>
        <View style={styles.top}>{link('life-close','取消',close,{disabled:busy})}
          <Text style={styles.heading}>{editor==='new'?'记一条':'编辑动态'}</Text>
          {link('life-save','保存',submit,{strong:true,disabled:busy})}
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
          <TextInput testID="life-input" value={draft} editable={!busy} onChangeText={setDraft} multiline maxLength={8000} style={styles.textArea} placeholder="写点今天的事" placeholderTextColor={theme.muted}/>
          <Text style={styles.meta}>语音记录可用键盘的麦克风转文字。</Text>
          <View style={styles.photos}>{photos.map(id=><View key={id}><LifePhoto id={id}/>
            {link(`life-remove-photo-${id}`,'移除',()=>setPhotos(x=>x.filter(p=>p!==id)),{disabled:busy})}</View>)}</View>
          <View style={styles.row}>{link('life-photo-pick','相册',()=>pick(),{disabled:busy})}{link('life-camera','拍照',()=>pick(true),{disabled:busy})}</View>
          <ScrollView horizontal contentContainerStyle={styles.filters} showsHorizontalScrollIndicator={false}>
            {LIFE_KINDS.map(k=><Pressable key={k} testID={`life-kind-${k}`} accessibilityRole="button" disabled={busy} aria-selected={k===kind} style={[styles.chip,k===kind&&styles.primary]} onPress={()=>setKind(k)}>
              <Text style={[styles.link,k===kind&&styles.white]}>{k}</Text></Pressable>)}
          </ScrollView>
          {kind==='饮食'&&<FoodEditor key={photos[0]||'manual'} value={food} onChange={setFood} photo={photos[0]} disabled={busy}/>}
          <View style={styles.row}><TextInput testID="life-date-input" accessibilityLabel="记录日期" style={styles.dateInput} value={day} editable={!busy} maxLength={10} onChangeText={setDay}/>
            <TextInput testID="life-time-input" accessibilityLabel="记录时间" style={styles.dateInput} value={clock} editable={!busy} maxLength={5} onChangeText={setClock}/></View>
          {link('life-exclude',exclude?'已排除每日整理':'从每日整理排除',()=>setExclude(x=>!x),{disabled:busy})}
          {!!message&&<Text style={styles.status} testID="life-editor-status" accessibilityLiveRegion="polite">{message}</Text>}
          {editor&&editor!=='new'&&link('life-delete',confirm?'确认删除这条动态':'删除动态',()=>{
            if(!confirm){setConfirm(true);return;}
            void run(async()=>{await dropLifePost(editor.id);await releaseUnusedPhotos(temp.current).catch(()=>{});temp.current=[];saved();setMessage('动态已删除。');});
          },{disabled:busy})}
        </ScrollView>
      </SafeAreaView>
    </Modal>
    <Modal visible={large!==null} onRequestClose={()=>setLarge(null)} animationType="fade">
      <SafeAreaView style={styles.dark}>{link('life-close-photo','关闭大图',()=>setLarge(null),{strong:true})}{large&&<LifePhoto id={large} large/>}</SafeAreaView>
    </Modal>
  </SafeAreaView>;
}

const makeStyles=(theme:ReturnType<typeof useAppearance>)=>StyleSheet.create({
 screen:{flex:1,backgroundColor:theme.background},top:{minHeight:53,flexDirection:'row',alignItems:'center',gap:4,paddingHorizontal:8},
 heading:{flex:1,fontFamily:theme.titleFont,fontSize:24,color:theme.text,fontWeight:'700'},button:{minHeight:39,paddingHorizontal:8,justifyContent:'center',borderRadius:6},
 link:{fontSize:13,color:theme.accent,fontWeight:'600'},primary:{backgroundColor:theme.accent},white:{color:'#fff'},
 search:{minHeight:41,marginHorizontal:14,paddingHorizontal:10,backgroundColor:theme.card,borderRadius:6,color:theme.text},
 filterRow:{minHeight:43},filters:{paddingHorizontal:9,paddingVertical:6,gap:6,alignItems:'center'},
 chip:{minHeight:34,paddingHorizontal:9,justifyContent:'center',backgroundColor:theme.card,borderRadius:6},
 section:{paddingHorizontal:14,flexDirection:'row',justifyContent:'space-between',alignItems:'center',backgroundColor:theme.background},
 dayTitle:{fontSize:14,color:theme.text,fontWeight:'700'},post:{backgroundColor:theme.card,paddingHorizontal:13,paddingBottom:3,marginHorizontal:13,marginBottom:5,borderRadius:6},
 postHead:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',minHeight:35},meta:{color:theme.muted,fontSize:12,flexShrink:1},
 body:{color:theme.text,fontSize:15,lineHeight:22},status:{color:theme.muted,padding:8},empty:{textAlign:'center',color:theme.muted,padding:20},
 form:{padding:14,gap:10},textArea:{minHeight:104,textAlignVertical:'top',backgroundColor:theme.card,padding:10,borderRadius:6,color:theme.text},
 row:{flexDirection:'row',alignItems:'center',gap:7},photos:{flexDirection:'row',flexWrap:'wrap',gap:5,paddingVertical:4},
 dateInput:{flex:1,backgroundColor:theme.card,padding:9,minHeight:42,color:theme.text,borderRadius:6},dark:{flex:1,backgroundColor:'#17161b'},
});
