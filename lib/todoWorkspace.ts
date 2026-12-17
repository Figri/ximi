import type { TodoCompletion, TodoItem } from '../types';
import { isDoneOnDate, occursOnDate, parseDateKey, toDateKey } from './todo';

export type TodoView = 'today' | 'tomorrow' | 'future' | 'inbox' | 'overdue' | 'done';
export type WorkspaceTodo = { item: TodoItem; date: string; done: boolean };

export function workspaceTodos(items: TodoItem[], completions: TodoCompletion[], todayKey: string, view: TodoView): WorkspaceTodo[] {
  const today = parseDateKey(todayKey);
  const tomorrow = parseDateKey(todayKey); tomorrow.setDate(today.getDate() + 1);
  const tomorrowKey = toDateKey(tomorrow);
  const output: WorkspaceTodo[] = [];
  if (view === 'done') {
    const byId = new Map(items.filter(i => !i.inbox).map(i => [i.id, i]));
    const seen = new Set<string>();
    for (const c of completions) {
      const item = byId.get(c.todo_id);
      const key = c.todo_id + ':' + c.date;
      if (item && item.repeat_type !== 'none' && !seen.has(key)) {
        output.push({item, date: c.date, done: true}); seen.add(key);
      }
    }
  }

  for (const item of items) {
    const push = (date: string) => output.push({item, date, done: isDoneOnDate(item, date, completions)});
    if (view === 'inbox') { if (item.inbox) push(item.date); continue; }
    if (item.inbox) continue;
    if (view === 'today' && occursOnDate(item, today)) push(todayKey);
    if (view === 'tomorrow' && occursOnDate(item, tomorrow)) push(tomorrowKey);
    if (view === 'done' && item.repeat_type === 'none' && item.done) push(item.date);
    if (view === 'overdue' && item.repeat_type === 'none' && !item.done && item.date < todayKey) push(item.date);
    if (view === 'future' && item.repeat_type === 'none' && !item.done && item.date > tomorrowKey) push(item.date);
    if (view === 'future' && item.repeat_type !== 'none') {
      const cursor = item.date > tomorrowKey ? parseDateKey(item.date) : new Date(tomorrow);
      if (item.date <= tomorrowKey) cursor.setDate(cursor.getDate() + 1);
      for (let k = 0; k < 370; k++, cursor.setDate(cursor.getDate() + 1)) {
        const date = toDateKey(cursor);
        if (occursOnDate(item, cursor) && !isDoneOnDate(item, date, completions)) { push(date); break; }
      }
    }
  }

  return output.sort((a, b) => view === 'done' ? b.date.localeCompare(a.date) : view === 'inbox'
    ? b.item.created_at.localeCompare(a.item.created_at)
    : Number(a.done) - Number(b.done) || a.date.localeCompare(b.date) ||
      Number(b.item.important) - Number(a.item.important) ||
      (a.item.reminder_time ?? '99:99').localeCompare(b.item.reminder_time ?? '99:99') ||
      a.item.sort_order - b.item.sort_order);
}
