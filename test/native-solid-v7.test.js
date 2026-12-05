'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs');
const prefix=fs.readFileSync(__dirname+'/sop-v6.test.js','utf8').split("\nfor(const tf of ['1','15'])for(const side")[0];
const {fixture}=new Function('require','__dirname',prefix+';return {fixture};')(require,__dirname);
const C=require('../analysis-execution-contract');
const {FIVE_TARGETS_V5_LOCK,FIVE_TARGETS_V5_RISK,SOLID_SPLIT_LOCK,TF3_FIXED_LOCK,TF3_FIXED_RISK}=require('../tf2-ribbon-scalping');
function native(tf,side){const {f,ingest}=fixture(tf,side),sign=side==='BUY'?1:-1;Object.assign(f.row[66],{entryPolicyVersion:'PINE_NATIVE_SOLID_ENTRY_V7',nativeSolid:{version:'NATIVE_SOLID_LABEL_V1',barTime:f.row[1],pulse:true,basis:4100-sign,rsi:50}});return {f,ingest,sign};}
for(const tf of ['1','15'])for(const side of ['BUY','SELL']) {
 test(`Native V7 TF${tf} ${side} respects mandatory TF1 HEMA while retaining independent candle/checklist telemetry`,()=>{
 const {f,ingest,sign}=native(tf,side);f.row[65]['tf'+tf].fast=4100-sign;f.row[3]=4100+sign*.5;f.row[40]=false;
 if(tf==='1')Object.assign(f.row[66].entrySafety,{flips:3,atr:5,chopBlocked:true});
 const m=ingest();a.equal(m.strategyNormal.state,tf==='1'?'WAIT':'READY',m.strategyNormal.reason);a.equal(!!C.createEntryDecision(m),tf!=='1');
 });
 for(const bad of ['wt','basis','rsi','pulse','bar','confirmed','price'])test(`Native V7 TF${tf} ${side} rejects ${bad}`,()=>{
 const {f,ingest,sign}=native(tf,side),e=f.row[66].nativeSolid;
 if(bad==='wt')f.row[13]=-sign*2;if(bad==='basis')e.basis=4100+sign;if(bad==='rsi')e.rsi=side==='BUY'?75:25;if(bad==='pulse')e.pulse=false;if(bad==='bar')e.barTime--;if(bad==='confirmed')f.batch.confirmed=false;if(bad==='price')f.row[66].sourceEntry=4100+sign;
 const m=ingest();a.equal(m.strategyNormal.state,'WAIT');a.equal(C.createEntryDecision({...m,strategyNormal:{...m.strategyNormal,state:'READY'}}),null);
 });
}
const Exit=require('../native-chart-exit');
for(const tf of ['1','15'])for(const side of ['BUY','SELL'])test(`V7 yellow closes actual ${side} TF${tf} without partial/profit gate`,()=>{
 const now=Date.now(),step=Number(tf)*60000,sign=side==='BUY'?1:-1;
 const y={version:'BJ_OPPOSITE_YELLOW_V1',barTime:now-step,fast:100+sign,slow:100,close:100-sign,confirmed:true};
 const market={symbol:'XAUUSD',timeframe:tf,time:now-step,signalObservedAt:now,confirmed:true,feedChannel:'EXECUTION',setupMeta:{entryPolicyVersion:'PINE_NATIVE_SOLID_ENTRY_V7',yellowExit:y},strategyNormal:{}};
 const latest={status:'EXECUTED',payload:{analysisSnapshot:{side,entryPolicyVersion:'PINE_SOLID_PRICE_WT_HEMA_V6',executionTimeframe:tf,setupKey:'actual',analysisSopVersion:'existing'}}},mode=tf==='1'?'TF2_SCALPING':'TF15_INTRA',pos=[{symbol:'XAUUSD',strategyMode:mode}];
 const close=Exit.forActiveSetup(market,latest,pos,mode,now);a.equal(close.positionManagement.action,'EXIT_ALL');a.equal(close.setupKey,'actual');
 for(const e of [{...y,confirmed:false},{...y,fast:100},{...y,barTime:now}])a.equal(Exit.forActiveSetup({...market,setupMeta:{...market.setupMeta,yellowExit:e}},latest,pos,mode,now).positionManagement,undefined);
 a.equal(Exit.forActiveSetup(market,latest,[{...pos[0],origin:'MANUAL'}],mode,now).positionManagement,undefined);
});
test('V7 scripts preserve risk/re-entry, use one structured alert and unconditional confirmed yellow exit',()=>{
 for(const tf of ['1','15']){const s=fs.readFileSync(`${__dirname}/../ZenCore_TF${tf}_SOP_V7.pine`,'utf8');a.equal((s.match(/\balert\(/g)||[]).length,1);a.match(s,/CLOSED_PAUSE_RESUME_V2/);a.match(s,/bool xc_yellow_exit = xc_buy \? \(v2_dr and not v2_dc\) : \(v2_ur and not v2_uc\)/);a.match(s,/if xc_yellow_exit or xc_stop/);a.match(s,/nativeSolid/);a.match(s,/NATIVE_SOLID_LABEL_V1/);a.match(s,/zc24_closed_entry_packet := zc24_payload/);if(tf==='1')a.match(s,/bool zs_pass = true/);}
});
for(const tf of ['1','15'])for(const side of ['BUY','SELL'])test(`V7 TF${tf} ${side}: signal queues once, connector receives full lot/layers and exit policy`,async()=>{
 const {f,ingest,sign}=native(tf,side);
 if(tf==='1'){f.row[3]=4100+sign*.5;f.row[40]=false;Object.assign(f.row[66].entrySafety,{flips:3,atr:5,chopBlocked:true});}
 const m=ingest(),Core=require('../auto-trade-core');
 const {MemoryAutoTradeStore}=require('../auto-trade-store'),{createAutoTradeService,tokenHash}=require('../auto-trade-service');
 const store=new MemoryAutoTradeStore(),token='zcpod_'+'v'.repeat(48),hash=tokenHash(token),user='v7-'+tf+side;
 const pod={id:'v7pod'+tf+side,userId:user,tokenHash:hash,ownershipMode:'TRADER_OWNED_EA_LOCAL',lastSeenAt:f.now,tradeMode:'DEMO',terminalTradeAllowed:true,accountTradeAllowed:true,expertTradeAllowed:true,demoExecutionUnlocked:true,connectorVersion:'1.4.0-ea-local',symbolSpecs:{}};
 store.podsByUser.set(user,pod);store.podsByToken.set(hash,pod);
 const svc=createAutoTradeService({store,now:()=>f.now,scalpingTimeframe:'1',localEaExecutionUserIds:[user],allowedDemoSymbols:Core.TRADE_SYMBOLS,commandSigningKey:'a-test-signing-key-longer-than-thirty-two-bytes',getLatestMarket:(sym,frame)=>frame===tf?m:null});
 await svc.saveSettings(user,{capitalUsd:1000,lotPerLayer:.01,layers:2,symbols:['XAUUSD'],strategyMode:tf==='15'?'TF15_INTRA':'TF2_SCALPING',riskAcknowledged:true});await store.setControl(user,{desiredState:'ON',effectiveState:'ON'});
 a.equal((await svc.dispatchMarkets([m])).queued,0,'old transport cannot execute the new policy');
 await svc.heartbeat(token,{accountFingerprint:'a'.repeat(64),accountMask:'****1234',serverMask:'****Demo',brokerMask:'****MT5',tradeMode:'DEMO',terminalConnected:true,terminalTradeAllowed:true,accountTradeAllowed:true,expertTradeAllowed:true,demoExecutionUnlocked:true,connectorVersion:'1.4.0-ea-local',positions:[],symbolSpecs:[],directEntryPolicy:'PINE_DIRECT_FILL_GAP4_V1'});
 a.equal((await svc.dispatchMarkets([m])).queued,1);a.equal((await svc.dispatchMarkets([m])).queued,0);
 const {command}=await svc.nextCommand(token);a.ok(command);a.equal(command.payload.side,side);a.equal(command.payload.layers,2);a.equal(command.payload.lotPerLayer,.01);a.equal(command.expiresAt,require('../pine-direct-entry').NO_DEADLINE);
 const cp=require('child_process').spawnSync('python',['-c',"import json,sys;sys.path.insert(0,'ea-local-connector');from protocol import command_fields;print(json.dumps(command_fields(json.load(sys.stdin),{'account':'123','server':'TEST','tradeMode':'DEMO'})))"],{input:JSON.stringify(command),encoding:'utf8'});
 a.equal(cp.status,0,cp.stderr);a.equal(JSON.parse(cp.stdout).exitLockVersion,tf==='15'?'PINE_STEPLOCK_BE_TF15_V1':'PINE_STEPLOCK_150_TP3_PLUS3_V1');
});
for(const tf of ['1','15'])test(`V7 TF${tf}: Dashboard cannot replace or revoke authenticated EXECUTION candidate`,async()=>{
 const {f,ingest}=native(tf,'BUY'),m=ingest(),{createRealtimeDispatcher}=require('../realtime-dispatcher');let release,valid;const wait=new Promise(r=>release=r),batches=[];
 const d=createRealtimeDispatcher({dispatch:async(batch,current)=>{batches.push(batch);await wait;valid=current(batch[0]);},fetchMarkets:async()=>[]});
 const first=d.onMarket(m);await d.onMarket({...m,feedChannel:'DASHBOARD',signalObservedAt:f.now+1,entryEvent:false,strategyNormal:{...m.strategyNormal,state:'WAIT',plan:null}});
 a.equal(d.getLatestMarket('XAUUSD',tf),m);release();await first;a.equal(valid,true);a.equal(batches.length,1);
});
test('XAUUSD M1 initial entry uses the native SOLID condition during the live candle and the fill-tolerant route',()=>{
 const script=fs.readFileSync(__dirname+'/../ZenCore_TF1_SOP_V7.pine','utf8');
 a.match(script,/bool zc_gold_solid_now = zc_gold_initial and zc_hold_new_source\n/);
 a.match(script,/bool zc_gold_immediate = zc_gold_solid_now and draft_plan_ok/);
 a.match(script,/bool zc_hold_qualify = zc_gold_initial \? zc_gold_immediate : \(zc_entry_sop_allowed and zc_sop_qualified\)/);
 a.match(script,/float draft_entry = close/);
 a.match(script,/TF1_XAU_FIXED_STEPLOCK_V5/);
 a.doesNotMatch(script,/zc_retest_|TF1_XAU_FIXED_STEPLOCK_V6/);
 a.match(script,/if zc_pair_sop and current_condition == 1 and max_alert_level == 0/);
 a.match(script,/else if is_in_profit and wt1 > wt2 and close > basis and \(zc_pair_sop or is_hema_bull\)/);
 a.match(script,/else if is_in_profit and wt1 < wt2 and close < basis and \(zc_pair_sop or is_hema_bear\)/);
 a.doesNotMatch(script,/zc_cross_from/);
 a.match(script,/bool zc24_tick_event = barstate\.isrealtime and zc_gold_initial and zc_gold_solid_tick/);
 a.doesNotMatch(script,/zc_split_open|zc_split_close|zc_split_abort/);
});
for (const tf of ['1','3']) for (const side of ['BUY', 'SELL']) test(`Original SOLID TF${tf} ${side} delivers an intrabar entry with opposite HEMA and low checklist`,async () => {
 const {f,sign}=native('1',side);
 const tf3=tf==='3';
 const [sl,tp1,tp2,tp3,tp4,tp5]=tf3?[4.5,2,4,6,8,10]:[3,1.5,3,4.5,6,8];
 const exitLock=tf3?TF3_FIXED_LOCK:FIVE_TARGETS_V5_LOCK;
 const period=Number(tf)*60000;
 const bar=Math.floor(f.now/period)*period;
 const enteredAt=bar+(tf==='3'?150000:30000);
 Object.assign(f.batch,{timeframe:tf,feedVersion:`TF${tf}_REALTIME_V1`,emittedAt:enteredAt});
 const source=4100-sign;
 Object.assign(f.row,{
  1:bar,6:4100,10:4100-sign,11:4100,12:source,
  23:4100-sign*sl,24:4100-sign*sl,25:4100+sign*tp1,26:4100+sign*tp2,27:4100+sign*tp3,
  38:false,39:false,40:false,41:false,42:'CHOPPY',43:0
 });
 f.row[65].tf1.fast=4100-sign;
 f.batch.confirmed=false;
 Object.assign(f.row[66],{
  setupAt:bar,solidTriggeredAt:enteredAt,sourceEntry:source,entryEvent:false,
  entryAuthorizedAt:enteredAt,completedAt:enteredAt,planMode:'Fixed Distance',
  riskPlanVersion:tf3?TF3_FIXED_RISK:FIVE_TARGETS_V5_RISK,exitLockVersion:exitLock,
  nativeSolid:{pulse:true,barTime:bar,basis:source,rsi:50},
  solidEntryTick:{setupAt:bar-period,trigger:'NATIVE_SOLID_ORIGINAL_ENTRY_V1'}
 });
 delete require.cache[require.resolve('../tf2-ribbon-market-hub')];
 const m=require('../tf2-ribbon-market-hub').ingest(f.batch,enteredAt)[0],Direct=require('../pine-direct-entry'),Core=require('../auto-trade-core');
 const command=Core.buildSetupCommand(m,{capitalUsd:500,lotPerLayer:.01,layers:8,symbols:['XAUUSD']},null,enteredAt);
 a.ok(command);
 a.equal(command.payload.analysisSnapshot.executionTimeframe,tf);
 const {AnalysisAlerts}=require('../analysis-alert-service');
 const {ingestMarket}=require('../analysis-alert-input');
 const {entryFresh,telegramMessage}=require('../analysis-telegram');
 const alert=new AnalysisAlerts();alert.ready=true;
 const freshAt=Date.now()-12000,freshBar=Math.floor(freshAt/period)*period;
 const fresh={...m,time:freshBar,sourceBarTime:freshBar,receivedAt:freshAt+12000,signalObservedAt:freshAt,entryAuthorizedAt:freshAt,
  setupMeta:{...m.setupMeta,completedAt:freshAt,nativeSolid:{...m.setupMeta.nativeSolid,barTime:freshBar},
   solidEntryTick:{...m.setupMeta.solidEntryTick,setupAt:freshBar-period}}};
 a.equal(Core.buildSetupCommand({...fresh,receivedAt:freshAt+12000},{capitalUsd:500,lotPerLayer:.01,layers:8,symbols:['XAUUSD']},null,freshAt+12000),null);
 await ingestMarket(alert,{...fresh,feedChannel:'DASHBOARD'},'both');
 a.equal(alert.events.length,0);
 await ingestMarket(alert,fresh,'both');
 await ingestMarket(alert,{...fresh,receivedAt:fresh.receivedAt+1},'both');
 const events=alert.events.filter(e=>e.kind==='ENTRY');
 a.equal(events.length,1);
 const [event]=events;
 a.equal(entryFresh(event,fresh.receivedAt),true);
 a.match(telegramMessage(event),new RegExp('TF'+tf));
 a.match(telegramMessage(event),/Lewat diterima/);
 a.equal(event.telegramPlan.sl,4100-sign*sl);
 a.equal(event.telegramPlan.tp4,4100+sign*tp4);
 a.equal(event.telegramPlan.tp5,4100+sign*tp5);
 const expectedPlan=Object.fromEntries(['entry','sl','tp1','tp2','tp3','tp4','tp5'].map(k=>[k,event.telegramPlan[k]]));
 const chart=require('../indicator-chart-core').planOverlay(m);
 a.deepEqual(chart?.plan,expectedPlan);
 const live=require('../dashboard-live-core').scanner({market:m,timeframe:tf,scannerPlan:{...command.payload,side}}, {live:true,entryReady:true});
 a.deepEqual(Object.fromEntries(Object.keys(expectedPlan).map(k=>[k,live.levels[k]])),expectedPlan);
 const late=new AnalysisAlerts();late.ready=true;
 await ingestMarket(late,{...fresh,receivedAt:freshAt+30001},'both');
 a.equal(late.events.length,0);
 if(tf==='3'){
  a.equal(m.strategyNormal.tf,'3m');
  a.match(m.setupKey,/^TF3[|]/);
  const snapshot=command.payload.analysisSnapshot;
  a.equal(snapshot.exitLockVersion,TF3_FIXED_LOCK);
  a.equal(Direct.decision({...m,initialSl:4100-sign*3}),null);
  a.equal(Direct.decision({...m,timeframe:'1',entryAuthorizedAt:bar+30000}),null);
  a.ok(require('../pine-position-plan').valid({type:'PLACE_SETUP',payload:command.payload}));
  const {MemoryAutoTradeStore}=require('../auto-trade-store');
  const {createAutoTradeService,tokenHash}=require('../auto-trade-service');
  const store=new MemoryAutoTradeStore(),token='zcpod_'+'m'.repeat(48),hash=tokenHash(token),user='native-m3-'+side;
  const heartbeat={accountFingerprint:'a'.repeat(64),accountMask:'****1234',serverMask:'****Demo',brokerMask:'****MT5',
   tradeMode:'DEMO',terminalConnected:true,terminalTradeAllowed:true,accountTradeAllowed:true,expertTradeAllowed:true,
   demoExecutionUnlocked:true,connectorVersion:'1.4.0-ea-local',positions:[],symbolSpecs:[],
   directEntryPolicy:Direct.POLICY,tf1FixedExitVersion:'TF1_XAU_FIXED_STEPLOCK_V5'};
  const pod={...heartbeat,id:'m3pod-'+side,userId:user,tokenHash:hash,ownershipMode:'TRADER_OWNED_EA_LOCAL',lastSeenAt:enteredAt};
  store.podsByUser.set(user,pod);store.podsByToken.set(hash,pod);
  const service=createAutoTradeService({store,now:()=>enteredAt,scalpingChoices:true,localEaExecutionUserIds:[user],
   allowedDemoSymbols:Core.TRADE_SYMBOLS,commandSigningKey:'a-test-signing-key-longer-than-thirty-two-bytes'});
  const settings={capitalUsd:500,lotPerLayer:.01,layers:8,symbols:['XAUUSD'],riskAcknowledged:true};
  await store.saveSettings(user,{...settings,strategyMode:'TF15_INTRA'});
  await store.setControl(user,{desiredState:'ON',effectiveState:'ON'});
  await service.heartbeat(token,heartbeat);
  const retiredMarket=native('15',side).ingest();
  a.ok(Core.buildSetupCommand(retiredMarket,{...settings,strategyMode:'TF15_INTRA'},null,retiredMarket.receivedAt));
  a.equal((await service.dispatchMarkets([retiredMarket])).queued,0);
  a.equal((await service.state(user)).control.canEnter,false);
  await a.rejects(service.saveSettings(user,settings),e=>e.code==='SCALPING_STRATEGY_REQUIRED');
  await store.setControl(user,{desiredState:'STOPPED',effectiveState:'STOPPED'});
  await service.saveSettings(user,{...settings,scalpingTimeframe:'1'});
  await store.setControl(user,{desiredState:'ON',effectiveState:'ON'});
  await service.heartbeat(token,{...heartbeat,m3SolidVersion:'NATIVE_SOLID_M3_V1'});
  a.equal((await service.dispatchMarkets([m])).queued,0,'TF1 profile ignores M3');
  await a.rejects(service.saveSettings(user,{...settings,scalpingTimeframe:'3'}),e=>e.code==='STOP_BEFORE_STRATEGY_CHANGE');
  await store.setControl(user,{desiredState:'STOPPED',effectiveState:'STOPPED'});
  await a.rejects(service.saveSettings(user,{...settings,scalpingTimeframe:'15'}),e=>e.code==='VALIDATION_ERROR');
  await service.saveSettings(user,{...settings,scalpingTimeframe:'3'});
  a.equal((await store.getProfile(user)).scalpingTimeframe,'3');
  await store.setControl(user,{desiredState:'ON',effectiveState:'ON'});
  await service.heartbeat(token,heartbeat);
  a.equal((await service.dispatchMarkets([m])).queued,0,'EA without native M3 capability must not receive the order');
  await service.heartbeat(token,{...heartbeat,m3SolidVersion:'NATIVE_SOLID_M3_V1'});
  a.equal((await service.dispatchMarkets([m])).queued,0,'older EA must not receive the new TF3 plan');
  await service.heartbeat(token,{...heartbeat,m3SolidVersion:'NATIVE_SOLID_M3_V1',tf1FixedExitVersion:SOLID_SPLIT_LOCK});
  a.equal((await service.dispatchMarkets([m])).queued,0,'older Connector must not receive the new TF3 plan');
  await service.heartbeat(token,{...heartbeat,m3SolidVersion:'NATIVE_SOLID_M3_V1',tf1FixedExitVersion:SOLID_SPLIT_LOCK,tf3FixedExitVersion:TF3_FIXED_LOCK});
  a.equal((await service.dispatchMarkets([m])).queued,1);
  a.equal((await service.dispatchMarkets([m])).queued,0);
  const delivered=(await service.nextCommand(token)).command;
  a.ok(delivered);
  const {spawnSync}=require('node:child_process');
  const connector=spawnSync('python',['-c',"import json,sys;sys.path.insert(0,'ea-local-connector');from protocol import command_fields;print(json.dumps(command_fields(json.load(sys.stdin),{'account':'123','server':'TEST','tradeMode':'DEMO'})))"],
   {input:JSON.stringify(delivered),encoding:'utf8'});
  a.equal(connector.status,0,connector.stderr);
  const fields=JSON.parse(connector.stdout);
  a.equal(fields.executionTimeframe,'3');
  a.equal(fields.exitLockVersion,TF3_FIXED_LOCK);
  a.deepEqual(['sl','tp1','tp2','tp3'].map(k=>Number(fields[k])),[4100-sign*sl,4100+sign*tp1,4100+sign*tp2,4100+sign*tp3]);
  a.equal(require('../tf2-bar-close').confirmed({...m,time:bar,sourceBarTime:bar,confirmed:true,
   signalObservedAt:bar+period,setupMeta:{decisionBarCloseAt:bar+period}}),true);
  a.equal(require('../tf2-bar-close').confirmed({...m,time:bar,sourceBarTime:bar,confirmed:true,
   signalObservedAt:bar+60000,setupMeta:{decisionBarCloseAt:bar+60000}}),false);
 }
 a.equal(command.payload.side,side);
 a.equal(command.payload.entry,4100);
 a.equal(command.payload.layers,8);
 a.equal(command.notAfterMs,Direct.NO_DEADLINE);
 a.equal(Direct.decision({...m,waveTrend1:-sign}),null);
 a.equal(Direct.decision({...m,setupMeta:{...m.setupMeta,nativeSolid:{...m.setupMeta.nativeSolid,rsi:sign>0?75:25}}}),null);
 a.equal(Direct.decision({...m,setupMeta:{...m.setupMeta,solidEntryTick:{...m.setupMeta.solidEntryTick,trigger:'NATIVE_SOLID_SOP_ENTRY_V1'}}}),null);
});

test('Native SOLID cannot be cancelled by the removed HEMA entry filter; follow-up HEMA remains required',()=>{
 for(const tf of ['1','15']){
  const s=fs.readFileSync(`${__dirname}/../ZenCore_TF${tf}_SOP_V7.pine`,'utf8');a.match(s,/bool zc_held_colour_end = false/);a.match(s,new RegExp(`TF${tf}-NATIVE-SOLID-V7\\.${tf==='1'?'18-ORIGINAL':'1'}`));if(tf==='1')a.match(s,/and zc_entry_hema_pass/);else a.match(s,/bool zn_entry = zc_cycle_kind == "INITIAL" \?[^\n]+: \(zn_data and zc24_price_past and zn_wt and zn_hema/);
 }
});
for(const side of ['BUY','SELL'])test(`V7 ${side} delivery skips removed initial colour veto but preserves FOLLOWUP candle rule`,()=>{
 const {f,ingest,sign}=native('1',side);f.row[3]=4100+sign*.5;f.row[40]=false;const m=ingest(),d=C.createEntryDecision(m),check=require('../entry-delivery-check').checkEntryDelivery;
 a.ok(d);const payload={...d.snapshot,side,analysisSnapshot:d.snapshot};a.equal(check({payload},m,f.now).ok,true);
 const follow={...m,strategyNormal:{...m.strategyNormal,sop:{...m.strategyNormal.sop,cycleKind:'FOLLOWUP'}}};a.equal(check({payload:{...payload,analysisSnapshot:{...d.snapshot,cycleKind:'FOLLOWUP'}}},follow,f.now).reason,'TF1_HOLD_CANDLE_DIRECTION');
 a.equal(check({payload:{...payload,analysisSnapshot:{...d.snapshot,entryAuthorizedAt:f.now-61000}}},m,f.now).reason,'ENTRY_EVENT_EXPIRED');
});

for (const version of [1,2,3,4,5]) for (const side of ['BUY','SELL']) test(`Fixed XAUUSD TF1 ${side} ${version} uses signed plan levels and requires its EA capability`,async()=>{
 const {f,ingest,sign}=native('1',side);
 const S=require('../tf2-ribbon-scalping'),D=require('../pine-direct-entry');
 const [lock,risk,d1,d2,d3]=[
  [S.FIXED_LOCK,S.FIXED_RISK,2.5,4,6],
  [S.FIVE_TARGETS_LOCK,S.FIVE_TARGETS_RISK,1.5,2.5,4],
  [S.FIVE_TARGETS_V3_LOCK,S.FIVE_TARGETS_V3_RISK,1.5,3.5,4.5],
  [S.FIVE_TARGETS_V4_LOCK,S.FIVE_TARGETS_V4_RISK,1.5,3.5,4.5],
  [S.FIVE_TARGETS_V5_LOCK,S.FIVE_TARGETS_V5_RISK,1.5,3,4.5],
 ][version-1];
 Object.assign(f.row,{23:4100-sign*3,24:4100-sign*3,25:4100+sign*d1,26:4100+sign*d2,27:4100+sign*d3});
 Object.assign(f.row[66],{riskPlanVersion:risk,exitLockVersion:lock,planMode:'Fixed Distance'});
 const m=ingest(),plan={entry:4100,sl:4100-sign*3,tp1:4100+sign*d1,tp2:4100+sign*d2,tp3:4100+sign*d3};
 a.equal(m.strategyNormal.state,'READY',m.strategyNormal.reason);
 for(const key of Object.keys(plan))a.equal(m.strategyNormal.plan[key],plan[key]);
 a.equal(D.decision(m).snapshot.exitLockVersion,lock);
 a.equal(D.decision({...m,tp1:4100+sign*1.6}),null);

 const Core=require('../auto-trade-core'),{MemoryAutoTradeStore}=require('../auto-trade-store');
 const {createAutoTradeService,tokenHash}=require('../auto-trade-service');
 const settings={capitalUsd:1000,lotPerLayer:.01,layers:2,symbols:['XAUUSD'],riskAcknowledged:true};
 const store=new MemoryAutoTradeStore(),token='zcpod_'+'z'.repeat(48),hash=tokenHash(token),user='fixed-'+side;
 const heartbeat={accountFingerprint:'a'.repeat(64),accountMask:'****1234',serverMask:'****Demo',brokerMask:'****MT5',
   tradeMode:'DEMO',terminalConnected:true,terminalTradeAllowed:true,accountTradeAllowed:true,expertTradeAllowed:true,
   demoExecutionUnlocked:true,connectorVersion:'1.4.0-ea-local',positions:[],symbolSpecs:[],directEntryPolicy:'PINE_DIRECT_FILL_GAP4_V1'};
 const pod={...heartbeat,id:'pod-'+side,userId:user,tokenHash:hash,ownershipMode:'TRADER_OWNED_EA_LOCAL',lastSeenAt:f.now};
 store.podsByUser.set(user,pod);store.podsByToken.set(hash,pod);
 const svc=createAutoTradeService({store,now:()=>f.now,scalpingTimeframe:'1',localEaExecutionUserIds:[user],
   allowedDemoSymbols:Core.TRADE_SYMBOLS,commandSigningKey:'a-test-signing-key-longer-than-thirty-two-bytes'});
 await svc.saveSettings(user,settings);await store.setControl(user,{desiredState:'ON',effectiveState:'ON'});
 await svc.heartbeat(token,heartbeat);
 a.equal((await svc.dispatchMarkets([m])).queued,0);
 if(version>1){
  await svc.heartbeat(token,{...heartbeat,tf1FixedExitVersion:[S.FIXED_LOCK,S.FIVE_TARGETS_LOCK,S.FIVE_TARGETS_V3_LOCK,S.FIVE_TARGETS_V4_LOCK][version-2]});
  a.equal((await svc.dispatchMarkets([m])).queued,0);
 }
 await svc.heartbeat(token,{...heartbeat,tf1FixedExitVersion:S.FIVE_TARGETS_V5_LOCK});
 a.equal((await svc.dispatchMarkets([m])).queued,1);
 const {command}=await svc.nextCommand(token);
 a.equal(command.payload.analysisSnapshot.exitLockVersion,lock);
 a.equal(require('../pine-position-plan').valid(command),true);
 const cp=require('child_process').spawnSync('python',['-c',"import json,sys;sys.path.insert(0,'ea-local-connector');from protocol import command_fields;print(json.dumps(command_fields(json.load(sys.stdin),{'account':'123','server':'TEST','tradeMode':'DEMO'})))"],{input:JSON.stringify(command),encoding:'utf8'});
 a.equal(cp.status,0,cp.stderr);const fields=JSON.parse(cp.stdout);
 a.equal(fields.exitLockVersion,lock);
 for(const key of Object.keys(plan))a.equal(Number(fields[key]),plan[key]);
});

for(const tf of ['1','3']) for(const side of ['BUY','SELL']) test(`BTCUSD TF${tf} ${side} keeps the SOLID trigger and shares the ATR ladder across Pine consumers`,async()=>{
 const {f,sign}=native('1',side);
 const L=require('../pine-direct-entry'),entry=64000,p=Number(tf)*60000;
 const [atrPeriod,riskAtrReference,unit]=tf==='1'?[8,30.24,30.25]:[12,68.48,68.50];
 const bar=Math.floor(Date.now()/p)*p,at=bar+30000,source=entry-sign;
 Object.assign(f.batch,{timeframe:tf,feedVersion:`TF${tf}_REALTIME_V1`,emittedAt:at,confirmed:false});
 const expected={entry,sl:entry-sign*unit,tp1:entry+sign*unit,tp2:entry+sign*2*unit,
  tp3:entry+sign*3*unit,tp4:entry+sign*4*unit,tp5:entry+sign*5*unit};
 Object.assign(f.row,{0:'BTCUSD',1:bar,6:entry,10:entry-sign,11:entry,12:source,
  21:30.24,22:entry,23:expected.sl,24:expected.sl,25:expected.tp1,26:expected.tp2,27:expected.tp3});
 Object.assign(f.row[66],{setupAt:bar,solidTriggeredAt:at,sourceEntry:source,entryEvent:false,completionPrice:entry,
  entryAuthorizedAt:at,completedAt:at,planMode:`ATR${atrPeriod}`,atrPeriod,riskAtrReference,riskTick:.25,
  riskPlanVersion:L.BTC_ATR_LOCK,exitLockVersion:L.BTC_ATR_LOCK,nativeSolid:{pulse:true,barTime:bar,basis:source,rsi:50},
  solidEntryTick:{setupAt:bar-p,trigger:L.SOLID_ORIGINAL_ENTRY_TRIGGER}});
 delete require.cache[require.resolve('../tf2-ribbon-market-hub')];
 const [m]=require('../tf2-ribbon-market-hub').ingest(f.batch,at);
 a.equal(m.strategyNormal.state,'READY');
 const d=L.decision(m);
 a.equal(d.snapshot.exitLockVersion,L.BTC_ATR_LOCK);
 a.equal(d.snapshot.confirmationEvidence.atrPeriod,atrPeriod);
 a.equal(L.decision({...m,setupMeta:{...m.setupMeta,atrPeriod:tf==='1'?12:8}}),null);
 a.equal(L.decision({...m,setupMeta:{...m.setupMeta,exitLockVersion:'BTC_ATR8_STEPLOCK_V1',riskPlanVersion:'BTC_ATR8_STEPLOCK_V1',solidEntryTick:null},entryEvent:true}),null);
 a.equal(L.decision({...m,symbol:'XAUUSD'}),null);
 a.equal(L.decision({...m,tp2:expected.tp2+sign}),null);
 a.equal(L.decision({...m,setupMeta:{...m.setupMeta,riskAtrReference:unit*10}}),null);
 const setup=require('../auto-trade-core').buildSetupCommand(m,{capitalUsd:500,lotPerLayer:.01,layers:2,symbols:['BTCUSD']},null,at);
 a.ok(setup);
 const cmd={id:'btc-test',type:'PLACE_SETUP',expiresAt:L.NO_DEADLINE,payload:setup.payload};
 const plans=require('../pine-position-plan');
 a.ok(plans.valid(cmd));
 const snapshot=setup.payload.analysisSnapshot;
 const oldSnapshot={...snapshot,exitLockVersion:'BTC_ATR_STEPLOCK_V2',
  confirmationEvidence:{...snapshot.confirmationEvidence,atrPeriod:tf==='1'?14:20}};
 a.ok(plans.valid({...cmd,payload:{...cmd.payload,analysisSnapshot:oldSnapshot}}),'Keep managing positions opened before the ATR update');
 a.equal(L.decision({...m,setupMeta:{...m.setupMeta,riskPlanVersion:oldSnapshot.exitLockVersion,exitLockVersion:oldSnapshot.exitLockVersion}}),null);
 const result=require('child_process').spawnSync('python3',['-c',
  "import json,sys;sys.path.insert(0,'ea-local-connector');from protocol import command_fields;print(json.dumps(command_fields(json.load(sys.stdin),{'account':'123','server':'TEST','tradeMode':'DEMO'})))"],
  {input:JSON.stringify(cmd),encoding:'utf8'});
 a.equal(result.status,0,result.stderr);
 a.equal(JSON.parse(result.stdout).exitLockVersion,L.BTC_ATR_LOCK);
 a.deepEqual(require('../indicator-chart-core').planOverlay(m).plan,expected);
 const alerts=new (require('../analysis-alert-service').AnalysisAlerts)();alerts.ready=true;
 await alerts.record(m);
 const event=alerts.events.find(e=>e.kind==='ENTRY');
 a.deepEqual(event.telegramPlan,expected);
 const message=require('../analysis-telegram').telegramMessage(event);
 a.match(message,/BTCUSD.*V7\.18/);
 a.ok(message.includes(`USD ${unit.toFixed(2)} lagi selepas TP5`));
});
