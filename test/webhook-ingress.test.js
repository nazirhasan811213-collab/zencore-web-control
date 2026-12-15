'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createWebhookIngress}=require('../webhook-ingress');
const secret='test-only-webhook-secret-at-least-32-characters',at=1791000000000;
test('verified ingress rejects missing/wrong secret, stale/future timestamps and malformed JSON',()=>{
 const gate=createWebhookIngress({secret,now:()=>at});
 for(const body of ['text','{}',JSON.stringify({authToken:'wrong',emittedAt:at}),JSON.stringify({authToken:secret,emittedAt:at-30001}),JSON.stringify({authToken:secret,emittedAt:at+5001})])assert.throws(()=>gate.validate(body));
 const body=JSON.parse(gate.validate(JSON.stringify({authToken:secret,emittedAt:at,markets:[]})));assert.equal('authToken' in body,false);assert.equal(body.emittedAt,at);assert.equal(gate.enforced,true);
});
test('payload limit and valid-feed burst limit remain bounded and reset',()=>{
 let clock=at;const gate=createWebhookIngress({secret,now:()=>clock,maxBytes:200,maxPerMinute:2});
 assert.throws(()=>gate.validate('x'.repeat(201)),{code:'WEBHOOK_TOO_LARGE'});
 const body=()=>JSON.stringify({authToken:secret,emittedAt:clock});gate.validate(body());gate.validate(body());assert.throws(()=>gate.validate(body()),{code:'WEBHOOK_RATE_LIMITED'});clock+=60000;assert.doesNotThrow(()=>gate.validate(body()));
});
test('migration compatibility is explicit and secrets never reach legacy ingress',()=>{
 const gate=createWebhookIngress();assert.equal(gate.enforced,false);assert.equal(gate.validate('legacy text'),'legacy text');assert.equal(gate.validate('{"authToken":"do-not-persist","action":"WAIT"}'),'{"action":"WAIT"}');assert.throws(()=>createWebhookIngress({secret:'weak'}),{code:'WEBHOOK_SECRET_INVALID'});
});

test('staged migration accepts old blank tokens, rejects incorrect nonblank tokens, and records only successful deliveries',()=>{
 let clock=at;const gate=createWebhookIngress({secret,mode:'migration',now:()=>clock});
 assert.equal(gate.enforced,false);assert.equal(gate.status().secretConfigured,true);
 const payload=(token,tf='1',pair='XAUUSD',feedChannel='EXECUTION')=>JSON.stringify({authToken:token,emittedAt:clock,timeframe:tf,feedVersion:`TF${tf}_REALTIME_V1`,feedChannel,markets:[[pair]]});
 const old=gate.begin(payload(''));old.finish(true);
 assert.equal(gate.status().legacy,1);
 assert.throws(()=>gate.begin(payload('invalid-secret')),{code:'WEBHOOK_UNAUTHORIZED'});
 const v=gate.begin(payload(secret));assert.equal(v.body.includes(secret),false);
 assert.equal(gate.status().verifiedFresh,0);
 v.finish(true);assert.equal(gate.status().verifiedFresh,1);assert.equal(gate.status().verified,1);
 clock+=1000;gate.begin(payload('')).finish(true);assert.equal(gate.status().verifiedFresh,0,'old alert still active on same lane');
 clock+=30001;assert.throws(()=>gate.begin(JSON.stringify({authToken:'',emittedAt:at,feedVersion:'TF1_REALTIME_V1'})),{code:'WEBHOOK_STALE_OR_FUTURE'});
 assert.equal(JSON.stringify(gate.status()).includes(secret),false);
});
test('strict replay claim dedupes only after successful upstream response and releases failed delivery',()=>{
 let clock=at;const gate=createWebhookIngress({secret,now:()=>clock});
 const body=JSON.stringify({authToken:secret,emittedAt:clock,timeframe:'1',feedVersion:'TF1_REALTIME_V1',feedChannel:'EXECUTION',markets:[['BTCUSD']]});
 const first=gate.begin(body);assert.throws(()=>gate.begin(body),{code:'WEBHOOK_RETRY_IN_PROGRESS'});
 first.finish(false);const retry=gate.begin(body);assert.equal(retry.duplicate,false);
 retry.finish(true);const dup=gate.begin(body);assert.equal(dup.duplicate,true);assert.equal(gate.status().duplicates,1);
 assert.equal(gate.status().verified,1);clock+=30001;assert.throws(()=>gate.begin(body),{code:'WEBHOOK_STALE_OR_FUTURE'});
});
test('strict mode rejects missing auth, maps all 8 current feed lanes and expires old coverage',()=>{
 let clock=at;const gate=createWebhookIngress({secret,mode:'strict',now:()=>clock});
 for(const pair of ['XAUUSD','BTCUSD'])for(const tf of ['1','3'])for(const feedChannel of ['DASHBOARD','EXECUTION']){
  const p={authToken:secret,emittedAt:clock,timeframe:tf,feedVersion:`TF${tf}_REALTIME_V1`,feedChannel,markets:[[pair]]};
  assert.throws(()=>gate.begin(JSON.stringify({...p,authToken:''})),{code:'WEBHOOK_UNAUTHORIZED'});
  gate.begin(JSON.stringify(p)).finish(true);
 }
 assert.equal(gate.status().verifiedFresh,8);assert.equal(gate.status().expectedLanes,8);
 clock+=240001;assert.equal(gate.status().verifiedFresh,0);
 assert.throws(()=>createWebhookIngress({mode:'migration'}),{code:'WEBHOOK_SECRET_INVALID'});
 assert.throws(()=>createWebhookIngress({secret,mode:'legacy'}),{code:'WEBHOOK_SECRET_INVALID'});
});
test('migration isolates authenticated ingress from legacy burst budget; malformed credentials never downgrade',()=>{
 const gate=createWebhookIngress({secret,mode:'migration',now:()=>at,maxPerMinute:1});
 gate.begin(JSON.stringify({authToken:'',emittedAt:at})).finish(true);
 assert.throws(()=>gate.begin(JSON.stringify({authToken:'',emittedAt:at})),{code:'WEBHOOK_RATE_LIMITED'});
 assert.throws(()=>gate.begin(JSON.stringify({authToken:[],emittedAt:at})),{code:'WEBHOOK_UNAUTHORIZED'});
 assert.doesNotThrow(()=>gate.begin(JSON.stringify({authToken:secret,emittedAt:at})).finish(true));
});
