'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
const G=require('../entry-v71-guard'),D=require('../pine-direct-entry'),C=require('../auto-trade-core'),S=require('../tf2-ribbon-scalping');
function fixture(tf,side,symbol='XAUUSD'){
 const sign=side==='BUY'?1:-1,period=Number(tf)*60000,bar=Math.floor(1797290000000/period)*period,at=bar+period,entry=symbol==='BTCUSD'?64000:4000;
 const unit=20, [sl,t1,t2,t3]=symbol==='BTCUSD'?[unit,unit,unit*2,unit*3]:tf==='1'?[3,1.5,3,4.5]:[4.5,2,4,6];
 const code=symbol==='BTCUSD'?S.BTC_ATR_LOCK:tf==='1'?S.FIVE_TARGETS_V5_LOCK:S.TF3_FIXED_LOCK;
 const risk=symbol==='BTCUSD'?S.BTC_ATR_LOCK:tf==='1'?S.FIVE_TARGETS_V5_RISK:S.TF3_FIXED_RISK;
 return {symbol,timeframe:tf,time:bar,sourceBarTime:bar,open:entry-sign*.5,close:entry,confirmed:true,entryEvent:true,feedChannel:'EXECUTION',feedUpdateVersion:'SPLIT_CHANNEL_BOOTSTRAP_V2',
  hema20:entry+sign,hema40:entry,waveTrend1:sign*2,waveTrend2:0,normal3Side:side,normal3Solid:true,normal3Entry:entry,initialSl:entry-sign*sl,tp1:entry+sign*t1,tp2:entry+sign*t2,tp3:entry+sign*t3,
  setupKey:tf+'|'+symbol+'|'+side,entryAuthorizedAt:at,signalObservedAt:at,receivedAt:at,
  setupMeta:{scriptRevision:tf==='1'?'TF1-NATIVE-SOLID-V7.1-HEMA3-LIVE':'TF3-NATIVE-SOLID-V7.1-RESTORE-CLOSE',hemaTf3Entry:tf==='1'?{version:'HEMA3_LIVE_V1',fast:entry+sign,slow:entry,barOpenAt:Math.floor(bar/180000)*180000,barEndAt:Math.floor(bar/180000)*180000+180000,sampleAt:at}:undefined,entryRuleVersion:'TF1_SOLID_RIBBON_V1',entryPolicyVersion:'PINE_NATIVE_SOLID_ENTRY_V7',solidSide:side,
   solidEligible:true,solidHoldActive:true,solidClosedAt:null,sourceEntry:entry-sign*.4,cycleKind:'INITIAL',completedAt:at,decisionBarCloseAt:at,decisionTimingVersion:'TF1_BAR_CLOSE_V1',
   riskPlanVersion:risk,exitLockVersion:code,riskTick:.01,riskAtrReference:unit,atrPeriod:tf==='1'?14:20,
   nativeSolid:{version:'NATIVE_SOLID_LABEL_V1',pulse:true,barTime:bar,basis:entry-sign, rsi:50}}};
}
for(const tf of ['1','3'])for(const side of ['BUY','SELL'])for(const symbol of ['XAUUSD','BTCUSD'])test(`V7.1 ${tf} ${side} ${symbol}: confirmed entry only; preserves risk protocol`,()=>{
 const m=fixture(tf,side,symbol),sign=side==='BUY'?1:-1;
 assert.equal(G.check(m).ok,true,JSON.stringify(G.check(m)));
 const d=D.decision(m);
 assert.ok(d);assert.equal(d.snapshot.confirmedEntryPolicy,G.policyFor(m));assert.equal(d.snapshot.exitLockVersion,m.setupMeta.exitLockVersion);
 const settings={capitalUsd:500,lotPerLayer:.01,layers:5,symbols:[symbol],strategyMode:'TF2_SCALPING',scalpingTimeframe:tf,modeSettings:{TF2_SCALPING:{gold:{enabled:true,lotPerLayer:.01,layers:5},fx:{enabled:true,lotPerLayer:.01,layers:5}}}};
 const cmd=C.buildSetupCommand(m,settings,null,m.receivedAt);assert.ok(cmd);assert.equal(cmd.payload.layers,5);assert.equal(cmd.notAfterMs,m.entryAuthorizedAt+60000);
 for(const bad of [{...m,confirmed:false},{...m,open:m.close+sign},{...m,hema20:m.hema40-sign},{...m,waveTrend1:-sign},{...m,feedChannel:'DASHBOARD'},{...m,setupMeta:{...m.setupMeta,nativeSolid:{...m.setupMeta.nativeSolid,rsi:sign>0?75:25}}},{...m,setupMeta:{...m.setupMeta,nativeSolid:{...m.setupMeta.nativeSolid,pulse:false}}},{...m,setupMeta:{...m.setupMeta,solidEntryTick:{trigger:'NATIVE_SOLID_ORIGINAL_ENTRY_V1'}}}]){
  assert.equal(G.check(bad).ok,false);assert.equal(D.decision(bad),null);assert.equal(C.buildSetupCommand(bad,settings,null,m.receivedAt),null);
 }
 assert.equal(C.buildSetupCommand(m,settings,null,m.receivedAt+60000),null);
});
test('V7.1 followup requires confirmed rest and directional break',()=>{
 const m=fixture('1','BUY'),at=m.entryAuthorizedAt;
 Object.assign(m.setupMeta,{cycleKind:'FOLLOWUP',reentryContext:{version:'CLOSED_PAUSE_RESUME_V2',confirmed:true,requiresMt5Flat:true,virtualClosedAt:at-180000,restAt:at-120000,closedAt:at,previousHigh:m.close-.1,previousLow:m.close-1}});
 assert.ok(G.check(m).ok);m.setupMeta.reentryContext.previousHigh=m.close+.1;assert.ok(!G.check(m).ok);
});
test('strict cutover rejects legacy event without altering its exit policy',()=>{
 process.env.ZENCORE_REQUIRE_V71_ENTRY='1';try{
  const m=fixture('1','BUY');m.setupMeta.scriptRevision='TF1-NATIVE-SOLID-V7.18-ORIGINAL';assert.equal(G.applies(m),true);assert.equal(D.decision(m),null);
 }finally{delete process.env.ZENCORE_REQUIRE_V71_ENTRY;}
});
test('both Pine scripts disable tick entry and use confirmed native event',()=>{
 for(const path of ['ZenCore_TF1_SOP_V7.pine','ZenCore_TF3_V7.18_SOLID_Asal.pine']){
  const s=fs.readFileSync(require('path').join(__dirname,'..',path),'utf8');
  assert.match(s,/bool zc24_tick_event = false/);assert.match(s,/bool zc24_event = barstate.isconfirmed/);
  assert.match(s,/bool zc_gold_immediate = zc_gold_solid_now and zc_sop_qualified/);
  assert.match(s,path.includes("TF1_SOP")?/barstate.isconfirmed and \(curr_isBuy \? is_hema_bull and zc3Buy and close > open : is_hema_bear and zc3Sell and close < open\)/:/barstate.isconfirmed and \(curr_isBuy \? is_hema_bull and close > open : is_hema_bear and close < open\)/);
  assert.match(s,/CLOSED_PAUSE_RESUME_V2/);assert.match(s,/NATIVE_SOLID_LABEL_V1/);
 }
});

test('TF1 samples developing M3 on each M1 close: first, second and third minute, BUY and SELL',()=>{
 for(const side of ['BUY','SELL'])for(const min of [1,2,3]){
  const m=fixture('1',side),h=m.setupMeta.hemaTf3Entry,start=h.barOpenAt,at=start+min*60000;
  Object.assign(m,{time:at-60000,sourceBarTime:at-60000,entryAuthorizedAt:at,signalObservedAt:at,receivedAt:at});
  Object.assign(m.setupMeta,{completedAt:at,decisionBarCloseAt:at});m.setupMeta.nativeSolid.barTime=m.time;h.sampleAt=at;
  assert.equal(G.check(m).ok,true,JSON.stringify(G.check(m)));
  assert.ok(D.decision(m));
  for(const proof of [null,{...h,fast:h.slow},{...h,fast:h.slow+(side==='BUY'?-1:1)},{...h,sampleAt:at-60000},{...h,sampleAt:at+60000},{...h,barEndAt:at-1},{...h,version:'HEMA3_CLOSED_V1'}]){
   const bad={...m,setupMeta:{...m.setupMeta,hemaTf3Entry:proof}};
   assert.equal(G.check(bad).gates,undefined);assert.ok(G.check(bad).failed.includes('hemaTf3'));assert.equal(D.decision(bad),null);
  }
 }
});
test('old TF1 revision rejected while TF3 standalone requires no extra proof',()=>{
 const m=fixture('1','BUY');m.setupMeta.scriptRevision='TF1-NATIVE-SOLID-V7.1-RESTORE-CLOSE';assert.ok(G.applies(m));assert.equal(D.decision(m),null);
 const x=fixture('3','SELL');delete x.setupMeta.hemaTf3Entry;assert.ok(G.check(x).ok);assert.ok(D.decision(x));
});
test('live HEMA3 reconstruction updates from current price without looking ahead to final M3 close',()=>{
 const s=fs.readFileSync(require('path').join(__dirname,'..','ZenCore_TF1_SOP_V7.pine'),'utf8');
 assert.match(s,/\[_e1\[1\], _e2\[1\], _he\[1\]\]/);
 assert.match(s,/f_zc3_current\(close, 20,/);assert.match(s,/f_zc3_current\(close, 40,/);
 assert.match(s,/bool zc_followup = .*zc_entry_tf3_pass/);assert.match(s,/bool zc24_closed_retry = zc_entry_tf3_pass/);
});
