'use strict';
const {systemRole}=require('./system-owner');
const LIVE_MS=5000, DEEP_MS=30000, STALE_MS=75000;
const STATES=new Set(['OK','WARNING','ERROR','UNKNOWN','UNCONFIGURED']);
const finite=v=>Number.isFinite(v)&&v>0?v:null;
const age=(at,now)=>finite(at)&&at<=now+5000?Math.max(0,now-at):null;
const count=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
const fmtAge=(at,now)=>age(at,now)===null?'Belum ada':Math.floor(age(at,now)/1000)+'s lalu';
function createSystemStatus({monitor,webhook,relay,auth,trading,history,chartBroker,services=()=>({}),now=Date.now}){
 let cached=null,inFlight=null,lastAttempt=null;
 async function deep(user){
  const t=now();
  if(inFlight)return inFlight;
  if(lastAttempt!==null&&t-lastAttempt<DEEP_MS)return cached;
  lastAttempt=t;
  inFlight=Promise.resolve().then(()=>monitor.snapshot(user)).then(v=>{cached=v;return v;}).catch(()=>{cached=null;return null;}).finally(()=>{inFlight=null;});
  return inFlight;
 }
 async function snapshot(user){
  if(!systemRole(user))throw Object.assign(new Error('FORBIDDEN'),{status:403,code:'FORBIDDEN'});
  const d=await deep(user),at=now(),components=[];
  const add=(id,label,status,detail,observedAt=at,group='Platform')=>components.push({id,label,status:STATES.has(status)?status:'UNKNOWN',detail,observedAt,group});
  const deepFresh=d&&age(d.observedAt,at)!==null&&age(d.observedAt,at)<=STALE_MS;
  const fromDeep=(id,label,group)=>{const c=deepFresh&&d.components.find(c=>c.id===id);add(id,label,c?c.status:'UNKNOWN',c?c.detail:'Semakan belum tersedia / data lapuk',c?d.observedAt:null,group);};
  add('web','Web / API ZenCore','OK','Server merespons • uptime '+Math.floor(process.uptime())+'s');
  add('auth','Login & akses',auth.ready?'OK':'ERROR',auth.ready?'Pengesahan sesi tersedia':'Servis login belum tersedia');
  fromDeep('database','PostgreSQL','Platform');
  const w=webhook.status(),lanes=w.lanes.map(l=>({pair:l.pair,timeframe:l.timeframe,channel:l.channel,lastVerifiedAt:finite(l.lastVerifiedAt),lastLegacyAt:finite(l.lastLegacyAt),ageMs:age(l.lastVerifiedAt,at),status:l.verifiedFresh?'OK':l.lastVerifiedAt?'WARNING':'UNKNOWN'}));
  add('webhook','Webhook Security',w.enforced&&w.verifiedFresh===w.expectedLanes?'OK':w.enforced?'WARNING':'ERROR',(w.enforced?'STRICT':'Bukan strict')+' • '+w.verifiedFresh+'/'+w.expectedLanes+' saluran sah • '+count(w.rejected)+' ditolak • '+count(w.duplicates)+' replay disekat',at,'Market data');
  const charts=[];
  for(const pair of ['XAUUSD','BTCUSD'])for(const tf of ['1','3']){
    let last=null,n=0;
    try{const rows=history.snapshot(tf,at,pair).candles;n=rows.length;last=rows.reduce((max,row)=>Math.max(max,finite(row.observedAt)||0),0)||null;}catch{}
    const ms=age(last,at),status=ms===null?'UNKNOWN':ms>90000?'ERROR':ms>60000?'WARNING':'OK';
    charts.push({pair,timeframe:tf,count:n,lastAt:last,ageMs:ms,status});
  }
  add('charts','Chart Pine TF1 / TF3',charts.some(c=>c.status==='ERROR')?'ERROR':charts.every(c=>c.status==='OK')?'OK':'WARNING',charts.filter(c=>c.status==='OK').length+'/4 chart segar (≤60s)',at,'Market data');
  if(chartBroker){
    const configured=chartBroker.enabled();
    for(const pair of ['XAUUSD','BTCUSD']){
      const tick=configured?chartBroker.snapshot(pair,at):null;
      const detail=!configured?'Publisher MT5 belum dikonfigurasi':tick?
       'Tick MT5 '+fmtAge(tick.at,at)+' · Broker ke server '+Math.max(0,tick.receivedAt-tick.at)+' ms':
       'Menunggu tick MT5 yang segar; carta menggunakan Pine';
      add('chart-mt5-'+pair,'MT5 chart feed · '+pair,!configured?'UNCONFIGURED':tick?'OK':'WARNING',detail,tick?.receivedAt??null,'Market data');
    }
  }
  const r=relay.status(),active=r.sending||r.receiving,relayAt=Math.max(r.lastDeliveredAt||0,r.lastAppliedAt||0)||null;
  add('relay','Feed relay',!active?'UNCONFIGURED':r.lastError?'WARNING':age(relayAt,at)===null?'UNKNOWN':age(relayAt,at)>240000?'WARNING':'OK',!active?'Relay tidak digunakan':('Hantar '+count(r.delivered)+' • Terima '+count(r.applied)+' • Gagal '+count(r.failed)+' • '+fmtAge(relayAt,at)),at,'Market data');
  const dispatchAt=finite(trading.dispatchLastSuccessAt),dispatchAge=age(dispatchAt,at);
  add('dispatcher','Auto Trade dispatcher',!trading.enabled?'UNCONFIGURED':!trading.ready?'ERROR':dispatchAge===null?'UNKNOWN':dispatchAge>30000?'ERROR':trading.dispatchError?'WARNING':'OK',!trading.enabled?'Auto Trade tidak diaktifkan':'Dispatcher '+fmtAge(dispatchAt,at),at,'Execution');
  fromDeep('orders','Queue arahan MT5','Execution');
  fromDeep('clients','Connector / EA / MT5','Execution');
  fromDeep('workers','Hosted worker / VPS','Execution');
  fromDeep('telegram','Telegram Signal','Telegram');
  const s=services();
  function heartbeat(id,label,service,last,group,limit=90000,err=false){
    const a=age(last,at);
    add(id,label,!service?'UNCONFIGURED':err?'WARNING':a===null?'UNKNOWN':a>limit?'WARNING':'OK',!service?'Servis belum tersedia / tidak digunakan':(err?'Ralat semakan terakhir • ':'Semakan terakhir • ')+fmtAge(last,at),at,group);
  }
  heartbeat('guide','Scheduler analisis TF1 / TF3',s.guideEnabled,s.guideLastAt,'Telegram',60000,s.guideError);
  heartbeat('positionTelegram','Telegram posisi MT5',s.positionEnabled,s.positionLastAt,'Telegram',120000);
  heartbeat('adminTelegram','Mesej Telegram admin',s.adminTelegramEnabled,s.adminTelegramLastAt,'Telegram',120000);
  heartbeat('records','Rekod signal semasa',s.recordsEnabled,s.recordsLastAt,'Data & rekod',90000,s.recordsError);
  heartbeat('outcomes','Rekod keputusan signal',s.outcomesEnabled,s.outcomesLastAt,'Data & rekod',90000,s.outcomesError);
  add('handover','Pengurusan akaun / serahan',s.handoverEnabled?'OK':'UNCONFIGURED',s.handoverEnabled?'Modul serahan tersedia (status modul)':'Modul serahan belum tersedia',at,'Platform');
  const totals=Object.fromEntries([...STATES].map(k=>[k,components.filter(c=>c.status===k).length]));
  const overall=totals.ERROR?'ERROR':totals.WARNING||totals.UNKNOWN?'WARNING':'OK';
  return {ok:true,observedAt:at,pollIntervalMs:LIVE_MS,deepIntervalMs:DEEP_MS,deepObservedAt:deepFresh?d.observedAt:null,overall,totals,components,lanes,charts,summary:deepFresh&&d.clientsAvailable?Object.fromEntries(['total','linked','online','ready','attention'].map(k=>[k,count(d.summary?.[k])])):null,webhook:{mode:w.mode,verifiedFresh:w.verifiedFresh,expectedLanes:w.expectedLanes,rejected:count(w.rejected),duplicates:count(w.duplicates)}};
 }
 return {snapshot};
}
module.exports={createSystemStatus,LIVE_MS,DEEP_MS,STALE_MS};
