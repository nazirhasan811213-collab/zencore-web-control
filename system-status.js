(() => {
 'use strict';
 const $ = id => document.getElementById(id);
 const states = ['OK', 'WARNING', 'ERROR', 'UNKNOWN', 'UNCONFIGURED'];
 const labels = {OK:'SIHAT', WARNING:'PERHATIAN', ERROR:'GANGGUAN', UNKNOWN:'BELUM DISAHKAN', UNCONFIGURED:'TIDAK DIGUNAKAN'};
 const nodes = {
  source:{title:'TradingView', summary:'Penerimaan feed Pine disemak melalui saluran webhook ZenCore.', checks:[]},
  webhook:{title:'Webhook', summary:'Semak pengesahan saluran, jumlah permintaan ditolak dan replay yang disekat.', checks:['webhook']},
  brain:{title:'ZenCore Brain', summary:'Ringkasan operasi API, pangkalan data, jadual analisis dan rekod signal.', checks:['web','database','guide','records']},
  charts:{title:'Dashboard', summary:'Semak kesegaran carta bagi pair dan timeframe yang dipilih.', checks:[]},
  mt5:{title:'MT5', summary:'Semak dispatcher, queue arahan dan sambungan Connector / EA / MT5.', checks:['dispatcher','orders','clients']},
  telegram:{title:'Telegram', summary:'Semak servis Telegram Signal dan notifikasi posisi MT5.', checks:['telegram','positionTelegram']}
 };
 const buttons = [...document.querySelectorAll('[data-node]')];
 const tracks = [...document.querySelectorAll('[data-link]')];
 const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const status = s => states.includes(s) ? s : 'UNKNOWN';
 const badge = s => '<span class="ss-badge '+status(s)+'">'+labels[status(s)]+'</span>';
 const date = v => Number.isFinite(v) && v > 0 ? new Date(v).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur',hour12:false})+' MYT' : 'Belum ada';
 const stat = (label,value,s='') => '<div class="ss-stat '+s+'"><b>'+esc(value)+'</b><small>'+esc(label)+'</small></div>';

 let data = null, received = 0, busy = false, timer = null, failed = false, controller = null;
 let selected = 'brain', paused = false, wasStale = null, suspended = false;
 const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
 const stale = () => failed || !data || performance.now()-received > Math.max(15000,interval()*3);
 const interval = () => Number.isFinite(data?.pollIntervalMs) && data.pollIntervalMs > 0 ? data.pollIntervalMs : 5000;
 const age = ms => Number.isFinite(ms) ? Math.floor(Math.max(0,ms+performance.now()-received)/1000)+'s lalu' : 'Belum ada';
 const scope = ({pair,timeframe}) => ($('pairFilter').value === 'all' || pair === $('pairFilter').value) &&
   ($('tfFilter').value === 'all' || String(timeframe) === $('tfFilter').value);
 function setText(e,text){
  if(e.textContent !== text) e.textContent=text;
 }
 function weakest(items){
  if(!items.length) return 'UNKNOWN';
  for(const level of ['ERROR','WARNING','UNKNOWN','UNCONFIGURED']){
   if(items.some(item => status(item.status) === level)) return level;
  }
  return 'OK';
 }
 function filtered(){
  return {lanes:(data?.lanes||[]).filter(scope),charts:(data?.charts||[]).filter(scope)};
 }
 function renderFlow(old,lanes,charts){
  const component = id => data?.components.find(c=>c.id===id) || {label:id,status:'UNKNOWN',detail:'Semakan belum tersedia.'};
  const freshLanes = lanes.filter(l=>l.status==='OK').length;
  const freshCharts = charts.filter(c=>c.status==='OK').length;
  const route = {
   source:weakest(lanes), webhook:component('webhook').status,
   brain:weakest(nodes.brain.checks.map(component)), charts:weakest(charts),
   mt5:component('dispatcher').status==='UNCONFIGURED'?'UNCONFIGURED':weakest(nodes.mt5.checks.map(component)),
   telegram:component('telegram').status
  };
  for(const button of buttons){
   const id=button.dataset.node;
   const state=old?'UNKNOWN':status(route[id]);
   button.dataset.state=state;
   button.setAttribute('aria-pressed',String(id===selected));
   setText(button.querySelector('.ss-node-status'),labels[state]);
  }
  const isOk=id=>!old&&route[id]==='OK';
  const livePath = target => {
   const from=target==='source'?null:target==='webhook'?'source':'brain';
   return isOk(target)&&(!from||isOk(from));
  };
  for(const track of tracks){
   track.dataset.active=String(livePath(track.dataset.link));
  }
  $('flow').dataset.ingress=String(livePath('source')&&isOk('webhook'));
  $('flow').dataset.processing=String(isOk('webhook')&&isOk('brain'));
  $('flow').dataset.outputs=String(['charts','mt5','telegram'].some(livePath));
  setText($('sourceMeta'),old||!lanes.length?'Feed Pine':freshLanes+'/'+lanes.length+' saluran segar');
  setText($('gatewayMeta'),old?'Pengesahan feed':String(data.webhook.mode||'Belum disahkan').toUpperCase());
  setText($('brainMeta'),old?'Menunggu status':labels[status(route.brain)]);
  const node=nodes[selected];
  setText($('nodeTitle'),node.title);
  setText($('nodeSummary'),node.summary);
  const state=old?'UNKNOWN':status(route[selected]);
  $('nodeBadge').className='ss-badge '+state;
  setText($('nodeBadge'),labels[state]);
  let checks=node.checks.map(component);
  if(selected==='source') checks=[{label:'Saluran segar',status:route.source,detail:freshLanes+'/'+lanes.length+' dalam pilihan ini'}];
  if(selected==='charts') checks=[{label:'Carta segar',status:route.charts,detail:freshCharts+'/'+charts.length+' dalam pilihan ini'}];
  $('nodeChecks').innerHTML=checks.map(check=>'<li><b>'+esc(check.label)+'</b>'+badge(old?'UNKNOWN':check.status)+'<p>'+esc(old?(failed?'Sambungan snapshot terganggu.':'Menunggu snapshot server.'):check.detail)+'</p></li>').join('');
 }
 function render(){
  const old=stale(), overall=old?'UNKNOWN':status(data.overall);
  wasStale=old;
  $('connection').className='ss-badge '+overall;
  setText($('connection'),old?'DATA BELUM DISAHKAN':overall==='OK'?'LIVE · SISTEM SIHAT':overall==='ERROR'?'LIVE · ADA GANGGUAN':'LIVE · PERLU PERHATIAN');
  setText($('healthTitle'),old?'Status semasa belum dapat disahkan':overall==='OK'?'Semua komponen yang dipantau sihat':overall==='ERROR'?'Gangguan sistem dikesan':'Semak komponen yang perlukan perhatian');
  setText($('updated'),old?(data?'Snapshot terakhir '+date(data.observedAt)+' · menunggu kemas kini.':'Menunggu snapshot server.'):'Snapshot '+date(data.observedAt));
  setText($('deepTime'),'Semakan database & queue · '+(old?'Belum disahkan':date(data.deepObservedAt)));
  setText($('rateLive'),Math.round(interval()/1000)+'s');
  setText($('rateDeep'),Math.round((data?.deepIntervalMs||30000)/1000)+'s');
  const totals=data?.totals||{};
  $('stats').innerHTML=states.map(s=>stat(labels[s],old?'—':totals[s]??0,s)).join('');
  const {lanes,charts}=filtered();
  renderFlow(old,lanes,charts);
  const mode=String(data?.webhook?.mode||'');
  $('webhookMode').className='ss-badge '+(old?'UNKNOWN':mode==='strict'?'OK':'WARNING');
  setText($('webhookMode'),old?'BELUM DISAHKAN':mode.toUpperCase()+' · '+data.webhook.verifiedFresh+'/'+data.webhook.expectedLanes);
  $('lanes').innerHTML=lanes.map((l,i)=>'<article class="ss-lane"><b>'+esc(l.pair)+' · TF'+esc(l.timeframe)+'</b><small>'+esc(l.channel)+'</small>'+badge(old?'UNKNOWN':l.status)+'<small data-age="lane" data-index="'+i+'">'+esc(old?'Belum disahkan':age(l.ageMs))+'</small></article>').join('')||'<p>'+(data?'Tiada saluran untuk pilihan ini.':'Menunggu saluran…')+'</p>';
  $('charts').innerHTML=charts.map((c,i)=>'<article class="ss-chart"><b>'+esc(c.pair)+' · TF'+esc(c.timeframe)+'</b>'+badge(old?'UNKNOWN':c.status)+'<small data-age="chart" data-index="'+i+'">Feed '+esc(old?'—':age(c.ageMs))+' · '+esc(old?'—':c.count)+' candle</small></article>').join('')||'<p>'+(data?'Tiada carta untuk pilihan ini.':'Menunggu carta…')+'</p>';
  $('clients').innerHTML=[['Semua client','total'],['Dipautkan','linked'],['Online','online'],['Ready','ready'],['Perlu perhatian','attention']].map(([l,k])=>stat(l,old||!data.summary?'—':data.summary[k])).join('');
  const filter=$('filter').value,groups=new Map();
  for(const c of data?.components||[]){
   const state=old?'UNKNOWN':status(c.status);
   if(filter==='attention'&&!['WARNING','ERROR','UNKNOWN'].includes(state)||filter==='OK'&&state!=='OK')continue;
   if(!groups.has(c.group))groups.set(c.group,[]);
   groups.get(c.group).push({...c,status:state});
  }
  $('components').innerHTML=[...groups].map(([group,cs])=>'<h3 class="ss-group">'+esc(group)+'</h3><div class="ss-grid">'+cs.map(c=>'<article class="ss-card"><h3>'+esc(c.label)+'</h3>'+badge(c.status)+'<p>'+esc(old?'Status belum disahkan.':c.detail)+'</p><small>'+esc(old?'—':date(c.observedAt))+'</small></article>').join('')+'</div>').join('')||'<p>Tiada data mengikut penapis.</p>';
 }
 async function refresh(){
  if(busy||document.hidden||suspended)return;
  busy=true;
  $('refresh').disabled=true;
  controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  try {
   const r=await fetch('/api/admin/system-status',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
   if(r.status===401){location.assign('/login');return;}
   if(r.status===403){location.assign('/app');return;}
   if(!r.ok)throw Error('STATUS_UNAVAILABLE');
   const v=await r.json();
   if(!v.ok||!Number.isFinite(v.observedAt)||v.observedAt>Date.now()+30000||!Array.isArray(v.components)||!Array.isArray(v.lanes)||!Array.isArray(v.charts)||!v.webhook)throw Error('STATUS_INVALID');
   data=v;
   received=performance.now();
   failed=false;
  } catch {
   if(!suspended) failed=true;
  } finally {
   clearTimeout(timeout);
   busy=false;
   $('refresh').disabled=false;
   clearTimeout(timer);
   if(!suspended){render();timer=setTimeout(refresh,interval());}
  }
 }
 function updateMotion(){
  const reduced=motionPreference.matches;
  $('flow').dataset.motion=paused||reduced?'paused':'running';
  $('motion').disabled=reduced;
  $('motion').setAttribute('aria-pressed',String(paused||reduced));
  setText($('motion'),reduced?'Gerakan dimatikan oleh peranti':paused?'Sambung gerakan':'Jeda gerakan');
 }
 for(const button of buttons)button.addEventListener('click',()=>{
  selected=button.dataset.node;
  const {lanes,charts}=filtered();
  renderFlow(stale(),lanes,charts);
 });
 $('refresh').onclick=refresh;
 for(const id of ['filter','pairFilter','tfFilter'])$(id).onchange=render;
 $('motion').onclick=()=>{paused=!paused;updateMotion();};
 motionPreference.addEventListener('change',updateMotion);
 setInterval(()=>{
  if(document.hidden||suspended)return;
  const old=stale();
  if(old!==wasStale){render();return;}
  if(old)return;
  const {lanes,charts}=filtered();
  for(const item of document.querySelectorAll('[data-age]')){
   const i=Number(item.dataset.index);
   if(item.dataset.age==='lane'&&lanes[i])setText(item,age(lanes[i].ageMs));
   if(item.dataset.age==='chart'&&charts[i])setText(item,'Feed '+age(charts[i].ageMs)+' · '+charts[i].count+' candle');
  }
 },1000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();refresh();}});
 window.addEventListener('pagehide',()=>{suspended=true;clearTimeout(timer);controller?.abort();});
 window.addEventListener('pageshow',event=>{if(event.persisted){suspended=false;render();refresh();}});
 updateMotion();
 render();
 refresh();
})();
