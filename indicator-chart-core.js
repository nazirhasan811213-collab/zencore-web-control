(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ZenCoreIndicatorData=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const MAX_AGE=5*60*60*1000,MAX_BARS=300,finite=Number.isFinite;
function candleColor(values){
 if(!Array.isArray(values)||values.length!==4||
   !values.every((v,i)=>finite(v)&&v>=0&&v<=(i===3?100:255)))return null;
 const [red,green,blue,transparency]=values;
 return 'rgba('+[red,green,blue,1-transparency/100].join(',')+')';
}
function planOverlay(m){
 const n=m?.strategyNormal??{},meta=m?.setupMeta??{},visual=meta.chartVisual??{};
 const native=finite(meta.completedAt)&&meta.completedAt>0&&['BUY','SELL'].includes(meta.solidSide);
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
 if(!['XAUUSD','BTCUSD'].includes(m?.symbol)||!['1','3','15'].includes(tf)||(tf==='3'&&m.setupMeta?.entryRuleVersion!=='TF1_SOLID_RIBBON_V1')||!finite(time)||time<=0||
   ![m.open,m.high,m.low,m.close].every(v=>finite(v)&&v>0)||m.high<Math.max(m.open,m.close)||m.low>Math.min(m.open,m.close)||m.low>m.high)return null;
 const s=m.strategyNormal?.sop||{},h=s['hema'+tf]||{},signal=s.chartSignal;
 const visual=m.setupMeta?.chartVisual;
 const pulse=visual?.solidEntry;
 const native=pulse?.time===time&&['BUY','SELL'].includes(pulse?.side)&&finite(pulse.price)&&pulse.price>0;
 const solidAt=native?pulse.time:signal?.present?signal.triggeredAt:s.triggerAt;
 const side=native?pulse.side:signal?.present?signal.side:m.strategyNormal?.solid?m.strategyNormal.side:null;
 const marker=['BUY','SELL'].includes(side)&&finite(solidAt)&&solidAt>=time&&solidAt<time+Number(tf)*60000;
 return {time,symbol:m.symbol,timeframe:tf,open:m.open,high:m.high,low:m.low,close:m.close,
   hema20:finite(m.hema20)?m.hema20:finite(h.fast)?h.fast:null,
   hema40:finite(m.hema40)?m.hema40:finite(h.slow)?h.slow:null,
   solidTrail:finite(m.setupMeta?.chartVisual?.solidTrail)?m.setupMeta.chartVisual.solidTrail:null,
   annotations:chartAnnotations(m.setupMeta?.chartVisual),
   basis:finite(m.basis)?m.basis:null,barColor:candleColor(visual?.barColor),hasPineColor:visual?.barColor===null||candleColor(visual?.barColor)!==null,confirmed:m.confirmed===true,
   atr:finite(m.atr)?m.atr:null,waveTrend1:finite(m.waveTrend1)?m.waveTrend1:null,waveTrend2:finite(m.waveTrend2)?m.waveTrend2:null,chopIndex:finite(m.chopIndex)?m.chopIndex:null,observedAt:finite(m.signalObservedAt)?m.signalObservedAt:0,
   solid:marker?side:null,solidAt:marker?solidAt:null,solidPrice:native?pulse.price:null};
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
  // Older execution alerts send OHLC without chart color. Keep the latest
  // native color observation for this candle, including an explicit Pine clear.
  const incomingColor=p.hasPineColor===true||typeof p.barColor==='string';
  const retainedColor=old?.hasPineColor===true||typeof old?.barColor==='string';
  const incomingColorAt=p.colorObservedAt??p.observedAt;
  const retainedColorAt=old?.colorObservedAt??old?.observedAt;
  const colorSource=incomingColor&&(!retainedColor||incomingColorAt>=retainedColorAt)?p:retainedColor?old:null;
  map.set(p.time,{...latest,barColor:colorSource?.barColor??null,hasPineColor:!!colorSource,
   colorObservedAt:colorSource?.colorObservedAt??colorSource?.observedAt??null,solid:signal?.solid??null,solidAt:signal?.solidAt??null,solidPrice:signal?.solidPrice??null});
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
   solid:signal?.solid??null,solidAt:signal?.solidAt??null,solidPrice:signal?.solidPrice??null
  });
 }
 return result;
}
return {MAX_AGE,MAX_BARS,point,merge,aggregateM1,planOverlay,candleColor,chartAnnotations};
});
