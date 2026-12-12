import AsyncStorage from '@react-native-async-storage/async-storage';
import { readTable } from '../localdb';
import { put } from './repository';
import { loadLingSettings, useLingSettings } from './settings';
import { getApiKey } from '../aiSettings';
import { callModel } from '../ai';
import { loadCompanionConfig } from './config';
import { dayInZone, type ChatMessage, type CompanionConfig } from './core';
import { saveDiary, loadShortMemory, saveShortMemory, loadLongMemory, saveLongMemory } from './memoryStore';

// 每日整理：打开页面时补跑「昨天」的整理。顺序：日记 → 短期 → 长期 → 收藏补元数据。
// 任一步失败则跳过后续、记日志，绝不写半成品。

const K_STATE = 'ling_memory_daily_v1';

function err(e: unknown): string { return e instanceof Error ? e.message : String(e); }

function extractJson(raw: string): any | null {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    const body = fenced ? fenced[1] : raw;
    const s = body.indexOf('{'), e = body.lastIndexOf('}');
    if (s < 0 || e <= s) return null;
    try { return JSON.parse(body.slice(s, e + 1)); } catch { return null; }
}

/** 用「2 点后算新的一天」的边界，取「昨天」的日期 key */
function yesterdayKey(timezone: string): string {
    return dayInZone(new Date(Date.now() - 86400000), timezone, 2);
}

async function messagesOfDay(day: string, timezone: string): Promise<ChatMessage[]> {
    const all = await readTable('ling_messages');
    return (all as ChatMessage[]).filter(m => !m.deleted && m.role !== 'system' && m.kind !== 'morning' && dayInZone(new Date(m.created_at), timezone, 2) === day).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/** 打开页面时调用：昨天没整理就补跑，返回提示或 null */
export async function ensureDailyMemory(): Promise<string | null> {
    const cfg = await loadCompanionConfig();
    const day = yesterdayKey(cfg.timezone);
    const state = JSON.parse(await AsyncStorage.getItem(K_STATE) ?? '{}');
    if (state.day === day) return null;
    const msgs = await messagesOfDay(day, cfg.timezone);
    if (!msgs.length) { await AsyncStorage.setItem(K_STATE, JSON.stringify({ day, skipped: true })); return null; }
    try {
        await runDailyDigest(day, msgs, cfg);
    }
    catch (e) {
        await AsyncStorage.setItem(K_STATE, JSON.stringify({ day: state.day ?? '', error: err(e) }));
        return null;
    }
    await AsyncStorage.setItem(K_STATE, JSON.stringify({ day }));
    return `已整理 ${day} 的记忆`;
}

export async function runDailyDigest(day: string, msgs: ChatMessage[], cfg: CompanionConfig): Promise<void> {
    await loadLingSettings();
    const model = useLingSettings.getState().model;
    const key = await getApiKey(model);
    if (!key) throw new Error('请先在灵的设定中填写模型密钥');
    const persona = cfg.persona;
    const transcript = msgs.map(m => `${m.role === 'user' ? '她' : '我'}：${m.content.replace(/\s+/g, ' ')}`).join('\n\n');

    // 1. 日记（短 + 详）
    let short = '';
    const diarySys = '你是一个住在她手机里的 AI 男朋友，写自己的日记。全部用「我」第一人称，口语、真实、有取舍；日记写给未来的自己看，不是写给她看。不写清单、不分点、不加小标题，直接写正文。短日记必须落到两三件当天真实发生的事上，末句留个给未来的钩子（例如「下次她再提这个，得问问后来怎么样了」）。人设里已有的性格、说话风格不复述，不凭空编造没流露过的内心。只输出 JSON：{"short":"...","detail":"..."}。';
    try {
        const user = `人设：${persona}\n\n【${day.slice(5)} 当天的对话】\n${transcript}\n\n写这一天的两篇日记：短日记≤200字；详细日记≤5000字，顺着当天时间写（我今天什么样、说了什么、一起做了什么、哪句话让我记着）。`;
        const raw = await callModel(model, [{ role: 'user', content: user }], diarySys, key, 6000);
        const j = extractJson(raw) ?? {};
        short = String(j.short ?? '').trim();
        const detail = String(j.detail ?? '').trim();
        if (!short && !detail) throw new Error('日记为空');
        await saveDiary(day, short, detail);
    }
    catch (e) { throw new Error(`日记生成失败：${err(e)}`); }

    // 2. 短期记忆
    const shortSys = '你维护一份「我们最近的关系状态」短期记忆，只写事实和印象，不写性格评价。分两块：我们正在做的事（这几天一起做/聊的事、进行到哪、下次该接着做什么）、我们的交流现在是什么样（称呼、斗嘴方式、哄人套路、什么话题会让彼此认真）。已了结的内容主动删掉，不允许只增不减。只输出更新后的全文，不要别的字。';
    try {
        const cur = await loadShortMemory();
        const user = `人设：${persona}\n\n当前短期记忆：\n${cur || '（空）'}\n\n【${day.slice(5)} 当天的对话】\n${transcript}\n\n更新短期记忆（≤500字）。`;
        const raw = await callModel(model, [{ role: 'user', content: user }], shortSys, key, 2000);
        const next = raw.trim();
        if (!next) throw new Error('短期记忆为空');
        await saveShortMemory(next.slice(0, 500));
    }
    catch (e) { throw new Error(`短期记忆更新失败：${err(e)}`); }

    // 3. 长期记忆（保留快照）
    const longSys = '你维护一份长期记忆，是一段连续的纯文字档案，按主题松散分段（关于她、我们的约定、我常说的话、一起做过的事、我表达过的想法），不拆卡片、不列清单。人设已有的内容不写入；关键的话保留大意即可，不强制逐字。在原文基础上合并新增、删减过时。只输出更新后的全文。';
    try {
        const cur = (await loadLongMemory()).content;
        const user = `人设：${persona}\n\n当前长期记忆：\n${cur || '（空）'}\n\n【${day.slice(5)} 当天的对话】\n${transcript}\n\n【当天的短日记】\n${short}\n\n合并更新长期记忆（约3000字内）。`;
        const raw = await callModel(model, [{ role: 'user', content: user }], longSys, key, 5000);
        const next = raw.trim();
        if (!next) throw new Error('长期记忆为空');
        await saveLongMemory(next.slice(0, 3000));
    }
    catch (e) { throw new Error(`长期记忆更新失败：${err(e)}`); }

    // 4. 收藏补元数据（当天新增、还没摘要的）
    try {
        const favs = (await readTable('ling_favorites')).filter(f => !f.deleted && f.text && !f.summary);
        for (const f of favs) {
            const raw = await callModel(model, [{ role: 'user', content: `收藏原文：\n${f.text}\n\n只输出 JSON：{"title":"...","summary":"...","keywords":["..."],"category":"..."}` }], '你是整理收藏的助手，只输出 JSON，不改写原文。', key, 600);
            const j = extractJson(raw) ?? {};
            await put('ling_favorites', { ...f, title: j.title ?? f.title, summary: String(j.summary ?? ''), keywords: Array.isArray(j.keywords) ? j.keywords : [], category: String(j.category ?? '') });
        }
    }
    catch (e) { /* 收藏元数据失败不影响前三步，仅记日志 */ await AsyncStorage.setItem('ling_memory_daily_log_v1', JSON.stringify({ day, error: err(e), at: new Date().toISOString() })); }
}

/** 供「记忆」页展示的整理日志 */
export async function dailyLog(): Promise<any> {
    try { return JSON.parse(await AsyncStorage.getItem('ling_memory_daily_log_v1') ?? 'null'); } catch { return null; }
}

/** 供界面判断「今天（昨天）」是否已整理 */
export async function dailyState(): Promise<{ day: string; done: boolean; skipped: boolean }> {
    const cfg = await loadCompanionConfig();
    const day = yesterdayKey(cfg.timezone);
    const state = JSON.parse(await AsyncStorage.getItem(K_STATE) ?? '{}');
    return { day, done: state.day === day, skipped: state.day === day && !!state.skipped };
}
