import { useEffect } from 'react';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, View, type ColorValue } from 'react-native';
import { FEATURES, FEATURE_BY_KEY } from '../../lib/features';
import { useLayoutStore } from '../../lib/layoutStore';
import { CaptureSheet } from '../../components/capture/CaptureSheet';
import { useAppearance } from '../../components/shell/Appearance';

// Geometry stays identical on Android and web, independent of the installed emoji or icon fonts.
function TabGlyph({name,color,active}: {name:string;color:ColorValue;active:boolean}) {
  const theme=useAppearance();
  const stroke={borderColor:color,borderWidth:1.6};
  const bar={backgroundColor:color,height:1.6,borderRadius:2};
  return <View testID={'nav-icon-'+name} style={{width:40,height:27,borderRadius:theme.id==='magazine'?3:11,backgroundColor:active?theme.tint:'transparent',alignItems:'center',justifyContent:'center'}}>
    {name==='life'?<View style={[stroke,{width:19,height:18,borderRadius:4,padding:3,gap:3}]}>
      <View style={[bar,{width:10}]} /><View style={[bar,{width:6}]} />
    </View>:name==='time'?<View style={[stroke,{width:19,height:19,borderRadius:10}]}>
      <View style={{borderLeftWidth:1.6,borderBottomWidth:1.6,borderColor:color,top:2.5,left:7,width:5,height:6}} />
    </View>:name==='todos'?<View style={[stroke,{width:18,height:18,borderRadius:5,alignItems:'center',justifyContent:'center'}]}>
      <View style={{borderLeftWidth:1.8,borderBottomWidth:1.8,borderColor:color,width:9,height:5,marginBottom:2,transform:[{rotate:'-45deg'}]}} />
    </View>:name==='diary'?<View style={[stroke,{width:17,height:19,borderRadius:3,flexDirection:'row'}]}>
      <View style={{marginLeft:3,borderLeftWidth:1.4,borderColor:color}} /><View style={[bar,{width:5,marginLeft:2,marginTop:4}]} />
    </View>:<View style={{flexDirection:'row',alignItems:'flex-end',gap:2.5}}>
      {[8,17,12].map(height=><View key={height} style={[stroke,{height,width:4,borderRadius:1}]}/>)}
    </View>}
  </View>;
}

export default function TabsLayout() {
  const insets=useSafeAreaInsets();
  const { topKeys, load }=useLayoutStore();
  const theme=useAppearance();
  useEffect(()=>{void load();},[load]);
  const ordered=[...topKeys.map(key=>FEATURE_BY_KEY[key]),...FEATURES.filter(f=>!topKeys.includes(f.key))];
  return <>
    <Tabs initialRouteName="index" backBehavior="history" screenOptions={{
      headerShown:false,tabBarHideOnKeyboard:true,tabBarActiveTintColor:theme.accent,tabBarInactiveTintColor:theme.muted,
      sceneStyle:{backgroundColor:theme.background},
      tabBarStyle:{height:58+insets.bottom,paddingBottom:insets.bottom,paddingTop:3,backgroundColor:theme.card,borderTopColor:theme.line,borderTopWidth:1,elevation:0},
    }}>
      {ordered.map(f=><Tabs.Screen key={f.key} name={f.screenName} options={{
        title:f.label, href:topKeys.includes(f.key)?undefined:null, popToTopOnBlur:f.key==='other',
        tabBarAccessibilityLabel:f.label,
        tabBarIcon:({focused,color})=><TabGlyph name={f.key} color={color} active={focused}/>,
        tabBarLabel:({focused,color})=><Text style={{fontFamily:theme.titleFont,fontSize:12,lineHeight:18,color,fontWeight:focused?'700':'400',marginBottom:3}}>{f.label}</Text>,
      }}/>)}
    </Tabs>
    <CaptureSheet/>
  </>;
}
