import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { readTable, uuid } from '../lib/localdb';
import { put, favorites } from '../lib/ling/repository';
import { diaries, saveDiary, loadShortMemory, saveShortMemory, loadLongMemory, saveLongMemory, rollbackLongMemory, clipText, SHORT_DIARY_LIMIT, SHORT_MEMORY_LIMIT, LONG_MEMORY_LIMIT, type DiaryEntry } from '../lib/ling/memoryStore';
import { ensureDailyMemory, dailyLog } from '../lib/ling/daily';
import type { Favorite } from '../lib/ling/repository';
import { LingLockGate } from '../components/ling/LingLockGate';
import { Reader } from '../components/ling/Editor';
import { AutoTextArea } from '../components/common/AutoTextArea';
import { colors, fontSize } from '../constants/theme';
import { loadCompanionConfig, saveCompanionConfig } from '../lib/ling/config';

export default function Screen() { return <LingLockGate><MemoryPage /></LingLockGate>; }

const TABS = [
    { id: 'favorites', name: '收藏' },
    { id: 'diary', name: '日记' },
    { id: 'short', name: '短期' },
    { id: 'long', name: '长期' },
    { id: 'materials', name: '素材' },
] as const;

function MemoryPage() {
    const [tab, setTab] = useState('diary');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [version, setVersion] = useState(0);
    useEffect(() => { ensureDailyMemory().then(m => { if (m) setNotice(m); }).catch(() => {}); dailyLog().then(log => { if (log?.error) setNotice(`上次整理时收藏补元数据出错：${log.error}`); }).catch(() => {}); }, []);
    const digest = async () => { setBusy(true); try { const m = await ensureDailyMemory(); setNotice(m ?? '今天（昨天）已经整理过了'); } catch (e) { setNotice(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } };
    return <SafeAreaView style={s.page} edges={['top', 'bottom']}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <View style={s.header}><Pressable onPress={() => router.back()}><Text style={s.link}>‹ 返回</Text></Pressable><Text style={s.title}>灵的记忆</Text><Pressable testID="ling-memory-digest" disabled={busy} onPress={digest}><Text style={s.link}>{busy ? '整理中…' : '立即整理'}</Text></Pressable></View>
        <ScrollView horizontal style={s.tabs} contentContainerStyle={s.tabsBody} showsHorizontalScrollIndicator={false}>{TABS.map(t => <Pressable key={t.id} testID={`ling-memory-tab-${t.id}`} accessibilityRole="tab" aria-selected={tab === t.id} style={[s.chip, tab === t.id && s.chipOn]} onPress={() => setTab(t.id)}><Text style={s.link}>{t.name}</Text></Pressable>)}</ScrollView>
        {notice ? <Text testID="ling-memory-notice" style={s.notice}>{notice}</Text> : null}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
            {tab === 'favorites' ? <FavoritesTab version={version} /> : null}
            {tab === 'diary' ? <DiaryTab version={version} /> : null}
            {tab === 'short' ? <ShortTab /> : null}
            {tab === 'long' ? <LongTab /> : null}
            {tab === 'materials' ? <Materials /> : null}
        </ScrollView>
    </KeyboardAvoidingView></SafeAreaView>;
}

// ---- 收藏 ----
function FavoritesTab({ version }: { version: number }) {
    const [items, setItems] = useState<Favorite[]>([]), [query, setQuery] = useState(''), [reader, setReader] = useState<{ title: string; text: string } | null>(null);
    useEffect(() => { favorites().then(setItems); }, [version]);
    const list = items.filter(f => !query.trim() || [f.title, f.summary, f.category, f.text].some(x => String(x ?? '').includes(query.trim())));
    return <View>
        <TextInput testID="ling-memory-search" style={s.single} placeholder="搜索收藏" value={query} onChangeText={setQuery} />
        {list.map(f => <View key={f.id} style={s.card}><Pressable onPress={() => setReader({ title: f.title || '收藏', text: f.text })}><Text style={s.label}>{f.title || f.text.slice(0, 30)}</Text>{f.summary ? <Text style={s.secondary}>{f.summary}</Text> : null}{f.category ? <Text style={s.tiny}>{f.category}</Text> : null}{Array.isArray(f.keywords) && f.keywords.length ? <Text style={s.tiny}>关键词：{f.keywords.join(' · ')}</Text> : null}</Pressable></View>)}
        {!list.length ? <Text style={s.secondary}>还没有收藏。聊天里点消息下面的「收藏」，就会出现在这里。</Text> : null}
        <Reader visible={!!reader} title={reader?.title ?? ''} text={reader?.text ?? ''} onClose={() => setReader(null)} />
    </View>;
}

// ---- 日记 ----
function DiaryTab({ version }: { version: number }) {
    const [items, setItems] = useState<DiaryEntry[]>([]), [view, setView] = useState<'short' | 'detail'>('short'), [range, setRange] = useState<'all' | 'year' | 'month'>('all');
    useEffect(() => { diaries().then(setItems); }, [version]);
    const now = new Date();
    const y = String(now.getFullYear()), m = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const list = items.slice().reverse().filter(d => range === 'all' ? true : range === 'year' ? d.date.startsWith(y) : d.date.startsWith(m));
    const shorts = items.filter(d => String(d.short ?? '').trim()); let truncated = 0, total = 0, kept = 0;
    for (let i = shorts.length - 1; i >= 0; i--) { const len = Array.from(shorts[i].short.trim()).length; if (total > 0 && total + len > SHORT_DIARY_LIMIT) break; kept++; total += len; }
    truncated = shorts.length - kept;
    return <View>
        {truncated > 0 ? <Text style={s.notice}>短日记累计太长，聊天时只注入最近的，最早 {truncated} 天的日记会省略。</Text> : null}
        <View style={s.row}><View style={s.wrap}>{(['short', 'detail'] as const).map(v => <Pressable key={v} testID={`ling-diary-view-${v}`} style={[s.chip, view === v && s.chipOn]} onPress={() => setView(v)}><Text style={s.link}>{v === 'short' ? '短日记' : '详细日记'}</Text></Pressable>)}</View></View>
        <View style={s.row}><View style={s.wrap}>{([['all', '全部'], ['year', '今年'], ['month', '本月']] as const).map(([v, label]) => <Pressable key={v} testID={`ling-diary-range-${v}`} style={[s.chip, range === v && s.chipOn]} onPress={() => setRange(v)}><Text style={s.link}>{label}</Text></Pressable>)}</View></View>
        {list.map(d => <View key={d.id} style={s.card}><Text style={s.label}>{d.date}</Text><Text selectable style={s.text}>{view === 'short' ? (d.short || '（这天的短日记还没写）') : (d.detail || '（这天的详细日记还没写）')}</Text></View>)}
        {!list.length ? <Text style={s.secondary}>还没有日记。每天聊完，夜里会自动写一篇。</Text> : null}
    </View>;
}

// ---- 短期记忆 ----
function ShortTab() {
    const [text, setText] = useState(''), timer = useRef<any>(null);
    useEffect(() => { loadShortMemory().then(setText); }, []);
    const save = (v: string) => { setText(v); clearTimeout(timer.current); timer.current = setTimeout(() => saveShortMemory(clipText(v, SHORT_MEMORY_LIMIT)).catch(() => {}), 500); };
    return <View style={s.card}><View style={s.row}><Text style={s.label}>短期记忆</Text><Text style={s.tiny}>{Array.from(text).length}/{SHORT_MEMORY_LIMIT} 字</Text></View><Text style={s.secondary}>最近在做的事、现在的相处方式。自动保存。</Text><AutoTextArea testID="ling-short-input" value={text} onChangeText={save} minHeight={160} style={s.input} /></View>;
}

// ---- 长期记忆 ----
function LongTab() {
    const [text, setText] = useState(''), [snapshot, setSnapshot] = useState(false), [notice, setNotice] = useState(''), timer = useRef<any>(null);
    useEffect(() => { loadLongMemory().then(r => { setText(r.content); setSnapshot(!!r.previous_snapshot?.content); }); }, []);
    const save = (v: string) => { setText(v); clearTimeout(timer.current); timer.current = setTimeout(() => saveLongMemory(clipText(v, LONG_MEMORY_LIMIT)).then(() => setSnapshot(true)).catch(() => {}), 500); };
    const rollback = async () => { try { const c = await rollbackLongMemory(); setText(c); setNotice('已回滚到上一版'); } catch (e) { setNotice(e instanceof Error ? e.message : String(e)); } };
    return <View style={s.card}><View style={s.row}><Text style={s.label}>长期记忆</Text><Text style={s.tiny}>{Array.from(text).length}/{LONG_MEMORY_LIMIT} 字</Text></View><Text style={s.secondary}>关于我们、约定、常说的话、一起做过的事。自动保存；改乱了可回滚。</Text><AutoTextArea testID="ling-long-input" value={text} onChangeText={save} minHeight={220} style={s.input} />{snapshot ? <Pressable testID="ling-long-rollback" onPress={rollback}><Text style={s.link}>回滚到上一版</Text></Pressable> : null}{notice ? <Text style={s.notice}>{notice}</Text> : null}</View>;
}

// ---- 素材（参考内容，不是记忆）----
function Materials() {
    const [text, setText] = useState(''), [instructions, setInstructions] = useState(''), [notice, setNotice] = useState('');
    useEffect(() => { Promise.all([readTable('ling_sources'), loadCompanionConfig()]).then(([rows, c]) => { setText(rows.find(r => r.id === 'material:manual' && !r.deleted)?.text ?? ''); setInstructions(c.materialInstructions); }); }, []);
    async function save() { try { const config = await loadCompanionConfig(); await saveCompanionConfig({ ...config, materialInstructions: instructions }); await put('ling_sources', { id: 'material:manual', title: '我的素材', text, type: 'material', message_ids: [], created_at: new Date().toISOString(), deleted: !text.trim() }); setNotice('已保存'); } catch (e) { setNotice(String(e)); } }
    return <View testID="memory-materials" style={s.card}><View style={s.row}><Text style={s.label}>素材</Text>{notice ? <Text style={s.notice}>{notice}</Text> : null}</View><Text style={s.secondary}>给灵看的参考内容，按相关片段读取，不当作真实经历。</Text><Text style={s.secondary}>使用说明</Text><AutoTextArea testID="material-instructions" value={instructions} onChangeText={v => setInstructions(v)} onBlur={save} style={s.input} /><Text style={s.secondary}>内容</Text><AutoTextArea testID="material-text" value={text} onChangeText={v => setText(v)} onBlur={save} style={s.input} minHeight={180} /></View>;
}

const s = StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.background },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, gap: 16 },
    title: { fontSize: fontSize.pageTitle, fontWeight: '600', color: colors.textPrimary },
    body: { padding: 16, gap: 16, paddingBottom: 40 },
    card: { backgroundColor: colors.card, borderRadius: 18, padding: 16, gap: 14 },
    label: { fontSize: fontSize.cardName, fontWeight: '600', color: colors.textPrimary },
    text: { fontSize: fontSize.body, lineHeight: 24, color: colors.textPrimary },
    secondary: { fontSize: fontSize.secondary, lineHeight: 20, color: colors.textSecondary },
    tiny: { fontSize: fontSize.tiny, color: colors.textMuted },
    link: { fontSize: fontSize.body, color: colors.purpleDark },
    input: { fontSize: fontSize.body, lineHeight: 24, color: colors.textPrimary, backgroundColor: colors.background, borderRadius: 12, padding: 12, minHeight: 130 },
    single: { backgroundColor: colors.background, borderRadius: 10, padding: 12, fontSize: fontSize.body, color: colors.textPrimary },
    row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { padding: 10, borderRadius: 12, backgroundColor: colors.background },
    chipOn: { backgroundColor: '#E7DEF2' },
    notice: { fontSize: fontSize.secondary, color: colors.purpleDark, lineHeight: 21, paddingHorizontal: 16, paddingTop: 8 },
    tabs: { flexGrow: 0, flexShrink: 0, maxHeight: 56 },
    tabsBody: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
});
