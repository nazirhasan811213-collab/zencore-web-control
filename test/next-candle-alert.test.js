'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {nextCandleAlert}=require('../next-candle-alert');

for(const [tf,side] of [[1,'BUY'],[3,'SELL']]){
 test('TF'+tf+' '+side+' warns on the next candle before close and confirms rejection only after close',()=>{
  const step=tf*60000,time=Date.UTC(2026,11,8,16,0),next=time+step;
  const sign=side==='BUY'?1:-1;
  const market={symbol:'XAUUSD',price:100,atr:2,signalObservedAt:time+1000,
   strategyNormal:{side,plan:{entry:100},sop:{qualifiedAt:time+1000}}};
  const alert=(at,price,candles=[],now=at)=>nextCandleAlert({...market,price,signalObservedAt:at},candles,now,tf);
  assert.match(alert(time+2000,100).title,/TUNGGU CANDLE/);
  assert.match(alert(next+1000,100-sign*.05).title,/TUNGGU CANDLE/);
  assert.match(alert(next+1000,100-sign*.30).title,/AMARAN AWAL LIBAS/);
  const first={symbol:'XAUUSD',timeframe:String(tf),time:next,observedAt:next+step,
   open:100,high:101,low:99,close:100-sign*.40,confirmed:true};
  assert.match(alert(next+step,100,[first]).title,/LIBAS DISAHKAN/);
  assert.equal(alert(next+step,100,[{...first,close:100+sign*.50}]),null);
  assert.equal(alert(next+step*2,100,[first]),null);
  assert.equal(alert(next+1000,100,[],next+65000),null);
 });
}
