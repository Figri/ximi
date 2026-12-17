import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { TimeCategory } from '../../types';
import { colors } from '../../constants/theme';
import {useTimerHandoff} from '../../lib/timerHandoff';
import { useDataBus } from '../../lib/dataBus';
import { changeTimeSession, discardTimeSession, finishTimeSession, readTimeSession, startTimeSession } from '../../lib/timeTimer';
import { elapsedTimerMs, formatTimerClock, type TimerSession } from '../../lib/timeTimerMath';

export function TimeTimer({ categories }: { categories: TimeCategory[] }) {
  const [session, setSession] = useState<TimerSession | null>(null);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [message, setMessage] = useState('');
  const [now, setNow] = useState(Date.now);
  const writing = useRef(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    readTimeSession().then(value => {
      if (active && !writing.current) {
        setSession(value); setNow(Date.now()); setReady(true);
      }
    }).catch(() => { if (active) setMessage('上次计时读取失败，返回时间页后可重试。'); });
    return () => { active = false; };
  }, []));
  const incoming=useTimerHandoff(s=>s.note);
  useFocusEffect(useCallback(()=>{
    if(!ready||!incoming)return;
    if(session){setMessage('本次计时结束后，可用待办标题开下一段。');return;}
    setNote(incoming);setOpen(true);useTimerHandoff.setState({note:null});
  },[incoming,ready,session]));
  const running = session?.runningSince != null;
  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [running]);

  async function act(run: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true); setMessage(''); setConfirmDiscard(false);
    try { await run(); }
    catch {
      setMessage('这次操作未完成，计时记录已尽量保留，请重试。');
      try { setSession(await readTimeSession()); } catch {}
    }
    finally { writing.current = false; setBusy(false); }
  }

  const button = (id: string, label: string, click: () => void, primary = false, disabled = busy) => (
    <Pressable testID={id} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
      style={[styles.button, primary && styles.primary, disabled && styles.disabled]} onPress={click}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </Pressable>
  );

  return <View style={styles.wrap} testID="time-timer">
    {session ? <>
      <View style={styles.row}>
        <View style={styles.details}>
          <Text numberOfLines={1} style={styles.label}>{session.note || categories.find(c => c.id === session.categoryId)?.name || '时间记录'}</Text>
          <Text testID="time-timer-clock" style={styles.clock}>{formatTimerClock(elapsedTimerMs(session, now))}</Text>
        </View>
        {!session.finishing && button('time-timer-toggle', running ? '暂停' : '继续', () => void act(async () => {
          setSession(await changeTimeSession(session.id, running ? 'pause' : 'resume'));
          setNow(Date.now());
        }))}
        {button('time-timer-finish', session.finishing ? '重试保存' : '结束并保存', () => void act(async () => {
          const result = await finishTimeSession(session.id);
          setSession(null); setNote(''); setOpen(false);
          setMessage(result.written ? (result.skippedOverlap ? '已保存；重叠时段保留原记录。' : '已保存到时间记录。')
            : result.skippedOverlap ? '已有时间记录覆盖这段，原记录保持不变。' : '这次计时不足一秒。');
          useDataBus.getState().bump();
        }), true)}
      </View>
      {!session.finishing && <View style={[styles.row, styles.discard]}>
        {confirmDiscard
          ? <>{button('time-timer-cancel-discard', '继续保留', () => setConfirmDiscard(false))}
            {button('time-timer-discard', '确认放弃', () => void act(async () => {
              await discardTimeSession(session.id); setSession(null); setOpen(false);
            }))}</>
          : button('time-timer-ask-discard', '放弃本次', () => setConfirmDiscard(true))}
      </View>}
    </> : <View style={styles.row}>
      <Text style={[styles.label, styles.details]}>实时计时</Text>
      {button('time-timer-open', open ? '收起' : '新计时', () => setOpen(o => !o), true, !ready || busy)}
    </View>}
    {!session && open && <>
      <TextInput testID="time-timer-note" value={note} onChangeText={setNote} maxLength={100}
        placeholder="给这段时间起个名字（可留空）" placeholderTextColor={colors.textMuted} style={styles.input} />
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categories}>
        {[{id: null, name: '未分类'}, ...categories.filter(c => !c.archived)].map(c =>
          <Pressable testID={`time-timer-category-${c.id ?? 'none'}`} accessibilityRole="button" accessibilityState={{ selected: category === c.id }}
            key={c.id ?? 'none'} style={[styles.button, category === c.id && styles.primary]} onPress={() => setCategory(c.id)}>
            <Text style={[styles.buttonText, category === c.id && styles.primaryText]}>{c.name}</Text>
          </Pressable>)}
      </ScrollView>
      <View style={styles.start}>{button('time-timer-start', '开始计时', () => void act(async () => {
        setSession(await startTimeSession(note, category)); setNow(Date.now()); setOpen(false);
      }), true)}</View>
    </>}
    {!!message && <Text accessibilityLiveRegion="polite" testID="time-timer-message" style={styles.message}>{message}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.card, marginHorizontal: 14, marginBottom: 8, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  details: { flex: 1, minWidth: 0 },
  label: { color: colors.textPrimary, fontWeight: '600', fontSize: 14 },
  clock: { color: colors.textPrimary, fontVariant: ['tabular-nums'], fontSize: 24, fontWeight: '600' },
  button: { borderRadius: 6, backgroundColor: colors.background, minHeight: 40, paddingHorizontal: 9, justifyContent: 'center' },
  buttonText: { color: colors.textPrimary, fontSize: 13 },
  primary: { backgroundColor: colors.purpleDark },
  primaryText: { color: '#fff', fontWeight: '600' },
  disabled: { opacity: 0.55 },
  input: { color: colors.textPrimary, backgroundColor: colors.background, minHeight: 42, marginTop: 8, borderRadius: 6, paddingHorizontal: 9 },
  categories: { gap: 6, paddingVertical: 8 },
  message: { marginTop: 8, color: colors.textMuted, fontSize: 13 },
  start: { alignItems: 'flex-end' },
  discard: { justifyContent: 'flex-end', marginTop: 4 },
});
