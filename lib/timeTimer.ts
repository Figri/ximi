import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TimeLog } from '../types';
import { genId, mutateTimeLogs } from './timelogLocal';
import { enqueueSync } from './timelogSync';
import { pauseTimerAt, uncoveredTimerSlices, type TimerSession } from './timeTimerMath';

const KEY = 'ximi_running_time_session_v1';
const JOURNAL = 'ximi_running_time_commit_v1';
type FinishResult = { written: number; skippedOverlap: boolean };
type Journal = { id: string; rows: TimeLog[]; skippedOverlap: boolean };
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(run: () => Promise<T>): Promise<T> {
  const job = queue.then(run);
  queue = job.catch(() => {});
  return job;
}

export async function readTimeSession(): Promise<TimerSession | null> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return null;
  const s = JSON.parse(raw) as TimerSession;
  if (!s || typeof s.id !== 'string' || typeof s.note !== 'string' || typeof s.finishing !== 'boolean' ||
    (s.categoryId !== null && typeof s.categoryId !== 'string') ||
    (s.runningSince !== null && !Number.isFinite(s.runningSince)) || !Array.isArray(s.slices) ||
    s.slices.some(p => !p || !Number.isFinite(p.start) || !Number.isFinite(p.end) || p.end <= p.start)) {
    throw new Error('上次计时暂时无法读取');
  }
  return s;
}
async function save(s: TimerSession): Promise<TimerSession> {
  await AsyncStorage.setItem(KEY, JSON.stringify(s));
  return s;
}
export function startTimeSession(note: string, categoryId: string | null): Promise<TimerSession> {
  return serial(async () => {
    const current = await readTimeSession();
    if (current) return current;
    return save({ id: genId(), note: note.trim(), categoryId, runningSince: Date.now(), slices: [], finishing: false });
  });
}
export function changeTimeSession(id: string, action: 'pause' | 'resume'): Promise<TimerSession | null> {
  return serial(async () => {
    const s = await readTimeSession();
    if (!s || s.id !== id || s.finishing) return s;
    const now = Date.now();
    if (action === 'pause') return save(pauseTimerAt(s, now));
    const lastEnd = s.slices.at(-1)?.end ?? now;
    return s.runningSince === null ? save({ ...s, runningSince: Math.max(now, lastEnd) }) : s;
  });
}
export function discardTimeSession(id: string): Promise<void> {
  return serial(async () => {
    const s = await readTimeSession();
    if (s?.id === id && !s.finishing) await AsyncStorage.removeItem(KEY);
  });
}
export function finishTimeSession(id: string): Promise<FinishResult> {
  return serial(async () => {
    const current = await readTimeSession();
    if (!current || current.id !== id) return { written: 0, skippedOverlap: false };
    const s = current.finishing ? current : await save({ ...pauseTimerAt(current, Date.now()), finishing: true });
    // Persist stable record IDs before making them visible. Retrying after a crash
    // does not generate a second set of records or replace saved history.
    let saved: Journal | undefined;
    const previous = await AsyncStorage.getItem(JOURNAL);
    if (previous) {
      const candidate = JSON.parse(previous) as Journal;
      if (candidate.id === id) saved = candidate;
    }
    if (!saved) {
      // Snapshot only; check existing logs again under the write lock before insert.
      const j = await mutateTimeLogs(all => {
        const ranges = uncoveredTimerSlices(s.slices, all.map(l => ({ start: Date.parse(l.start_time), end: Date.parse(l.end_time) })));
        const duration = (parts: typeof s.slices) => parts.reduce((n, x) => n + x.end - x.start, 0);
        const rows = ranges.map(({start,end}): TimeLog => ({
          id: genId(), category_id: s.categoryId, description: s.note || null, start_time: new Date(start).toISOString(),
          end_time: new Date(end).toISOString(), tag_ids: [], source: 'manual', points: null,
          created_at: new Date().toISOString(),
        }));
        return { rows: all, value: { id, rows, skippedOverlap: duration(ranges) < duration(s.slices) } };
      });
      await AsyncStorage.setItem(JOURNAL, JSON.stringify(j));
      saved = j;
    }
    const journal = saved;
    const result = await mutateTimeLogs(all => {
      const ids = new Set(all.map(l => l.id));
      const occupied = all.map(l => ({ start: Date.parse(l.start_time), end: Date.parse(l.end_time) }));
      const pending = journal.rows.filter(l => !ids.has(l.id));
      const rows = pending.filter(l => !occupied.some(s => s.start < Date.parse(l.end_time) && s.end > Date.parse(l.start_time)));
      return { rows: rows.length ? [...all, ...rows] : all, value: { rows, written: journal.rows.length - pending.length + rows.length, skippedOverlap: journal.skippedOverlap || rows.length < pending.length } };
    });
    for (const row of result.rows) await enqueueSync({ table: 'time_logs', op: 'upsert', row });
    // Delete the timer first: a leftover journal is inert for all future timers.
    await AsyncStorage.removeItem(KEY);
    try { await AsyncStorage.removeItem(JOURNAL); } catch {}
    return { written: result.written, skippedOverlap: result.skippedOverlap };
  });
}
