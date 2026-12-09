'use strict';

const {closedRows}=require('./telegram-trade-guide');
const finite=Number.isFinite;

function nextCandleAlert(market,candles,now,tf){
 const setup=market?.strategyNormal,sop=setup?.sop;
 const side=setup?.side,sign=side==='BUY'?1:side==='SELL'?-1:0;
 const step=tf*60000,at=market?.signalObservedAt,qualified=sop?.qualifiedAt;
 const entry=setup?.plan?.entry,price=market?.price;
 if(![1,3].includes(tf)||!sign||![at,qualified,entry,price].every(finite)||
  qualified<=0||entry<=0||price<=0||qualified>at||at>now+5000||now-at>60000)return null;

 // Use an explicit confirmed entry candle when Pine supplies one. Intrabar
 // authorizations otherwise belong to the candle containing the event.
 const explicit=sop.entryCandle;
 const entryBar=explicit?.confirmed===true&&finite(explicit.time)&&
  qualified>=explicit.time&&qualified<=explicit.time+step?explicit.time:Math.floor(qualified/step)*step;
 const nextBar=entryBar+step;
 if(at>=nextBar+step*2||now>=nextBar+step*2)return null;

 const rows=closedRows(candles.filter(c=>c.symbol===market.symbol),now,String(tf));
 const first=rows.find(c=>c.time===nextBar);
 const signal=rows.find(c=>c.time===entryBar);
 const atr=sop.atrReference??signal?.atr??market.atr;
 if(!finite(atr)||atr<=0)return null;
 const padding=atr*.12,failedLevel=entry-sign*padding;
 const wt1=market.waveTrend1,wt2=market.waveTrend2;
 const opposite=finite(wt1)&&finite(wt2)&&sign*(wt1-wt2)<0;
 const fields={side,entry,failedLevel};
 if(first&&sign*(first.close-failedLevel)<=0){
  return {...fields,tone:'high',title:'LIBAS DISAHKAN · '+side,
   detail:'Candle lepas signal dah tutup lawan arah entry. Kalau dah masuk, semak posisi dan SL.'};
 }
 if(at>=nextBar&&at<nextBar+step){
  const body=signal?sign*(signal.close-signal.open):0;
  const midpoint=signal?(signal.open+signal.close)/2:null;
  const retraced=body>=atr*.35&&sign*(price-midpoint)<=0;
  if(sign*(price-failedLevel)<=0||(retraced&&opposite))
   return {...fields,tone:'high',title:'AMARAN AWAL LIBAS · '+side,
    detail:sign*(price-failedLevel)<=0
     ?'Harga dah patah balik lepas paras entry. Kalau belum masuk, tunggu dulu. Kalau dah masuk, semak posisi dan SL.'
     :'Harga dah undur separuh candle signal. WaveTrend pun dah lawan arah. Kalau dah masuk, semak posisi dan SL.'};
 }
 if(first&&sign*(first.close-entry)>=padding)return null;
 return {...fields,tone:'watch',title:'TUNGGU CANDLE NEXT · '+side,
  detail:first?'Candle next dah tutup, tapi harga belum jalan searah setup. Tunggu dulu, jangan tambah posisi.'
   :'Setup dah lulus SOP. Tengok candle next dulu. Kalau harga tak sambung arah setup, jangan kejar entry.'};
}

module.exports={nextCandleAlert};
