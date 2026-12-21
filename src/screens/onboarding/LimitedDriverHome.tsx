import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from '../../components/atoms/Icon';
import { VehicleAvatar } from '../../components/atoms/VehicleAvatar';
import { HomeBrandMark, HomeDeliveryArtwork } from '../../components/molecules/HomeArtwork';
import type { DriverOnboardingSummary, OnboardingVehicle } from '../../services/onboarding/DriverOnboardingService';

import {checklist} from '../../services/onboarding/checklist';

interface Props {
  summary: DriverOnboardingSummary;
  vehicle?: OnboardingVehicle | null;
  walletBalancePaise?: number;
  action: string;
  reviewing: boolean;
  correction: boolean;
  openKyc: () => void;
  openStatus: () => void;
  openHelp: () => void;
  openEarnings: () => void;
}

const ink = '#070F28', muted = '#697389', green = '#00814A';
const vehicleStatus = {
  DRAFT: 'Details incomplete', SUBMITTED: 'Submitted', IN_REVIEW: 'Under review',
  VERIFIED: 'Verified', REJECTED: 'Correction required', INACTIVE: 'Inactive',
};

export function LimitedDriverHome({summary, vehicle, walletBalancePaise, action,
  reviewing, correction, openKyc, openStatus, openHelp, openEarnings}: Props) {
  const profile = summary.profile?.detailsComplete ?? summary.profileComplete;
  const {progress,complete:steps} = checklist(summary);
  const fresh = !profile && !summary.kyc && !summary.vehicles.length && !summary.latestDecision;
  const viewOnly = steps[3];
  const hint = correction ? 'Correction required. Review your details to go online.' :
    reviewing ? 'Verification in progress. You can go online after approval.' :
    'Complete KYC to go online.';
  return (
    <>
      <View style={s.row}>
        <HomeBrandMark />
        <View style={s.fill}>
          <Text accessibilityRole="header" style={[s.bold,{fontSize:16}]}>Multiple Ride</Text>
          <Text style={s.caption}>Partner</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Verification updates" onPress={openStatus} style={s.bell}>
          <Icon name="notifications_none" size={24} color={ink}/>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={openKyc} style={[s.row,s.cta]}>
        <View style={s.fill}/>
        <Icon name="badge" color="white" size={23}/>
        <Text style={[s.bold,{color:'white',fontSize:15}]}>{action}</Text>
        <View style={[s.fill,{alignItems:'flex-end'}]}><Icon name="arrow_forward" color="white" size={21}/></View>
      </Pressable>
      <View style={{gap:8,paddingHorizontal:3,marginBottom:6}}>
        <View style={[s.row,{flexWrap:'wrap',justifyContent:'space-between'}]}>
          <Text style={s.caption}>Verification progress</Text>
          <Text style={s.link}>{progress + ' of 4 steps complete'}</Text>
        </View>
        <View style={[s.row,{gap:3}]}>
          {steps.map((_,i)=><View key={i} style={[s.fill,s.bar,{backgroundColor:i<progress?'#009E52':'#D8F2E4'}]}/>)}
        </View>
      </View>
      <View style={{gap:6}}>
        <View style={[s.box,s.row,{padding:5,paddingLeft:13}]}>
          <View style={s.dot}/>
          <Text style={[s.fill,s.bold]}>You're offline</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Go online" accessibilityHint={hint} onPress={openKyc} style={[s.row,s.lock]}>
            <Icon name="lock_outline" size={17} color={muted}/><Text style={s.grey}>Go online</Text>
          </Pressable>
        </View>
        <Text style={s.caption}>{hint}</Text>
      </View>
      <HomeDeliveryArtwork/>
      <Text style={[s.bold,{fontSize:15,marginTop:9}]}>Your vehicle</Text>
      <Pressable accessibilityRole="button" onPress={viewOnly ? openStatus : openKyc} style={[s.box,s.row,{minHeight:68,paddingHorizontal:10}]}>
        <VehicleAvatar vehicle={vehicle?.category ?? summary.selectedVehicleCategory ?? 'MINI_TRUCK'} size={54}/>
        <View style={[s.fill,{gap:4}]}>
          <Text style={s.bold}>{vehicle?.makeModel || vehicle?.registrationNumber || (vehicle?'Vehicle details':'No vehicle added')}</Text>
          <Text style={s.caption}>{vehicle ? vehicleStatus[vehicle.status] : profile ? 'Continue your verification' : 'Complete personal details first'}</Text>
        </View>
        <View style={[s.row,{gap:2}]}><Text style={[s.link,{fontSize:14}]}>{viewOnly?'View':'Set up'}</Text><Icon name="chevron_right" color={green} size={19}/></View>
      </Pressable>
      <View style={{flexDirection:'row',gap:10}}>
        <Pressable accessibilityRole="button" accessibilityLabel="Earnings details" style={[s.box,s.card]} onPress={openEarnings}>
          <Text style={s.label}>TODAY'S EARNINGS</Text>
          <Text style={s.value}>{fresh?'\u20b90':'\u2014'}</Text>
          <Text style={s.label}>{fresh?'0 trips':'Unavailable'}</Text>
          <Text style={[s.link,{marginTop:'auto'}]}>{'DETAILS \u2192'}</Text>
        </Pressable>
        <View style={[s.box,s.card]}>
          <Text style={s.label}>WALLET BALANCE</Text>
          <Text style={s.value}>{walletBalancePaise == null ? '\u2014' : '\u20b9'+(walletBalancePaise/100).toLocaleString('en-IN')}</Text>
          <View accessibilityState={{disabled:true}} style={[s.row,s.lock,{marginTop:'auto',alignSelf:'flex-start',minHeight:29}]}>
            <Icon name="lock_outline" color={muted} size={16}/><Text style={s.grey}>Recharge</Text>
          </View>
        </View>
      </View>
      <Pressable accessibilityRole="button" onPress={openHelp} style={[s.row,s.box,{minHeight:48,paddingHorizontal:13}]}>
        <Icon name="headset_mic" color={ink} size={20}/><Text style={[s.fill,s.bold]}>Help &amp; support</Text>
        <Icon name="chevron_right" color={muted} size={20}/>
      </Pressable>
    </>
  );
}

const s = StyleSheet.create({
  row:{flexDirection:'row',alignItems:'center',gap:9},
  fill:{flex:1},
  bell:{width:44,height:44,alignItems:'center',justifyContent:'center'},
  bold:{fontSize:14,fontWeight:'700',color:ink,flexShrink:1},
  caption:{fontSize:12,color:muted},
  cta:{backgroundColor:green,borderRadius:10,minHeight:45,paddingHorizontal:12},
  link:{fontSize:12,color:green,fontWeight:'600'},
  bar:{height:9,borderRadius:4},
  dot:{width:9,height:9,borderRadius:5,backgroundColor:'#A0A3A9'},
  box:{borderWidth:1,borderColor:'#DCE2ED',borderRadius:11},
  lock:{backgroundColor:'#EFF1F4',borderRadius:8,paddingHorizontal:10,minHeight:37,gap:5},
  grey:{color:muted,fontSize:13,fontWeight:'500'},
  card:{flex:1,minHeight:118,padding:12,gap:5},
  label:{fontSize:13,color:ink},
  value:{fontSize:21,color:ink,fontWeight:'500'},
});
