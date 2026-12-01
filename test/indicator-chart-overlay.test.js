'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Core=require('../indicator-chart-core');
const feed={
 symbol:'XAUUSD',timeframe:'1',time:180000,signalObservedAt:220000,open:3650,high:3651,low:3646,close:3647,
 normal3Entry:3648,initialSl:3651,tp1:3646.5,tp2:3645,tp3:3643.5,
 setupMeta:{completedAt:220000,solidSide:'SELL',sourceEntry:3650,exitLockVersion:'TF1_XAU_FIXED_STEPLOCK_V5',chartVisual:{barColor:[255,241,118,0],tp4:3642,tp5:3640}},
 strategyNormal:{side:'SELL',sop:{currentBar:{time:180000}}}
};
test('chart uses Pine candle color and the qualified SELL plan',()=>{
 const result=Core.planOverlay(feed);
 assert.deepEqual(result.plan,{entry:3648,sl:3651,tp1:3646.5,tp2:3645,tp3:3643.5,tp4:3642,tp5:3640});
 assert.equal(result.solid,3650);
 assert.equal(result.startedAt,180000);
 assert.match(Core.point(feed).barColor,/rgba\(255,241,118,1\)/);
});
test('older alerts keep plotting and legacy plan is accepted',()=>{
 const {setupMeta,...legacy}=feed;
 assert.equal(Core.point(legacy).barColor,null);
 const plan={side:'SELL',entry:3648,sl:3651,tp1:3646.5,tp2:3645,tp3:3643.5};
 assert.deepEqual(Core.planOverlay({...legacy,strategyNormal:{plan}}).plan,{entry:3648,sl:3651,tp1:3646.5,tp2:3645,tp3:3643.5});
 const fallback=Core.planOverlay({...feed,setupMeta:{...setupMeta,chartVisual:null}});
 assert.equal(fallback.plan.tp5,3640);
});
test('invalid prices and malformed chart colors are ignored',()=>{
 assert.equal(Core.planOverlay({...feed,tp2:3650}),null);
 assert.equal(Core.candleColor([255,4,301,0]),null);
 assert.equal(Core.candleColor(['12',25,32,0]),null);
 const tf15=Core.planOverlay({...feed,timeframe:'15'});
 assert.equal(tf15.plan.tp4,undefined);
});
test('SOLID Entry markers use the Pine side, source price and candle',()=>{
 const pulse=(side,time,price)=>Core.point({...feed,setupMeta:{...feed.setupMeta,chartVisual:{solidEntry:{side,time,price}}}});
 const sell=pulse('SELL',180000,3650);
 assert.deepEqual([sell.solid,sell.solidAt,sell.solidPrice],['SELL',180000,3650]);
 const buy=pulse('BUY',180000,3648);
 assert.deepEqual([buy.solid,buy.solidAt,buy.solidPrice],['BUY',180000,3648]);
 assert.equal(pulse('SELL',120000,3650).solid,null);
 assert.equal(pulse('BUY',180000,0).solid,null);
 const confirmed=Core.point({...feed,confirmed:true,close:3646,signalObservedAt:240000});
 for(const points of [[sell,confirmed],[confirmed,sell]]){
  const [bar]=Core.merge(points,null,'1',240000);
  assert.deepEqual([bar.solid,bar.solidPrice,bar.close,bar.confirmed],['SELL',3650,3646,true]);
 }
});
test('chart snapshots keep published annotations at absolute candle time',()=>{
 const visual={labels:[[180000,3648,'CLOSE SEPARUH'],[120000,3651,'Momentum SELL'],['bad',3651,'ignored']],solidTrail:3650};
 const p=Core.point({...feed,setupMeta:{...feed.setupMeta,chartVisual:visual}});
 assert.deepEqual(p.annotations,[[180000,3648,'CLOSE SEPARUH'],[120000,3651,'Momentum SELL']]);
 assert.equal(p.solidTrail,3650);
 assert.deepEqual(Core.merge([p],null,'1',220000)[0].annotations,p.annotations);
});
test('TF3 and TF5 aggregate only complete, consecutive closed M1 candles for the selected pair',()=>{
 const start=1800000;
 const bars=Array.from({length:15},(_,i)=>({
  time:start+i*60000,timeframe:'1',symbol:'XAUUSD',confirmed:true,
  open:20+i,high:24+i,low:18+i,close:21+i,observedAt:start+(i+1)*60000,solid:'SELL'
 }));
 const candle=(tf,end)=>({time:start,timeframe:tf,symbol:'XAUUSD',confirmed:true,
  open:20,high:24+end,low:18,close:21+end,observedAt:start+(end+1)*60000});
 assert.deepEqual(Core.aggregateM1(bars,3,'XAUUSD')[0],candle('3',2));
 assert.deepEqual(Core.aggregateM1(bars,5,'XAUUSD')[0],candle('5',4));
 assert.deepEqual(Core.aggregateM1(bars.slice(1),5,'XAUUSD').map(p=>p.time),[start+300000,start+600000]);
 const incomplete=bars.slice(0,5);
 incomplete[1]={...incomplete[1],symbol:'BTCUSD'};
 incomplete[4]={...incomplete[4],confirmed:false};
 assert.deepEqual(Core.aggregateM1(incomplete,5,'XAUUSD'),[]);
 assert.deepEqual(Core.aggregateM1(bars,3,'BTCUSD'),[]);
});
