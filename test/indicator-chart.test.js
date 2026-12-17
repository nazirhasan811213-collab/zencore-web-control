const test=require('node:test'),assert=require('node:assert/strict');
const Core=require('../indicator-chart-core'),{ChartHistory}=require('../indicator-chart-history');
const now=Date.now(),bar=Math.floor(now/120000)*120000;
const frame=(tf='1',time=bar)=>({symbol:'XAUUSD',timeframe:tf,sourceBarTime:time,signalObservedAt:now,
 open:4100,high:4103,low:4098,close:4102,hema20:4101,hema40:4100,strategyNormal:{solid:true,side:'BUY',sop:{triggerAt:time+1},plan:{entry:4102,sl:4099,tp1:4105,tp2:4108,tp3:4111}}});
test('chart projection uses actual OHLC/HEMA without altering the trading object or inventing missing candles',()=>{
 const m=frame(),original=structuredClone(m),p=Core.point(m);assert.equal(p.open,4100);assert.equal(p.hema20,4101);assert.equal(p.solid,'BUY');assert.deepEqual(m,original);
 for(const edit of [{open:null},{open:'4100'},{high:4000},{low:4200},{close:NaN},{symbol:'EURUSD'},{timeframe:'3'}])assert.equal(Core.point({...m,...edit}),null);
 assert.equal(Core.point({...m,sourceBarTime:bar+120000}).solid,null,'held SOLID is not redrawn on every candle');
});
test('separate TF histories deduplicate intrabar updates and reject stale updates without fabricating gaps',()=>{
 const h=new ChartHistory();h.observe(frame(),now);h.observe({...frame(),close:4101,signalObservedAt:now-1},now);
 h.observe(frame('15'),now);let s=h.snapshot('1',now);assert.equal(s.candles.length,1);assert.equal(s.candles[0].close,4102);
 h.observe({...frame(),close:4103,signalObservedAt:now+1},now);assert.equal(h.snapshot('1',now).candles[0].close,4103);
 h.observe(frame('1',bar-360000),now);assert.equal(h.snapshot('1',now).candles.length,2,'missing intermediate bars stay missing');
 assert.equal(h.snapshot('15',now).candles.length,1);assert.deepEqual(h.snapshot('1',now+Core.MAX_AGE+120000).candles,[]);
 assert.deepEqual(new ChartHistory().snapshot('1',now).candles,[],'restart starts empty');
 s.candles[0].close=1;assert.notEqual(h.snapshot('15',now).candles[0].close,1,'returned points are detached');
});
test('retention, response size and timeframe isolation are bounded',()=>{
 const p=Core.point(frame()),input=Array.from({length:500},(_,i)=>({...p,time:now-i*1000}));
 const merged=Core.merge(input,[{...p,time:now+6000},{...p,time:now-Core.MAX_AGE-1},{...p,timeframe:'15'}],'1',now);
 assert.equal(merged.length,Core.MAX_BARS);assert(merged.every(p=>p.timeframe==='1'&&p.time<=now&&p.time>=now-Core.MAX_AGE));
});

test('confirmed close survives newer intrabar snapshot and persists across history restart',async()=>{
 const records=new Map();let writes=0;const pool={query:async(sql,args=[])=>{
  if(sql.startsWith('SELECT data'))return{rows:[...records.values()].map(data=>({data}))};
  if(sql.startsWith('INSERT INTO')){writes++;for(const x of JSON.parse(args[0]))records.set(x.tf+'|'+x.bar_time,x.data);}return{rows:[]};
 }};
 const h=new ChartHistory();await h.init(pool,now);try{
  const closed={...frame('1',bar-120000),confirmed:true,signalObservedAt:bar,atr:2,waveTrend1:3,waveTrend2:1};h.observe(closed,now);h.observe({...closed,confirmed:false,signalObservedAt:bar+1000,close:4101},now);
  assert.equal(h.snapshot('1',now).candles.at(-1).confirmed,true);assert.equal(h.snapshot('1',now).candles.at(-1).close,4102);await h.flush(now);assert.equal(writes,1);
  const restored=new ChartHistory();await restored.init(pool,now);try{assert.equal(restored.snapshot('1',now).candles.length,1);assert.equal(restored.snapshot('1',now).candles[0].atr,2);}finally{clearInterval(restored.timer);}
 }finally{clearInterval(h.timer);}
});

test('legacy history without confirmed flag still accepts newer live chart OHLC',()=>{
 const old=Core.point(frame());delete old.confirmed;const next={...Core.point(frame()),confirmed:false,observedAt:old.observedAt+1,open:4101,close:4103};const merged=Core.merge([old],next,'1',now);assert.equal(merged[0].close,4103);assert.equal(merged[0].open,4101);
});

test('Gold and Bitcoin history stay separate for the same candle time in both timeframes',()=>{
 const history=new ChartHistory();
 for(const tf of ['1','15']){
  history.observe(frame(tf),now);
  history.observe({...frame(tf),symbol:'BTCUSD',open:63710,high:63800,low:63600,close:63750},now);
  assert.equal(history.snapshot(tf,now,'XAUUSD').candles[0].close,4102);
  assert.equal(history.snapshot(tf,now,'BTCUSD').candles[0].close,63750);
 }
});

test('TF3 and TF5 carry the Pine overlays and all signals into complete M1 groups',()=>{
 const start=Math.floor((now-900000)/900000)*900000;
 for(const tf of [3,5]){
  const bars=Array.from({length:tf},(_,i)=>{
   const time=start+i*60000,side=i===0?'BUY':i===tf-1?'SELL':null;
   return Core.point({...frame('1',time),confirmed:true,signalObservedAt:time+60000,
    hema20:4101+i,hema40:4100+i,basis:4099+i,waveTrend1:3+i,waveTrend2:1+i,
    strategyNormal:{},
    setupMeta:{chartVisual:{barColor:[10,20,i,0],solidTrail:4100+i,
      labels:[[time,4102,'Pine label '+i]],solidEntry:side?{side,time,price:4101+i}:null}}});
  });
  const [c]=Core.aggregateM1(bars,tf,'XAUUSD');
  assert.deepEqual([c.open,c.high,c.low,c.close],[4100,4103,4098,4102]);
  for(const field of ['hema20','hema40','basis','waveTrend1','waveTrend2','solidTrail','barColor'])
   assert.equal(c[field],bars.at(-1)[field]);
  assert.equal(c.solid,'SELL');
  assert.equal(c.solidAt,bars.at(-1).time);
  assert.ok(c.annotations.some(a=>a[0]===start&&a[2]==='SOLID BUY · 4101'));
  assert.ok(c.annotations.some(a=>a[0]===start&&a[2]==='Pine label '+(tf-1)));
  assert.deepEqual(Core.aggregateM1(bars.slice(1),tf,'XAUUSD'),[]);
  assert.deepEqual(Core.aggregateM1(bars,tf,'BTCUSD'),[]);
 }
});

// A closed plan stays on the lifecycle payload, but not on the TF1 chart.
test('TF1 V7.1 ZoneFix hides closed/stale levels and restores the next qualified active BUY or SELL',()=>{
 for(const symbol of ['XAUUSD','BTCUSD'])for(const side of ['BUY','SELL']){
  const sign=side==='BUY'?1:-1,entry=symbol==='BTCUSD'?64000:3645,unit=symbol==='BTCUSD'?20:1.5;
  const m={...frame(),symbol,timeframe:'1',tradeActive:true,positionExitStage:'HOLD',normal3Entry:entry,initialSl:entry-sign*unit*2,tp1:entry+sign*unit,tp2:entry+sign*unit*2,tp3:entry+sign*unit*3,
   setupMeta:{scriptRevision:'TF1-NATIVE-SOLID-V7.1-HEMA3-LIVE',completedAt:now,solidSide:side,sourceEntry:entry-sign,exitLockVersion:symbol==='BTCUSD'?'BTC_ATR_STEPLOCK_V2':'TF1_XAU_FIXED_STEPLOCK_V5'}};
  const original=structuredClone(m),plan=Core.planOverlay(m);
  assert.equal(plan.side,side);assert.equal(plan.plan.entry,entry);
  assert.equal(plan.plan.tp5,entry+sign*(symbol==='BTCUSD'?unit*5:8));
  assert.deepEqual(m,original);
  for(const stale of [{tradeActive:false},{tradeActive:undefined},{positionExitStage:'CLOSED'},{positionExitStage:'IDLE'},{setupMeta:{...m.setupMeta,completedAt:null}}])
   assert.equal(Core.planOverlay({...m,...stale}),null);
  const next={...m,normal3Entry:entry+sign*10,initialSl:m.initialSl+sign*10,tp1:m.tp1+sign*10,tp2:m.tp2+sign*10,tp3:m.tp3+sign*10,setupMeta:{...m.setupMeta,completedAt:now+60000}};
  assert.equal(Core.planOverlay(next).plan.entry,entry+sign*10);
  assert.equal(Core.planOverlay({...m,timeframe:'3',tradeActive:false}).plan.entry,entry,'TF3 unchanged');
 }
});

test('ChartSync reproduces Pine candidate lines exactly and does not authorize entry',()=>{
 for(const symbol of ['XAUUSD','BTCUSD'])for(const side of ['BUY','SELL']){
  const entry=symbol==='BTCUSD'?64000:3645,sign=side==='BUY'?1:-1,step=symbol==='BTCUSD'?20:1.5;
  const zone={version:'ZC_CHART_ZONE_V1',mode:'CANDIDATE',side,startedAt:bar,entry,sl:entry-sign*step*2,tp1:entry+sign*step,tp2:entry+sign*step*2,tp3:entry+sign*step*3,tp4:entry+sign*step*4,tp5:entry+sign*(symbol==='BTCUSD'?100:8),reference:entry-sign,referenceSide:side,referenceAt:bar-60000,referenceLabel:'RUJUKAN NATIVE '};
  const m={...frame(),symbol,tradeActive:false,positionExitStage:'CLOSED',entryEvent:false,setupMeta:{scriptRevision:'TF1-NATIVE-SOLID-V7.1-HEMA3-LIVE',chartVisual:{zonePlan:zone}}};
  const original=structuredClone(m),overlay=Core.planOverlay(m);
  assert.equal(overlay.mode,'CANDIDATE');assert.equal(overlay.zone,null);assert.equal(overlay.plan.entry,entry);assert.equal(overlay.plan.sl,zone.sl);assert.equal(overlay.plan.tp5,zone.tp5);assert.equal(overlay.solid,zone.reference);
  assert.deepEqual(m,original);
  const p=Core.point({...m,open:entry,close:entry,high:entry+1,low:entry-1});
  assert.deepEqual(Core.chartOverlay(null,p),overlay);
  const closed={...m,setupMeta:{...m.setupMeta,chartVisual:{zonePlan:{...zone,mode:'NONE',reference:null}}}};
  assert.equal(Core.planOverlay(closed),null);
  assert.equal(Core.planOverlay({...m,setupMeta:{...m.setupMeta,chartVisual:{zonePlan:{...zone,tp5:entry}}}}),null);
 }
});
test('ChartSync exact SOP box and new NONE snapshot clear stale chart overlay even after confirmed candle replay',()=>{
 const zone={version:'ZC_CHART_ZONE_V1',mode:'SOP',side:'BUY',entryLabel:'ENTRY SOP ',startedAt:bar,entry:4102,sl:4099,tp1:4103.5,tp2:4105,tp3:4106.5,tp4:4108,tp5:4110,zoneA:4101.358,zoneB:4099.708,reference:4100,referenceSide:'BUY',referenceAt:bar};
 const m={...frame(),confirmed:true,setupMeta:{chartVisual:{zonePlan:zone}}};
 const p=Core.point(m);assert.deepEqual(Core.chartOverlay(m,p).zone,[zone.zoneA,zone.zoneB]);
 const gone=Core.point({...m,confirmed:false,signalObservedAt:now+1,setupMeta:{chartVisual:{zonePlan:{...zone,mode:'NONE',reference:null}}}});
 const merged=Core.merge([p],[gone],1,now)[0];
 assert.equal(merged.confirmed,true);assert.equal(merged.chartOverlay,null);
 assert.equal(Core.chartOverlay(m,merged),null);
 assert.equal(Core.merge([merged],[p],1,now)[0].chartOverlay,null);
 const refOnly=Core.planOverlay({...m,setupMeta:{chartVisual:{zonePlan:{...zone,mode:'NONE'}}}});
 assert.equal(refOnly.solid,4100);assert.deepEqual(refOnly.plan,{});
});

test('last visual plan survives NONE, prolonged outages and restart; new plan replaces it only for same pair/TF',async()=>{
 const records=new Map(),candles=new Map();
 const pool={query:async(sql,args=[])=>{
  if(sql.startsWith('SELECT tf,data'))return{rows:[...records].map(([tf,data])=>({tf,data}))};
  if(sql.startsWith('SELECT data'))return{rows:[...candles.values()].filter(d=>d.time>=args[0]).map(data=>({data}))};
  if(sql.startsWith('INSERT INTO zencore_chart_last_plan'))for(const x of JSON.parse(args[0]))records.set(x.tf,x.data);
  if(sql.startsWith('INSERT INTO zencore_guide_candles'))for(const x of JSON.parse(args[0]))candles.set(x.tf+'|'+x.bar_time,x.data);
  return {rows:[]};
 }};
 const zone=(side='BUY',entry=4102)=>{const sign=side==='BUY'?1:-1;return {version:'ZC_CHART_ZONE_V1',mode:'SOP',side,entry,sl:entry-sign*3,tp1:entry+sign*1.5,tp2:entry+sign*3,tp3:entry+sign*4.5,tp4:entry+sign*6,tp5:entry+sign*8,startedAt:bar};};
 const m=(z,at,symbol='XAUUSD')=>({...frame(),symbol,signalObservedAt:at,setupMeta:{chartVisual:{zonePlan:z}}});
 const h=new ChartHistory();await h.init(pool,now);
 try{
  h.observe(m(zone(),now),now);
  h.observe(m({version:'ZC_CHART_ZONE_V1',mode:'NONE'},now+1),now+1);
  const last=h.snapshot('1',now+1).planState;
  assert.equal(Core.displayPlan(last,now+1).retained,true);
  assert.equal(Core.displayPlan(last,now+1).plan.entry,4102);
  assert.equal(h.snapshot('1',now+1,'BTCUSD').planState,null);
  h.observe(m(zone('SELL',4190),now-1),now+1);
  assert.equal(h.snapshot('1',now+1).planState.overlay.side,'BUY');
  await h.flush(now+1);
  const restored=new ChartHistory(),later=now+Core.MAX_AGE+60000;
  await restored.init(pool,later);
  try{
   assert.equal(restored.snapshot('1',later).candles.length,0);
   assert.equal(Core.displayPlan(restored.snapshot('1',later).planState,later).plan.entry,4102);
   restored.observe({...m(zone('SELL',4120),later),sourceBarTime:Math.floor(later/60000)*60000},later);
   const newPlan=Core.displayPlan(restored.snapshot('1',later).planState,later);
   assert.equal(newPlan.side,'SELL');assert.equal(newPlan.plan.entry,4120);assert.equal(newPlan.retained,false);
  }finally{clearInterval(restored.timer);}
 }finally{clearInterval(h.timer);}
});
test('3D retains levels on stale/missing market and never mixes pair or timeframe',()=>{
 const {snapshot}=require('../price-map-3d');
 const scan={visualMode:'RETAINED',levels:{side:'SELL',entry:4102,sl:4105,tp1:4100,tp2:4098,tp3:4096,tp4:4094,tp5:4092}};
 const map=snapshot({symbol:'XAUUSD',tf:1,current:false,market:null,scan,entryReady:false});
 assert.equal(map.plan.side,'SELL');assert.equal(map.plan.rows.length,7);assert.equal(map.plan.marker,null);assert.equal(map.retained,true);
 const tick=snapshot({symbol:'XAUUSD',tf:1,current:true,market:{symbol:'XAUUSD',price:4097,signalObservedAt:now},scan,entryReady:false},map);
 assert.equal(tick.quote,4097);assert.equal(tick.plan.rows.length,7);assert.ok(tick.message.includes('rujukan sahaja'));
 const none=snapshot({symbol:'XAUUSD',tf:1,current:true,market:{symbol:'XAUUSD',price:4095,signalObservedAt:now+1},scan:{levels:{}},entryReady:false},tick);
 assert.equal(none.plan.side,'SELL');assert.equal(none.quote,4095);
 assert.equal(snapshot({symbol:'BTCUSD',tf:1,current:false,scan:{levels:{}}},none).plan,null);
 assert.equal(snapshot({symbol:'XAUUSD',tf:3,current:false,scan:{levels:{}}},none).plan,null);
});
