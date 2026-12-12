import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View, Switch, StyleSheet, Modal, Clipboard } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors, fontSize } from '../constants/theme';
import { AI_MODELS } from '../lib/ai';
import { getApiKey, setApiKey, getModelOption, setModelOption } from '../lib/aiSettings';
import { useLingSettings } from '../lib/ling/settings';
import { loadCompanionConfig, saveCompanionConfig } from '../lib/ling/config';
import type { CompanionConfig } from '../lib/ling/core';
import { readTable } from '../lib/localdb';
import { useLingLock } from '../lib/ling/lock';
import { currentThread, exportCompanion, importCompanion } from '../lib/ling/repository';
import { prepareChat } from '../lib/ling/service';
import { requestCompanion } from '../lib/ling/request';
import { cloudStatus, syncCompanion, backend, downloadCompanion, resolveConflicts } from '../lib/ling/cloud';
import { LingLockGate } from '../components/ling/LingLockGate';
import { Editor } from '../components/ling/Editor';

const TABS = [
    { id: 'persona', name: '设定' },
    { id: 'brain', name: '大脑' },
    { id: 'prompt', name: '提示词' },
    { id: 'sync', name: '同步' },
    { id: 'data', name: '数据' },
] as const;

export default function Screen() { return <LingLockGate><Settings /></LingLockGate>; }
function Settings() {
    const [config, setConfig] = useState<CompanionConfig | null>(null), [key, setKey] = useState(''), [hasKey, setHasKey] = useState(false), [status, setStatus] = useState<any>({}), [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [preview, setPreview] = useState<string | null>(null), [importing, setImporting] = useState(false), [conflicts, setConflicts] = useState<any[]>([]), [option, setOption] = useState(''), [pin, setPin] = useState(''), [usage, setUsage] = useState<any[]>([]), [tab, setTab] = useState<string>('persona');
    const configTimer = useRef<any>(null), keyTimer = useRef<any>(null), loadedRef = useRef(false);
    const lock = useLingLock();
    const { model, setModel, load } = useLingSettings();
    useEffect(() => { loadCompanionConfig().then(setConfig); load(); readTable('ling_usage').then(setUsage); lock.load(); cloudStatus().then(setStatus); AsyncStorage.getItem('ling_cloud_conflicts_v1').then(v => setConflicts(JSON.parse(v ?? '[]'))); }, []);
    // 文字自动保存：config 一变，防抖后写回本地，不再需要「保存」按钮
    useEffect(() => {
        if (!config) return;
        if (!loadedRef.current) { loadedRef.current = true; return; }
        clearTimeout(configTimer.current);
        configTimer.current = setTimeout(() => {
            saveCompanionConfig(config).then(() => { if (useLingSettings.getState().model === 'deepseek-chat') setModelOption('deepseek', config.modelName).catch(() => {}); }).catch(e => setNotice(e instanceof Error ? e.message : String(e)));
        }, 600);
        return () => clearTimeout(configTimer.current);
    }, [config]);
    const saveKey = useCallback(async (silent = false) => {
        if (keyTimer.current) { clearTimeout(keyTimer.current); keyTimer.current = null; }
        const v = key.trim();
        if (!v) return;
        try { await setApiKey(model, v); setHasKey(true); if (!silent) setNotice('密钥已保存'); }
        catch (e) { setNotice(e instanceof Error ? e.message : String(e)); }
    }, [key, model]);
    // 密钥自动保存：粘贴后停顿半秒即保存
    useEffect(() => {
        if (!key.trim()) return;
        clearTimeout(keyTimer.current);
        keyTimer.current = setTimeout(() => { saveKey(); }, 600);
        return () => clearTimeout(keyTimer.current);
    }, [key, saveKey]);
    useEffect(() => { getApiKey(model).then(k => setHasKey(!!k)); getModelOption('doubao').then(v => setOption(v ?? '')); }, [model]);
    useEffect(() => { if (!busy) return; const timer = setInterval(() => cloudStatus().then(setStatus), 700); return () => clearInterval(timer); }, [busy]);
    const update = (patch: Partial<CompanionConfig>) => setConfig(c => c ? { ...c, ...patch } : c);
    const run = async (fn: () => Promise<void>, label = '正在处理…') => { if (busy) return; setBusy(true); setNotice(label); try { await fn(); } catch (e) { setNotice(e instanceof Error ? e.message : String(e)); } finally { setStatus(await cloudStatus()); setConflicts(JSON.parse(await AsyncStorage.getItem('ling_cloud_conflicts_v1') ?? '[]')); setBusy(false); } };
    const syncNow = () => run(async () => { await saveKey(true); await syncCompanion(); setNotice('同步完成'); }, '正在同步聊天与记忆…');
    const testConnection = async () => {
        await saveKey(true);
        const k = await getApiKey(model);
        if (!k) { setNotice('请先填写密钥'); return; }
        if (model !== 'deepseek-chat') { setNotice('连接测试目前只支持 DeepSeek'); return; }
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), 20000);
        try {
            const r = await requestCompanion(model, k, { ...config!, maxOutput: 16 }, [{ role: 'user', content: '请只回复两个字：收到' }], '你是连接测试，只回复「收到」两个字。', { signal: ac.signal, onText: () => {} });
            setNotice(r.text.trim() ? '连接成功 ✓' : '连接异常：没有收到回复');
        }
        finally { clearTimeout(timer); }
    };
    const field = (name: keyof CompanionConfig, label: string, large = false) => <View style={s.card}><Text style={s.label}>{label}</Text><TextInput testID={`ling-config-${name}`} style={[s.input, large && s.large]} multiline value={String(config?.[name] ?? '')} onChangeText={v => update({ [name]: v } as any)} textAlignVertical="top" /></View>;
    if (!config) return <SafeAreaView style={s.page}><Text>正在读取设定…</Text></SafeAreaView>;
    return <SafeAreaView style={s.page} edges={['top', 'bottom']}><View style={s.header}><Pressable onPress={() => router.back()}><Text style={s.link}>‹ 返回</Text></Pressable><Text style={s.title}>灵的设定</Text><View style={{ width: 40 }} /></View>
        <ScrollView horizontal style={styles.tabs} contentContainerStyle={styles.tabsBody} showsHorizontalScrollIndicator={false}>{TABS.map(t => <Pressable key={t.id} testID={`ling-settings-tab-${t.id}`} accessibilityRole="tab" aria-selected={tab === t.id} style={[s.chip, tab === t.id && s.chipOn]} onPress={() => setTab(t.id)}><Text style={s.link}>{t.name}</Text></Pressable>)}</ScrollView>
        {notice ? <Text testID="ling-settings-notice" style={s.notice}>{notice}</Text> : null}
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
            {tab === 'persona' ? <>{field('persona', '人设', true)}{field('system', '系统提示词', true)}</> : null}
            {tab === 'brain' ? <>
                <View style={s.card}><Text style={s.label}>模型</Text><View style={s.wrap}>{AI_MODELS.map(m => <Pressable key={m.id} onPress={() => setModel(m.id)} style={[s.chip, model === m.id && s.chipOn]}><Text style={s.link}>{m.label}{model === m.id ? ' ✓' : ''}</Text></Pressable>)}</View><Text style={s.secondary}>{hasKey ? '密钥已保存' : '填写你使用的模型API密钥'}</Text><TextInput testID="ling-api-key" value={key} onChangeText={setKey} onBlur={() => saveKey()} placeholder="API Key" style={s.single} />{model === 'deepseek-chat' ? <><View style={s.wrap}>{['deepseek-flash', 'deepseek-v4-pro'].map(name => <Pressable key={name} style={[s.chip, config.modelName === name && s.chipOn]} onPress={() => update({ modelName: name })}><Text style={s.link}>{name === 'deepseek-flash' ? 'Flash' : 'V4 Pro'}</Text></Pressable>)}</View><Text style={s.secondary}>DeepSeek模型名</Text><TextInput testID="ling-model-name" style={s.single} value={config.modelName} onChangeText={modelName => update({ modelName })} /></> : null}{model === 'doubao' ? <TextInput value={option} onChangeText={setOption} onBlur={() => { if (option.trim()) setModelOption('doubao', option).then(() => setNotice('豆包模型已保存')); }} placeholder="豆包模型名或接入点ID" style={s.single} /> : null}<Pressable disabled={busy} testID="ling-test-key" onPress={() => run(testConnection, '正在测试连接…')}><Text style={s.link}>测试连接</Text></Pressable></View>
                <View style={s.card}><Text style={s.label}>本月模型用量</Text>{['chat', 'digest', 'morning'].map((kind, i) => { const rows = usage.filter(r => r.kind === kind && r.created_at?.slice(0, 7) === new Date().toISOString().slice(0, 7)); const input = rows.reduce((n, r) => n + (r.prompt_tokens ?? r.input_tokens ?? r.promptTokenCount ?? 0), 0), output = rows.reduce((n, r) => n + (r.completion_tokens ?? r.output_tokens ?? r.candidatesTokenCount ?? 0), 0), hit = rows.reduce((n, r) => n + (r.prompt_cache_hit_tokens ?? 0), 0); return <Text key={kind} style={s.secondary}>{['聊天', '记忆整理', '早报'][i]}：{rows.length}次 · 输入{input} / 输出{output} token{hit ? ' · 缓存命中' + hit : ''}</Text>; })}<Text style={s.secondary}>仅统计服务返回的用量，旧记录和未返回用量的模型不计入。</Text></View>
                <View style={s.card}><Pressable testID="ling-preview" onPress={() => run(async () => { const p = await prepareChat(await currentThread(), undefined, config); setPreview(p.system + '\n\n【本次近期对话】\n' + JSON.stringify(p.history, null, 2)); })}><Text style={s.link}>查看实际提示词与近期对话</Text></Pressable></View>
            </> : null}
            {tab === 'prompt' ? <>
                <View style={s.card}><View style={s.row}><Text style={s.label}>聊天时注入记忆</Text><Switch testID="ling-memory-injection" value={config.memoryInjection} onValueChange={memoryInjection => update({ memoryInjection })} /></View><Text style={s.secondary}>关掉后，灵不再读日记、短期、长期记忆，只用人设和系统提示词。开启时记忆追加在提示词后面，不覆盖人设。</Text></View>
                <View style={s.card}><Text style={s.label}>早报时区</Text><TextInput testID="ling-timezone" style={s.single} value={config.timezone} onChangeText={timezone => update({ timezone })} /></View>
                {field('memoryInstructions', '聊天中的主动记忆说明')}{field('digestInstructions', '记忆整理提示词')}{field('morningInstructions', '情感早报提示词')}
                <View style={s.card}><Text style={s.label}>近期对话预算（估算token，不裁剪原文）</Text><TextInput style={s.single} keyboardType="number-pad" value={String(config.contextBudget)} onChangeText={v => update({ contextBudget: Number(v) })} /><Text style={s.label}>单次回复最大输出token</Text><TextInput style={s.single} keyboardType="number-pad" value={String(config.maxOutput)} onChangeText={v => update({ maxOutput: Number(v) })} /></View>
            </> : null}
            {tab === 'sync' ? <>
                <View style={s.card}><View style={s.row}><Text style={s.label}>每天5am后台早报</Text><Switch testID="ling-background" value={config.background} onValueChange={background => { update({ background }); syncCompanion().catch(() => {}); }} /></View><Text style={s.secondary}>后台保存聊天、记忆、当前提示词及调用模型所需密钥，手机仍保留原文。时区：{config.timezone}</Text><Text testID="ling-cloud-status" style={s.text}>{status.progress || status.error || (status.connected ? '后台已连接' : '等待连接')}</Text>{status.notion ? <Text style={s.secondary}>Notion：{status.notion}</Text> : null}{status.pushError ? <Text style={s.secondary}>{status.pushError}</Text> : null}{status.last_job ? <Text style={s.secondary}>最近整理：{status.last_job.day} · {status.last_job.status}{status.last_job.error ? ' · ' + status.last_job.error : ''}</Text> : null}{status.lastSync ? <Text style={s.secondary}>同步时间：{new Date(status.lastSync).toLocaleString()}</Text> : null}{status.next_run_at ? <Text style={s.secondary}>下次计划：{new Date(status.next_run_at).toLocaleString()}</Text> : null}<Pressable onPress={() => router.push('/notion-connect')}><Text style={s.link}>Notion连接与备份</Text></Pressable><Pressable disabled={busy} testID="ling-sync" onPress={syncNow}><Text style={[s.link, busy && { opacity: 0.5 }]}>{busy ? '处理中…' : '立即同步'}</Text></Pressable><Pressable disabled={busy} testID="ling-test-push" onPress={() => run(async () => { await syncCompanion(); const r = await backend('test_push'); setNotice(r.message); }, '正在检查手机推送…')}><Text style={[s.link, busy && { opacity: 0.5 }]}>{busy ? '请等待当前操作完成' : '测试手机推送'}</Text></Pressable></View>
                {conflicts.length ? <View style={s.card}><Text style={s.label}>不同修改已分别保留</Text>{conflicts.map((c, i) => <View key={i}><Text style={s.secondary}>本机</Text><Text style={s.text} numberOfLines={8}>{String((c.local ?? {}).text ?? (c.local ?? {}).content ?? JSON.stringify(c.local ?? {}))}</Text><Text style={s.secondary}>后台</Text><Text style={s.text} numberOfLines={8}>{String((c.remote ?? c).payload?.text ?? (c.remote ?? c).payload?.content ?? JSON.stringify((c.remote ?? c).payload))}</Text></View>)}<Pressable onPress={() => run(async () => { await resolveConflicts('local'); await syncCompanion(); setNotice('已按选择保留本机内容'); })}><Text style={s.link}>采用本机内容</Text></Pressable><Pressable onPress={() => run(async () => { await resolveConflicts('remote'); await syncCompanion(); setNotice('已按选择采用后台内容'); })}><Text style={s.link}>采用后台内容</Text></Pressable></View> : null}
            </> : null}
            {tab === 'data' ? <>
                <View style={s.card}><Text style={s.label}>灵空间锁</Text><TextInput secureTextEntry keyboardType="number-pad" maxLength={4} style={s.single} value={pin} onChangeText={setPin} placeholder="四位数字密码" /><Pressable onPress={() => run(async () => { if (!/^\d{4}$/.test(pin)) throw new Error('请输入四位数字'); await lock.setPin(pin); setPin(''); setNotice('空间锁已设置'); })}><Text style={s.link}>{lock.enabled ? '修改密码' : '设置密码'}</Text></Pressable>{lock.enabled ? <Pressable onPress={() => run(async () => { await lock.clearPin(); setNotice('空间锁已关闭'); })}><Text style={s.link}>关闭空间锁</Text></Pressable> : null}</View>
                <View style={s.card}><Text style={s.label}>完整导出与恢复</Text><Pressable testID="ling-export-json" disabled={busy} onPress={() => run(async () => { const x = await exportCompanion(); await downloadCompanion(x.json); setNotice('完整备份已导出'); })}><Text style={s.link}>导出完整JSON备份</Text></Pressable><Pressable testID="ling-export-md" disabled={busy} onPress={() => run(async () => { const x = await exportCompanion(); await downloadCompanion(x.markdown, 'md'); setNotice('完整正文已导出'); })}><Text style={s.link}>导出可阅读Markdown</Text></Pressable><Pressable testID="ling-import" onPress={() => setImporting(true)}><Text style={s.link}>从完整JSON恢复</Text></Pressable>{status.error?.includes('备份已导入') ? <Pressable onPress={() => run(async () => { await AsyncStorage.removeItem('ling_cloud_restore_paused_v1'); setNotice('恢复后的云同步已恢复，下一次将保留冲突副本'); })}><Text style={s.link}>确认恢复后继续同步</Text></Pressable> : null}</View>
            </> : null}
        </ScrollView>
        <Editor visible={importing} title="粘贴完整JSON备份" value="" onClose={() => setImporting(false)} onSave={async (text) => { await importCompanion(text); setNotice('已恢复；云同步暂停，防止旧备份覆盖后台新内容'); }} />
        <Modal visible={preview !== null} animationType="slide" onRequestClose={() => setPreview(null)}><SafeAreaView style={s.page}><View style={s.header}><Pressable onPress={() => setPreview(null)}><Text style={s.link}>返回</Text></Pressable><Text style={s.label}>实际发送内容</Text><Pressable onPress={() => Clipboard.setString(preview ?? '')}><Text style={s.link}>复制</Text></Pressable></View><ScrollView style={{ padding: 20 }}><Text selectable style={s.text}>{preview}</Text></ScrollView></SafeAreaView></Modal>
    </SafeAreaView>;
}
export const s = StyleSheet.create({ page: { flex: 1, backgroundColor: colors.background }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, gap: 16 }, title: { fontSize: fontSize.pageTitle, fontWeight: '600', color: colors.textPrimary }, body: { padding: 16, gap: 16, paddingBottom: 40 }, card: { backgroundColor: colors.card, borderRadius: 18, padding: 16, gap: 14 }, label: { fontSize: fontSize.cardName, fontWeight: '600', color: colors.textPrimary }, text: { fontSize: fontSize.body, lineHeight: 24, color: colors.textPrimary }, secondary: { fontSize: fontSize.secondary, lineHeight: 20, color: colors.textSecondary }, link: { fontSize: fontSize.body, color: colors.purpleDark }, input: { fontSize: fontSize.body, lineHeight: 24, color: colors.textPrimary, backgroundColor: colors.background, borderRadius: 12, padding: 12, minHeight: 130 }, large: { minHeight: 170 }, single: { backgroundColor: colors.background, borderRadius: 10, padding: 12, fontSize: fontSize.body, color: colors.textPrimary }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, chip: { padding: 10, borderRadius: 12, backgroundColor: colors.background }, chipOn: { backgroundColor: '#E7DEF2' }, notice: { fontSize: fontSize.secondary, color: colors.purpleDark, lineHeight: 21, paddingHorizontal: 16, paddingTop: 8 }, overlay: { flex: 1, justifyContent: 'center', backgroundColor: '#0006', padding: 20 } });
const styles = StyleSheet.create({ tabs: { flexGrow: 0, flexShrink: 0, maxHeight: 56 }, tabsBody: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 } });
