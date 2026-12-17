import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useAppearance } from './Appearance';

const key = 'ximi_private_profile_v1';
const fields = [
  ['profile','个人档案','怎么称呼你，或一段自我介绍'],
  ['likes','喜好档案','喜欢的事物、讨厌的味道…'],
  ['people','人际关系','名字、关系和想记下的细节'],
  ['wishes','愿望清单','每行写一个愿望'],
] as const;
type Field = typeof fields[number][0];
type Notes = Partial<Record<Field,string>>;

export function ProfileNotes() {
  const t=useAppearance();
  const [notes,setNotes]=useState<Notes|null>(null);
  const [editing,setEditing]=useState<Field|null>(null);
  const [draft,setDraft]=useState('');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  const savingRef=useRef(false);

  useEffect(()=>{
    let alive=true;
    void AsyncStorage.getItem(key).then(raw=>{
      const value=raw==null?{}:JSON.parse(raw);
      if(!value || typeof value!=='object' || Array.isArray(value) || fields.some(([f])=>f in value && typeof value[f]!=='string')) throw Error('format');
      if(alive)setNotes(value);
    }).catch(()=>{if(alive)setError('读取档案失败，原数据已保留。');});
    return ()=>{alive=false;};
  },[]);

  async function save(){
    if(!editing || !notes || savingRef.current) return;
    savingRef.current=true;
    setSaving(true);
    const next={...notes,[editing]:draft.trim()};
    try {
      await AsyncStorage.setItem(key,JSON.stringify(next));
      setNotes(next);
      setEditing(null);
      setError('');
    } catch { setError('保存失败，请重试。'); }
    finally {savingRef.current=false;setSaving(false);}
  }

  return <View style={{marginBottom:16}}>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
      {fields.map(([field,label])=><Pressable key={field} accessibilityRole="button" testID={'notes-'+field}
        disabled={!notes || (editing!==null && editing!==field)}
        onPress={()=>{if(!editing){setEditing(field);setDraft(notes?.[field]??'');}}}
        style={{minHeight:44,justifyContent:'center',alignItems:'center',flex:1,borderBottomWidth:editing===field?2:1,borderBottomColor:editing===field?t.accent:t.line}}>
        <Text style={{fontSize:13,color:editing===field?t.accent:t.text,fontWeight:'600'}}>{label}</Text>
      </Pressable>)}
    </View>
    {editing?<View style={{padding:12,backgroundColor:t.card,gap:8}}>
      <TextInput multiline testID="notes-input" value={draft} onChangeText={setDraft} editable={!saving}
        placeholder={fields.find(([id])=>id===editing)?.[2]} placeholderTextColor={t.muted}
        style={{minHeight:86,maxHeight:210,fontSize:15,lineHeight:22,textAlignVertical:'top',color:t.text}}/>
      <View style={{flexDirection:'row',alignItems:'center',gap:20}}>
        <Text style={{flex:1,fontSize:12,color:t.muted}}>本机档案</Text>
        <Pressable testID="notes-cancel" disabled={saving} hitSlop={8} onPress={()=>{setEditing(null);setError('');}}>
          <Text style={{fontSize:14,color:t.muted}}>取消</Text>
        </Pressable>
        <Pressable testID="notes-save" disabled={saving} hitSlop={8} onPress={()=>void save()}>
          <Text style={{fontSize:14,fontWeight:'600',color:t.accent}}>{saving?'保存中':'保存'}</Text>
        </Pressable>
      </View>
    </View>:null}
    {error?<Text accessibilityLiveRegion="polite" style={{color:t.accent}}>{error}</Text>:null}
  </View>;
}
