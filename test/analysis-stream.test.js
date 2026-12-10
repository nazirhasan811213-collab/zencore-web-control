const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('events');
const {openAnalysisStream}=require('../analysis-stream');
const frame=(tf,at,side='BUY')=>({symbol:'XAUUSD',timeframe:String(tf),receivedAt:at,signalObservedAt:at,strategyNormal:{tf:tf+'m',side}});
function fixture(fetchMarkets,options={}){const req=new EventEmitter(),res=new EventEmitter(),bus=new EventEmitter(),writes=[];res.writeHead=()=>{};res.write=s=>writes.push(s);const stream=openAnalysisStream({req,res,bus,symbol:'XAUUSD',fetchMarkets,now:()=>100000,...options});return {req,res,bus,writes,stream};}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('market events push without polling and keep TF1/TF15 independent',async()=>{
 const x=fixture(async()=>[frame(1,99000),frame(15,99000,'SELL')]);try{
 await flush();x.bus.emit('market',frame(1,100000,'SELL'));await flush();
 const row=JSON.parse(x.writes.at(-1).split('data: ')[1]);
 assert.equal(row.views[0].market.receivedAt,100000);assert.equal(row.views[0].market.strategyNormal.side,'SELL');
 assert.equal(row.views[1].market.receivedAt,99000);
 }finally{x.stream.close();}assert.equal(x.bus.listenerCount('market'),0);
});
test('event arriving before initial HTTP fetch is never overwritten by its older copy',async()=>{
 let resolve;const x=fixture(()=>new Promise(r=>resolve=r));try{
 await flush();x.bus.emit('market',frame(1,100000,'SELL'));resolve([frame(1,90000),frame(15,99000)]);await flush();await flush();
 const row=JSON.parse(x.writes.at(-1).split('data: ')[1]);assert.equal(row.views[0].market.strategyNormal.side,'SELL');assert.equal(row.views[1].status,'LIVE');
 const sent=x.writes.length;
 x.bus.emit('market',{...frame(1,100001),signalObservedAt:90000});await flush();
 assert.equal(x.writes.length,sent);
 assert.equal(JSON.parse(x.writes.at(-1).split('data: ')[1]).views[0].market.receivedAt,100000);
 }finally{x.stream.close();}
});
test('disconnected clients remove subscriptions and late fetch cannot write to closed stream',async()=>{
 let resolve;const x=fixture(()=>new Promise(r=>resolve=r));await flush();x.req.emit('close');
 resolve([frame(1,100000)]);await flush();x.bus.emit('market',frame(1,100000));assert.equal(x.writes.length,0);assert.equal(x.bus.listenerCount('market'),0);
});

test('rapid packets coalesce and backpressure keeps only the newest pending snapshot',async()=>{
 const x=fixture(async()=>[]);try{
  await flush();await flush();
  x.res.write=value=>{x.writes.push(value);return false;};
  const initial=x.writes.length;
  x.bus.emit('market',frame(1,99000));
  x.bus.emit('market',frame(1,99500));
  assert.equal(x.writes.length,initial);
  await flush();
  assert.equal(x.writes.length,initial+1);
  assert.match(x.writes.at(-1),/"signalObservedAt":99500/);
  x.bus.emit('market',frame(1,99700));
  x.bus.emit('market',frame(1,100000));
  await flush();
  assert.equal(x.writes.length,initial+1);
  x.res.emit('drain');
  await flush();
  assert.equal(x.writes.length,initial+2);
  assert.match(x.writes.at(-1),/"signalObservedAt":100000/);
 }finally{x.stream.close();}
});

test('chart stream sends Pine market data without an analysis projection',async()=>{
 const market=frame(1,99000);
 const x=fixture(async()=>[market],{chartOnly:true});try{
  await flush();await flush();
  const snapshot=JSON.parse(x.writes.at(-1).split('data: ')[1]);
  assert.deepEqual(snapshot.views,[{timeframe:'1',status:'LIVE',market}]);
 }finally{x.stream.close();}
});
