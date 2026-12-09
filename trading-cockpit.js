(() => {
 'use strict';
 const $=id=>document.getElementById(id),symbols=['XAUUSD','BTCUSD'];
 let payload=null,failed=false,stopped=false,streams=[],pushedViews=new Map();
 let scannerMt5Ready=false,scannerAutoOn=null;
 const Live=window.ZenCoreDashboardLive,activity=[],activityState=new Map(),cardsBySymbol=new Map();
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const format=(v,symbol)=>v==null||v===''||!Number.isFinite(Number(v))?'—':Number(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:symbol==='XAUUSD'?3:2});
 function orderBlockPlan(value){
  const label=typeof value==='string'?value.trim().toUpperCase():'';
  switch(label){
   case 'ZC_OB_TESTING':return ['Tunggu dulu · Harga tengah uji zon. Tengok candle tutup di mana.','Arah belum jelas'];
   case 'ZC_OB_UNCONFIRMED':return ['Tunggu dulu · Candle dah tutup, tapi belum ada arah jelas.','Arah belum jelas'];
   case 'ZC_OB_BOUNCE_CONFIRMED':return ['Pantau BUY · Harga dah melantun dan candle tutup atas zon bawah.','Bullish · Harga boleh sambung naik'];
   case 'ZC_OB_REJECTION_CONFIRMED':return ['Pantau SELL · Harga dah patah turun dan candle tutup bawah zon atas.','Bearish · Harga boleh sambung turun'];
   case 'ZC_OB_SUPPORT_BROKEN':return ['Pantau SELL · Candle dah pecah bawah zon. Kalau harga uji balik dan gagal naik, bias SELL masih ada.','Bearish · Harga boleh sambung turun'];
   case 'ZC_OB_RESISTANCE_BROKEN':return ['Pantau BUY · Candle dah pecah atas zon. Kalau harga uji balik dan bertahan, bias BUY masih ada.','Bullish · Harga boleh sambung naik'];
   default:return ['Tiada reaksi zon yang disahkan sekarang.','Arah belum jelas'];
  }
 }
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
 function fresh(v){return !failed&&Live.fresh(v);}
 function ready(v){const now=Date.now(),observed=Number(v.market?.signalObservedAt);return fresh(v)&&v.entryReady&&Number.isFinite(observed)&&now-observed<=30000&&now<(v.entryReadyUntil??Infinity);}
 function state(v){return !fresh(v)?'WAITING':ready(v)?'SOLID '+v.market.strategyNormal.side:v.displayState==='READY'?'WAIT CONFIRMATION':(v.displayState||v.market?.strategyNormal?.state||'WATCH').replaceAll('_',' ');}
 function tone(v){return ready(v)?v.market.strategyNormal.side==='BUY'?'buy':'sell':'';}
 function dot(id,live){$(id).classList.toggle('live',live);}
 async function api(path,body){
  const options={credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(8000)};
  if(body){options.method='POST';options.body=JSON.stringify(body);options.headers['Content-Type']='application/json';}
  const r=await fetch(path,options);
  if(r.status===401){stopped=true;location.replace('/login');throw Error('SESSION');}
  if(!r.ok){
   const data=body?await r.json().catch(()=>null):null;
   throw Error(data?.error||'UNAVAILABLE');
  }
  return r.json();
 }
 function views(){
  return symbols.flatMap(symbol=>[1,3].map(timeframe=>{
   const view=payload?.pairs?.find(p=>p.symbol===symbol)?.views?.find(v=>Number(v.timeframe)===timeframe);
   const pushed=pushedViews.get(symbol)?.find(v=>Number(v.timeframe)===timeframe);
   return {...(Live.latestView(view,pushed)||{timeframe,status:'WAITING',displayState:'WAITING',market:null}),symbol,timeframe};
  }));
 }
 function quotesFor(symbol){
  return [...(failed?[]:views().filter(v=>v.symbol===symbol)),...(pushedViews.get(symbol)||[])].filter(v=>v.market?.symbol===symbol);
 }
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
 const dashboardCharts=new Map();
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
  renderLive();
  dashboardCharts.get(symbol+'|'+chartTf)?.resize();
 }
 $('chartPair').onchange=selectChart;
 for(const button of document.querySelectorAll('[data-chart-tf]'))button.onclick=()=>{
  chartTf=Number(button.dataset.chartTf);
  for(const choice of document.querySelectorAll('[data-chart-tf]'))choice.setAttribute('aria-pressed',String(choice===button));
  selectChart();
 };
 function renderLive(){
  const now=Date.now();
  for(const [symbol,{fields,tape}] of cardsBySymbol){
   const sourceViews=views().filter(v=>v.symbol===symbol);
   const q=Live.quote(quotesFor(symbol),now);
   if(q)tape.push(q);
   const lastLive=tape.points().at(-1);
   const retained=Live.lastQuote(sourceViews,now);
   const last=q?lastLive:retained&&(!lastLive||retained.at>lastLive.at)?retained:lastLive;
   fields.price.textContent=format(last?.price,symbol);
   fields.quoteStatus.textContent=q?'FEED LIVE':last?'HARGA TERAKHIR':'TUNGGU DATA';
   fields.quoteStatus.classList.toggle('live',!!q);
   const delta=q?last?.delta:null;
   fields.delta.textContent=delta==null?'':(delta>0?'↑ +':delta<0?'↓ −':'')+format(Math.abs(delta),symbol)+' USD';
   fields.delta.className=delta>0?'buy':delta<0?'sell':'';
   fields.source.textContent=last?(q?'Pine TF':'Harga Pine terakhir · TF')+last.timeframe+' · '+new Date(last.at).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour12:false})+' MYT':'Menunggu data Pine';
  }
  const chartSymbol=$('chartPair').value;
  const chartQuotes=quotesFor(chartSymbol).sort((a,b)=>Number(b.market.signalObservedAt||b.market.receivedAt)-Number(a.market.signalObservedAt||a.market.receivedAt));
  for(const tf of chartTimeframes){
   const chart=dashboardCharts.get(chartSymbol+'|'+tf);
   if(!chart)continue;
   const sourceTf=tf===5?1:tf;
   const latest=chartQuotes.find(v=>Number(v.timeframe)===sourceTf);
   chart.update(latest?.market||null,!!latest&&Live.fresh(latest));
  }
  const all=views();
  document.dispatchEvent(new CustomEvent('zencore:dashboard',{detail:{views:all.filter(v=>v.symbol==='XAUUSD'),failed}}));
  $('liveTfSummary').replaceChildren(...all.filter(v=>v.symbol===chartSymbol).map(v=>el('span',chartSymbol+' · TF'+v.timeframe+' · '+state(v),tone(v))));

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
 function startLiveStream(){
  if(!window.EventSource)return;
  for(const symbol of symbols){
   const stream=new EventSource('/api/analysis/timeframes/events?symbol='+symbol);
   streams.push(stream);
   stream.addEventListener('timeframes',e=>{try{
    const j=JSON.parse(e.data);
    if(j.ok&&j.symbol===symbol&&Array.isArray(j.views)){
     pushedViews.set(symbol,j.views);render();
    }
   }catch(_){}});
   const disconnected=()=>{pushedViews.delete(symbol);renderLive();};
   stream.addEventListener('unavailable',disconnected);stream.onerror=disconnected;
  }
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
 function render(){
  const now=Date.now();
  renderLive();const all=views();
  const live=all.filter(fresh).length;dot('feedDot',live>0);$('feedState').textContent=failed?'TERPUTUS':live?live+'/'+(symbols.length*2)+' FEED LIVE':'TUNGGU DATA';
  const verdicts=all.map(v=>({symbol:v.symbol,timeframe:v.timeframe,verdict:Live.setupVerdict(v,{live:fresh(v),entryReady:ready(v)})}));
  const best=Live.strongestSetup(verdicts);
  $('bestSetupPanel').dataset.risk=best?'positive':'unknown';
  $('bestSetupTitle').textContent=best?best.symbol+' · TF'+best.timeframe+' · '+best.verdict.side:'Tiada signal pilihan sekarang';
  $('bestSetupDetail').textContent=best?'TP1 '+format(best.verdict.tp1,best.symbol)+' · SL '+format(best.verdict.sl,best.symbol)+' · Semak status candle susulan di kad setup.'
   :'Tunggu setup yang lulus SOP, disokong indikator dan mempunyai ruang ke TP1.';
  for(const [symbol,{fields,scene}] of cardsBySymbol){
   const tf=Number(fields.timeframe.value),v=all.find(v=>v.symbol===symbol&&v.timeframe===tf);
   const current=fresh(v),available=Live.available(v)&&v.market?.symbol===symbol;
   const context=available?Live.context(v):null;
   const outlook=current&&v.outlook5?.until>now?v.outlook5:null;
   const market=current?v.market:null;
   const sop=market?.strategyNormal?.sop;
   const advisor=sop?.advisor??market?.setupMeta?.dashboardAi;
   const dashboard=advisor?.dashboard??market?.dashboard;
   const indicatorNumber=value=>Number.isFinite(value)?value.toLocaleString('en-US',{maximumFractionDigits:3}):'—';
   const indicatorText=value=>typeof value==='string'&&value.trim()?value.trim():'—';
   fields.outlookHeading.textContent='Bacaan Pasaran Pine · M'+tf;
   fields.pineChop.textContent=indicatorNumber(market?.chopIndex??sop?.chopIndex??dashboard?.chop);
   const [reaction,obBias]=orderBlockPlan(dashboard?.obPrediction);
   const low=dashboard?.obZoneLow,high=dashboard?.obZoneHigh;
   fields.pineOrderZone.textContent=Number.isFinite(low)&&Number.isFinite(high)&&low>0&&high>=low
    ?format(low,symbol)+' – '+format(high,symbol):'Paras zon belum diterima';
   fields.pineOrderBlock.textContent=market?reaction:'Tunggu data Pine terkini.';
   fields.pineOrderBias.textContent=market?obBias:'—';
   fields.pineNextThree.textContent=indicatorText(dashboard?.next3Bars);
   fields.pineMtfTrend.textContent=indicatorText(advisor?.mtfOverall);
   fields.pineMtfScore.textContent=indicatorNumber(sop?.mtfScore??advisor?.mtfScore);
   fields.outlookNote.textContent=current?'— bermaksud Pine belum hantar bacaan itu.':'Tunggu data Pine terkini.';
   const baseVerdict=verdicts.find(v=>v.symbol===symbol&&v.timeframe===tf)?.verdict;
   const alert=current?v.nextCandleAlert:null;
   const verdict=alert?.tone==='high'
    ?{...baseVerdict,...alert,detail:alert.detail+' Paras amaran '+format(alert.failedLevel,symbol)+'.'}
    :alert?.tone==='watch'&&baseVerdict?.tone==='positive'?{...baseVerdict,...alert}:baseVerdict;
   fields.setupRisk.dataset.risk=verdict?.tone??'unknown';
   fields.setupRiskTitle.textContent=verdict?.title??'TUNGGU';
   fields.setupRiskDetail.textContent=verdict?.detail??'Tunggu data Pine terkini.';
   fields.setupDistances.hidden=!verdict?.reward;
   fields.setupDistances.textContent=verdict?.reward
    ?'Jarak dari harga Pine · TP1 '+format(verdict.reward,symbol)+' · SL '+format(verdict.loss,symbol)+' · Sebelum kos.'
    :'';
   const entryReady=ready(v);
   const evidence=current?Live.setupEvidence(v,entryReady):null;
   const assessment=evidence?.assessment;
   const scan=Live.scanner(v,{live:current,entryReady,mt5Ready:scannerMt5Ready,autoOn:scannerAutoOn});
   const strength=current?v.directionalStrength:null;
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
   const alignment=Live.marketAlignment(v);
   const bias=regime?.bias;
   metric(fields.marketBias,bias==='BUY'?'Cenderung naik · BUY':bias==='SELL'?'Cenderung turun · SELL':regime?'Belum jelas':'—');
   if(current&&alignment.mixed)metric(fields.marketBias,'Bercampur · arah belum sepakat');
   fields.marketBias.dataset.direction=alignment.mixed?'':bias||'';
   fields.liveScoreNote.textContent=marketReasons[regime?.reason]??(current?'Menunggu bacaan Pine yang lengkap.':'Data Pine belum segar.');
   const range=scan.levels.entry&&scan.status!=='Arah bercanggah'&&scan.status!=='Signal tamat'?evidence?.range:null;
   const price=Number(v.market?.price);
   const progressed=range&&Number.isFinite(price)&&price>0&&(evidence.side==='BUY'?price>range.high:price<range.low);
   const stoppedAt=Number(scan.levels.sl);
   const invalid=range&&Number.isFinite(price)&&price>0&&stoppedAt>0&&(evidence.side==='BUY'?price<=stoppedAt:price>=stoppedAt);
   metric(fields.priceRange,range&&!progressed&&!invalid?format(range.low,symbol)+' – '+format(range.high,symbol):'—');
   metric(fields.roadblock,format(evidence?.obstacle,symbol));
   fields.projectionNote.textContent=invalid?'Harga sudah melepasi paras pembatalan pelan. Tunggu setup baharu.'
    :progressed?'Harga sudah melepasi julat anggaran. Semak pelan dan status posisi semasa.'
    :range?'Anggaran '+(tf===1?'30':'60')+' minit daripada ATR dan struktur searah. Paras TP penuh di bawah.'
    :current?'Julat belum tersedia untuk pelan ini. Semak paras Pine dan struktur semasa.':'Tunggu data Pine terkini.';
   fields.dataEvidence.textContent=evidence?[
    'Feed '+(context?.ageSeconds??'—')+'s lalu',
    evidence.lag===null?'':'Latensi '+(evidence.lag/1000).toFixed(1)+'s',
    evidence.coverage===null?'':'Liputan input '+evidence.coverage+'%',
    evidence.atr===null?'':'ATR '+format(evidence.atr,symbol),
    evidence.support===null?'':'Support '+format(evidence.support,symbol),
    evidence.resistance===null?'':'Resistance '+format(evidence.resistance,symbol)
   ].filter(Boolean).join(' · '):'';
   fields.technicalEvidence.textContent=evidence
    ?[...evidence.lines,...evidence.warnings,evidence.missing.length?'Data belum lengkap '+evidence.missing.join(', '):''].filter(Boolean).join(' · '):'';
   fields.state.textContent=scan.status;
   fields.strengthPanel.dataset.tone=scan.tone;
   fields.guidance.dataset.tone=scan.tone;
   fields.nextAction.textContent=scan.title;
   const pine=evidence?.pine;
   fields.nextDetail.textContent=scan.detail;
   fields.nextEntryBox.hidden=scan.entryPrice===null;
   fields.nextEntrySymbol.textContent=symbol;
   fields.nextEntryPrice.textContent=format(scan.entryPrice,symbol);
   fields.nextSuggestion.textContent=scan.suggestion;
   const normalizeMessage=text=>String(text??'').trim().toLocaleLowerCase('ms').replace(/[.!?]+$/,'');
   const suggestion=normalizeMessage(scan.suggestion);
   fields.nextSuggestionBlock.hidden=!suggestion||
    [scan.title,scan.detail,verdict?.title,verdict?.detail].some(message=>normalizeMessage(message)===suggestion);
   const guide=Live.tradeGuide(v,scan,{evidence,outlook});
   const horizon=Live.activeThreeCandleGuide(v,current,now);
   scene?.update({market:v.market,tf,current,scan,entryReady},value=>format(value,symbol));
   const directional=['BUY','SELL'].includes(horizon.state);
   fields.nextContext.hidden=!directional||alignment.mixed||scan.status==='Arah bercanggah'||scan.status==='Signal tamat';
   fields.nextContext.textContent=directional
    ?horizon.reason+' Batal di '+format(horizon.invalidation,symbol)+'.'
    :horizon.reason;
   fields.nextMetrics.hidden=!guide.rewardRisk;
   fields.nextRatio.textContent=guide.rewardRisk?guide.rewardRisk.current.toFixed(2)+':1':'—';
   fields.nextEvidence.textContent=guide.indicators.length?guide.indicators.join(' · '):'Semak Bukti Pine.';
   fields.nextGeometry.textContent=guide.rewardRisk
    ?'Nisbah ke TP1 · Entry '+guide.rewardRisk.planned.toFixed(2)+':1 · Kini '+guide.rewardRisk.current.toFixed(2)+':1.'+
     (guide.obstruction===null?'':' Halangan sebelum TP1 di '+format(guide.obstruction,symbol)+'.')+
     (guide.coverage===null?'':' Liputan data setup '+guide.coverage+'%.')+(guide.guidance?' '+guide.guidance:'')
    :'Tunggu entry, SL dan TP1.';
   renderPineEvidence(fields.pineEvidence,pine);
   const labels=['Feed','SOLID','SOP'];
   for(const [index,key] of ['stepFeed','stepSolid','stepSop'].entries()){
    fields[key].dataset.state=scan.steps[index];
    fields[key].textContent=labels[index]+(scan.steps[index]==='pass'?' · Lulus':' · Tunggu');
   }
   let hasIndicators=false;
   for(const [key,value] of Object.entries(scan.readings)){
    hasIndicators=metric(fields[key],value)||hasIndicators;
    fields[key].dataset.direction=value==='BUY'||value==='SELL'?value:'';
   }
   fields.indicatorEmpty.hidden=hasIndicators;
   let hasPlan=false;
   for(const key of ['entry','sl','tp1','tp2','tp3','tp4','tp5'])
    hasPlan=metric(fields[key],format(scan.levels[key],symbol))||hasPlan;
   fields.planEmpty.hidden=hasPlan;
   const technicalScore=assessment?.status==='AVAILABLE'&&Number.isFinite(assessment.overall)?assessment.overall:null;
   const rawScore=technicalScore??context?.score;
   const score=current&&Number.isFinite(rawScore)&&rawScore>=0&&rawScore<=100?Math.round(rawScore):null;
   fields.strengthTf.textContent='TF'+tf+(score===null?'':technicalScore===null?' · Skor Pine':' · '+evidence.scope+(assessment.side?' '+assessment.side:''));
   fields.strengthScore.textContent=score===null?'—':score+'/100';
   const currentBias=bias==='BUY'?'Cenderung naik':bias==='SELL'?'Cenderung turun':regimeLabel[regime?.regime]??'Arah belum jelas';
   const watchedSide=alignment.mixed?null:bias;
   const levels=v.nearbyLevels;
   const support=levels?.supports?.find(level=>Number.isFinite(level)&&level<price);
   const resistance=levels?.resistances?.find(level=>Number.isFinite(level)&&level>price);
   const watchLevels=[Number.isFinite(support)?'Sokongan '+format(support,symbol):'',Number.isFinite(resistance)?'Rintangan '+format(resistance,symbol):''].filter(Boolean).join(' · ');
   const matchingHorizon=directional&&horizon.state===watchedSide&&Number.isFinite(horizon.target)&&Number.isFinite(horizon.invalidation);
   const scenario=alignment.mixed?'Arah bercampur. Pantau reaksi harga di paras terdekat.'
    :matchingHorizon?'Jika harga kekal '+(watchedSide==='BUY'?'di atas ':'di bawah ')+format(horizon.invalidation,symbol)+
      ', pantau '+format(horizon.target,symbol)+' dalam unjuran tiga candle.'
    :watchedSide==='BUY'?'Jika candle tutup atas rintangan, pantau sambungan naik.'
    :watchedSide==='SELL'?'Jika candle tutup bawah sokongan, pantau sambungan turun.'
    :'Tunggu candle tutup di luar julat untuk arah lebih jelas.';
   const activeScore=scan.status!=='Signal tamat'&&evidence?.scope==='Setup'&&technicalScore!==null?technicalScore:null;
   const observedAt=Number(v.market?.signalObservedAt);
   fields.briefFeed.textContent=current&&Number.isFinite(observedAt)?'Pine · '+new Date(observedAt).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})+' MYT':'Menunggu data Pine terkini';
   fields.briefMarket.textContent=current?(alignment.mixed?'Arah bercampur':currentBias):'Data belum segar';
   fields.briefMarketDetail.textContent=current?(alignment.detail||fields.liveScoreNote.textContent):'';
   fields.briefEntry.textContent=!current?'Tunggu data':verdict?.tone==='high'||verdict?.tone==='watch'?verdict.title:scan.title;
   fields.briefEntryDetail.textContent=current?(verdict?.tone==='high'||verdict?.tone==='watch'?verdict.detail:scan.detail):'';
   fields.briefStrength.textContent=activeScore===null?'Tiada skor entry aktif':Math.round(activeScore)+'/100';
   fields.briefStrengthDetail.textContent=activeScore===null?(current?'Skor pasaran ada dalam bacaan terperinci.':''):'Skor sokongan teknikal setup.';
   fields.briefPrice.textContent=current?format(price,symbol):'—';
   fields.briefPath.textContent=current?[watchLevels,watchLevels||matchingHorizon||alignment.mixed?scenario:'Tunggu paras struktur yang sah.'].filter(Boolean).join('. '):'';
   fields.strength.textContent=score===null?'':'Skor sokongan teknikal';
   drawScannerDial(fields.dial,score,scan.tone);
   fields.analysisSummary.textContent=context&&current?context.summary:'Menunggu bacaan Pine TF'+tf+'.';
   fields.analysisReason.textContent=context&&current?context.advice:'';
   fields.analysis.href=link(symbol,tf);
  }
 }
 async function poll(){if(stopped)return;try{payload=await api('/api/trading-cockpit');if(!payload.ok||!Array.isArray(payload.pairs))throw Error('DATA');failed=false;trackActivity();}catch(_){failed=true;}render();if(!stopped)setTimeout(poll,2000);}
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
 api('/auth/me').then(j=>{$('welcomeName').textContent=j.user?.displayName||'Trader';}).catch(()=>{});
 $('logoutButton').onclick=async()=>{$('logoutButton').disabled=true;try{await fetch('/auth/logout',{method:'POST',credentials:'same-origin',headers:{Accept:'application/json'}});}finally{location.replace('/login');}};
 selectChart();render();startLiveStream();poll();connections();const clockTimer=setInterval(render,1000);window.addEventListener('pagehide',()=>{stopped=true;streams.forEach(stream=>stream.close());clearInterval(clockTimer);});
})();
