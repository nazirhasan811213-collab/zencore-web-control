const test=require('node:test'),assert=require('node:assert/strict');
const {fresh,quote,createTape,sparkline}=require('../dashboard-live-core');
const now=1800000000000;
const view=(tf,at,price)=>({timeframe:tf,status:'LIVE',market:{receivedAt:at,signalObservedAt:at,price}});
test('fresh receipt cannot disguise old Pine data; invalid, future and stale data are not live',()=>{
 assert.equal(fresh(view(1,now,4000),now),true);
 for(const v of [view(1,now-60001,4000),view(1,now+5001,4000),{...view(1,now,4000),market:{receivedAt:now,signalObservedAt:now-60001,price:4000}},view(1,0,4000)])assert.equal(fresh(v,now),false);
 assert.equal(quote([view(1,now,null)],now),null);
});
test('newest actual observed quote wins independently of entry direction and timeframe',()=>{
 assert.equal(quote([view(1,now-1000,4000),view(15,now,3999)],now).timeframe,15);
 assert.equal(quote([view(15,now,3999),view(1,now,4000)],now).timeframe,1);
 assert.equal(quote([view(1,now-60001,4000)],now),null);
});
test('only new observations append points; repeated polling or older reconnect frames never create motion',()=>{
 const t=createTape();assert.equal(t.push(view(1,now,4000)).delta,null);
 assert.equal(t.push(view(1,now,4000)),null);assert.equal(t.push(view(15,now-1000,4005)),null);
 assert.equal(t.push(view(1,now+1000,4001)).delta,1);
 assert.equal(t.push(view(1,now+2000,4000.5)).delta,-.5);
 assert.equal(t.push(view(1,now+3000,4000.5)).delta,0);
 for(let i=4;i<80;i++)t.push(view(1,now+i*1000,4000+i));assert.equal(t.points().length,60);
});
test('trace uses actual sample times and prices; insufficient data never draws a fabricated chart',()=>{
 assert.equal(sparkline([]),'');assert.equal(sparkline([{price:4000,at:now}]),'');
 assert.equal(sparkline([{price:4000,at:now},{price:4000,at:now+1000}]),'M12.00,75.00 L608.00,75.00');
 const s=sparkline([{price:4000,at:now},{price:4001,at:now+1000},{price:4000,at:now+3000}]);assert.match(s,/L210.67,12.00/);assert.doesNotMatch(s,/NaN|Infinity/);
});


test('dashboard and AI display use TF1 60s freshness without changing TF15',()=>{
 assert.equal(fresh(view(1,now-45000,4000),now),true);
 assert.equal(fresh(view(1,now-60000,4000),now),true);
 assert.equal(fresh(view(15,now-45000,4000),now),false);
});

test('dashboard account summary requires a fresh MT5 snapshot and never invents missing profit',()=>{
 const {accountOverview}=require('../dashboard-live-core');
 const a={pod:{accountMask:'****1234',serverMask:'****Demo',lastSeenAt:now},connection:{online:true},positions:[{strategyMode:'TF2_SCALPING',volume:.01,profitUsd:2},{strategyMode:'TF15_INTRA',volume:.02,profitUsd:-1}]};
 let v=accountOverview(a,now);assert.equal(v.account,'****1234');assert.equal(v.count,2);assert.equal(v.tf1,1);assert.equal(v.tf15,1);assert.equal(v.floating,1);assert.equal(v.lot,.03);
 v=accountOverview({...a,positions:[]},now);assert.equal(v.count,0);assert.equal(v.floating,0);
 for(const changed of [{...a,pod:{...a.pod,lastSeenAt:now-31000}},{...a,connection:{online:false}},{...a,positions:undefined},null]){v=accountOverview(changed,now);assert.equal(v.count,null);assert.equal(v.floating,null);}
 v=accountOverview({...a,positions:[{volume:.01}]},now);assert.equal(v.count,1);assert.equal(v.floating,null);
 const delayed={...a,generatedAt:now,pod:{...a.pod,lastSeenAt:now-20000},positions:[]};
 v=accountOverview(delayed,now+60000);
 assert.equal(v.snapshotStatus,'DELAYED');assert.equal(v.ageSeconds,20);
 assert.equal(v.count,0);assert.equal(v.floating,0);
 v=accountOverview({...delayed,generatedAt:now+11000},now-60000);
 assert.equal(v.snapshotStatus,'STALE');assert.equal(v.count,null);assert.equal(v.floating,null);

});

 test('Telegram-style Pine analysis uses actual fields and clears stale or missing readings',()=>{
 const now=Date.now(),view={status:'LIVE',timeframe:1,market:{receivedAt:now,signalObservedAt:now,open:100,close:102,hemaFast:101,hemaSlow:100,rsi:58,momentum:'BUY perlahan',strategyNormal:{side:'BUY',solid:true,sop:{forecast:'BULLISH',marketPower:65}}}};
 const {pineAnalysis}=require('../dashboard-live-core');
 assert.deepEqual(pineAnalysis(view,now),['SOLID BUY aktif • Candle bullish • HEMA hijau','RSI 58.0 • Momentum BUY perlahan','Forecast BULLISH • Skor 65/100']);
 assert.deepEqual(pineAnalysis(view,now+61000),['Menunggu data Pine segar.']);
 delete view.market.rsi;delete view.market.momentum;
 assert.equal(pineAnalysis(view,now)[1],'RSI — • Momentum —');
 });

test('recent analysis remains readable between Pine updates without being marked live',()=>{
 const {available,context}=require('../dashboard-live-core');
 const v={...view(1,now-80000,4000),status:'STALE'};
 v.market.setupMeta={entryQuality:{score:67}};
 v.market.strategyNormal={side:'BUY',state:'WAIT',reason:'Tunggu candle tutup',sop:{forecast:'BULLISH'}};
 v.market.hemaFast=4001;v.market.hemaSlow=4000;v.market.waveTrend1=12;v.market.waveTrend2=10;
 assert.equal(fresh(v,now),false);
 assert.equal(available(v,now),true);
 assert.equal(context(v,now).score,67);
 assert.match(context(v,now).summary,/HEMA Bullish.*Momentum Bullish/);
 assert.equal(context(v,now).advice,'Tunggu candle tutup');
 assert.equal(context(v,now+100001),null);
 assert.equal(available({...v,status:'INVALID_TIME'},now),false);
});
test('new SSE analysis replaces older polling data without borrowing another timeframe',()=>{
 const {latestView}=require('../dashboard-live-core');
 const polled={...view(1,now-80000,4000),entryReady:false,status:'STALE'};
 const pushed=view(1,now,4001);
 assert.equal(latestView(polled,pushed).market.price,4001);
 assert.equal(latestView(polled,pushed).entryReady,false);
 assert.equal(latestView(pushed,polled).market.price,4001);
 assert.equal(latestView(undefined,pushed).market.price,4001);
});

test('action guidance exposes the exact Pine entry for eligible BUY/SELL plans and distinguishes Auto Trade states',()=>{
 const {scanner}=require('../dashboard-live-core');
 for(const side of ['BUY','SELL']){
  const sign=side==='BUY'?1:-1;
  const v={timeframe:1,scannerPlan:{side,entry:3635.445,sl:3635.445-sign*3,tp1:3635.445+sign*1.5},
   market:{price:3635.445+sign*.2,strategyNormal:{side,solid:true,plan:{side,entry:3500}}}};
  const flags={live:true,entryReady:true,mt5Ready:true};
  const auto=scanner(v,{...flags,autoOn:true});
  assert.equal(auto.entryPrice,3635.445);
  assert.equal(auto.title,'Semak order '+side+' di MT5');
  assert.match(auto.suggestion,/Elakkan buka order manual/);
  assert.equal(scanner(v,{...flags,autoOn:false}).title,'Semak pelan '+side);
  assert.equal(scanner(v,flags).title,'Semak status Auto Trade');
  for(const price of [v.scannerPlan.sl,v.scannerPlan.tp1]){
   const passed=scanner({...v,market:{...v.market,price}},flags);
   assert.equal(passed.title,'Tunggu setup baharu');
   assert.equal(passed.entryPrice,null);
  }
  for(const override of [{live:false},{entryReady:false},{mt5Ready:false}]){
   assert.equal(scanner(v,{...flags,...override}).entryPrice,null);
  }
  assert.equal(scanner({...v,scannerPlan:{...v.scannerPlan,sl:null}},flags).entryPrice,null);
 }
});

test('trade guide compares planned and current ratios without carrying stale or wrong-timeframe context',()=>{
 const {scanner,tradeGuide}=require('../dashboard-live-core');
 const view={timeframe:1,scannerPlan:{side:'SELL',entry:100,sl:104,tp1:98},
  market:{price:99,strategyNormal:{side:'SELL',solid:true},hema20:99,hema40:100}};
 const flags={live:true,entryReady:true,mt5Ready:true};
 const scan=scanner(view,flags);
 const guide=tradeGuide(view,scan,{evidence:{obstacle:98.5},outlook:{state:'BUY'}});
 assert.deepEqual(guide.rewardRisk,{planned:.5,current:.2});
 assert.equal(guide.obstruction,98.5);
 assert.match(guide.guidance,/halangan/);
 assert.match(tradeGuide(view,scan,{outlook:{state:'BUY'}}).guidance,/bercanggah/);
 assert.match(tradeGuide({...view,timeframe:15},scan,{outlook:{state:'BUY'}}).guidance,/entry lewat/);
 assert.equal(tradeGuide(view,scan,{evidence:{obstacle:97}}).obstruction,null);
 assert.equal(tradeGuide(view,scanner(view,{...flags,live:false})).rewardRisk,null);
 assert.deepEqual(tradeGuide(view,scanner(view,{...flags,live:false})).indicators,[]);
});

test('three-candle guidance preserves one projection across intrabar changes and refreshes at the window boundary',()=>{
 const {projectThreeCandles,activeThreeCandleGuide}=require('../dashboard-live-core');
 for(const tf of [1,15]){
  const interval=tf*60000,horizon=3*interval,start=Math.floor(now/horizon)*horizon;
  const row=(time,close,extra={})=>({time,timeframe:String(tf),symbol:'XAUUSD',confirmed:true,
   open:close-.2,close,low:close-.4,high:close+.2,hema20:close+.2,hema40:close-.2,
   waveTrend1:10,waveTrend2:5,basis:close-.4,atr:2,chopIndex:44,...extra});
  const market={symbol:'XAUUSD',price:101};
  const closed=[row(start-2*interval,100),row(start-interval,101)];
  const guide=projectThreeCandles(closed,market,tf,start);
  assert.equal(guide.state,'BUY');assert.equal(guide.until,start+horizon);
  const intrabar=row(start,101.2,{confirmed:false,hema20:100,hema40:102,waveTrend1:1,waveTrend2:5});
  assert.deepEqual(projectThreeCandles([...closed,intrabar],{...market,price:101.2},tf,start+interval),guide);
  assert.equal(activeThreeCandleGuide({guide3:guide,market},false,start).state,'WAIT');
  assert.equal(activeThreeCandleGuide({guide3:guide,market},true,start+horizon).state,'WAIT');
  assert.match(activeThreeCandleGuide({guide3:guide,market:{...market,price:guide.invalidation}},true,start).reason,/Paras batal/);
  assert.match(projectThreeCandles([...closed,{...intrabar,low:guide.invalidation,high:guide.target}],market,tf,start+1).reason,/Paras batal/);
  assert.match(projectThreeCandles([...closed,{...intrabar,high:guide.target}],market,tf,start+1).reason,/hujung julat/);
  const candles=[...closed,row(start+interval,103),row(start+2*interval,104)];
  assert.equal(projectThreeCandles(candles,{...market,price:104},tf,start+horizon).reference,104);
  assert.equal(projectThreeCandles([closed[0],{...closed[1],confirmed:false}],market,tf,start).state,'WAIT');
  assert.equal(projectThreeCandles([closed[0],{...closed[1],symbol:'BTCUSD'}],market,tf,start).state,'WAIT');
 }
});
