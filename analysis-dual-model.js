'use strict';
const {projectThreeCandles}=require('./dashboard-live-core');
const {projectFiveMinutes}=require('./five-minute-outlook');
const {nextCandleAlert}=require('./next-candle-alert');
const SYMBOLS=['XAUUSD','BTCUSD'];
// Quote history is display-only. Keep the original observed time on every fallback.
function lastChartQuote(candles,now){
 for(let i=candles.length-1;i>=0;i--){
  const {close:price,observedAt:at}=candles[i];
  if(Number.isFinite(price)&&price>0&&Number.isFinite(at)&&at>0&&at<=now+5000&&now-at<=5*60*60*1000)
   return {price,at};
 }
 return null;
}
function setupRisk(market, candles, now, tf, outlook, levels) {
 const normal=market?.strategyNormal;
 const side=normal?.side,sign=side==='BUY'?1:side==='SELL'?-1:0;
 const sop=normal?.sop;
 const price=market?.price,plan=normal?.plan;
 if(!sign||!plan||!(normal.solid===true||sop?.solidHoldActive===true||market.setupMeta?.solidHoldActive===true)||
  normal.lifecycleState==='EVENT_EXPIRED'||sop?.lifecycleState==='EVENT_EXPIRED'||/event luput/i.test(normal.reason||''))return null;
 const model=require('./telegram-trade-guide');
 const rows=model.closedRows(candles,now,String(tf)).slice(-6);
 const reading=model.assess(market,rows,now,String(tf));
 if(!reading.fresh||rows.length<3)return {tone:'unknown',title:'Risiko belum dapat dinilai',detail:'Tunggu data Pine dan candle yang lengkap.'};
 const {entry,sl,tp1}=plan;
 if(![entry,sl,tp1,price].every(v=>Number.isFinite(v)&&v>0)||sign*(entry-sl)<=0||sign*(tp1-entry)<=0)
  return {tone:'unknown',title:'Risiko belum dapat dinilai',detail:'Tunggu paras entry, SL dan TP1 yang sah.'};
 const risk=sign*(price-sl),room=sign*(tp1-price);
 if(risk<=0||room<=0)return {tone:'high',title:'Elak entry baharu',detail:risk<=0?'Harga sudah menyentuh atau melepasi SL pelan.':'Harga sudah sampai TP1. Pelan asal tiada lagi ruang ke sasaran pertama.'};
 const reasons=[];
 const last=rows.at(-1);
 const opposed=sign*(last.hema20-last.hema40)<=0||sign*(last.waveTrend1-last.waveTrend2)<=0;
 if(opposed)reasons.push('HEMA atau WaveTrend belum searah dengan setup '+side+'.');
 const unstable=sop?.entrySafety?.chopBlocked===true||reading.highRisk;
 if(unstable)reasons.push(reading.reasons[0]??'Penapis Pine mengesan pasaran tidak stabil.');
 const obstacle=(sign>0?levels.resistances:levels.supports)[0];
 const blocked=Number.isFinite(obstacle)&&sign*(obstacle-price)>0&&sign*(tp1-obstacle)>0;
 if(blocked)reasons.push((sign>0?'Rintangan ':'Sokongan ')+obstacle.toFixed(2)+' berada sebelum TP1.');
 const poorRoom=sign*(price-entry)>0&&room/risk<Math.min(0.5,0.75*(sign*(tp1-entry))/(sign*(entry-sl)));
 if(poorRoom)reasons.push('Baki ke TP1 hanya '+(room/risk).toFixed(2)+' kali jarak ke SL sebelum kos.');
 if((outlook?.state==='BUY'||outlook?.state==='SELL')&&outlook.state!==side&&!opposed)
  reasons.push('Bias 5 minit bergerak melawan setup '+side+'.');
 const high=unstable||poorRoom||(opposed&&blocked);
 if(reasons.length)return {tone:high?'high':'watch',title:high?'RISIKO TINGGI · Elak entry baharu':'BERHATI-HATI · Tunggu pengesahan',detail:reasons.join(' ')};
 return {tone:'normal',title:'Tiada amaran utama',detail:'Semak ruang harga, spread dan SOP sebelum entry.'};
}
function dualAnalysis(markets,symbol,now=Date.now(),scalpingTf=1,timeframes=[scalpingTf,15]) {
 if(!SYMBOLS.includes(symbol))throw new Error('INVALID_SYMBOL');
 return {ok:true,symbol,serverTime:now,scalpingTimeframe:scalpingTf,views:timeframes.map(tf=>{
  const candidates=markets.filter(m=>m.symbol===symbol&&String(m.timeframe).replace(/m$/,'')===String(tf)&&m.strategyNormal?.tf===tf+'m'&&(tf!==3||m.strategyNormal.sop?.nativeM3===true));
  const market=candidates.sort((a,b)=>(Number(b.signalObservedAt)||Number(b.receivedAt))-(Number(a.signalObservedAt)||Number(a.receivedAt))||Number(b.receivedAt)-Number(a.receivedAt))[0]||null;
  const at=Number(market?.receivedAt)||0;
  const ageMs=at?Math.max(0,now-at):null;
  const emitted=Number(market?.signalObservedAt)||0;
  const sourceAgeMs=emitted?Math.max(0,now-emitted):ageMs;
  const transportLagMs=emitted&&at>=emitted?at-emitted:null;
  const freshnessLimitMs=tf!==15?60000:30000;
  const candles=require('./indicator-chart-history').history.snapshot(String(tf),now,symbol).candles,guideModel=require('./telegram-trade-guide');
  const strength=require('./setup-strength');
  const assessment=strength.assess(market,now,candles);
  const marketAssessment=strength.assess(market,now,candles,{marketOnly:true});
  const nearbyLevels=guideModel.nearbyLevels(guideModel.closedRows(candles,now,String(tf)),market?.price,market?.strategyNormal?.sop?.atrReference??market?.atr,String(tf),symbol);
  const outlook5=tf!==15?projectFiveMinutes(candles,market,now):null;
  const risk=tf!==15?setupRisk(market,candles,now,tf,outlook5,nearbyLevels):null;
  strength.diagnose(assessment,now);
  return {lastChartQuote:lastChartQuote(candles,now),guide3:projectThreeCandles(candles,market,tf,now),directionalStrength:strength.compareDirections(market,now),outlook5,risk,nextCandleAlert:nextCandleAlert(market,candles,now,tf),timeframe:tf,label:tf===15?'Intra':'Scalping TF'+tf,confirmationTimeframe:tf===15?30:tf,mtfTimeframes:tf===15?[15,30,45]:[3,5,10],status:!at?'WAITING':at>now+5000||emitted>now+5000?'INVALID_TIME':ageMs>freshnessLimitMs||sourceAgeMs>freshnessLimitMs?'STALE':'LIVE',ageMs,sourceAgeMs,transportLagMs,freshnessLimitMs,market,assessment,marketAssessment,nearbyLevels,guide:require('./telegram-trade-guide').buildGuide(String(tf),market,candles,now,undefined,symbol)};
 })};
}
module.exports={dualAnalysis,SYMBOLS,setupRisk};
