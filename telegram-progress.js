'use strict';
const Turn=require('./telegram-turn-confirmation');
const MAX_AGE={'1':60000,'3':60000,'15':30000};
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function fresh(time,at,maximum){return finite(time)&&time>0&&at-time>=-5000&&at-time<=maximum;}
function validPlan(side,p){
 const sign=side==='BUY'?1:side==='SELL'?-1:0;
 return !!sign&&p&&['entry','sl','tp1','tp2','tp3'].every(k=>finite(p[k])&&p[k]>0)&&
  sign*(p.entry-p.sl)>0&&sign*(p.tp1-p.entry)>0&&sign*(p.tp2-p.tp1)>0&&sign*(p.tp3-p.tp2)>0;
}
function targetNumbers(tf,side,p){
 const sign=side==='BUY'?1:-1;
 return ['1','3'].includes(tf)&&finite(p.tp4)&&finite(p.tp5)&&sign*(p.tp4-p.tp3)>0&&sign*(p.tp5-p.tp4)>0
  ? [1,2,3,4,5] : [1,2,3];
}
function allowed(e,at=Date.now()){
 const maximum=MAX_AGE[String(e.timeframe)];
 if(![1,2].includes(e.telegramProgressVersion)||e.symbol!=='XAUUSD'||!maximum||!validPlan(e.side,e.telegramPlan)||
  !fresh(e.time,at,maximum)||!fresh(e.observedAt,at,maximum)||!finite(e.currentPrice)||e.currentPrice<=0||!e.setupKey)return false;
 const sign=e.side==='BUY'?1:-1;
 const targets=targetNumbers(String(e.timeframe),e.side,e.telegramPlan);
 if(e.kind==='TP_HIT')return targets.includes(e.targetNumber)&&sign*(e.currentPrice-e.telegramPlan['tp'+e.targetNumber])>=0;
 if(e.kind==='PULLBACK')return e.telegramProgressVersion===2&&Number.isInteger(e.pullbackStage)&&e.pullbackStage>=0&&e.pullbackStage<=targets.length&&Turn.allowed(e);
 return false;
}
function progress(previous,next,market,events,at=Date.now()){
 const tf=String(next.timeframe),maximum=MAX_AGE[tf];
 const opened=events.find(e=>e.kind==='ENTRY'&&!e.telegramDuplicate);
 const closed=events.some(e=>e.kind==='CLOSE'&&e.percent===100);
 const active=opened?{side:opened.side,setupKey:opened.setupKey,plan:opened.telegramPlan,atrReference:opened.telegramSop?.riskAtrReference||opened.telegramSop?.atrReference}:previous?.activePlan;
 let state=previous?.telegramProgress?{...previous.telegramProgress,hits:[...(previous.telegramProgress.hits||[])],warned:[...(previous.telegramProgress.warned||[])]}:null;
 if(!maximum||next.symbol!=='XAUUSD'||!active||!validPlan(active.side,active.plan)){
  next.telegramProgress=closed?null:state;return [];
 }
 const targets=targetNumbers(tf,active.side,active.plan);
 if(['1','3'].includes(tf)&&targets.length===3&&require('./tf2-bar-close').applies(market)&&!require('./tf2-bar-close').confirmed(market)){
  next.telegramProgress=closed?null:state;return [];
 }
 const key=active.setupKey||['PLAN',tf,active.side,...['entry','sl','tp1','tp2','tp3'].map(k=>active.plan[k])].join('|');
 if(!state||state.setupKey!==key)state={setupKey:key,side:active.side,plan:{...active.plan},atrReference:active.atrReference||null,bestPrice:active.plan.entry,hits:[],warned:[],observedAt:0,turnBars:[],turnBestPrice:active.plan.entry};
 if(state.turnVersion!==Turn.VERSION){state.turnVersion=Turn.VERSION;state.turnBars=[];state.turnBestPrice=state.plan.entry;state.warned=[];}
 const observed=market.signalObservedAt,price=market.price;
 if(!fresh(next.time,at,maximum)||!fresh(observed,at,maximum)||observed<=state.observedAt||!finite(price)||price<=0){
  next.telegramProgress=closed?null:state;return [];
 }
 const sign=state.side==='BUY'?1:-1;
 state.observedAt=observed;
 state.bestPrice=sign*price>sign*state.bestPrice?price:state.bestPrice;
 const base={symbol:next.symbol,timeframe:tf,time:next.time,side:state.side,setupKey:key,telegramPlan:{...state.plan},telegramProgressVersion:1,observedAt:observed,currentPrice:price};
 const result=[];
 for(const targetNumber of targets)if(!state.hits.includes(targetNumber)&&sign*(price-state.plan['tp'+targetNumber])>=0){
  state.hits.push(targetNumber);result.push({...base,kind:'TP_HIT',targetNumber,message:`${next.symbol} • TF${tf} • TP${targetNumber} DILEPASI • ${state.side}`});
 }
 const stage=state.hits.length?Math.max(...state.hits):0;
 const bar=Turn.point(market,tf);
 if(bar&&bar.time>(state.turnBars?.at(-1)?.time||0)){
  state.turnBars=[...(state.turnBars||[]),bar].slice(-3);
  const best=finite(state.turnBestPrice)?state.turnBestPrice:state.plan.entry;
  state.turnBestPrice=sign*price>sign*best?price:best;
  const evidence=Turn.confirm(state.side,state.turnBestPrice,state.turnBars);
  if(!closed&&!state.warned.includes(stage)&&evidence){
   state.warned.push(stage);result.push({...base,kind:'PULLBACK',dashboardContext:require('./telegram-dashboard-context').snapshot(market,tf),telegramProgressVersion:2,pullbackStage:stage,atrReference:bar.atr,bestPrice:state.turnBestPrice,reversalEvidence:evidence,message:`${next.symbol} • TF${tf} • HARGA MULA BERBALIK • SECURE POSISI ${state.side}`});
  }
 }

 next.telegramProgress=closed?null:state;
 return result;
}
module.exports={progress,allowed};
