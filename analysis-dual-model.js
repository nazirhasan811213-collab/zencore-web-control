'use strict';
const {projectThreeCandles}=require('./dashboard-live-core');
const {projectFiveMinutes}=require('./five-minute-outlook');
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
  require('./setup-strength').diagnose(assessment,now);
  return {lastChartQuote:lastChartQuote(candles,now),guide3:projectThreeCandles(candles,market,tf,now),directionalStrength:strength.compareDirections(market,now),outlook5:tf!==15?projectFiveMinutes(candles,market,now):null,timeframe:tf,label:tf===15?'Intra':'Scalping TF'+tf,confirmationTimeframe:tf===15?30:tf,mtfTimeframes:tf===15?[15,30,45]:[3,5,10],status:!at?'WAITING':at>now+5000||emitted>now+5000?'INVALID_TIME':ageMs>freshnessLimitMs||sourceAgeMs>freshnessLimitMs?'STALE':'LIVE',ageMs,sourceAgeMs,transportLagMs,freshnessLimitMs,market,assessment,marketAssessment,nearbyLevels,guide:require('./telegram-trade-guide').buildGuide(String(tf),market,candles,now,undefined,symbol)};
 })};
}
module.exports={dualAnalysis,SYMBOLS};
