(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ZenCoreDashboardLive=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const number=v=>v===null||v===undefined||v===''?null:Number.isFinite(Number(v))?Number(v):null;
 function fresh(view,now=Date.now()){
  const m=view?.market,received=number(m?.receivedAt),observed=number(m?.signalObservedAt)??received,limit=Number(view?.timeframe)!==15?60000:30000;
  return view?.status==='LIVE'&&received>0&&observed>0&&now-received>=-5000&&now-received<=limit&&now-observed>=-5000&&now-observed<=limit;
 }
 // Execution guidance and chart freshness remain strict; the dashboard retains the last plan separately.
 function displayFresh(view,now=Date.now()){
  const m=view?.market,at=number(m?.signalObservedAt)??number(m?.receivedAt);
  return fresh(view,now)&&now-at<=25000;
 }
 function available(view,now=Date.now()){
  const m=view?.market,received=number(m?.receivedAt),observed=number(m?.signalObservedAt)??received;
  return !!m&&received>0&&observed>0&&now-received>=-5000&&now-observed>=-5000&&
   now-received<=180000&&now-observed<=180000&&view.status!=='INVALID_TIME';
 }
 function latestView(polled,pushed){
  if(!pushed?.market)return polled;
  if(!polled?.market)return {...polled,...pushed,entryReady:pushed.entryReady===true};
  const at=view=>number(view.market.signalObservedAt)??number(view.market.receivedAt)??0;
  return at(pushed)>at(polled)?{...polled,...pushed,entryReady:pushed.entryReady===true,entryReadyUntil:pushed.entryReadyUntil,scannerPlan:pushed.scannerPlan}:polled;
 }
 // Stable summary uses a confirmed candle; live risk, SOP and prices are separate.
 function stableDirection(previous,view,now=Date.now()){
  if(!displayFresh(view,now))return previous??null;
  const m=view.market,at=number(m.signalObservedAt)??number(m.receivedAt);
  const bar=number(m.sourceBarTime??m.time)??at;
  const confirmed=m.confirmed===true||m.feedMode==='BAR-CLOSE';
  if(previous&&at<=previous.at)return previous;
  // Do not let every tick replace the displayed directional forecast.
  if(previous&&!confirmed&&now-previous.at<=Math.max(180000,Number(view.timeframe)*180000))return previous;
  if(previous&&confirmed&&previous.confirmed&&bar<=previous.bar)return previous;
  return {view,at,bar,confirmed};
 }
 function mergeDashboardView(previous,incoming){
  if(!previous?.market)return incoming;
  if(!incoming?.market||incoming.status==='INVALID_TIME')return {...previous,chartPlan:incoming?.chartPlan??previous.chartPlan,status:'STALE'};
  const t=v=>number(v?.market?.signalObservedAt)??number(v?.market?.receivedAt)??0;
  if(t(incoming)<t(previous))return previous;
  return incoming;
 }
 function chartPresentation(view,scan){
  const visual=view?.chartPlan;
  if(!visual)return {levels:scan.levels,mode:'LEGACY'};
  if(visual.mode==='NONE')return {levels:{},mode:'NONE'};
  if(!['SOP','CANDIDATE','RETAINED'].includes(visual.mode)||!['BUY','SELL'].includes(visual.side))return {levels:{},mode:'NONE'};
  return {levels:{...visual.levels,side:visual.side},mode:visual.mode};
 }
 // Compare the current price with the visible plan. This is not broker execution history.
 function planProgress(visual,price){
  if(!['SOP','RETAINED'].includes(visual?.mode)||!(number(price)>0))return null;
  const levels=visual.levels??{},side=levels.side,sign=side==='BUY'?1:side==='SELL'?-1:0;
  const entry=number(levels.entry),sl=number(levels.sl),tp1=number(levels.tp1);
  if(!sign||!(entry>0&&sl>0&&tp1>0)||sign*(entry-sl)<=0||sign*(tp1-entry)<=0)return null;
  if(sign*(price-sl)<=0)return {side,level:'SL'};
  let prior=entry,level=null;
  for(let i=1;i<=5;i++){
   const target=number(levels['tp'+i]);
   if(!(target>0)||sign*(target-prior)<=0||sign*(price-target)<0)break;
   level='TP'+i;
   prior=target;
  }
  return level?{side,level}:null;
 }
 // Only presentation: the Pine chart plan is the common source of direction.
 function visualSetup(view,scan,{live=false,entryReady=false,strength=null}={}){
  const visual=chartPresentation(view,scan);
  if(visual.mode==='LEGACY')return null;
  const plan=visual.levels,side=plan.side??null,n=view?.market?.strategyNormal;
  const matched=!!side&&side===n?.side&&['entry','sl','tp1'].every(k=>number(plan[k])>0&&Math.abs(number(plan[k])-number(scan.levels[k]))<1e-8&&Math.abs(number(plan[k])-number(n?.plan?.[k]))<1e-8);
  const aligned=visual.mode==='SOP'&&matched;
  const readings=[['HEMA',scan.readings.hema],['WaveTrend',scan.readings.wave]].filter(([,v])=>v&&v!=='—').map(([k,v])=>k+' '+v);
  const score=side?number(strength?.[side.toLowerCase()]):null;
  const heading=visual.mode==='RETAINED'?'Pelan '+side+' terakhir · tunggu setup baharu':
   visual.mode==='CANDIDATE'?'Calon '+side+' · tunggu SOP':visual.mode==='NONE'?'Tunggu zone Pine baharu':
   'Setup '+side+' · '+(live?'tunggu pengesahan':'pelan terakhir');
  const detail=(visual.mode==='RETAINED'?'Pelan terakhir dikekalkan sebagai rujukan sahaja.':
   visual.mode==='CANDIDATE'?'Paras calon Pine, belum sah untuk entry.':visual.mode==='NONE'?'Pine belum melukis pelan baharu.':
   'Pelan Pine belum sepadan dengan pengesahan entry.')+
   (readings.length?' · '+readings.join(' · '):'')+(live?'':' · Data Pine lewat.');
  return {side,plan,aligned,heading,detail,next:'Tunggu SOLID baharu dan SOP lulus pada timeframe ini.',
   score:score!==null&&score>=0&&score<=100?Math.round(score):null,
   entryReady:aligned&&live&&entryReady};
 }
 function context(view,now=Date.now()){
  if(!available(view,now))return null;
  const m=view.market,n=m.strategyNormal||{},s=n.sop||{},advisor={...m.dashboard,...s.advisor};
  const wt1=number(m.waveTrend1),wt2=number(m.waveTrend2);
  const fast=number(m.hemaFast??m.hema20),slow=number(m.hemaSlow??m.hema40);
  const momentum=m.momentum||advisor.momentum||(wt1===null||wt2===null?'—':wt1>wt2?'Bullish':wt1<wt2?'Bearish':'Mendatar');
  const trend=m.marketStructure||advisor.trend||advisor.dashboard?.structure||
   (fast===null||slow===null?'—':fast>slow?'Bullish':fast<slow?'Bearish':'Mendatar');
  const reason=n.reason||'Tunggu pengesahan setup Pine.';
  const coach=typeof advisor.aiCoach==='string'?advisor.aiCoach.match(/\[NASIHAT\]\s*:[ \t]*([^\r\n]+)/i)?.[1]:null;
  const forecast=s.forecast||'—';
  const ageSeconds=Math.max(0,Math.floor((now-(number(m.signalObservedAt)??number(m.receivedAt)))/1000));
  const pineScore=number(m.setupMeta?.entryQuality?.score);
  return {momentum,trend,ageSeconds,
   score:pineScore!==null&&pineScore>=0&&pineScore<=100?pineScore:null,
   guide:m.proTip||advisor.proTip||reason,
   summary:advisor.mtfSummary||('SOLID '+(n.side||'—')+' · HEMA '+trend+' · Momentum '+momentum+' · Forecast '+forecast),
   advice:advisor.advice||coach||reason};
 }
 function quote(views,now=Date.now()){
  return views.filter(v=>fresh(v,now)&&number(v.market?.price)>0).sort((a,b)=>(number(b.market.signalObservedAt)??number(b.market.receivedAt))-(number(a.market.signalObservedAt)??number(a.market.receivedAt))||Number(a.timeframe)-Number(b.timeframe))[0]||null;
 }
 function lastQuote(views,now=Date.now()){
  let newest=null;
  const keep=(price,at,timeframe)=>{
   if(number(price)>0&&number(at)>0&&at<=now+5000&&now-at<=5*60*60*1000&&(!newest||at>newest.at))
    newest={price:Number(price),at:Number(at),timeframe};
  };
  for(const view of views){
   if(view?.status==='INVALID_TIME')continue;
   const market=view?.market;
   if(market)keep(market.price,market.signalObservedAt??market.receivedAt,view.timeframe);
   if(view?.lastChartQuote)keep(view.lastChartQuote.price,view.lastChartQuote.at,view.timeframe);
  }
  return newest;
 }
 function createTape(){let samples=[];return {
  push(view){const price=number(view?.market?.price),at=number(view?.market?.signalObservedAt)??number(view?.market?.receivedAt);if(!(price>0&&at>0))return null;
   const last=samples.at(-1);if(last&&at<=last.at)return null;
   const point={price,at,timeframe:view.timeframe,delta:last?price-last.price:null};samples.push(point);samples=samples.slice(-60);return point;
  },points(){return samples.slice();}
 };}
 function sparkline(points,width=620,height=150){
  if(points.length<2)return '';
  const min=Math.min(...points.map(p=>p.price)),max=Math.max(...points.map(p=>p.price)),range=max-min;
  const start=points[0].at,end=points.at(-1).at;
  return points.map((p,i)=>`${i?'L':'M'}${(12+(p.at-start)/Math.max(1,end-start)*(width-24)).toFixed(2)},${(range?height-12-(p.price-min)/range*(height-24):height/2).toFixed(2)}`).join(' ');
 }
 function pineAnalysis(view,now=Date.now()){
  if(!fresh(view,now))return ['Menunggu data Pine segar.'];
  const m=view.market,n=m.strategyNormal||{},s=n.sop||{},side=['BUY','SELL'].includes(n.side)?n.side:'—';
  const open=number(m.open),close=number(m.close),fast=number(m.hemaFast??m.hema20),slow=number(m.hemaSlow??m.hema40);
  const candle=open===null||close===null?'—':close>open?'bullish':close<open?'bearish':'doji';
  const hema=fast===null||slow===null?'—':fast>slow?'hijau':fast<slow?'merah':'mendatar';
  const rsi=number(m.rsi),score=number(s.marketPower),forecast=s.forecast||'—';
  return ['SOLID '+side+' '+(n.solid===true?'aktif':n.solid===false?'tidak aktif':'—')+' • Candle '+candle+' • HEMA '+hema,
   'RSI '+(rsi===null?'—':rsi.toFixed(1))+' • Momentum '+(typeof m.momentum==='string'&&m.momentum.trim()?m.momentum:'—'),
   'Forecast '+forecast+' • Skor '+(score!==null&&score>=0&&score<=100?score+'/100':'—')];
 }
 function accountOverview(a,now=Date.now()){
  const account=a?.hostedAccount??a?.pod;
  const last=account?.lastSeenAt;
  const serverNow=Number.isFinite(a?.generatedAt)?a.generatedAt:now;
  const age=Number.isFinite(last)&&last>0?serverNow-last:null;
  const recent=age!==null&&age>=-5000&&age<=30000&&a?.connection?.online===true;
  const positions=recent&&Array.isArray(a.positions)?a.positions:null;
  const snapshotStatus=positions?(age<=15000?'FRESH':'DELAYED'):!a?'UNAVAILABLE':
   age!==null&&!recent?'STALE':'WAITING';
  const sum=key=>positions&&positions.every(p=>typeof p[key]==='number'&&Number.isFinite(p[key]))?positions.reduce((n,p)=>n+p[key],0):null;
  return {account:account?.accountMask||'—',server:account?.serverMask||'Belum dipautkan',
   count:positions?positions.length:null,lot:sum('volume'),floating:sum('profitUsd'),lastSeen:age===null?null:last,
   ageSeconds:age===null?null:Math.max(0,Math.floor(age/1000)),snapshotStatus,
   tf1:positions?positions.filter(p=>(p.strategyMode||'TF2_SCALPING')==='TF2_SCALPING').length:null,
   tf15:positions?positions.filter(p=>p.strategyMode==='TF15_INTRA').length:null};
 }
 function pineEvidence(m={},side){
  const n=m.strategyNormal??{},s=n.sop??{},meta=m.setupMeta??{},advisor=s.advisor??meta.dashboardAi??{};
  const dashboard=advisor.dashboard??m.dashboard??{},signals=advisor.chartSignals??{},management=m.positionManagement??{};
  const fmt=value=>number(value)===null?'—':number(value).toLocaleString('en-US',{maximumFractionDigits:3});
  const label=value=>typeof value==='string'&&value.trim()?value.trim():'—';
  const change=(a,b,up,down)=>number(a)===null||number(b)===null?'—':number(a)>number(b)?up:number(a)<number(b)?down:'Mendatar';
  const state=value=>value===true?'Lulus':value===false?'Tunggu':'—';
  const move=(name,buy,sell)=>side==='BUY'?buy?name:'':side==='SELL'?sell?name:'':'';
  const bar=s.currentBar??m;
  const open=number(bar.open),close=number(bar.close);
  const wt1=m.waveTrend1??s.hema1?.waveTrend1,wt2=m.waveTrend2??s.hema1?.waveTrend2;
  const hema=change(m.hemaFast??m.hema20,m.hemaSlow??m.hema40,'BUY','SELL');
  const wave=change(wt1,wt2,'BUY','SELL');
  const forecast=label(s.forecast??m.normal3Forecast);
  const checklist=[
   ['WaveTrend',m.normal3Sop1],['Harga vs Basis',m.normal3Sop2],['Trend HEMA',m.normal3Sop3],
   ['Warna candle',m.normal3Sop4],['HEMA rujukan',m.normal3Sop5]
  ];
  const against=[move('HEMA',hema==='SELL',hema==='BUY'),move('WaveTrend',wave==='SELL',wave==='BUY'),
   move('Forecast',/^BEARISH/i.test(forecast),/^BULLISH/i.test(forecast))].filter(Boolean);
  const setupSide=['BUY','SELL'].includes(side)?side:null;
  const sameSopSide=!!setupSide&&(!m.normal3Side||m.normal3Side===side);
  const failed=sameSopSide?checklist.filter(([,pass])=>pass===false).map(([name])=>name):[];
  const activeSignals=[
   signals.primaryBuy===true?'Primary BUY':'',signals.primarySell===true?'Primary SELL':'',
   signals.solidPulse===true?'SOLID':'',signals.momentumBuy===true?'Momentum BUY':'',
   signals.momentumSell===true?'Momentum SELL':'',signals.reentry&&signals.reentry!=='NONE'?label(signals.reentry):''
  ].filter(Boolean);
  return {against,failed,groups:[
   ['Trend dan momentum',[
    ['HEMA',hema],['WaveTrend',wave],['WT1 / WT2',fmt(wt1)+' / '+fmt(wt2)],
    ['EMA 9 / 20 / 50',[m.ema9,m.ema20,m.ema50].map(fmt).join(' / ')],
    ['Basis',fmt(m.basis)],['RSI',fmt(m.rsi)],
    ['Candle',open===null||close===null?'—':change(close,open,'Bullish','Bearish')],
    ['OHLC',[bar.open,bar.high,bar.low,bar.close].map(fmt).join(' / ')],
    ['Status candle',bar.confirmed===true?'Tutup':bar.confirmed===false?'Sedang berjalan':'—'],
    ['Trend MTF',label(advisor.mtfOverall)],['Skor MTF',fmt(s.mtfScore??advisor.mtfScore)],
    ['Ringkasan MTF',label(advisor.mtfSummary)],['Forecast / Power',forecast+' / '+fmt(s.marketPower??m.normal3MarketPower)]
   ]],
   ['Struktur dan volum',[
    ['Struktur market',label(dashboard.structure??advisor.trend)],['Permintaan',label(dashboard.demand)],
    ['Zon bekalan / permintaan',label(dashboard.supplyDemand)],
    ['Chop Index',fmt(m.chopIndex??s.chopIndex??dashboard.chop)],['ATR',fmt(s.atrReference??m.atr)],
    ['Volume relatif',fmt(m.relativeVolume??dashboard.relativeVolume)],['Volume',fmt(dashboard.volume)],
    ['Risiko Pine',label(dashboard.risk)],['DXY',label(dashboard.dxy)],['Whales',label(dashboard.whales)],
    ['Tiga candle seterusnya',label(dashboard.next3Bars)],['Bintang confluence',fmt(m.confluenceStars??dashboard.stars)]
   ]],
   ['SOP dan pengurusan Pine',[
    ...checklist.map(([name,value])=>[name,sameSopSide?state(value):'—']),
    ['Harga lepas SOLID',sameSopSide?state(m.normal3PricePastEntry):'—'],
    ['Sekatan libas',s.entrySafety?.chopBlocked===true?'Disekat':s.entrySafety?.chopBlocked===false?'Lepas':'—'],
    ['Signal carta',activeSignals.join(' · ')||'—'],
    ['Kitaran',label(s.cycleKind??meta.cycleKind)],['Status setup',label(n.lifecycleState??s.lifecycleState)],
    ['StepLock carta',label(management.slLockLabel??m.slLockLabel)],
    ['SL aktif carta',fmt(management.activeSl??m.activeSl)],['Baki posisi carta',m.exitRemainingPct==null?'—':fmt(m.exitRemainingPct)+'%'],
    ['Arahan exit Pine',label(management.action??m.positionExitAction)],
    ['Sebab exit Pine',label(management.reason??m.exitReason)]
   ]]
  ]};
 }
 function setupEvidence(view,entryReady){
  const m=view.market,n=m?.strategyNormal||{},side=(entryReady?view.scannerPlan?.side:null)??n.side;
  const plan=(entryReady?view.scannerPlan:null)??n.plan;
  const setup=view.assessment;
  const qualified=setup?.status==='AVAILABLE'&&setup.side===side;
  const market=view.marketAssessment?.status==='AVAILABLE'?view.marketAssessment:null;
  const assessment=qualified?setup:market;
  const samePlan=qualified&&['entry','sl','tp1','tp2','tp3'].every(k=>number(plan?.[k])!==null&&number(plan[k])===number(setup.plan?.[k]));
  const score=number(setup?.overall);
  const liveBalance=samePlan&&setup.coverage===100&&score!==null&&score>=0&&score<=100
   ?{support:score,unmet:100-score}:null;
  const range=samePlan&&setup.range?.structureAvailable&&Number.isFinite(setup.range.low)&&Number.isFinite(setup.range.high)
   ?setup.range:null;
  const lines=Array.isArray(assessment?.groups)?assessment.groups.map(g=>g.name+' '+(g.score===null?'—':g.score+'/'+g.weight)):[];
  const tf=Number(view.timeframe);
  const at=number(m?.signalObservedAt)??number(m?.receivedAt);
  const lag=number(view.transportLagMs)??(at!==null&&number(m?.receivedAt)!==null?Math.max(0,m.receivedAt-at):null);
  const coverage=number(assessment?.coverage);
  const atr=number(assessment?.inputs?.atr??m?.atr);
  const nearest=view.nearbyLevels??{};
  return {side,assessment,range,liveBalance,pine:pineEvidence(m,side),scope:qualified?'Setup':'Market',lines,lag,coverage,atr,tf,
   obstacle:range?number(setup.geometry?.directionalObstacle):null,
   support:number(nearest.supports?.[0]),resistance:number(nearest.resistances?.[0]),
   warnings:Array.isArray(assessment?.warnings)?assessment.warnings:[],
   missing:assessment?[]:(setup?.missing??[]),at};
 }
 function scanner(view,{live=false,showSnapshot=live,entryReady=false,mt5Ready=false,autoOn=null}={}){
  const m=view?.market||{},n=m.strategyNormal||{},s=n.sop||{};
  const candidateSide=(entryReady?view?.scannerPlan?.side:null)??n.side;
  const side=['BUY','SELL'].includes(candidateSide)?candidateSide:null;
  const solid=live&&!!side&&(n.solid===true||s.solidHoldActive===true||m.setupMeta?.solidHoldActive===true);
  const direction=(a,b)=>{
   const x=number(a),y=number(b);
   return x===null||y===null?'—':x>y?'BUY':x<y?'SELL':'Mendatar';
  };
  const power=number(s.marketPower);
  const forecast=s.forecast&&s.forecast!=='—'?String(s.forecast)+(power!==null&&power>=0&&power<=100?' · '+power+'%':''):'—';
  const readings={
   hema:showSnapshot?direction(m.hemaFast??m.hema20,m.hemaSlow??m.hema40):'—',
   wave:showSnapshot?direction(m.waveTrend1,m.waveTrend2):'—',
   momentum:showSnapshot?(m.momentum||s.advisor?.momentum||'—'):'—',
   forecast:showSnapshot?forecast:'—'
  };
  const plan=showSnapshot?((entryReady?view?.scannerPlan:null)??n.plan):null;
  const levels={...plan};
  const entry=number(plan?.entry),exitLock=s.exitLockVersion??m.setupMeta?.exitLockVersion;
  if(entry!==null&&side&&m.symbol==='BTCUSD'&&exitLock==='BTC_ATR_STEPLOCK_V2'&&number(plan?.tp1)!==null){
   const unit=number(plan.tp1)-entry;
   levels.tp4=entry+4*unit;
   levels.tp5=entry+5*unit;
  }
  const tf3Fixed=exitLock==='TF3_XAU_FIXED_STEPLOCK_V1';
  if(entry!==null&&side&&m.symbol==='XAUUSD'&&[1,3].includes(Number(view.timeframe))&&(tf3Fixed||exitLock==='TF1_XAU_FIXED_STEPLOCK_V5')){
   const sign=side==='BUY'?1:-1;
   levels.tp4=entry+sign*(tf3Fixed?8:6);
   levels.tp5=entry+sign*(tf3Fixed?10:8);
  }
  const steps=[live?'pass':'wait',solid?'pass':'wait','wait'];
  const guide=(title,detail,suggestion,{entryPrice=null,status=side?'Bias '+side:'Menunggu setup',tone='wait'}={})=>
   ({title,detail,suggestion,entryPrice,readings,levels,steps,status,tone});
  if(!live)return guide('Jangan masuk dahulu','Data Pine belum segar.',
   'Tunggu data baharu.',{status:'Data belum segar'});

  if(entryReady&&side){
   steps.fill('pass');
   const sign=side==='BUY'?1:-1,sl=number(plan?.sl),tp1=number(plan?.tp1),price=number(m.price);
   if(!(entry>0&&sl>0&&tp1>0&&sign*(entry-sl)>0&&sign*(tp1-entry)>0&&price>0)){
    return guide('Tunggu harga lengkap','Pelan harga belum lengkap.',
     'Tunggu entry, SL dan TP1.');
   }
   if(sign*(price-sl)<=0||sign*(price-tp1)>=0){
    const stopped=sign*(price-sl)<=0;
    return guide('Tunggu setup baharu',stopped?'Paras batal disentuh.':'TP1 sudah dicapai.',
     'Semak posisi di MT5.');
   }
   if(!mt5Ready)return guide('Semak sambungan MT5','MT5 belum bersambung.',
    'Semak Connector.');
   const qualified={entryPrice:entry,status:'SOP lulus · '+side,tone:side.toLowerCase()};
   if(autoOn===true)return guide('Semak order '+side+' di MT5','Auto Trade aktif.',
    'Elakkan buka order manual yang sama.',qualified);
   if(autoOn===null)return guide('Semak status Auto Trade','Setup '+side+' dikesan.',
    'Semak posisi di MT5 dahulu.',qualified);
   return guide('Semak pelan '+side,'Auto Trade tidak aktif.',
    'Jika harga sudah jauh dari entry, tunggu.',qualified);
  }

  const reason=typeof n.reason==='string'?n.reason.trim():'';
  const expired=n.lifecycleState==='EVENT_EXPIRED'||s.lifecycleState==='EVENT_EXPIRED'||/event luput/i.test(reason);
  if(expired)return guide('Tunggu setup baharu','Signal lama sudah tamat.',
   'Tunggu signal baharu.');
  if(!solid)return guide('Tunggu signal SOLID','Tiada SOLID BUY atau SELL.',
   'Semak semula bila signal muncul.');
  const against=[['trend HEMA',readings.hema],['momentum WaveTrend',readings.wave]]
   .filter(([,reading])=>['BUY','SELL'].includes(reading)&&reading!==side).map(([label])=>label);
  return guide('Tunggu pengesahan entry','Signal '+side+' belum disahkan.',
   against.length?'Tunggu '+against.join(' dan ')+' menyokong arah '+side+'.':'Tunggu harga entry.');

 }
 function tradeGuide(view,scan,{evidence,outlook}={}){
  const m=view?.market||{},s=m.strategyNormal?.sop||{};
  const entry=scan.entryPrice,sl=number(scan.levels.sl),tp=number(scan.levels.tp1),price=number(m.price);
  const side=scan.tone==='buy'?'BUY':scan.tone==='sell'?'SELL':null;
  const sign=side==='BUY'?1:-1;
  const qualified=entry>0&&!!side;
  const rewardRisk=qualified?{planned:(tp-entry)/(entry-sl),current:(tp-price)/(price-sl)}:null;
  const obstacle=number(evidence?.obstacle);
  const obstruction=qualified&&obstacle>0&&sign*(obstacle-price)>0&&sign*(tp-obstacle)>0?obstacle:null;
  const indicators=[['Trend HEMA',scan.readings.hema],['Momentum WaveTrend',scan.readings.wave]]
   .filter(([,value])=>['BUY','SELL','Mendatar'].includes(value)).map(([name,value])=>name+' '+value);
  if(scan.readings.forecast!=='—')indicators.push('Ramalan Pine '+scan.readings.forecast);
  const context=qualified&&['BUY','SELL'].includes(outlook?.state)&&Number(view.timeframe)===1?outlook.state:null;
  const higherTf=s.advisor?.mtfOverall;
  if(indicators.length&&typeof higherTf==='string'&&higherTf.trim()&&higherTf!=='—')
   indicators.push('Trend pelbagai timeframe '+higherTf);
  const regime=view?.directionalStrength?.conditions?.regime;
  const atr=number(evidence?.atr);
  if(indicators.length&&typeof regime==='string'&&regime.trim())indicators.push('Keadaan pasaran '+regime);
  if(indicators.length&&atr>0)indicators.push('ATR '+atr.toFixed(2)+' (julat turun naik)');
  const guidance=!qualified&&indicators.length&&s.entrySafety?.chopBlocked===true?'Harga tidak stabil. Tunggu.'
   :obstruction!==null?'Ada halangan sebelum TP1.'
   :context&&context!==side?'Arah M1 bercanggah. Semak carta.'
   :qualified&&sign*(price-entry)>0?'Elak entry lewat. Semak baki ke TP1.':null;
  return {guidance,indicators,rewardRisk,obstruction,
   plan:qualified?{stop:sl,target:tp}:null,
   coverage:qualified&&evidence?.assessment?.status==='AVAILABLE'&&evidence.scope==='Setup'?evidence.coverage:null};
 }
 function projectThreeCandles(candles,market,tf,now=Date.now()){
  const minutes=Number(tf),interval=minutes*60000;
  if(![1,3,15].includes(minutes))return null;
  const horizon=3*interval,from=Math.floor(now/horizon)*horizon,until=from+horizon;
  const wait=reason=>({state:'WAIT',from,until,reason});
  const price=number(market?.price);
  if(!(price>0))return wait('Tunggu harga Pine terkini.');
  const rows=candles.filter(c=>c.symbol===market.symbol&&String(c.timeframe)===String(tf));
  const closed=rows.filter(c=>c.confirmed===true&&c.time<from);
  const [previous,last]=closed.slice(-2);
  if(last?.time!==from-interval||previous?.time!==from-2*interval)
   return wait('Tunggu 2 candle tutup.');
  const direction=c=>{
   const fields=[c.close,c.open,c.low,c.high,c.hema20,c.hema40,c.waveTrend1,c.waveTrend2,c.basis,c.atr];
   if(!fields.every(Number.isFinite)||c.atr<=0||c.chopIndex>=61.8)return 0;
   const sign=Math.sign(c.hema20-c.hema40);
   return sign*(c.waveTrend1-c.waveTrend2)>0&&sign*(c.close-c.basis)>0&&sign*(c.close-c.open)>0?sign:0;
  };
  const sign=direction(last);
  if(!sign||direction(previous)!==sign||sign*(last.close-previous.close)<=0)
   return wait('Dua candle belum searah.');
  const invalidation=sign>0?Math.min(previous.low,last.low):Math.max(previous.high,last.high);
  const reference=last.close,atr=last.atr;
  const movement=sign*(reference-previous.close);
  const barriers=closed.slice(-8,-2).map(c=>sign>0?c.high:c.low)
   .filter(level=>Number.isFinite(level)&&sign*(level-reference)>0);
  const gap=Math.min(atr+Math.min(movement,atr*.5),...barriers.map(level=>sign*(level-reference)));
  if(gap<atr*.25)return wait('Halangan harga terlalu dekat.');
  const target=reference+sign*gap,near=reference+sign*gap*.6;
  const result={state:sign>0?'BUY':'SELL',from,until,invalidation,reference,
   low:Math.min(near,target),high:Math.max(near,target),target,reason:'2 candle searah.'};
  const elapsed=rows.filter(c=>c.time>=from&&c.time<=now);
  const worst=sign>0?Math.min(price,...elapsed.map(c=>number(c.low)??price)):Math.max(price,...elapsed.map(c=>number(c.high)??price));
  const best=sign>0?Math.max(price,...elapsed.map(c=>number(c.high)??price)):Math.min(price,...elapsed.map(c=>number(c.low)??price));
  return threeCandleStatus(result,worst,best);
 }
 function threeCandleStatus(guide,adverse,favorable=adverse){
  const sign=guide.state==='BUY'?1:guide.state==='SELL'?-1:0;
  if(!sign)return guide;
  if(sign*(adverse-guide.invalidation)<=0)return {...guide,state:'WAIT',reason:'Paras batal disentuh. Tunggu.'};
  if(sign*(favorable-guide.target)>=0)return {...guide,state:'WAIT',reason:'Harga di hujung julat. Tunggu.'};
  return guide;
 }
 function setupVerdict(view,{live=false,entryReady=false}={}){
  const wait=detail=>({tone:'unknown',title:'TUNGGU',detail});
  if(!live)return wait('Tunggu data Pine terkini.');
  const market=view?.market,n=market?.strategyNormal,sop=n?.sop;
  const side=n?.side,sign=side==='BUY'?1:side==='SELL'?-1:0;
  if(!sign||!(n.solid===true||sop?.solidHoldActive===true||market.setupMeta?.solidHoldActive===true)||
   n.lifecycleState==='EVENT_EXPIRED'||sop?.lifecycleState==='EVENT_EXPIRED'||/event luput/i.test(n.reason||''))
   return wait('Tiada setup SOLID aktif.');
  const {entry,sl,tp1}=n.plan||{},price=market.price;
  if(![entry,sl,tp1,price].every(v=>Number.isFinite(v)&&v>0)||sign*(entry-sl)<=0||sign*(tp1-entry)<=0)
   return wait('Paras entry, TP1 dan SL belum lengkap.');
  const reward=sign*(tp1-price),loss=sign*(price-sl);
  if(loss<=0||reward<=0)return {tone:'high',title:'SETUP TAMAT · '+side,detail:loss<=0?'Harga sudah di paras SL atau melepasi paras itu.':'Harga sudah di TP1 atau melepasi sasaran pertama.'};
  const result={side,reward,loss,tp1,sl};
  const verdict=(tone,title,detail)=>({...result,tone,title:title+' · '+side,detail});
  const alert=view.nextCandleAlert;
  if(alert?.tone==='high')return {...result,...alert};
  const risk=view.risk;
  if(risk?.tone==='high')return verdict('high','ELAK ENTRY',risk.detail);
  const evidence=pineEvidence(market,side),assessment=view.assessment;
  const warnings=(assessment?.warnings||[]).filter(w=>/^(Forecast Pine|MTF melawan|Market berulang)/.test(w));
  if(evidence.against.length>=2||sop?.entrySafety?.chopBlocked===true)
   return verdict('high','RISIKO SL TINGGI',evidence.against.length>=2?evidence.against.join(' dan ')+' melawan arah setup.':'Sekatan libas Pine aktif.');
  if(risk?.tone==='watch')return verdict('watch','BERHATI-HATI',risk.detail);
  if(evidence.against.length||warnings.length)
   return verdict('watch','BERHATI-HATI',warnings[0]||evidence.against[0]+' melawan arah setup.');
  const advisor=sop?.advisor??market.setupMeta?.dashboardAi??{};
  const dashboard=advisor.dashboard??market.dashboard??{};
  const next3=String(dashboard.next3Bars??'');
  const shortTermAgainst=sign>0?/^(Bearish|Pullback)/i.test(next3):/^(Bullish|Bounce)/i.test(next3);
  const marketBias=view.directionalStrength?.conditions?.bias;
  const marketAgainst=['BUY','SELL'].includes(marketBias)&&marketBias!==side;
  if(shortTermAgainst||marketAgainst)
   return verdict('watch','ARAH BERCANGGAH',shortTermAgainst&&marketAgainst?'Arah pasaran dan unjuran tiga candle melawan setup.':shortTermAgainst?'Unjuran tiga candle melawan setup.':'Arah pasaran semasa melawan setup.');
  if(!entryReady||evidence.failed.length)
   return verdict('unknown','TUNGGU SOP',evidence.failed.length?'Belum lulus: '+evidence.failed.join(', ')+'.':'Pine belum mengesahkan entry.');
  if(risk?.tone!=='normal'||assessment?.status!=='AVAILABLE')
   return verdict('unknown','DATA BELUM CUKUP','Tunggu bacaan Pine dan semakan risiko yang lengkap.');
  if(assessment.overall<70||!Number.isFinite(assessment.targets?.tp1)||assessment.targets.tp1<55)
   return verdict('watch','TP1 BELUM MEYAKINKAN','Bacaan teknikal atau ruang pergerakan ke TP1 belum cukup kuat.');
  return {...verdict('positive','TP1 DISOKONG','SOLID dan SOP lulus. Bacaan trend, momentum, struktur dan ruang harga menyokong laluan ke TP1.'),rank:assessment.targets.tp1,ratio:reward/loss};
 }
 function dashboardAction(view,scan,verdict,{live=false,entryReady=false}={}){
  const n=view.market?.strategyNormal,s=n?.sop,side=n?.side;
  if(!live){
   if(!view.market)return {title:'Menunggu bacaan Pine',detail:'Belum ada bacaan untuk TF'+view.timeframe+'.',
    next:'Buka Carta Pine dan semak masa candle terakhir. Tunggu SOLID dan semakan SOP pada timeframe ini.'};
   const hasSide=['BUY','SELL'].includes(side);
   const readings=[['HEMA',scan.readings.hema],['WaveTrend',scan.readings.wave]]
    .filter(([,value])=>value&&value!=='—').map(([name,value])=>name+' '+value);
   const isExpired=n?.lifecycleState==='EVENT_EXPIRED'||s?.lifecycleState==='EVENT_EXPIRED'||/event luput/i.test(n?.reason||'');
   return {
    title:isExpired?'Signal '+(hasSide?side+' ':'')+'terakhir dah tamat':hasSide?'Setup '+side+' terakhir · tunggu pengesahan':'Arah belum jelas · bacaan terakhir',
    detail:'Bacaan Pine terakhir'+(readings.length?' · '+readings.join(' · '):'')+'. Tunggu data baharu sebelum entry.',
    next:isExpired?'Tunggu SOLID baharu dan SOP lulus pada timeframe ini.':
     hasSide?'Semak candle terkini pada carta. Tunggu SOLID '+side+' aktif dan SOP lulus semula.':
     'Semak arah HEMA dan WaveTrend pada carta. Tunggu SOLID dan SOP lulus pada timeframe ini.'
   };
  }
  if(view.nextCandleAlert?.tone==='high')
   return {title:'Awas libas '+(side||''),detail:verdict?.detail??view.nextCandleAlert.detail,next:'Kalau dah masuk, semak posisi dan SL. Kalau belum, tunggu.'};
  if(n?.lifecycleState==='EVENT_EXPIRED'||s?.lifecycleState==='EVENT_EXPIRED'||/event luput/i.test(n?.reason||''))
   return {title:'Tiada entry aktif',detail:'Signal lama dah tamat.',next:'Tunggu SOLID baharu pada timeframe ini.'};
  if(scan.steps[1]!=='pass'||!['BUY','SELL'].includes(side))
   return {title:'Tunggu SOLID baharu',detail:'Belum ada setup aktif pada timeframe ini.',next:'Semak semula bila SOLID BUY atau SELL muncul.'};
  if(verdict?.tone==='high')
   return {title:verdict.title,detail:verdict.detail,next:'Elak entry baharu. Semak posisi di MT5 jika dah masuk.'};
  if(view.nextCandleAlert?.tone==='watch'&&verdict?.title===view.nextCandleAlert.title)
   return {title:'Tunggu candle susulan '+side,detail:view.nextCandleAlert.detail,next:'Semak semula selepas candle tutup.'};
  if(verdict?.tone==='watch')
   return {title:'Tunggu pengesahan '+side,detail:verdict.detail,next:'Semak semula bila bacaan dah searah dan SOP lulus.'};
  const checks=pineEvidence(view.market,side).failed;
  if(!entryReady||checks.length)
   return {title:'Tunggu SOP '+side,detail:checks.length?'Belum lulus: '+checks.join(', ')+'.':'SOLID dah muncul. Pine belum sahkan entry.',next:'Tunggu SOP lulus untuk setup ini.'};
  if(verdict?.tone!=='positive')
   return {title:'Tunggu semakan '+side,detail:verdict?.detail??'Bacaan setup belum lengkap.',next:'Semak semula bila penilaian risiko tersedia.'};
  return {title:'Semak setup '+side,detail:'SOLID dan SOP lulus. Bacaan Pine menyokong arah '+side+'.',next:scan.suggestion};
 }
 // Direction is a label for the Pine plan, not an instruction to enter or exit.
 // Freshness and entry expiry change the visible status/detail, not the plan's direction.
 function setupHeading(view,action){
  const n=view?.market?.strategyNormal,side=n?.side;
  if(action.title.startsWith('Awas libas')||action.title.startsWith('SETUP TAMAT')||
   action.title.startsWith('ELAK ENTRY')||action.title.startsWith('RISIKO SL TINGGI'))return action.title;
  return ['BUY','SELL'].includes(side)&&n?.plan?'Setup '+side+' · pelan Pine':action.title;
 }
 // Presentation only: retain the last measured score and surface the most
 // relevant caution; never promote a retained snapshot to an active entry.
 function strengthAlert(view,scan,verdict,{live=false,entryReady=false,score=null,display=null}={}){
  const m=view?.market,n=m?.strategyNormal,s=n?.sop;
  if(!m)return {title:'Belum ada bacaan setup',alert:'Tunggu Pine hantar bacaan pertama.',note:'Tiada data untuk menilai setup.'};
  const side=display?display.side:['BUY','SELL'].includes(n?.side)?n.side:null;
  const progress=live?planProgress(chartPresentation(view,scan),m.price):null;
  const title=progress?progress.side+' · '+(progress.level==='SL'?'SL PELAN DISENTUH':'HARGA DAH CAPAI '+progress.level):side?'Sokongan '+side:'Kekuatan market';
  const notes=[];
  const expired=n?.lifecycleState==='EVENT_EXPIRED'||s?.lifecycleState==='EVENT_EXPIRED'||/event luput/i.test(n?.reason||'');
  const sign=side==='BUY'?1:side==='SELL'?-1:0;
  const plan=display?display.plan:n?.plan;
  const price=number(m.price),sl=number(plan?.sl),tp=number(plan?.tp1);
  if(progress?.level==='SL')notes.push('Harga sudah di paras SL pelan atau lebih jauh.');
  else if(progress)notes.push('Harga sudah di paras '+progress.level+' atau lebih jauh.');
  else if(sign&&price>0&&sl>0&&sign*(price-sl)<=0)notes.push('Harga sudah lepas SL pelan.');
  else if(sign&&price>0&&tp>0&&sign*(price-tp)>=0)notes.push('Harga sudah sampai TP1; jangan kejar.');
  else if(live&&(!display||display.aligned)&&verdict?.tone==='high'&&verdict.detail)notes.push(verdict.detail);
  else if(live&&(!display||display.aligned)&&verdict?.tone==='watch'&&verdict.detail)notes.push(verdict.detail);
  if(side){
   const against=[['HEMA',scan.readings.hema],['WaveTrend',scan.readings.wave]].filter(([,v])=>['BUY','SELL'].includes(v)&&v!==side).map(([k])=>k);
   if(against.length)notes.push(against.join(' dan ')+' melawan '+side+'; awas libas.');
  }
  if(s?.entrySafety?.chopBlocked===true)notes.push('Market berulang-alik; risiko libas.');
  if(!notes.length)notes.push(expired?'Signal lama sudah tamat.':!entryReady?'SOLID/SOP belum sahkan entry.':'Semak jarak harga ke TP1 dan SL.');
  return {title,alert:notes.filter(Boolean).slice(0,2).join(' '),
   note:progress?'Ini pergerakan harga pada pelan yang dipaparkan.':display&&!display.aligned?'Pelan Pine · rujukan sahaja, belum sah untuk entry.':!live?'Bacaan terakhir · belum sah untuk entry baharu.':score===null?'Skor teknikal belum tersedia.':'Skor sokongan teknikal, bukan kebarangkalian profit.'};
 }
 function strongestSetup(candidates){
  return candidates.filter(c=>c.verdict.tone==='positive')
   .sort((a,b)=>b.verdict.rank-a.verdict.rank||b.verdict.ratio-a.verdict.ratio||a.symbol.localeCompare(b.symbol)||a.timeframe-b.timeframe)[0]??null;
 }
 function activeThreeCandleGuide(view,live,now=Date.now()){
  const guide=view?.guide3;
  const price=number(view?.market?.price);
  if(!live||!(price>0))return {state:'WAIT',reason:'Tunggu data Pine baharu.'};
  if(!guide||!(guide.from<=now&&now<guide.until))return {state:'WAIT',reason:'Tunggu 2 candle tutup.'};
  return threeCandleStatus(guide,price);
 }
 // Read-only experimental Exit Intelligence V0.4. No order or execution APIs.
 const exitEngine=(()=>{
 const valid=n=>typeof n==='number'&&Number.isFinite(n);
 const sideOK=s=>s==='BUY'||s==='SELL';
 const opposite=s=>s==='BUY'?'SELL':'BUY';
 const labels={WAIT:'TUNGGU DATA',HOLD:'HOLD',WEAK:'WASPADA',PROTECT:'JAGA PROFIT',EXIT:'EXIT ALERT',COMPLETED:'SELESAI',NO_POSITION:'TIADA POSISI'};
 function analyze(x,previous=null){
 const pos=x.position||{},f=x.feed||{},now=x.now,side=pos.side,sign=side==='BUY'?1:-1;
 const id=pos.id, same=!!id&&previous?.id===id&&previous?.side===side&&previous?.pair===pos.pair&&previous?.tf===pos.tf;
 const fresh=(at,max)=>valid(now)&&valid(at)&&now-at>=-5000&&now-at<=max;
 const posFresh=fresh(pos.at,30000);
 const feedFresh=fresh(f.at,25000);
 const base={id,side,pair:pos.pair,tf:pos.tf,stage:'WAIT',label:labels.WAIT,reason:'Data belum cukup.',score:null,checks:[],count:0,known:0,confirmations:same?previous.confirmations:0,lastBar:same?previous.lastBar:null,latched:same?previous.latched:false,peak:same?previous.peak:null,highestTarget:same?previous.highestTarget:0,profit:null,drawdown:null,locked:null,pineExit:null,support:[],supportGroups:[],coverage:0,secure:'WAIT',riskReason:null,profitFloor:null,lockVerified:false,guard:null,recovery:same?previous.recovery??0:0,heldStage:same?previous.heldStage??null:null,confirmedAt:same?previous.confirmedAt??null:null};
 const finish=(stage,reason)=>{
  const profit=base.profit;
  const secure=stage==='WAIT'?'WAIT':stage==='COMPLETED'||stage==='NO_POSITION'?'NONE':
   stage==='EXIT'?(profit>0?'EXIT_PROFIT':profit<=0&&profit!==null?'EXIT_RISK':'EXIT_UNKNOWN'):
   stage==='PROTECT'?(profit>0?'SECURE_PROFIT':profit<=0&&profit!==null?'CONTROL_RISK':'CHECK_PROFIT'):
   stage==='WEAK'?'WATCH':'HOLD';
  return {...base,stage,label:labels[stage],reason,secure,heldStage:['HOLD','WEAK','PROTECT','EXIT'].includes(stage)?stage:base.heldStage};
 };
 if(!posFresh||!id||!sideOK(side)||!['XAUUSD','BTCUSD'].includes(pos.pair)||![1,3].includes(pos.tf))return finish('WAIT','Snapshot posisi MT5 belum lengkap atau lewat.');
 if(!['OPEN','CLOSED'].includes(pos.status))return finish('NO_POSITION','Tiada posisi terbuka yang disahkan.');
 // P/L is broker basket data, including any realized portion if provided on the same cycle.
 if(valid(pos.profit)){base.profit=pos.profit;base.peak=base.peak===null?pos.profit:Math.max(pos.profit,base.peak);base.drawdown=Math.max(0,base.peak-pos.profit);}
 if(valid(pos.locked))base.locked=pos.locked;
 base.lockVerified=pos.lockVerified===true&&valid(pos.locked);
 if(pos.status==='CLOSED')return finish('COMPLETED','MT5 mengesahkan kitaran posisi telah ditutup.');
 if(!feedFresh||f.pair!==pos.pair||f.tf!==pos.tf){base.recovery=0;return finish('WAIT','Feed Pine lewat atau tidak sepadan. Jangan tafsir amaran lama sebagai exit baharu.');}
 base.pineExit=typeof f.pineExit==='string'&&f.pineExit!=='NONE'?f.pineExit:null;
 const p=pos.plan||{},targets=[p.tp1,p.tp2,p.tp3,p.tp4,p.tp5],missing=targets.findIndex(v=>!valid(v)),levels=targets.slice(0,missing<0?targets.length:missing);
 if(levels.length&&valid(f.price)&&valid(p.entry)&&levels.every(valid)&&levels.every((n,i)=>sign*(n-(i?levels[i-1]:p.entry))>0)){
  const reached=levels.filter(n=>sign*(f.price-n)>=0).length;base.highestTarget=Math.max(base.highestTarget,reached);
 }
 const against=d=>sideOK(d)?d===opposite(side):null;
 const swingValid=valid(f.swing)&&valid(f.swingAt)&&valid(f.bar)&&f.swingAt<f.bar;
 const structure=valid(f.price)&&swingValid?sign*(f.price-f.swing)<0:null;
 const confirmedStructure=f.confirmed===true&&valid(f.close)&&swingValid?sign*(f.close-f.swing)<0:null;
 const checks=[['WaveTrend',against(f.wave)],['HEMA TF1',against(f.hema1)],['HEMA TF3',against(f.hema3)],['Momentum / Forecast',against(f.momentum)],['Pecah struktur',structure]];
 base.checks=checks.map(([name,value])=>({name,value}));base.count=checks.filter(([,v])=>v===true).length;base.known=checks.filter(([,v])=>v!==null).length;
 if(base.known===5)base.score=(5-base.count)*20;
 if(base.known<5)return finish('WAIT','Input pengesahan tidak lengkap. Tunggu bacaan indikator.');
 // Additional analytics are grouped to avoid double-counting correlated indicators.
 // They can escalate protection but cannot, by themselves, confirm a reversal.
 const direction=v=>sideOK(v)?against(v):v==='NEUTRAL'?false:null;
 const numberTest=(n,fn)=>valid(n)?fn(n):null;
 const basis=valid(f.price)&&valid(f.basis)?sign*(f.price-f.basis)<0:null;
 const mtf=direction(f.mtfTrend);
 const mtfScore=numberTest(f.mtfScore,v=>sign*v<0);
 const power=valid(f.buyStrength)&&valid(f.sellStrength)?
   (side==='BUY'?f.buyStrength<f.sellStrength:f.sellStrength<f.buyStrength):null;
 const volatility=valid(f.atr)&&valid(f.atrLow)&&valid(f.atrHigh)&&f.atrLow>0&&f.atrHigh>=f.atrLow?
   f.atr<f.atrLow||f.atr>f.atrHigh:null;
 const chop=valid(f.chopIndex)?f.chopIndex>=61.8:null;
 const profitRetreat=base.peak>0&&valid(base.drawdown)?base.drawdown/base.peak>=.30:null;
 const targetRetreat=base.highestTarget>0&&valid(f.price)&&valid(levels[base.highestTarget-1])?
   sign*(f.price-levels[base.highestTarget-1])<0:null;
 const lockThreat=base.lockVerified&&valid(base.profit)?base.profit<=base.locked:null;
 // Only MT5 bid/ask can establish proximity to actual broker stop, not Pine price.
 const quote=side==='BUY'?pos.bid:pos.ask;
 const stopThreat=valid(pos.activeSl)&&valid(quote)?sign*(quote-pos.activeSl)<=0:null;
 // Test thresholds, independent of actual StepLock. Use basket net P/L only.
 const minPeak=valid(x.guardConfig?.minPeak)&&x.guardConfig.minPeak>0?x.guardConfig.minPeak:3;
 const minGiveback=valid(x.guardConfig?.minGiveback)&&x.guardConfig.minGiveback>0?x.guardConfig.minGiveback:1;
 const guardArmed=valid(base.peak)&&base.peak>=minPeak&&valid(base.profit);
 const giveback=guardArmed&&base.drawdown>=Math.max(minGiveback,.30*base.peak);
 const nearLock=guardArmed&&base.lockVerified&&base.locked>=0&&base.profit>base.locked&&base.profit-base.locked<=Math.max(minGiveback,base.peak*.15);
 const lockMissing=guardArmed&&base.profit>0&&!base.lockVerified&&pos.hasProtectedStop!==true;
 base.guard={armed:guardArmed,giveback,nearLock,lockMissing,lockThreat,stopThreat};
 base.profitFloor=base.lockVerified?base.locked:null;
 const pineWarn=typeof f.pineExit==='string'?/^(CLOSE(?:_ALL|_PARTIAL| \(contoh Pine\))?|EXIT|TAKE PROFIT|PROTECT)$/i.test(f.pineExit.trim()):null;
 const extra=[
 ['Trend','Harga vs Basis',basis],['Trend','Bottom bar / warna candle',direction(f.bottomBar)],
 ['Trend','Trend MTF',mtf],['Trend','Skor MTF',mtfScore],['Trend','Kekuatan BUY vs SELL',power],
 ['Jangkaan','Forecast 10 candle',direction(f.forecast)],['Jangkaan','Jangkaan 3 candle',direction(f.next3)],
 ['Jangkaan','Order Block / zon',direction(f.orderBlock)],
 ['Risiko','Chop Index',chop],['Risiko','ATR / volatiliti',volatility],['Risiko','Sekatan libas',typeof f.chopBlocked==='boolean'?f.chopBlocked:null],
 ['Profit','Profit susut ≥30%',profitRetreat],['Profit','Retrace TP tertinggi',targetRetreat],
 ['Profit','Profit di paras lock',lockThreat],['Profit','Harga di SL aktif',stopThreat],
 ['Pine','Amaran pengurusan Pine',pineWarn]];
 base.support=extra.map(([group,name,value])=>({group,name,value}));
 base.coverage=extra.filter(([, ,v])=>v!==null).length;
 base.supportGroups=[...new Set(extra.filter(([,,v])=>v===true).map(([g])=>g))];

 // Directional confirmation uses the confirmed close, a previously known
 // swing and two distinct adjacent bars. Current ticks provide early warnings.
 const isNewClosed=f.confirmed===true&&valid(f.bar)&&f.bar<=f.at&&f.bar>=(pos.openedAt??0)&&(base.lastBar===null||f.bar>base.lastBar);
 const directionalThreat=base.count>=2||base.supportGroups.length>=2;
 const hardProtect=lockThreat===true||stopThreat===true||nearLock||pineWarn===true;
 const earlyProtect=guardArmed&&giveback&&(base.count>=1||base.supportGroups.some(g=>g==='Trend'||g==='Jangkaan'));
 let stage=hardProtect||earlyProtect||directionalThreat?'PROTECT':
  base.count===1||base.supportGroups.length===1||giveback||lockMissing?'WEAK':'HOLD';
 if(lockThreat===true||stopThreat===true)base.riskReason='Paras perlindungan MT5 telah disentuh; semak status posisi.';
 else if(nearLock)base.riskReason='Profit hampir dengan paras lock yang disahkan.';
 else if(earlyProtect)base.riskReason='Profit susut dengan bukti momentum atau trend melawan.';
 else if(giveback)base.riskReason='Profit susut; semak sebelum trend pulih.';
 else if(lockMissing)base.riskReason='StepLock belum disahkan daripada MT5.';
 if(isNewClosed){
  const adjacent=base.lastBar!==null&&f.bar-base.lastBar===pos.tf*60000;
  base.lastBar=f.bar;
  const closedCount=base.count-(structure===true?1:0)+(confirmedStructure===true?1:0);
  base.confirmations=closedCount>=3&&confirmedStructure===true?(adjacent?base.confirmations+1:1):0;
  if(base.confirmations>=2){base.latched=true;base.confirmedAt=f.bar;}
  const recovering=confirmedStructure===false&&base.count===0&&stage==='HOLD';
  base.recovery=recovering?(adjacent?base.recovery+1:1):0;
 }
 if(base.latched){
  if(base.recovery>=2){base.latched=false;base.confirmations=0;base.recovery=0;}
  else return finish('EXIT',base.confirmations>=2?'Pecah struktur + sekurang-kurangnya 3 syarat melawan entry disahkan dalam 2 candle berturut-turut.':'Amaran reversal terdahulu masih belum dibatalkan; tunggu 2 candle pemulihan. Semak MT5.');
 }
 // Avoid flicker: caution escalates immediately, de-escalates only after
 // two adjacent confirmed clean candles. No waiting to warn near a broker lock.
 const ranks={HOLD:0,WEAK:1,PROTECT:2};
 if(base.heldStage in ranks&&ranks[stage]<ranks[base.heldStage]&&base.recovery<2){
  return finish(base.heldStage,'Bacaan bertambah baik; tunggu 2 candle pemulihan untuk turunkan amaran.');
 }
 if(stage==='PROTECT')return finish(stage,base.riskReason??(structure?'Struktur terancam; tunggu pengesahan candle untuk reversal.':'Beberapa bacaan melawan entry; semak perlindungan posisi.'));
 if(stage==='WEAK')return finish(stage,base.riskReason??'Amaran awal: '+(base.supportGroups.join(', ')||'satu bacaan melawan entry')+'. Belum cukup untuk mengesahkan reversal.');
 return finish('HOLD','Tiada syarat reversal dikesan pada bacaan ini.');
}
 return {analyze};
 })();
 function exitDirection(v){
  if(typeof v!=='string')return null;
  const t=v.trim().toUpperCase();
  if(/^(BUY|BULLISH|STRONG BULL|MILD BULL)(?:\s|$)/.test(t)||/\bBUY ZONE\b/.test(t))return 'BUY';
  if(/^(SELL|BEARISH|STRONG BEAR|MILD BEAR)(?:\s|$)/.test(t)||/\bSELL ZONE\b/.test(t))return 'SELL';
  if(/^(NEUTRAL|MENDATAR|FLAT)(?:\s|$)/.test(t))return 'NEUTRAL';
  return null;
 }
 // Read-only reference assessment. A retained Pine plan is not an open
 // MT5 trade. A late snapshot is explicitly labelled and cannot confirm exit.
 function exitReference(view,other,previous,{now=Date.now(),feedLive=true}={}){
  const m=view?.market,plan=view?.chartPlan,n=m?.strategyNormal??{},s=n.sop??{};
  const at=number(m?.signalObservedAt),price=number(m?.price);
  const no=(reason)=>({stage:'WAIT',label:'TUNGGU DATA',reason,scope:'Rujukan Pine · bukan posisi MT5',profit:null,peak:null,state:null,reference:true});
  if(!m||m.symbol!==view.symbol||!(at>0)||now-at< -5000||now-at>5*60*60*1000||!(price>0))return no('Belum ada snapshot harga Pine yang boleh digunakan.');
  const current=feedLive&&displayFresh(view,now),age=Math.max(0,Math.floor((now-at)/1000));
  const compare=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a>b?'BUY':a<b?'SELL':null:null;
  const hema=compare(m.hemaFast??m.hema20,m.hemaSlow??m.hema40),wave=compare(m.waveTrend1,m.waveTrend2);
  const hasPlan=['SOP','CANDIDATE','RETAINED'].includes(plan?.mode)&&['BUY','SELL'].includes(plan?.side);
  const side=hasPlan?plan.side:['BUY','SELL'].includes(n.side)?n.side:hema&&hema===wave?hema:null;
  const scope='TP1 tercapai · Pine sahaja · '+(hasPlan?(plan.mode==='RETAINED'?'Pelan terakhir ':plan.mode==='CANDIDATE'?'Calon ':'Pelan ')+side:side?'Arah rujukan '+side:'Arah belum jelas')+' · '+(current?'data semasa':'bacaan terakhir '+age+'s');
  const base={scope,profit:null,peak:null,state:previous?.id?.startsWith('PINE|'+view.symbol+'|'+side+'|')?previous:null,reference:true,partial:true,late:!current};
  if(!side)return {...base,stage:'WEAK',label:'ARAH BELUM JELAS',reason:'HEMA dan WaveTrend belum searah. Tiada arah pelan untuk dinilai.'};
  const advisor=s.advisor??m.setupMeta?.dashboardAi??{},st=view.exitStructure;
  const oppositeView=other?.symbol===view.symbol&&Number.isFinite(other.market?.signalObservedAt)&&Math.abs(other.market.signalObservedAt-at)<=180000?other:null;
  const hOther=compare(oppositeView?.market?.hemaFast??oppositeView?.market?.hema20,oppositeView?.market?.hemaSlow??oppositeView?.market?.hema40);
  const sign=side==='BUY'?1:-1,oppositeSide=side==='BUY'?'SELL':'BUY';
  const readings=[hema,wave,hOther,exitDirection(m.momentum??advisor.momentum),exitDirection(s.forecast??m.normal3Forecast),exitDirection(advisor.mtfOverall)];
  const known=readings.filter(v=>v==='BUY'||v==='SELL').length;
  const opposed=readings.filter(v=>v===oppositeSide).length;
  const swing=side==='BUY'?st?.low:st?.high,broken=Number.isFinite(swing)&&sign*(price-swing)<0;
  // Visible Pine SL/TP from same plan only: price crossing is not a broker fill.
  const sl=number(plan?.levels?.sl),tp5=number(plan?.levels?.tp5);
  if(hasPlan&&plan.mode!=='CANDIDATE'&&sl>0&&sign*(price-sl)<=0)return {...base,stage:'EXIT',label:'SL PELAN DILEPASI',reason:'Harga Pine di luar SL pelan terakhir; bukan pengesahan posisi ditutup.'};
  if(hasPlan&&plan.mode!=='CANDIDATE'&&tp5>0&&sign*(price-tp5)>=0)return {...base,stage:'EXIT',label:'TP5 PELAN DICAPAI',reason:'Harga Pine di paras sasaran terakhir; semak kedudukan sendiri.'};
  if(known<2)return {...base,stage:'WAIT',label:'BACAAN TERHAD',reason:'Harga Pine tersedia; indikator belum cukup untuk menilai arah.'};
  if(opposed>=2||broken)return {...base,stage:'PROTECT',label:'WASPADA EXIT',reason:broken?'Struktur harga melawan arah rujukan. Semak posisi sendiri.':opposed+' bacaan melawan arah rujukan '+side+'. Semak posisi sendiri.'};
  if(opposed===1)return {...base,stage:'WEAK',label:'WASPADA',reason:'Satu bacaan melawan arah rujukan. Pantau pergerakan seterusnya.'};
  return {...base,stage:'HOLD',label:'MOMENTUM SEARAH',reason:'Bacaan arah yang tersedia menyokong '+side+'. Bukan signal entry atau pengesahan posisi.'};
 }
 function exitView(view,other,account,previous,{now=Date.now(),feedLive=true}={}){
  const pair=view?.symbol,tf=Number(view?.timeframe),m=view?.market,plan=view?.chartPlan;
  const wait=(label,reason,scope='Pine / MT5')=>({stage:'WAIT',label,reason,scope,profit:null,peak:null,state:null});
  const recentGuide=previous?.guide&&Number.isFinite(previous.guide.at)&&now-previous.guide.at>=-5000&&now-previous.guide.at<=180000;
  const overview=accountOverview(account,now);
  const accountAt=account?.hostedAccount?.lastSeenAt??account?.pod?.lastSeenAt;
  // Use original MT5 timestamp, not the time that the browser received the HTTP response.
  const mt5Fresh=overview.count!==null&&Number.isFinite(accountAt)&&now-accountAt>=-5000&&now-accountAt<=30000;
  const positions=mt5Fresh?account.positions.filter(p=>p.symbol===pair):[];
  const freshPositions=positions.every(p=>Number.isFinite(p.updatedAt)&&now-p.updatedAt>=-5000&&now-p.updatedAt<=30000);
  if(mt5Fresh&&!freshPositions)return wait('SEMAK POSISI MT5','Bacaan posisi dah lewat. Semak harga, SL dan TP1 di MT5.','MT5 · bacaan terakhir');
  const sides=[...new Set(positions.map(p=>p.side))];
  if(sides.length>1)return wait('SEMAK BUY DAN SELL','Semak SL dan TP1 setiap posisi di MT5.','MT5 · posisi bercampur');
  const actual=positions.length>0&&['BUY','SELL'].includes(sides[0]);
  const reference=!actual&&['SOP','RETAINED'].includes(plan?.mode)&&plan.sourceMode==='SOP'&&['BUY','SELL'].includes(plan.side);
  const acct=account?.hostedAccount?.accountMask??account?.pod?.accountMask??'';
  if(!mt5Fresh&&previous?.id?.startsWith('MT5|')&&recentGuide&&(!account||acct===previous.guide.account)){
   return {...wait('PANDUAN EXIT TERAKHIR',previous.guide.label+' · '+previous.guide.reason,'MT5 · bacaan terakhir'),state:previous,guideAt:previous.guide.at};
  }
  const actualId=actual?'MT5|'+acct+'|'+pair+'|'+positions.map(p=>String(p.ticket)+':'+p.volume+':'+p.entry).sort().join(','):null;
  // The MT5 basket and the Pine plan have independent activation identities.
  const gate=view?.exitTp1;
  const gateKey=actual?actualId:reference?gate?.key:null;
  const previouslyReached=!!gateKey&&previous?.gateKey===gateKey&&previous?.tp1Activated===true;
  const hit=actual?positions.every(p=>Number.isFinite(p.currentPrice)&&Number.isFinite(p.entry)&&Number.isFinite(p.tp1)&&
    (p.side==='BUY'?p.tp1>p.entry&&p.currentPrice>=p.tp1:p.tp1<p.entry&&p.currentPrice<=p.tp1)):reference&&gate?.status==='REACHED';
  const activated=!!gateKey&&(previouslyReached||hit);
  const posSide=actual?sides[0]:plan?.side;
  const posProfit=actual&&positions.every(p=>Number.isFinite(p.profitUsd))?positions.reduce((n,p)=>n+p.profitUsd,0):null;
  const idle=(label,reason,scope)=>({...wait(label,reason,scope),profit:posProfit,
   state:gateKey?{id:gateKey,gateKey,tp1Activated:false}:null});
  if(!actual&&!reference)return idle(mt5Fresh?'TIADA POSISI TERBUKA':'SEMAK POSISI MT5',
   mt5Fresh?'Bila ada posisi, semak SL dan TP1. Meter bermula selepas TP1.':'Jika ada posisi, semak SL dan TP1 di MT5.','Panduan sebelum TP1');
  if(!activated){
   if(!actual&&gate?.status==='BEFORE_TP1_SL')
    return idle('SL PELAN DISENTUH','Semak posisi sendiri di MT5. Pelan ini tamat sebelum TP1.','Rujukan Pine');
   const levels=actual?positions:[{entry:plan.levels?.entry,tp1:plan.levels?.tp1}];
   const sign=posSide==='BUY'?1:-1;
   const hasTarget=levels.every(p=>Number.isFinite(p.entry)&&Number.isFinite(p.tp1)&&p.tp1>0&&sign*(p.tp1-p.entry)>0);
   return idle('PANTAU '+posSide+' · SEBELUM TP1',hasTarget?(actual?'Semak SL aktif dan jarak ke TP1. Meter selepas TP1.':'Pantau jarak harga ke TP1 dan SL pelan.'):
    'TP1 belum dapat disahkan. Semak paras TP1 dan SL asal.',
    actual?'MT5 · posisi '+posSide:'Rujukan Pine · pelan '+posSide);
  }
  const gated=(r)=>({...r,state:{...(r.state??{}),gateKey,tp1Activated:true}});
  if(!actual&&(!feedLive||!displayFresh(view,now))){
   const retained=exitReference(view,other,previous,{now,feedLive});
   return gated({...retained,stage:'WAIT',label:'PANDUAN EXIT TERAKHIR',
    reason:retained.stage==='WAIT'?'Semak harga dan SL semasa sebelum buat keputusan.':retained.label+' · '+retained.reason,
    guideAt:number(m?.signalObservedAt)});
  }
  const side=posSide,scope=actual?'MT5 · '+side+' · TP1 tercapai':'Rujukan Pine · '+(plan.mode==='RETAINED'?'Pelan terakhir ':'')+side+' · TP1 tercapai · bukan posisi MT5';
  if(!feedLive||!displayFresh(view,now))return gated({...wait('TP1 DAH CAPAI',
   'Analisis arah sedang lewat. Semak floating P/L dan SL aktif di MT5.',scope),state:previous,profit:posProfit});
  const oppositeView=other?.symbol===pair&&Number(other.timeframe)!==tf&&displayFresh(other,now)&&other.market.signalObservedAt<=m.signalObservedAt+5000?other:null;
  const compare=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a>b?'BUY':a<b?'SELL':null:null;
  const ownHema=compare(m.hemaFast??m.hema20,m.hemaSlow??m.hema40),otherHema=compare(oppositeView?.market?.hemaFast??oppositeView?.market?.hema20,oppositeView?.market?.hemaSlow??oppositeView?.market?.hema40);
  const s=m.strategyNormal?.sop??{},advisor=s.advisor??m.setupMeta?.dashboardAi??{},dash=advisor.dashboard??m.dashboard??{},st=view.exitStructure;
  const sign=side==='BUY'?1:-1;
  const protectedStop=actual&&positions.every(p=>Number.isFinite(p.activeSl)&&p.activeSl>0&&Number.isFinite(p.entry)&&sign*(p.activeSl-p.entry)>=0);
  const common=k=>actual&&positions.every(p=>Number.isFinite(p[k])&&Math.abs(p[k]-positions[0][k])<1e-8)?positions[0][k]:null;
  const actualPlan=actual?{entry:common('entry'),tp1:common('tp1'),tp2:common('tp2'),tp3:common('tp3')}:null;
  const id=actual?actualId:'PINE|'+pair+'|'+side+'|'+gateKey;
  const input={now,position:{id,side,pair,tf,status:'OPEN',at:actual?Math.min(accountAt,...positions.map(p=>p.updatedAt)):m.signalObservedAt,
   openedAt:actual?Math.max(...positions.map(p=>Number(p.openedAt)||0)):0,profit:posProfit,hasProtectedStop:protectedStop,
   // Current chart plan must never overwrite actual fills, SL or TP levels. MT5 only reports TP1–TP3 here.
   plan:reference?plan.levels:actualPlan,lockVerified:false},
   feed:{pair,tf,at:m.signalObservedAt,price:m.price,bar:st?.bar,swingAt:st?.swingAt,swing:side==='BUY'?st?.low:st?.high,
    close:m.confirmed===true?(s.currentBar?.close??m.close):null,confirmed:m.confirmed===true,
    wave:compare(m.waveTrend1,m.waveTrend2),hema1:tf===1?ownHema:otherHema,hema3:tf===3?ownHema:otherHema,
    momentum:exitDirection(m.momentum??advisor.momentum),basis:m.basis,
    bottomBar:exitDirection(m.bottomBarDirection??advisor.bottomBarDirection),
    mtfTrend:exitDirection(advisor.mtfOverall),mtfScore:s.mtfScore??advisor.mtfScore,
    buyStrength:view.directionalStrength?.buy,sellStrength:view.directionalStrength?.sell,
    forecast:exitDirection(s.forecast??m.normal3Forecast),next3:exitDirection(dash.next3Bars),orderBlock:exitDirection(dash.orderBlock??advisor.orderBlock),
    chopIndex:m.chopIndex??s.chopIndex??dash.chop,atr:s.atrReference??m.atr,
    atrLow:s.entrySafety?.atrMin,atrHigh:s.entrySafety?.atrMax,chopBlocked:s.entrySafety?.chopBlocked,
    pineExit:reference?(m.positionManagement?.action??m.positionExitAction):null}};
  const result=exitEngine.analyze(input,previous);
  if(reference&&result.stage==='WAIT'){
   const guide=exitReference(view,other,result,{now,feedLive});
   return gated(guide.stage==='WAIT'?{...guide,label:'TP1 PELAN DAH CAPAI',reason:'Semak harga dan SL semasa sebelum buat keputusan.'}:guide);
  }
  // MT5 currentPrice is a broker-reported mark, not a guaranteed fill.
  const stopNear=actual&&positions.some(p=>Number.isFinite(p.currentPrice)&&Number.isFinite(p.activeSl)&&p.activeSl>0&&sign*(p.currentPrice-p.activeSl)<=0);
  if(stopNear&&result.stage!=='WAIT'&&result.stage!=='EXIT'){result.stage='PROTECT';result.label='JAGA PROFIT';result.riskReason='Harga laporan MT5 di paras SL aktif. Semak status posisi.';result.heldStage='PROTECT';}

  let label=result.label,reason=result.reason;
  if(actual&&result.stage==='WAIT'){label='TP1 DAH CAPAI';reason='Semak floating P/L dan SL aktif di MT5. Bacaan arah belum lengkap.';}
  if(!actual&&result.stage==='PROTECT'){label='WASPADA EXIT';reason='Rujukan Pine: beberapa bacaan melawan pelan. Semak posisi sendiri.';}
  else if(actual&&result.stage==='PROTECT'&&!(posProfit>0)){label='KAWAL RISIKO';reason=posProfit===null?'P/L MT5 tidak tersedia. Semak risiko posisi.':'Posisi belum untung. Semak risiko dan SL MT5.';}
  else if(actual&&result.stage==='PROTECT')reason=result.riskReason??'Risiko meningkat. Semak perlindungan profit dan SL.';
  else if(result.stage==='HOLD')reason='Momentum masih menyokong arah posisi / pelan.';
  else if(result.stage==='WEAK')reason=result.riskReason??'Momentum mula lemah. Pantau perubahan trend.';
  else if(result.stage==='EXIT')reason=result.confirmations>=2?'Reversal disahkan mengikut logik ujian. Semak '+(actual?'posisi MT5.':'posisi sendiri.'):'Amaran reversal terdahulu masih aktif. Tunggu pemulihan.';
  const guide={account:acct,label,reason,at:m.signalObservedAt};
  return gated({...result,label,reason,scope,profit:actual?posProfit:null,peak:actual?result.peak:null,protectedStop,state:{...result,guide},reference});
 }
 return {exitView,exitReference,fresh,displayFresh,available,latestView,stableDirection,mergeDashboardView,chartPresentation,planProgress,visualSetup,context,quote,lastQuote,createTape,sparkline,accountOverview,pineAnalysis,scanner,tradeGuide,projectThreeCandles,activeThreeCandleGuide,setupEvidence,pineEvidence,setupVerdict,strongestSetup,dashboardAction,setupHeading,strengthAlert};
});
