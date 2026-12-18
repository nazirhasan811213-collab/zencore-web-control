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

test('last available quote shows the real historical price without promoting it to live',()=>{
 const {lastQuote}=require('../dashboard-live-core');
 const old={timeframe:1,status:'STALE',market:{price:3014,signalObservedAt:now-62000,receivedAt:now-60000}};
 const missing={timeframe:15,status:'WAITING',market:null,lastChartQuote:{price:3012,at:now-92000}};
 assert.equal(quote([old,missing],now),null);
 assert.deepEqual(lastQuote([missing,old],now),{price:3014,at:now-62000,timeframe:1});
 assert.deepEqual(lastQuote([missing],now),{price:3012,at:now-92000,timeframe:15});
 assert.equal(lastQuote([{...old,status:'INVALID_TIME'}],now),null);
 assert.equal(lastQuote([missing],now+5*60*60*1000),null);
});

test('dashboard warns after the display window even while Pine analysis remains eligible',()=>{
 const {displayFresh}=require('../dashboard-live-core');
 const now=Date.now();
 assert.equal(displayFresh(view(1,now-25000,4000),now),true);
 assert.equal(displayFresh(view(1,now-25001,4000),now),false);
 assert.equal(displayFresh(view(3,now-25001,4000),now),false);
 assert.equal(fresh(view(3,now-25001,4000),now),true);
 assert.equal(displayFresh({...view(1,now,4000),status:'STALE'},now),false);
});

test('plan headline remains stable while freshness or SOP changes, risk warnings stay immediate',()=>{
 const {setupHeading}=require('../dashboard-live-core');
 const v={market:{strategyNormal:{side:'BUY',plan:{entry:100,sl:99,tp1:101}}}};
 for(const title of ['Tunggu SOP BUY','Setup BUY terakhir · tunggu pengesahan','Tiada entry aktif','Semak setup BUY'])
  assert.equal(setupHeading(v,{title}),'Setup BUY · pelan Pine');
 assert.equal(setupHeading(v,{title:'Awas libas BUY'}),'Awas libas BUY');
 assert.equal(setupHeading(v,{title:'SETUP TAMAT · BUY'}),'SETUP TAMAT · BUY');
 assert.equal(setupHeading({market:{strategyNormal:{...v.market.strategyNormal,side:'SELL'}}},{title:'Tunggu SOP SELL'}),'Setup SELL · pelan Pine');
});

test('strength panel retains Pine direction but warns on opposing indicators and stale data',()=>{
 const {strengthAlert}=require('../dashboard-live-core');
 const v={market:{price:100,strategyNormal:{side:'BUY',plan:{entry:100,sl:99,tp1:101}}}};
 const scan={readings:{hema:'BUY',wave:'SELL'}};
 const result=strengthAlert(v,scan,null,{live:false,score:70});
 assert.equal(result.title,'Sokongan BUY');
 assert.match(result.alert,/WaveTrend melawan BUY/);
 assert.match(result.note,/Bacaan terakhir.*belum sah/);
 assert.match(strengthAlert({...v,market:{...v.market,price:101}},scan,null,{live:true}).alert,/TP1/);
 assert.match(strengthAlert({},scan,null).title,/Belum ada/);
});

test('stable market summary stays on the previous confirmed candle during opposing live ticks',()=>{
 const Live=require('../dashboard-live-core'), now=1800000000000;
 const v=(at,bar,confirmed,bias)=>({symbol:'XAUUSD',timeframe:1,status:'LIVE',market:{symbol:'XAUUSD',signalObservedAt:at,receivedAt:at,sourceBarTime:bar,confirmed},directionalStrength:{conditions:{bias}}});
 const a=Live.stableDirection(null,v(now,now-60000,true,'BUY'),now);
 const b=Live.stableDirection(a,v(now+15000,now,false,'SELL'),now+15000);
 assert.equal(b,a);
 const c=Live.stableDirection(b,v(now+60000,now,true,'SELL'),now+60000);
 assert.equal(c.view.directionalStrength.conditions.bias,'SELL');
 assert.equal(Live.stableDirection(c,v(now+61000,now,true,'BUY'),now+61000),c);
});
test('dashboard rejects an older snapshot and follows exact visual zone mode',()=>{
 const Live=require('../dashboard-live-core'), older={status:'LIVE',market:{signalObservedAt:10}}, newer={status:'LIVE',market:{signalObservedAt:20}};
 assert.equal(Live.mergeDashboardView(newer,older),newer);
 const scan={levels:{entry:100,sl:99,tp1:101}};
 assert.deepEqual(Live.chartPresentation({chartPlan:{mode:'NONE'}},scan).levels,{});
 const p=Live.chartPresentation({chartPlan:{mode:'CANDIDATE',side:'BUY',levels:{entry:102,sl:101,tp1:103}}},scan);
 assert.equal(p.levels.entry,102);assert.equal(p.mode,'CANDIDATE');
});

test('retained Pine SELL never displays expired BUY heading, score or wrong SL warning',()=>{
 const Live=require('../dashboard-live-core');
 const sell={entry:3666.66,sl:3669.66,tp1:3665.16,tp2:3663.66,tp3:3662.16,tp4:3660.66,tp5:3658.66};
 const buy={entry:3666,sl:3663,tp1:3667.5};
 const v={market:{price:3669.30,strategyNormal:{side:'BUY',plan:buy,lifecycleState:'EVENT_EXPIRED'}},chartPlan:{mode:'RETAINED',side:'SELL',levels:sell}};
 const scan={levels:buy,readings:{hema:'SELL',wave:'BUY'}};
 const strength={buy:39,sell:68};
 for(const live of [false,true]){
  const d=Live.visualSetup(v,scan,{live,entryReady:true,strength});
  assert.match(d.heading,/Pelan SELL terakhir/);
  assert.equal(d.score,68);assert.equal(d.entryReady,false);assert.equal(d.aligned,false);
  assert.deepEqual(d.plan,{...sell,side:'SELL'});
  const a=Live.strengthAlert(v,scan,{tone:'high',detail:'Risiko BUY lama'},{live,display:d,score:d.score});
  assert.equal(a.title,'Sokongan SELL');assert.match(a.alert,/WaveTrend melawan SELL/);
  assert.doesNotMatch(a.alert,/Harga sudah lepas SL|Risiko BUY lama/);
 }
 const crossed={...v,market:{...v.market,price:3670}};
 const d=Live.visualSetup(crossed,scan,{strength});
 assert.match(Live.strengthAlert(crossed,scan,null,{display:d}).alert,/Harga sudah lepas SL/);
});
test('new visual direction is never active before exact SOP alignment; NONE clears the score',()=>{
 const Live=require('../dashboard-live-core');
 const plan={entry:100,sl:103,tp1:98.5};
 const v={market:{price:100,strategyNormal:{side:'SELL',plan}},chartPlan:{mode:'SOP',side:'SELL',levels:plan}};
 const scan={levels:plan,readings:{hema:'SELL',wave:'SELL'}};
 const opts={live:true,entryReady:true,strength:{buy:20,sell:80}};
 assert.equal(Live.visualSetup(v,scan,opts).entryReady,true);
 for(const chartPlan of [{mode:'SOP',side:'SELL',levels:{...plan,entry:101}},{mode:'CANDIDATE',side:'SELL',levels:plan},{mode:'RETAINED',side:'SELL',levels:plan},{mode:'NONE'}]){
  const d=Live.visualSetup({...v,chartPlan},scan,opts);assert.equal(d.entryReady,false);
  if(chartPlan.mode==='NONE'){assert.equal(d.side,null);assert.equal(d.score,null);}
 }
 assert.equal(Live.visualSetup(v,scan,{...opts,live:false}).entryReady,false);
 assert.equal(Live.visualSetup({...v,chartPlan:undefined},scan,opts),null);
});

test('exit meter uses actual MT5 basket side not opposite Pine plan, and no false lock cash',()=>{
 const Live=require('../dashboard-live-core'),now=1800000000000;
 const market={symbol:'XAUUSD',signalObservedAt:now,receivedAt:now,price:100,hema20:99,hema40:101,waveTrend1:-2,waveTrend2:1,momentum:'Bearish',strategyNormal:{side:'BUY',sop:{advisor:{mtfOverall:'Strong Bear',mtfScore:-3},forecast:'BEARISH'}}};
 const v={symbol:'XAUUSD',timeframe:1,status:'LIVE',market,exitStructure:{bar:now-60000,swingAt:now-120000,low:95,high:104},exitTp1:{status:'REACHED',key:'P1'},chartPlan:{mode:'SOP',sourceMode:'SOP',side:'BUY',levels:{entry:100}}};
 const other={...v,timeframe:3};
 const a={pod:{lastSeenAt:now,accountMask:'A'},connection:{online:true},positions:[{ticket:'1',symbol:'XAUUSD',side:'SELL',profitUsd:6,entry:103,tp1:101,activeSl:102,currentPrice:100,updatedAt:now,openedAt:now-120000}]};
 const r=Live.exitView(v,other,a,null,{now});assert.equal(r.stage,'HOLD');assert.match(r.scope,/MT5 · SELL/);assert.equal(r.profit,6);assert.equal(r.protectedStop,true);assert.equal(r.lockVerified,false);assert.equal(r.locked,null);
 const stale={...a,pod:{...a.pod,lastSeenAt:now-40000}};const q=Live.exitView(v,other,stale,r.state,{now});assert.match(q.scope,/Rujukan Pine/);assert.equal(q.profit,null);
 const mixed={...a,positions:[...a.positions,{...a.positions[0],ticket:'2',side:'BUY'}]};assert.equal(Live.exitView(v,other,mixed,null,{now}).stage,'WAIT');
 assert.equal(Live.exitView(v,null,a,null,{now}).stage,'WAIT');
 assert.equal(Live.exitView({...v,status:'STALE'},other,a,r.state,{now}).stage,'WAIT');
 const empty={...a,positions:[]};const no=Live.exitView({...v,chartPlan:{mode:'RETAINED',sourceMode:'SOP',side:'BUY'}},other,empty,r.state,{now});assert.equal(no.stage,'PROTECT');assert.equal(no.state.tp1Activated,true);assert.equal(no.profit,null);assert.match(no.scope,/Pelan terakhir BUY/);
});
test('exit meter requires two confirmed candle closes and prior structure for reversal',()=>{
 const Live=require('../dashboard-live-core'),t=1800000000000;
 const frame=i=>{const now=t+i*60000,market={symbol:'BTCUSD',signalObservedAt:now,receivedAt:now,price:105,close:105,confirmed:true,hema20:106,hema40:104,waveTrend1:2,waveTrend2:1,momentum:'Bullish',strategyNormal:{sop:{forecast:'BULLISH'}}};
 const v={symbol:'BTCUSD',timeframe:1,status:'LIVE',market,exitStructure:{bar:now-60000,swingAt:now-120000,low:95,high:104}};
 const a={pod:{lastSeenAt:now,accountMask:'A'},connection:{online:true},positions:[{ticket:'1',symbol:'BTCUSD',side:'SELL',profitUsd:5,entry:106,tp1:105.5,activeSl:106,currentPrice:105,updatedAt:now,openedAt:t-120000}]};return {v,other:{...v,timeframe:3},a,now};};
 let x=frame(0),r=Live.exitView(x.v,x.other,x.a,null,{now:x.now});assert.equal(r.stage,'PROTECT');assert.equal(r.state.confirmations,1);
 x=frame(1);r=Live.exitView(x.v,x.other,x.a,r.state,{now:x.now});assert.equal(r.stage,'EXIT');assert.equal(r.state.confirmations,2);
});
test('Pine reference never presents floating profit and stale/retained cannot produce exit',()=>{
 const Live=require('../dashboard-live-core'),now=1800000000000;
 const market={symbol:'XAUUSD',signalObservedAt:now,receivedAt:now,price:100,hema20:101,hema40:99,waveTrend1:2,waveTrend2:1,momentum:'Bullish',strategyNormal:{sop:{forecast:'BULLISH'}}};
 const v={symbol:'XAUUSD',timeframe:1,status:'LIVE',market,exitStructure:{bar:now-60000,swingAt:now-120000,low:95,high:104},exitTp1:{status:'REACHED',key:'P2'},chartPlan:{mode:'SOP',sourceMode:'SOP',side:'BUY',levels:{entry:99,tp1:101}}};
 const r=Live.exitView(v,{...v,timeframe:3},null,null,{now});assert.equal(r.stage,'HOLD');assert.equal(r.profit,null);assert.equal(r.peak,null);assert.match(r.scope,/bukan posisi MT5/);
 const retained=Live.exitView({...v,chartPlan:{...v.chartPlan,mode:'RETAINED'}},{...v,timeframe:3},null,r.state,{now});assert.equal(retained.stage,'HOLD');assert.equal(retained.profit,null);assert.match(retained.scope,/Pelan terakhir BUY/);
});
test('exit structure uses three contiguous completed candles before the observed bar only',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),now=1800000000000,bar=now-60000;
 let rows=[3,2,1].map(i=>({time:bar-i*60000,observedAt:bar-i*60000+60000,low:100-i,high:110+i}));
 const context={module:{exports:{}},require:name=>name==='./indicator-chart-history'?{history:{snapshot:()=>({candles:rows})}}:name==='./telegram-trade-guide'?{closedRows:c=>c}:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../trading-cockpit-model.js'),'utf8'),context);
 const get=()=>context.module.exports.exitStructure({timeframe:1,market:{sourceBarTime:bar,signalObservedAt:now}},'XAUUSD',now);
 assert.equal(get().low,97);assert.equal(get().high,113);assert.equal(get().swingAt,bar-60000);
 rows.push({time:bar,observedAt:now,low:1,high:999});assert.equal(get().low,97);
 rows=rows.filter(c=>c.time!==bar-120000);assert.equal(get(),null);
});

test('retained plan without MT5 renders direction, distinguishes delayed and crossed reference SL',()=>{
 const Live=require('../dashboard-live-core'),now=1800000000000;
 const market={symbol:'XAUUSD',signalObservedAt:now-45000,receivedAt:now-45000,price:3669,hema20:3668,hema40:3670,waveTrend1:1,waveTrend2:2,momentum:'Bearish',strategyNormal:{side:'BUY'}};
 const v={symbol:'XAUUSD',timeframe:1,status:'LIVE',market,exitTp1:{status:'REACHED',key:'P3'},chartPlan:{mode:'RETAINED',sourceMode:'SOP',side:'BUY',levels:{entry:3670,sl:3667,tp1:3671.5,tp5:3678}}};
 let r=Live.exitView(v,null,null,null,{now,feedLive:false});assert.equal(r.stage,'PROTECT');assert.equal(r.late,true);assert.equal(r.profit,null);assert.match(r.scope,/bacaan terakhir 45s/);
 r=Live.exitView({...v,market:{...market,price:3666}},null,null,null,{now,feedLive:false});assert.equal(r.label,'SL PELAN DILEPASI');assert.match(r.reason,/bukan pengesahan posisi/);
 r=Live.exitView({...v,chartPlan:{mode:'NONE'}},null,null,null,{now,feedLive:false});assert.equal(r.stage,'WAIT');assert.equal(r.label,'SETUP ENTRY BELUM AKTIF');
});
test('reference still waits when all source data missing or too old, not false live',()=>{
 const Live=require('../dashboard-live-core'),now=1800000000000;
 const v={symbol:'BTCUSD',timeframe:3,status:'STALE',market:{symbol:'BTCUSD',price:95000,signalObservedAt:now-6*3600000}};
 assert.equal(Live.exitView(v,null,null,null,{now}).stage,'WAIT');
 const u={...v,status:'LIVE',market:{...v.market,price:95000,signalObservedAt:now,receivedAt:now,hema20:95001,hema40:95000,waveTrend1:1,waveTrend2:2}};
 assert.equal(Live.exitView(u,null,null,null,{now}) .label,'SETUP ENTRY BELUM AKTIF');
});

test('TP1 gate blocks candidate and unqualified setup, latches after reach until new plan',()=>{
 const Live=require('../dashboard-live-core'),now=1800000000000;
 const market={symbol:'XAUUSD',signalObservedAt:now,receivedAt:now,price:100,hema20:101,hema40:99,waveTrend1:2,waveTrend2:1,momentum:'Bullish'};
 const v={symbol:'XAUUSD',timeframe:1,status:'LIVE',market,chartPlan:{mode:'SOP',sourceMode:'SOP',side:'BUY',levels:{entry:99,tp1:100.5}},exitTp1:{status:'WAIT_TP1',key:'A'}};
 const other={...v,timeframe:3};const not=Live.exitView(v,other,null,null,{now});assert.equal(not.label,'SETUP ENTRY BELUM AKTIF');assert.equal(not.state.tp1Activated,false);
 const yes=Live.exitView({...v,exitTp1:{status:'REACHED',key:'A'}},other,null,not.state,{now});assert.equal(yes.state.tp1Activated,true);assert.notEqual(yes.stage,'WAIT');
 assert.equal(Live.exitView(v,other,null,yes.state,{now}).state.tp1Activated,true);
 assert.equal(Live.exitView({...v,exitTp1:{status:'WAIT_TP1',key:'B'}},other,null,yes.state,{now}).label,'SETUP ENTRY BELUM AKTIF');
 assert.equal(Live.exitView({...v,chartPlan:{...v.chartPlan,mode:'CANDIDATE',sourceMode:'CANDIDATE'},exitTp1:{status:'REACHED',key:'A'}},other,null,yes.state,{now}).stage,'WAIT');
});
test('TP1 history gate ignores pre-entry extremes and rejects ambiguous SL/TP1 bar',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),now=1800000000000,start=now-180000;
 const mk=(time,high,low,close)=>({time,observedAt:time+60000,timeframe:'1',confirmed:true,high,low,close});
 let rows=[mk(start-60000,120,90,100),mk(start,115,95,100),mk(start+60000,101,99,100)];
 const context={module:{exports:{}},require:name=>name==='./indicator-chart-history'?{history:{snapshot:()=>({candles:rows})}}:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../trading-cockpit-model.js'),'utf8'),context);
 const v={timeframe:1,market:{price:100,signalObservedAt:now},chartPlan:{mode:'RETAINED',sourceMode:'SOP',side:'BUY',startedAt:start,levels:{entry:100,sl:97,tp1:102}}};
 const get=()=>context.module.exports.exitTp1Guide(v,'XAUUSD',now);
 assert.equal(get().status,'WAIT_TP1');
 rows.push(mk(start+120000,103,96,101));assert.equal(get().status,'BEFORE_TP1_SL');
 rows[rows.length-1]=mk(start+120000,103,99,102);assert.equal(get().status,'REACHED');
 assert.equal(context.module.exports.exitTp1Guide({...v,chartPlan:{...v.chartPlan,sourceMode:'CANDIDATE'}},'XAUUSD',now).status,'WAIT_SETUP');
});
