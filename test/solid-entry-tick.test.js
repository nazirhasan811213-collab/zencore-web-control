'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Direct=require('../pine-direct-entry'),Core=require('../auto-trade-core');

for(const side of ['BUY','SELL'])test(`XAUUSD M1 ${side} opens configured layers on the entry-line crossing`,()=>{
  const sign=side==='BUY'?1:-1,entry=3674.32,bar=180000,at=bar+25000;
  const market={
    symbol:'XAUUSD',timeframe:'1',time:bar,close:entry+sign*.02,
    confirmed:false,entryEvent:false,feedChannel:'EXECUTION',feedUpdateVersion:'SPLIT_CHANNEL_BOOTSTRAP_V2',
    hema20:entry+sign,hema40:entry,
    setupKey:'TF1|XAUUSD|'+side+'|'+bar,entryAuthorizedAt:at,signalObservedAt:at,receivedAt:at,
    normal3Entry:entry,initialSl:entry-sign*3,tp1:entry+sign*1.5,tp2:entry+sign*3,tp3:entry+sign*4.5,
    setupMeta:{
      entryPolicyVersion:'PINE_NATIVE_SOLID_ENTRY_V7',cycleKind:'INITIAL',solidSide:side,
      completedAt:at,sourceEntry:entry,nativeSolid:{pulse:true,barTime:bar},
      riskPlanVersion:'TF1_XAU_FIXED_300_150_300_450_600_800_V5',exitLockVersion:'TF1_XAU_FIXED_STEPLOCK_V5',
      solidEntryTick:{setupAt:120000,previousPrice:entry}
    }
  };

  const nativeTick={...market,waveTrend1:sign,waveTrend2:0,setupMeta:{
    ...market.setupMeta,
    nativeSolid:{...market.setupMeta.nativeSolid,basis:entry,rsi:50},
    solidEntryTick:{setupAt:120000,trigger:'NATIVE_SOLID_CONDITION_V1'}
  }};
  const native=Direct.decision(nativeTick);
  assert.ok(native);
  assert.equal(native.signalKey,Direct.decision(market).signalKey);
  assert.equal(Direct.decision({...nativeTick,waveTrend1:-sign}),null);
  assert.equal(Direct.decision({...nativeTick,close:entry}),null);
  assert.equal(Direct.decision({...nativeTick,hema20:entry-sign}),null);
  for(const overrides of [{basis:entry+sign},{rsi:sign>0?75:25},{pulse:false}]){
    assert.equal(Direct.decision({...nativeTick,setupMeta:{...nativeTick.setupMeta,
      nativeSolid:{...nativeTick.setupMeta.nativeSolid,...overrides}
    }}),null);
  }
  const settings={capitalUsd:500,lotPerLayer:.01,layers:8,symbols:['XAUUSD']};
  const command=Core.buildSetupCommand(market,settings,null,at);
  assert.ok(command);
  assert.equal(command.payload.layers,8);
  assert.equal(Core.buildSetupCommand(nativeTick,settings,null,at).payload.layers,8);
  assert.equal(Core.buildSetupCommand(nativeTick,settings,null,at+10000),null);
  assert.equal(command.payload.totalLot,.08);
  assert.equal(command.payload.analysisSnapshot.solidSplit,undefined);
  assert.equal(command.notAfterMs,at+10000);
  assert.equal(Core.buildSetupCommand(market,settings,null,at+10000),null);
  assert.equal(Core.buildSetupCommand(market,{...settings,layers:1},null,at).payload.layers,1);
  assert.equal(Direct.decision({...market,setupKey:'new execution bar'}).signalKey,Direct.decision(market).signalKey);
  assert.equal(Direct.decision({...market,confirmed:true}).signalKey,Direct.decision(market).signalKey);
  assert.equal(Direct.decision({...market,close:entry}),null);
  assert.equal(Direct.decision({...market,close:entry-sign*.02}),null);
  assert.equal(Direct.decision({...market,hema20:entry-sign}),null);
  assert.equal(Direct.decision({...market,feedChannel:'DASHBOARD'}),null);
  assert.equal(Direct.decision({...market,setupMeta:{...market.setupMeta,solidEntryTick:{setupAt:120000,previousPrice:entry+sign*.01}}}),null);
});

for(const side of ['BUY','SELL'])test(`XAUUSD M1 ${side} uses the first qualified quote as order reference`,()=>{
  const sign=side==='BUY'?1:-1, sourceEntry=3625.998, time=180000, at=205000;
  const close=sourceEntry+sign*.45;
  const market={
    symbol:'XAUUSD',timeframe:'1',time,close,
    feedChannel:'EXECUTION',feedUpdateVersion:'SPLIT_CHANNEL_BOOTSTRAP_V2',
    hema20:close+sign,hema40:close,waveTrend1:sign,waveTrend2:0,
    setupKey:`TF1|XAUUSD|${side}|${time}`,entryAuthorizedAt:at,signalObservedAt:at,receivedAt:at,
    normal3Entry:close,initialSl:close-sign*3,tp1:close+sign*1.5,tp2:close+sign*3,tp3:close+sign*4.5,
    setupMeta:{
      entryPolicyVersion:'PINE_NATIVE_SOLID_ENTRY_V7',cycleKind:'INITIAL',solidSide:side,completedAt:at,sourceEntry,
      nativeSolid:{pulse:true,barTime:time,basis:sourceEntry,rsi:50},
      riskPlanVersion:'TF1_XAU_FIXED_300_150_300_450_600_800_V5',exitLockVersion:'TF1_XAU_FIXED_STEPLOCK_V5',
      solidEntryTick:{setupAt:120000,trigger:'NATIVE_SOLID_SOP_ENTRY_V1'}
    }
  };
  const quote=Direct.decision(market);
  assert.ok(quote);
  assert.equal(quote.snapshot.entry,close);
  assert.equal(quote.snapshot.tp1,close+sign*1.5);
  assert.equal(Direct.decision({...market,normal3Entry:sourceEntry}),null);
  assert.equal(Direct.decision({...market,setupMeta:{...market.setupMeta,sourceEntry:close+sign*.01}}),null);
  const settings={capitalUsd:500,lotPerLayer:.01,layers:8,symbols:['XAUUSD']};
  const command=Core.buildSetupCommand(market,settings,null,at);
  assert.ok(command);
  assert.equal(command.payload.entry,close);
  assert.equal(command.payload.layers,8);
  const queuedNearDeadline=Core.buildSetupCommand(market,settings,null,at+9081);
  assert.ok(queuedNearDeadline);
  assert.equal(queuedNearDeadline.notAfterMs,Direct.NO_DEADLINE);
  assert.equal(queuedNearDeadline.payload.analysisSnapshot.solidEntryTick.acceptUntil,at+10000);
  assert.equal(Core.buildSetupCommand(market,settings,null,at+10000),null);
});
