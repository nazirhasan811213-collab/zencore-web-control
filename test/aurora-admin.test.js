const test=require('node:test'),assert=require('node:assert/strict');
const {evaluate,pairPnl,latestPrice}=require('../aurora-admin');
const core={displayFresh:v=>v?.fresh===true,accountOverview:a=>({count:a?.positions?.length??null})};
const now=Date.now();
const make=()=>({now,tf:1,current:true,entryReady:true,score:91,reference:false,scan:{},visual:{mode:'SOP',levels:{side:'BUY',entry:100,sl:97,tp1:103,tp2:106}},verdict:{tone:'positive'},v:{market:{hemaFast:101,hemaSlow:100,waveTrend1:5,waveTrend2:1,momentum:'Bullish',price:101,strategyNormal:{side:'BUY',sop:{forecast:'BULLISH',advisor:{mtfOverall:'Strong Bull',dashboard:{orderBlock:'Resistance breaks'}}}}},risk:{tone:'normal'}},stableView:{directionalStrength:{conditions:{bias:'BUY',regime:'Bertrend'}}},other:{fresh:true,market:{hemaFast:101,hemaSlow:100}}});
test('aligned live confirmed setup; native plan distances',()=>{const a=evaluate(make(),core);assert.equal(a.health,'STRONG');assert.equal(a.phase,'CONTINUATION');assert.equal(a.nextTarget.distance,2);assert.equal(a.stopDistance,4);});
test('high score does not override opposite HEMA/WT',()=>{const x=make();x.other.market={hemaFast:98,hemaSlow:100};x.v.market.waveTrend1=0;x.v.market.momentum='Bearish';const a=evaluate(x,core);assert.equal(a.health,'WEAK');assert.equal(a.opportunity,'LEMAH');assert.equal(a.marketRisk,'TINGGI');});
test('stale feed does not fabricate data',()=>{const x=make();x.current=false;const a=evaluate(x,core);assert.equal(a.health,'NEUTRAL');assert.equal(a.phase,'PELAN TERAKHIR');assert.equal(a.unknown,8);assert.equal(a.nextTarget,null);});
test('retained plan cannot be called eligible',()=>{const x=make();x.reference=true;x.visual.mode='RETAINED';const a=evaluate(x,core);assert.notEqual(a.health,'STRONG');assert.equal(a.opportunity,'BELUM AKTIF');});
test('MT5 P/L scoped to selected pair; unavailable/stale/no positions hidden',()=>{const a={pod:{lastSeenAt:now},positions:[{symbol:'XAUUSD',profitUsd:2,updatedAt:now},{symbol:'BTCUSD',profitUsd:55,updatedAt:now},{symbol:'XAUUSD',profitUsd:-1,updatedAt:now}]};assert.deepEqual(pairPnl(a,'XAUUSD',now,core),{profit:1,count:2});assert.equal(pairPnl(a,'ETHUSD',now,core),null);a.positions[0].updatedAt=now-31000;assert.equal(pairPnl(a,'XAUUSD',now,core),null);});
test('shared Aurora assets require session, allowed role and GET; legacy admin routes remain protected',async()=>{
 const fs=require('fs'),vm=require('vm'),s=fs.readFileSync('server-analysis.js','utf8');const block=s.slice(s.indexOf('  const auroraAssets = {'),s.indexOf("  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/admin/owner')"));
 async function run(role,method='GET',auth=true,pathname='/aurora/fusion.js',handover=true){let response=null;const session=role&&handover?{user:{role}}:null;const fn=vm.runInNewContext('(async()=>{'+block+'})',{pathname,req:{method},res:{},AUTH_ENABLED:auth,sendJson:(r,c)=>response=c,requireSession:async()=>session||(response=role?403:401,null),requireRole:async(r,s,required)=>role===required&&session?session:(response=403,null),sendAuthAsset:(r,file)=>response=file});await fn();return response;}
 for(const role of ['admin','client','ib','viewer'])assert.equal(await run(role),'aurora-admin.js');
 assert.equal(await run(null),401);assert.equal(await run('client','GET',true,'/aurora/fusion.js',false),403);
 assert.equal(await run('unknown'),403);assert.equal(await run('admin','POST'),405);assert.equal(await run('admin','GET',false),503);assert.equal(await run('admin','GET',true,'/aurora/private.js'),404);
 assert.equal(await run('admin','GET',true,'/admin/aurora'),'aurora-admin.html');for(const role of ['client','ib','viewer'])assert.equal(await run(role,'GET',true,'/admin/aurora/fusion.js'),403);
});
test('all eligible signed-in roles receive Aurora and classic remains available',async()=>{
 const fs=require('fs'),vm=require('vm'),s=fs.readFileSync('server-analysis.js','utf8');const a=s.indexOf("  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/app') {");const b=s.indexOf("  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/analysis')",a);const block=s.slice(a,b);
 async function run(role,view,handed=true){let response=null;const fn=vm.runInNewContext('(async()=>{'+block+'})',{AUTH_ENABLED:true,req:{method:'GET'},res:{},pathname:'/app',url:new URL('https://example.test/app'+(view?'?view='+view:'')),requireSession:async()=>role&&handed?{user:{role}}:null,sendJson:(r,c)=>response=c,sendAuthAsset:(r,file)=>response=file});await fn();return response;}
 for(const role of ['admin','client','ib','viewer']){assert.equal(await run(role),'aurora-admin.html');assert.equal(await run(role,'classic'),'home.html');}
 assert.equal(await run(null),null);assert.equal(await run('client',null,false),null);assert.equal(await run('unknown'),403);
});
test('shared Aurora stays view-only, admin controls fail closed, viewer has no private MT5 summary',()=>{
 const fs=require('fs'),html=fs.readFileSync('aurora-admin.html','utf8'),js=fs.readFileSync('aurora-admin-cockpit.js','utf8'),s=fs.readFileSync('server-analysis.js','utf8');
 assert.ok(html.includes('href="/app?view=classic"'));assert.ok(!html.includes('src="/admin/aurora/'));assert.ok(html.includes('hidden data-aurora-admin-only href="/admin"'));assert.ok(html.includes('data-aurora-admin-only class="aurora-system-icon"'));assert.ok(html.includes('id="auroraMt5Summary" class="quick-mt5-summary"'));
 assert.ok(js.includes("link.hidden=role!=='admin'"));assert.ok(js.includes("!['admin','client','ib'].includes(role)"));assert.ok(html.includes('class="quick-order" inert'));assert.ok(html.includes('class="quick-auto-trade" inert'));assert.ok(js.includes("throw Error('AURORA_READ_ONLY')"));assert.ok(js.includes("classList.contains('aurora-admin'))return"));assert.ok(s.includes("session.user.role === 'viewer' && !['GET', 'HEAD'].includes(req.method)"));assert.ok(s.includes('autoTradeState.service.state(userId)'));assert.ok(s.includes('ACCOUNT_HANDOVER_REQUIRED'));
});

test('late genuine Pine data is shown as reference without enabling entry',()=>{const x=make();x.current=false;x.v.market.signalObservedAt=now-30000;x.other.market.signalObservedAt=now-40000;const a=evaluate(x,core);assert.equal(a.health,'NEUTRAL');assert.equal(a.phase,'CONTINUATION');assert.equal(a.support,8);assert.equal(a.opportunity,'BELUM AKTIF');assert.equal(a.marketRisk,'BELUM DISAHKAN');assert.equal(a.nextTarget.distance,2);});
test('future timestamp remains unavailable',()=>{const x=make();x.current=false;x.v.market.signalObservedAt=now+60000;const a=evaluate(x,core);assert.equal(a.unknown,8);assert.equal(a.historical,false);assert.equal(a.nextTarget,null);});

test('keeps previous STRONG and factor counts while disabling live entry on stale feed',()=>{const x=make();x.v.market.signalObservedAt=now-1000;const previous=evaluate(x,core);x.current=false;x.now=now+73*3600000;const a=evaluate({...x,previous},core);assert.equal(a.health,'STRONG');assert.equal(a.phase,'CONTINUATION');assert.equal(a.support,8);assert.equal(a.opportunity,'BELUM AKTIF');assert.equal(a.marketRisk,'BELUM DISAHKAN');});
test('price selects latest pair quote independent of selected timeframe and never marks stale live',()=>{const v=(tf,at,price,fresh,symbol='BTCUSD')=>({timeframe:tf,market:{symbol,price,signalObservedAt:at},fresh});const views=[v(1,now-2000,100,true),v(3,now-1000,102,true),v(1,now,999,true,'XAUUSD'),v(1,now+60000,999,true)];assert.equal(latestPrice(views,'BTCUSD',now,core).price,102);views[1].fresh=false;assert.equal(latestPrice(views,'BTCUSD',now,core).live,false);});

test('Aurora language is reversible presentation only and preserves trading identifiers',()=>{const {auroraText:t,translate}=require('../zencore-language');const cases=[['MARKET PHASE INTELLIGENCE','MARKET SEKARANG','MARKET CONDITIONS'],['STRONG','STRONG','STRONG'],['PULLBACK','PULLBACK','PULLBACK'],['Calon SELL · tunggu SOP','Calon SELL · TUNGGU SOP LULUS','Potential SELL · WAIT FOR CONDITIONS'],['6 sokong · 1 neutral · 0 lawan · 1 belum diterima','6 sokong · 1 neutral · 0 lawan · 1 tiada data','6 support · 1 neutral · 0 oppose · 1 unavailable'],['Pine TF3 · 21:50 MYT · 4s lalu','TF3 · 21:50 MYT · 4s lalu','TF3 · 21:50 MYT · 4s ago'],['BUY','BUY','BUY'],['TP1 · 25.00 USD','TP1 · 25.00 USD','TP1 · 25.00 USD'],['HARGA LIVE · PINE','HARGA LIVE','LIVE PRICE']];for(const [input,ms,en] of cases){assert.equal(t(input,'ms'),ms);assert.equal(t(input,'en'),en);}assert.equal(translate('Kekuatan setup'),'Setup strength');assert.equal(translate('STRONG'),'STRONG');});

test('Aurora removes fusion panel and still renders remaining market data',()=>{const fs=require('fs'),html=fs.readFileSync('aurora-admin.html','utf8'),css=fs.readFileSync('aurora-admin.css','utf8');assert.ok(!html.includes('data-aurora="fusion"'));assert.ok(html.includes('data-aurora="radar"'));assert.ok(css.includes('grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)'));const nodes=new Map(),node=()=>({dataset:{},classList:{toggle(){}},textContent:'',innerHTML:'',hidden:false});const card={querySelector(sel){const key=sel.match(/data-aurora="([^"]+)"/)[1];if(key.startsWith('fusion'))return null;if(!nodes.has(key))nodes.set(key,node());return nodes.get(key);}};global.window={ZenCoreDashboardLive:{...require('../dashboard-live-core'),...core}};try{require('../aurora-admin').update({...make(),card,symbol:'XAUUSD'});assert.ok(nodes.get('radar').innerHTML.includes('<circle'));assert.equal(nodes.get('reaction').textContent,'Potensi tembus ke atas');assert.equal(nodes.get('targetDistance').textContent,'TP1 · 2.00 USD');assert.ok(nodes.get('pnlBox').hidden);}finally{delete global.window;}});

test('market trend is independent of expired setup and uses real directional readings',()=>{const {marketTrend}=require('../aurora-admin'),x=make();x.v.market.symbol='XAUUSD';x.v.market.signalObservedAt=now-1000;x.other.market.symbol='XAUUSD';x.other.market.signalObservedAt=now-30000;x.v.market.waveTrend1=0;x.v.market.momentum='Bearish';x.visual={mode:'RETAINED',levels:{side:'SELL'}};x.stableView.directionalStrength.conditions.bias=null;const r=marketTrend(x,core);assert.equal(r.title,'HEMA BUY');assert.equal(r.notes,'HEMA BUY · WaveTrend SELL');assert.equal(r.buy,4);assert.equal(r.sell,2);assert.equal(r.unknown,0);x.other.market.symbol='BTCUSD';assert.equal(marketTrend(x,core).unknown,1);x.v.market.signalObservedAt=now+60000;assert.equal(marketTrend(x,core).unknown,6);});

test('Trend Check survives missing selected TF, consumes pushed feed, retains genuine input only',()=>{const {marketTrend}=require('../aurora-admin'),x=make();x.symbol='XAUUSD';x.v.market.symbol=x.symbol;x.v.market.signalObservedAt=now-1000;x.other.market.symbol=x.symbol;x.other.market.signalObservedAt=now-2000;x.other.timeframe=3;x.other.market.waveTrend1=4;x.other.market.waveTrend2=1;x.other.market.momentum='Bullish';x.other.market.strategyNormal={sop:{forecast:'BULLISH',advisor:{mtfOverall:'Strong Bull'}}};const full=marketTrend(x,core);assert.equal(full.unknown,0);const fallback=marketTrend({...x,v:{timeframe:1},trendViews:[x.other]},core);assert.equal(fallback.unknown,2);assert.equal(fallback.rows[2].tf,3);const remembered=marketTrend({...x,v:{timeframe:1},other:null,previousRows:full.rows},core);assert.equal(remembered.unknown,0);assert.ok(remembered.rows.every(r=>!r.fresh));const pushed=marketTrend({...x,v:{timeframe:1},trendViews:[{...x.v,timeframe:1}]},core);assert.equal(pushed.unknown,0);});

test('trend outlook separates present HEMA from future forecast and warns against momentum',()=>{
 const {marketTrend,trendOutlook}=require('../aurora-admin'),x=make();x.symbol='XAUUSD';x.v.fresh=true;x.v.market.symbol=x.symbol;x.v.market.signalObservedAt=now-1000;x.other.market.symbol=x.symbol;x.other.market.signalObservedAt=now-2000;
 x.v.market.strategyNormal.sop.forecast='BEARISH';x.v.market.strategyNormal.sop.advisor.dashboard.next3Bars='Bearish';
 const read=()=>trendOutlook(marketTrend(x,core),x,core);
 let r=read();assert.equal(r.current,'TREND NAIK');assert.equal(r.state,'TREND KUAT');assert.equal(r.future,'CENDERUNG TURUN');assert.equal(r.futureState,'BACAAN SEAARAH');assert.match(r.futureDetail,/reversal/);
 x.v.market.waveTrend1=0;r=read();assert.equal(r.state,'AWAS PULLBACK');
 x.other.market.hemaFast=99;r=read();assert.equal(r.state,'TF1 / TF3 TAK SEAARAH');
 x.v.market.strategyNormal.sop.advisor.dashboard.next3Bars='Bullish';r=read();assert.equal(r.future,'ARAH BERCAMPUR');
 x.v.fresh=false;r=read();assert.equal(r.state,'DATA TERAKHIR');assert.equal(r.futureState,'DATA TERAKHIR');
});
test('forecast cannot borrow other timeframe or pretend stale data are fresh',()=>{
 const {marketTrend,trendOutlook}=require('../aurora-admin'),x=make();x.symbol='XAUUSD';x.v={timeframe:1};x.other.timeframe=3;x.other.market.symbol=x.symbol;x.other.market.signalObservedAt=now-2000;x.other.market.strategyNormal={sop:{forecast:'BULLISH',advisor:{dashboard:{next3Bars:'Bullish'}}}};
 const r=trendOutlook(marketTrend(x,core),x,core);assert.equal(r.future,'TUNGGU DATA');assert.equal(r.state,'TF3 SAHAJA');
});
test('new Trend Check copy is bilingual',()=>{const {auroraText:t}=require('../zencore-language');assert.equal(t('TREND SEKARANG','en'),'CURRENT TREND');assert.equal(t('JANGKAAN TREND','en'),'TREND OUTLOOK');assert.equal(t('AWAS PULLBACK','en'),'PULLBACK RISK');});

test('radar classifies five market states and distinguishes missing or stale data',()=>{
 const {radarConclusion:r}=require('../aurora-admin');
 const t=(...values)=>({rows:values.map((value,i)=>value===null?null:{value,tf:i===1?3:1,fresh:true})});
 assert.equal(r(t('BUY','BUY','BUY','BUY','BUY'),1).label,'TREND BUY');
 assert.equal(r(t('SELL','SELL','SELL','SELL','SELL'),1).label,'TREND SELL');
 assert.equal(r(t('BUY','BUY','SELL','SELL','BUY'),1).label,'LIBAS SELL');
 assert.equal(r(t('SELL','SELL','BUY','BUY','SELL'),1).label,'LIBAS BUY');
 assert.equal(r(t('SELL','BUY','SELL','SELL','BUY'),1).label,'LIBAS SELL');
 assert.equal(r(t('BUY','SELL','BUY','SELL','BUY'),1).label,'BUY DAN SELL BERCAMPUR');
 assert.equal(r(t('BUY',null,'SELL','SELL','BUY'),1).status,'DATA BELUM LENGKAP');
 assert.equal(r(t(null,null,null,null,null),1).label,'MENUNGGU BACAAN PERTAMA');
 assert.equal(r(t('BUY',null,null,null,null),1).label,'CENDERUNG BUY');
 assert.equal(r(t('NEUTRAL',null,null,null,null),1).label,'PASARAN MENDATAR');
 const old=t('BUY','BUY','SELL','SELL','BUY');old.rows[1].fresh=false;assert.equal(r(old,1).status,'DATA TERAKHIR');assert.equal(r(old,1).shade,'wait');
 assert.equal(r(t('BUY','BUY','BUY','BUY','BUY'),3).live,false);
});
test('large radar has only a verdict, no indicator text list, and remains visible on mobile',()=>{const fs=require('fs'),h=fs.readFileSync('aurora-admin.html','utf8'),c=fs.readFileSync('aurora-admin.css','utf8');assert.ok(h.includes('data-aurora="radarConclusion"'));assert.ok(!h.includes('data-aurora="radarDetails"'));assert.ok(!h.includes('data-aurora="radarCount"'));assert.ok(c.includes('max-width:240px'));assert.ok(!c.includes('.aurora-radar{display:none}'));});


test('trend only flips after two consecutive confirmed candles with the same new reading',()=>{
 const {advanceTrend}=require('../aurora-admin');
 const bar=(side,idx)=>({side,bar:idx*60000,at:(idx+1)*60000,period:60000});
 let state=advanceTrend(null,bar('BUY',1));
 state=advanceTrend(state,bar('SELL',2));assert.equal(state.side,'BUY');assert.equal(state.pending,'SELL');
 assert.strictEqual(advanceTrend(state,bar('SELL',2)),state);
 assert.strictEqual(advanceTrend(state,bar('SELL',1)),state);
 state=advanceTrend(state,bar('NEUTRAL',3));assert.equal(state.side,'BUY');
 state=advanceTrend(state,bar('SELL',4));assert.equal(state.side,'BUY');
 state=advanceTrend(state,bar('SELL',5));assert.equal(state.side,'SELL');
 state=advanceTrend(state,bar('NEUTRAL',6));assert.equal(state.side,'SELL');
 state=advanceTrend(state,bar('NEUTRAL',7));assert.equal(state.side,'NEUTRAL');
});
test('incomplete and intrabar samples cannot confirm a trend and risk rises immediately',()=>{
 const {confirmedTrendSample,holdRisk}=require('../aurora-admin');
 const m={symbol:'XAUUSD',time:now-60000,signalObservedAt:now};
 const v={timeframe:1,market:m};
 assert.equal(confirmedTrendSample(v,'XAUUSD',now),null);
 const confirmed={...v,market:{...m,confirmed:true}};
 assert.equal(confirmedTrendSample(confirmed,'XAUUSD',now).closeAt,now);
 assert.equal(confirmedTrendSample(confirmed,'BTCUSD',now),null);
 assert.equal(confirmedTrendSample(confirmed,'XAUUSD',now+120001),null);
 assert.equal(confirmedTrendSample({...confirmed,market:{...confirmed.market,time:now-10000}},'XAUUSD',now),null);
 const risk=holdRisk(null,'TINGGI',true,now);
 assert.equal(risk.risk,'TINGGI');
 assert.equal(holdRisk(risk,'TERKAWAL',true,now+14999).risk,'TINGGI');
 assert.equal(holdRisk(risk,'TERKAWAL',true,now+15000).risk,'TERKAWAL');
 assert.equal(holdRisk(risk,'TERKAWAL',false,now+1000).risk,'BELUM DISAHKAN');
});

test('Aurora cards and radar share direction while live momentum can warn immediately',()=>{
 const {updateTrend}=require('../aurora-admin');
 const values={};
 const card={querySelector(selector){return {dataset:{},classList:{toggle(){}},set textContent(value){values[selector]=value;}};}};
 const base=Math.floor(now/180000)*180000;
 const view=(tf,side,at,confirmed=true)=>{
  const sign=side==='BUY'?1:-1;
  return {timeframe:tf,fresh:true,status:'LIVE',market:{symbol:'BTCUSD',confirmed,time:at-tf*60000,signalObservedAt:at,hemaFast:100+sign,hemaSlow:100,waveTrend1:sign,waveTrend2:0,momentum:side,strategyNormal:{sop:{advisor:{mtfOverall:side},forecast:side}}}};
 };
 const read=(t,v,other)=>updateTrend({symbol:'BTCUSD',tf:1,now:t,card,v,other,trendViews:[]},core);
 read(base,view(1,'BUY',base),view(3,'BUY',base));
 const label=k=>values['[data-aurora="'+k+'"]'];
 for(const k of ['radarConclusion','radarPhase','marketBias','marketBiasDetail'])assert.equal(label(k),'TREND BUY');
 read(base+10000,view(1,'SELL',base+10000,false),view(3,'BUY',base));
 assert.equal(label('radarConclusion'),'TREND BUY');
 assert.equal(label('trendState'),'LIBAS SELL');
});

test('setup strength requires price and live factors aligned, with early whipsaw warning',()=>{
 const {setupSummary}=require('../aurora-admin');
 const x=make(),result=evaluate(x,core),risk={risk:'TERKAWAL'};
 assert.equal(setupSummary(x,result,risk).label,'BUY · KUAT');
 const sell={...x,visual:{mode:'SOP',levels:{side:'SELL',entry:102,sl:105,tp1:100}}};
 assert.equal(setupSummary(sell,{...result,side:'SELL'},risk).label,'SELL · KUAT');
 assert.equal(setupSummary({...x,entryReady:false},result,risk).context,'Entry belum disahkan.');
 assert.equal(setupSummary({...x,score:55},result,risk).label,'BUY · BELUM KUAT');
 assert.equal(setupSummary(x,result,{risk:'TINGGI'}).label,'BUY · AWAS LIBAS');
 const chop=make();
 chop.v.market.strategyNormal.sop.entrySafety={chopBlocked:true};
 assert.equal(setupSummary(chop,result,risk).reason,'Pine kesan market berulang-alik.');
 const trend={rows:[{fresh:true,value:'BUY'},{fresh:true,value:'SELL'}]};
 assert.equal(setupSummary({...x,trend},result,risk).label,'BUY · AWAS LIBAS');
 const mixed={rows:[null,null,{fresh:true,tf:1,value:'SELL'}]};
 assert.equal(setupSummary({...x,trend:mixed},result,risk).reason,'WaveTrend melawan arah setup.');
 const early=make();
 early.v.market.open=102;
 assert.equal(setupSummary(early,{...result,votes:[1,1,1,0,1,1,1,1]},risk).reason,'Harga mula melawan arah setup, momentum belum menyokong.');
 assert.equal(setupSummary({...x,current:false},result,risk,{side:'BUY',tone:'positive'}).label,'BUY · KUAT TADI');
 assert.equal(setupSummary({...x,current:false},result,risk,{side:'SELL',tone:'negative'}).label,'SELL · AWAS LIBAS TADI');
 assert.equal(setupSummary({...x,current:false},result,risk).label,'ARAH BELUM DISAHKAN');
});

test('live Pine stream keeps latest chart, confirmed trend and authorized signal independent',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),{EventEmitter}=require('node:events');
 const module={exports:{}};
 const entryDecision=view=>view.market.entryEvent&&view.status==='LIVE'?{snapshot:{
  side:'SELL',entry:100,sl:103,tp1:98,entryAuthorizedAt:view.market.signalObservedAt}}:null;
 const deps={'./analysis-dual-model':{},'./market-retention':{retained:()=>true},'./trading-cockpit-model':{entryDecision}};
 vm.runInNewContext(fs.readFileSync('analysis-stream.js','utf8'),{module,require:key=>deps[key],Date,setImmediate,clearImmediate,setInterval,clearInterval});
 const {openAnalysisStream,liveSnapshot}=module.exports;
 const bus=new EventEmitter(),req=new EventEmitter(),res=new EventEmitter(),frames=[];
 res.writeHead=()=>{};res.write=frame=>{frames.push(JSON.parse(frame.split('data: ')[1]));return true;};
 const closeBar={symbol:'XAUUSD',timeframe:1,receivedAt:now-1000,signalObservedAt:now-1000,confirmed:true,price:100,feedChannel:'EXECUTION',entryEvent:true};
 const tick={...closeBar,receivedAt:now-500,signalObservedAt:now-500,confirmed:false,price:99,feedChannel:'DASHBOARD',
  setupMeta:{chartVisual:{zonePlan:{version:'ZC_CHART_ZONE_V1',mode:'NONE'}}}};
 const wrongPair={...tick,symbol:'BTCUSD',price:999};
 const nonNative={...tick,timeframe:3,price:999};
 const future={...tick,receivedAt:now+6000,signalObservedAt:now+6000,price:999};
 const stream=openAnalysisStream({req,res,bus,symbol:'XAUUSD',now:()=>now,timeframes:[1,3],live:true,fetchMarkets:async()=>[closeBar]});
 try{
  await new Promise(setImmediate);
  bus.emit('market',tick);bus.emit('market',wrongPair);bus.emit('market',nonNative);bus.emit('market',future);bus.emit('market',{...tick,signalObservedAt:now-1500,price:110});
  await new Promise(setImmediate);
  const latest=frames.at(-1);
  assert.equal(latest.views.length,1);
  assert.equal(latest.views[0].market.price,99);
  assert.equal(latest.confirmedViews[0].market.price,100);
  assert.equal(latest.signals[0].side,'SELL');
  const fallback=liveSnapshot('XAUUSD',[tick,closeBar,future],[1,3],now);
  assert.equal(fallback.views[0].market.price,99);
  assert.equal(fallback.signals[0].side,'SELL');
  const newerExecution={...closeBar,receivedAt:now,signalObservedAt:now,price:101};
  bus.emit('market',newerExecution);
  await new Promise(setImmediate);
  assert.equal(frames.at(-1).views[0].market.price,101);
  assert.equal(frames.at(-1).chartViews[0].market.setupMeta.chartVisual.zonePlan.mode,'NONE');
  assert.equal(liveSnapshot('XAUUSD',[tick,newerExecution],[1],now).chartViews[0].market.price,99);
  assert.equal(liveSnapshot('XAUUSD',[tick,closeBar],[1],now+30001).signals.length,0);
 }finally{stream.close();}
});

test('setup card displays strength, reason and reading time without the three guidance rows',()=>{
 const html=require('fs').readFileSync('aurora-admin.html','utf8');
 const card=html.slice(html.indexOf('data-aurora="healthBox"'),html.indexOf('class="scanner-strength-alert"'));
 for(const field of ['health','healthReason','healthSource'])assert.match(card,new RegExp('data-aurora="'+field+'"'));
 assert.doesNotMatch(card,/healthAction|lastGuide|healthReview|Apa perlu buat sekarang|Semak semula bila/);
});

test('exit panel gives guidance before TP1 and never activates its meter on incomplete or stale evidence',()=>{
 const {exitView}=require('../dashboard-live-core');
 const tf=1,symbol='XAUUSD';
 const view={symbol,timeframe:tf,status:'LIVE',market:{symbol,signalObservedAt:now,receivedAt:now,price:101}};
 const position={symbol,side:'BUY',entry:100,tp1:103,currentPrice:102,activeSl:97,updatedAt:now,ticket:11,volume:0.01,profitUsd:2};
 const account={pod:{lastSeenAt:now,accountMask:'1234'},connection:{online:true},positions:[position]};
 const before=exitView(view,null,account,null,{now});
 assert.equal(before.stage,'WAIT');
 assert.equal(before.label,'PANTAU BUY · SEBELUM TP1');
 assert.equal(before.profit,2);
 const noTarget=exitView(view,null,{...account,positions:[{...position,tp1:null}]},null,{now});
 assert.match(noTarget.reason,/TP1 belum dapat disahkan/);
 assert.equal(noTarget.stage,'WAIT');
 const reached=exitView(view,null,{...account,positions:[{...position,currentPrice:104}]},before.state,{now,feedLive:false});
 assert.equal(reached.label,'TP1 DAH CAPAI');
 assert.equal(reached.stage,'WAIT');
 assert.equal(reached.state.tp1Activated,true);
 const noPosition=exitView(view,null,{...account,positions:[]},reached.state,{now});
 assert.equal(noPosition.label,'TIADA POSISI TERBUKA');
 assert.equal(noPosition.state,null);
 const plan={mode:'SOP',sourceMode:'SOP',side:'SELL',levels:{entry:105,sl:108,tp1:103}};
 const reference={...view,chartPlan:plan,exitTp1:{status:'WAIT_TP1',key:'sell-setup'}};
 assert.equal(exitView(reference,null,null,null,{now}).label,'PANTAU SELL · SEBELUM TP1');
 assert.equal(exitView({...reference,exitTp1:{status:'BEFORE_TP1_SL',key:'sell-setup'}},null,null,null,{now}).label,'SL PELAN DISENTUH');
 const old=exitView({...reference,exitTp1:{status:'REACHED',key:'sell-setup'}},null,null,null,{now:now+26000,feedLive:false});
 assert.equal(old.stage,'WAIT');
 assert.equal(old.label,'PANDUAN EXIT TERAKHIR');
 assert.equal(old.guideAt,now);
 const {auroraText}=require('../zencore-language');
 assert.equal(auroraText(before.label,'en'),'MONITOR BUY · BEFORE TP1');
});

test('target progress remains visible while strength and entry status are assessed separately',()=>{
 const live=require('../dashboard-live-core'),{setupSummary}=require('../aurora-admin');
 const levels={side:'BUY',entry:3616.195,sl:3613.195,tp1:3617.695,tp2:3619.195,tp3:3620.695,tp4:3622.195,tp5:3624.195};
 const visual={mode:'RETAINED',levels};
 const progress=live.planProgress(visual,3621.220);
 assert.deepEqual(progress,{side:'BUY',level:'TP3'});
 const x=make();
 x.v.market.price=3621.220;
 x.v.market.strategyNormal.lifecycleState='EVENT_EXPIRED';
 x.visual=visual;
 x.entryReady=false;
 x.verdict={title:'SETUP TAMAT · BUY',tone:'high'};
 const assessment=evaluate(x,core);
 const summary=setupSummary({...x,progress},assessment,{risk:assessment.marketRisk});
 assert.equal(summary.label,'BUY · KUAT');
 assert.equal(summary.context,'Harga dah capai TP3. Entry asal dah tamat.');
 assert.equal(setupSummary({...x,progress},assessment,{risk:'TINGGI'}).label,'BUY · AWAS LIBAS');
 const sell={mode:'SOP',levels:{side:'SELL',entry:100,sl:103,tp1:98,tp2:96,tp3:94}};
 assert.equal(live.planProgress(sell,96).level,'TP2');
 assert.equal(live.planProgress(sell,104).level,'SL');
 assert.equal(live.planProgress({...visual,mode:'CANDIDATE'},3621.220),null);
 assert.equal(live.planProgress(visual,3616.20),null);
 const {auroraText}=require('../zencore-language');
 assert.equal(auroraText('BUY · HARGA DAH CAPAI TP3','en'),'BUY · PRICE REACHED TP3');
});

test('Trend Check keeps its last genuine direction and forecast through a feed gap',()=>{
 const {updateTrend}=require('../aurora-admin');
 const values={},card={querySelector(selector){return {dataset:{},classList:{toggle(){}},set textContent(text){values[selector]=text;}};}};
 const base=Math.floor(now/180000)*180000;
 const view=(tf,side,at)=>{
  const sign=side==='BUY'?1:-1;
  return {timeframe:tf,fresh:true,status:'LIVE',market:{symbol:'XAUUSD',confirmed:true,time:at-tf*60000,signalObservedAt:at,
   hemaFast:100+sign,hemaSlow:100,waveTrend1:sign,waveTrend2:0,momentum:side,
   strategyNormal:{sop:{forecast:side,advisor:{mtfOverall:side,dashboard:{next3Bars:side}}}}}};
 };
 const read=(t,v,other)=>updateTrend({symbol:'XAUUSD',tf:3,now:t,card,v,other,trendViews:[]},{...core,displayFresh:(view,at)=>view?.fresh&&at-view.market.signalObservedAt<=25000});
 const get=k=>values['[data-aurora="'+k+'"]'];
 read(base,view(3,'BUY',base),view(1,'SELL',base));
 assert.equal(get('radarPhase'),'TREND BUY');
 assert.equal(get('futureDirection'),'CENDERUNG NAIK');
 read(base+720000,null,null);
 assert.equal(get('radarPhase'),'TREND BUY');
 assert.equal(get('trendState'),'DATA TERAKHIR');
 assert.equal(get('futureDirection'),'CENDERUNG NAIK');
 assert.equal(get('futureState'),'DATA TERAKHIR');
 assert.match(get('futureStamp'),/MYT/);
 read(base+900000,view(3,'SELL',base+900000),view(1,'SELL',base+900000));
 assert.equal(get('radarPhase'),'TREND SELL');
 assert.equal(get('futureDirection'),'CENDERUNG TURUN');
});

test('a new Pine candidate leaves the last verified SOP entry and targets in the chart',()=>{
 const {rememberPlan,mergePlanState,displayPlan}=require('../indicator-chart-core');
 const sop={mode:'SOP',side:'BUY',plan:{entry:3616.195,sl:3613.195,tp1:3617.695,tp2:3619.195,tp3:3620.695,tp4:3622.195,tp5:3624.195}};
 const calon={mode:'CANDIDATE',side:'SELL',plan:{entry:3613.470,sl:3616.470,tp1:3611.970,tp2:3610.470,tp3:3608.970,tp4:3607.470,tp5:3605.470}};
 const point=(chartOverlay,overlayObservedAt)=>({chartOverlay,overlayObservedAt});
 const lastSop=rememberPlan(null,point(sop,now-2000),now);
 const candidate=rememberPlan(null,point(calon,now-1000),now);
 assert.equal(displayPlan(candidate,now).mode,'CANDIDATE');
 for(const combined of [rememberPlan(lastSop,point(calon,now-1000),now),mergePlanState(lastSop,candidate),mergePlanState(candidate,lastSop)]){
  const shown=displayPlan(combined,now);
  assert.equal(shown.side,'BUY');
  assert.deepEqual(shown.plan,sop.plan);
  assert.equal(shown.retained,true);
  assert.equal(shown.observedAt,now-2000);
  const verified=rememberPlan(combined,point({...calon,mode:'SOP'},now),now);
  assert.equal(displayPlan(verified,now).side,'SELL');
  assert.equal(displayPlan(verified,now).retained,false);
  assert.deepEqual(displayPlan(mergePlanState(verified,candidate),now).plan,calon.plan);
 }
});

test('chart follows Pine clear and candidate modes while retaining the locked SOP',()=>{
 const C=require('../indicator-chart-core');
 const buy={mode:'SOP',side:'BUY',plan:{entry:3616.195,sl:3613.195,tp1:3617.695,tp2:3619.195,tp3:3620.695,tp4:3622.195,tp5:3624.195}};
 const sell={mode:'CANDIDATE',side:'SELL',plan:{entry:3612.690,sl:3615.690,tp1:3611.190,tp2:3609.690,tp3:3608.190,tp4:3606.690,tp5:3604.690}};
 const old=C.rememberPlan(null,{overlayObservedAt:now-30000,chartOverlay:buy},now);
 const state=C.rememberPlan(old,{overlayObservedAt:now,chartOverlay:null},now);
 const p={close:3603.585,observedAt:now,hema20:3606,hema40:3608,overlayObservedAt:now,chartOverlay:null};
 let display=C.chartDisplay(state,null,[p],now);
 assert.equal(display.overlay,null);
 assert.deepEqual(C.displayPlan(state,now).plan,buy.plan);
 assert.equal(display.ended,true);
 assert.equal(display.stopped,true);
 assert.equal(display.direction,'SELL');
 assert.equal(display.previous.plan.entry,buy.plan.entry);
 assert.equal(C.chartDisplay(state,null,[p],now+26000).overlay,null);
 const candidate=C.rememberPlan(state,{...p,chartOverlay:sell,close:3611.065},now);
 display=C.chartDisplay(candidate,null,[p],now);
 assert.equal(display.overlay.mode,'CANDIDATE');
 assert.deepEqual(display.overlay.plan,sell.plan);
 const verified={...sell,mode:'SOP'};
 const lastSell=C.rememberPlan(null,{overlayObservedAt:now-2000,chartOverlay:verified},now);
 const endedSell=C.rememberPlan(lastSell,{overlayObservedAt:now,chartOverlay:null},now);
 const atTp5=C.chartDisplay(endedSell,null,[{...p,close:3603.915}],now);
 assert.equal(atTp5.ended,true);
 assert.equal(atTp5.stopped,false);
 assert.equal(atTp5.overlay,null);
 assert.deepEqual(C.displayPlan(endedSell,now).plan,sell.plan);
 assert.equal(C.chartDisplay(null,null,[p],now).overlay,null);
 const late=C.rememberPlan(state,{overlayObservedAt:now-500,chartOverlay:verified},now);
 assert.equal(late.stateAt,now);
 assert.equal(C.displayPlan(late,now).side,'SELL');
 assert.equal(C.displayPlan(late,now).retained,true);
 assert.equal(C.displayPlan(C.rememberPlan(late,{overlayObservedAt:now+100,chartOverlay:verified},now),now).retained,false);
});

test('accepted active native Pine feed provides exact SOP levels when ChartSync is absent',()=>{
 const C=require('../indicator-chart-core');
 const market={symbol:'XAUUSD',timeframe:'1',time:now-60000,signalObservedAt:now,open:3612.64,high:3612.64,low:3610.955,close:3611.065,
  entry:3612.690,initialSl:3615.690,tp1:3611.190,tp2:3609.690,tp3:3608.190,tradeActive:true,tradeIsBuy:false,
  setupMeta:{entryPolicyVersion:'PINE_NATIVE_SOLID_ENTRY_V7',completedAt:now-20000,solidSide:'SELL',chartVisual:{tp4:3606.690,tp5:3604.690}}};
 const chart=C.displayPlan(C.rememberPlan(null,C.point(market),now),now);
 assert.equal(chart.mode,'SOP');
 assert.equal(chart.side,'SELL');
 assert.deepEqual(chart.plan,{entry:3612.690,sl:3615.690,tp1:3611.190,tp2:3609.690,tp3:3608.190,tp4:3606.690,tp5:3604.690});
 assert.equal(C.point({...market,tradeActive:false}).chartOverlay,undefined);
 assert.equal(C.point({...market,setupMeta:{...market.setupMeta,chartVisual:{zonePlan:{version:'ZC_CHART_ZONE_V1',mode:'NONE'}}}}).chartOverlay,null);
 assert.equal(C.point({...market,setupMeta:{...market.setupMeta,chartVisual:{}}}).chartOverlay.plan.tp5,undefined);
 const compact={...market,setupMeta:{...market.setupMeta,exitLockVersion:'TF1_XAU_FIXED_STEPLOCK_V5',chartVisual:{}}};
 const restored=C.point(compact).chartOverlay.plan;
 assert.deepEqual(restored,{entry:3612.690,sl:3615.690,tp1:3611.190,tp2:3609.690,tp3:3608.190,tp4:3606.690,tp5:3604.690});
 assert.equal(C.point({...compact,tp3:3608.180}).chartOverlay.plan.tp5,undefined);
 const exact=C.point({...compact,setupMeta:{...compact.setupMeta,chartVisual:{tp4:3606.6,tp5:3604.6}}}).chartOverlay.plan;
 assert.equal(exact.tp5,3604.6);
 const btc={...compact,symbol:'BTCUSD',entry:90000,initialSl:90050,tp1:89990,tp2:89980,tp3:89970,
  setupMeta:{...compact.setupMeta,exitLockVersion:'BTC_ATR_STEPLOCK_V2'}};
 assert.equal(C.point(btc).chartOverlay.plan.tp5,89950);

});

test('confirmed chart levels withstand Pine revisions and late history until a distinct setup',()=>{
 const C=require('../indicator-chart-core');
 const startedAt=Math.floor(now/60000)*60000-60000;
 const plan={entry:3010,sl:3007,tp1:3011.5,tp2:3013,tp3:3014.5,tp4:3016,tp5:3018};
 const first={mode:'SOP',side:'BUY',timeframe:'1',startedAt,plan,zone:[3007.5,3009]};
 const moved={...first,nativeFeed:true,startedAt:startedAt+12000,
  plan:Object.fromEntries(Object.entries(plan).map(([name,value])=>[name,value+2])),zone:[3009.5,3011]};
 const observation=(chartOverlay,overlayObservedAt)=>({chartOverlay,overlayObservedAt});
 const locked=C.rememberPlan(null,observation(first,now-1500),now);
 const revised=C.rememberPlan(locked,observation(moved,now-500),now);
 const newerHistory=C.rememberPlan(null,observation(moved,now),now);
 for(const state of [revised,C.mergePlanState(revised,newerHistory)]) {
  assert.deepEqual(C.displayPlan(state,now).plan,first.plan);
  assert.deepEqual(C.displayPlan(state,now).zone,first.zone);
  assert.equal(C.displayPlan(state,now).retained,false);
 }
 const next={...first,startedAt:startedAt+60000,plan:moved.plan};
 const confirmed=C.rememberPlan(revised,observation(next,now-100),now);
 assert.deepEqual(C.displayPlan(confirmed,now).plan,next.plan);
 assert.deepEqual(C.displayPlan(C.rememberPlan(confirmed,observation(first,now),now),now).plan,next.plan);
});

test('Choppiness Index hides chart plan at 61.8 and restores exactly the locked levels',()=>{
 const C=require('../indicator-chart-core');
 const plan={entry:3010,sl:3007,tp1:3011.5,tp2:3013,tp3:3014.5,tp4:3016,tp5:3018};
 const overlay={mode:'SOP',side:'BUY',plan,startedAt:now-21000,zone:[3007.5,3009]};
 const state=C.rememberPlan(null,{chartOverlay:overlay,overlayObservedAt:now-1000},now);
 const market={signalObservedAt:now,strategyNormal:{sop:{advisor:{dashboard:{chop:61.8}}}}};
 const display=C.chartDisplay(state,market,[],now);
 assert.equal(display.chop.sideways,true);
 assert.equal(display.chop.index,61.8);
 assert.equal(display.overlay,null);
 const gone=C.chartDisplay(state,null,[{chopIndex:64,observedAt:now-26000}],now);
 assert.equal(gone.chop.stale,true);
 assert.equal(gone.overlay,null);
 const calm=C.chartDisplay(state,{signalObservedAt:now,chopIndex:61.79},[{chopIndex:73,observedAt:now-1000}],now);
 assert.equal(calm.chop.sideways,false);
 assert.deepEqual(calm.overlay.plan,plan);
 assert.deepEqual(calm.overlay.zone,overlay.zone);
 assert.equal(C.chartDisplay(state,{signalObservedAt:now,chopIndex:101},[],now).chop,null);
 const {auroraText}=require('../zencore-language');
 assert.equal(auroraText('MARKET ALERT · MARKET SIDEWAY','en'),'MARKET ALERT · SIDEWAYS MARKET');
 const bar={time:Math.floor(now/60000)*60000,timeframe:'1',open:3010,high:3011,low:3009,close:3010};
 const merged=C.merge([{...bar,observedAt:now-1000,confirmed:true,chopIndex:55}],{...bar,observedAt:now,chopIndex:68},'1',now);
 assert.equal(merged[0].confirmed,true);
 assert.equal(C.chartDisplay(state,null,merged,now).overlay,null);
});

test('Pine candle color and cleared zone survive a newer compact packet for the same bar',()=>{
 const C=require('../indicator-chart-core');
 const time=Math.floor(now/60000)*60000;
 const market={symbol:'XAUUSD',timeframe:'1',time,open:3010,high:3012,low:3009,close:3010,
  entry:3010,initialSl:3007,tp1:3011.5,tp2:3013,tp3:3014.5,tradeActive:true,tradeIsBuy:true,
  setupMeta:{entryPolicyVersion:'PINE_NATIVE_SOLID_ENTRY_V7',completedAt:now-10000,solidSide:'BUY'}};
 const direct=C.point({...market,hema20:3009,hema40:3006,signalObservedAt:now-1000,setupMeta:{...market.setupMeta,chartVisual:{
  barColor:[8,153,129,0],zonePlan:{version:'ZC_CHART_ZONE_V1',mode:'NONE'}}}});
 const compact=C.point({...market,hema20:3030,hema40:3020,close:3011,confirmed:true,signalObservedAt:now});
 const points=C.merge([direct],compact,'1',now);
 assert.equal(points[0].close,3011);
 assert.equal(points[0].hema20,3009);
 assert.equal(points[0].hema40,3006);
 assert.equal(points[0].barColor,'rgba(8,153,129,1)');
 assert.equal(points[0].chartOverlay,null);
 for(const observations of [[direct,compact],[compact,direct]]){
  const state=observations.reduce((prev,value)=>C.rememberPlan(prev,value,now),null);
  assert.equal(C.chartDisplay(state,null,points,now).overlay,null);
 }
});

test('BTCUSD card matches the Pine chart without changing the locked SOP used by exit guidance',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),Chart=require('../indicator-chart-core');
 const load={exports:{}};
 let snapshot={candles:[],planState:null};
 const deps={'./analysis-dual-model':{},'./analysis-execution-contract':{},'./pine-direct-entry':{},
  './indicator-chart-core':Chart,'./indicator-chart-history':{history:{snapshot:()=>snapshot}}};
 vm.runInNewContext(fs.readFileSync('trading-cockpit-model.js','utf8'),{module:load,require:module=>deps[module]});
 const {visibleChartPlan}=load.exports;
 const startedAt=now-120000;
 const buy={mode:'SOP',side:'BUY',startedAt,plan:{entry:50000,sl:49965,tp1:50035,tp2:50070,tp3:50105,tp4:50140,tp5:50175}};
 const sell={mode:'CANDIDATE',side:'SELL',startedAt:now-1000,plan:{entry:49980,sl:50010,tp1:49950,tp2:49920,tp3:49890,tp4:49860,tp5:49830}};
 const state=Chart.rememberPlan(null,{chartOverlay:buy,overlayObservedAt:now-2000},now);
 snapshot={...snapshot,planState:state};
 assert.deepEqual(visibleChartPlan({timeframe:1},'BTCUSD',now).levels,buy.plan);
 snapshot={...snapshot,planState:Chart.rememberPlan(state,{chartOverlay:sell,overlayObservedAt:now-1000},now)};
 assert.deepEqual(visibleChartPlan({timeframe:1},'BTCUSD',now).levels,sell.plan);
 assert.deepEqual(visibleChartPlan({timeframe:1},'BTCUSD',now,{forExit:true}).levels,buy.plan);
 assert.deepEqual(visibleChartPlan({timeframe:1},'XAUUSD',now).levels,buy.plan);
 snapshot={...snapshot,planState:Chart.rememberPlan(snapshot.planState,{chartOverlay:null,overlayObservedAt:now},now)};
 assert.equal(visibleChartPlan({timeframe:1},'BTCUSD',now).mode,'NONE');
 assert.deepEqual(visibleChartPlan({timeframe:1},'BTCUSD',now,{forExit:true}).levels,buy.plan);
 snapshot={...snapshot,planState:state,candles:[{chopIndex:62,observedAt:now}]};
 assert.equal(visibleChartPlan({timeframe:1},'BTCUSD',now).mode,'NONE');
});
