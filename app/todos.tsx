import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../constants/theme';
import { ProfileButton, useAppearance, useTabHome } from '../components/shell/Appearance';
import { TodoFormModal } from '../components/todotab/TodoFormModal';
import { quickAddTodo } from '../lib/capture';
import { useDataBus } from '../lib/dataBus';
import {lifeDay} from '../lib/lifeJournalModel';
import {TodoSubtasks} from '../components/private/TodoSubtasks';
import { rescheduleAll } from '../lib/ling/proactive';
import { addItem, formatRepeatLabel, parseDateKey, setItemDone } from '../lib/todo';
import { loadCompletions, loadItems } from '../lib/todoLocal';
import { useTodoStore } from '../lib/todoStore';
import { workspaceTodos, type TodoView, type WorkspaceTodo } from '../lib/todoWorkspace';
import type { TodoCompletion, TodoItem } from '../types';

const VIEWS: {id: TodoView; label: string}[] = [
  {id:'today',label:'今天'}, {id:'tomorrow',label:'明天'}, {id:'future',label:'未来'},
  {id:'inbox',label:'收集箱'}, {id:'overdue',label:'过期'}, {id:'done',label:'已完成'},
];

export default function TodosScreen() {
  const appearance=useAppearance();
  const inTab=useTabHome();
  const [now, setNow] = useState(Date.now);
  const today = lifeDay(new Date(now));
  const [view, setView] = useState<TodoView>('today');
  const [items, setItems] = useState<TodoItem[]>([]);
  const [completions, setCompletions] = useState<TodoCompletion[]>([]);
  const [draft, setDraft] = useState('');
  const [subview,setSubview]=useState<string|null>(null);
  const [editor, setEditor] = useState<TodoItem | 'new' | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [undo, setUndo] = useState<WorkspaceTodo | null>(null);
  const writing = useRef(false);
  const request = useRef(0);
  const categories = useTodoStore(s => s.categories);
  const refreshCategories = useTodoStore(s => s.fetchAll);
  const version = useDataBus(s => s.version);
  const date = useMemo(() => {
    const d = parseDateKey(today);
    if (view === 'tomorrow') d.setDate(d.getDate() + 1);
    return d;
  }, [today, view]);

  const reload = useCallback(async () => {
    const current = ++request.current;
    try {
      const [i, c] = await Promise.all([loadItems(), loadCompletions()]);
      if (request.current === current) { setItems(i); setCompletions(c); setReady(true); }
    } catch {
      if (request.current === current) setMessage('事项读取失败，返回后可重试。');
    }
  }, []);
  useFocusEffect(useCallback(() => {
    setNow(Date.now()); void reload(); void refreshCategories();
    const clock = setInterval(() => setNow(Date.now()), 30000);
    return () => { clearInterval(clock); request.current++; };
  }, [reload, refreshCategories]));
  useEffect(() => { if (version) void reload(); }, [version, reload]);

  const rows = useMemo(() => workspaceTodos(items, completions, today, view), [items, completions, today, view]);
  function changed() {
    setEditor(null);
    void reload();
    useDataBus.getState().bump();
    void rescheduleAll().catch(() => {});
  }
  async function action(run: () => Promise<void>) {
    if (!ready || writing.current) return;
    writing.current = true; setBusy(true); setMessage(''); setUndo(null);
    try { await run(); changed(); }
    catch { setMessage('这次没保存好，请重试。'); }
    finally { writing.current = false; setBusy(false); }
  }
  function add() {
    const text = draft.trim();
    if (!text) return;
    void action(async () => {
      if (view === 'inbox') {
        await addItem({ content: text, date: today, inbox: true });
        setMessage('已收到收集箱，安排日期后才会出现在日程。');
      } else {
        const key = view === 'tomorrow' ? lifeDay(new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12)) : today;
        const created = await quickAddTodo(text, key, new Date(), 2);
        setMessage(`已添加 · ${created.label}`);
      }
      setDraft('');
    });
  }
  function toggle(row: WorkspaceTodo) {
    void action(async () => {
      await setItemDone(row.item, row.date, !row.done);
      setUndo(row); setMessage(row.done ? '已恢复为待办。' : '已完成。');
    });
  }

  return <SafeAreaView style={[styles.screen,{backgroundColor:appearance.background}]} edges={inTab?['top']:['top','bottom']}>
    <View style={styles.header}>
      {!inTab&&<Pressable accessibilityRole="button" accessibilityLabel="返回" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={styles.small}>
        <Text style={styles.heading}>‹</Text>
      </Pressable>}
      <Text style={[styles.heading,{color:appearance.text,fontFamily:appearance.titleFont}]}>事项</Text>
      <Pressable testID="todo-workspace-add-form" accessibilityRole="button" style={styles.small} onPress={() => setEditor('new')}>
        <Text style={[styles.link,{color:appearance.accent}]}>详细添加</Text>
      </Pressable>
      {inTab&&<ProfileButton/>}
    </View>
    <View style={styles.filterArea}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {VIEWS.map(({id,label}) => <Pressable key={id} testID={`todo-workspace-${id}`} accessibilityRole="button"
          accessibilityState={{selected:view===id}} aria-selected={view===id} onPress={() => { setView(id); setUndo(null); setMessage(''); }}
          style={[styles.pill,{backgroundColor:view===id?appearance.accent:appearance.card}]}>
          <Text style={[styles.pillText, view===id && styles.pillTextOn]}>{label}</Text>
        </Pressable>)}
      </ScrollView>
    </View>
    {(view==='today' || view==='tomorrow' || view==='inbox') && <View style={[styles.compose,{backgroundColor:appearance.card}]}>
      <TextInput testID="todo-workspace-input" style={styles.input} value={draft} onChangeText={setDraft} maxLength={500}
        placeholder={view==='inbox' ? '写下暂时没安排的事' : '写一句，比如明天下午三点取快递'}
        placeholderTextColor={colors.textMuted} returnKeyType="done" onSubmitEditing={add} />
      <Pressable testID="todo-workspace-save" accessibilityRole="button" disabled={busy || !draft.trim() || !ready} style={styles.small} onPress={add}>
        <Text style={[styles.link,{color:appearance.accent}]}>添加</Text>
      </Pressable>
    </View>}
    {!!message && <View style={styles.feedback}><Text testID="todo-workspace-feedback" accessibilityLiveRegion="polite" style={styles.secondary}>{message}</Text>
      {undo && <Pressable testID="todo-workspace-undo" accessibilityRole="button" disabled={busy} onPress={() => {
        void action(async () => { await setItemDone(undo.item, undo.date, undo.done); setUndo(null); setMessage('已撤销。'); });
      }}><Text style={[styles.link,{color:appearance.accent}]}>撤销</Text></Pressable>}
    </View>}
    <FlatList data={rows} keyboardShouldPersistTaps="handled" keyExtractor={row => `${row.item.id}:${row.date}`}
      contentContainerStyle={styles.list} ListEmptyComponent={<Text style={styles.empty}>{ready ? '这一栏暂时没有事项。' : '正在读取事项…'}</Text>}
      renderItem={({item: row}) => {
        const cat = categories.find(x => x.id === row.item.category_id)?.name;
        const key=row.item.id+':'+row.date;
        return <View style={[styles.item,{backgroundColor:appearance.card}]}><View style={styles.itemLine}>
          {!row.item.inbox && <Pressable testID={`todo-workspace-check-${row.item.id}`} accessibilityRole="checkbox"
            accessibilityLabel={row.item.content} accessibilityState={{checked:row.done,disabled:busy}} aria-checked={row.done} disabled={busy}
            style={styles.check} onPress={() => toggle(row)}>
            <Text style={styles.checkText}>{row.done ? '✓' : '○'}</Text>
          </Pressable>}
          <Pressable testID={`todo-workspace-edit-${row.item.id}`} accessibilityRole="button" style={styles.itemBody} onPress={() => setEditor(row.item)}>
            <Text style={[styles.itemTitle,row.done && styles.itemDone]}>{row.item.content}</Text>
            <Text style={styles.secondary}>{row.item.inbox ? '点开安排日期' :
              [row.date, row.item.reminder_time, formatRepeatLabel(row.item), cat, row.item.important ? '优先' : null].filter(Boolean).join(' · ')}</Text>
          </Pressable>
          {!row.item.inbox&&<Pressable accessibilityRole="button" testID={`todo-subtasks-open-${row.item.id}`} style={styles.small}
            onPress={()=>setSubview(s=>s===key?null:key)}><Text style={[styles.link,{color:appearance.accent}]}>{subview===key?'收起':'子任务'}</Text></Pressable>}
          </View>
          {!row.item.inbox&&subview===key&&<TodoSubtasks key={key} row={row}/>}
        </View>;
      }} />
    <TodoFormModal visible={editor != null} item={editor === 'new' ? null : editor} initialDate={date}
      onClose={() => setEditor(null)} onSaved={changed} onDeleted={changed} />
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen:{flex:1,backgroundColor:colors.background},
  header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:10,minHeight:52},
  heading:{fontSize:22,fontWeight:'700',color:colors.textPrimary},
  small:{minHeight:44,minWidth:44,alignItems:'center',justifyContent:'center',paddingHorizontal:7},
  link:{color:colors.purpleDark,fontWeight:'600',fontSize:14},
  filterArea:{minHeight:48},
  filters:{paddingHorizontal:12,alignItems:'center',gap:5},
  pill:{minHeight:40,justifyContent:'center',paddingHorizontal:10,borderRadius:6,backgroundColor:colors.card},
  pillOn:{backgroundColor:colors.purpleDark},
  pillText:{color:colors.textPrimary,fontSize:14},pillTextOn:{color:'#fff',fontWeight:'600'},
  compose:{marginHorizontal:14,marginVertical:7,flexDirection:'row',alignItems:'center',borderRadius:7,backgroundColor:colors.card},
  input:{flex:1,minWidth:0,minHeight:44,paddingHorizontal:9,color:colors.textPrimary,fontSize:14},
  feedback:{paddingHorizontal:16,paddingVertical:9,flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},
  list:{paddingHorizontal:14,paddingBottom:76},
  itemLine:{flexDirection:'row',alignItems:'center'},item:{minHeight:61,backgroundColor:colors.card,marginVertical:2,borderRadius:6},
  itemBody:{flex:1,minHeight:55,justifyContent:'center',paddingVertical:8,paddingHorizontal:9,gap:4},
  itemTitle:{color:colors.textPrimary,fontWeight:'500',fontSize:16},itemDone:{color:colors.textSecondary,textDecorationLine:'line-through'},
  check:{width:44,minHeight:44,alignItems:'center',justifyContent:'center'},checkText:{color:colors.purpleDark,fontSize:22,fontWeight:'600'},
  secondary:{color:colors.textSecondary,fontSize:13},empty:{paddingVertical:24,color:colors.textSecondary,textAlign:'center'},
});
