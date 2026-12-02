const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const test=require('node:test');
const dir=__dirname+'/../',read=file=>fs.readFileSync(dir+file,'utf8');
test('the dashboard starts polling and renders XAUUSD on the real page template',async()=>{
 const noop=()=>{},ctx=new Proxy({measureText:()=>({width:75}),createLinearGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]??noop});
 const make=()=>({dataset:{},style:{setProperty:noop},attributes:{},handlers:{},parentElement:{},classList:{toggle:noop,add:noop,remove:noop},append:noop,replaceChildren:noop,setAttribute(k,v){this.attributes[k]=v},getAttribute(k){return this.attributes[k]},addEventListener(k,v){this.handlers[k]=v},getContext:()=>ctx,getBoundingClientRect:()=>({width:940,height:470,top:0,left:0}),querySelectorAll:()=>[],querySelector:()=>null,elements:{},close:noop});
 const html=read('home.html');
 const ids=Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(([,id])=>[id,make()]));
 ids.chartPair.value='XAUUSD';
 const cards=[];
 ids.pairCardTemplate.content={firstElementChild:{cloneNode:()=>{
   const fields=Object.fromEntries([...html.matchAll(/data-field="([^"]+)"/g)].map(([,id])=>[id,{...make(),dataset:{field:id}}]));
   fields.timeframe.value='1';
   const selectors=Object.fromEntries(['world','motion','readout','state','danger','target'].map(k=>['[data-scene-'+k+']',make()]));
   const scene={...make(),querySelector:s=>selectors[s],querySelectorAll:()=>[]};
   cards.push(fields);
   return {...make(),querySelector:()=>scene,querySelectorAll:s=>s==='[data-field]'?Object.values(fields):[]};
 }}};
 const m=require(dir+'test/fixtures/current-market').readyMarket();
 const response=require(dir+'trading-cockpit-model').cockpit([m]);
 const document={getElementById:id=>ids[id]??null,querySelector:()=>null,querySelectorAll:()=>[],createElement:make,dispatchEvent:noop};
 let scheduled=0,polls=0;
 const fetch=async path=>({ok:true,json:async()=>{
  if(path.includes('/api/trading-cockpit')){polls++;return response;}
  if(path.includes('/api/analysis/chart'))return {ok:true,timeframe:'1',symbol:'XAUUSD',candles:[]};
  return {};
 }});
 const state={document,fetch,addEventListener:noop,CustomEvent:class{},AbortSignal,console,location:{replace:noop},setInterval:noop,clearInterval:noop,setTimeout(f,ms){if(ms===2e3&&scheduled++<1)queueMicrotask(f);}};state.window=state;
 vm.createContext(state);
 for(const file of ['dashboard-live-core.js','indicator-chart-core.js','indicator-chart.js','trading-cockpit.js'])
  vm.runInContext(read(file),state,{filename:file});
 await new Promise(setImmediate);
 assert.equal(polls,2);
 assert.equal(cards[0].price.textContent,'100.01');
 assert.equal(cards[0].quoteStatus.textContent,'FEED LIVE');
});
