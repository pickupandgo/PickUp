import React, {useEffect, useRef, useState} from 'react';
import {AppState, Linking, PermissionsAndroid, Platform, Pressable, Text, View} from 'react-native';
import {verificationSignals} from '../../services/notifications/verificationSignals';

interface Props {
  visible: boolean;
  pending: boolean;
  show(value:boolean):void;
  refresh():Promise<void>;
  open():void;
}
export function VerificationAlerts(props: Props) {
  const latest=useRef(props);
  latest.current=props;
  const [permission,setPermission]=useState<'ask'|'settings'|null>(null);
  useEffect(()=>{
    if(!props.pending || Platform.OS!=='android' || Number(Platform.Version)<33)return;
    let mounted=true;
    const check=()=>PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
      .then(ok=>{if(mounted)setPermission(ok?null:'ask')}).catch(()=>{});
    void check();
    const sub=AppState.addEventListener('change',state=>{if(state==='active')void check()});
    return ()=>{mounted=false;sub.remove()};
  },[props.pending]);
  useEffect(()=>verificationSignals.subscribe(tapped=>{
    const p=latest.current;
    p.show(!tapped);
    if(tapped)p.open();
    // A push never grants approval. Refresh with the current authenticated session.
    p.refresh().catch(()=>p.show(true));
  }),[]);
  useEffect(()=>{
    if(!props.visible)return;
    const timer=setTimeout(()=>latest.current.show(false),8000);
    return ()=>clearTimeout(timer);
  },[props.visible]);
  if(!props.visible&&!(props.pending&&permission))return null;
  const press=async()=>{
    if(props.visible){
      props.show(false);
      props.open();
      await props.refresh().catch(()=>props.show(true));
    }else if(permission==='settings')await Linking.openSettings();
    else{
      const result=await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      setPermission(result==='granted'?null:result==='never_ask_again'?'settings':'ask');
    }
  };
  return <View style={{position:'absolute',top:42,left:16,right:16,zIndex:50,backgroundColor:'#fff',borderRadius:12,elevation:8,borderWidth:1,borderColor:'#b5dccc'}}>
    <Pressable accessibilityRole="button" accessibilityLiveRegion="polite" onPress={()=>void press().catch(()=>setPermission('settings'))} style={{padding:14}}>
      <Text style={{fontWeight:'700',fontSize:16,color:'#007c49'}}>{props.visible?'Verification update':permission==='settings'?'Open notification settings':'Enable verification alerts'}</Text>
      <Text style={{color:'#18314a',marginTop:3}}>{props.visible?'Tap to view your latest status.':'Get notified when your documents are reviewed.'}</Text>
    </Pressable>
  </View>;
}