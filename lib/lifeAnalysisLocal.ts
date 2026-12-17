import {db} from './localdb';
import {listLifePosts} from './lifeJournal';
import {readList,loadLogs} from './timelogLocal';
import {loadItems,loadCompletions} from './todoLocal';
import {occursOnDate} from './todo';
import {loadWater} from './water';
import type {Inputs} from './lifeAnalysis';
import type {TimeCategory} from '../types';

async function local<K extends 'body'|'cards'|'habits'|'states'>(table:string):Promise<Inputs[K]>{
  const result=await db.from(table).select('*');
  if(result.error)throw Error('读取失败');
  return (result.data??[]) as Inputs[K];
}

export async function readAnalysis():Promise<Inputs>{
  const [posts,logs,categories,items,checks,cards,habits,states,water,body]=await Promise.all([
    listLifePosts(),loadLogs(),readList<TimeCategory>('timelog_categories_v1'),
    loadItems(),loadCompletions(),local<'cards'>('cards'),local<'habits'>('completions'),
    local<'states'>('state_events'),loadWater(),local<'body'>('body_records'),
  ]);
  return {posts,logs,categories:categories??[],items,checks,cards,habits,states,water,body,occurs:occursOnDate};
}
