const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const Core=require('../indicator-chart-core');
const code=fs.readFileSync(require.resolve('../indicator-chart.js'),'utf8');
const flush=()=>new Promise(setImmediate);
test('visible chart reconciles Pine candles every five seconds, survives pagehide, and retains honest freshness',async()=>{
 const noop=()=>{},initial=Date.now();let now=initial,requests=[],clockFn,disposed=false;
 const winEvents={},docEvents={},nodes=[];
 class ClockDate extends Date{static now(){return now}}
 const ctx=new Proxy({measureText:()=>({width:40}),createLinearGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]??noop});
 const make=tag=>{const e={tag,children:[],style:{},hidden:false,textContent:'',className:'',append(...children){this.children.push(...children)},setAttribute:noop,addEventListener:noop,remove:noop,getClientRects:()=>[{}],getBoundingClientRect:()=>({width:960,height:400,left:0}),getContext:()=>ctx};nodes.push(e);return e;};
 const bar=Math.floor(initial/60000)*60000;
 const point=obs=>({symbol:'XAUUSD',timeframe:'1',time:bar,open:4100,high:4105,low:4099,close:obs===initial-10000?4101:4102,confirmed:false,observedAt:obs,annotations:[]});
 let received=point(initial-10000);
 const doc={visibilityState:'visible',createElement:make,addEventListener(k,v){docEvents[k]=v;},removeEventListener(k){delete docEvents[k];}};
 const state={document:doc,Date:ClockDate,Intl,AbortSignal,ZenCoreIndicatorData:Core,devicePixelRatio:1,
  fetch:async url=>{requests.push(url);return {ok:true,json:async()=>({ok:true,symbol:'XAUUSD',timeframe:'1',candles:[received]})}},
  setInterval(fn,ms){assert.equal(ms,5000);clockFn=fn;return 7;},clearInterval(){disposed=true;},
  addEventListener(k,v){winEvents[k]=v;},removeEventListener(k){delete winEvents[k];}};
 state.window=state;vm.createContext(state);vm.runInContext(code,state);
 const host=make('host'),chart=state.ZenCoreIndicatorChart.mount(host,1,'XAUUSD');
 await flush();assert.equal(requests.length,1);
 const status=()=>nodes.find(e=>e.className.startsWith('zc-chart-status')).textContent;
 const readout=()=>nodes.find(e=>e.className==='zc-chart-ohlc').textContent;
 assert.equal(status(),'CANDLE LIVE','HTTP history identifies a fresh actual candle even without SSE');
 assert.match(readout(),/C 4101\.000/);
 received=point(initial-2000);now+=5000;clockFn();await flush();
 assert.match(requests[1],/tail=12/);assert.match(readout(),/C 4102\.000/);
 winEvents.pagehide({persisted:true});assert.equal(disposed,false);
 now+=1000;winEvents.pageshow({persisted:true});await flush();
 assert.doesNotMatch(requests.at(-1),/tail=/,'resume requests full history to recover missed bars');
 doc.visibilityState='hidden';now+=5000;const count=requests.length;clockFn();await flush();assert.equal(requests.length,count);
 doc.visibilityState='visible';now+=30000;docEvents.visibilitychange();await flush();
 assert.equal(status(),'DATA TERAKHIR','stale actual data is not marked live');
 chart.dispose();assert.equal(disposed,true);
});
