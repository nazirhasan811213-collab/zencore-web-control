'use strict';
const Core=require('./indicator-chart-core');
// A bounded, read-only projection of accepted Pine feed candles. Never writes
// to a market object, a user setting, a trade decision or an execution queue.
const historyKey=(tf,symbol)=>symbol==='XAUUSD'?tf:symbol+'|'+tf;
class ChartHistory {
 constructor(){this.rows=new Map();this.dirty=new Map();this.plans=new Map();this.dirtyPlans=new Map();this.pool=null;this.flushing=false;}
 async init(pool,now=Date.now()){
  this.pool=pool;if(!pool)return;
  await pool.query("CREATE TABLE IF NOT EXISTS zencore_guide_candles(tf TEXT NOT NULL, bar_time BIGINT NOT NULL, data JSONB NOT NULL, PRIMARY KEY(tf,bar_time))");
  await pool.query("CREATE TABLE IF NOT EXISTS zencore_chart_last_plan (tf TEXT PRIMARY KEY, data JSONB NOT NULL)");
  const lastPlans=await pool.query("SELECT tf,data FROM zencore_chart_last_plan");
  for(const {tf,data} of lastPlans.rows){if(tf&&data?.stateAt>0)this.plans.set(tf,data);}
  const saved=await pool.query("SELECT data FROM zencore_guide_candles WHERE bar_time >= $1 ORDER BY bar_time",[now-Core.MAX_AGE]);
  for(const {data} of saved.rows){if(!data||!['1','3','15'].includes(data.timeframe)||data.confirmed!==true)continue;const key=historyKey(data.timeframe,data.symbol||'XAUUSD');this.rows.set(key,Core.merge(this.rows.get(key),data,data.timeframe,now));}
  // Backfill from genuine stored ChartSync snapshots, including when the latest NONE cleared its chart.
  for(const [key,points] of this.rows){
   let state=null;
   for(const point of [...points].sort((a,b)=>(a.overlayObservedAt??0)-(b.overlayObservedAt??0)))state=Core.rememberPlan(state,point,now);
   const savedState=this.plans.get(key),merged=Core.mergePlanState(savedState,state);
   if(merged&&merged!==savedState){this.plans.set(key,merged);this.dirtyPlans.set(key,merged);}
  }
  if(!this.timer){this.timer=setInterval(()=>this.flush().catch(()=>console.error('Guide candle persistence unavailable')),15000);this.timer.unref?.();}
 }
 async flush(now=Date.now()){
  if(!this.pool||this.flushing)return;this.flushing=true;
  const batch=[...this.dirty.entries()];try{
   if(batch.length){await this.pool.query(`INSERT INTO zencore_guide_candles(tf,bar_time,data) SELECT x.tf,x.bar_time,x.data FROM jsonb_to_recordset($1::jsonb) AS x(tf text,bar_time bigint,data jsonb) ON CONFLICT(tf,bar_time) DO UPDATE SET data=EXCLUDED.data WHERE (EXCLUDED.data->>'observedAt')::bigint >= (zencore_guide_candles.data->>'observedAt')::bigint`,[JSON.stringify(batch.map(([,data])=>({tf:historyKey(data.timeframe,data.symbol),bar_time:data.time,data})))]);for(const [key,data] of batch)if(this.dirty.get(key)===data)this.dirty.delete(key);}
   const plans=[...this.dirtyPlans.entries()];
   if(plans.length){
    await this.pool.query(`INSERT INTO zencore_chart_last_plan(tf,data) SELECT x.tf,x.data FROM jsonb_to_recordset($1::jsonb) AS x(tf text,data jsonb) ON CONFLICT(tf) DO UPDATE SET data=EXCLUDED.data WHERE (EXCLUDED.data->>'stateAt')::bigint >= (zencore_chart_last_plan.data->>'stateAt')::bigint`,[JSON.stringify(plans.map(([tf,data])=>({tf,data})))]);
    for(const [key,data] of plans)if(this.dirtyPlans.get(key)===data)this.dirtyPlans.delete(key);
   }
   await this.pool.query('DELETE FROM zencore_guide_candles WHERE bar_time < $1',[now-Core.MAX_AGE]);
  }finally{this.flushing=false;}
 }
 observe(m,now=Date.now()){
  const p=Core.point(m);if(!p)return;
  const key=historyKey(p.timeframe,p.symbol);
  const previous=this.plans.get(key),state=Core.rememberPlan(previous,p,now);
  if(state&&state!==previous){this.plans.set(key,state);if(this.pool)this.dirtyPlans.set(key,state);}
  this.rows.set(key,Core.merge(this.rows.get(key),p,p.timeframe,now));
  const retained=this.rows.get(key).find(c=>c.time===p.time);
  if(this.pool&&retained?.confirmed===true)this.dirty.set(key+'|'+p.time,retained);
  for(const [key,c] of this.dirty)if(c.time<now-Core.MAX_AGE)this.dirty.delete(key);
 }
 status(now=Date.now()){return {persistent:!!this.pool,timeframes:Object.fromEntries(['1','3','15'].map(tf=>{const rows=this.snapshot(tf,now).candles.filter(c=>c.confirmed===true);return [tf,{confirmedCandles:rows.length,lastClosedAt:rows.at(-1)?rows.at(-1).time+Number(tf)*60000:null}];}))};}
 snapshot(tf,now=Date.now(),symbol='XAUUSD'){
  tf=String(tf);const key=historyKey(tf,symbol),candles=Core.merge(this.rows.get(key),null,tf,now);
  this.rows.set(key,candles);
  return {ok:true,symbol,timeframe:tf,source:'PINE_FEED',retentionHours:5,
    historyScope:this.pool?'PERSISTED_CONFIRMED_5H':'SINCE_SERVER_START',planState:this.plans.get(key)??null,candles};
 }
}
module.exports={ChartHistory,history:new ChartHistory()};
