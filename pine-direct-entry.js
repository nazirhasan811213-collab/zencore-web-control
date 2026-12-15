'use strict';
// Pine owns signal qualification. Transport only verifies event identity and plan shape.
const {BTC_ATR_LOCK,btcPlanPass,fixedLockForRisk,isFixedLock,fixedPlanPass,fixedLockAllowsTimeframe,FIVE_TARGETS_V5_LOCK,TF3_FIXED_LOCK,SOLID_RETEST_LOCK,SOLID_SPLIT_LOCK}=require('./tf2-ribbon-scalping');
const V71=require('./entry-v71-guard');
const SOLID_SPLIT='TF1_SOLID_SPLIT_V1';
const SPLIT_CONFIRM_GRACE=15000;
const SOLID_TICK_WINDOW_MS=10000;
const SOLID_CONDITION_TRIGGER='NATIVE_SOLID_CONDITION_V1';
const SOLID_SOP_ENTRY_TRIGGER='NATIVE_SOLID_SOP_ENTRY_V1';
const SOLID_ORIGINAL_ENTRY_TRIGGER='NATIVE_SOLID_ORIGINAL_ENTRY_V1';
const usesTickQuote=trigger=>trigger===SOLID_SOP_ENTRY_TRIGGER||trigger===SOLID_ORIGINAL_ENTRY_TRIGGER;
const POLICY='PINE_DIRECT_FILL_GAP4_V1';
const NO_DEADLINE=253402300799000; // finite compatibility timestamp; no trading TTL
function isEvent(m={}) {
 const meta=m?.setupMeta||{};
 return /^[A-Z0-9][A-Z0-9._#&+!-]{0,31}$/.test(m?.symbol || '')&&['1','3','15'].includes(String(m.timeframe))&&(String(m.timeframe)!=='3'||meta.entryRuleVersion==='TF1_SOLID_RIBBON_V1')&&
  m.feedChannel==='EXECUTION'&&m.feedUpdateVersion==='SPLIT_CHANNEL_BOOTSTRAP_V2'&&
  (m.entryEvent===true||meta.solidSplit!=null||meta.solidEntryTick!=null)&&meta.entryPolicyVersion==='PINE_NATIVE_SOLID_ENTRY_V7';
}
function isCommand(c={}){return c.type==='PLACE_SETUP'&&c.payload?.analysisSnapshot?.executionPolicy===POLICY;}
function hemaAligned(m,side){
 const h=m.hemaConfirmation?.tf1||{},fast=m.hema20??m.hemaFast??h.fast,slow=m.hema40??m.hemaSlow??h.slow;
 return [fast,slow].every(v=>Number.isFinite(v)&&v>0)&&(side==='BUY'?fast>slow:side==='SELL'?fast<slow:false);
}
function splitDecision(m) {
 const meta=m.setupMeta, stage=meta.solidSplit, at=m.signalObservedAt;
 const {phase,bar,side,entry}=stage||{};
 const sign=side==='BUY'?1:side==='SELL'?-1:0;
 if(m.symbol!=='XAUUSD'||String(m.timeframe)!=='1'||!sign||
    !Number.isSafeInteger(bar)||bar<=0||bar%60000!==0||bar!==m.time||
    !Number.isFinite(at)||!Number.isFinite(entry)||entry<=8||!Number.isFinite(m.close)||
    !['EARLY','CONFIRM','ABORT'].includes(phase))return null;
 if(phase!=='ABORT'&&(!hemaAligned(m,side)||sign*(m.close-entry)<=0))return null;
 const closeAt=bar+60000;
 if(phase==='EARLY'?(m.confirmed!==false||at<bar||at>=closeAt):
    (m.confirmed!==true||at<closeAt||at>=closeAt+SPLIT_CONFIRM_GRACE))return null;
 if(phase==='CONFIRM'&&(meta.nativeSolid?.pulse!==true||meta.nativeSolid.barTime!==bar||
    meta.solidSide!==side||meta.sourceEntry!==entry||!Number.isFinite(m.open)||sign*(m.close-m.open)<=0))return null;
 const expiresAt=phase==='EARLY'?closeAt:closeAt+SPLIT_CONFIRM_GRACE;
 const setupKey=['TF1','XAUUSD',side,bar].join('|');
 const snapshot={
  contractVersion:'ZENCORE_ANALYSIS_EXECUTION_V1',decision:'ENTRY_AUTHORIZED',decisionOwner:'ZENCORE_ANALYSIS',
  strategy:'NORMAL_3M_SOP_V32',schemaVersion:'32.3-EXIT-STEPLOCK',symbol:'XAUUSD',side,entry,
  sl:entry-sign*3,tp1:entry+sign*1.5,tp2:entry+sign*3,tp3:entry+sign*4.5,
  executionPolicy:POLICY,maxEntryGap:4,executionTimeframe:'1',entryAnchor:'MT5_FILL_PLAN_V1',
  analysisSopVersion:'NORMAL_20261001_TF1_RIBBON_V1',entryPolicyVersion:'PINE_3TRIGGERS_3OF4_CHOP50_V3',
  qualificationPolicyVersion:meta.entryPolicyVersion,exitLockVersion:SOLID_SPLIT_LOCK,
  setupKey,signalObservedAt:at,sourceReceivedAt:m.receivedAt,entryAuthorizedAt:at,qualifiedAt:at,cycleKind:'INITIAL',
  solidSplit:{version:SOLID_SPLIT,phase,bar,expiresAt},confirmationEvidence:{owner:'PINE',executionPolicy:POLICY,phase}
 };
 return {signalKey:[SOLID_SPLIT,setupKey,phase].join('|'),snapshot};
}
function solidTickTriggerPass(m, tick, sign, entry) {
 const {nativeSolid,sourceEntry}=m.setupMeta;
 if(![m.close,sourceEntry].every(Number.isFinite)||sourceEntry<=0||sign*(m.close-sourceEntry)<=0)return false;
 if(usesTickQuote(tick.trigger)?entry!==m.close:entry!==sourceEntry)return false;
 if(tick.trigger===SOLID_CONDITION_TRIGGER||usesTickQuote(tick.trigger)){
  const {basis,rsi}=nativeSolid;
  return [basis,rsi,m.waveTrend1,m.waveTrend2].every(Number.isFinite)&&
   sign*(m.close-basis)>0&&sign*(m.waveTrend1-m.waveTrend2)>0&&
   (sign>0?rsi<75:rsi>25);
 }
 return tick.trigger==null&&Number.isFinite(tick.previousPrice)&&sign*(tick.previousPrice-entry)<=0;
}
function decision(m={}) {
 if(!isEvent(m))return null;
 if(V71.applies(m)&&!V71.check(m).ok)return null;
 if(m.setupMeta.solidSplit!=null)return m.setupMeta.solidEntryTick==null?splitDecision(m):null;
 const meta=m.setupMeta,tf=String(m.timeframe),side=meta.solidSide,sign=side==='BUY'?1:side==='SELL'?-1:0;
 const p={entry:m.normal3Entry,sl:m.initialSl,tp1:m.tp1,tp2:m.tp2,tp3:m.tp3};
 const fixedLock=fixedLockForRisk(meta.riskPlanVersion);
 const tick=meta.solidEntryTick;
 const btcVersions=[meta.riskPlanVersion,meta.exitLockVersion];
 // An older BTC draft must never fall through to legacy market execution.
 if(btcVersions.some(v=>v==='BTC_ATR8_STEPLOCK_V1'||v==='BTC_ATR14_STEPLOCK_V1'))return null;
 const btcPolicy=btcVersions.includes(BTC_ATR_LOCK);
 const btcPlan=btcPolicy&&m.symbol==='BTCUSD'&&['1','3'].includes(tf)&&meta.riskPlanVersion===BTC_ATR_LOCK&&meta.exitLockVersion===BTC_ATR_LOCK&&btcPlanPass(side,p,meta,tf);
 if(btcPolicy&&!btcPlan)return null;
 if(tf==='3'&&meta.cycleKind==='FOLLOWUP'&&!require('./tf2-bar-close').confirmed(m))return null;
 if(tick!=null&&(
   (!btcPlan&&m.symbol!=='XAUUSD')||!['1','3'].includes(tf)||(btcPlan&&tick.trigger!==SOLID_ORIGINAL_ENTRY_TRIGGER)||(tf==='3'&&tick.trigger!==SOLID_ORIGINAL_ENTRY_TRIGGER)||meta.cycleKind!=='INITIAL'||meta.nativeSolid?.pulse!==true||
   meta.nativeSolid.barTime!==m.time||
   !Number.isSafeInteger(tick.setupAt)||tick.setupAt<=0||tick.setupAt>m.time||
   !Number.isSafeInteger(m.time)||m.time<=0||m.entryAuthorizedAt<m.time||
   m.entryAuthorizedAt>m.time+Number(tf)*60000+5000||!solidTickTriggerPass(m,tick,sign,p.entry)||
   (!btcPlan&&![FIVE_TARGETS_V5_LOCK,TF3_FIXED_LOCK].includes(fixedLock))
 ))return null;
 if((fixedLock||isFixedLock(meta.exitLockVersion))&&(m.symbol!=='XAUUSD'||!fixedLockAllowsTimeframe(fixedLock,tf)||meta.exitLockVersion!==fixedLock||!fixedPlanPass(side,p,fixedLock)))return null;
 if(fixedLock===SOLID_RETEST_LOCK&&(!m.confirmed||p.entry!==meta.sourceEntry||
  !Number.isFinite(m.low)||!Number.isFinite(m.high)||m.low>p.entry||m.high<p.entry||
  !Number.isFinite(meta.solidRetestSopClose)||meta.solidRetestSopClose<=0||
  !Number.isFinite(m.time)||m.time<meta.solidRetestSopClose||meta.completedAt<=meta.solidRetestSopClose))return null;
 if(['1','3'].includes(tf)&&tick?.trigger!==SOLID_ORIGINAL_ENTRY_TRIGGER&&!hemaAligned(m,side))return null;
 if(!sign||!m.setupKey||![meta.completedAt,m.entryAuthorizedAt,m.signalObservedAt].every(x=>Number.isFinite(x)&&x>0)||
  m.entryAuthorizedAt!==meta.completedAt||m.entryAuthorizedAt>m.signalObservedAt||
  !Object.values(p).every(x=>Number.isFinite(x)&&x>0)||sign*(p.entry-p.sl)<=0||
  sign*(p.tp1-p.entry)<=0||sign*(p.tp2-p.tp1)<=0||sign*(p.tp3-p.tp2)<=0)return null;
 const snapshot={contractVersion:'ZENCORE_ANALYSIS_EXECUTION_V1',decision:'ENTRY_AUTHORIZED',decisionOwner:'ZENCORE_ANALYSIS',
  strategy:'NORMAL_3M_SOP_V32',schemaVersion:'32.3-EXIT-STEPLOCK',symbol:m.symbol,side,...p,
  executionPolicy:POLICY,maxEntryGap:4,executionTimeframe:tf,entryAnchor:'MT5_FILL_PLAN_V1',
  analysisSopVersion:`NORMAL_20261001_TF${tf}_RIBBON_V1`,entryPolicyVersion:'PINE_3TRIGGERS_3OF4_CHOP50_V3',
  qualificationPolicyVersion:meta.entryPolicyVersion,exitLockVersion:btcPlan?BTC_ATR_LOCK:m.symbol!=='XAUUSD'?'MT5_FILL_STEPLOCK':tf==='15'?'PINE_STEPLOCK_BE_TF15_V1':(fixedLock||'PINE_STEPLOCK_150_TP3_PLUS3_V1'),
  setupKey:m.setupKey,signalObservedAt:m.signalObservedAt,sourceReceivedAt:m.receivedAt,
  entryAuthorizedAt:m.entryAuthorizedAt,qualifiedAt:meta.completedAt,cycleKind:meta.cycleKind,
  confirmationEvidence:{owner:'PINE',executionPolicy:POLICY,...(btcPlan?{atrPeriod:meta.atrPeriod,riskAtrReference:meta.riskAtrReference,riskTick:meta.riskTick}:{})}};
 if(V71.revision(m))snapshot.confirmedEntryPolicy=V71.policyFor(m);
 if(tick!=null){
  const acceptUntil=m.entryAuthorizedAt+SOLID_TICK_WINDOW_MS;
  snapshot.solidEntryTick=usesTickQuote(tick.trigger)
   ? {setupAt:tick.setupAt,acceptUntil,expiresAt:NO_DEADLINE}
   : {setupAt:tick.setupAt,expiresAt:acceptUntil};
 }
 const identity=tick!=null?['SOLID_PRICE_CROSS',tick.setupAt]:[m.setupKey,meta.completedAt];
 return {signalKey:[POLICY,tf,m.symbol,side,...identity].join('|'),snapshot};
}
module.exports={BTC_ATR_LOCK,SOLID_SPLIT,SOLID_ORIGINAL_ENTRY_TRIGGER,POLICY,NO_DEADLINE,isEvent,isCommand,decision,hemaAligned};
