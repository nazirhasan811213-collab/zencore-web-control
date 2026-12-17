const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const test=require('node:test');
const dir=__dirname+'/../',read=file=>fs.readFileSync(dir+file,'utf8');
test('the dashboard starts polling and renders XAUUSD on the real page template',async()=>{
 const noop=()=>{},ctx=new Proxy({measureText:()=>({width:75}),createLinearGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]??noop});
 const make=()=>({dataset:{},style:{setProperty:noop},attributes:{},handlers:{},parentElement:{},classList:{toggle:noop,add:noop,remove:noop},append:noop,replaceChildren:noop,setAttribute(k,v){this.attributes[k]=v},getAttribute(k){return this.attributes[k]},addEventListener(k,v){this.handlers[k]=v},getContext:()=>ctx,getBoundingClientRect:()=>({width:940,height:470,top:0,left:0}),querySelectorAll:()=>[],querySelector:()=>null,elements:{},close:noop});
 const html=read('home.html');
 const ids=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(([,id])=>[id,make()]));
 ids.chartPair.value='XAUUSD';
 const cards=[],scenes=[];
 ids.pairCardTemplate.content={firstElementChild:{cloneNode:()=>{
   const fields=Object.fromEntries([...html.matchAll(/data-field="([^"]+)"/g)].map(([,id])=>[id,{...make(),dataset:{field:id}}]));
   fields.timeframe.value='1';
   const selectors=Object.fromEntries(['viewport','timeframe','status','quote','quote-label','levels','readout'].map(k=>['[data-map-'+k+']',make()]));
   selectors['[data-map-viewport]'].querySelector=()=>make();
   const levelButtons=[];
   selectors['[data-map-levels]'].replaceChildren=(...buttons)=>levelButtons.splice(0,levelButtons.length,...buttons);
   selectors['[data-map-levels]'].querySelectorAll=()=>levelButtons;
   const scene={...make(),querySelector:s=>selectors[s],querySelectorAll:()=>[]};
   cards.push(fields);
   scenes.push({scene,selectors});
   return {...make(),querySelector:()=>scene,querySelectorAll:s=>s==='[data-field]'?Object.values(fields):[]};
 }}};
 const m=require(dir+'test/fixtures/current-market').readyMarket();
 const response=require(dir+'trading-cockpit-model').cockpit([m]);
 const documentEvents={},windowEvents={};
 const document={getElementById:id=>ids[id]??null,querySelector:()=>null,querySelectorAll:()=>[],createElement:make,dispatchEvent:noop,visibilityState:"visible",addEventListener(k,v){documentEvents[k]=v;},removeEventListener:noop};
 const streams=[];
 class EventSource {constructor(){this.handlers={};streams.push(this);} addEventListener(name,fn){this.handlers[name]=fn;}close(){this.closed=true;}}
 const timers=[],charts=[],fallbacks=[];let polls=0,chartPolls=0;
 const fetch=async path=>({ok:true,json:async()=>{
  if(path.includes('/api/trading-cockpit')){
   polls++;
   if(polls===3)throw Error('poll timeout');
   if(polls===4)return {ok:true,pairs:[]};
   if(polls===2){
    assert.equal(scenes[0].scene.dataset.direction,'buy');
    assert.equal(scenes[0].selectors['[data-map-quote]'].textContent,'100.01');
    response.pairs[0].views[0].market={...m,price:100.25,signalObservedAt:Date.now()+1};
    const now=Date.now();
    response.pairs[0].views[0].guide3={state:'BUY',from:now-1000,until:now+60000,
     reference:100,low:100.5,high:101,target:101,invalidation:99,reason:'2 candle searah.'};
   }
   return response;
  }
  if(path.includes('/api/analysis/timeframes?view=chart')){chartPolls++;const now=Date.now();return {ok:true,symbol:'XAUUSD',views:[{...response.pairs[0].views[0],market:{...m,price:102,receivedAt:now,signalObservedAt:now+2}}]};}
  if(path.includes('/api/analysis/chart'))return {ok:true,timeframe:'1',symbol:'XAUUSD',candles:[]};
  return {};
 }});
 const state={document,fetch,EventSource,matchMedia:()=>({matches:true}),ResizeObserver:class{observe(){}},cancelAnimationFrame:noop,addEventListener(k,v){windowEvents[k]=v;},CustomEvent:class{},AbortSignal,console,location:{replace:noop},setInterval:noop,clearInterval:noop,clearTimeout:noop,setTimeout(f,ms){if(f.name==="poll")timers.push(f);else if(ms===4000)fallbacks.push(f);},ZenCoreIndicatorChart:{mount(){return {update(m){charts.push(m);},resize:noop};}}};state.window=state;
 vm.createContext(state);
 for(const file of ['dashboard-live-core.js','price-map-3d.js','trading-cockpit.js'])
  vm.runInContext(read(file),state,{filename:file});
 await new Promise(setImmediate);
 assert.equal(polls,1);
 const issuedAt=Date.now();
 streams[1].handlers.timeframes({data:JSON.stringify({ok:true,symbol:'XAUUSD',signals:[
  {symbol:'XAUUSD',timeframe:1,side:'BUY',entry:100,sl:99,tp1:101,issuedAt,expiresAt:issuedAt+30000}
 ]})});
 assert.equal(ids.liveSignalPanel.hidden,false);
 assert.equal(ids.liveSignalTitle.textContent,'XAUUSD · TF1 · BUY');
 assert.equal(polls,1,'new signal appears without a dashboard refresh');

 assert.equal(timers.length,1);
 assert.equal(cards[0].price.textContent,'100.01');
 assert.equal(cards[0].quoteStatus.textContent,'SNAPSHOT PINE');
 assert.equal(scenes[0].scene.dataset.direction,'buy');
 assert.equal(scenes[0].selectors['[data-map-status]'].textContent,'BUY');
 assert.equal(scenes[0].selectors['[data-map-levels]'].querySelectorAll().length,5);
 assert.ok(cards[0].nextAction.textContent);
 assert.equal(cards[0].nextAction.textContent,cards[0].marketNext.textContent);
 const initial=response.pairs[0].views[0],at=Date.now();
 const updated={...initial,market:{...initial.market,price:101.25,receivedAt:at,signalObservedAt:at}};
 streams[0].handlers.timeframes({data:JSON.stringify({ok:true,symbol:'XAUUSD',views:[updated]})});
 assert.equal(charts.at(-1).price,101.25,'Pine updates the chart immediately');
 assert.equal(cards[0].price.textContent,'100.01','Pine stream does not change the dashboard snapshot');
 streams[0].onerror();
 assert.equal(charts.at(-1).price,101.25,'SSE reconnect keeps the last chart quote');
 await new Promise(setImmediate);
 assert.equal(chartPolls,1,'HTTP fallback on SSE disconnect');
 assert.equal(charts.at(-1).price,102,'fallback updates chart without dashboard refresh');
 await timers.shift()();
 assert.equal(cards[0].price.textContent,'100.25','dashboard refresh updates the snapshot');
 await timers.shift()();
 assert.equal(cards[0].quoteStatus.textContent,'HARGA TERAKHIR');
 assert.equal(cards[0].price.textContent,'100.25');
 assert.notEqual(cards[0].entry.textContent,'—','plan remains visible when a poll fails');
 assert.equal(cards[0].nextAction.textContent,'Setup BUY · pelan Pine');
 assert.match(cards[0].nextDetail.textContent,/Setup BUY terakhir/);
 assert.match(cards[0].nextSuggestion.textContent,/Tunggu SOLID BUY aktif dan SOP lulus/);
 assert.equal(cards[0].nextEntryLabel.textContent,'Paras entry terakhir');
 assert.equal(cards[0].nextEntryBox.hidden,false);
 assert.equal(cards[0].nextMetrics.hidden,false);
 assert.equal(cards[0].nextStop.textContent,'99.00');
 assert.equal(cards[0].nextTarget.textContent,'101.00');
 await timers.shift()();
 assert.equal(cards[0].price.textContent,'100.25','empty response keeps the last snapshot');
 assert.notEqual(cards[0].entry.textContent,'—');
 assert.match(cards[0].source.textContent,/\ds lalu/);
 const priorStream=streams[0],priorCount=streams.length;
 windowEvents.pagehide({persisted:true});
 assert.notEqual(priorStream.closed,true,'BFCache suspension does not permanently stop the chart');
 windowEvents.pageshow({persisted:true});
 assert.equal(priorStream.closed,true,'restored page retires its old chart transport');
 assert.equal(streams.length,priorCount+1,'restored page reconnects chart stream');
 const resumed=streams.at(-1),resumedAt=Date.now()+100;
 resumed.handlers.timeframes({data:JSON.stringify({ok:true,symbol:'XAUUSD',views:[{...updated,market:{...updated.market,price:103,signalObservedAt:resumedAt,receivedAt:resumedAt}}]})});
 assert.equal(charts.at(-1).price,103,'the same dashboard updates after BFCache restore');
 document.visibilityState='hidden';documentEvents.visibilitychange();
 assert.equal(resumed.closed,undefined,'hidden tab does not repeatedly reconnect');
 document.visibilityState='visible';documentEvents.visibilitychange();
 assert.equal(resumed.closed,true,'visible tab reconnects the chart');

});
