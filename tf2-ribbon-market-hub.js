'use strict';
const S=require('./tf2-ribbon-scalping');
function decode(row,batch){
  if(!Array.isArray(row)||row.length<61)return null;
  const versionedManagement=['1','3'].includes(String(batch.timeframe))&&batch.feedUpdateVersion==='SPLIT_CHANNEL_BOOTSTRAP_V2'&&[S.RULE].includes(row[66]?.entryRuleVersion);
  const managementBlocked=versionedManagement?require('./tf2-ribbon-live-management').block(row,batch):batch.confirmed===false;
  const [symbol,time,barIndex,open,high,low,close,ema9,ema20,ema50,hema20,hema40,basis,waveTrend1,waveTrend2,rsi,chopIndex,relativeVolume,globalTrend,setupProbability,confluenceStars,atr,entry,initialSl,activeSl,tp1,tp2,tp3,tradeActive,tradeIsBuy,tp1Hit,tp2Hit,tp3Hit,slHit,normal3Side,normal3Solid,normal3PricePastEntry,normal3Sop1,normal3Sop2,normal3Sop3,normal3Sop4,normal3Sop5,normal3Forecast,normal3MarketPower,normal5Position,normal5Close,normal5Hema20,normal5Hema40,positionExitStage,positionExitAction,exitPartialArmed,exitOppositeYellow,exitRemainingPct,exitYellowType,exitCloseType,exitReason,slLockStage,slLockLabel,slMoveAction,slMoveTriggered,action,normal3PriceCrossEntry,normal3ReentrySignal,normal3ReentrySide,normal3ReentryHemaPass]=row;
  return{
    schemaVersion:batch.schemaVersion||'32.3-EXIT-STEPLOCK',
    ...(['HEMA1_LIVE_V1'].includes(row[65]?.version)?{hemaConfirmation:row[65]}:{}),
    source:'ZenCore AI Dashboard Pro + Alerts',feedUpdateVersion:batch.feedUpdateVersion,feedChannel:batch.feedChannel,entryAuthorizedAt:row[66]?.entryAuthorizedAt,entryDeliveryVersion:row[66]?.entryDeliveryVersion,feedVersion:batch.feedVersion,feedType:'MULTI_PAIR_BATCH',confirmed:batch.confirmed!==false,entryEvent:row[66]?.entryEvent,setupMeta:row[66],nativeChartExitAll:!managementBlocked&&batch.feedChannel==='EXECUTION'&&[S.POLICY.entryPolicyVersion,'PINE_3TRIGGERS_4OF5_V2','PINE_3TRIGGERS_3OF4_FORECAST45_V4','PINE_SOLID_3OF4_FORECAST45_V5','PINE_SOLID_PRICE_WT_HEMA_V6','PINE_NATIVE_SOLID_ENTRY_V7'].includes(row[66]?.entryPolicyVersion)&&row[66]?.nativeExitAll===true,setupKey:row[66]?.setupAt?`TF${batch.timeframe}|${symbol}|${normal3Side}|${row[66].setupAt}`:null,signalObservedAt:Number(batch.emittedAt)||null,tpMode:batch.tpMode,
    symbol,timeframe:String(batch.timeframe||'1'),time,barIndex,open,high,low,close,ema9,ema20,ema50,
    hemaFast:hema20,hemaSlow:hema40,hema20,hema40,basis,waveTrend1,waveTrend2,rsi,
    chopIndex,relativeVolume,globalTrend,setupProbability,confluenceStars,atr,action,
    entry,sl:initialSl,initialSl,activeSl,tp1,tp2,tp3,tradeActive,tradeIsBuy,tp1Hit,tp2Hit,tp3Hit,slHit,
    normalSopVersion:row.length>=65&&batch.schemaVersion==='32.3-EXIT-STEPLOCK'?'32.4':'32.0',normal3Side,normal3Solid,normal3PricePastEntry,normal3PriceCrossEntry,normal3ReentrySignal,normal3ReentrySide,normal3ReentryHemaPass,
    normal3Sop1,normal3Sop2,normal3Sop3,normal3Sop4,normal3Sop5,
    normal3Forecast,normal3MarketPower,normal3Entry:entry,normal3Close:close,normal3Atr:atr,
    normal5Position,normal5Close,normal5Hema20,normal5Hema40,
    positionExitStage,positionExitAction:managementBlocked?'IDLE':positionExitAction,exitPartialArmed,exitOppositeYellow,exitRemainingPct,
    exitYellowType,exitCloseType,exitReason,slLockStage,slLockLabel,slMoveAction,slMoveTriggered:managementBlocked?false:slMoveTriggered
  };
}

const entries=new Map(), channels=new Map();
function ingest(batch,now=Date.now()){
 const out=[];
 const directBatch=batch?.feedChannel==='EXECUTION'&&batch.markets?.some(r=>r?.[66]?.entryPolicyVersion==='PINE_NATIVE_SOLID_ENTRY_V7'&&r[66].entryEvent===true);
 const tf=String(batch?.timeframe);
 if(!['1','3'].includes(tf)||batch?.feedVersion!==`TF${tf}_REALTIME_V1`||batch.schemaVersion!=='32.3-EXIT-STEPLOCK'||batch.feedUpdateVersion!=='SPLIT_CHANNEL_BOOTSTRAP_V2'||!['EXECUTION','DASHBOARD'].includes(batch.feedChannel)||!Array.isArray(batch.markets)||!Number.isFinite(batch.emittedAt)||(!directBatch&&now-batch.emittedAt>60000)||now-batch.emittedAt< -5000)return out;
 for(const row of batch.markets){
  if(!Array.isArray(row)||row.length!==67||(row[0]!=='XAUUSD' && !(row[66]?.entryPolicyVersion==='PINE_NATIVE_SOLID_ENTRY_V7' && /^[A-Z0-9][A-Z0-9._#&+!-]{0,31}$/.test(row[0])))||row[65]?.version!=='HEMA1_LIVE_V1'||row[66]?.entryRuleVersion!==S.RULE)continue;
  const d=decode(row,batch);if(!d||!Number.isFinite(d.time)||!Number.isFinite(d.close))continue;
  const marketKey=d.symbol+'|'+tf, channelKey=marketKey+'|'+batch.feedChannel;
  const prev=channels.get(channelKey);if(prev&&(d.time<prev.sourceBarTime||d.signalObservedAt<=prev.signalObservedAt)&&!require('./pine-direct-entry').isEvent(d))continue;
  d.receivedAt=now;
  // Pine may recalculate the closing tick after sending its entry pulse.
  // Keep the original authorization when an otherwise identical close snapshot
  // immediately clears that pulse. Never carry it into a new candle/plan/exit.
  if(prev&&prev.entryEvent===true&&d.entryEvent===false&&prev.confirmed&&d.confirmed&&
    d.feedChannel==='EXECUTION'&&d.time===prev.sourceBarTime&&
    d.signalObservedAt-prev.signalObservedAt<=1000&&d.setupKey===prev.setupKey&&
    d.setupMeta?.completedAt===prev.setupMeta?.completedAt&&
    d.setupMeta?.decisionTimingVersion==='TF1_BAR_CLOSE_V1'&&
    d.setupMeta?.decisionBarCloseAt===prev.setupMeta?.decisionBarCloseAt&&
    d.close===prev.close&&d.entry===prev.entry&&d.sl===prev.sl&&
    d.tp1===prev.tp1&&d.tp2===prev.tp2&&d.tp3===prev.tp3&&
    d.positionExitAction===prev.positionExitAction&&d.nativeChartExitAll===prev.nativeChartExitAll&&
    S.entryDecision(prev,now)&&S.strategy(d,now).state==='READY')continue;
  const n=S.strategy(d,now);
  if(d.symbol==='BTCUSD' && d.setupMeta?.entryPolicyVersion==='PINE_NATIVE_SOLID_ENTRY_V7'){
   const side=d.setupMeta.solidSide, sign=side==='BUY'?1:side==='SELL'?-1:0;
   const [entry,sl,tp1,tp2,tp3]=[d.normal3Entry,d.initialSl,d.tp1,d.tp2,d.tp3];
   if(![d.setupMeta.riskPlanVersion,d.setupMeta.exitLockVersion].includes(S.BTC_ATR_LOCK)&&sign && [entry,sl,tp1,tp2,tp3].every(x=>Number.isFinite(x)&&x>0) &&
      [entry-sl,tp1-entry,tp2-tp1,tp3-tp2].every(x=>sign*x>0)){
    n.plan={side,entry,sl,tp1,tp2,tp3};
   }
   if(n.plan&&require('./pine-direct-entry').decision(d))n.state='READY';
  }
  const m={...d,price:d.close,sourceBarTime:d.time,feedMode:batch.confirmed?'BAR-CLOSE':'INTRABAR',strategyNormal:n,positionManagement:{action:d.nativeChartExitAll?'EXIT_ALL':d.positionExitAction,reason:d.nativeChartExitAll?'Native chart close signal':d.exitReason,slMoveTriggered:d.slMoveTriggered,slMoveAction:d.slMoveAction,activeSl:d.activeSl,slLockLabel:d.slLockLabel}};
  require('./indicator-chart-history').history.observe(m,now);
  if(!prev||m.signalObservedAt>prev.signalObservedAt)channels.set(channelKey,m);
  const current=entries.get(marketKey);
  // A separate Dashboard instance can complete the same source at another tick.
  // Never replace the execution identity/plan with its independently timed copy.
  if(!current||(m.feedChannel==='EXECUTION'&&(current.feedChannel!=='EXECUTION'||m.signalObservedAt>=current.signalObservedAt))||(current.feedChannel!=='EXECUTION'&&m.signalObservedAt>=current.signalObservedAt))entries.set(marketKey,m);
  out.push(m);
 }
 return out;
}
function markets(){return [...entries.values()].filter(m=>Date.now()-m.receivedAt<=18000000);}
// Analysis can follow either channel; order dispatch retains markets()' execution cache.
function analysisMarkets(now=Date.now()){
 const latest=new Map();
 for(const m of channels.values()){
  if(now-m.receivedAt>18000000)continue;
  const key=m.symbol+'|'+m.timeframe,old=latest.get(key);
  if(!old||m.signalObservedAt>old.signalObservedAt||m.signalObservedAt===old.signalObservedAt&&m.receivedAt>old.receivedAt)latest.set(key,m);
 }
 return [...latest.values()];
}
module.exports={ingest,markets,analysisMarkets};
