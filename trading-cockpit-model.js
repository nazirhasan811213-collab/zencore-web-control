'use strict';
const {dualAnalysis,SYMBOLS}=require('./analysis-dual-model');
const {createEntryDecision}=require('./analysis-execution-contract');
const PineDirect=require('./pine-direct-entry');
function annotateEntryViews(pair,now){
 for(const view of pair.views){
  const observed=Number(view.market?.signalObservedAt),normal=view.market?.strategyNormal;
  const expected=view.timeframe===1?['NORMAL_20261001_TF1_RIBBON_V1']:
   ['NORMAL_20261001_TF15_RIBBON_V1','NORMAL_20261001_TF15_V2','NORMAL_20261001_TF15_SEQ_ATR40_V4'];
  const market=view.market;
  const direct=market&&PineDirect.isEvent(market);
  const decision=direct||pair.symbol==='BTCUSD'?PineDirect.decision(market||{}):createEntryDecision(market||{});
  const tick=direct?decision?.snapshot?.solidEntryTick:null;
  const acceptedUntil=tick?.acceptUntil??tick?.expiresAt??decision?.snapshot?.solidSplit?.expiresAt??Infinity;
  view.entryReady=expected.includes(normal?.entrySopVersion)&&view.status==='LIVE'&&Number.isFinite(observed)&&observed<=now+5000&&now-observed<=30000&&now<acceptedUntil&&!!decision;
  if(view.entryReady&&Number.isFinite(acceptedUntil))view.entryReadyUntil=acceptedUntil;
  if(view.entryReady&&direct){
   const {entry,sl,tp1,tp2,tp3,side}=decision.snapshot;
   view.scannerPlan={entry,sl,tp1,tp2,tp3,side};
  }
  view.displayState=view.status!=='LIVE'?'WAITING':view.entryReady?'READY':normal?.state==='READY'?'WAIT_CONFIRMATION':normal?.state||'WATCH';
 }
 return pair;
}
function cockpit(markets,now=Date.now()){
 const pairs=SYMBOLS.map(symbol=>annotateEntryViews(dualAnalysis(markets,symbol,now),now));
 return {ok:true,serverTime:now,pairs,liveFeeds:pairs.flatMap(p=>p.views).filter(v=>v.status==='LIVE').length,readySetups:pairs.flatMap(p=>p.views).filter(v=>v.entryReady).length};
}
module.exports={cockpit,annotateEntryViews};

