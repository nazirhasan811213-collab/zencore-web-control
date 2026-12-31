'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {EventEmitter}=require('node:events');
const feed=require('../chart-broker-feed');
const bus=require('../analysis-alert-bus');
const {brokerCandle}=require('../indicator-chart-core');

const barTime=1800000000000;
const now=barTime+500;
const quote={symbol:'BTCUSD',at:barTime+490,price:50300,bars:[
 {timeframe:1,time:barTime,open:50100,high:50400,low:50000,close:50300}
]};

test('publisher token, price validation, stale and out-of-order records',()=>{
 const token='a'.repeat(32);
 assert.equal(feed.authorized('Bearer '+token,token),true);
 assert.equal(feed.authorized('Bearer '+'b'.repeat(32),token),false);
 assert.equal(feed.authorized('Bearer x','x'),false);
 assert.equal(feed.observe({...quote,bars:[{...quote.bars[0],high:50200}]},now),null);
 assert.equal(feed.observe({...quote,at:now-11000},now),null);
 assert.equal(feed.observe({...quote,at:now+4000},now),null);
 const updates=[];
 const listen=event=>updates.push(event);
 bus.on('chart-quote',listen);
 try{
  assert.equal(feed.observe(quote,now).price,50300);
  assert.equal(feed.observe(quote,now+1000),false);
  assert.equal(feed.observe({...quote,at:quote.at+1},now+10),false);
  assert.equal(updates.length,1);
  assert.equal(feed.snapshot('XAUUSD',now),null);
  assert.equal(feed.snapshot('BTCUSD',now+11000),null);
 }finally{bus.off('chart-quote',listen);}
});

test('broker data only replaces a forming candle for the selected pair and timeframe',()=>{
 const pine={time:barTime,open:50500,high:50600,low:50400,close:50550,hema20:50000,chartOverlay:{mode:'SOP'}};
 const candles=[pine];
 const live=brokerCandle(candles,quote,'BTCUSD',1,now);
 assert.equal(live.active,true);
 assert.equal(live.candles[0].open,50100);
 assert.equal(live.candles[0].hema20,50000);
 assert.equal(pine.close,50550);
 for(const result of [brokerCandle(candles,quote,'XAUUSD',1,now),brokerCandle(candles,quote,'BTCUSD',3,now),
  brokerCandle(candles,quote,'BTCUSD',1,now+11000),brokerCandle(candles,quote,'BTCUSD',1,barTime+60000)]){
  assert.equal(result.active,false);
  assert.equal(result.candles,candles);
 }
 assert.equal(brokerCandle([{...pine,confirmed:true}],quote,'BTCUSD',1,now).active,false);
});

test('SSE keeps broker updates in a separate event and restores only the latest frame after backpressure',async()=>{
 const module={exports:{}};
 const deps={'./analysis-dual-model':{},'./market-retention':{retained:()=>true},'./trading-cockpit-model':{entryDecision:()=>null}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../analysis-stream'),'utf8'),{
  module,require:module=>deps[module],setImmediate,clearImmediate,setInterval,clearInterval,Date
 });
 const bus=new EventEmitter(),req=new EventEmitter(),res=new EventEmitter(),frames=[];
 res.writeHead=()=>{};
 let blocked=true;
 res.write=frame=>{frames.push(frame);return !blocked;};
 const stream=module.exports.openAnalysisStream({req,res,symbol:'BTCUSD',bus,fetchMarkets:async()=>[],now:()=>now,
  timeframes:[1,3],live:true,fetchChartQuote:()=>quote});
 try{
  await new Promise(setImmediate);
  bus.emit('chart-quote',{...quote,price:50301});
  bus.emit('chart-quote',{...quote,symbol:'XAUUSD',price:2300});
  bus.emit('chart-quote',{...quote,price:50302});
  assert.equal(frames.length,1);
  assert.match(frames[0],/^event: chart-quote\ndata: /);
  blocked=false;res.emit('drain');
  await new Promise(setImmediate);
  assert.match(frames[1],/"price":50302/);
  assert.match(frames[2],/^event: timeframes\n/);
  assert.doesNotMatch(frames[2],/50302/);
 }finally{stream.close();}
 assert.equal(bus.listenerCount('chart-quote'),0);
});
