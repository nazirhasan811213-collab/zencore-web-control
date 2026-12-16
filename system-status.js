(()=>{'use strict';
 const $=id=>document.getElementById(id),states=['OK','WARNING','ERROR','UNKNOWN','UNCONFIGURED'],labels={OK:'SIHAT',WARNING:'PERHATIAN',ERROR:'GANGGUAN',UNKNOWN:'BELUM DISAHKAN',UNCONFIGURED:'TIDAK DIGUNAKAN'};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const badge=s=>'<span class="ss-badge '+(states.includes(s)?s:'UNKNOWN')+'">'+esc(labels[s]||labels.UNKNOWN)+'</span>';
 const date=v=>v?new Date(v).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur',hour12:false})+' MYT':'Belum ada';
 let data=null,received=0,busy=false,timer=null,failed=true,controller=null;
 const stale=()=>failed||!data||performance.now()-received>15000;
 const currentAge=(ms)=>ms==null?'Belum ada':Math.floor((ms+Math.max(0,performance.now()-received))/1000)+'s lalu';
 const stat=(label,value,status='')=>'<div class="ss-stat '+status+'"><b>'+esc(value)+'</b><small>'+esc(label)+'</small></div>';
 function render(){
  const old=stale(),overall=old?'UNKNOWN':data.overall;
  $('connection').className='ss-badge '+overall;$('connection').textContent=old?'DATA BELUM DISAHKAN':overall==='OK'?'LIVE • SISTEM SIHAT':overall==='ERROR'?'LIVE • ADA GANGGUAN':'LIVE • PERLU PERHATIAN';
  $('healthTitle').textContent=old?'Status semasa belum dapat disahkan':overall==='OK'?'Semua komponen yang dipantau sihat':overall==='ERROR'?'Gangguan sistem dikesan':'Semak komponen yang perlukan perhatian';
  $('updated').textContent=old?'Menunggu data baharu. Status lama tidak dianggap live.':'Snapshot '+date(data.observedAt)+' • auto refresh 5 saat';
  $('deepTime').textContent='Semakan database & queue: '+(old?'Belum disahkan':date(data.deepObservedAt));
  const totals=data?.totals||{};
  $('stats').innerHTML=states.map(s=>stat(labels[s],old?'—':totals[s]??0,s)).join('');
  const find=id=>data?.components?.find(c=>c.id===id);
  $('flow').innerHTML=[['TradingView','webhook'],['ZenCore API','web'],['MT5 Execution','dispatcher'],['Telegram Signal','telegram']].map(([name,id])=>'<article class="ss-step"><b>'+name+'</b>'+badge(old?'UNKNOWN':find(id)?.status)+'</article>').join('');
  $('webhookMode').className='ss-badge '+(old?'UNKNOWN':data.webhook.mode==='strict'?'OK':'WARNING');$('webhookMode').textContent=old?'UNKNOWN':data.webhook.mode.toUpperCase()+' • '+data.webhook.verifiedFresh+'/'+data.webhook.expectedLanes;
  $('lanes').innerHTML=(data?.lanes||[]).map(l=>'<article class="ss-lane"><b>'+esc(l.pair)+' · TF'+esc(l.timeframe)+'</b><small>'+esc(l.channel)+'</small>'+badge(old?'UNKNOWN':l.status)+'<small>'+esc(old?'Belum disahkan':currentAge(l.ageMs))+'</small></article>').join('')||'<p>Menunggu saluran…</p>';
  $('charts').innerHTML=(data?.charts||[]).map(c=>'<article class="ss-chart"><b>'+esc(c.pair)+' · TF'+esc(c.timeframe)+'</b>'+badge(old?'UNKNOWN':c.status)+'<small>Feed '+esc(old?'—':currentAge(c.ageMs))+' • '+esc(old?'—':c.count)+' candle</small></article>').join('')||'<p>Menunggu carta…</p>';
  $('clients').innerHTML=[['Semua client','total'],['Dipautkan','linked'],['Online','online'],['Ready','ready'],['Perlu perhatian','attention']].map(([l,k])=>stat(l,old||!data.summary?'—':data.summary[k])).join('');
  const filter=$('filter').value,groups=new Map();
  for(const c of data?.components||[]){const status=old?'UNKNOWN':c.status;if(filter==='attention'&&!['WARNING','ERROR','UNKNOWN'].includes(status)||filter==='OK'&&status!=='OK')continue;if(!groups.has(c.group))groups.set(c.group,[]);groups.get(c.group).push({...c,status});}
  $('components').innerHTML=[...groups].map(([group,cs])=>'<h3 class="ss-group">'+esc(group)+'</h3><div class="ss-grid">'+cs.map(c=>'<article class="ss-card"><h3>'+esc(c.label)+'</h3>'+badge(c.status)+'<p>'+esc(old?'Status belum disahkan.':c.detail)+'</p><small>'+esc(old?'—':date(c.observedAt))+'</small></article>').join('')+'</div>').join('')||'<p>Tiada data mengikut penapis.</p>';
 }
 async function refresh(){
  if(busy||document.hidden)return;busy=true;$('refresh').disabled=true;controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),12000);
  try{const r=await fetch('/api/admin/system-status',{credentials:'same-origin',cache:'no-store',signal:controller.signal});if(r.status===401){location.assign('/login');return;}if(r.status===403){location.assign('/app');return;}if(!r.ok)throw Error('STATUS_UNAVAILABLE');const v=await r.json();if(!v.ok||!Number.isFinite(v.observedAt)||!Array.isArray(v.components)||!Array.isArray(v.lanes)||!Array.isArray(v.charts)||!v.webhook)throw Error('STATUS_INVALID');data=v;received=performance.now();failed=false;}catch{failed=true;}finally{clearTimeout(timeout);busy=false;$('refresh').disabled=false;render();clearTimeout(timer);timer=setTimeout(refresh,5000);}
 }
 $('refresh').onclick=refresh;$('filter').onchange=render;
 const ticker=setInterval(()=>{if(!document.hidden)render();},1000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 window.addEventListener('pagehide',()=>{clearTimeout(timer);clearInterval(ticker);controller?.abort();});
 render();refresh();
})();
