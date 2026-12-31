'use strict';
const {timingSafeEqual,createHash}=require('node:crypto');
const bus=require('./analysis-alert-bus');
const symbols=new Set(['XAUUSD','BTCUSD']);
const periods=[1,3,5];
const latest=new Map();
const digest=value=>createHash('sha256').update(value).digest();
function enabled(token=process.env.ZENCORE_CHART_QUOTE_TOKEN){return typeof token==='string'&&token.length>=32;}
function authorized(header,token=process.env.ZENCORE_CHART_QUOTE_TOKEN){
 return enabled(token)&&typeof header==='string'&&header.startsWith('Bearer ')&&
  timingSafeEqual(digest(header.slice(7)),digest(token));
}
function parse(input,now){
 if(!symbols.has(input?.symbol)||!Number.isSafeInteger(input.at)||input.at>now+3000||now-input.at>10000||
    !Number.isFinite(input.price)||input.price<=0||!Array.isArray(input.bars)||input.bars.length<1||input.bars.length>3)return null;
 const unique=new Set();
 for(const bar of input.bars){
  const span=bar?.timeframe*60000;
  if(!periods.includes(bar?.timeframe)||unique.has(bar.timeframe)||bar.time!==Math.floor(input.at/span)*span||
   ![bar.open,bar.high,bar.low,bar.close].every(v=>Number.isFinite(v)&&v>0)||
   bar.low>Math.min(bar.open,bar.close)||bar.high<Math.max(bar.open,bar.close))return null;
  unique.add(bar.timeframe);
 }
 return {symbol:input.symbol,at:input.at,price:input.price,receivedAt:now,bars:input.bars.map(({timeframe,time,open,high,low,close})=>({timeframe,time,open,high,low,close}))};
}
function observe(input,now=Date.now()){
 const frame=parse(input,now);
 if(!frame)return null;
 const previous=latest.get(frame.symbol);
 if(previous&&(previous.at>=frame.at||now-previous.receivedAt<120))return false;
 latest.set(frame.symbol,frame);
 bus.emit('chart-quote',frame);
 return frame;
}
const snapshot=(symbol,now=Date.now())=>{
 const frame=latest.get(symbol);
 return frame&&now-frame.at<=10000?frame:null;
};
module.exports={enabled,authorized,observe,snapshot};
