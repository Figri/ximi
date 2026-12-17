import {useEffect,useState} from 'react';
import {Image,StyleSheet,Text,View} from 'react-native';
import {colors} from '../../constants/theme';
import {readLifePhoto} from '../../lib/lifeJournal';

export function LifePhoto({id,large=false,compact=false}:{id:string;large?:boolean;compact?:boolean}) {
  const [uri,setUri]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;setUri(null);
    readLifePhoto(id).then(value=>{if(active)setUri(value);}).catch(()=>{});
    return ()=>{active=false;};
  },[id]);
  return uri ? <Image testID={large?'life-photo-large':'life-photo-thumb'} accessibilityLabel="生活照片" source={{uri}}
    resizeMode={large?'contain':'cover'} style={large?styles.large:compact?styles.compact:styles.thumbnail}/>
    : <View style={large?styles.large:compact?styles.compact:styles.thumbnail}><Text style={styles.text}>照片</Text></View>;
}
const styles=StyleSheet.create({
  compact:{width:26,height:26,borderRadius:3},
  thumbnail:{width:82,height:82,backgroundColor:colors.background,borderRadius:5,justifyContent:'center',alignItems:'center'},
  large:{flex:1,width:'100%',backgroundColor:'#17161b',justifyContent:'center',alignItems:'center'},
  text:{color:colors.textMuted},
});
