'use strict';
const PineDirect=require('./pine-direct-entry');
const {yellowExitSide}=require('./native-chart-exit');
const {createCoalescingDispatcher}=require('./coalescing-dispatcher');
const {createEntryDecision,entryConfirmationsPass,createManagementDecision}=require('./analysis-execution-contract');
// A webhook event already contains the analyzed market: no local HTTP reread.
// Only matching current dashboard confirmations may preserve a queued trigger.
function createRealtimeDispatcher({dispatch,fetchMarkets,onError=()=>{}}){
 const pending=new Map(),latest=new Map(),directPending=new Map(),closePending=new Map();
 // Ribbon Dashboard is display-only for BOTH TFs. Only EXECUTION can replace order authority.
 const tf1Ribbon=m=>(['1','15'].includes(String(m?.timeframe))||m?.strategyNormal?.sop?.nativeM3===true)&&m?.strategyNormal?.entrySopVersion===`NORMAL_20261001_TF${m.timeframe}_RIBBON_V1`;
 const executionInput=m=>!tf1Ribbon(m)||m.feedChannel==='EXECUTION';
 const key=m=>String(m?.symbol||'')+'|'+String(m?.timeframe||'');
 const tick=createCoalescingDispatcher(async()=>{
  let markets;
  if(pending.size){markets=[...pending.values()];pending.clear();}
  else {
   markets=await fetchMarkets();
   // Events received during a fallback fetch take priority over that fetched copy.
   if(pending.size){markets=[...pending.values()];pending.clear();}
  }
  // Protect open positions first, then durable authorized entry events before routine snapshots.
  // Preserve a single serialized dispatcher so account-level dedupe and close ordering stay intact.
  const urgentCloses=[...closePending.values()], urgentEntries=[...directPending.values()];
  closePending.clear();directPending.clear();
  markets=[...urgentCloses,...urgentEntries,...(markets||[])];
  if(markets)markets=markets.filter(executionInput);
  if(markets)for(const m of markets){const k=key(m),old=latest.get(k);if(!old||Number(m.signalObservedAt||m.receivedAt)>=Number(old.signalObservedAt||old.receivedAt))latest.set(k,m);}
  await dispatch(markets,m=>PineDirect.isEvent(m) || latest.get(key(m))===m || sameConfirmation(m,latest.get(key(m))));
 },onError);
 function sameConfirmation(entry,current){return current?.feedChannel==='DASHBOARD'&&entryConfirmationsPass(current)&&
  current.strategyNormal?.side===entry.strategyNormal?.side&&current.setupKey===entry.setupKey;}
 function onMarket(m){
  if(!executionInput(m))return;
  if(!m||(!PineDirect.isEvent(m)&&!['XAUUSD','EURUSD','GBPUSD','USDJPY','USDCAD','USDCHF','EURJPY','GBPJPY','EURGBP','BTCUSD'].includes(m.symbol))||!['1','3','15'].includes(String(m.timeframe)))return;
  // A confirmed close is an event. A later HOLD snapshot cannot supersede it.
  if(!m.setupMeta?.solidSplit&&m.feedChannel==='EXECUTION'&&m.confirmed===true&&(m.nativeChartExitAll===true||yellowExitSide(m))){
   closePending.set([key(m),m.sourceBarTime??m.time??m.signalObservedAt,m.setupKey].join('|'),m);
   return tick();
  }
  const direct=PineDirect.decision(m);
  if(direct){directPending.set(direct.signalKey,m);const k=key(m),old=latest.get(k);if(!old||m.signalObservedAt>=old.signalObservedAt)latest.set(k,m);return tick();}
  const k=key(m),previous=pending.get(k),old=latest.get(k);
  if(old&&Number(m.signalObservedAt||m.receivedAt)<Number(old.signalObservedAt||old.receivedAt)){
   // Independent TradingView alerts can arrive in reverse channel order.
   // Only a fresh authorized execution with still-matching current confirmations survives.
   const matchingExit=!!createManagementDecision(m)&&m.setupKey&&m.setupKey===old.setupKey&&m.strategyNormal?.side===old.strategyNormal?.side;
   if(!['1','3','15'].includes(String(m.timeframe))||m.feedChannel!=='EXECUTION'||(!matchingExit&&(!createEntryDecision(m)||!sameConfirmation(m,old))))return;
  }else latest.set(k,m);
  // Keep a fresh execution event through matching dashboard confirmations only.
  // Changed direction, setup or failed confirmations revoke every pending entry.
  if(!previous||!createEntryDecision(previous)||!sameConfirmation(previous,m))pending.set(k,m);
  // Start immediately; coalescer serializes order creation and reruns pending work.
  return tick();
 }
 return {tick,onMarket,getLatestMarket:(symbol,tf)=>latest.get(String(symbol)+'|'+String(tf))};
}
module.exports={createRealtimeDispatcher};

