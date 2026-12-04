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
 const document={getElementById:id=>ids[id]??null,querySelector:()=>null,querySelectorAll:()=>[],createElement:make,dispatchEvent:noop};
 let scheduled=0,polls=0;
 const fetch=async path=>({ok:true,json:async()=>{
  if(path.includes('/api/trading-cockpit')){
   polls++;
   if(polls===2){
    assert.equal(scenes[0].scene.dataset.direction,'buy');
    assert.equal(scenes[0].selectors['[data-map-quote]'].textContent,'100.01');
    assert.equal(cards[0].nextContext.hidden,true);
    assert.equal(cards[0].outlookRange.parentElement.hidden,true);
    const now=Date.now();
    response.pairs[0].views[0].guide3={state:'BUY',from:now-1000,until:now+60000,
     reference:100,low:100.5,high:101,target:101,invalidation:99,reason:'2 candle searah.'};
   }
   return response;
  }
  if(path.includes('/api/analysis/chart'))return {ok:true,timeframe:'1',symbol:'XAUUSD',candles:[]};
  return {};
 }});
 const state={document,fetch,matchMedia:()=>({matches:true}),ResizeObserver:class{observe(){}},cancelAnimationFrame:noop,addEventListener:noop,CustomEvent:class{},AbortSignal,console,location:{replace:noop},setInterval:noop,clearInterval:noop,setTimeout(f,ms){if(ms===2e3&&scheduled++<1)queueMicrotask(f);}};state.window=state;
 vm.createContext(state);
 for(const file of ['dashboard-live-core.js','indicator-chart-core.js','indicator-chart.js','price-map-3d.js','trading-cockpit.js'])
  vm.runInContext(read(file),state,{filename:file});
 await new Promise(setImmediate);
 assert.equal(polls,2);
 assert.equal(cards[0].price.textContent,'100.01');
 assert.equal(cards[0].quoteStatus.textContent,'FEED LIVE');
 assert.equal(scenes[0].scene.dataset.direction,'buy');
 assert.equal(scenes[0].selectors['[data-map-status]'].textContent,'BUY');
 assert.equal(scenes[0].selectors['[data-map-levels]'].querySelectorAll().length,5);
 assert.equal(cards[0].nextContext.hidden,false);
});
