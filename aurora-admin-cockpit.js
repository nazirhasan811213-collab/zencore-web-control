(() => {
 'use strict';
 const $=id=>document.getElementById(id),symbols=['XAUUSD','BTCUSD'];
 const refreshMs=5000,snapshots=new Map(),pushedViews=new Map(),pushedChartViews=new Map(),pushedConfirmed=new Map(),stableDirections=new Map();
 let failed=false,stopped=false;
 let scannerMt5Ready=false,scannerAutoOn=null,exitAccount=null;
 const exitStates=new Map();
 const Live=window.ZenCoreDashboardLive,activity=[],activityState=new Map(),cardsBySymbol=new Map();
 const snapshotKey='zencore-dashboard-snapshot-v1';
 const persistentSnapshotKey='zencore-aurora-market-v2';
 // Retain only genuine, timestamped Pine readings across reloads/weekends.
 // A retained quote never changes freshness or authorizes entry.
 function retainedReading(v,now=Date.now()){
  const m=v?.market,at=Number(m?.signalObservedAt??m?.receivedAt),price=Number(m?.price);
  return v?.status!=='INVALID_TIME'&&m?.symbol===v?.symbol&&Number.isFinite(at)&&at>0&&now-at>=-5000&&Number.isFinite(price)&&price>0
   ?{price,at,timeframe:v.timeframe}:null;
 }
 try{
  const stored=[...JSON.parse(window.localStorage.getItem(persistentSnapshotKey)||'[]'),...JSON.parse(window.sessionStorage.getItem(snapshotKey)||'[]')];
  for(const view of stored){
   if(symbols.includes(view?.symbol)&&[1,3].includes(view.timeframe)&&
    view.market?.symbol===view.symbol&&retainedReading(view))
    {const key=view.symbol+'|'+view.timeframe,old=snapshots.get(key);if(!old||retainedReading(view).at>=retainedReading(old).at)snapshots.set(key,{...view,status:'STALE',entryReady:false});}
  }
 }catch(_){}

 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const format=(v,symbol)=>v==null||v===''||!Number.isFinite(Number(v))?'—':Number(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:symbol==='XAUUSD'?3:2});
 const metric=(field,value)=>{
  field.textContent=value;
  field.parentElement.hidden=value==='—';
  return value!=='—';
 };
 const link=(symbol,tf)=>'/analysis?pair='+encodeURIComponent(symbol)+'&tf='+tf;
 const settingsFrame=$('dashboardAutoSettingsFrame');
 let settingsObserver;
 function fitSettingsFrame(){
  settingsObserver?.disconnect();
  const panel=settingsFrame.contentDocument?.querySelector('.dashboard-settings-view .autotrade-shell');
  if(!panel)return;
  const fit=()=>{
   const height=Math.ceil(panel.getBoundingClientRect().height);
   settingsFrame.height=String(height);
  };
  settingsObserver=new ResizeObserver(fit);
  settingsObserver.observe(panel);
  fit();
 }
 settingsFrame?.addEventListener('load',fitSettingsFrame);
 if(settingsFrame?.contentDocument?.readyState==='complete')fitSettingsFrame();
 function fresh(v){return !failed&&Live.displayFresh(v);}
 function ready(v){const now=Date.now(),observed=Number(v?.market?.signalObservedAt);return fresh(v)&&v.entryReady&&Number.isFinite(observed)&&now-observed<=30000&&now<(v.entryReadyUntil??Infinity);}
 function state(v){return !fresh(v)?'WAITING':ready(v)?'SOLID '+v.market.strategyNormal.side:v.displayState==='READY'?'WAIT CONFIRMATION':(v.displayState||v.market?.strategyNormal?.state||'WATCH').replaceAll('_',' ');}
 function dot(id,live){$(id).classList.toggle('live',live);}
 async function api(path,body){
  const options={credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000)};
  if(body)throw Error('AURORA_READ_ONLY');
  const r=await fetch(path,options);
  if(r.status===401){stopped=true;location.replace('/login');throw Error('SESSION');}
  if(!r.ok){
   const data=body?await r.json().catch(()=>null):null;
   throw Error(data?.error||'UNAVAILABLE');
  }
  return r.json();
 }
 function views(){return [...snapshots.values()];}
 for(const symbol of symbols){
  const card=$('pairCardTemplate').content.firstElementChild.cloneNode(true);
  card.dataset.pair=symbol;
  const fields=Object.fromEntries([...card.querySelectorAll('[data-field]')].map(node=>[node.dataset.field,node]));
  fields.symbol.textContent=symbol;
  fields.name.textContent=symbol==='XAUUSD'?'Gold':'Bitcoin';
  fields.timeframe.setAttribute('aria-label','Timeframe pelan '+symbol);
  fields.timeframe.onchange=render;
  fields.openChart.onclick=()=>{
   $('chartPair').value=symbol;
   const selector=document.querySelector('[data-chart-tf="'+fields.timeframe.value+'"]');
   selector?.click();
  };
  cardsBySymbol.set(symbol,{card,fields,tape:Live.createTape(),scene:window.ZenCorePriceMap?.mount(card)});
  card.hidden=symbol!==symbols[0];
  $('pairCards').append(card);
 }
 const scannerTabs=[...document.querySelectorAll('[data-scanner-pair]')];
 for(const tab of scannerTabs)tab.onclick=()=>{
  const symbol=tab.dataset.scannerPair;
  for(const choice of scannerTabs)choice.setAttribute('aria-pressed',String(choice===tab));
  for(const [pair,{card}] of cardsBySymbol)card.hidden=pair!==symbol;
  const active=cardsBySymbol.get(symbol)?.card;
  const command=active?.querySelector('.aurora-command');
  if(command){command.before($('pineChart'));$('chartPair').value=symbol;selectChart();}

 };
 function selectScannerView(card,selected){
  for(const tab of card.querySelectorAll('[data-scanner-view]')){
   tab.setAttribute('aria-pressed',String(tab.dataset.scannerView===selected));
  }
  for(const panel of card.querySelectorAll('[data-scanner-panel]')){
   panel.hidden=panel.dataset.scannerPanel!==selected;
  }
 }
 for(const {card} of cardsBySymbol.values()){
  for(const tab of card.querySelectorAll('[data-scanner-view]')){
   tab.onclick=()=>selectScannerView(card,tab.dataset.scannerView);
  }
 }
 function drawScannerDial(canvas,score,tone){
  const key=score+'|'+tone;
  if(canvas.dataset.rendered===key)return;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  canvas.dataset.rendered=key;
  ctx.clearRect(0,0,440,240);
  ctx.lineCap='round';
  const arc=(end,color,width,y=206)=>{
   ctx.beginPath();
   ctx.lineWidth=width;
   ctx.strokeStyle=color;
   ctx.arc(220,y,171,Math.PI,end);
   ctx.stroke();
  };
  arc(Math.PI*2,'#071117',36,218);
  arc(Math.PI*2,'#253b42',32,215);
  arc(Math.PI*2,'#344e54',28);
  if(score>0){
   const end=Math.PI*(1+score/100);
   const palette={buy:['#e3ffce','#68e7a0','#23704e'],sell:['#ffe0d6','#ff8f86','#9e3d49'],wait:['#fff0be','#ebc276','#89613a']}[tone];
   const gloss=ctx.createLinearGradient(0,15,0,230);
   palette.forEach((color,index)=>gloss.addColorStop(index/2,color));
   arc(end,palette[2],33,214);
   ctx.shadowColor=palette[1];
   ctx.shadowBlur=11;
   arc(end,gloss,26);
   ctx.shadowBlur=0;
  }
 }
 const dashboardCharts=new Map(),brokerQuotes=new Map();
 let chartFrame={},chartSummary='';
 const chartTimeframes=[1,3,5];
 let chartTf=1;
 function selectChart(){
  const symbol=$('chartPair').value;
  for(const pair of symbols)for(const tf of chartTimeframes){
   const host=$(pair==='XAUUSD'?'dashboardChart'+tf:'dashboardBitcoinChart'+tf);
   const key=pair+'|'+tf;
   host.hidden=pair!==symbol||tf!==chartTf;
   if(pair===symbol&&tf===chartTf&&!dashboardCharts.has(key))dashboardCharts.set(key,window.ZenCoreIndicatorChart?.mount(host,tf,pair,tf===3));
  }
  renderChart();
  const chart=dashboardCharts.get(symbol+'|'+chartTf);
  chart?.updateQuote(brokerQuotes.get(symbol));
  chart?.resize();
 }
 $('chartPair').onchange=selectChart;
 for(const button of document.querySelectorAll('[data-chart-tf]'))button.onclick=()=>{
  chartTf=Number(button.dataset.chartTf);
  for(const choice of document.querySelectorAll('[data-chart-tf]'))choice.setAttribute('aria-pressed',String(choice===button));
  selectChart();
 };
 function trendSources(symbol){return [...[1,3].map(tf=>snapshots.get(symbol+'|'+tf)),...(pushedViews.get(symbol)||[]),...(pushedConfirmed.get(symbol)||[])].filter(v=>v?.market?.symbol===symbol);}
 function renderTrend(symbol){
  const item=cardsBySymbol.get(symbol),admin=window.ZenCoreAuroraAdmin;
  if(!item||!admin)return;
  const tf=Number(item.fields.timeframe.value),v=snapshots.get(symbol+'|'+tf),other=snapshots.get(symbol+'|'+(tf===1?3:1));
  const context={symbol,tf,v,other,trendViews:trendSources(symbol),stableView:stableDirections.get(symbol+'|'+tf)?.view??v,now:Date.now(),card:item.card};
  admin.updateSetupPanel(context,admin.updateTrend(context,Live),Live);
 }
 function renderQuotes(){
  const now=Date.now();
  for(const [symbol,{fields,tape}] of cardsBySymbol){
   // Price is independent of the selected analysis TF; use the latest genuine
   // quote for this pair from the pushed Pine stream or the polling fallback.
   const pushed=pushedViews.get(symbol)||[];
   const sourceViews=[1,3].map(tf=>Live.latestView(snapshots.get(symbol+'|'+tf),
     pushed.find(v=>Number(v.timeframe)===tf))).filter(v=>v?.market?.symbol===symbol);
   const newest=window.ZenCoreAuroraAdmin?.latestPrice(sourceViews,symbol,now,Live);
   const prior=tape.points().at(-1);
   const q=newest?.live&&(!prior||newest.at>=prior.at)?newest.view:null;
   if(q)tape.push(q);
   const lastLive=tape.points().at(-1);
   const retained=newest??Live.lastQuote(sourceViews,now);
   const last=q?{price:q.market.price,at:q.market.signalObservedAt??q.market.receivedAt,timeframe:q.timeframe,delta:lastLive?.at===(q.market.signalObservedAt??q.market.receivedAt)?lastLive.delta:null}:retained&&(!lastLive||retained.at>=lastLive.at)?retained:lastLive;
   fields.price.textContent=format(last?.price,symbol);
   fields.quoteStatus.textContent=q?'HARGA LIVE · PINE':last?'HARGA TERAKHIR':'TUNGGU DATA';
   fields.quoteStatus.classList.toggle('live',!!q);
   const delta=q?last?.delta:null;
   fields.delta.textContent=delta==null?'':(delta>0?'↑ +':delta<0?'↓ −':'')+format(Math.abs(delta),symbol)+' USD';
   fields.delta.className=delta>0?'buy':delta<0?'sell':'';
   renderPriceMap(symbol,last?{...last,live:!!q}:null);
   fields.source.textContent=last?(q?'Pine TF':'Harga Pine terakhir · TF')+last.timeframe+' · '+new Date(last.at).toLocaleString('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour12:false})+' MYT · '+Math.max(0,Math.floor((now-last.at)/1000))+'s lalu':'Menunggu data Pine';
  }
 }
 function renderChart(){
  const chartSymbol=$('chartPair').value;
  const pushed=pushedViews.get(chartSymbol)||[];
  // Seed/restore the selected chart from already fetched Pine snapshots if
  // the chart stream has not delivered that timeframe yet.
  const chartQuotes=[1,3].map(tf=>Live.latestView(
   snapshots.get(chartSymbol+'|'+tf),pushed.find(v=>Number(v.timeframe)===tf))).filter(Boolean);
  const key=chartSymbol+'|'+chartTf;
  const sourceTf=chartTf===5?1:chartTf,latest=chartQuotes.find(v=>Number(v.timeframe)===sourceTf);
  const market=latest?.market??null,live=Live.displayFresh(latest);
  const chartMarket=(pushedChartViews.get(chartSymbol)||[]).find(v=>Number(v.timeframe)===sourceTf)?.market??null;
  if(chartFrame.key!==key||chartFrame.market!==market||chartFrame.live!==live||chartFrame.chartMarket!==chartMarket){
   chartFrame={key,market,live,chartMarket};
   dashboardCharts.get(key)?.update(market,live,chartMarket);
  }
  const labels=chartQuotes.map(v=>chartSymbol+' · TF'+v.timeframe+' · '+(Live.displayFresh(v)?'CANDLE LIVE':'DATA TERAKHIR'));
  const summary=labels.join('|');
  if(chartSummary!==summary){
   chartSummary=summary;
   $('liveTfSummary').replaceChildren(...labels.map(label=>el('span',label)));
  }
 }
 function trackActivity(){
  let changed=false;
  for(const v of views()){
   if(!fresh(v))continue;const n=v.market.strategyNormal||{},s=n.sop||{},key=v.symbol+'|'+v.timeframe,fingerprint=[state(v),n.side,s.hemaShape?.state,v.market.positionManagement?.action].join('|');
   if(activityState.get(key)===fingerprint)continue;activityState.set(key,fingerprint);
   changed=true;activity.unshift({at:Number(v.market.signalObservedAt)||Number(v.market.receivedAt),text:v.symbol+' · TF'+v.timeframe+' · '+state(v)+(s.hemaShape?' · HEMA '+s.hemaShape.state:'')+(!['HOLD','IDLE','NONE'].includes(v.market.positionManagement?.action||'HOLD')?' · ARAHAN PINE '+v.market.positionManagement.action:'')});
  }
  activity.splice(6);if(changed&&activity.length)$('marketActivity').replaceChildren(...activity.map(a=>{const li=el('li');li.append(el('time',new Date(a.at).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour12:false})+' MYT'),el('span',a.text));return li;}));
 }
 function acceptChartQuote(symbol,quote){
  if(quote?.symbol!==symbol||!Number.isSafeInteger(quote.at)||quote.at>Date.now()+3000||
     Date.now()-quote.at>10000||quote.at<=(brokerQuotes.get(symbol)?.at??0))return;
  brokerQuotes.set(symbol,quote);
  if($('chartPair').value===symbol)dashboardCharts.get(symbol+'|'+chartTf)?.updateQuote(quote);
 }
 const liveSignals=new Map(),marketConnections=[];
 function applyLiveSnapshot(symbol,snapshot){
  if(!snapshot?.ok||snapshot.symbol!==symbol||!Array.isArray(snapshot.views)||
   !Array.isArray(snapshot.confirmedViews)||!Array.isArray(snapshot.signals))return false;
  for(const [store,received] of [[pushedViews,snapshot.views],[pushedChartViews,snapshot.chartViews??[]],[pushedConfirmed,snapshot.confirmedViews]]){
   const previous=store.get(symbol)||[];
   store.set(symbol,[1,3].map(tf=>Live.latestView(previous.find(v=>Number(v.timeframe)===tf),
    received.find(v=>v.market?.symbol===symbol&&Number(v.timeframe)===tf))).filter(Boolean));
  }
  acceptChartQuote(symbol,snapshot.chartQuote);
  liveSignals.set(symbol,snapshot.signals.filter(signal=>signal.symbol===symbol));
  renderQuotes();renderChart();renderTrend(symbol);renderLiveSignal();
  return true;
 }
 let shownSignal=null;
 function renderLiveSignal(){
  const now=Date.now();
  const signal=[...liveSignals.values()].flat().filter(item=>item.expiresAt>now&&item.issuedAt<=now+5000)
   .sort((a,b)=>b.issuedAt-a.issuedAt)[0]??null;
  if(shownSignal===signal)return;
  shownSignal=signal;
  $('liveSignalPanel').hidden=!signal;
  $('liveSignalTitle').textContent=signal?signal.symbol+' · TF'+signal.timeframe+' · '+signal.side:'';
  $('liveSignalDetail').textContent=signal?
   'Entry '+format(signal.entry,signal.symbol)+' · SL '+format(signal.sl,signal.symbol)+' · TP1 '+format(signal.tp1,signal.symbol):'';
 }
 function startMarketStreams(){
  for(const symbol of symbols){
   const path='/api/analysis/timeframes',query='?view=live&symbol='+symbol;
   const stream=window.EventSource?new EventSource(path+'/events'+query):null;
   let fetching=false,sequence=0,lastFrameAt=0;
   const fallback=async()=>{
    if(stopped||fetching||document.visibilityState==='hidden'||Date.now()-lastFrameAt<20000)return;
    const requestedAtSequence=sequence;
    fetching=true;
    try{
     const data=await api(path+query);
     if(!stopped&&sequence===requestedAtSequence)applyLiveSnapshot(symbol,data);
    }catch(_){}finally{fetching=false;}
   };
   const disconnected=()=>{lastFrameAt=0;fallback();};
   if(stream){
    stream.addEventListener('timeframes',event=>{try{
     if(!stopped&&applyLiveSnapshot(symbol,JSON.parse(event.data))){lastFrameAt=Date.now();sequence++;}
    }catch(_){}});
    stream.addEventListener('chart-quote',event=>{try{if(!stopped)acceptChartQuote(symbol,JSON.parse(event.data));}catch(_){}});
    stream.addEventListener('unavailable',disconnected);
    stream.onerror=disconnected;
   }else fallback();
   const timer=setInterval(fallback,3000);
   marketConnections.push({refresh:fallback,close:()=>{stream?.close();clearInterval(timer);}});
  }
 }
 function renderPriceMap(symbol,quote){
  const item=cardsBySymbol.get(symbol),plan=item.mapPlan;
  if(!plan||!item.scene)return;
  const reading=quote??item.mapQuote;
  const quoteKey=[reading?.price,reading?.at,!!reading?.live].join('|');
  if(item.renderedMapPlan===plan&&item.mapQuoteKey===quoteKey)return;
  item.renderedMapPlan=plan;item.mapQuote=reading;item.mapQuoteKey=quoteKey;
  item.scene.update({...plan,quoteReading:reading},value=>format(value,symbol));
  const readout=item.card.querySelector('[data-map-readout]');
  if(readout&&/rujukan sahaja/i.test(readout.textContent))readout.textContent=readout.textContent.replace(/rujukan sahaja,?/gi,'menunggu kemas kini;');
 }
 function renderPineEvidence(panel,pine){
  const groups=pine?.groups??[];
  const key=JSON.stringify(groups);
  if(panel.dataset.evidence===key)return;
  panel.dataset.evidence=key;
  panel.replaceChildren(...groups.map(([title,rows])=>{
   const section=el('section'),heading=el('h4',title),list=el('dl',undefined,'scanner-signals');
   for(const [name,value] of rows){
    const row=el('div');
    row.append(el('dt',name),el('dd',value));
    list.append(row);
   }
   section.append(heading,list);
   return section;
  }));
 }
 function renderExitMeter(fields,symbol,tf,v,current){
  if(!fields.exitMeter||!Live.exitView)return;
  const key=symbol+'|'+tf,other=snapshots.get(symbol+'|'+(tf===1?3:1));
  const r=Live.exitView(v,other,exitAccount,exitStates.get(key),{feedLive:current});
  if(r.state)exitStates.set(key,r.state);else exitStates.delete(key);
  const angles={HOLD:-67.5,WEAK:-22.5,PROTECT:22.5,EXIT:67.5},active=Object.hasOwn(angles,r.stage);
  fields.exitMeter.dataset.stage=r.stage;
  fields.exitScope.textContent=r.scope+(Number.isFinite(r.guideAt)?' · '+new Date(r.guideAt).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})+' MYT':'');
  fields.exitStatus.textContent=r.label;fields.exitReason.textContent=r.reason;
  fields.exitNeedle.setAttribute('visibility',active?'visible':'hidden');
  fields.exitNeedle.setAttribute('transform','rotate('+(angles[r.stage]??0)+' 160 149)');
  fields.exitSegments.setAttribute('opacity',active?'1':'.28');
  const usd=n=>Number.isFinite(n)?'USD '+n.toFixed(2):'—';
  fields.exitCash.hidden=!Number.isFinite(r.profit)&&!Number.isFinite(r.peak);
  fields.exitProfit.textContent=usd(r.profit);fields.exitPeak.textContent=usd(r.peak);
  fields.exitNote.textContent=(r.protectedStop?'SL laporan MT5 di BE/profit harga. · ':'')+'Beta · '+(r.known===5?'teras 5/5 · sokongan '+r.coverage+'/16 · ':'')+'bukan auto close.';
  if(r.partial)fields.exitNote.textContent=(r.late?'Bacaan terakhir · bukan signal live.':'Bacaan indikator · bukan posisi MT5.')+' Tiada auto close.';
 }
 function render(){
  const now=Date.now();
  renderQuotes();const all=views();
  const live=!failed&&all.some(fresh);dot('feedDot',live);$('feedState').textContent=live?'SNAPSHOT PINE':all.length?'PAPAR BACAAN TERAKHIR':'TUNGGU DATA';
  const verdicts=all.map(v=>({symbol:v.symbol,timeframe:v.timeframe,verdict:Live.setupVerdict(v,{live:fresh(v),entryReady:ready(v)})}));
  const best=Live.strongestSetup(verdicts.filter(item=>{
   const v=snapshots.get(item.symbol+'|'+item.timeframe);
   const display=Live.visualSetup(v,Live.scanner(v,{live:fresh(v),entryReady:ready(v)}));
   return !display||display.aligned;
  }));
  $('bestSetupPanel').dataset.risk=best?'positive':'unknown';
  $('bestSetupTitle').textContent=best?best.symbol+' · TF'+best.timeframe+' · '+best.verdict.side:'Tiada signal pilihan sekarang';
  $('bestSetupDetail').textContent=best?'TP1 '+format(best.verdict.tp1,best.symbol)+' · SL '+format(best.verdict.sl,best.symbol)+' · Semak status candle susulan di kad setup.'
   :'Tunggu setup yang lulus SOP, disokong indikator dan mempunyai ruang ke TP1.';
  for(const [symbol,{fields}] of cardsBySymbol){
   const tf=Number(fields.timeframe.value),v=snapshots.get(symbol+'|'+tf)??{timeframe:tf};
   const current=fresh(v),market=v?.market?.symbol===symbol?v.market:null;
   const snapshotAt=Number(market?.receivedAt);
   const context=market?Live.context(v,snapshotAt):null;
   const outlook=market?v.outlook5:null;
   const stableKey=symbol+'|'+tf;
   const stable=Live.stableDirection(stableDirections.get(stableKey),v,now);
   if(stable)stableDirections.set(stableKey,stable);
   const stableView=stable?.view??v,stableMarket=stableView.market;
   const stableSop=stableMarket?.strategyNormal?.sop;
   const stableAdvisor=stableSop?.advisor??stableMarket?.setupMeta?.dashboardAi;
   const stableDashboard=stableAdvisor?.dashboard??stableMarket?.dashboard;
   const sop=market?.strategyNormal?.sop;
   const advisor=sop?.advisor??market?.setupMeta?.dashboardAi;
   const dashboard=advisor?.dashboard??market?.dashboard;
   const indicatorNumber=value=>Number.isFinite(value)?value.toLocaleString('en-US',{maximumFractionDigits:3}):'—';
   const indicatorText=value=>typeof value==='string'&&value.trim()?value.trim():'—';
   fields.outlookHeading.textContent='Bacaan sokongan Pine · M'+tf;
   fields.pineChop.textContent=indicatorNumber(market?.chopIndex??sop?.chopIndex??dashboard?.chop);
   fields.pineNextThree.textContent=indicatorText(stableDashboard?.next3Bars);
   fields.pineMtfTrend.textContent=indicatorText(stableAdvisor?.mtfOverall);
   fields.pineMtfScore.textContent=indicatorNumber(stableSop?.mtfScore??stableAdvisor?.mtfScore);
   fields.outlookNote.textContent=current?'— bermaksud Pine belum hantar bacaan itu.':market?'Bacaan Pine terakhir · tunggu kemas kini.':'Tunggu data Pine terkini.';
   const baseVerdict=verdicts.find(v=>v.symbol===symbol&&v.timeframe===tf)?.verdict;
   const alert=current?v.nextCandleAlert:null;
   const verdict=alert?.tone==='high'
    ?{...baseVerdict,...alert,detail:alert.detail+' Paras amaran '+format(alert.failedLevel,symbol)+'.'}
    :alert?.tone==='watch'&&baseVerdict?.tone==='positive'?{...baseVerdict,...alert}:baseVerdict;
   fields.setupRisk.dataset.risk=verdict?.tone??'unknown';
   fields.setupRisk.hidden=!verdict?.reward;
   fields.setupDistances.hidden=!verdict?.reward;
   fields.setupDistances.textContent=verdict?.reward
    ?'Jarak dari harga Pine · TP1 '+format(verdict.reward,symbol)+' · SL '+format(verdict.loss,symbol)+' · Sebelum kos.'
    :'';
   const entryReady=ready(v);
   const evidence=market?Live.setupEvidence(v,entryReady):null;
   const assessment=evidence?.assessment;
   const scan=Live.scanner(v,{live:current,showSnapshot:!!market,entryReady,mt5Ready:scannerMt5Ready,autoOn:scannerAutoOn});
   const strength=market?stableView.directionalStrength:null;
   const regime=strength?.conditions;
   metric(fields.buyStrength,Number.isFinite(strength?.buy)?strength.buy+'/100':'—');
   metric(fields.sellStrength,Number.isFinite(strength?.sell)?strength.sell+'/100':'—');
   const regimeLabel={Bertrend:'Harga bergerak sehala',Peralihan:'Arah sedang terbentuk',Mendatar:'Harga berulang-alik'};
   const marketReasons={
    RANGE:'Harga masih bergerak dalam julat.',
    INDICATORS:'HEMA dan WaveTrend belum menyokong arah skor yang sama.',
    SCORE:'Perbezaan skor masih kecil atau sokongan arah belum cukup kuat.',
    ALIGNED:'Skor, HEMA dan WaveTrend menyokong arah yang sama.'
   };
   metric(fields.marketRegime,regimeLabel[regime?.regime]||'—');
   const action=Live.dashboardAction(v,scan,verdict,{live:current,entryReady});
   const visual=Live.chartPresentation(v,scan),savedPlan=visual.levels;
   const display=Live.visualSetup(v,scan,{live:current,entryReady,strength});
   const reference=!!display&&!display.aligned;
   const heading=reference?display.heading:Live.setupHeading(v,action);
   if(reference){fields.setupRisk.hidden=true;fields.setupDistances.hidden=true;}
   fields.marketNext.textContent=heading;
   const stableStamp=stable?' · '+(stable.confirmed?'Candle disahkan':'Bacaan awal · tunggu candle tutup')+' '+new Date(stable.at).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})+' MYT':'';
   fields.liveScoreNote.textContent=(current?(marketReasons[regime?.reason]??'Menunggu bacaan Pine.'):'Data Pine belum segar.')+stableStamp;
   const range=!reference&&current&&v.chartPlan?.mode!=='NONE'&&v.chartPlan?.mode!=='CANDIDATE'&&v.chartPlan?.mode!=='RETAINED'?evidence?.range:null;
   const price=Number(v?.market?.price);
   const progressed=range&&Number.isFinite(price)&&price>0&&(evidence.side==='BUY'?price>range.high:price<range.low);
   const stoppedAt=Number(scan.levels.sl);
   const invalid=range&&Number.isFinite(price)&&price>0&&stoppedAt>0&&(evidence.side==='BUY'?price<=stoppedAt:price>=stoppedAt);
   metric(fields.priceRange,range&&!progressed&&!invalid?format(range.low,symbol)+' – '+format(range.high,symbol):'—');
   metric(fields.roadblock,format(reference?null:evidence?.obstacle,symbol));
   fields.projectionNote.textContent=invalid?'Harga sudah melepasi paras pembatalan pelan. Tunggu setup baharu.'
    :progressed?'Harga sudah melepasi julat anggaran. Semak pelan dan status posisi semasa.'
    :range?'Anggaran '+(tf===1?'30':'60')+' minit daripada ATR dan struktur searah. Paras TP penuh di bawah.'
    :current?'Julat belum tersedia untuk pelan ini. Semak paras Pine dan struktur semasa.':'Tunggu data Pine terkini.';
   fields.dataEvidence.textContent=evidence?[
    'Bacaan diterima '+new Date(snapshotAt).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})+' MYT',
    evidence.lag===null?'':'Latensi '+(evidence.lag/1000).toFixed(1)+'s',
    evidence.coverage===null?'':'Liputan input '+evidence.coverage+'%',
    evidence.atr===null?'':'ATR '+format(evidence.atr,symbol),
    evidence.support===null?'':'Support '+format(evidence.support,symbol),
    evidence.resistance===null?'':'Resistance '+format(evidence.resistance,symbol)
   ].filter(Boolean).join(' · '):'';
   fields.technicalEvidence.textContent=evidence&&!reference
    ?[...evidence.lines,...evidence.warnings,evidence.missing.length?'Data belum lengkap '+evidence.missing.join(', '):''].filter(Boolean).join(' · '):'';
   fields.strengthPanel.dataset.tone=reference?'wait':scan.tone;
   fields.guidance.dataset.tone=reference?'wait':scan.tone;
   fields.nextAction.textContent=heading;
   const pine=evidence?.pine;
   fields.nextDetail.textContent=(reference?display.detail:(heading===action.title?'':action.title+' · ')+action.detail).replace(/rujukan sahaja/gi,'menunggu kemas kini');
   const hasSavedLevel=Number.isFinite(savedPlan.entry)&&savedPlan.entry>0;
   const activeEntry=current&&entryReady&&!reference&&visual.mode!=='NONE'&&visual.mode!=='CANDIDATE'&&visual.mode!=='RETAINED'&&scan.entryPrice!==null&&verdict?.tone==='positive'&&(visual.mode==='LEGACY'||savedPlan.entry===scan.entryPrice);
   fields.nextEntryBox.hidden=!activeEntry&&!hasSavedLevel;
   fields.nextEntryLabel.textContent=visual.mode==='RETAINED'?'Entry pelan terakhir':visual.mode==='CANDIDATE'?'Calon entry Pine · belum sah':activeEntry?'Harga entry Pine':current?'Paras entry pelan':'Paras entry terakhir';
   fields.nextEntrySymbol.textContent=symbol;
   fields.nextEntryPrice.textContent=format(activeEntry?scan.entryPrice:savedPlan.entry,symbol);
   fields.nextSuggestion.textContent=reference?display.next:action.next;
   const guide=Live.tradeGuide(v,scan,{evidence,outlook});
   const item=cardsBySymbol.get(symbol);
   item.mapPlan={market,symbol,tf,current,scan:{...scan,levels:savedPlan,visualMode:visual.mode},entryReady:!reference&&entryReady&&visual.mode!=='CANDIDATE'&&visual.mode!=='NONE'&&visual.mode!=='RETAINED'};
   renderPriceMap(symbol);
   const stop=format(savedPlan.sl,symbol),target=format(savedPlan.tp1,symbol);
   fields.nextMetrics.hidden=stop==='—'&&target==='—';
   fields.nextStop.textContent=stop;
   fields.nextTarget.textContent=target;
   fields.nextRatioRow.hidden=!guide.rewardRisk||!activeEntry;
   fields.nextRatio.textContent=guide.rewardRisk?guide.rewardRisk.current.toFixed(2)+':1':'—';
   fields.nextEvidence.textContent=!reference&&guide.indicators.length?guide.indicators.join(' · '):'Semak Bukti Pine.';
   fields.nextGeometry.textContent=guide.rewardRisk&&activeEntry
    ?'Nisbah ke TP1 · Entry '+guide.rewardRisk.planned.toFixed(2)+':1 · Kini '+guide.rewardRisk.current.toFixed(2)+':1.'+
     (guide.obstruction===null?'':' Halangan sebelum TP1 di '+format(guide.obstruction,symbol)+'.')+
     (guide.coverage===null?'':' Liputan data setup '+guide.coverage+'%.')+(guide.guidance?' '+guide.guidance:'')
    :hasSavedLevel?'Semak semula paras pelan dengan signal Pine baharu sebelum guna.':'Paras entry, SL dan TP1 belum tersedia.';
   renderPineEvidence(fields.pineEvidence,reference?null:pine);
   const labels=['Feed','SOLID','SOP'];
   for(const [index,key] of ['stepFeed','stepSolid','stepSop'].entries()){
    const step=reference&&index>0?'wait':scan.steps[index];
    fields[key].dataset.state=step;
    fields[key].textContent=labels[index]+(step==='pass'?' · Lulus':' · Tunggu');
   }
   let hasIndicators=false;
   const stableForecast=stable?Live.scanner(stableView,{live:false,showSnapshot:true}).readings.forecast:scan.readings.forecast;
   for(const [key,value] of Object.entries({...scan.readings,forecast:stableForecast})){
    hasIndicators=metric(fields[key],typeof value==='string'?value.replace(/^NEUTRAL\b/i,'ARAH BELUM JELAS'):value)||hasIndicators;
    fields[key].dataset.direction=value==='BUY'||value==='SELL'?value:'';
   }
   fields.indicatorEmpty.hidden=hasIndicators;
   let hasPlan=false;
   for(const key of ['entry','sl','tp1','tp2','tp3','tp4','tp5'])
    hasPlan=metric(fields[key],format(savedPlan[key],symbol))||hasPlan;
   fields.planEmpty.hidden=hasPlan;
   const technicalScore=assessment?.status==='AVAILABLE'&&Number.isFinite(assessment.overall)?assessment.overall:null;
   const rawScore=display?(reference?display.score:assessment?.side===display.side?technicalScore??display.score:display.score):technicalScore??context?.score;
   const score=market&&Number.isFinite(rawScore)&&rawScore>=0&&rawScore<=100?Math.round(rawScore):null;
   fields.strengthTf.textContent='TF'+tf+(display?(display.side?' · Pelan '+display.side:' · Tiada zone'):score===null?'':technicalScore===null?' · Skor Pine':' · '+evidence.scope+(assessment.side?' '+assessment.side:''));
   fields.strengthScore.textContent=score===null?'—':score+'/100';
   const setupAlert=Live.strengthAlert(v,scan,verdict,{live:current,entryReady:!reference&&entryReady,score,display});
   fields.state.textContent=setupAlert.title;
   fields.strength.textContent=setupAlert.note.replace(/rujukan sahaja/gi,'menunggu kemas kini');
   fields.strengthAlert.textContent=setupAlert.alert;
   drawScannerDial(fields.dial,score,reference?'wait':scan.tone);
   fields.analysisSummary.textContent=reference?display.detail.replace(/rujukan sahaja/gi,'menunggu kemas kini'):stable?Live.context(stableView,stable.at)?.summary??'Menunggu bacaan Pine TF'+tf+'.':context?context.summary:'Menunggu bacaan Pine TF'+tf+'.';
   fields.analysisReason.textContent=reference?display.next:current&&context?context.advice:'';
   renderExitMeter(fields,symbol,tf,v,current);
   fields.analysis.href=link(symbol,tf);
    window.ZenCoreAuroraAdmin?.update({card:cardsBySymbol.get(symbol).card,v,other:snapshots.get(symbol+'|'+(tf===1?3:1)),symbol,tf,current,scan,verdict,evidence,assessment,stableView,visual,reference,entryReady,score,account:exitAccount,action,now,trendViews:trendSources(symbol)});
  }
 }
 async function poll(){
  if(stopped)return;
  const started=Date.now();
  try{
   const payload=await api('/api/trading-cockpit');
   if(!payload.ok||!Array.isArray(payload.pairs))throw Error('DATA');
   failed=false;
   const updated=new Set();
   for(const pair of payload.pairs){
    for(const view of pair.views||[]){
     const tf=Number(view.timeframe),key=pair.symbol+'|'+tf,previous=snapshots.get(key);
     updated.add(key);
     if((!view.market||view.status==='INVALID_TIME')&&previous?.market){
      snapshots.set(key,{...previous,chartPlan:view.chartPlan??previous.chartPlan,status:'STALE'});
      continue;
     }
     snapshots.set(key,Live.mergeDashboardView(previous,{...view,symbol:pair.symbol,timeframe:tf}));
    }
   }
   for(const [key,view] of snapshots)if(!updated.has(key))snapshots.set(key,{...view,status:'STALE'});
   try{
    const saved=JSON.stringify(views().filter(v=>retainedReading(v)).map(v=>({...v,status:'STALE',entryReady:false})));
    window.sessionStorage.setItem(snapshotKey,saved);
    window.localStorage.setItem(persistentSnapshotKey,saved);
   }catch(_){}
   trackActivity();
  }catch(_){failed=true;}
  render();
  document.dispatchEvent(new CustomEvent('zencore:dashboard',{detail:{views:views().filter(v=>v.symbol==='XAUUSD'),failed}}));
  if(!stopped)setTimeout(poll,Math.max(0,refreshMs-(Date.now()-started)));
 }
 function renderAccount(a){
  const v=Live.accountOverview(a),set=(id,value)=>{if($(id))$(id).textContent=value;};
  set('overviewAccount',v.account);set('overviewServer',v.server);set('overviewPositions',v.count??'—');
  set('overviewModes',v.count===null?'Menunggu laporan MT5':`Scalping: ${v.tf1}${v.tf15 ? " • Posisi TF15 sedia ada: " + v.tf15 : ""}`);
  const snapshotLabel={FRESH:'Snapshot MT5',DELAYED:'Snapshot MT5 · '+v.ageSeconds+'s lalu',
    STALE:'Snapshot MT5 tamat tempoh',UNAVAILABLE:'Status MT5 tidak tersedia',WAITING:'Menunggu snapshot MT5'}[v.snapshotStatus];
  set('overviewLot',v.lot===null?snapshotLabel:v.lot.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:3})+' total lot');
  set('overviewFloating',v.floating===null?'—':'USD '+v.floating.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}));
  set('overviewFloatingSource',snapshotLabel);
  $('quickProfitCard').classList.toggle('profit',v.floating>0);
  $('quickProfitCard').classList.toggle('loss',v.floating<0);
  set('overviewSeen',v.lastSeen?'Laporan terakhir MT5 '+new Date(v.lastSeen).toLocaleTimeString('ms-MY',{timeZone:'Asia/Kuala_Lumpur'})+' MYT':snapshotLabel);
 }
 const quickForm=$('quickOrder'),quickStatus=$('quickStatus'),quickCloseAll=$('quickCloseAll');
 const quickConfirm=$('quickConfirm'),quickConfirmSend=$('quickConfirmSend');
 let quickReady=false,quickPending=false,quickAccount='',closeAllBinding=null,draftOrder=null;
 let closeAllUnavailableReason='Menyemak sambungan MT5 untuk Close All…';
 function draftReady(order){
  if(!order||quickPending||order.accountMask!==quickAccount)return false;
  return order.side==='CLOSE_ALL'?!!closeAllBinding&&order.binding===closeAllBinding:quickReady;
 }
 function updateQuickButtons(){
  quickForm.querySelectorAll('button[type=submit]').forEach(b=>{b.disabled=!quickReady||quickPending;});
  quickCloseAll.disabled=quickPending;
  quickCloseAll.title=closeAllUnavailableReason || 'Tutup semua posisi terbuka pada akaun MT5 ini';
  quickConfirmSend.disabled=!draftReady(draftOrder);
 }
 function confirmQuickOrder(order,details){
  if(quickConfirm.open||!draftReady(order))return;
  draftOrder=order;
  $('quickConfirmTitle').textContent=order.side==='CLOSE_ALL'?'Sahkan CLOSE ALL':'Sahkan order MT5';
  $('quickConfirmDetails').textContent=details;
  quickConfirmSend.textContent=order.side==='CLOSE_ALL'?'TUTUP SEMUA POSISI':'HANTAR '+order.side;
  quickConfirmSend.dataset.side=order.side;
  quickConfirm.returnValue='';
  updateQuickButtons();
  quickConfirm.showModal();
 }
 quickForm.addEventListener('submit',e=>{
  e.preventDefault();
  const side=e.submitter?.value,symbol=$('quickPair').value,lot=Number($('quickLot').value);
  if(!['BUY','SELL'].includes(side)||!quickForm.reportValidity())return;
  confirmQuickOrder({side,symbol,lot,accountMask:quickAccount},
   `${side} ${symbol} · ${lot} lot · MT5 ${quickAccount}. SL ikut tetapan Auto Trade.`);
 });
 quickCloseAll.addEventListener('click',()=>{
  if(!quickAccount||!closeAllBinding){
   quickStatus.textContent=closeAllUnavailableReason || 'Sambungan MT5 untuk Close All belum tersedia.';
   return;
  }
  confirmQuickOrder({side:'CLOSE_ALL',accountMask:quickAccount,binding:closeAllBinding},
   `Tutup semua posisi terbuka pada MT5 ${quickAccount}, termasuk posisi manual dan Auto Trade. Pending order kekal aktif. Auto Trade boleh membuka posisi baharu.`);
 });
 quickConfirm.addEventListener('close',()=>{
  const order=draftOrder;
  draftOrder=null;
  if(quickConfirm.returnValue!=='send'||!order)return;
  if(!draftReady(order)){
   quickStatus.textContent='Sambungan atau akaun MT5 berubah. Semak dashboard.';
   return;
  }
  submitQuickOrder(order);
 });
 async function submitQuickOrder(order){
  if(document.body.classList.contains('aurora-admin'))return;
  const closing=order.side==='CLOSE_ALL';
  const endpoint=closing?'/api/auto-trade/manual-close-all':'/api/auto-trade/manual-order';
  const payload=closing?{confirmation:'CLOSE_ALL',binding:order.binding}:order;
  quickPending=true;
  updateQuickButtons();
  quickStatus.textContent='Menghantar ke MT5…';
  try{
   const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({...payload,requestId:crypto.randomUUID()}),signal:AbortSignal.timeout(8000)});
   const data=await r.json();
   if(r.status>=500)throw Error('Status penghantaran belum disahkan. Semak MT5 sebelum cuba lagi.');
   if(!r.ok)throw Error(data.error||'Arahan ditolak.');
   const statusUrl='/api/auto-trade/manual-order?id='+encodeURIComponent(data.commandId);
   const deadline=Date.now()+25000;
   quickStatus.textContent='Arahan diterima ZenCore. Menunggu Connector…';
   let lastStatus='PENDING';
   while(!stopped&&Date.now()<deadline){
    let order;
    const started=Date.now();
    try{
     const response=await fetch(statusUrl+'&after='+lastStatus,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(3500)});
     if(response.status===401||response.status===403||response.status===404){
      quickStatus.textContent='Status order tidak dapat disemak. Semak MT5 sebelum cuba lagi.';
      return;
     }
     if(response.ok)order=await response.json();
    }catch(_){/* A status check can be retried without submitting another order. */}
    if(order?.status==='EXECUTED'){
     quickStatus.textContent=closing
      ?(order.code==='NO_OPEN_POSITIONS'?'Tiada posisi terbuka pada MT5.':'MT5 sahkan semua posisi ditutup.')
      :'MT5 sahkan order dilaksanakan.';
     return;
    }
    if(['FAILED','REJECTED','CANCELLED','CANCELED'].includes(order?.status)){
     quickStatus.textContent=closing
      ?(order.code==='POSITIONS_REMAIN'?'Masih ada posisi terbuka. Semak MT5.':
        order.code==='MT5_CLOSE_ALL_NOT_READY'?'Sambungan atau akaun MT5 berubah. Semak dashboard.':
        'CLOSE ALL tidak disahkan · '+(order.code||order.status))
      :'Order tidak disahkan: '+(order.code||order.status);
     return;
    }
    if(order?.status==='EXPIRED'){
     quickStatus.textContent='Tempoh arahan tamat tanpa pengesahan MT5. Semak posisi sebelum cuba lagi.';return;
    }
    if(order?.status==='DELIVERED')quickStatus.textContent='Arahan dihantar ke Connector. Menunggu pengesahan MT5…';
    if(!order)quickStatus.textContent='Menyemak semula status order…';
    if(!order||order.status===lastStatus){
     // Back off only on a quick idle response (older servers or another open tab).
     const wait=Math.max(0,500-(Date.now()-started));
     if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
    }
    lastStatus=order?.status==='DELIVERED'?'DELIVERED':'PENDING';
   }
   quickStatus.textContent='MT5 belum mengesahkan order. Semak posisi sebelum cuba lagi.';
  }catch(error){
   quickStatus.textContent=['TimeoutError','AbortError','TypeError','SyntaxError'].includes(error.name)
    ?'Status penghantaran belum disahkan. Semak MT5 sebelum cuba lagi.':error.message;
  }
  finally{quickPending=false;updateQuickButtons();}
 }
 const autoCard=$('quickAutoTrade'),autoDialog=$('quickAutoDialog');
 const autoOn=$('quickAutoOn'),autoStop=$('quickAutoStop'),autoSend=$('quickAutoSend');
 const autoCancel=$('quickAutoCancel'),autoError=$('quickAutoError'),autoConfirmation=$('quickAutoConfirmation');
 let autoAccount=null,autoAction=null,autoPending=false,autoPaused=false,autoRevision=0;
 function canChangeAuto(action){
  const c=autoAccount?.control,s=c?.effectiveState;
  if(autoPending||autoAccount?.viewerMode||!s)return false;
  return action==='on'?c.canTurnOn===true&&!['ON','ARMING','STOPPING','EMERGENCY_CLOSING'].includes(s):
   !['UNPROVISIONED','STOPPED','STOPPING','EMERGENCY_CLOSING'].includes(s);
 }
 function renderAutoControls(){
  const c=autoAccount?.control,s=c?.effectiveState;
  autoCard.hidden=autoAccount?.viewerMode===true;
  const shown=s==='ON'&&autoPaused?'PAUSED':s;
  autoCard.dataset.state=shown||'';
  $('quickAutoState').textContent=shown?.replaceAll('_',' ')||'SEMAK STATUS';
  $('quickAutoNote').textContent=c?.lastError||({
   ON:c?.canEnter?'Setup READY boleh dihantar ke MT5.':'Entry baharu disekat buat masa ini.',
   PAUSED:'Penghantaran entry sedang dijeda.',
   ARMING:'Menunggu pengesahan ON daripada MT5.',
   STOPPING:'Menunggu pengesahan STOP daripada MT5.',
   STOPPED:'Entry baharu dihentikan.',
   UNPROVISIONED:'Sambungkan akaun MT5 dahulu.'
  }[shown]||'Status sistem belum tersedia.');
  autoOn.disabled=!canChangeAuto('on');
  autoStop.disabled=!canChangeAuto('stop');
 }
 function openAutoDialog(action){
  if(!canChangeAuto(action))return;
  const on=action==='on',pod=autoAccount.pod,phrase='AKTIFKAN '+(pod?.tradeMode==='REAL'?'REAL':'DEMO');
  autoAction={action,phrase,mask:pod?.accountMask,mode:pod?.tradeMode};
  $('quickAutoDialogTitle').textContent=on?'Hidupkan Auto Trade':'Hentikan entry baharu';
  $('quickAutoDialogNote').textContent=on
   ?'Taip frasa pengesahan untuk benarkan entry Auto Trade'+(pod?.accountMask?' pada MT5 '+pod.accountMask:'.')
   :'Posisi terbuka akan terus diurus oleh sistem exit.';
  $('quickAutoPhrase').textContent=phrase;
  $('quickAutoConfirmLabel').hidden=!on;
  autoConfirmation.value='';
  autoConfirmation.required=on;
  autoError.textContent='';
  autoSend.textContent=on?'ON SISTEM':'STOP ENTRY';
  autoDialog.showModal();
 }
 autoOn.addEventListener('click',()=>openAutoDialog('on'));
 autoStop.addEventListener('click',()=>openAutoDialog('stop'));
 autoCancel.addEventListener('click',()=>autoDialog.close());
 autoDialog.addEventListener('cancel',e=>{if(autoPending)e.preventDefault();});
 $('quickAutoForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const draft=autoAction,pod=autoAccount?.pod;
  if(!draft||autoPending)return;
  if(!canChangeAuto(draft.action)||draft.mask!==pod?.accountMask||draft.mode!==pod?.tradeMode){
   autoError.textContent='Status sistem atau akaun MT5 berubah. Buka semula pengesahan.';
   return;
  }
  const turningOn=draft.action==='on';
  const confirmation=autoConfirmation.value.trim().toUpperCase();
  if(turningOn&&confirmation!==draft.phrase){autoError.textContent='Taip '+draft.phrase+' untuk meneruskan.';return;}
  autoPending=true;
  autoRevision++;
  autoSend.disabled=autoCancel.disabled=autoConfirmation.disabled=true;
  autoError.textContent='';
  renderAutoControls();
  try{
   autoAccount=await api('/api/auto-trade/'+draft.action,turningOn?{confirmation}:{});
   autoDialog.close();
  }catch(error){
   autoError.textContent=error.name==='TimeoutError'||error.name==='TypeError'||error.message==='UNAVAILABLE'
    ?'Arahan belum disahkan. Semak status sistem sebelum cuba lagi.':error.message;
  }finally{
   autoRevision++;
   autoPending=false;
   autoSend.disabled=autoCancel.disabled=autoConfirmation.disabled=false;
   renderAutoControls();
  }
 });
 async function connections(){
  if(stopped)return;
  const otherStatus=Promise.allSettled([api('/api/analysis-alerts/settings'),api('/ready')]);
  const revision=autoRevision;
  const account=await api('/api/auto-trade/state').catch(()=>null);
  exitAccount=account;
  if(!autoPending&&revision===autoRevision){autoAccount=account;renderAutoControls();}
  quickForm.hidden=account?.viewerMode===true;
  const wasReady=quickReady, couldClose=!!closeAllBinding, previousCloseReason=closeAllUnavailableReason;
  quickReady=account?.manualOrderReady===true;
  quickAccount=account?.pod?.accountMask||'';
  closeAllBinding=account?.manualCloseAllBinding||null;
  closeAllUnavailableReason=closeAllBinding?null:(account?.manualCloseAllUnavailableReason || 'Sambungan MT5 untuk Close All belum tersedia.');
  updateQuickButtons();
  if(!quickPending&&(wasReady!==quickReady||couldClose!==!!closeAllBinding||previousCloseReason!==closeAllUnavailableReason||quickStatus.textContent==='Menyemak sambungan MT5…')) {
   quickStatus.textContent=quickReady?'MT5 '+quickAccount:closeAllBinding
    ?'MT5 '+quickAccount+' · Close All tersedia'
    :'Sambungan MT5 untuk order belum tersedia.';
  }
  renderAccount(account);
  $('mt5State').textContent=account?.connection?.label||'STATUS BELUM ADA';
  dot('mt5Dot',account?.connection?.connected===true||account?.connection?.state==='CONNECTED');
  const [alerts,health]=await otherStatus;
  const state=account?.control?.effectiveState||'STOPPED';
  const paused=health.status==='fulfilled'?health.value?.autoEntry?.signalsPaused:null;
  if(paused!==null&&paused!==undefined){autoPaused=paused;renderAutoControls();}
  $('tradeState').textContent=!account?'STATUS BELUM ADA':paused===true?'PAUSED':state==='ON'&&paused===null?'ON • SEMAK STATUS':state.replaceAll('_',' ');
  dot('tradeDot',!!account&&state==='ON'&&paused===false);
  scannerMt5Ready=account?.connection?.ready===true||account?.connection?.state==='READY';
  scannerAutoOn=!account||(state==='ON'&&paused==null)?null:state==='ON'&&paused===false;
  render();
  const p=alerts.status==='fulfilled'?alerts.value.settings:null;
  const enabled=p?.verified&&p.telegramEnabled&&p.telegramAvailable;
  $('telegramState').textContent=enabled?'AKTIF':p?.telegramAvailable?'BELUM DIAKTIFKAN':p?'BELUM ADA':'STATUS BELUM ADA';
  dot('telegramDot',!!enabled);
  if(!stopped)setTimeout(connections,5000);
 }
 api('/auth/me').then(j=>{
  const role=j.user?.role;
  $('welcomeName').textContent=role==='viewer'?'Public Demo • View Only':j.user?.displayName||'Trader';
  for(const link of document.querySelectorAll('[data-aurora-admin-only]'))link.hidden=role!=='admin';
  $('auroraMt5Summary').hidden=!['admin','client','ib'].includes(role);
  if(role==='viewer')$('auroraClassicLink').title='Dashboard asal · paparan sahaja';
 }).catch(()=>{});
 $('logoutButton').onclick=async()=>{$('logoutButton').disabled=true;try{await fetch('/auth/logout',{method:'POST',credentials:'same-origin',headers:{Accept:'application/json'}});}finally{location.replace('/login');}};
 const initialCommand=cardsBySymbol.get(symbols[0])?.card.querySelector('.aurora-command');if(initialCommand)initialCommand.before($('pineChart'));selectChart();render();poll();connections();startMarketStreams();let stateKey='';const clockTimer=setInterval(()=>{
  const key=views().map(v=>String(fresh(v))+String(ready(v))).join('|');
  if(key!==stateKey){stateKey=key;render();}
  else {renderQuotes();for(const symbol of symbols)renderTrend(symbol);}
  renderChart();dashboardCharts.get($('chartPair').value+'|'+chartTf)?.checkQuote();renderLiveSignal();
 },1000);
 function resumeChart(){
  if(stopped||document.visibilityState==='hidden')return;
  marketConnections.forEach(connection=>connection.refresh());
  chartFrame={};
  selectChart();
 }
 document.addEventListener?.('visibilitychange',resumeChart);
 window.addEventListener('pageshow',e=>{if(e.persisted)resumeChart();});
 window.addEventListener('pagehide',e=>{
  // Returning via browser back/forward must not permanently stop the dashboard.
  if(e.persisted)return;
  stopped=true;marketConnections.forEach(connection=>connection.close());clearInterval(clockTimer);
  document.removeEventListener?.('visibilitychange',resumeChart);
 });
})();

