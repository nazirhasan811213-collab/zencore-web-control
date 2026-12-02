'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFeedMetadataDiagnostics}=require('../feed-metadata-diagnostics');
function batch(rule=true,channel='DASHBOARD'){
 const row=Array(67).fill(null);row[0]='XAUUSD';row[65]={version:'HEMA13_LIVE_V1'};
 row[66]={entryEvent:false,...(rule?{entryRuleVersion:'TF1_3GREEN_TP1_HEMAGAP_V1',pendingEntryReturn:true}:{})};
 return {timeframe:'1',feedChannel:channel,feedVersion:'TF1_REALTIME_V1',emittedAt:1000,markets:[row],authToken:'NEVER_EXPOSE',password:'NEVER_EXPOSE'};
}
test('distinguishes mixed revised and unversioned ingress from state rejection',()=>{
 const d=createFeedMetadataDiagnostics({now:()=>1250});d.record(batch(),['XAUUSD']);d.record(batch(false));
 const c=d.snapshot().channels[0];assert.equal(c.count,2);assert.equal(c.revisedCount,1);assert.equal(c.unversionedCount,1);
 assert.equal(c.latest.rule,null);assert.equal(c.latest.accepted,false);assert.equal(c.lastRevised.accepted,true);
 assert.equal(c.lastRevised.transportLagMs,250);assert.equal(c.lastRevised.hasLiveHema,true);
 assert.equal(JSON.stringify(c).includes('NEVER_EXPOSE'),false);
});
test('separates channels and refuses unknown identifiers without unbounded storage',()=>{
 const d=createFeedMetadataDiagnostics();d.record(batch());d.record(batch(true,'EXECUTION'));
 for(let i=0;i<30;i++)d.record({...batch(),feedChannel:`UNKNOWN${i}`});
 d.record({...batch(),timeframe:'3'});d.record({...batch(),markets:[]});
 assert.equal(d.snapshot().channels.length,2);
});
test('records missing metadata without pretending revised SOP was received',()=>{
 const b=batch();b.markets[0].length=65;const d=createFeedMetadataDiagnostics();d.record(b);
 const c=d.snapshot().channels[0];assert.equal(c.latest.rowLength,65);assert.equal(c.latest.hasEntryMetadata,false);assert.equal(c.revisedCount,0);
});
test('bounded SOLID lifecycle evidence identifies inactive source without retaining raw payload',()=>{
 const b=batch();Object.assign(b.markets[0][66],{entryDeliveryVersion:'FIXED_EVENT_RETRY_V1',solidHoldActive:false,solidStateReason:'OPPOSITE_RIBBON',solidTriggeredAt:10,solidClosedAt:30,completedAt:20,entryAuthorizedAt:20,entryAttempt:2});
 const d=createFeedMetadataDiagnostics();d.record(b);const x=d.snapshot().channels[0].latest;
 assert.equal(x.solidStateReason,'OPPOSITE_RIBBON');assert.equal(x.entryAuthorizedAt,20);assert.equal(x.entryAttempt,2);assert.equal(x.solidHoldActive,false);
 b.markets[0][66].solidStateReason='NEVER_EXPOSE';d.record(b);assert.equal(d.snapshot().channels[0].latest.solidStateReason,null);assert.equal(JSON.stringify(d.snapshot()).includes('NEVER_EXPOSE'),false);
});


test('current TF1 own-timeframe HEMA metadata is recognized in diagnostics',()=>{
 const b=batch();b.markets[0][65]={version:'HEMA1_LIVE_V1'};
 const d=createFeedMetadataDiagnostics();d.record(b,['XAUUSD']);
 assert.equal(d.snapshot().channels[0].latest.hasLiveHema,true);
});

test('observed Gold feed reports accepted TF1 Execution revision despite rejected or dashboard copies',()=>{
 let at=1250;
 const diagnostics=createFeedMetadataDiagnostics({now:()=>at++});
 assert.equal(diagnostics.observedGoldFeed({timeframe:'1',receivedAt:1000}).receivedAt,1000);
 const execution=batch(true,'EXECUTION');
 Object.assign(execution.markets[0][66],{entryRuleVersion:'TF1_SOLID_RIBBON_V1',scriptRevision:'TF1-NATIVE-SOLID-V7.18-ORIGINAL'});
 diagnostics.record(execution,['XAUUSD']);
 diagnostics.record(batch(),['XAUUSD']);
 diagnostics.record(batch(false,'EXECUTION'));
 assert.deepEqual(diagnostics.observedGoldFeed(),{
  timeframe:'1',channel:'EXECUTION',rule:'TF1_SOLID_RIBBON_V1',
  scriptRevision:'TF1-NATIVE-SOLID-V7.18-ORIGINAL',receivedAt:1250
 });
 assert.equal(diagnostics.snapshot().channels[0].latest.accepted,false);
});
