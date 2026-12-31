'use strict';
const {dualAnalysis}=require('./analysis-dual-model');
const MarketRetention=require('./market-retention');

// Subscribers often receive the same Pine snapshot in the same event-loop turn.
const framesByBus=new WeakMap();
const validTime=(m,now)=>[m.signalObservedAt??m.receivedAt,m.receivedAt].every(at=>Number.isFinite(Number(at))&&Number(at)>0&&Number(at)<=now+5000);
function chartSnapshot(symbol,markets,timeframes,now=Date.now()){
 const views=timeframes.flatMap(timeframe=>{
  const market=markets.filter(m=>m.symbol===symbol&&validTime(m,now)&&Number(m.timeframe)===timeframe&&
   (timeframe!==3||m.strategyNormal?.sop?.nativeM3===true))
   .sort((a,b)=>(b.signalObservedAt||b.receivedAt)-(a.signalObservedAt||a.receivedAt)||b.receivedAt-a.receivedAt)[0];
  return market?[{timeframe:market.timeframe,status:now-Number(market.receivedAt)<=60000?'LIVE':'STALE',market}]:[];
 });
 return {ok:true,symbol,views};
}
function signalSnapshot(symbol,markets,timeframes,now=Date.now()){
 const {entryDecision}=require('./trading-cockpit-model');
 const eligible=markets.filter(m=>m.feedChannel!=='DASHBOARD');
 const {views}=chartSnapshot(symbol,eligible,timeframes,now);
 const signals=views.flatMap(view=>{
  const market=view.market,receivedAt=Number(market.receivedAt),observedAt=Number(market.signalObservedAt);
  if(!Number.isFinite(receivedAt)||receivedAt>now+5000||now-receivedAt>30000)return [];
  const decision=entryDecision({...view,timeframe:Number(view.timeframe)},now);
  if(!decision)return [];
  const {side,entry,sl,tp1,entryAuthorizedAt}=decision.snapshot;
  const issuedAt=Number.isFinite(entryAuthorizedAt)?entryAuthorizedAt:observedAt;
  const expiresAt=Math.min(observedAt+30000,issuedAt+30000);
  if(expiresAt<=now||!['BUY','SELL'].includes(side)||![entry,sl,tp1].every(value=>Number.isFinite(value)&&value>0))return [];
  return [{symbol,timeframe:Number(view.timeframe),side,entry,sl,tp1,issuedAt,expiresAt}];
 });
 return {ok:true,symbol,signals};
}
const confirmed=m=>m.confirmed!==false&&(m.confirmed===true||m.feedMode==='BAR-CLOSE');
function liveSnapshot(symbol,markets,timeframes,now=Date.now()){
 const latest=chartSnapshot(symbol,markets,timeframes,now);
 const exact=chartSnapshot(symbol,markets.filter(m=>m.setupMeta?.chartVisual?.zonePlan?.version==='ZC_CHART_ZONE_V1'),timeframes,now);
 return {...latest,chartViews:exact.views.filter(v=>!latest.views.some(item=>item.market===v.market)),
  confirmedViews:chartSnapshot(symbol,markets.filter(confirmed),timeframes,now).views,
  signals:signalSnapshot(symbol,markets,timeframes,now).signals};
}
function marketFrame(bus,symbol,scalpingTf,timeframes,markets,now,live,chartOnly,signalOnly){
 let frames=framesByBus.get(bus);
 if(!frames){
  frames=new Map();
  framesByBus.set(bus,frames);
  setImmediate(()=>framesByBus.delete(bus));
 }
 const key=JSON.stringify([symbol,scalpingTf,timeframes,live,chartOnly,signalOnly]);
 const cached=frames.get(key);
 if(cached?.now===now&&markets.length===cached.markets.length&&markets.every((market,index)=>market===cached.markets[index]))
  return cached.frame;
 const data=live?liveSnapshot(symbol,markets,timeframes,now()):
  signalOnly?signalSnapshot(symbol,markets,timeframes,now()):chartOnly?chartSnapshot(symbol,markets,timeframes,now()):
  dualAnalysis(markets,symbol,now(),scalpingTf,timeframes);
 const frame='event: timeframes\ndata: '+JSON.stringify(data)+'\n\n';
 frames.set(key,{markets,now,frame});
 return frame;
}
// Market events push directly to connected analysis clients. Keepalive comments
// never refresh observedAt or make an old chart snapshot appear live.
function openAnalysisStream({req,res,symbol,bus,fetchMarkets,now=Date.now,scalpingTf=1,timeframes=[scalpingTf,15],live=false,chartOnly=false,signalOnly=false,fetchChartQuote}){
 const markets=new Map();let closed=false,pending=null,dirty=false,blocked=false,pendingQuote=null;
 const streamQuotes=live&&typeof fetchChartQuote==='function';
 const accepts=m=>{
  const tf=String(m?.timeframe);
  return m?.symbol===symbol&&(!live||validTime(m,now()))&&(!signalOnly||m.feedChannel!=='DASHBOARD')&&(timeframes.includes(Number(tf))&&(tf!=='3'||m.strategyNormal?.sop?.nativeM3===true));
 };
 function update(items){
  let changed=false;
  for(const m of items||[]){
   if(!accepts(m))continue;
   const tf=String(m.timeframe);
   const key=live?tf+'|'+(m.feedChannel==='DASHBOARD'?'chart':'execution'):tf;
   const keys=live&&confirmed(m)?[key,tf+'|closed']:[key];
   for(const slot of keys){
    const old=markets.get(slot);
    if(m===old)continue;
    if(old&&Number(m.receivedAt)<Number(old.receivedAt))continue;
    if(old&&Number(m.signalObservedAt)>0&&Number(old.signalObservedAt)>0&&Number(m.signalObservedAt)<Number(old.signalObservedAt))continue;
    markets.set(slot,m);changed=true;
   }
  }
  return changed;
 }
 function write(frame){
  if(!closed&&!blocked)blocked=res.write(frame)===false;
 }
 function send(){
  dirty=true;
  if(closed||blocked||pending!==null)return;
  // Give webhook ingress a chance to finish its synchronous work before
  // building the dashboard projection. Bursts send one latest snapshot.
  pending=setImmediate(()=>{
   pending=null;
   if(closed||blocked)return;
   dirty=false;
   const inputs=live?[...new Set(markets.values())]:timeframes.map(tf=>markets.get(String(tf))).filter(Boolean);
   write(marketFrame(bus,symbol,scalpingTf,timeframes,inputs,now,live,chartOnly,signalOnly));
  });
 }
 function flushQuote(){
  if(!pendingQuote||closed||blocked)return;
  const quote=pendingQuote;
  pendingQuote=null;
  write('event: chart-quote\ndata: '+JSON.stringify(quote)+'\n\n');
 }
 function onQuote(quote){if(quote?.symbol===symbol){pendingQuote=quote;flushQuote();}}
 function drain(){blocked=false;flushQuote();if(dirty)send();}
 function event(m){if(update([m]))send();}
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
 bus.on('market',event);
 if(streamQuotes){bus.on('chart-quote',onQuote);onQuote(fetchChartQuote(symbol,now()));}
 const keepalive=setInterval(()=>{
  if(closed)return;
  let expired=false;for(const [tf,m] of markets)if(!MarketRetention.retained(m,now())){markets.delete(tf);expired=true;}
  if(expired)send();
  write(': keepalive\n\n');
 },15000);keepalive.unref?.();
 function close(){if(closed)return;closed=true;clearInterval(keepalive);if(pending!==null)clearImmediate(pending);bus.removeListener('market',event);if(streamQuotes)bus.removeListener('chart-quote',onQuote);res.removeListener('drain',drain);}
 req.on('close',close);res.on('error',close);res.on('drain',drain);
 Promise.resolve().then(fetchMarkets).then(items=>{if(closed)return;update(items);send();}).catch(()=>{write('event: unavailable\ndata: {}\n\n');});
 return {close};
}
module.exports={openAnalysisStream,chartSnapshot,signalSnapshot,liveSnapshot};

