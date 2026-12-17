// 浏览器路径、底栏、个人中心入口共用此表。旧 key 保留，旧布局数据保持原样。
export interface Feature {
  key: string;
  label: string;
  icon: string;
  /** app/(tabs)/ 下对应的文件名——Tabs.Screen 的 name 用这个，不是 key */
  screenName: string;
  /** 这个功能在底栏时对应的顶层 tab 路由（expo-router 路径） */
  route: string;
  /** 从"其他"页点进来、且这个功能当前不在底栏时走的嵌套路由（栈在"其他"tab内部，返回会回到"其他"列表，底栏高亮不变） */
  otherRoute: string;
  /** 个人中心入口本身不在工具列表中 */
  fixed: boolean;
}

export const FEATURES: Feature[] = [
  { key: 'life', label: '生活', icon: '', screenName: 'index', route: '/', otherRoute: '/life', fixed: false },
  { key: 'todos', label: '事项', icon: '', screenName: 'todo-home', route: '/todo-home', otherRoute: '/todos', fixed: false },
  { key: 'diary', label: '日记', icon: '', screenName: 'diary-home', route: '/diary-home', otherRoute: '/life-diary', fixed: false },
  { key: 'analysis', label: '分析', icon: '', screenName: 'analysis-home', route: '/analysis-home', otherRoute: '/life-analysis', fixed: false },
  { key: 'today', label: '今日', icon: '', screenName: 'today', route: '/today', otherRoute: '/other/today', fixed: false },
  { key: 'habits', label: '习惯', icon: '✓', screenName: 'habits', route: '/habits', otherRoute: '/other/habits', fixed: false },
  { key: 'time', label: '时间', icon: '🕐', screenName: 'time', route: '/time', otherRoute: '/other/time', fixed: false },
  { key: 'chat', label: '历史聊天', icon: '💜', screenName: 'chat', route: '/chat', otherRoute: '/other/chat', fixed: false },
  { key: 'schedule', label: '日程', icon: '🗓️', screenName: 'schedule', route: '/schedule', otherRoute: '/other/schedule', fixed: false },
  // 2.0 第四期：本周（取代「数据」）、猫咪、身体。
  // 2.0 整理：打卡、事项、笔记、记录、数据这几页删了——打卡和事项并进今天页，笔记在 Notion 里记，数据并进本周。
  // 老布局里存着这些 key 也没关系，layoutStore 读的时候会跳过找不到的 key。
  { key:'transcribe',label:'转文字',icon:'▤',screenName:'transcribe',route:'/transcribe',otherRoute:'/other/transcribe',fixed:false },
  { key: 'review', label: '本周', icon: '📅', screenName: 'review', route: '/review', otherRoute: '/other/review', fixed: false },
  { key: 'cats', label: '猫咪', icon: '🐱', screenName: 'cats', route: '/cats', otherRoute: '/other/cats', fixed: false },
  { key: 'body', label: '身体', icon: '🌙', screenName: 'body', route: '/body', otherRoute: '/other/body', fixed: false },
  { key: 'other', label: '我的', icon: '⋯', screenName: 'other', route: '/other', otherRoute: '/other', fixed: true },
];

export const FEATURE_BY_KEY: Record<string, Feature> = Object.fromEntries(FEATURES.map((f) => [f.key, f]));

export const DEFAULT_LAYOUT: string[] = ['life', 'time', 'todos', 'diary', 'analysis'];
export const ASSIGNABLE_KEYS: string[] = FEATURES.filter((f) => !f.fixed).map((f) => f.key);
