'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {projectFiveMinutes}=require('../five-minute-outlook');
const {setupRisk}=require('../analysis-dual-model');

const minute=60000;
const now=Date.UTC(2026,11,8,16,12,15);
function fixture(tf=1){
 const step=tf*minute,anchor=Math.floor(now/step)*step;
 const candles=Array.from({length:6},(_,i)=>{
  const time=anchor-(6-i)*step,close=98+i*.25;
  return {symbol:'XAUUSD',timeframe:String(tf),time,observedAt:time+step,confirmed:true,
   open:close-.2,high:close+.1,low:close-.3,close,hema20:close,hema40:close-.5,
   waveTrend1:5,waveTrend2:3,basis:close-.4,atr:1,chopIndex:40};
 });
 const market={symbol:'XAUUSD',timeframe:String(tf),price:99.25,receivedAt:now,signalObservedAt:now,
  strategyNormal:{solid:true,side:'BUY',plan:{entry:99.25,sl:96,tp1:101}}};
 return {candles,market};
}

for(const tf of [1,3]){
 test('outlook rolls on the latest confirmed M'+tf+' candle and keeps levels after invalidation',()=>{
  const {candles,market}=fixture(tf);
  const last=candles.at(-1);
  const result=projectFiveMinutes(candles,market,now);
  assert.equal(result.reference,last.close);
  assert.equal(result.until,now+5*minute);
  const invalidated=projectFiveMinutes(candles,{...market,price:97},now);
  assert.equal(invalidated.state,'RANGE');
  assert.ok(invalidated.support<invalidated.resistance);
  assert.match(invalidated.reason,/terbatal/);
 });
}

test('risk survives a strong setup score and distinguishes geometry from direction',()=>{
 const {candles,market}=fixture();
 market.strategyNormal.score=95;
 const levels={supports:[],resistances:[100.5]};
 assert.equal(setupRisk(market,candles,now,1,null,levels).tone,'watch');
 const late=setupRisk({...market,price:100.9},candles,now,1,null,{supports:[],resistances:[]});
 assert.equal(late.tone,'high');
 assert.match(late.detail,/Baki ke TP1/);
 candles.at(-1).waveTrend1=1;
 const clash=setupRisk(market,candles,now,1,null,levels);
 assert.equal(clash.tone,'high');
 assert.match(clash.detail,/WaveTrend.*Rintangan/);
 market.strategyNormal.lifecycleState='EVENT_EXPIRED';
 assert.equal(setupRisk(market,candles,now,1,null,levels),null);
});
