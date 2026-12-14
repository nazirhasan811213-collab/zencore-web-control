const test=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs');
const Core=require('../indicator-chart-core');
const source=fs.readFileSync(require.resolve('../indicator-chart.js'),'utf8');
function harness(){
 let now=Date.now(), visible=true, calls=[], timers=[], nodes=[];
 class FakeDate extends Date {static now(){return now;}}
 function element(tag){
  const e={tag,children:[],style:{},hidden:false,textContent:'',className:'',
   append(...c){this.children.push(...c);},setAttribute(){},addEventListener(){},remove(){this.removed=true;},
   getClientRects(){return visible?[{}]:[];},getBoundingClientRect(){return {width:visible?500:0,height:300,left:0}},
   getContext(){return new Proxy({measureText:t=>({width:t.length*6})},{get:(o,k)=>o[k]??(()=>{})});}};
  nodes.push(e);return e;
 }
 const document={visibilityState:'visible',createElement:element};
 const window={ZenCoreIndicatorData:Core,devicePixelRatio:1,addEventListener(){}};
 const ctx={window,document,Date:FakeDate,Intl,Number,Math,AbortSignal,encodeURIComponent,Error,
  setInterval(fn,ms){timers.push({fn,ms});return timers.length},clearInterval(){},
  fetch:async url=>{calls.push(url);const params=new URL(url,'https://example.test').searchParams;return {ok:true,json:async()=>({ok:true,symbol:params.get('symbol'),timeframe:params.get('tf'),candles:[]})};}};
 vm.runInNewContext(source,ctx);
 const chart=window.ZenCoreIndicatorChart.mount(element('host'),1,'XAUUSD');
 const settle=()=>new Promise(r=>setImmediate(r));
 return {chart,calls,timers,nodes,document,settle,advance(ms){now+=ms},now:()=>now,setVisible(v){visible=v}};
}
test('visible stalled chart retries history in 15s; hidden chart does not poll',async()=>{
 const h=harness();await h.settle();assert.equal(h.calls.length,1);
 assert.equal(h.timers[0].ms,5000);
 h.advance(10000);h.timers[0].fn();await h.settle();assert.equal(h.calls.length,1);
 h.advance(5000);h.timers[0].fn();await h.settle();assert.equal(h.calls.length,2);
 h.setVisible(false);h.advance(60000);h.timers[0].fn();await h.settle();assert.equal(h.calls.length,2);
 h.setVisible(true);h.chart.resize();await h.settle();assert.equal(h.calls.length,3);
 h.chart.clear('BTCUSD');await h.settle();assert.match(h.calls.at(-1),/symbol=BTCUSD&tf=1/);
});
test('healthy pushed candle avoids rapid extra polls and shows source observation time',async()=>{
 const h=harness();await h.settle();
 const t=h.now(),m={symbol:'XAUUSD',timeframe:'1',sourceBarTime:Math.floor(t/60000)*60000,open:4000,high:4002,low:3999,close:4001,signalObservedAt:t,confirmed:false};
 h.chart.update(m,true);
 assert.equal(h.nodes.find(n=>n.className==='zc-chart-status is-live').textContent,'CANDLE LIVE');
 assert.match(h.nodes.find(n=>n.className==='zc-chart-note').textContent,/Feed Pine: \d\d:\d\d:\d\d MYT/);
 h.advance(20000);h.timers[0].fn();await h.settle();assert.equal(h.calls.length,1);
 h.advance(10000);h.chart.update(m,false);h.timers[0].fn();await h.settle();assert.equal(h.calls.length,2);
 assert.equal(h.nodes.find(n=>n.className==='zc-chart-status').textContent,'DATA TERAKHIR');
});
