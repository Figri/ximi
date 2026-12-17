// 西米OS 核心类型定义，与 supabase/schema.sql 一一对应

export type CardType = 'habit' | 'timer' | 'info' | 'collection';
export type FrequencyType = 'interval' | 'fixed_day' | 'manual';
export type DecayStatus = 'green' | 'yellow' | 'red';
export type TimerStatus = 'idle' | 'running' | 'done';
export type TimeOfDay = 'morning' | 'day' | 'evening' | 'anytime';
export type DisplayType = 'habit' | 'todo' | 'card';
export type Priority = 'important' | 'normal';

export interface Card {
  id: string;
  name: string;
  type: CardType;
  tags: string[];
  notes: string | null;
  time_of_day: TimeOfDay;
  emoji: string | null;
  created_at: string;
  updated_at: string;
  archived: boolean;
  display_type: DisplayType;
  priority: Priority;
  due_date: string | null;
}

export interface Action {
  id: string;
  card_id: string;
  name: string;
  is_primary: boolean;

  frequency_type: FrequencyType;
  interval_days: number | null;
  fixed_days: number[] | null;
  fixed_dates: number[] | null;
  suggested_interval: number | null;
  max_delay: number | null;

  linked_action_ids: string[] | null;

  requires_selection: boolean;

  active_hours_start: string | null;
  active_hours_end: string | null;

  /** 「到日子提醒我」的时间 'HH:MM'，不提醒是 null（旧数据没有这个字段） */
  remind_at?: string | null;

  created_at: string;
}

export interface Completion {
  id: string;
  action_id: string;
  card_id: string;
  completed_at: string;
  notes: string | null;
  selected_cats: string[] | null;
  undone: boolean;
  /** Selected day for check-in; actual tap time remains in completed_at. */
  record_date?: string;
  backfilled?: boolean;
  recorded_at?: string;
  habit_batch_id?: string;
}

export interface CardLink {
  id: string;
  from_card_id: string;
  to_card_id: string;
  link_type: 'related' | 'parent' | 'reference';
}

export interface Collection {
  id: string;
  card_id: string;
  content: string | null;
  url: string | null;
  image_url: string | null;
  source: 'chat' | 'manual';
}

export interface Cat {
  id: string;
  name: string;
  gender: '♀' | '♂' | null;
  avatar_url: string | null;
  notes: string | null;
  created_at: string;
}

export type CatEventType = '绝育' | '疫苗' | '驱虫' | '看医生' | '体重' | '其他';

export interface CatEvent {
  id: string;
  cat_id: string;
  event_type: CatEventType;
  description: string | null;
  value: number | null;
  event_date: string;
  created_at: string;
}

export type TimelineCategory =
  | 'sleep'
  | 'eat'
  | 'work'
  | 'play'
  | 'cat'
  | 'exercise'
  | 'body'
  | 'emotion'
  | 'plan'
  | 'dream'
  | 'intimate'
  | 'diary'
  | 'other';
export type TimelineSource = 'manual' | 'chat' | 'screen_time';

export interface TimelineEntry {
  id: string;
  start_time: string;
  end_time: string | null;
  category: TimelineCategory | null;
  description: string | null;
  app_name: string | null;
  image_url: string | null;
  source: TimelineSource;
  hp_change: number | null;
  mp_change: number | null;
  icon: string | null;
  created_at: string;
}

export type WorrySeverity = 'light' | 'medium' | 'heavy';
export type WorryStatus = 'active' | 'resolved' | 'let_go';

export interface Worry {
  id: string;
  content: string;
  tags: string[];
  severity: WorrySeverity;
  status: WorryStatus;
  created_at: string;
  resolved_at: string | null;
}

export interface DailySummary {
  id: string;
  date: string;
  summary: string | null;
  body_summary: string | null;
  sleep_summary: string | null;
  food_summary: string | null;
  emotion_summary: string | null;
  worry_summary: string | null;
  plan_summary: string | null;
  dream_summary: string | null;
  intimate_summary: string | null;
  hp: number | null;
  mp: number | null;
  created_at: string;
}

export interface Setting {
  key: string;
  value: unknown;
}

export interface Tag {
  id: string;
  name: string;
  emoji: string | null;
  sort_order: number;
}

export type ProjectStatus = 'idea' | 'active' | 'paused' | 'done';

export interface Project {
  id: string;
  name: string;
  status: ProjectStatus;
  description: string | null;
  linked_worry_ids: string[] | null;
  linked_card_ids: string[] | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectLog {
  id: string;
  project_id: string;
  content: string | null;
  source: 'manual' | 'chat';
  created_at: string;
}

export interface Folder {
  id: string;
  name: string;
  parent_id: string | null;
  sort_order: number;
  created_at: string;
}

export interface TimeCategory {
  id: string;
  name: string;
  color: string;
  parent_id: string | null;
  default_description: string | null;
  sort_order: number;
  archived: boolean;
  created_at: string;
}

export interface TimeTag {
  id: string;
  name: string;
  color: string;
  sort_order: number;
  archived: boolean;
  created_at: string;
}

export interface TimeLog {
  id: string;
  category_id: string | null;
  start_time: string;
  end_time: string;
  description: string | null;
  tag_ids: string[];
  source: 'manual' | 'chat';
  created_at: string;
  /** 积分：整数，可正可负；没有就是这条不计分（以前的记录都没有） */
  points?: number | null;
}

export interface Note {
  id: string;
  folder_id: string | null;
  title: string;
  content: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

// ---- 事项待办（独立分类体系，不跟时间日志共用） ----

export type TodoRepeatType = 'none' | 'daily' | 'weekly' | 'monthly';

export interface TodoCategory {
  id: string;
  name: string;
  color: string;
  sort_order: number;
  archived: boolean;
  created_at: string;
}

export interface TodoItem {
  id: string;
  inbox?: boolean; // 收集箱想法尚未安排，不参与日期和提醒
  content: string;
  category_id: string | null;
  important: boolean;
  date: string; // 'YYYY-MM-DD'，重复事项的起算点
  repeat_type: TodoRepeatType;
  repeat_weekdays: number[] | null; // repeat_type='weekly'时用，0=周日...6=周六(JS Date.getDay()约定)
  repeat_day_of_month: number | null; // repeat_type='monthly'时用，1-31；0表示"最后一天"
  reminder_enabled: boolean;
  reminder_time: string | null; // 'HH:MM'
  done: boolean; // 只对repeat_type='none'的事项有意义
  completed_at: string | null;
  sort_order: number;
  created_at: string;
}

export interface TodoCompletion {
  id: string;
  todo_id: string;
  date: string; // 'YYYY-MM-DD'，重复事项这一天完成了就有一条
  created_at: string;
}

// ---- 日程模块（v1.2）----

export type ScheduleSlot = 'allday' | '08' | '10' | '12' | '14' | '16' | '18' | '20' | '22';

export interface ScheduleTemplateVersion {
  id: string;
  effective_from: string; // 'YYYY-MM-DD'，改模板=新建一个effective_from=明天的版本，不覆盖旧版本
  created_at: string;
}

export interface ScheduleTemplateItem {
  id: string;
  version_id: string;
  slot: ScheduleSlot;
  title: string;
  sort: number;
}

export interface ScheduleItem {
  id: string;
  date: string; // 'YYYY-MM-DD'，重复事项的起算点，不重复就是它归属的那天
  slot: ScheduleSlot | null;
  title: string;
  starred: boolean;
  remind_at: string | null;
  recurring_rule: string | null; // null=单个事项；'weekly:1,5'=每周一五；'monthly:7,22'=每月7/22号
  sort: number;
  created_at: string;
}

export type ScheduleCheckSource = 'template' | 'item';

export interface ScheduleCheck {
  id: string;
  date: string; // 'YYYY-MM-DD'
  source: ScheduleCheckSource;
  ref_id: string; // source='template'指向ScheduleTemplateItem.id，source='item'指向ScheduleItem.id
  title_snapshot: string;
  done_at: string;
}

export interface ScheduleDiary {
  date: string; // 'YYYY-MM-DD'，主键
  content: string;
}

// ---- 派生/UI类型 ----

export interface DecayResult {
  percentage: number;
  status: DecayStatus;
  timeLeft: string;
}

export interface CardWithActions extends Card {
  actions: Action[];
}

// AI 结构化指令：AI 回复里可以携带的操作，格式 {"actions":[{...}]}
export interface AIAction {
  type: 'complete' | 'timeline' | 'create_card';
  // complete：完成某张卡片的动作
  card_name?: string;
  action_name?: string;
  // timeline：写一条时间轴记录
  description?: string;
  category?: TimelineCategory;
  duration_min?: number;
  hp_change?: number;
  mp_change?: number;
  // create_card：新建一张习惯卡片
  card_tags?: string[];
  frequency_type?: FrequencyType;
  interval_days?: number;
  fixed_days?: number[];
}
