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
function setupSummary(x,result,risk,last){
 const normal=x.v?.market?.strategyNormal;
 const side=result.side;
 const heading=(suffix,dir=side)=>dir?dir+' · '+suffix:suffix;
 const watch=(label,reason,review,tone='wait')=>({label,reason,action:'Jangan entry awal.',review,tone});
 const review='Semak bila HEMA, WaveTrend dan momentum searah.';
 const labels=['HEMA TF1','HEMA TF3','WaveTrend','Momentum'];
 const opposite=x.trend?.rows.slice(0,4).findIndex((row,i)=>
  row?.fresh&&(i<2||row.tf===x.tf)&&['BUY','SELL'].includes(row.value)&&row.value!==side)??-1;
 const chop=normal?.sop?.entrySafety?.chopBlocked===true||
  x.liveView?.market?.strategyNormal?.sop?.entrySafety?.chopBlocked===true;
 const opposing=side&&opposite>=0?labels[opposite]:null;
 const liveLibas=side&&opposing&&opposite<2;
 const explicitLibas=chop||result.phase==='REVERSAL RISK'||liveLibas;
 const tpDone=x.verdict?.title?.startsWith('SETUP TAMAT');
 const expired=normal?.lifecycleState==='EVENT_EXPIRED'||normal?.sop?.lifecycleState==='EVENT_EXPIRED';

 if(!x.current){
  const dir=last?.side??(result.historical?side:null);
  if(dir){
   if(last?.tone==='negative'||explicitLibas||result.health==='WEAK')
    return watch(heading('AWAS LIBAS',dir),'Bacaan terakhir. Risiko semasa belum disahkan.',review,'negative');
   const label=last?.tone==='positive'||result.health==='STRONG'?'KUAT TADI':'BELUM KUAT';
   return watch(heading(label,dir),'Bacaan terakhir. Tunggu pengesahan semasa.',review);
  }
  return watch('JANGAN ENTRY AWAL','Kekuatan BUY atau SELL belum dapat disahkan.',review);
 }
 if(expired||tpDone)return watch(heading('SETUP DAH TAMAT'),tpDone?'Harga sudah sentuh TP1 atau SL.':'Signal sebelumnya sudah luput.','Semak bila ada setup baru.');
 if(explicitLibas||risk.risk==='TINGGI'){
  const reason=chop?'Pine kesan market berulang-alik.':
   opposing?opposing+' melawan arah setup.':risk.held?'Amaran risiko belum reda.':'Trend atau momentum bercanggah.';
  return watch(heading(explicitLibas||result.health==='WEAK'?'AWAS LIBAS':'RISIKO TINGGI'),reason,review,'negative');
 }
 if(!side||x.scan?.steps?.[1]==='wait'||x.visual?.mode==='RETAINED')
  return watch('TIADA SETUP AKTIF','Tunggu setup BUY atau SELL yang jelas.','Semak bila setup baru muncul.');
 if(x.reference)return watch(heading('BELUM KUAT'),'Pelan dan arah setup belum sepadan.',review);
 if(opposing||result.phase==='PULLBACK'||result.phase==='SIDEWAYS')
  return watch(heading('AWAS LIBAS'),opposing?opposing+' melawan arah setup.':'Harga belum bergerak searah setup.',review);
 if(result.health==='STRONG'&&x.entryReady&&x.verdict?.tone==='positive')
  return {label:heading('KUAT'),reason:'Trend dan momentum searah. Laluan ke TP1 disokong.',action:'Semak harga entry, SL, TP1 dan spread.',review:'Semak semula jika momentum mula melawan.',tone:'positive'};
 return watch(heading('BELUM KUAT'),result.unknown>0?'Bacaan penting belum cukup untuk sahkan arah.':'Syarat entry atau sokongan ke TP1 belum cukup.',review);
}
// Read-only market radar: directional inputs must not depend on a saved entry plan.
function trendSample(view,symbol,now){
 const m=view?.market,at=Number(m?.signalObservedAt??m?.receivedAt),tf=Number(view?.timeframe??m?.timeframe);
 if(!m||view.status==='INVALID_TIME'||m.symbol!==symbol||![1,3].includes(tf)||!Number.isFinite(at)||at<=0||at>now+5000)return null;
 const s=m.strategyNormal?.sop??{},a=s.advisor??m.setupMeta?.dashboardAi??{},dash=a.dashboard??m.dashboard??{};
 const next3=dash.next3Bars??a.forecast3Bars;
 return {tf,at,view,next3:typeof next3==='string'?next3:null,values:[hema(m),direction(m.waveTrend1,m.waveTrend2),directional(m.momentum??a.momentum),directional(a.mtfOverall),directional(s.forecast??m.normal3Forecast)]};
}
function marketTrend(x,liveCore){
 const {v,other,tf,now,stableView}=x,symbol=x.symbol??v?.market?.symbol??other?.market?.symbol;
 const pool=[v&&{...v,timeframe:v.timeframe??tf},other&&{...other,timeframe:other.timeframe??(tf===1?3:1)},...(x.trendViews??[])].map(y=>trendSample(y,symbol,now)).filter(Boolean).sort((a,b)=>b.at-a.at);
 const pick=(timeframe,index)=>pool.find(p=>p.tf===timeframe&&p.values[index]!==null);
 const reading=(p,index)=>p?{value:p.values[index],tf:p.tf,at:p.at,fresh:liveCore.displayFresh(p.view,now)}:null;
 // Keep the HEMA timeframe accurate; use the other real timeframe for the
 // general trend factors only if the selected TF has no valid factor.
 const rows=[reading(pick(1,0),0),reading(pick(3,0),0),...[1,2,3,4].map(i=>reading(pick(tf,i)??pick(tf===1?3:1,i),i))];
 // Retain genuine last-known factor with original source and timestamp, not a synthetic value.
 for(let i=0;i<rows.length;i++){const prior=x.previousRows?.[i];if((!rows[i]||prior?.at>rows[i].at)&&prior&&['BUY','SELL','NEUTRAL'].includes(prior.value)&&[1,3].includes(prior.tf)&&Number.isFinite(prior.at)&&prior.at>0&&prior.at<=now+5000)rows[i]={...prior,fresh:false};}
 const vals=rows.map(r=>r?.value??null),known=vals.filter(d=>d!==null).length;
 const own=rows[tf===1?0:1],main=own?.value??rows[tf===1?1:0]?.value??null;
 const selected=pool.find(p=>p.tf===tf),bias=selected?stableView?.directionalStrength?.conditions?.bias:null;
 const title=['BUY','SELL'].includes(bias)?bias:main==='BUY'?'HEMA BUY':main==='SELL'?'HEMA SELL':known?'BELUM JELAS':'TUNGGU DATA';
 const notes=[main?'HEMA '+main:null,vals[2]?'WaveTrend '+vals[2]:null].filter(Boolean).join(' · ');
 return {vals,rows,title,notes,bias,at:selected?.at??pool[0]?.at??null,buy:vals.filter(v=>v==='BUY').length,sell:vals.filter(v=>v==='SELL').length,neutral:vals.filter(v=>v==='NEUTRAL').length,unknown:6-known};
}
// A direction forecast is not a current-trend vote or an entry signal.
function trendOutlook(trend,x,L){
 const rows=trend.rows, own=rows[x.tf===1?0:1], higher=rows[x.tf===1?1:0];
 const side=r=>r?.value==='BUY'||r?.value==='SELL'?r.value:null;
 const active=r=>r?.fresh&&r.tf===x.tf;
 const currentRows=rows.slice(0,5),main=side(own),other=side(higher),wt=side(rows[2]),momentum=side(rows[3]);
 let current='TUNGGU DATA',state='TUNGGU DATA',detail='HEMA dan momentum belum lengkap.';
 if(own){
  current=main==='BUY'?'TREND NAIK':main==='SELL'?'TREND TURUN':'TREND BELUM JELAS';
  if(main&&other&&main!==other){state='TF1 / TF3 TAK SEAARAH';detail='Trend pendek dan trend besar bercanggah.';}
  else if(main&&((active(rows[2])&&wt&&wt!==main)||(active(rows[3])&&momentum&&momentum!==main))){state='AWAS PULLBACK';detail='Momentum tengah lawan trend HEMA.';}
  else if(main&&own.fresh&&higher?.fresh&&other===main&&active(rows[2])&&wt===main&&active(rows[3])&&momentum===main&&active(rows[4])&&side(rows[4])===main){state='TREND KUAT';detail='HEMA, WaveTrend, momentum dan trend TF lain searah.';}
  else if(main){state='TREND BELUM KUAT';detail='Tunggu indikator lain searah.';}
  else{state='ARAH BELUM JELAS';detail='HEMA belum menunjukkan arah jelas.';}
 }
 const pool=[x.v&&{...x.v,timeframe:x.v.timeframe??x.tf},...(x.trendViews??[])].map(v=>trendSample(v,x.symbol??x.v?.market?.symbol,x.now)).filter(v=>v&&v.tf===x.tf).sort((a,b)=>b.at-a.at);
 const source=pool.find(p=>p.next3),forecast=rows[5];
 const newest=pool[0];
 if(own?.fresh&&newest&&L.displayFresh(newest.view,x.now)&&newest.view.directionalStrength?.conditions?.regime==='Mendatar'){current='SIDEWAYS';state='ARAH BELUM JELAS';detail='Bacaan Pine menunjukkan market mendatar.';}
 // Both forward readings must belong to the selected timeframe and be fresh.
 const f=forecast?.tf===x.tf?forecast.value:null;
 const next3=source?.next3??null, next=directional(next3)??(typeof next3==='string'&&/↗|↑/.test(next3)?'BUY':typeof next3==='string'&&/↘|↓/.test(next3)?'SELL':null);
 const forecastFresh=!!f&&active(forecast),nextFresh=!!next&&!!source&&L.displayFresh(source.view,x.now);
 let future='TUNGGU DATA',futureState='DATA BELUM LENGKAP',futureDetail='Tunggu forecast Pine untuk timeframe ini.',futureSide=null;
 if(f!==null||next!==null){
  if(f&&next&&f!==next&&f!=='NEUTRAL'&&next!=='NEUTRAL'){future='ARAH BERCAMPUR';futureState='BELUM JELAS';futureDetail='Forecast dan jangkaan 3 candle tak searah.';}
  else{
   futureSide=[f,next].find(d=>d==='BUY'||d==='SELL')??null;
   future=futureSide==='BUY'?'CENDERUNG NAIK':futureSide==='SELL'?'CENDERUNG TURUN':'ARAH BELUM JELAS';
   if(futureSide&&f===next&&forecastFresh&&nextFresh){futureState='BACAAN SEAARAH';futureDetail=main===futureSide?'Ada potensi trend sambung.':main?'Ada potensi pullback atau reversal.':'Arah HEMA belum jelas.';}
   else if(!futureSide){futureState='BELUM JELAS';futureDetail='Pine belum nampak arah seterusnya yang jelas.';}
   else{futureState='BELUM KUAT';futureDetail='Bacaan belum cukup untuk sahkan arah.';}
  }
  if(!forecastFresh&&!nextFresh){futureState='DATA TERAKHIR';futureDetail='Tunggu update Pine sebelum guna jangkaan ini.';}
 }
 const liveCount=currentRows.filter(r=>r?.fresh).length;
 if(own&&!own.fresh){state='DATA TERAKHIR';detail='Tunggu update Pine untuk arah market semasa.';}
 if(!own&&higher){current=other==='BUY'?'TREND NAIK':other==='SELL'?'TREND TURUN':'TREND BELUM JELAS';state='TF'+higher.tf+' SAHAJA';detail='Timeframe pilihan belum ada bacaan HEMA.';}
 return {current,state,detail,currentSide:current==='SIDEWAYS'?null:main??other,liveCount,future,futureState,futureDetail,futureSide,forecast:f,next,next3,forecastFresh,nextFresh,forecastAt:forecast?.tf===x.tf?forecast.at:null,nextAt:source?.at??null};
}
// Radar summary only; not the Pine execution/whipsaw-blocking rules.
function radarConclusion(trend,tf){
 const rows=trend.rows.slice(0,5),[h1,h3,wt,mom,mtf]=rows.map(r=>r?.value??null);
 const valid=d=>d==='BUY'||d==='SELL';
 const complete=rows.every(r=>r&&['BUY','SELL','NEUTRAL'].includes(r.value));
 const live=complete&&rows.every((r,i)=>r.fresh&&(i<2||r.tf===tf));
 let label='ARAH BELUM JELAS',shade='wait';
 if(!complete)label='TUNGGU DATA';
 else if(complete){
  if(valid(h3)&&valid(wt)&&wt===mom&&wt!==h3){label='LIBAS '+wt;shade=wt==='BUY'?'positive':'negative';}
  else if(valid(h3)&&h1===h3&&wt===h3&&mom===h3&&mtf===h3){label='TREND '+h3;shade=h3==='BUY'?'positive':'negative';}
 }
 return {label,shade:live?shade:'wait',status:live?'LIVE':!complete?'DATA BELUM LENGKAP':'DATA TERAKHIR',live};
}
const confirmedViews=new Map(),stableTrends=new Map(),riskWarnings=new Map();

function confirmedTrendSample(view,symbol,now){
 const sample=trendSample(view,symbol,now),m=sample?.view.market;
 if(!sample||m.confirmed===false||(m.confirmed!==true&&m.feedMode!=='BAR-CLOSE'))return null;
 const bar=n(m.sourceBarTime??m.time);
 const period=sample.tf*60000;
 if(bar===null||bar<=0||bar+period>sample.at+1000||
    sample.at-bar-period>period||now-sample.at>2*period)return null;
 return {...sample,bar,closeAt:bar+period};
}

function advanceTrend(previous,candidate){
 if(!candidate)return previous??null;
 if(previous&&candidate.bar<=previous.lastBar)return previous;
 if(!previous||candidate.bar-previous.lastBar>2*candidate.period){
  return {side:candidate.side,at:candidate.at,lastBar:candidate.bar,pending:null};
 }
 if(candidate.side===previous.side){
  return {side:previous.side,at:candidate.at,lastBar:candidate.bar,pending:null};
 }
 if(previous.pending===candidate.side&&candidate.bar-previous.lastBar===candidate.period){
  return {side:candidate.side,at:candidate.at,lastBar:candidate.bar,pending:null};
 }
 return {...previous,lastBar:candidate.bar,pending:candidate.side};
}

function holdRisk(previous,risk,current,observedAt){
 if(!current)return {risk:'BELUM DISAHKAN',warningAt:previous?.warningAt??null};
 if(risk==='TINGGI')return {risk,warningAt:Math.max(previous?.warningAt??0,observedAt??0)};
 const lastWarning=previous?.warningAt;
 if(lastWarning&&(!Number.isFinite(observedAt)||observedAt-lastWarning<15000)){
  return {risk:'TINGGI',warningAt:lastWarning,held:true};
 }
 return {risk,warningAt:null};
}

function confirmedTrend(x,key,live){
 const {symbol,tf,now}=x;
 for(const view of [x.v,x.other,...(x.trendViews??[])]){
  const sample=confirmedTrendSample(view,symbol,now);
  if(!sample)continue;
  const sampleKey=symbol+'|'+sample.tf;
  const previous=confirmedViews.get(sampleKey)??[];
  const sameBar=previous.find(item=>item.bar===sample.bar);
  if(sameBar&&sameBar.at>sample.at)continue;
  const recent=[sample,...previous.filter(item=>item.bar!==sample.bar)];
  confirmedViews.set(sampleKey,recent.sort((a,b)=>b.bar-a.bar).slice(0,2));
 }
 const period=tf*60000;
 const own=confirmedViews.get(key)?.[0];
 const higher=confirmedViews.get(symbol+'|3')?.find(item=>own&&item.closeAt<=own.closeAt);
 const ownValid=own&&now-own.at<=2*period;
 const higherValid=higher&&now-higher.at<=360000;
 const side=own?.values[0];
 const aligns=(side==='BUY'||side==='SELL')&&higher?.values[0]===side&&own?.values[1]===side;
 const candidate=ownValid&&higherValid&&own.values[0]!==null&&own.values[1]!==null&&higher.values[0]!==null
  ?{side:aligns?side:'NEUTRAL',bar:own.bar,at:own.at,period}:null;
 const stable=advanceTrend(stableTrends.get(key),candidate);
 if(stable)stableTrends.set(key,stable);
 const fresh=!!(stable&&live.rows[tf===1?0:1]?.fresh&&live.rows[1]?.fresh&&
   ownValid&&higherValid&&now-stable.at<=2*period);
 const summary=stable?.side==='BUY'?'TREND BUY':stable?.side==='SELL'?'TREND SELL':stable?'ARAH BELUM JELAS':'TUNGGU DATA';
 const forecastView=ownValid?own.view:null;
 const confirmedInput={...x,v:forecastView,other:null,trendViews:[]};
 const closedCore={displayFresh:()=>fresh};
 const outlook=trendOutlook(marketTrend(confirmedInput,closedCore),confirmedInput,closedCore);
 return {stable,fresh,summary,outlook};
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
function freshPairPositions(account,symbol,now,liveCore){
 const overview=liveCore.accountOverview(account,now),at=account?.hostedAccount?.lastSeenAt??account?.pod?.lastSeenAt;
 if(overview.count===null||!Array.isArray(account?.positions)||!Number.isFinite(at)||now-at< -5000||now-at>30000)return null;
 const positions=account.positions.filter(p=>p.symbol===symbol);
 return positions.every(p=>Number.isFinite(p.updatedAt)&&now-p.updatedAt>=-5000&&now-p.updatedAt<=30000)?positions:null;
}
function pairPnl(account,symbol,now,liveCore){
 const positions=freshPairPositions(account,symbol,now,liveCore);
 if(!positions?.length||positions.some(p=>!Number.isFinite(p.profitUsd)))return null;
 return {profit:positions.reduce((sum,p)=>sum+p.profitUsd,0),count:positions.length};
}
function tradeContext({account,symbol,now,quotes,priceLive},liveCore){
 const [previous,latest]=quotes.slice(-2);
 const compared=priceLive&&previous&&latest&&latest.at>previous.at&&now-previous.at<=60000;
 const move=!priceLive?{label:'TUNGGU HARGA LIVE',tone:'wait'}:
  !compared?{label:'HARGA LIVE',tone:'wait'}:
  latest.price>previous.price?{label:'HARGA NAIK',tone:'positive'}:
  latest.price<previous.price?{label:'HARGA TURUN',tone:'negative'}:{label:'HARGA TAK BERUBAH',tone:'wait'};
 const positions=freshPairPositions(account,symbol,now,liveCore);
 const sides=new Set(positions?.map(p=>p.side));
 const position=positions===null?{label:'STATUS MT5 BELUM TERSEDIA',tone:'wait'}:
  !positions.length?{label:'TIADA POSISI TERBUKA',tone:'wait'}:
  sides.size===1&&sides.has('BUY')?{label:'POSISI BUY TERBUKA',tone:'positive'}:
  sides.size===1&&sides.has('SELL')?{label:'POSISI SELL TERBUKA',tone:'negative'}:
  {label:sides.has('BUY')&&sides.has('SELL')?'POSISI BUY DAN SELL TERBUKA':'ADA POSISI TERBUKA',tone:'wait'};
 return {move,position};
}
function updateTradeContext(card,input,liveCore){
 const {move,position}=tradeContext(input,liveCore);
 for(const [key,{label,tone}] of [['priceMove',move],['openPosition',position]]){
  const node=card.querySelector('[data-aurora="'+key+'"]');
  if(node&&node.dataset.contextLabel!==label){
   node.dataset.contextLabel=label;
   node.dataset.tone=tone;
   node.textContent=label;
  }
 }
}
const displayed=new Map();
const displayKey='zencore-aurora-analysis-v3';
if(typeof window!=='undefined')try{
 for(const [key,value] of JSON.parse(window.localStorage.getItem(displayKey)||'[]')){
  if(/^(XAUUSD|BTCUSD)\|[13]$/.test(key)&&['STRONG','NEUTRAL','WEAK'].includes(value?.health)&&
    Array.isArray(value.votes)&&value.votes.length===8&&value.votes.every(v=>[null,-1,0,1].includes(v)))displayed.set(key,value);
 }
}catch(_){}
const trendCache=new Map(),trendCacheKey='zencore-aurora-trend-v1';
if(typeof window!=='undefined')try{for(const [key,rows] of JSON.parse(window.localStorage.getItem(trendCacheKey)||'[]'))if(/^(XAUUSD|BTCUSD)\|[13]$/.test(key)&&Array.isArray(rows)&&rows.length===6)trendCache.set(key,rows);}catch(_){}
function updateTrend(x,L){
 const q=k=>x.card.querySelector('[data-aurora="'+k+'"]'),write=(k,t,shade)=>{const e=q(k);if(!e)return;e.textContent=t;if(shade)e.dataset.tone=shade;};
 const key=x.symbol+'|'+x.tf,previousRows=trendCache.get(key),trend=marketTrend({...x,previousRows},L);
 if(trend.rows.some((r,i)=>r&&(!previousRows?.[i]||r.at>previousRows[i].at||r.value!==previousRows[i].value))){
  trendCache.set(key,trend.rows);
  try{window.localStorage.setItem(trendCacheKey,JSON.stringify([...trendCache]));}catch(_){}
 }
 const {stable,fresh,summary,outlook}=confirmedTrend(x,key,trend);
 const dirTone=d=>d==='BUY'?'positive':d==='SELL'?'negative':'wait';
 const reading=d=>d==='NEUTRAL'?'ARAH BELUM JELAS':d;
 const summaryTone=fresh?dirTone(stable?.side):'wait';
 const raw=radarConclusion(trend,x.tf);
 const liveOutlook=trendOutlook(trend,x,L);
 const status=!stable?'TUNGGU CANDLE TUTUP':!fresh?'DATA TERAKHIR':stable.pending?'SEMAK PERUBAHAN ARAH':'CANDLE DISAHKAN';
 const warning=!raw.live?null:raw.label.startsWith('LIBAS')?raw.label:liveOutlook.state==='AWAS PULLBACK'?'AWAS PULLBACK':null;
 write('marketBias',summary,summaryTone);
 write('biasReason',status);
 write('radarPhase',summary,summaryTone);
 write('trendState',warning??status,warning?'negative':'wait');
 write('trendDetail',stable?.pending?'Tunggu satu lagi candle sehala.':warning?'Momentum semasa melawan arah utama.':'');
 write('futureDirection',outlook.future,outlook.forecastFresh||outlook.nextFresh?dirTone(outlook.futureSide):'wait');
 write('futureState',outlook.futureState,outlook.futureState==='BACAAN SEAARAH'?dirTone(outlook.futureSide):'wait');
 write('futureDetail',outlook.futureDetail);
 write('forecastSource',outlook.forecast?(reading(outlook.forecast)+(outlook.forecastFresh?'':' · DATA TERAKHIR')):'—',outlook.forecastFresh?dirTone(outlook.forecast):'wait');
 write('next3Source',outlook.next?(reading(outlook.next)+(outlook.nextFresh?'':' · DATA TERAKHIR')):'—',outlook.nextFresh?dirTone(outlook.next):'wait');
 write('trendNowStatus',liveOutlook.liveCount+' / 5 LIVE');
 const updated=stable?.at;
 write('trendNowStamp',updated?new Date(updated).toLocaleString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})+' MYT':'—');
 const futureAt=Math.max(outlook.forecastAt??0,outlook.nextAt??0);
 write('futureStamp',futureAt?new Date(futureAt).toLocaleString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})+' MYT':'—');
 write('radarConclusion',summary,summaryTone);
 write('radarStatus',status,summaryTone);
 write('marketBiasDetail',summary,summaryTone);
 q('sweep')?.classList.toggle('off',!raw.live);
 const radar=q('radar');if(radar)radar.innerHTML=trend.vals.slice(0,5).map((d,i)=>{const a=i*2*Math.PI/5-Math.PI/2,v=d==='BUY'?1:d==='SELL'?-1:d==='NEUTRAL'?0:null,z=v===1?58:v===-1?70:v===0?42:21,cx=90+Math.cos(a)*z,cy=90+Math.sin(a)*z,opacity=trend.rows[i]?.fresh?1:.42;return '<circle cx="'+cx+'" cy="'+cy+'" r="7" fill="'+color(v)+'" opacity="'+(.17*opacity)+'"/><circle cx="'+cx+'" cy="'+cy+'" r="3.8" fill="'+color(v)+'" opacity="'+opacity+'"/>';}).join('');
 return trend;
}
const setupInputs=new WeakMap(),setupWarnings=new Map();
function updateSetupPanel(context,trend,L){
 const saved=setupInputs.get(context.card);
 if(!saved||saved.symbol!==context.symbol||saved.tf!==context.tf)return;
 const {card,symbol,tf,now}=context,key=symbol+'|'+tf;
 const r=saved.result,previous=lastSetup.get(key);
 const liveView=(context.trendViews??[]).filter(v=>v.market?.symbol===symbol&&Number(v.timeframe)===tf&&L.displayFresh(v,now))
  .sort((a,b)=>(b.market.signalObservedAt??b.market.receivedAt)-(a.market.signalObservedAt??a.market.receivedAt))[0];
 const current=saved.current&&L.displayFresh(saved.v,now);
 const observedAt=Math.max(r.observedAt??0,liveView?.market?.signalObservedAt??0);
 let summary=setupSummary({...saved,current,trend,liveView},r,saved.risk,previous);
 const warning=holdRisk(setupWarnings.get(key),summary.tone==='negative'?'TINGGI':'TERKAWAL',current,observedAt);
 setupWarnings.set(key,warning);
 if(warning.held&&r.side&&!summary.label.endsWith('SETUP DAH TAMAT')&&summary.label!=='TIADA SETUP AKTIF'){
  summary={label:r.side+' · AWAS LIBAS',reason:'Amaran risiko belum reda.',action:'Jangan entry awal.',
   review:'Semak bila HEMA, WaveTrend dan momentum searah.',tone:'negative'};
 }
 if(current&&r.side&&r.unknown<8&&r.observedAt>0){
  const at=summary.tone==='negative'?warning.warningAt||observedAt:r.observedAt;
  if(!previous||at>previous.at||at===previous.at&&summary.tone!==previous.tone){
   lastSetup.set(key,{side:r.side,tone:summary.tone,at});
   try{window.localStorage.setItem(lastSetupKey,JSON.stringify([...lastSetup]));}catch(_){}
  }
 }
 const write=(name,value)=>{
  const node=card.querySelector('[data-aurora="'+name+'"]');
  if(node&&node.dataset.summaryText!==value){node.dataset.summaryText=value;node.textContent=value;}
 };
 write('health',summary.label);write('healthReason',summary.reason);
 write('healthAction',summary.action);write('healthReview',summary.review);
 const box=card.querySelector('[data-aurora="healthBox"]');
 if(box)box.dataset.tone=summary.tone;
 const at=current?observedAt:previous?.at??r.observedAt;
 write('healthSource',at>0&&at<=now+5000?(current?'BACAAN SEMASA':'BACAAN TERAKHIR')+' · '+new Date(at).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})+' MYT':'PENGESAHAN MASIH DIPERLUKAN');
}
const lastSetup=new Map(),lastSetupKey='zencore-aurora-setup-v1';
if(typeof window!=='undefined')try{
 for(const [key,item] of JSON.parse(window.localStorage.getItem(lastSetupKey)||'[]')){
  if(/^(XAUUSD|BTCUSD)\|[13]$/.test(key)&&['BUY','SELL'].includes(item?.side)&&['positive','negative','wait'].includes(item.tone)&&Number.isFinite(item.at)&&item.at>0&&item.at<=Date.now()+5000)lastSetup.set(key,item);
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
  const trend=updateTrend(x,L);
  const risk=holdRisk(riskWarnings.get(key),r.marketRisk,x.current,r.observedAt);
  riskWarnings.set(key,risk);
  write('phase',r.phase,tone(r.phase));write('phaseReason',r.phaseReason);write('strategy',r.strategy);write('opportunity',r.opportunity,r.opportunity==='CALON SAH'?'positive':r.opportunity==='LEMAH'?'negative':'wait');write('risk',risk.risk,risk.risk==='TINGGI'?'negative':risk.risk==='TERKAWAL'?'positive':'wait');
  setupInputs.set(x.card,{...x,result:r,risk});
  updateSetupPanel(x,trend,L);
  write('reaction',!x.current&&!r.historical?'Tunggu feed':(r.ob==='BUY'?'Potensi tembus ke atas':r.ob==='SELL'?'Potensi tembus ke bawah':r.ob==='NEUTRAL'?'Arah belum jelas':'Input belum diterima'));
  write('targetDistance',r.stopDistance!==null&&r.stopDistance<=0?(r.historical?'SL DILEPASI PADA BACAAN TERAKHIR':'PELAN TERBATAL'):r.nextTarget?r.nextTarget.name+' · '+r.nextTarget.distance.toFixed(2)+' USD':'—');
  write('stopDistance',r.stopDistance===null?'—':r.stopDistance<=0?(r.historical?'SL DILEPASI PADA BACAAN TERAKHIR':'LEPAS / SENTUH SL'):r.stopDistance.toFixed(2)+' USD');

  const pnl=pairPnl(x.account,x.symbol,x.now,L);q('pnlBox').hidden=!pnl;
  if(pnl){write('pnl',(pnl.profit>=0?'+':'−')+'$'+Math.abs(pnl.profit).toFixed(2),pnl.profit>=0?'positive':'negative');write('pnlNote',pnl.count+' posisi · Snapshot MT5 (bukan P/L anggaran)');}
  const alarm=!x.current?r.historical?'MENUNGGU KEMAS KINI':'MENUNGGU FEED PINE':risk.risk==='TINGGI'?'WASPADA · RISIKO TINGGI':null;
  q('alert').hidden=!alarm;if(alarm){write('alertTitle',alarm);write('alertText',!x.current?stamp+' · Tunggu feed Pine baharu.':risk.held?'Tunggu bacaan risiko reda.':r.reason);q('alert').dataset.tone=risk.risk==='TINGGI'?'negative':'wait';}
 }catch(err){console.warn('Aurora display unavailable',err?.name||'Error');}
}
return {evaluate,setupSummary,pairPnl,tradeContext,updateTradeContext,latestPrice,marketTrend,trendOutlook,radarConclusion,advanceTrend,holdRisk,confirmedTrendSample,updateTrend,updateSetupPanel,update};
});
