'use strict';
const RULE='TF1_3GREEN_TP1_HEMAGAP_V1';
const SEPT='TF1_SEP24_4GREEN_HEMA5_V1';
const CURRENT='TF1_CURRENT_SOLID_3GREEN_HEMA_PRICE_V1';
// Bounded, account-free ingress evidence. Never retain the raw webhook body.
function createFeedMetadataDiagnostics({now=Date.now}={}){
 const channels=new Map();
 function record(batch,acceptedSymbols=[]){
  const tf=String(batch?.timeframe),channel=batch?.feedChannel;
  if(!['1','3','15'].includes(tf)||!['DASHBOARD','EXECUTION'].includes(channel)||
   batch?.feedVersion!==`TF${tf}_REALTIME_V1`||!Array.isArray(batch?.markets))return;
  const row=batch.markets.find(r=>Array.isArray(r)&&r[0]==='XAUUSD');
  if(!row)return;
  const meta=row[66],key=`TF${tf}_${channel}`,previous=channels.get(key);
  const current=[CURRENT,SEPT].includes(meta?.entryRuleVersion)&&meta?.currentSolidOnly===true;
  const solid80=['TF1_SOLID_RIBBON_V1','TF3_SOLID_RIBBON_V1','TF15_SOLID_RIBBON_V1','TF1_SOLID_80PCT_LIVE_V2','TF1_SOLID_HOLD_SCALP_CAP_V5','TF1_SOLID_HOLD_SCALP_CAP_V4','TF1_SOLID_80PCT_SCALP_CAP_V3'].includes(meta?.entryRuleVersion);
  const revised=current||solid80||meta?.entryRuleVersion===RULE&&meta?.pendingEntryReturn===true;
  const observedAt=now(),emittedAt=Number(batch.emittedAt);
  const sample={receivedAt:observedAt,emittedAt:Number.isFinite(emittedAt)?emittedAt:null,
   transportLagMs:Number.isFinite(emittedAt)?observedAt-emittedAt:null,rowLength:row.length,
   scriptRevision:typeof meta?.scriptRevision==='string'?meta.scriptRevision.slice(0,64):null,entryPolicyVersion:typeof meta?.entryPolicyVersion==='string'?meta.entryPolicyVersion.slice(0,64):null,planMode:['Fixed R:R','Fibonacci','Fixed Distance'].includes(meta?.planMode)?meta.planMode:null,rule:solid80?meta.entryRuleVersion:current?meta.entryRuleVersion:meta?.entryRuleVersion===RULE?RULE:null,currentSolidOnly:current,pendingEntryReturn:meta?.pendingEntryReturn===true,
   hemaRequiredTimeframes:Array.isArray(meta?.hemaRequiredTfs)&&meta.hemaRequiredTfs.length===1&&[2,5].includes(meta.hemaRequiredTfs[0])?[String(meta.hemaRequiredTfs[0])]:null,
   hasEntryMetadata:!!meta&&typeof meta==='object'&&!Array.isArray(meta),
   hasLiveHema:(tf==='15'?['HEMA15_LIVE_V1','HEMA1530_V1'].includes(row[65]?.version):(tf==='3'?row[65]?.version==='HEMA3_LIVE_V1':['HEMA1_LIVE_V1','HEMA13_LIVE_V1'].includes(row[65]?.version))),
   lifecycleVersion:['PULLBACK_REQUALIFY_V1','CLOSED_PAUSE_RESUME_V2'].includes(meta?.lifecycleVersion)?meta.lifecycleVersion:null,cycleKind:['INITIAL','FOLLOWUP'].includes(meta?.cycleKind)?meta.cycleKind:null,
   entryDeliveryVersion:meta?.entryDeliveryVersion==='FIXED_EVENT_RETRY_V1'?meta.entryDeliveryVersion:null,
   solidHoldActive:meta?.solidHoldActive===true,
   solidStateReason:['NO_NATIVE_SOLID','HOLDING_NATIVE_SOLID','NATIVE_CLOSE_ALL','OPPOSITE_RIBBON'].includes(meta?.solidStateReason)?meta.solidStateReason:null,
   solidTriggeredAt:Number.isFinite(meta?.solidTriggeredAt)?meta.solidTriggeredAt:null,
   solidClosedAt:Number.isFinite(meta?.solidClosedAt)?meta.solidClosedAt:null,
   completedAt:Number.isFinite(meta?.completedAt)?meta.completedAt:null,
   entryAuthorizedAt:Number.isFinite(meta?.entryAuthorizedAt)?meta.entryAuthorizedAt:null,
   entryAttempt:Number.isInteger(meta?.entryAttempt)&&meta.entryAttempt>=1&&meta.entryAttempt<=3?meta.entryAttempt:null,
   entryEvent:meta?.entryEvent===true,accepted:acceptedSymbols.includes('XAUUSD')};
  channels.set(key,{timeframe:tf,channel,count:(previous?.count||0)+1,
   revisedCount:(previous?.revisedCount||0)+(revised?1:0),
   unversionedCount:(previous?.unversionedCount||0)+(revised?0:1),latest:sample,
   lastRevised:revised?sample:previous?.lastRevised||null,
   lastAccepted:sample.accepted?sample:previous?.lastAccepted||null});
 }
 function snapshot(){return {version:'INGRESS_METADATA_V1',sinceProcessStart:true,channels:[...channels.values()].map(d=>({...d,latest:{...d.latest},lastRevised:d.lastRevised?{...d.lastRevised}:null,lastAccepted:d.lastAccepted?{...d.lastAccepted}:null}))};}
 function observedGoldFeed(legacy){
  const accepted=[...channels.values()].filter(d=>d.lastAccepted)
   .sort((a,b)=>b.lastAccepted.receivedAt-a.lastAccepted.receivedAt);
  const tf=process.env.ZENCORE_SCALPING_TIMEFRAME==='3'?'3':'1';
  const latest=accepted.find(d=>d.timeframe===tf&&d.channel==='EXECUTION')||
   accepted.find(d=>d.timeframe===tf)||accepted[0];
  const sample=latest?.lastAccepted;
  if(sample)return {timeframe:latest.timeframe,channel:latest.channel,rule:sample.rule,
   scriptRevision:sample.scriptRevision,receivedAt:sample.receivedAt};
  return {timeframe:legacy?.timeframe||null,channel:legacy?.feedChannel||null,
   rule:legacy?.setupMeta?.entryRuleVersion||null,scriptRevision:legacy?.setupMeta?.scriptRevision||null,
   receivedAt:legacy?.receivedAt||null};
 }
 return {record,snapshot,observedGoldFeed};
}
module.exports={createFeedMetadataDiagnostics};

