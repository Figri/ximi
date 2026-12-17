export type TimerSlice = { start: number; end: number };
export type TimerSession = {
  id: string; categoryId: string | null; note: string;
  runningSince: number | null; slices: TimerSlice[]; finishing: boolean;
};

export function elapsedTimerMs(session: TimerSession, now: number): number {
  return session.slices.reduce((sum, s) => sum + s.end - s.start, 0)
    + (session.runningSince === null ? 0 : Math.max(0, now - session.runningSince));
}

export function pauseTimerAt(session: TimerSession, now: number): TimerSession {
  if (session.runningSince === null) return session;
  const start = session.runningSince;
  // Ignore accidental sub-second taps and clock adjustments backwards.
  const slices = now - start >= 1000 ? [...session.slices, { start, end: now }] : session.slices;
  return { ...session, runningSince: null, slices };
}

/** Keep the uncovered portions of a timer; saved history always takes precedence. */
export function uncoveredTimerSlices(input: TimerSlice[], occupied: TimerSlice[]): TimerSlice[] {
  const taken = occupied.filter(s => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
    .sort((a, b) => a.start - b.start);
  const result: TimerSlice[] = [];
  for (const segment of input) {
    let cursor = segment.start;
    for (const s of taken) {
      if (s.end <= cursor) continue;
      if (s.start >= segment.end) break;
      if (s.start - cursor >= 1000) result.push({ start: cursor, end: s.start });
      cursor = Math.max(cursor, s.end);
      if (cursor >= segment.end) break;
    }
    if (segment.end - cursor >= 1000) result.push({ start: cursor, end: segment.end });
  }
  return result;
}

export function formatTimerClock(ms: number): string {
  const secs = Math.floor(ms / 1000);
  return [Math.floor(secs / 3600), Math.floor(secs / 60) % 60, secs % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
}
