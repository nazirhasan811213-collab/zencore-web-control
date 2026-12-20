(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.ZenCoreAuroraAdmin=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const n=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const direction=(a,b)=>n(a)===null||n(b)===null?null:a>b?'BUY':a<b?'SELL':'NEUTRAL';
const directional=v=>{
 if(typeof v!=='string'||!v.trim()||v.trim()==='—')return null;
 const s=v.toUpperCase();
 if(/NEUTRAL|MENDATAR|SIDEWAYS|WAIT|RANGE/.test(s))return 'NEUTRAL';
 const buy=/\bBUY\b|BULL|RESISTANCE BREAK|SCALP BOUNCE/.test(s),sell=/\bSELL\b|BEAR|SUPPORT FAIL/.test(s);
 return buy&&!sell?'BUY':sell&&!buy?'SELL':null;
};
const hema=m=>direction(m?.hemaFast??m?.hema20,m?.hemaSlow??m?.hema40);
const color=v=>v===1?'#50e1c4':v===-1?'#ff7788':v===0?'#f4c77c':'#627a8f';
const tone=v=>v==='STRONG'||v==='CONTINUATION'?'positive':v==='WEAK'||v==='REVERSAL RISK'?'negative':'wait';
function evaluate(x,liveCore){
 const {v,other,scan,verdict,visual,reference,entryReady,score,current,stableView,tf,now,previous}=x;
 const m=v?.market,s=m?.strategyNormal?.sop??{},advisor=s.advisor??m?.setupMeta?.dashboardAi??{},dash=advisor.dashboard??m?.dashboard??{};
 const side=[visual?.levels?.side,m?.strategyNormal?.side,stableView?.directionalStrength?.conditions?.bias].find(d=>d==='BUY'||d==='SELL')??null;
 const regime=stableView?.directionalStrength?.conditions?.regime,marketBias=stableView?.directionalStrength?.conditions?.bias;
 const observedAt=n(m?.signalObservedAt??m?.receivedAt);
 const historical=!current&&v?.status!=='INVALID_TIME'&&observedAt!==null&&observedAt>0&&now-observedAt>=-5000;
 const hasReading=current||historical;
 const otherAt=n(other?.market?.signalObservedAt??other?.market?.receivedAt);
 const matchingHistory=historical&&other?.status!=='INVALID_TIME'&&otherAt!==null&&Math.abs(otherAt-observedAt)<=180000;
 const main=hema(m),otherHema=other&&(current?liveCore.displayFresh(other,now):matchingHistory)?hema(other.market):null;
 const hs=[tf===1?main:otherHema,tf===3?main:otherHema];
 const w=direction(m?.waveTrend1,m?.waveTrend2),momentum=directional(m?.momentum??advisor.momentum),mtf=directional(advisor.mtfOverall),forecast=directional(s.forecast??m?.normal3Forecast),ob=directional(dash.orderBlock??advisor.orderBlock);
 const toVote=d=>!hasReading||!side||d===null?null:d==='NEUTRAL'?0:d===side?1:-1;
 const risk=!hasReading?null:v?.risk?.tone==='high'||s.entrySafety?.chopBlocked===true?-1:v?.risk?.tone==='normal'?1:v?.risk?.tone==='watch'?0:null;
 const votes=[...hs.map(toVote),toVote(w),toVote(momentum),toVote(mtf),toVote(forecast),toVote(ob),risk];
 const support=votes.filter(v=>v===1).length,against=votes.filter(v=>v===-1).length,unknown=votes.filter(v=>v===null).length;
 let health='NEUTRAL',reason=historical?'Bacaan terakhir Pine; bukan kelulusan entry.':!current?'Data Pine belum tersedia; pelan terakhir sahaja.':!side?'Arah setup belum tersedia.':'Pengesahan keseluruhan belum lengkap.';
 if(hasReading&&side&&(votes[0]===-1||votes[1]===-1||against>=2||risk===-1)){
   health='WEAK';reason='Skor teknikal bukan kelulusan entry; analisis arah atau risiko bercanggah.';
 }else if(current&&side&&!reference&&entryReady&&verdict?.tone==='positive'&&Number.isFinite(score)&&score>=65&&support>=6&&against===0&&unknown===0){
   health='STRONG';reason='SOP dan faktor teknikal searah; semak harga dan risiko.';
 }else if(current&&unknown)reason='Ada input Pine belum lengkap; jangan anggap skor sebagai pengesahan.';
 let phase=visual?.levels?.entry?'PELAN TERAKHIR':'TUNGGU FEED',phaseReason='Tiada bacaan indikator; pelan lama bukan signal aktif.';
 if(hasReading){
   const hd=main&&main!=='NEUTRAL'?main:null;
   const reversing=hd&&otherHema&&otherHema!==hd&&otherHema!=='NEUTRAL'&&w===otherHema&&momentum===otherHema;
   if(reversing){phase='REVERSAL RISK';phaseReason='HEMA timeframe dan momentum bercanggah.';}
   else if(regime==='Mendatar'||(w==='NEUTRAL'&&momentum==='NEUTRAL')){phase='SIDEWAYS';phaseReason='Bacaan pasaran mendatar.';}
   else if(hd&&otherHema===hd&&w===hd&&momentum===hd){phase='CONTINUATION';phaseReason='HEMA dan momentum searah.';}
   else if(hd&&otherHema===hd&&(w!==null&&w!==hd||momentum!==null&&momentum!==hd)){phase='PULLBACK';phaseReason='Trend HEMA searah; momentum belum searah.';}
   else{phase='TUNGGU';phaseReason='Fasa arah belum dapat disahkan.';}
 }
 if(historical&&previous?.observedAt===observedAt&&previous.side===side){
   health=previous.health;phase=previous.phase;phaseReason=previous.phaseReason;
   reason=previous.reason;
 }
 if(historical){reason='Kemas kini terakhir · tunggu feed baharu untuk entry.';}
 const strategy=!current?'TUNGGU FEED BAHARU':phase==='REVERSAL RISK'||health==='WEAK'?'ELAK ENTRY':phase==='PULLBACK'?'TUNGGU PULLBACK':phase==='SIDEWAYS'?'TUNGGU ARAH':phase==='CONTINUATION'?'TREND FOLLOWING':'TUNGGU SOP';
 const opportunity=!current?'BELUM AKTIF':reference||visual?.mode==='RETAINED'?'BELUM AKTIF':health==='WEAK'?'LEMAH':entryReady&&verdict?.tone==='positive'&&health==='STRONG'?'CALON SAH':'BERSYARAT';
 const marketRisk=!current?'BELUM DISAHKAN':health==='WEAK'||verdict?.tone==='high'||phase==='REVERSAL RISK'?'TINGGI':verdict?.tone==='watch'||health==='NEUTRAL'?'SEDERHANA':verdict?.tone==='positive'?'TERKAWAL':'SEMAK';
 const levels=visual?.levels??{},sign=side==='BUY'?1:side==='SELL'?-1:0,price=n(m?.price),stop=n(levels.sl);
 let nextTarget=null,stopDistance=null;
 if(hasReading&&sign&&price!==null&&stop!==null){
  stopDistance=sign*(price-stop);
  if(stopDistance>0)for(let i=1;i<=5;i++){const tp=n(levels['tp'+i]);if(tp!==null&&sign*(tp-price)>0){nextTarget={name:'TP'+i,distance:sign*(tp-price)};break;}}
 }
 const lastVotes=historical&&previous?.observedAt===observedAt&&previous.side===side?previous.votes:votes;
 return {side,health,reason,phase,phaseReason,strategy,opportunity,marketRisk,votes:lastVotes,support:lastVotes.filter(v=>v===1).length,against:lastVotes.filter(v=>v===-1).length,unknown:lastVotes.filter(v=>v===null).length,neutral:lastVotes.filter(v=>v===0).length,marketBias:hasReading&&['BUY','SELL'].includes(marketBias)?marketBias:null,nextTarget,stopDistance,ob,historical,observedAt};
}
// Read-only market radar: directional inputs must not depend on a saved entry plan.
function marketTrend(x,liveCore){
 const {v,other,tf,now,current,stableView}=x,m=v?.market,s=m?.strategyNormal?.sop??{},a=s.advisor??m?.setupMeta?.dashboardAi??{};
 const at=n(m?.signalObservedAt??m?.receivedAt),otherAt=n(other?.market?.signalObservedAt??other?.market?.receivedAt);
 const valid=!!m&&v?.status!=='INVALID_TIME'&&at!==null&&at>0&&at<=now+5000;
 const otherValid=valid&&!!other?.market&&other.status!=='INVALID_TIME'&&other.market.symbol===m.symbol&&otherAt!==null&&otherAt>0&&otherAt<=now+5000;
 const main=valid?hema(m):null,second=otherValid?hema(other.market):null;
 const vals=[tf===1?main:second,tf===3?main:second,valid?direction(m.waveTrend1,m.waveTrend2):null,valid?directional(m.momentum??a.momentum):null,valid?directional(a.mtfOverall):null,valid?directional(s.forecast??m.normal3Forecast):null];
 const known=vals.filter(x=>x!==null).length;
 const bias=valid?stableView?.directionalStrength?.conditions?.bias:null;
 const title=['BUY','SELL'].includes(bias)?bias:main==='BUY'?'HEMA BUY':main==='SELL'?'HEMA SELL':known?'BELUM JELAS':'TUNGGU DATA';
 const notes=[main?'HEMA '+main:null,vals[2]?'WaveTrend '+vals[2]:null].filter(Boolean).join(' · ');
 return {vals,title,notes,bias,at,otherAt,otherFresh:otherValid&&liveCore.displayFresh(other,now),buy:vals.filter(x=>x==='BUY').length,sell:vals.filter(x=>x==='SELL').length,neutral:vals.filter(x=>x==='NEUTRAL').length,unknown:6-known};
}
function latestPrice(views,symbol,now,liveCore){
 const valid=views.filter(v=>v?.market?.symbol===symbol&&v.status!=='INVALID_TIME'&&
  n(v.market.price)>0&&n(v.market.signalObservedAt??v.market.receivedAt)>0&&
  (v.market.signalObservedAt??v.market.receivedAt)<=now+5000)
  .sort((a,b)=>(b.market.signalObservedAt??b.market.receivedAt)-(a.market.signalObservedAt??a.market.receivedAt));
 const view=valid[0];
 if(!view)return null;
 return {view,price:view.market.price,at:view.market.signalObservedAt??view.market.receivedAt,timeframe:view.timeframe,live:liveCore.displayFresh(view,now)};
}
function pairPnl(account,symbol,now,liveCore){
 const overview=liveCore.accountOverview(account,now),at=account?.hostedAccount?.lastSeenAt??account?.pod?.lastSeenAt;
 if(overview.count===null||!Number.isFinite(at)||now-at< -5000||now-at>30000)return null;
 const positions=account.positions.filter(p=>p.symbol===symbol);
 if(!positions.length||positions.some(p=>!Number.isFinite(p.profitUsd)||!Number.isFinite(p.updatedAt)||now-p.updatedAt< -5000||now-p.updatedAt>30000))return null;
 return {profit:positions.reduce((sum,p)=>sum+p.profitUsd,0),count:positions.length};
}
const displayed=new Map();
const displayKey='zencore-aurora-analysis-v3';
if(typeof window!=='undefined')try{
 for(const [key,value] of JSON.parse(window.localStorage.getItem(displayKey)||'[]')){
  if(/^(XAUUSD|BTCUSD)\|[13]$/.test(key)&&['STRONG','NEUTRAL','WEAK'].includes(value?.health)&&
    Array.isArray(value.votes)&&value.votes.length===8&&value.votes.every(v=>[null,-1,0,1].includes(v)))displayed.set(key,value);
 }
}catch(_){}
function update(x){
 try {
  const L=window.ZenCoreDashboardLive,key=x.symbol+'|'+x.tf,r=evaluate({...x,previous:displayed.get(key)},L),q=k=>x.card.querySelector('[data-aurora="'+k+'"]'),write=(k,t,shade)=>{const e=q(k);if(!e)return;e.textContent=t;if(shade)e.dataset.tone=shade;};
  if(x.current&&r.observedAt!==null){
   const prior=displayed.get(key);
   displayed.set(key,r);
   if(prior?.observedAt!==r.observedAt||prior?.health!==r.health||prior?.phase!==r.phase)
    try{window.localStorage.setItem(displayKey,JSON.stringify([...displayed]));}catch(_){}
  }
  const stamp=r.historical?'Bacaan terakhir · '+new Date(r.observedAt).toLocaleString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})+' MYT':x.current?'Arah analisis stabil · Pine':'Feed belum tersedia.';
  const trend=marketTrend(x,L);
  write('marketBias',trend.title,!x.current?'wait':trend.bias==='BUY'?'positive':trend.bias==='SELL'?'negative':'wait');
  write('biasReason',(trend.notes?trend.notes+' · ':'')+stamp);
  write('phase',r.phase,tone(r.phase));write('phaseReason',r.phaseReason);write('strategy',r.strategy);write('opportunity',r.opportunity,r.opportunity==='CALON SAH'?'positive':r.opportunity==='LEMAH'?'negative':'wait');write('risk',r.marketRisk,r.marketRisk==='TINGGI'?'negative':r.marketRisk==='TERKAWAL'?'positive':'wait');
  write('health',r.health,tone(r.health));write('healthReason',r.reason);q('healthBox').dataset.tone=tone(r.health);
  write('radarPhase',trend.title,trend.bias==='BUY'?'positive':trend.bias==='SELL'?'negative':'wait');
  write('radarCount',trend.buy+' BUY · '+trend.sell+' SELL · '+trend.neutral+' neutral · '+trend.unknown+' belum diterima');
  q('sweep').classList.toggle('off',!x.current);
  q('radar').innerHTML=trend.vals.map((d,i)=>{const a=i*Math.PI/3-Math.PI/2,v=d==='BUY'?1:d==='SELL'?-1:d==='NEUTRAL'?0:null,z=v===1?58:v===-1?70:v===0?42:21,cx=90+Math.cos(a)*z,cy=90+Math.sin(a)*z;return '<circle cx="'+cx+'" cy="'+cy+'" r="7" fill="'+color(v)+'" opacity=".17"/><circle cx="'+cx+'" cy="'+cy+'" r="3.8" fill="'+color(v)+'"/>';}).join('');
  const names=['HEMA TF1','HEMA TF3','WaveTrend','Momentum','MTF','Forecast'];
  const list=q('radarDetails');if(list?.ownerDocument){list.replaceChildren(...trend.vals.map((d,i)=>{const row=list.ownerDocument.createElement('span');row.dataset.tone=d==='BUY'?'positive':d==='SELL'?'negative':'wait';const isOther=i===(x.tf===1?1:0);row.textContent=names[i]+' · '+(d??'—')+(isOther&&d&&!trend.otherFresh?' · '+new Date(trend.otherAt).toLocaleString('en-GB',{timeZone:'Asia/Kuala_Lumpur'}):'');return row;}));}
  write('reaction',!x.current&&!r.historical?'Tunggu feed':(r.ob==='BUY'?'Potensi tembus ke atas':r.ob==='SELL'?'Potensi tembus ke bawah':r.ob==='NEUTRAL'?'Arah belum jelas':'Input belum diterima'));
  write('targetDistance',r.stopDistance!==null&&r.stopDistance<=0?(r.historical?'SL DILEPASI PADA BACAAN TERAKHIR':'PELAN TERBATAL'):r.nextTarget?r.nextTarget.name+' · '+r.nextTarget.distance.toFixed(2)+' USD':'—');
  write('stopDistance',r.stopDistance===null?'—':r.stopDistance<=0?(r.historical?'SL DILEPASI PADA BACAAN TERAKHIR':'LEPAS / SENTUH SL'):r.stopDistance.toFixed(2)+' USD');

  const pnl=pairPnl(x.account,x.symbol,x.now,L);q('pnlBox').hidden=!pnl;
  if(pnl){write('pnl',(pnl.profit>=0?'+':'−')+'$'+Math.abs(pnl.profit).toFixed(2),pnl.profit>=0?'positive':'negative');write('pnlNote',pnl.count+' posisi · Snapshot MT5 (bukan P/L anggaran)');}
  const alarm=!x.current?r.historical?'MENUNGGU KEMAS KINI':'MENUNGGU FEED PINE':r.marketRisk==='TINGGI'?'WASPADA · RISIKO TINGGI':null;
  q('alert').hidden=!alarm;if(alarm){write('alertTitle',alarm);write('alertText',!x.current?stamp+' · Tunggu feed Pine baharu.':r.reason);q('alert').dataset.tone=r.marketRisk==='TINGGI'?'negative':'wait';}
 }catch(err){console.warn('Aurora display unavailable',err?.name||'Error');}
}
return {evaluate,pairPnl,latestPrice,marketTrend,update};
});
