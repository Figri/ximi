export type LifeKind = '日常' | '饮食' | '心情' | '身体' | '运动' | '消费' | '人际' | '想法' | '成长' | '兴趣' | '睡眠';
export const LIFE_KINDS: LifeKind[] = ['日常','饮食','心情','身体','运动','消费','人际','想法','成长','兴趣','睡眠'];
export type LifePost = {id:string; text:string; at:string; kind:LifeKind; photos:string[]; exclude?:boolean; source:'manual'|'fragment'; food?:LifeFood; origin?:'chatgpt_import'; importKey?:string};
export type LocalDraft = {text:string; origin:'local'|'edited'|'dismissed'; model?:string; signature:string; updatedAt:string};
const two = (n:number) => String(n).padStart(2,'0');
export function lifeDateKey(date:Date):string {return `${date.getFullYear()}-${two(date.getMonth()+1)}-${two(date.getDate())}`;}
export function parseLifeDate(value:string):Date|null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y,m,d]=value.split('-').map(Number), time=new Date(y,m-1,d,2);
  return lifeDateKey(time)===value ? time : null;
}
export function lifeDay(at:Date|string):string {
  const d=new Date(at);
  if(d.getHours()<2)d.setDate(d.getDate()-1);
  return lifeDateKey(d);
}
export function shiftLifeDay(key:string,days:number):string {
  const d=parseLifeDate(key);
  if(!d)throw new Error('日期无效');
  d.setDate(d.getDate()+days);return lifeDateKey(d);
}
export function lifeClock(at:Date|string|number):string {
  const d=new Date(at);return `${two(d.getHours())}:${two(d.getMinutes())}`;
}
export function parsePostMoment(day:string,clock:string):Date|null {
  const d=parseLifeDate(day), match=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock);
  if(!d||!match)return null;
  d.setHours(Number(match[1]),Number(match[2]),0,0);return d;
}
export function groupLifePosts(posts:LifePost[],query='',filter='全部'):{title:string;data:LifePost[]}[] {
  const q=query.trim().toLowerCase(), sections=new Map<string,LifePost[]>();
  for(const p of posts.slice().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))) {
    const day=lifeDay(p.at);
    if(filter==='ChatGPT' ? p.origin!=='chatgpt_import' : filter==='照片' ? p.photos.length===0 : filter!=='全部' && p.kind!==filter)continue;
    if(q && !`${p.text} ${p.food?.name??''} ${p.food?.meal??''} ${p.kind} ${day} ${lifeDateKey(new Date(p.at))}`.toLowerCase().includes(q))continue;
    const group=sections.get(day)??[];group.push(p);sections.set(day,group);
  }
  return [...sections].map(([title,data])=>({title,data}));
}
export function buildLocalDraft(posts:LifePost[]):{text:string;signature:string} {
  const available=posts.filter(p=>!p.exclude).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
  const seen=new Set<string>();
  const lines:string[]=[];
  for(const p of available){
    const text=p.text.trim() || (p.food?.source==='manual' ? p.food.name?.trim() : '') || ''; if(!text) continue;
    // Merge same-minute exact duplicates, not repeated events hours apart.
    const key=`${Math.floor(Date.parse(p.at)/60000)}:${text.replace(/\s+/g,' ')}`;
    if (!seen.has(key)){ seen.add(key); lines.push(text); }
  }
  return {text:lines.join('\n\n'),signature:JSON.stringify(available.map(p=>[p.source,p.id,p.at,p.text,p.food?.name,p.food?.source]))};
}

export const MEALS=['早餐','午餐','晚餐','夜宵','加餐'] as const;
export const nutrients={kcal:'热量',protein:'蛋白质',carbs:'碳水',fat:'脂肪'};
export type Nutrient=keyof typeof nutrients;
export const nutritionKeys=Object.keys(nutrients) as Nutrient[];
type Meal=typeof MEALS[number];
export type LifeFood={name?:string; meal?:Meal; estimated:boolean; source:'manual'|'vision'; model?:string}
  & Partial<Record<Nutrient,number>>;
export type FoodForm=Omit<LifeFood,Nutrient> & Partial<Record<Nutrient,string>>;
export function foodForm(food?:LifeFood):FoodForm{
  if(!food)return {source:'manual',estimated:false};
  const {name,meal,source,estimated,model}=food;
  const values:FoodForm={name,meal,source,estimated,model};
  for(const key of nutritionKeys)if(food[key]!=null)values[key]=String(food[key]);
  return values;
}
export function parseFood(form:FoodForm):LifeFood|undefined{
  const name=form.name?.trim();
  const food:LifeFood={name:name||undefined,meal:form.meal,estimated:form.estimated||form.source==='vision',source:form.source,model:form.model};
  for(const key of nutritionKeys){
    const raw=form[key]?.trim();
    if(!raw)continue;
    if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)||Number(raw)>99999)throw new Error(nutrients[key]+'请填非负数字，未知可留空。');
    food[key]=Number(raw);
  }
  return name||form.meal||nutritionKeys.some(k=>food[k]!=null)?food:undefined;
}
export function foodLabel(food?:LifeFood):string{
  if(!food)return '';
  const stats=nutritionKeys.map(k=>food[k]==null?'':(k==='kcal'?'':nutrients[k])+food[k]+(k==='kcal'?' 千卡':' g'));
  const source=food.source==='vision'?'看图估算 · '+(food.model||'AI'):food.estimated?'手动估算':'手动填写';
  return [food.meal,food.name,...stats,source].filter(Boolean).join(' · ');
}
// Only accept finite JSON numbers. Model text, units, ranges and null are not quantities.
export function parseFoodVision(raw:string,model:string):LifeFood{
  const result:LifeFood={estimated:true,source:'vision',model};
  const obj=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
  if(obj&&typeof obj.name==='string'&&obj.name.trim())result.name=obj.name.trim().slice(0,120);
  for(const key of nutritionKeys){
    const value=obj?.[key];
    if(typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=99999)result[key]=Math.round(value*10)/10;
  }
  if(!result.name)throw new Error('未识别出具体食物');
  return result;
}
export function nutritionSummary(rows:LifePost[]):string{
  const foods=rows.filter(p=>!p.exclude&&p.food).map(p=>p.food!);
  const totals=nutritionKeys.flatMap(k=>{
    const values=foods.filter(f=>f[k]!=null);
    if(!values.length)return [];
    const n=Math.round(values.reduce((sum,f)=>sum+f[k]!,0)*10)/10;
    return [nutrients[k]+(values.some(f=>f.estimated)?'约 ':' ')+n+(k==='kcal'?' 千卡':' g')];
  });
  return totals.length?'仅合计已填项 · '+totals.join(' · '):'';
}

export type JournalEntry={
  day:string; note:string; legacy:string; draft:string; photos:string[]; posts:LifePost[];
};
export const historyFilters=['全部','照片','饮食','心情','睡眠','那年今日'] as const;
export type HistoryFilter=typeof historyFilters[number];
export function historyResults(history:JournalEntry[],query:string,filter:HistoryFilter,day:string){
  const q=query.trim().toLowerCase();
  return history.flatMap(h=>{
    if(filter==='那年今日'&&(h.day>=day||h.day.slice(4)!==day.slice(4)))return [];
    const posts=h.posts.filter(p=>!p.exclude);
    const lines=[h.note,h.legacy,h.draft,...posts.map(p=>[p.text,p.kind,p.food?.name,p.food?.meal].filter(Boolean).join(' '))].filter(t=>t.trim());
    if(!lines.length&&!h.photos.length)return [];
    const snippet=lines.find(t=>t.toLowerCase().includes(q));
    if(q&&!snippet&&!h.day.includes(q))return [];
    const underKind=filter!=='全部'&&filter!=='照片'&&filter!=='那年今日';
    const tagged=underKind?posts.filter(p=>p.kind===filter):posts;
    if(underKind&&!tagged.length)return [];
    const photos=[...(underKind?[]:h.photos),...tagged.flatMap(p=>p.photos)];
    if(filter==='照片'&&!photos.length)return [];
    const line=q?snippet||lines[0]:underKind?tagged[0]?.text||tagged[0]?.food?.name||filter:lines[0];
    const offset=q&&line?Math.max(0,line.toLowerCase().indexOf(q)-15):0;
    const preview=line?(offset?'…':'')+line.slice(offset,offset+105):'日记照片';
    return [{day:h.day,preview,photos,posts}];
  }).sort((a,b)=>b.day.localeCompare(a.day));
}

export function calendarKeys(month:string){
  const from=parseLifeDate(month+'-01');
  if(!from)throw new Error('月份格式无效');
  const count=new Date(from.getFullYear(),from.getMonth()+1,0).getDate();
  const offset=(from.getDay()+6)%7;
  return Array.from({length:count+offset},(_,index)=>index<offset?'':month+'-'+two(index-offset+1));
}

type LocalInterval={start_time:string; end_time:string; description:string|null; category_id:string|null};
export function diaryIntervals(day:string,logs:LocalInterval[],categories:{id:string;name:string}[]){
  const start=parseLifeDate(day)!.getTime(),end=parseLifeDate(shiftLifeDay(day,1))!.getTime();
  const names=new Map(categories.map(c=>[c.id,c.name]));
  const intervals=logs.flatMap(log=>{
    const from=Math.max(start,Date.parse(log.start_time)),to=Math.min(end,Date.parse(log.end_time));
    if(!(from<to))return [];
    const name=log.description?.trim()||names.get(log.category_id||'')||'时间记录';
    return [{from,to,name}];
  }).sort((a,b)=>a.from-b.from);
  let duration=0,until=start;
  for(const span of intervals){
    duration+=Math.max(0,span.to-Math.max(span.from,until));
    until=Math.max(until,span.to);
  }
  return {minutes:Math.round(duration/60000),intervals};
}
