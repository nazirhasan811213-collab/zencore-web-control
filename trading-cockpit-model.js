'use strict';
const {dualAnalysis,SYMBOLS}=require('./analysis-dual-model');
const {createEntryDecision}=require('./analysis-execution-contract');
const PineDirect=require('./pine-direct-entry');
const Chart=require('./indicator-chart-core');
const {history}=require('./indicator-chart-history');
// Read-only presentation metadata, independent from the entry decision.
function visibleChartPlan(view,symbol,now){
 const snapshot=history.snapshot(String(view.timeframe),now,symbol);
 let state=snapshot.planState;
 const p=Chart.point(view.market);
 state=Chart.rememberPlan(state,p,now);
 const overlay=Chart.displayPlan(state,now);
 if(overlay)return {mode:overlay.retained?'RETAINED':overlay.mode,side:overlay.side,levels:overlay.plan,observedAt:overlay.observedAt};
 if(state)return {mode:'NONE',side:null,levels:{},observedAt:state.stateAt};
 return undefined;
}
// Confirmed, contiguous previous candles only; no future pivots or levels
// calculated from the current price. A three-bar boundary is a test convention.
function exitStructure(view,symbol,now){
 const m=view.market,tf=Number(view.timeframe),bar=m?.sourceBarTime??m?.time,period=tf*60000;
 if(![1,3].includes(tf)||!Number.isFinite(bar)||bar>now+5000)return null;
 const rows=require('./telegram-trade-guide').closedRows(history.snapshot(String(tf),now,symbol).candles,now,String(tf))
  .filter(c=>c.time<bar&&c.time+period<=bar&&c.observedAt<=(m.signalObservedAt??now)).slice(-3);
 if(rows.length!==3||rows.some((c,i)=>c.time!==bar-(3-i)*period))return null;
 return {bar,swingAt:rows.at(-1).time,low:Math.min(...rows.map(c=>c.low)),high:Math.max(...rows.map(c=>c.high))};
}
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
  view.chartPlan=visibleChartPlan(view,pair.symbol,now);
  view.exitStructure=exitStructure(view,pair.symbol,now);
  view.displayState=view.status!=='LIVE'?'WAITING':view.entryReady?'READY':normal?.state==='READY'?'WAIT_CONFIRMATION':normal?.state||'WATCH';
 }
 return {ok:true,serverTime:now,scalpingTimeframe:scalpingTf,pairs,liveFeeds:pairs.flatMap(p=>p.views).filter(v=>v.status==='LIVE').length,readySetups:pairs.flatMap(p=>p.views).filter(v=>v.entryReady).length};
}
// Shared, short-lived read-only result: avoids rebuilding four market analyses
// for each connected user every five seconds. Errors are never cached as success.
function createCockpitReader(fetchMarkets,scalpingTf,timeframes,clock=Date.now,ttl=2000){
 let cached=null,pending=null;
 return async function read(){
  if(cached&&clock()-cached.serverTime>=0&&clock()-cached.serverTime<ttl)return cached;
  if(!pending)pending=Promise.resolve().then(fetchMarkets).then(markets=>{
   cached=cockpit(markets,clock(),scalpingTf,timeframes);return cached;
  }).finally(()=>{pending=null;});
  return pending;
 };
}
module.exports={cockpit,entryDecision,createCockpitReader,visibleChartPlan,exitStructure};
