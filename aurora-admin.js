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
 const {v,other,scan,verdict,visual,reference,entryReady,score,current,stableView,tf,now}=x;
 const m=v?.market,s=m?.strategyNormal?.sop??{},advisor=s.advisor??m?.setupMeta?.dashboardAi??{},dash=advisor.dashboard??m?.dashboard??{};
 const side=[visual?.levels?.side,m?.strategyNormal?.side,stableView?.directionalStrength?.conditions?.bias].find(d=>d==='BUY'||d==='SELL')??null;
 const regime=stableView?.directionalStrength?.conditions?.regime,marketBias=stableView?.directionalStrength?.conditions?.bias;
 const observedAt=n(m?.signalObservedAt??m?.receivedAt);
 const historical=!current&&v?.status!=='INVALID_TIME'&&observedAt!==null&&observedAt>0&&now-observedAt>=-5000&&now-observedAt<=72*3600000;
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
 let health=historical?'RUJUKAN':'NEUTRAL',reason=historical?'Bacaan terakhir Pine; bukan kelulusan entry.':!current?'Data Pine belum tersedia; pelan terakhir sahaja.':!side?'Arah setup belum tersedia.':'Pengesahan keseluruhan belum lengkap.';
 if(current&&side&&(votes[0]===-1||votes[1]===-1||against>=2||risk===-1)){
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
 if(historical){phase='RUJUKAN · '+phase;phaseReason+=' · Bacaan terakhir, bukan live.';}
 const strategy=!current?'TUNGGU FEED BAHARU':phase==='REVERSAL RISK'||health==='WEAK'?'ELAK ENTRY':phase==='PULLBACK'?'TUNGGU PULLBACK':phase==='SIDEWAYS'?'TUNGGU ARAH':phase==='CONTINUATION'?'TREND FOLLOWING':'TUNGGU SOP';
 const opportunity=!current?'BELUM AKTIF':reference||visual?.mode==='RETAINED'?'RUJUKAN':health==='WEAK'?'LEMAH':entryReady&&verdict?.tone==='positive'&&health==='STRONG'?'CALON SAH':'BERSYARAT';
 const marketRisk=!current?'BELUM DISAHKAN':health==='WEAK'||verdict?.tone==='high'||phase==='REVERSAL RISK'?'TINGGI':verdict?.tone==='watch'||health==='NEUTRAL'?'SEDERHANA':verdict?.tone==='positive'?'TERKAWAL':'SEMAK';
 const levels=visual?.levels??{},sign=side==='BUY'?1:side==='SELL'?-1:0,price=n(m?.price),stop=n(levels.sl);
 let nextTarget=null,stopDistance=null;
 if(hasReading&&sign&&price!==null&&stop!==null){
  stopDistance=sign*(price-stop);
  if(stopDistance>0)for(let i=1;i<=5;i++){const tp=n(levels['tp'+i]);if(tp!==null&&sign*(tp-price)>0){nextTarget={name:'TP'+i,distance:sign*(tp-price)};break;}}
 }
 return {side,health,reason,phase,phaseReason,strategy,opportunity,marketRisk,votes,support,against,unknown,neutral:votes.filter(v=>v===0).length,marketBias:hasReading&&['BUY','SELL'].includes(marketBias)?marketBias:null,nextTarget,stopDistance,ob,historical,observedAt};
}
function pairPnl(account,symbol,now,liveCore){
 const overview=liveCore.accountOverview(account,now),at=account?.hostedAccount?.lastSeenAt??account?.pod?.lastSeenAt;
 if(overview.count===null||!Number.isFinite(at)||now-at< -5000||now-at>30000)return null;
 const positions=account.positions.filter(p=>p.symbol===symbol);
 if(!positions.length||positions.some(p=>!Number.isFinite(p.profitUsd)||!Number.isFinite(p.updatedAt)||now-p.updatedAt< -5000||now-p.updatedAt>30000))return null;
 return {profit:positions.reduce((sum,p)=>sum+p.profitUsd,0),count:positions.length};
}
function update(x){
 try {
  const L=window.ZenCoreDashboardLive,r=evaluate(x,L),q=k=>x.card.querySelector('[data-aurora="'+k+'"]'),write=(k,t,shade)=>{const e=q(k);if(!e)return;e.textContent=t;if(shade)e.dataset.tone=shade;};
  const stamp=r.historical?'Bacaan terakhir · '+new Date(r.observedAt).toLocaleString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})+' MYT':x.current?'Arah analisis stabil · Pine':'Feed belum tersedia.';
  write('marketBias',r.marketBias??'BELUM JELAS',!x.current?'wait':r.marketBias==='BUY'?'positive':r.marketBias==='SELL'?'negative':'wait');write('biasReason',stamp);
  write('phase',r.phase,tone(r.phase));write('phaseReason',r.phaseReason);write('strategy',r.strategy);write('opportunity',r.opportunity,r.opportunity==='CALON SAH'?'positive':r.opportunity==='LEMAH'?'negative':'wait');write('risk',r.marketRisk,r.marketRisk==='TINGGI'?'negative':r.marketRisk==='TERKAWAL'?'positive':'wait');
  write('health',r.health,tone(r.health));write('healthReason',r.reason);q('healthBox').dataset.tone=tone(r.health);
  write('radarPhase',r.phase,tone(r.phase));write('radarCount',r.support+' sokong · '+r.neutral+' neutral · '+r.against+' lawan · '+r.unknown+' belum diterima'+(r.historical?' · RUJUKAN':''));
  q('sweep').classList.toggle('off',!x.current);
  q('radar').innerHTML=r.votes.map((v,i)=>{const a=i*Math.PI/4-Math.PI/2,z=v===1?58:v===-1?70:v===0?42:21,cx=90+Math.cos(a)*z,cy=90+Math.sin(a)*z;return '<circle cx="'+cx+'" cy="'+cy+'" r="7" fill="'+color(v)+'" opacity=".17"/><circle cx="'+cx+'" cy="'+cy+'" r="3.8" fill="'+color(v)+'"/>';}).join('');
  const labels=['HEMA TF1','HEMA TF3','WaveTrend','Momentum','MTF','Forecast','Reaksi harga','Risiko'];
  const fc=r.health==='STRONG'?'#50e1c4':r.health==='WEAK'?'#ff7788':'#f4c77c';
  q('fusion').innerHTML=r.votes.map((v,i)=>{const y=12+i*22;return '<path d="M90 '+y+' Q125 '+y+' 145 90" fill="none" stroke="'+color(v)+'" opacity=".7"/><rect x="3" y="'+(y-9)+'" rx="4" width="87" height="18" stroke="'+color(v)+'" fill="#152a36"/><text x="46" y="'+(y+3)+'" font-size="9" text-anchor="middle" fill="'+color(v)+'">'+labels[i]+'</text>';}).join('')+'<circle cx="171" cy="90" r="29" stroke="'+fc+'" fill="#17303a"/><text x="171" y="87" text-anchor="middle" fill="'+fc+'" font-size="15" font-weight="700">AI</text><text x="171" y="101" text-anchor="middle" fill="#b9cbd6" font-size="8">FUSION</text><path d="M200 90 H221" stroke="'+fc+'"/><rect x="221" y="65" width="76" height="50" rx="6" fill="#102332" stroke="'+fc+'"/><text x="259" y="86" font-size="11" font-weight="700" text-anchor="middle" fill="'+fc+'">'+r.health+'</text><text x="259" y="100" font-size="8" text-anchor="middle" fill="#b9cbd6">'+r.support+'/8 SOKONG</text>';
  write('fusionState',r.health,tone(r.health));write('fusionCount',r.support+'/8 sokong · '+r.against+' bercanggah · '+r.unknown+' belum diterima'+(r.historical?' · RUJUKAN':''));
  write('reaction',!x.current&&!r.historical?'Tunggu feed':(r.ob==='BUY'?'Potensi tembus ke atas':r.ob==='SELL'?'Potensi tembus ke bawah':r.ob==='NEUTRAL'?'Arah belum jelas':'Input belum diterima')+(r.historical?' · rujukan':''));
  write('targetDistance',r.stopDistance!==null&&r.stopDistance<=0?(r.historical?'SL DILEPASI · RUJUKAN':'PELAN TERBATAL'):r.nextTarget?r.nextTarget.name+' · '+r.nextTarget.distance.toFixed(2)+' USD'+(x.reference||r.historical?' · rujukan':''):'—');
  write('stopDistance',r.stopDistance===null?'—':r.stopDistance<=0?(r.historical?'SL DILEPASI · RUJUKAN':'LEPAS / SENTUH SL'):r.stopDistance.toFixed(2)+' USD'+(x.reference||r.historical?' · rujukan':''));

  const pnl=pairPnl(x.account,x.symbol,x.now,L);q('pnlBox').hidden=!pnl;
  if(pnl){write('pnl',(pnl.profit>=0?'+':'−')+'$'+Math.abs(pnl.profit).toFixed(2),pnl.profit>=0?'positive':'negative');write('pnlNote',pnl.count+' posisi · Snapshot MT5 (bukan P/L anggaran)');}
  const alarm=!x.current?r.historical?'BACAAN TERAKHIR · BUKAN LIVE':'MENUNGGU FEED PINE':r.marketRisk==='TINGGI'?'WASPADA · RISIKO TINGGI':null;
  q('alert').hidden=!alarm;if(alarm){write('alertTitle',alarm);write('alertText',!x.current?stamp+' · Tunggu feed Pine baharu.':r.reason);q('alert').dataset.tone=r.marketRisk==='TINGGI'?'negative':'wait';}
 }catch(err){console.warn('Aurora display unavailable',err?.name||'Error');}
}
return {evaluate,pairPnl,update};
});
