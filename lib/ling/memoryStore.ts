import AsyncStorage from '@react-native-async-storage/async-storage';
import { readTable } from '../localdb';
import { put } from './repository';
import { memoryDocument } from './memoryDocuments';
import { loadCompanionConfig } from './config';
import type { Memory } from './core';

// 「Amber Heart」记忆四层里的三层存储（收藏复用 ling_favorites/ling_sources）。
// 纯文字档案，本地持久化，不做卡片、不做召回。

// ---- 日记 ----
export interface DiaryEntry { id: string; date: string; short: string; detail: string; created_at: string; updated_at?: string; deleted?: boolean; }
export async function diaries(): Promise<DiaryEntry[]> {
    return ((await readTable('ling_diary')) as DiaryEntry[]).filter(d => !d.deleted).sort((a, b) => a.date.localeCompare(b.date));
}
export async function diaryOf(date: string): Promise<DiaryEntry | undefined> {
    return (await readTable('ling_diary')).find(d => d.id === date && !d.deleted) as DiaryEntry | undefined;
}
export async function saveDiary(date: string, short: string, detail: string): Promise<void> {
    await put('ling_diary', { id: date, date, short, detail, created_at: new Date().toISOString() });
}

// ---- 短期记忆（单份，≤500）----
const SHORT_ID = 'current';
export async function loadShortMemory(): Promise<string> {
    const r = (await readTable('ling_short_memory')).find(x => x.id === SHORT_ID && !x.deleted);
    return typeof r?.content === 'string' ? r.content : '';
}
export async function saveShortMemory(content: string): Promise<void> {
    await put('ling_short_memory', { id: SHORT_ID, content });
}

// ---- 长期记忆（纯文字档案，~3000，带快照可回滚）----
const LONG_ID = 'current';
export interface LongMemoryRow { id: string; content: string; updated_at?: string; previous_snapshot?: { content: string; updated_at: string }; deleted?: boolean; }
export async function loadLongMemory(): Promise<{ content: string; updated_at?: string; previous_snapshot?: { content: string; updated_at: string } }> {
    const r = (await readTable('ling_long_memory')).find(x => x.id === LONG_ID && !x.deleted) as LongMemoryRow | undefined;
    return { content: r?.content ?? '', updated_at: r?.updated_at, previous_snapshot: r?.previous_snapshot };
}
export async function saveLongMemory(content: string): Promise<void> {
    const prev = await loadLongMemory();
    const previous_snapshot = prev.content.trim() ? { content: prev.content, updated_at: prev.updated_at ?? '' } : undefined;
    await put('ling_long_memory', { id: LONG_ID, content, previous_snapshot });
}
export async function rollbackLongMemory(): Promise<string> {
    const prev = await loadLongMemory();
    const snap = prev.previous_snapshot;
    if (!snap?.content) throw new Error('没有可回滚的上一版');
    await put('ling_long_memory', { id: LONG_ID, content: snap.content, previous_snapshot: undefined, updated_at: snap.updated_at });
    return snap.content;
}

// ---- 迁移：老分类记忆并进长期记忆（只跑一次）----
export async function migrateLegacyMemories(): Promise<void> {
    if (await AsyncStorage.getItem('ling_memory_v2_migrated')) return;
    const existing = await loadLongMemory();
    if (existing.content.trim()) { await AsyncStorage.setItem('ling_memory_v2_migrated', '1'); return; }
    const old = (await readTable('ling_memories')).filter(m => m.status !== 'forgotten' && String(m.text ?? '').trim()) as Memory[];
    if (old.length) {
        const doc = memoryDocument(old);
        await saveLongMemory(doc.trim());
    }
    await AsyncStorage.setItem('ling_memory_v2_migrated', '1');
}

// ---- 注入（固定追加，不替换 system prompt）----
export const SHORT_DIARY_LIMIT = 8000;
export const SHORT_MEMORY_LIMIT = 500;
export const LONG_MEMORY_LIMIT = 3000;
export const MEMORY_FRAME = '以下是你当时随手记下的，可能记得不全，也可能记岔了。请像人一样引用这些记忆——该含糊的地方含糊，该说「我记不清了」就说。';
export function clipText(text: string, limit: number): string { return Array.from(text).slice(0, Math.max(0, limit)).join(''); }

export interface MemoryInjection { text: string; truncatedDays: number; }

/** 拼出要追加进提示词的记忆块：短日记（正序，超 8000 从最早截断）→ 短期 → 长期 */
export async function buildMemoryInjection(): Promise<MemoryInjection> {
    await migrateLegacyMemories();
    const cfg = await loadCompanionConfig();
    if (cfg.memoryInjection === false) return { text: '', truncatedDays: 0 };
    const shorts = (await diaries()).filter(d => String(d.short ?? '').trim());
    // 从最新往回累计，超阈值丢最早，保持正序
    let kept: DiaryEntry[] = [];
    let total = 0;
    for (let i = shorts.length - 1; i >= 0; i--) {
        const block = `【${shorts[i].date.slice(5)}】${shorts[i].short.trim()}`;
        if (total > 0 && total + Array.from(block).length > SHORT_DIARY_LIMIT) break;
        kept.unshift(shorts[i]);
        total += Array.from(block).length;
    }
    const truncatedDays = shorts.length - kept.length;
    const shortDiaryText = kept.map(d => `【${d.date.slice(5)}】${d.short.trim()}`).join('\n\n');
    const shortMem = clipText((await loadShortMemory()).trim(), SHORT_MEMORY_LIMIT);
    const longMem = clipText((await loadLongMemory()).content.trim(), LONG_MEMORY_LIMIT);
    const parts: string[] = [];
    if (shortDiaryText) parts.push(`${MEMORY_FRAME}\n\n${shortDiaryText}`);
    if (shortMem) parts.push(`【我们最近在做的事、现在的相处方式】\n${shortMem}`);
    if (longMem) parts.push(`${MEMORY_FRAME}\n\n${longMem}`);
    return { text: parts.join('\n\n'), truncatedDays };
}
