'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {projectFiveMinutes}=require('../five-minute-outlook');
const minute=60_000,boundary=3_000_000;
const candle=(time,close,sign=1)=>({
 time,symbol:'XAUUSD',timeframe:'1',open:close-sign*.5,high:close+1,low:close-1,close,confirmed:true,
 observedAt:time+minute,hema20:close+sign*.4,hema40:close-sign*.4,waveTrend1:sign,waveTrend2:0,basis:close-sign,atr:2,chopIndex:40
});
const initial=[candle(boundary-3*minute,3500),candle(boundary-2*minute,3501),candle(boundary-minute,3502)];
const market=(now,price=3502)=>({symbol:'XAUUSD',price,signalObservedAt:now,receivedAt:now});
const run=(rows,now=boundary+10,price=3502)=>projectFiveMinutes(rows,market(now,price),now);

test('two closed candles lock the side and target for five minutes',()=>{
 const first=run(initial);
 const changed=run([...initial,candle(boundary,3503,-1)],boundary+minute+100,3502.8);
 assert.equal(first.state,'BUY');
 assert.equal(first.until,boundary+5*minute);
 assert.deepEqual(changed,first);
});
test('missing or unconfirmed anchor does not show a projection',()=>{
 assert.equal(run(initial.slice(0,2)).state,'WAIT');
 assert.equal(run([...initial.slice(0,2),{...initial[2],confirmed:false}]).state,'WAIT');
});
test('direction conflict and chop wait',()=>{
 assert.equal(run([...initial.slice(0,2),candle(boundary-minute,3502,-1)]).state,'WAIT');
 assert.equal(run([...initial.slice(0,2),{...initial[2],chopIndex:63}]).state,'WAIT');
});
test('live candle breach cancels even after the quote recovers',()=>{
 const intrabar={...candle(boundary,3502),confirmed:false,low:3498};
 const result=run([...initial,intrabar],boundary+3000,3502);
 assert.equal(result.state,'WAIT');
 assert.equal(result.invalidation,3499);
});
test('next five-minute boundary accepts two new matching SELL closes',()=>{
 const next=boundary+5*minute;
 const tail=[candle(next-3*minute,3504,-1),candle(next-2*minute,3503,-1),candle(next-minute,3502,-1)];
 const result=run([...initial,...tail],next+10);
 assert.equal(result.state,'SELL');
 assert.ok(result.high<result.reference);
});
test('stale feed waits and reaching the target does not move it',()=>{
 const now=boundary+minute+10;
 assert.equal(projectFiveMinutes(initial,market(boundary),now).state,'WAIT');
 const later=run(initial,boundary+100,3510);
 assert.equal(later.targetPassed,true);
 assert.equal(later.high,run(initial).high);
});
