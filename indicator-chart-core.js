(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ZenCoreIndicatorData=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const MAX_AGE=5*60*60*1000,MAX_BARS=300,finite=Number.isFinite;
function candleColor(values){
 if(!Array.isArray(values)||values.length!==4||
   !values.every((v,i)=>finite(v)&&v>=0&&v<=(i===3?100:255)))return null;
 const [red,green,blue,transparency]=values;
 return 'rgba('+[red,green,blue,1-transparency/100].join(',')+')';
}
// An explicit Pine drawing is authoritative for chart presentation only.
const ZONE_VERSION='ZC_CHART_ZONE_V1';
function explicitZone(m){
 const z=m?.setupMeta?.chartVisual?.zonePlan;
 if(!z||z.version!==ZONE_VERSION)return undefined;
 if(!['SOP','CANDIDATE','NONE'].includes(z.mode))return null;
 const positive=v=>finite(v)&&v>0;
 const dir=v=>v==='BUY'||v==='SELL';
 const anchor=t=>finite(t)&&t>0?t:null;
 const ref=positive(z.reference)&&dir(z.referenceSide)?z.reference:null;
 const refSide=ref!==null?z.referenceSide:null;
 const base={mode:z.mode,side:dir(z.side)?z.side:refSide,plan:{},startedAt:anchor(z.startedAt),solidStartedAt:anchor(z.referenceAt),solid:ref,solidSide:refSide,
  solidLabel:z.referenceLabel==='RUJUKAN NATIVE '?'RUJUKAN NATIVE ':'SOLID ',zone:null};
 if(z.mode==='NONE')return ref===null?null:base;
 const keys=['entry','sl','tp1','tp2','tp3','tp4','tp5'];
 if(!dir(z.side)||!keys.every(k=>positive(z[k])))return null;
 const sign=z.side==='BUY'?1:-1;
 if(sign*(z.entry-z.sl)<=0||!['tp1','tp2','tp3','tp4','tp5'].every((k,i,a)=>sign*(z[k]-(i?z[a[i-1]]:z.entry))>0))return null;
 base.plan=Object.fromEntries(keys.map(k=>[k,z[k]]));
 base.entryLabel=z.mode==='CANDIDATE'?'CALON ':z.entryLabel==='PELAN PINE LAMA '?'PELAN PINE LAMA ':'ENTRY SOP ';
 if(z.mode==='SOP'&&positive(z.zoneA)&&positive(z.zoneB)&&[z.zoneA,z.zoneB].every(v=>v>=Math.min(z.entry,z.sl)&&v<=Math.max(z.entry,z.sl)))base.zone=[z.zoneA,z.zoneB];
 return base;
}
function chartOverlay(m,points,now=Date.now()){
 const current=explicitZone(m),at=Number(m?.signalObservedAt)||0;
 // Only the latest real ChartSync snapshot, including explicit NONE, wins.
 // During the dashboard-only migration execution packets may still be legacy.
 const point=(Array.isArray(points)?points:[points]).filter(p=>p&&Object.hasOwn(p,'chartOverlay')&&
   finite(p.overlayObservedAt)&&now-p.overlayObservedAt>=-5000&&now-p.overlayObservedAt<=60000)
   .sort((a,b)=>b.overlayObservedAt-a.overlayObservedAt)[0];
 // History carries exact chart data even when the SSE request is interrupted.
 if(point&&Object.hasOwn(point,'chartOverlay')&&
    (current===undefined||point.overlayObservedAt>=at))return point.chartOverlay;
 if(current!==undefined)return current;
 return planOverlay(m);
}
// Visual-only retention. NONE and stale feed never qualify historical levels for trading.
function rememberPlan(previous,p,now=Date.now()){
 if(!p||!Object.hasOwn(p,'chartOverlay')||!finite(p.overlayObservedAt)||p.overlayObservedAt<=0||p.overlayObservedAt>now+5000)return previous??null;
 const at=p.overlayObservedAt;
 const overlay=p.chartOverlay;
 const valid=overlay&&['SOP','CANDIDATE'].includes(overlay.mode)&&['BUY','SELL'].includes(overlay.side)&&
  (overlay.nativeFeed?['entry','sl','tp1','tp2','tp3']:['entry','sl','tp1','tp2','tp3','tp4','tp5']).every(k=>finite(overlay.plan?.[k])&&overlay.plan[k]>0);
 if(previous&&at<previous.stateAt){
  // A late execution feed may bring a newer verified plan than the one saved
  // before the dashboard feed published its current candidate or NONE.
  if(valid&&overlay.mode==='SOP'&&(previous.overlay?.mode!=='SOP'||at>previous.observedAt))
   return {...previous,overlay,observedAt:at};
  return previous;
 }
 if(valid){
  if(overlay.mode==='CANDIDATE'&&previous?.overlay?.mode==='SOP')
   return {...previous,stateAt:at,stateMode:'CANDIDATE'};
  return {overlay,observedAt:at,stateAt:at,stateMode:overlay.mode};
 }
 return {overlay:previous?.overlay??null,observedAt:previous?.observedAt??null,stateAt:at,stateMode:'NONE'};
}
function mergePlanState(previous,incoming){
 if(!incoming||!finite(incoming.stateAt))return previous??null;
 if(!previous)return incoming;
 const [latest,earlier]=incoming.stateAt>=previous.stateAt?[incoming,previous]:[previous,incoming];
 // The most recent observation controls freshness. A candidate cannot replace an SOP plan.
 if(earlier.overlay?.mode==='SOP'&&latest.overlay?.mode!=='SOP')
  return {...latest,overlay:earlier.overlay,observedAt:earlier.observedAt};
 if(latest.overlay?.mode==='SOP'&&earlier.overlay?.mode==='SOP'&&earlier.observedAt>latest.observedAt)
  return {...latest,overlay:earlier.overlay,observedAt:earlier.observedAt};
 return !latest.overlay&&earlier.overlay?{...latest,overlay:earlier.overlay,observedAt:earlier.observedAt}:latest;
}
function displayPlan(state,now=Date.now()){
 if(!state?.overlay)return null;
 return {...state.overlay,observedAt:state.observedAt,retained:state.stateMode!==state.overlay.mode||now-state.stateAt>25000||now-state.stateAt< -5000};
}
// The chart can show an explicit Pine candidate without replacing the saved SOP plan.
function chartDisplay(state,market,points,now=Date.now()){
 const retained=displayPlan(state,now),last=points.at(-1);
 const at=Number(market?.signalObservedAt)||0;
 const fresh=time=>time>0&&now-time>=-5000&&now-time<=25000;
 const marketFresh=fresh(at),lastFresh=fresh(last?.observedAt);
 const latest=marketFresh&&(!lastFresh||at>=last.observedAt)?market:lastFresh?last:null;
 const fast=latest?.hema20??latest?.hemaFast,slow=latest?.hema40??latest?.hemaSlow;
 const direction=finite(fast)&&finite(slow)&&fast!==slow?(fast>slow?'BUY':'SELL'):null;
 const recent=points.filter(p=>fresh(p.overlayObservedAt));
 const current=marketFresh||lastFresh?chartOverlay(marketFresh?market:null,recent,now):null;
 const candidate=current?.mode==='CANDIDATE'?current:null;
 const plan=retained?.plan,sign=retained?.side==='BUY'?1:-1;
 const eligible=retained?.retained&&retained.mode==='SOP';
 const marks=eligible?points.filter(p=>p.observedAt>=retained.observedAt).map(p=>p.close):[];
 if(eligible&&at>=retained.observedAt&&finite(market?.price))marks.push(market.price);
 const stopped=eligible&&finite(plan?.sl)&&marks.some(price=>sign*(price-plan.sl)<=0);
 const completed=eligible&&finite(plan?.tp5)&&marks.some(price=>sign*(price-plan.tp5)>=0);
 const ended=stopped||completed;
 const showCandidate=candidate&&(!retained||retained.mode!=='SOP'||retained.retained&&(ended||candidate.side!==retained.side));
 const overlay=showCandidate?{...candidate,retained:false}:retained??(!state?chartOverlay(market,points,now):null);
 return {overlay,direction,previous:retained?.mode==='SOP'&&(ended||showCandidate)?retained:null,ended,stopped};
}
function nativeFeedPlan(m){
 const meta=m?.setupMeta,side=meta?.solidSide;
 if(meta?.entryPolicyVersion!=='PINE_NATIVE_SOLID_ENTRY_V7'||m.tradeActive!==true||!['BUY','SELL'].includes(side)||
  m.tradeIsBuy!==(side==='BUY')||!(meta.completedAt>0&&meta.completedAt<=m.signalObservedAt)||
  ['CLOSED','IDLE'].includes(m.positionExitStage))return null;
 const entry=m.normal3Entry??m.entry,sl=m.initialSl??m.sl,sign=side==='BUY'?1:-1;
 const {tp1,tp2,tp3}=m;
 if(![entry,sl,tp1,tp2,tp3].every(v=>finite(v)&&v>0)||
  ![entry-sl,tp1-entry,tp2-tp1,tp3-tp2].every(v=>sign*v>0))return null;
 const plan={entry,sl,tp1,tp2,tp3};
 const visual=meta.chartVisual??{};
 const step=sign*(tp1-entry),matches=distances=>[tp1,tp2,tp3].every((target,i)=>
  Math.abs(sign*(target-entry)-distances[i])<=0.00001);
 let tail=null;
 if(m.symbol==='XAUUSD'&&String(m.timeframe)==='1'&&meta.exitLockVersion==='TF1_XAU_FIXED_STEPLOCK_V5'&&matches([1.5,3,4.5]))tail=[6,8];
 if(m.symbol==='XAUUSD'&&String(m.timeframe)==='3'&&meta.exitLockVersion==='TF3_XAU_FIXED_STEPLOCK_V1'&&matches([2,4,6]))tail=[8,10];
 if(m.symbol==='BTCUSD'&&meta.exitLockVersion==='BTC_ATR_STEPLOCK_V2'&&matches([step,2*step,3*step]))tail=[4*step,5*step];
 // Compact Pine rows send TP1–TP3. Use the existing versioned Pine rule
 // only for the verified ladder, and prefer exact transmitted prices.
 const tp4=visual.tp4??(tail?entry+sign*tail[0]:null);
 const tp5=visual.tp5??(tail?entry+sign*tail[1]:null);
 if(finite(tp4)&&finite(tp5)&&tp4>0&&tp5>0&&sign*(tp4-tp3)>0&&sign*(tp5-tp4)>0)Object.assign(plan,{tp4,tp5});
 return {mode:'SOP',nativeFeed:true,side,plan,startedAt:meta.completedAt,entryLabel:'ENTRY SOP ',
  solid:finite(meta.sourceEntry)?meta.sourceEntry:null,solidStartedAt:meta.sourceSetupAt??null};
}
function planOverlay(m){
 const actual=explicitZone(m);if(actual!==undefined)return actual;
 const n=m?.strategyNormal??{},meta=m?.setupMeta??{},visual=meta.chartVisual??{};
 const native=finite(meta.completedAt)&&meta.completedAt>0&&['BUY','SELL'].includes(meta.solidSide);
 // V7.1/ZoneFix carries historical levels for exit/Telegram/audit even when
 // the Pine plan is closed. A chart overlay must follow Pine's active state,
 // not merely the presence of completedAt or a cached strategyNormal.plan.
 const zoneFixTF1=String(m?.timeframe)==='1'&&meta.scriptRevision==='TF1-NATIVE-SOLID-V7.1-HEMA3-LIVE';
 if(zoneFixTF1&&(!native||m.tradeActive!==true||m.positionExitStage==='CLOSED'||m.positionExitStage==='IDLE'))return null;
 const saved=n.plan;
 const raw=native?{entry:m.normal3Entry??m.entry,sl:m.initialSl??m.sl,tp1:m.tp1,tp2:m.tp2,tp3:m.tp3}:null;
 const candidate=raw??saved;
 const side=native?meta.solidSide:(saved?.side??n.side);
 const sign=side==='BUY'?1:side==='SELL'?-1:0;
 const plan={};
 if(!candidate||!sign||!['entry','sl','tp1','tp2','tp3'].every(k=>finite(candidate[k])&&candidate[k]>0))return null;
 const {entry,sl,tp1,tp2,tp3}=candidate;
 if(![entry-sl,tp1-entry,tp2-tp1,tp3-tp2].every(delta=>sign*delta>0))return null;
 Object.assign(plan,{entry,sl,tp1,tp2,tp3});
 if(m.symbol==='BTCUSD'&&meta.exitLockVersion==='BTC_ATR_STEPLOCK_V2'){
  const unit=tp1-entry;
  plan.tp4=entry+4*unit;
  plan.tp5=entry+5*unit;
 }
 const tf3Fixed=meta.exitLockVersion==='TF3_XAU_FIXED_STEPLOCK_V1';
 if(m.symbol==='XAUUSD'&&['1','3'].includes(String(m.timeframe))&&(tf3Fixed||meta.exitLockVersion==='TF1_XAU_FIXED_STEPLOCK_V5')){
  plan.tp4=finite(visual.tp4)?visual.tp4:entry+sign*(tf3Fixed?8:6);
  plan.tp5=finite(visual.tp5)?visual.tp5:entry+sign*(tf3Fixed?10:8);
  if(sign*(plan.tp4-tp3)<=0||sign*(plan.tp5-plan.tp4)<=0){delete plan.tp4;delete plan.tp5;}
 }
 const bucket=Number(m.timeframe)*60000;
 const anchor=time=>finite(time)&&time>0&&bucket>0?Math.floor(time/bucket)*bucket:null;
 return {side,plan,startedAt:native?anchor(meta.completedAt):null,solidStartedAt:anchor(meta.sourceSetupAt),
  solid:finite(meta.sourceEntry)&&meta.sourceEntry>0?meta.sourceEntry:null,
  zone:native?[sl+(entry-sl)*.786,sl+(entry-sl)*.236]:null};
}
function chartAnnotations(visual){
 return Array.isArray(visual?.labels)?visual.labels.slice(0,16)
  .filter(x=>Array.isArray(x)&&Number.isSafeInteger(x[0])&&finite(x[1])&&x[1]>0&&typeof x[2]==='string'&&x[2].trim())
  .map(([index,price,text])=>[index,price,text.slice(0,180)]):[];
}
function point(m){
 const tf=String(m?.timeframe),time=m?.sourceBarTime??m?.time;
 if(!['XAUUSD','BTCUSD'].includes(m?.symbol)||!['1','3','15'].includes(tf)||(tf==='3'&&!['TF3_SOLID_RIBBON_V1','TF1_SOLID_RIBBON_V1'].includes(m.setupMeta?.entryRuleVersion))||!finite(time)||time<=0||
   ![m.open,m.high,m.low,m.close].every(v=>finite(v)&&v>0)||m.high<Math.max(m.open,m.close)||m.low>Math.min(m.open,m.close)||m.low>m.high)return null;
 const s=m.strategyNormal?.sop||{},h=s['hema'+tf]||{},signal=s.chartSignal;
 const pulse=m.setupMeta?.chartVisual?.solidEntry;
 const native=pulse?.time===time&&['BUY','SELL'].includes(pulse?.side)&&finite(pulse.price)&&pulse.price>0;
 const solidAt=native?pulse.time:signal?.present?signal.triggeredAt:s.triggerAt;
 const side=native?pulse.side:signal?.present?signal.side:m.strategyNormal?.solid?m.strategyNormal.side:null;
 const marker=['BUY','SELL'].includes(side)&&finite(solidAt)&&solidAt>=time&&solidAt<time+Number(tf)*60000;
 const explicit=explicitZone(m);
 const overlay=explicit===undefined?nativeFeedPlan(m)??undefined:explicit;
 return {time,symbol:m.symbol,timeframe:tf,open:m.open,high:m.high,low:m.low,close:m.close,
   hema20:finite(m.hema20)?m.hema20:finite(h.fast)?h.fast:null,
   hema40:finite(m.hema40)?m.hema40:finite(h.slow)?h.slow:null,
   solidTrail:finite(m.setupMeta?.chartVisual?.solidTrail)?m.setupMeta.chartVisual.solidTrail:null,
   annotations:chartAnnotations(m.setupMeta?.chartVisual),
   basis:finite(m.basis)?m.basis:null,barColor:candleColor(m.setupMeta?.chartVisual?.barColor),confirmed:m.confirmed===true,
   atr:finite(m.atr)?m.atr:null,waveTrend1:finite(m.waveTrend1)?m.waveTrend1:null,waveTrend2:finite(m.waveTrend2)?m.waveTrend2:null,chopIndex:finite(m.chopIndex)?m.chopIndex:null,observedAt:finite(m.signalObservedAt)?m.signalObservedAt:0,
   solid:marker?side:null,solidAt:marker?solidAt:null,solidPrice:native?pulse.price:null,
   ...(overlay!==undefined?{chartOverlay:overlay,overlayObservedAt:finite(m.signalObservedAt)?m.signalObservedAt:0}:{})};
}
function merge(points,next,tf,now=Date.now()){
 const map=new Map();
 for(const p of [...(Array.isArray(points)?points:[]),...(Array.isArray(next)?next:next?[next]:[])]){
  if(!p||String(p.timeframe)!==String(tf)||!finite(p.time)||p.time<now-MAX_AGE||p.time>now+5000||
   ![p.open,p.high,p.low,p.close].every(v=>finite(v)&&v>0)||p.high<Math.max(p.open,p.close)||p.low>Math.min(p.open,p.close)||p.low>p.high)continue;
  const old=map.get(p.time);
  const replace=!old||(p.confirmed===true&&old.confirmed!==true)||
    ((p.confirmed===true)===(old.confirmed===true)&&p.observedAt>=old.observedAt);
  const latest=replace?p:old, earlier=replace?old:p;
  // A delayed source pulse can add a marker without replacing newer candle prices.
  const signal=latest.solidPrice!=null?latest:
    earlier?.solidPrice!=null?earlier:latest.solid?latest:earlier;
  // Drawing state has its own observation identity; a late candle replay
  // must not resurrect an explicitly cleared plan.
  const drawings=[latest,earlier].filter(x=>x&&Object.hasOwn(x,'chartOverlay')).sort((a,b)=>b.overlayObservedAt-a.overlayObservedAt);
  const drawing=drawings[0];
  map.set(p.time,{...latest,solid:signal?.solid??null,solidAt:signal?.solidAt??null,solidPrice:signal?.solidPrice??null,
   ...(drawing?{chartOverlay:drawing.chartOverlay,overlayObservedAt:drawing.overlayObservedAt}:{})});
 }
 return [...map.values()].sort((a,b)=>a.time-b.time).slice(-MAX_BARS);
}
// Input is the chronological, deduplicated M1 series returned by merge().
function aggregateM1(points,tf,symbol,liveAt=null){
 const minutes=Number(tf),minute=60000;
 if(![3,5].includes(minutes))return [];
 const bucketTime=time=>Math.floor(time/(minutes*minute))*minutes*minute;
 const buckets=new Map();
 for(const p of points){
  if(p.timeframe!=='1'||p.symbol!==symbol||(p.confirmed!==true&&(!finite(liveAt)||bucketTime(p.time)!==bucketTime(liveAt)))||p.time%minute!==0)continue;
  const time=bucketTime(p.time);
  if(!buckets.has(time))buckets.set(time,[]);
  buckets.get(time).push(p);
 }
 const result=[];
 for(const [time,bars] of buckets){
  if(!bars.every((bar,index)=>bar.time===time+index*minute&&(bar.confirmed===true||index===bars.length-1)))continue;
  const confirmed=bars.length===minutes&&bars.at(-1).confirmed===true;
  if(!confirmed&&(!finite(liveAt)||time!==bucketTime(liveAt)))continue;
  const last=bars.at(-1);
  const signals=bars.filter(bar=>['BUY','SELL'].includes(bar.solid));
  const signal=signals.at(-1);
  const annotations=bars.flatMap(bar=>(bar.annotations??[]).map(([at,price,label])=>[bucketTime(at),price,label]));
  for(const prior of signals.slice(0,-1)){
   const price=prior.solidPrice??prior.close;
   const label='SOLID '+prior.solid+(finite(prior.solidPrice)?' · '+prior.solidPrice:'');
   annotations.push([time,price,label]);
  }
  result.push({
   time,timeframe:String(tf),symbol,confirmed,
   open:bars[0].open,high:Math.max(...bars.map(bar=>bar.high)),low:Math.min(...bars.map(bar=>bar.low)),
   close:last.close,observedAt:Math.max(...bars.map(bar=>bar.observedAt)),
   hema20:last.hema20,hema40:last.hema40,basis:last.basis,barColor:last.barColor,
   atr:last.atr,waveTrend1:last.waveTrend1,waveTrend2:last.waveTrend2,chopIndex:last.chopIndex,
   solidTrail:last.solidTrail,annotations,
   ...(Object.hasOwn(last,'chartOverlay')?{chartOverlay:last.chartOverlay,overlayObservedAt:last.overlayObservedAt}:{}),
   solid:signal?.solid??null,solidAt:signal?.solidAt??null,solidPrice:signal?.solidPrice??null
  });
 }
 return result;
}
return {MAX_AGE,MAX_BARS,point,merge,aggregateM1,planOverlay,chartOverlay,rememberPlan,mergePlanState,displayPlan,chartDisplay,candleColor,chartAnnotations};
});
