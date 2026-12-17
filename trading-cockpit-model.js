'use strict';
const {dualAnalysis,SYMBOLS}=require('./analysis-dual-model');
const {createEntryDecision}=require('./analysis-execution-contract');
const PineDirect=require('./pine-direct-entry');
const Chart=require('./indicator-chart-core');
const {history}=require('./indicator-chart-history');
// Read-only presentation metadata, independent from the entry decision.
function visibleChartPlan(view,symbol,now){
 const points=history.snapshot(String(view.timeframe),now,symbol).candles;
 const latest=points.filter(p=>Object.hasOwn(p,'chartOverlay')&&Number.isFinite(p.overlayObservedAt)&&now-p.overlayObservedAt>=-5000&&now-p.overlayObservedAt<=60000).sort((a,b)=>b.overlayObservedAt-a.overlayObservedAt)[0];
 const m=view.market,at=Number(m?.signalObservedAt)||0;
 const explicit=m?.setupMeta?.chartVisual?.zonePlan?.version==='ZC_CHART_ZONE_V1'&&now-at>=-5000&&now-at<=60000;
 if(!latest&&!explicit)return undefined;
 const overlay=Chart.chartOverlay(m,points,now);
 return {mode:overlay?.mode??'NONE',side:overlay?.side??null,levels:overlay?.plan??{},observedAt:Math.max(latest?.overlayObservedAt??0,explicit?at:0)};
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
module.exports={cockpit,entryDecision,createCockpitReader,visibleChartPlan};
