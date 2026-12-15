'use strict';
const VERSION='ZENCORE_V71_CONFIRMED_ENTRY_V1';
const TF1_VERSION='ZENCORE_V71_HEMA3_LIVE_ENTRY_V1';
const policyFor=m=>String(m?.timeframe)==='1'?TF1_VERSION:VERSION;
const finite=Number.isFinite;
const frames=new Set(['1','3']);
const targeted=m=>frames.has(String(m?.timeframe))&&['XAUUSD','BTCUSD'].includes(m?.symbol);
const revision=m=>m?.setupMeta?.scriptRevision===(String(m?.timeframe)==='1'?'TF1-NATIVE-SOLID-V7.1-HEMA3-LIVE':'TF3-NATIVE-SOLID-V7.1-RESTORE-CLOSE');
const prevRestore=m=>String(m?.timeframe)==='1'&&['TF1-NATIVE-SOLID-V7.1-RESTORE-CLOSE','TF1-NATIVE-SOLID-V7.1-HEMA3-CLOSE'].includes(m?.setupMeta?.scriptRevision);
const enabled=()=>process.env.ZENCORE_REQUIRE_V71_ENTRY==='1';
const applies=m=>targeted(m)&&(revision(m)||prevRestore(m)||enabled());
function check(m,at=m?.receivedAt??m?.signalObservedAt){
 const meta=m?.setupMeta||{},side=meta.solidSide,sign=side==='BUY'?1:side==='SELL'?-1:0,initial=meta.cycleKind==='INITIAL';
 const h=m?.hema20??m?.hemaConfirmation?.tf1?.fast,s=m?.hema40??m?.hemaConfirmation?.tf1?.slow;
 const e=meta.nativeSolid||{},r=meta.reentryContext||{},closeAt=meta.decisionBarCloseAt,period=Number(m?.timeframe)*60000;
 const authorized=m?.entryAuthorizedAt,observed=m?.signalObservedAt,htf=meta.hemaTf3Entry||{};
 const gates={
  revision:targeted(m)&&revision(m),
  event:m?.feedChannel==='EXECUTION'&&m.feedUpdateVersion==='SPLIT_CHANNEL_BOOTSTRAP_V2'&&m.entryEvent===true&&meta.solidEntryTick==null&&meta.solidSplit==null&&meta.entryPolicyVersion==='PINE_NATIVE_SOLID_ENTRY_V7',
  solid:meta.solidHoldActive===true&&meta.solidEligible===true&&m?.normal3Solid===true&&m.normal3Side===side&&meta.solidClosedAt==null,
  confirmed:m?.confirmed===true&&meta.decisionTimingVersion==='TF1_BAR_CLOSE_V1'&&[m.time,closeAt,observed,authorized,at].every(finite)&&closeAt===m.time+period&&authorized>=closeAt-1000&&authorized<=observed&&observed<=closeAt+60000&&observed<=at+5000&&at-authorized<60000&&meta.completedAt===authorized,
  candle:!!sign&&[m?.open,m?.close].every(finite)&&sign*(m.close-m.open)>0,
  hema:!!sign&&[h,s].every(v=>finite(v)&&v>0)&&sign*(h-s)>0,
  hemaTf3:String(m?.timeframe)!=='1'||htf.version==='HEMA3_LIVE_V1'&&[htf.fast,htf.slow,htf.barOpenAt,htf.barEndAt,htf.sampleAt,closeAt].every(finite)&&htf.fast>0&&htf.slow>0&&htf.sampleAt===closeAt&&htf.barOpenAt<=m.time&&htf.barEndAt>=closeAt&&htf.barEndAt-htf.barOpenAt>0&&htf.barEndAt-htf.barOpenAt<=180000&&sign*(htf.fast-htf.slow)>0,
  wt:!!sign&&[m?.waveTrend1,m?.waveTrend2].every(finite)&&sign*(m.waveTrend1-m.waveTrend2)>0,
  source:!!sign&&[m?.close,meta.sourceEntry,m?.normal3Entry].every(v=>finite(v)&&v>0)&&sign*(m.close-meta.sourceEntry)>0&&Math.abs(m.normal3Entry-m.close)<1e-7,
  initial:!initial||e.pulse===true&&e.barTime===m.time&&e.version==='NATIVE_SOLID_LABEL_V1'&&[e.basis,e.rsi].every(finite)&&sign*(m.close-e.basis)>0&&e.rsi>=0&&e.rsi<=100&&(sign>0?e.rsi<75:e.rsi>25),
  followup:initial||meta.cycleKind==='FOLLOWUP'&&r.version==='CLOSED_PAUSE_RESUME_V2'&&r.confirmed===true&&r.requiresMt5Flat===true&&[r.virtualClosedAt,r.restAt,r.previousHigh,r.previousLow,r.closedAt].every(finite)&&r.virtualClosedAt<r.restAt&&r.restAt<r.closedAt&&r.closedAt===closeAt&&(sign>0?m.close>r.previousHigh:m.close<r.previousLow)
 };
 const failed=Object.keys(gates).filter(k=>!gates[k]);return {ok:failed.length===0,failed,version:policyFor(m)};
}
module.exports={VERSION,TF1_VERSION,policyFor,targeted,revision,enabled,applies,check};
