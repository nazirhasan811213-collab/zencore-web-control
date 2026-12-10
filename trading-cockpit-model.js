'use strict';
const {dualAnalysis,SYMBOLS}=require('./analysis-dual-model');
const {createEntryDecision}=require('./analysis-execution-contract');
const PineDirect=require('./pine-direct-entry');
function entryDecision(view,now){
 const observed=Number(view.market?.signalObservedAt),normal=view.market?.strategyNormal;
 const expected=view.timeframe!==15?['NORMAL_20261001_TF'+view.timeframe+'_RIBBON_V1']:
  ['NORMAL_20261001_TF15_RIBBON_V1','NORMAL_20261001_TF15_V2','NORMAL_20261001_TF15_SEQ_ATR40_V4'];
 if(!expected.includes(normal?.entrySopVersion)||view.status!=='LIVE'||
  !Number.isFinite(observed)||observed>now+5000||now-observed>30000)return null;
 return PineDirect.isEvent(view.market)||view.market.symbol==='BTCUSD'
  ?PineDirect.decision(view.market):createEntryDecision(view.market);
}
function cockpit(markets,now=Date.now(),scalpingTf=1,timeframes=[scalpingTf,15]){
 const pairs=SYMBOLS.map(symbol=>dualAnalysis(markets,symbol,now,scalpingTf,timeframes));
 for(const pair of pairs)for(const view of pair.views){
  const normal=view.market?.strategyNormal;
  view.entryReady=!!entryDecision(view,now);
  view.displayState=view.status!=='LIVE'?'WAITING':view.entryReady?'READY':normal?.state==='READY'?'WAIT_CONFIRMATION':normal?.state||'WATCH';
 }
 return {ok:true,serverTime:now,scalpingTimeframe:scalpingTf,pairs,liveFeeds:pairs.flatMap(p=>p.views).filter(v=>v.status==='LIVE').length,readySetups:pairs.flatMap(p=>p.views).filter(v=>v.entryReady).length};
}
module.exports={cockpit,entryDecision};

