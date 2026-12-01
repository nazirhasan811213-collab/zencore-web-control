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
