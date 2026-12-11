const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {translate}=require('../zencore-language');
test('English client labels and dynamic risk guidance are translated without changing trading data',()=>{
 for(const [ms,en] of [
 ['Kekuatan setup','Setup strength'],['Perkara penting trader kena alert','Important trader alerts'],
 ['Sokongan SELL','SELL support'],['WaveTrend melawan BUY; awas libas.','WaveTrend opposes BUY; whipsaw risk.'],
 ['Setup BUY · pelan Pine','BUY setup · Pine plan'],
 ['Signal lama sudah tamat. SOLID/SOP belum sahkan entry.','The previous signal has ended. SOLID/SOP has not confirmed entry.'],
 ['Bacaan terakhir · belum sah untuk entry baharu.','Last reading · not valid for a new entry.'],
 ['Harga sudah sampai TP1; jangan kejar.','Price has reached TP1; do not chase.'],
 ['TAIP TUTUP SEMUA','TYPE TUTUP SEMUA'],
 ['AKTIFKAN DEMO','AKTIFKAN DEMO'],['TUTUP SEMUA','TUTUP SEMUA'],['CONNECT MT5 DEMO','CONNECT MT5 DEMO'],
 ['BUY','BUY'],['SELL','SELL'],['3750.21','3750.21'],['XAUUSD','XAUUSD']
 ])assert.equal(translate(ms),en,ms);
});
test('language selector is loaded on all eight client pages and its server routes are public assets',()=>{
 for(const n of ['home','precision-entry','results','auto-trade','account','login','register','onboarding']){
 const html=fs.readFileSync(require.resolve('../'+n+'.html'),'utf8');
 assert.match(html,/zencore-language\.js/);
 assert.match(html,/zencore-language\.css/);
 }
 const server=fs.readFileSync(require.resolve('../server-analysis'),'utf8');
 assert.match(server,/'\/zencore-language.js','\/zencore-language.css'/);
});

test('language switch preserves input values, restores Malay and translates later updates',()=>{
 const {mount}=require('../zencore-language');
 class Element{
  constructor(tag){this.tagName=tag;this.nodeType=1;this.childNodes=[];this.attributes={};this.events={};this.classList={add:()=>{}};this.value='';}
  append(...nodes){for(const n of nodes){n.parentElement=this;this.childNodes.push(n);}}
  prepend(n){n.parentElement=this;this.childNodes.unshift(n);}
  closest(selector){if(this.attributes['data-i18n-ignore']!==undefined)return this;return this.parentElement?.closest(selector)||null;}
  setAttribute(k,v){this.attributes[k]=v;}getAttribute(k){return this.attributes[k];}hasAttribute(k){return k in this.attributes;}
  addEventListener(k,fn){this.events[k]=fn;}
  set textContent(v){this.childNodes=[];this.append({nodeType:3,nodeValue:v});}
  get textContent(){return this.childNodes.map(n=>n.nodeType===3?n.nodeValue:n.textContent).join('');}
 }
 const body=new Element('body'),nav=new Element('aside'),h=new Element('h1'),risk=new Element('p'),input=new Element('input');
 h.textContent='Kekuatan setup';risk.textContent='Harga sudah lepas SL pelan.';input.value='TUTUP SEMUA';input.setAttribute('placeholder','TUTUP SEMUA');body.append(nav,h,risk,input);
 const doc={body,documentElement:{},querySelector:s=>s==='.zc-workspace-nav'?nav:null,createElement:tag=>new Element(tag)};
 let preference=null,observeCallback;const win={document:doc,localStorage:{getItem:()=>preference,setItem:(_,v)=>{preference=v;}},MutationObserver:class{constructor(cb){observeCallback=cb;}observe(){}},addEventListener(){}};
 win.self=win;win.top=win;mount(win);
 const select=nav.childNodes[0].childNodes[1];select.value='en';select.events.change();
 assert.equal(h.textContent,'Setup strength');assert.equal(risk.textContent,'Price has passed the planned SL.');
 assert.equal(input.value,'TUTUP SEMUA');assert.equal(input.getAttribute('placeholder'),'TUTUP SEMUA');assert.equal(preference,'en');
 risk.textContent='Signal lama sudah tamat.';observeCallback([{type:'childList',addedNodes:risk.childNodes}]);
 assert.equal(risk.textContent,'The previous signal has ended.');
 select.value='ms';select.events.change();assert.equal(h.textContent,'Kekuatan setup');assert.equal(risk.textContent,'Signal lama sudah tamat.');assert.equal(preference,'ms');
});
