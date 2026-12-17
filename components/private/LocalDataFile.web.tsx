import {useRef} from 'react';
import {Pressable,Text} from 'react-native';
import type {LocalDataFileProps} from './LocalDataFile';
export function LocalDataFile({testID,accept,label,onPicked,onError,disabled}:LocalDataFileProps){
  const input=useRef<HTMLInputElement|null>(null);
  return <>
    <input ref={input} type="file" accept={accept} style={{display:'none'}} onChange={async e=>{
      const f=e.currentTarget.files?.[0];e.currentTarget.value='';
      if(!f)return;if(f.size>24*1024*1024){onError('所选文件超过 24 MB。');return;}
      try{onPicked(new Uint8Array(await f.arrayBuffer()),f.name);}catch(err){onError(err instanceof Error?err.message:'读取文件失败。');}
    }}/>
    <Pressable testID={testID} accessibilityRole="button" disabled={disabled} onPress={()=>input.current?.click()} style={{minHeight:42,justifyContent:'center'}}>
      <Text style={{color:'#51436e',fontWeight:'600'}}>{label}</Text>
    </Pressable>
  </>;
}
