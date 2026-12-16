'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {AnalysisAlerts}=require('../analysis-alert-service');
const {buildGuide}=require('../telegram-trade-guide');
test('interrupted sends and expired pending are resolved without replay; fresh delivery continues',async()=>{
 const now=Date.now(),old=now-181000;
 const rows=[{id:1,status:'sending',created:old,updated:null},{id:2,status:'sending',created:old,updated:now-1000},{id:3,status:'pending',created:old},{id:4,status:'pending',created:now,event_id:4,user_id:'u'},{id:5,status:'pending',created:now,event_id:5,user_id:'u'}];
 const pool={query:async(sql,args=[])=>{
  if(sql.startsWith('UPDATE zencore_telegram_deliveries d')){
   const recover=sql.includes("d.status='sending'");
   assert.match(sql,/INTERVAL '3 minutes'/);
   const affected=rows.filter(r=>recover?r.status==='sending'&&(r.updated??r.created)<old+1000:r.status==='pending'&&r.created<old+1000);
   for(const r of affected)r.status=recover?'unknown':'skipped';
   return {rowCount:affected.length,rows:[]};
  }
  if(sql.startsWith("UPDATE zencore_telegram_deliveries SET status='sending'")){const batch=rows.filter(r=>r.status==='pending');batch.forEach(r=>r.status='sending');return {rows:batch};}
  if(sql.startsWith('SELECT status,role'))return {rows:[{status:'active',role:'admin'}]};
  if(sql.startsWith('SELECT data FROM zencore_analysis_alerts'))return {rows:[{data:{...buildGuide('1',null,[],now),symbol:args[0]===4?'XAUUSD':'BTCUSD',notificationKey:'guide'+args[0],guideValidUntil:now+60000}}]};
  if(sql.startsWith('INSERT INTO zencore_telegram_'))return {rows:[{}]};
  if(sql.startsWith('UPDATE zencore_telegram_deliveries SET status=$2')){assert.match(sql,/delivery_updated_at=NOW/);rows.find(r=>r.id===args[0]).status=args[1];return{rows:[]};}
  throw Error(sql);
 }};
 let attempts=0;const service=new AnalysisAlerts({pool,token:'fake',fetchFn:async()=>{attempts++;if(attempts===1)throw Error('timeout');return{ok:true,json:async()=>({ok:true})};}});
 service.get=async()=>({telegramEnabled:true,verified:true,telegramId:'12345678'});
 await service.deliver();await service.deliver();
 assert.deepEqual(rows.map(r=>r.status),['unknown','sending','skipped','unknown','sent']);
 assert.equal(attempts,2,'no retry for an ambiguous send or expired signal');
});
test('Telegram rejection remains a failure, transport timeout is ambiguous (no credentials in errors)',async()=>{
 const bad=new AnalysisAlerts({token:'secret',fetchFn:async()=>({ok:false,json:async()=>({ok:false,description:'secret'})})});
 await assert.rejects(bad.telegram('123','test'),e=>!e.deliveryUnknown&&!e.message.includes('secret'));
 const timeout=new AnalysisAlerts({token:'secret',fetchFn:async()=>{throw Error('secret');}});
 await assert.rejects(timeout.telegram('123','test'),e=>e.deliveryUnknown&&!e.message.includes('secret'));
});
