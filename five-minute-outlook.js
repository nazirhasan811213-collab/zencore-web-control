'use strict';
const {closedRows,nearbyLevels}=require('./telegram-trade-guide');
const MINUTE=60_000;
const HORIZON=5*MINUTE;
const finite=Number.isFinite;

function direction(candle){
 const {hema20,hema40,waveTrend1,waveTrend2,basis,close,atr,chopIndex}=candle;
 if(![hema20,hema40,waveTrend1,waveTrend2,basis,close,atr,chopIndex].every(finite)||atr<=0||
  chopIndex<0||chopIndex>=61.8||Math.abs(hema20-hema40)<atr*.10)return 0;
 const sign=Math.sign(hema20-hema40);
 return sign*(waveTrend1-waveTrend2)>0&&sign*(close-basis)>0?sign:0;
}

function projectFiveMinutes(candles,market,now=Date.now()){
 const from=Math.floor(now/HORIZON)*HORIZON,until=from+HORIZON;
 const wait=reason=>({state:'WAIT',from,until,reason});
 const tf=String(market?.timeframe)==='3'?'3':'1',step=Number(tf)*MINUTE;
 const anchor=Math.floor(from/step)*step;
 const observed=market?.signalObservedAt;
 const received=market?.receivedAt;
 if(![observed,received,market?.price].every(finite)||market.price<=0||
  now-observed>MINUTE||now-received>MINUTE||observed>now+5000||received>now+5000){
  return wait(`Tunggu feed Pine M${tf} segar.`);
 }
 const own=candles.filter(c=>c.symbol===market.symbol&&String(c.timeframe)===tf);
 const anchorRows=closedRows(own.filter(c=>c.time+step<=anchor),now,tf);
 const [previous,last]=anchorRows.slice(-2);
 if(!previous||!last||last.time!==anchor-step||previous.time!==anchor-2*step){
  return wait(`Tunggu dua candle M${tf} berturut-turut yang tutup sebelum unjuran.`);
 }
 const sign=direction(last);
 if(!sign||sign!==direction(previous)||sign*(last.hema20-previous.hema20)<0||
   sign*(last.hema40-previous.hema40)<0){
  return wait(`HEMA, WaveTrend dan Basis belum mengesahkan arah yang sama pada dua candle M${tf}.`);
 }
 let flips=0,prior=0;
 for(const c of anchorRows.slice(-5)){
  const body=Math.sign(c.close-c.open);
  if(body&&prior&&body!==prior)flips++;
  if(body)prior=body;
 }
 if(flips>=3)return wait('Candle terkini kerap bertukar arah. Tunggu struktur yang lebih jelas.');

 const price=last.close,atr=last.atr;
 const structure=nearbyLevels(anchorRows,price,atr,tf,market.symbol);
 const ahead=sign>0?structure.resistances:structure.supports;
 const swings=anchorRows.slice(-3);
 const invalidation=sign>0?Math.min(...swings.map(c=>c.low)):Math.max(...swings.map(c=>c.high));
 const spent=own.some(c=>c.time>=anchor&&c.time<=now&&
   (sign>0?finite(c.low)&&c.low<=invalidation:finite(c.high)&&c.high>=invalidation));
 if(spent||sign*(market.price-invalidation)<=0){
  return {...wait('Paras batal disentuh. Tunggu pandangan lima minit seterusnya.'),invalidation};
 }

 const barrier=ahead[0]??null;
 const observedDistance=sign*(last.close-previous.close);
 const budget=atr*Math.max(.75,Math.min(1.8,1+observedDistance/atr));
 const distance=Math.min(budget,barrier===null?Infinity:sign*(barrier-price));
 if(distance<atr*.25)return wait('Halangan struktur terlalu dekat untuk julat yang munasabah.');
 const target=price+sign*distance,near=price+sign*distance*.65;
 return {state:sign>0?'BUY':'SELL',from,until,reference:price,invalidation,barrier,
  low:Math.min(near,target),high:Math.max(near,target),targetPassed:sign*(market.price-target)>=0,
  reason:`Dua candle M${tf} searah. Julat dianggarkan daripada ATR, perubahan harga dan struktur terdekat.`};
}
module.exports={projectFiveMinutes};
