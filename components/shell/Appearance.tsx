import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useIsFocused } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const storageKey = 'ximi_appearance_v1';
export const appearances = {
  clean: { id: 'clean', name: '清简', background: '#F7F9F9', card: '#FFFFFF', text: '#17292F', muted: '#53686E', accent: '#14695F', tint: '#E1F1EC', line: '#DAE4E2', titleFont: undefined },
  magazine: { id: 'magazine', name: '杂志', background: '#F6F2E9', card: '#FFFEF9', text: '#302A25', muted: '#746253', accent: '#8F3D32', tint: '#F1E3D7', line: '#DCD1C1', titleFont: Platform.OS === 'ios' ? 'Georgia' : 'serif' },
  cat: { id: 'cat', name: '小猫简笔', background: '#FFF8ED', card: '#FFFDF8', text: '#402C21', muted: '#795F50', accent: '#9A4B21', tint: '#FBE7CF', line: '#EBD8C5', titleFont: undefined },
} as const;
type ThemeId = keyof typeof appearances;
export type Appearance = typeof appearances[ThemeId];
const usePalette = create<{ id: ThemeId; saving: boolean; error: string }>(() => ({ id: 'clean', saving: false, error: '' }));

export async function loadAppearance() {
  const id = await AsyncStorage.getItem(storageKey).catch(() => null);
  if (id === 'clean' || id === 'magazine' || id === 'cat') usePalette.setState({ id });
}

export function useAppearance(): Appearance {
  return usePalette(s => appearances[s.id]);
}

async function selectAppearance(id: ThemeId) {
  if (usePalette.getState().saving) return;
  usePalette.setState({ saving: true, error: '' });
  try {
    await AsyncStorage.setItem(storageKey, id);
    usePalette.setState({ id });
  } catch {
    usePalette.setState({ error: '主题保存失败，点选后重试。' });
  } finally {
    usePalette.setState({ saving: false });
  }
}

/** Native borders keep the illustration sharp without bundling fonts or an SVG module. */
export function CatMark({ color }: { color: string }) {
  const stroke = { borderColor: color, borderWidth: 1.6 };
  return <View testID="shell-cat" accessible={false} style={{ width: 27, height: 24 }}>
    <View style={[stroke, { position:'absolute', top:4, left:3, width:9, height:10, transform:[{rotate:'15deg'}], borderBottomWidth:0, borderRightWidth:0, borderTopLeftRadius:2 }]} />
    <View style={[stroke, { position:'absolute', top:4, right:3, width:9, height:10, transform:[{rotate:'-15deg'}], borderBottomWidth:0, borderLeftWidth:0, borderTopRightRadius:2 }]} />
    <View style={[stroke, { position:'absolute', top:6, left:9, width:9, height:1, borderWidth:0, borderTopWidth:1.6 }]} />
    <View style={[stroke, {position:'absolute', top:11, width:27, height:12, borderRadius:9, borderTopWidth:0, flexDirection:'row', justifyContent:'space-evenly', paddingTop:2}]}>
      {[0,1,2].map(i=><View key={i} style={{height:i===1?2:3,width:i===1?3:2,borderRadius:2,marginTop:i===1?3:0,backgroundColor:color}}/>)}
    </View>
  </View>;
}

export function AppearancePicker() {
  const {id, saving, error} = usePalette();
  const theme = useAppearance();
  return <View>
    <View style={{flexDirection:'row', gap:8}} accessibilityRole="radiogroup">
      {Object.values(appearances).map(t => <Pressable key={t.id} testID={'theme-'+t.id} accessibilityRole="radio"
        aria-checked={id===t.id} accessibilityState={{checked:id===t.id,disabled:saving}} onPress={()=>void selectAppearance(t.id)} disabled={saving}
        style={{flex:1, backgroundColor:t.background, borderRadius: t.id==='magazine'?2:9, borderColor:id===t.id?t.accent:t.line, borderWidth:1.5, paddingVertical:8, alignItems:'center', gap:4}}>
        <View style={{height:24, justifyContent:'center'}}>
          {t.id==='cat'?<CatMark color={t.accent}/>:<Text style={{fontFamily:t.titleFont,fontSize:19,fontWeight:'600',color:t.accent,letterSpacing:t.id==='magazine'?1:0}}>Aa</Text>}
        </View>
        <Text numberOfLines={1} style={{fontFamily:t.titleFont,fontSize:13,color:t.text,fontWeight:id===t.id?'700':'400'}}>{t.name}</Text>
        <View style={{width:14,height:2,backgroundColor:id===t.id?t.accent:'transparent'}} />
      </Pressable>)}
    </View>
    {error?<Text accessibilityLiveRegion="polite" style={{color:theme.accent}}>{error}</Text>:null}
  </View>;
}

export function ProfileButton() {
  const theme = useAppearance();
  if(!useIsFocused()) return null;
  return <Pressable testID="open-profile" accessibilityRole="button" accessibilityLabel="我的" onPress={()=>router.navigate('/other')}
    style={{minWidth:44,minHeight:42,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:4}}>
    {theme.id==='cat'?<CatMark color={theme.accent}/>:null}
    <Text style={{fontSize:14,fontFamily:theme.titleFont,color:theme.accent,fontWeight:'600'}}>我的</Text>
  </Pressable>;
}

const TabContext = createContext(false);
export function useTabHome() { return useContext(TabContext); }

/** A shared composer is mounted as a stack route, so returning keeps the active tab's scroll position. */
export function TabHome({children}: {children: ReactNode}) {
  const theme = useAppearance();
  const focused=useIsFocused();
  const [typing,setTyping] = useState(false);
  useEffect(()=>{
    const show=Keyboard.addListener('keyboardDidShow',()=>setTyping(true));
    const hide=Keyboard.addListener('keyboardDidHide',()=>setTyping(false));
    return ()=>{show.remove();hide.remove();};
  },[]);
  return <TabContext.Provider value={true}>
    <View style={{flex:1,backgroundColor:theme.background}}>
      {children}
      {focused && !typing?<Pressable accessibilityRole="button" accessibilityLabel="随手记录" testID="quick-life"
         onPress={()=>router.push({pathname:'/life',params:{compose:'1'}})}
         style={[styles.fab,{backgroundColor:theme.accent,borderRadius:theme.id==='magazine'?4:24}]}>
        <View style={{width:20,height:2,backgroundColor:'#FFF'}}/>
        <View style={{position:'absolute',width:2,height:20,backgroundColor:'#FFF'}}/>
      </Pressable>:null}
    </View>
  </TabContext.Provider>;
}

const styles=StyleSheet.create({
  fab:{position:'absolute',right:16,bottom:10,width:48,height:48,alignItems:'center',justifyContent:'center',
    shadowColor:'#11292A',shadowOpacity:.15,shadowOffset:{width:0,height:3},shadowRadius:6,elevation:4},
});
