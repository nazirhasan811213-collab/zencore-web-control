'use strict';
const {dualAnalysis}=require('./analysis-dual-model');
const MarketRetention=require('./market-retention');

// Subscribers often receive the same Pine snapshot in the same event-loop turn.
const framesByBus=new WeakMap();
function chartSnapshot(symbol,markets,timeframes){
 const views=timeframes.flatMap(timeframe=>{
  const market=markets.filter(m=>m.symbol===symbol&&Number(m.timeframe)===timeframe&&
   (timeframe!==3||m.strategyNormal?.sop?.nativeM3===true))
   .sort((a,b)=>(b.signalObservedAt||b.receivedAt)-(a.signalObservedAt||a.receivedAt)||b.receivedAt-a.receivedAt)[0];
  return market?[{timeframe:market.timeframe,status:'LIVE',market}]:[];
 });
 return {ok:true,symbol,views};
}
function marketFrame(bus,symbol,scalpingTf,timeframes,markets,now,chartOnly){
 let frames=framesByBus.get(bus);
 if(!frames){
  frames=new Map();
  framesByBus.set(bus,frames);
  setImmediate(()=>framesByBus.delete(bus));
 }
 const key=JSON.stringify([symbol,scalpingTf,timeframes,chartOnly]);
 const cached=frames.get(key);
 if(cached?.now===now&&markets.length===cached.markets.length&&markets.every((market,index)=>market===cached.markets[index]))
  return cached.frame;
 const data=chartOnly?chartSnapshot(symbol,markets,timeframes):
  dualAnalysis(markets,symbol,now(),scalpingTf,timeframes);
 const frame='event: timeframes\ndata: '+JSON.stringify(data)+'\n\n';
 frames.set(key,{markets,now,frame});
 return frame;
}
// Market events push directly to connected analysis clients. Keepalive comments
// never refresh observedAt or make an old chart snapshot appear live.
function openAnalysisStream({req,res,symbol,bus,fetchMarkets,now=Date.now,scalpingTf=1,timeframes=[scalpingTf,15],chartOnly=false}){
 const markets=new Map();let closed=false,pending=null,dirty=false,blocked=false;
 const accepts=m=>{
  const tf=String(m?.timeframe);
  return m?.symbol===symbol&&(timeframes.includes(Number(tf))&&(tf!=='3'||m.strategyNormal?.sop?.nativeM3===true));
 };
 function update(items){
  let changed=false;
  for(const m of items||[]){
   if(!accepts(m))continue;
   const tf=String(m.timeframe);
   const old=markets.get(tf);
   if(m===old)continue;
   if(old&&Number(m.receivedAt)<Number(old.receivedAt))continue;
   if(old&&Number(m.signalObservedAt)>0&&Number(old.signalObservedAt)>0&&Number(m.signalObservedAt)<Number(old.signalObservedAt))continue;
   markets.set(tf,m);changed=true;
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
   const inputs=timeframes.map(tf=>markets.get(String(tf))).filter(Boolean);
   write(marketFrame(bus,symbol,scalpingTf,timeframes,inputs,now,chartOnly));
  });
 }
 function drain(){blocked=false;if(dirty)send();}
 function event(m){if(update([m]))send();}
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
 bus.on('market',event);
 const keepalive=setInterval(()=>{
  if(closed)return;
  let expired=false;for(const [tf,m] of markets)if(!MarketRetention.retained(m,now())){markets.delete(tf);expired=true;}
  if(expired)send();
  write(': keepalive\n\n');
 },15000);keepalive.unref?.();
 function close(){if(closed)return;closed=true;clearInterval(keepalive);if(pending!==null)clearImmediate(pending);bus.removeListener('market',event);res.removeListener('drain',drain);}
 req.on('close',close);res.on('error',close);res.on('drain',drain);
 Promise.resolve().then(fetchMarkets).then(items=>{if(closed)return;update(items);send();}).catch(()=>{write('event: unavailable\ndata: {}\n\n');});
 return {close};
}
module.exports={openAnalysisStream,chartSnapshot};

