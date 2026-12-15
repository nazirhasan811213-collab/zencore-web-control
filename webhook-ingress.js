'use strict';
const crypto=require('node:crypto');
const error=(status,code)=>Object.assign(new Error(code),{status,code});
const hash=s=>crypto.createHash('sha256').update(s).digest();
const allowedPair=new Set(['XAUUSD','BTCUSD']);
const allowedChannel=new Set(['DASHBOARD','EXECUTION']);
function createWebhookIngress({secret='',mode=secret?'strict':'legacy',now=Date.now,maxBytes=160000,maxPerMinute=120,maxReplay=1000}={}){
 if(!['legacy','migration','strict'].includes(mode)|| (secret&&!/^[A-Za-z0-9_-]{32,128}$/.test(secret)) || (mode!=='legacy'&&!secret) || (mode==='legacy'&&secret))throw error(500,'WEBHOOK_SECRET_INVALID');
 const secretHash=secret?hash(secret):null;
 let windowAt=now(),accepted={verified:0,legacy:0};
 const replay=new Map(),feeds=new Map();
 const stats={verified:0,legacy:0,rejected:0,duplicates:0};
 function check(body){
  if(typeof body!=='string'||Buffer.byteLength(body)>maxBytes)throw error(413,'WEBHOOK_TOO_LARGE');
  let parsed;try{parsed=JSON.parse(body);}catch{if(secret)throw error(400,'WEBHOOK_JSON_REQUIRED');}
  const supplied=typeof parsed?.authToken==='string'?parsed.authToken:'';
  let verified=false;
  if(secret){
   if(parsed&&Object.hasOwn(parsed,'authToken')&&typeof parsed.authToken!=='string')throw error(401,'WEBHOOK_UNAUTHORIZED');
   if(supplied){
    if(supplied.length>128||!crypto.timingSafeEqual(hash(supplied),secretHash))throw error(401,'WEBHOOK_UNAUTHORIZED');
    verified=true;
   }else if(mode==='strict')throw error(401,'WEBHOOK_UNAUTHORIZED');
   if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw error(400,'WEBHOOK_INVALID');
   // Modern feeds must be fresh even during migration. Legacy compatibility remains explicit.
   if(verified||['TF1_REALTIME_V1','TF3_REALTIME_V1','TF15_REALTIME_V1'].includes(parsed.feedVersion)){
    const emitted=parsed.emittedAt;
    if(typeof emitted!=='number'||!Number.isFinite(emitted)||now()-emitted>30000||emitted>now()+5000)throw error(409,'WEBHOOK_STALE_OR_FUTURE');
   }
  }
  if(now()-windowAt>=60000){windowAt=now();accepted={verified:0,legacy:0};}
  const bucket=verified?'verified':'legacy';
  if(accepted[bucket]>=maxPerMinute)throw error(429,'WEBHOOK_RATE_LIMITED');
  accepted[bucket]++;
  if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){delete parsed.authToken;body=JSON.stringify(parsed);}
  return {body,parsed,verified};
 }
 function validate(body){return check(body).body;}
 function lanes(parsed){
  const tf=String(parsed?.timeframe??''),ch=parsed?.feedChannel;
  if(!['1','3'].includes(tf)||parsed.feedVersion!==`TF${tf}_REALTIME_V1`||!allowedChannel.has(ch)||!Array.isArray(parsed.markets))return [];
  return [...new Set(parsed.markets.map(row=>Array.isArray(row)?row[0]:null).filter(x=>allowedPair.has(x)))].map(p=>`${p}|${tf}|${ch}`);
 }
 // Only authenticated packets are replay-deduped. An unsuccessful upstream
 // response releases the claim; Pine may retry its exact packet safely.
 function begin(body){
  let result;try{result=check(body);}catch(e){stats.rejected++;throw e;}
  const at=now();
  for(const [key,value] of replay)if(value.expiresAt<at)replay.delete(key);
  let key=null,claim=null;
  if(result.verified){
   key=hash(result.body).toString('hex');
   const old=replay.get(key);
   if(old?.done){stats.duplicates++;return {duplicate:true,body:result.body,finish(){}};}
   if(old)throw error(503,'WEBHOOK_RETRY_IN_PROGRESS');
   if(replay.size>=maxReplay)throw error(503,'WEBHOOK_REPLAY_CAPACITY');
   claim={done:false,expiresAt:at+40000};replay.set(key,claim);
  }
  let settled=false;
  return {body:result.body,duplicate:false,finish(ok){
   if(settled)return;settled=true;
   if(key&&replay.get(key)===claim){if(ok)claim.done=true;else replay.delete(key);}
   if(ok){
    stats[result.verified?'verified':'legacy']++;
    for(const lane of lanes(result.parsed)){
     const old=feeds.get(lane)||{lastVerifiedAt:null,lastLegacyAt:null};
     old[result.verified?'lastVerifiedAt':'lastLegacyAt']=now();feeds.set(lane,old);
    }
   }
  }};
 }
 function status(){
  const at=now();
  const lanes=[...allowedPair].flatMap(pair=>['1','3'].flatMap(tf=>[...allowedChannel].map(channel=>{
   const key=`${pair}|${tf}|${channel}`,f=feeds.get(key)||{};
   return {pair,timeframe:tf,channel,lastVerifiedAt:f.lastVerifiedAt??null,lastLegacyAt:f.lastLegacyAt??null,
    verifiedFresh:!!f.lastVerifiedAt&&at-f.lastVerifiedAt<=240000&&(!f.lastLegacyAt||f.lastVerifiedAt>=f.lastLegacyAt)};
  })));
  return {mode,enforced:mode==='strict',secretConfigured:!!secret,verified:stats.verified,legacy:stats.legacy,rejected:stats.rejected,duplicates:stats.duplicates,lanes,verifiedFresh:lanes.filter(f=>f.verifiedFresh).length,expectedLanes:lanes.length};
 }
 return {validate,begin,status,mode,enforced:mode==='strict',maxBytes};
}
function readWebhook(req,maxBytes){
 return new Promise((resolve,reject)=>{
  let size=0,overflow=false;const chunks=[];
  req.setTimeout(5000,()=>req.destroy());
  req.on('data',chunk=>{size+=Buffer.byteLength(chunk);if(size>maxBytes){overflow=true;return;}if(!overflow)chunks.push(Buffer.from(chunk));});
  req.on('end',()=>{req.setTimeout(0);if(overflow)reject(error(413,'WEBHOOK_TOO_LARGE'));else resolve(Buffer.concat(chunks).toString('utf8'));});
  req.on('error',reject);req.on('aborted',()=>reject(error(400,'WEBHOOK_ABORTED')));
 });
}
module.exports={createWebhookIngress,readWebhook};
