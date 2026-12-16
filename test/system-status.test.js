'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{createSystemStatus}=require('../system-status-service'),{OWNER_EMAIL}=require('../system-owner');
const admin={role:'admin',status:'active',email:'admin@example.test'},owner={...admin,email:OWNER_EMAIL};
function fixture(){
 let at=Date.now(),calls=0,fail=false;const start=at;
 const lanes=['XAUUSD','BTCUSD'].flatMap(pair=>['1','3'].flatMap(timeframe=>['DASHBOARD','EXECUTION'].map(channel=>({pair,timeframe,channel,lastVerifiedAt:at,verifiedFresh:true}))));
 const svc=createSystemStatus({now:()=>at,monitor:{snapshot:async()=>{calls++;if(fail)throw Error('PRIVATE_TOKEN');return{observedAt:at,components:['database','orders','clients','workers','telegram'].map(id=>({id,status:'OK',detail:'Confirmed'})),clientsAvailable:true,summary:{online:8,ready:7,total:10,linked:9,attention:2},accounts:[{email:'PRIVATE_EMAIL'}]};}},webhook:{status:()=>({mode:'strict',enforced:true,verifiedFresh:lanes.filter(x=>x.verifiedFresh).length,expectedLanes:8,lanes,rejected:0,duplicates:0,secret:'PRIVATE_TOKEN'})},relay:{status:()=>({sending:false,receiving:false,secret:'PRIVATE_TOKEN'})},auth:{ready:true},trading:{enabled:true,ready:true,dispatchLastSuccessAt:start},history:{snapshot:(tf,now,pair)=>({candles:[{observedAt:start}]})},services:()=>({guideEnabled:true,guideLastAt:start,positionEnabled:true,positionLastAt:start,adminTelegramEnabled:true,adminTelegramLastAt:start,recordsEnabled:true,recordsLastAt:start,outcomesEnabled:true,outcomesLastAt:start,handoverEnabled:true})});
 return {svc,lanes,clock:n=>at+=n,calls:()=>calls,fail:()=>fail=true};
}
test('owner and active system admin only; cache shared and output contains no private account or credential data',async()=>{
 const f=fixture();for(const user of [{role:'client',status:'active'},{role:'ib',status:'active'},{role:'admin',status:'disabled'},null])await a.rejects(f.svc.snapshot(user),{code:'FORBIDDEN'});
 const [s,t]=await Promise.all([f.svc.snapshot(admin),f.svc.snapshot(owner)]);a.equal(f.calls(),1);a.equal(s.lanes.length,8);a.equal(s.charts.length,4);a.equal(s.summary.online,8);a.equal(s.overall,'OK');a.equal(t.pollIntervalMs,5000);a.ok(!JSON.stringify(s).includes('PRIVATE_'));a.equal(s.components.length,17);
});
test('five second fast observations preserve 30 second expensive cache, and a failed refresh marks deep data unknown',async()=>{
 const f=fixture();await f.svc.snapshot(admin);f.clock(5000);f.lanes[0].verifiedFresh=false;const n=await f.svc.snapshot(admin);a.equal(f.calls(),1);a.equal(n.components.find(c=>c.id==='webhook').status,'WARNING');a.equal(n.lanes[0].status,'WARNING');f.clock(25000);f.fail();const failed=await f.svc.snapshot(admin);a.equal(f.calls(),2);a.equal(failed.summary,null);a.equal(failed.components.find(c=>c.id==='database').status,'UNKNOWN');a.equal(failed.deepObservedAt,null);a.equal(failed.components.find(c=>c.id==='dispatcher').status,'OK');f.clock(61000);const stale=await f.svc.snapshot(admin);a.equal(stale.components.find(c=>c.id==='dispatcher').status,'ERROR');a.equal(stale.charts[0].status,'ERROR');a.equal(stale.components.find(c=>c.id==='guide').status,'WARNING');
});
