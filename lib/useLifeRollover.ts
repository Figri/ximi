import {useEffect} from 'react';
import {AppState} from 'react-native';
import {listLifePosts,refreshLifeDrafts} from './lifeJournal';
import {lifeDay} from './lifeJournalModel';
import {useDataBus} from './dataBus';

export function useLifeRollover(enabled:boolean){
  useEffect(()=>{
    if(!enabled)return;
    let lastDay='',running=false,live=true;
    function check(force=false){
      const day=lifeDay(new Date());
      if(running||(!force&&day===lastDay))return;
      running=true;
      void listLifePosts().then(rows=>refreshLifeDrafts(rows,day)).then(()=>{
        if(live&&lastDay!==day){lastDay=day;useDataBus.getState().bump();}
      }).catch(()=>{}).finally(()=>{running=false;});
    }
    check();
    const timer=setInterval(()=>{if(AppState.currentState==='active'||AppState.currentState==null)check();},20_000);
    const subscription=AppState.addEventListener('change',s=>{if(s==='active')check(true);});
    return()=>{live=false;clearInterval(timer);subscription.remove();};
  },[enabled]);
}
