(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ZenCoreTf1Ribbon=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const RULE='TF1_SOLID_RIBBON_V1',VERSION='NORMAL_20261001_TF1_RIBBON_V1',RISK='TF1_PINE_ATR10_MAX3_PLAN_V5';
const POLICY={feedRule:RULE,version:VERSION,entryPolicyVersion:'PINE_3TRIGGERS_3OF4_CHOP50_V3',timeframe:'1',atrPeriod:10,chartPartialAction:'CLOSE_ALL',mtf:['3', '5', '10'],mandatoryTriggers:['NATIVE_SOLID','DASHBOARD_MOVEMENT','HEMA_TREND'],minimumPassed:3,minimumTotal:4,eventMaxAgeMs:60000,checklistHemaTimeframe:'1',checklistMinimum:4,checklistMandatory:true,forecastRequired:false,chopIndexExclusiveMaximum:50,slopeFilter:false,entryPriceRangeRequired:false,planSource:'UPLOADED_PINE_NATIVE_PLAN',slAtr:1,slMinimumPrice:null,slMaximumPrice:3,tpModes:['Fixed R:R','Fibonacci'],fixedRr:[1,2,3],fibonacciRatios:[1.618,2.618,4.236],tp1Cap:null,tp1Lock:1.5,tp3Extension:3,exitLockVersion:'PINE_STEPLOCK_150_TP3_PLUS3_V1',transportMode:'TF2_SCALPING'};
const Lifecycle=typeof module==='object'&&module.exports?require('./setup-lifecycle'):rootLifecycle();
function rootLifecycle(){return globalThis.ZenCoreSetupLifecycle;}
const BarClose=typeof module==='object'&&module.exports?require('./tf2-bar-close'):globalThis.ZenCoreTf1BarClose;
const finite=x=>typeof x==='number'&&Number.isFinite(x),fresh=(x,now,maxAge=60000)=>finite(x)&&x>0&&now-x>=-5000&&now-x<=maxAge;
const RISK8='TF1_PINE_ATR8_SL3_TP1MAX3_PLAN_V6';
const RISK8_CAPS='TF1_PINE_ATR8_SL2_TP150_230_350_CAPS_V1';
const RISK8_CAPS3='TF1_PINE_ATR8_SL3_TP150_250_350_CAPS_V2';
const RISK8_CAPS4='TF1_PINE_ATR8_SL4_TP150_250_350_CAPS_V3';
const isCapped=v=>v===RISK8_CAPS||v===RISK8_CAPS3||v===RISK8_CAPS4;
const FIXED_RISK='TF1_XAU_FIXED_300_250_400_600_V1',FIXED_LOCK='TF1_XAU_FIXED_STEPLOCK_V1';
const isAtr8Risk=v=>v===RISK8||isCapped(v);
const FIVE_TARGETS_RISK='TF1_XAU_FIXED_300_150_250_400_500_700_V2',FIVE_TARGETS_LOCK='TF1_XAU_FIXED_STEPLOCK_V2';
const FIVE_TARGETS_V3_RISK='TF1_XAU_FIXED_300_150_350_450_600_800_V3',FIVE_TARGETS_V3_LOCK='TF1_XAU_FIXED_STEPLOCK_V3';
const FIVE_TARGETS_V4_RISK='TF1_XAU_FIXED_300_150_350_450_600_800_V4',FIVE_TARGETS_V4_LOCK='TF1_XAU_FIXED_STEPLOCK_V4';
const FIVE_TARGETS_V5_RISK='TF1_XAU_FIXED_300_150_300_450_600_800_V5',FIVE_TARGETS_V5_LOCK='TF1_XAU_FIXED_STEPLOCK_V5';
const SOLID_RETEST_RISK='TF1_XAU_FIXED_300_150_300_450_600_800_V6',SOLID_RETEST_LOCK='TF1_XAU_FIXED_STEPLOCK_V6';
const BTC_ATR_LOCK='BTC_ATR_STEPLOCK_V3', BTC_ATR_PREVIOUS_LOCK='BTC_ATR_STEPLOCK_V2';
const BTC_ATR_PERIODS=Object.freeze({'1':8,'3':12});
const BTC_ATR_PREVIOUS_PERIODS=Object.freeze({'1':14,'3':20});
function btcPlanPass(side,p={},meta={},timeframe,lockVersion=BTC_ATR_LOCK){
 const periods=lockVersion===BTC_ATR_LOCK?BTC_ATR_PERIODS:lockVersion===BTC_ATR_PREVIOUS_LOCK?BTC_ATR_PREVIOUS_PERIODS:null;
 const period=periods?.[timeframe];
 const sign=side==='BUY'?1:side==='SELL'?-1:0;
 const tick=meta.riskTick,atr=meta.riskAtrReference;
 if(!sign||!Number.isInteger(period)||meta.atrPeriod!==period||![tick,atr,p.entry,p.sl,p.tp1,p.tp2,p.tp3].every(x=>Number.isFinite(x)&&x>0))return false;
 const unit=Math.max(tick,Math.round(atr/tick)*tick);
 const tolerance=Math.min(tick/10,1e-6);
 return (sign>0||p.entry>6*unit)&&['sl','tp1','tp2','tp3'].every((k,i)=>Math.abs(p[k]-(p.entry+sign*unit*(i||-1)))<=tolerance);
}
const TF3_FIXED_RISK='TF3_XAU_FIXED_450_200_400_600_800_1000_V1',TF3_FIXED_LOCK='TF3_XAU_FIXED_STEPLOCK_V1';
const SOLID_SPLIT_LOCK='TF1_XAU_FIXED_STEPLOCK_V7';
const fixedPlanByLock={
 [FIXED_LOCK]:{sl:-3,tp1:2.5,tp2:4,tp3:6},
 [FIVE_TARGETS_LOCK]:{sl:-3,tp1:1.5,tp2:2.5,tp3:4},
 [FIVE_TARGETS_V3_LOCK]:{sl:-3,tp1:1.5,tp2:3.5,tp3:4.5},
 [FIVE_TARGETS_V4_LOCK]:{sl:-3,tp1:1.5,tp2:3.5,tp3:4.5},
 [FIVE_TARGETS_V5_LOCK]:{sl:-3,tp1:1.5,tp2:3,tp3:4.5},
 [SOLID_RETEST_LOCK]:{sl:-3,tp1:1.5,tp2:3,tp3:4.5},
 [SOLID_SPLIT_LOCK]:{sl:-3,tp1:1.5,tp2:3,tp3:4.5},
 [TF3_FIXED_LOCK]:{sl:-4.5,tp1:2,tp2:4,tp3:6},
};
const fixedLockOrder=[FIXED_LOCK,FIVE_TARGETS_LOCK,FIVE_TARGETS_V3_LOCK,FIVE_TARGETS_V4_LOCK,FIVE_TARGETS_V5_LOCK,SOLID_RETEST_LOCK,SOLID_SPLIT_LOCK,TF3_FIXED_LOCK];
function supportsFixedLock(capability,requested){
 const requestedIndex=fixedLockOrder.indexOf(requested);
 return requestedIndex>=0&&fixedLockOrder.indexOf(capability)>=requestedIndex;
}
function fixedLockForRisk(risk){
 return risk===FIXED_RISK?FIXED_LOCK:risk===FIVE_TARGETS_RISK?FIVE_TARGETS_LOCK:risk===FIVE_TARGETS_V3_RISK?FIVE_TARGETS_V3_LOCK:risk===FIVE_TARGETS_V4_RISK?FIVE_TARGETS_V4_LOCK:risk===FIVE_TARGETS_V5_RISK?FIVE_TARGETS_V5_LOCK:risk===SOLID_RETEST_RISK?SOLID_RETEST_LOCK:risk===TF3_FIXED_RISK?TF3_FIXED_LOCK:null;
}
function fixedLockAllowsTimeframe(lock,tf){
 if(lock===TF3_FIXED_LOCK)return tf==='3';
 return tf==='1'||(tf==='3'&&lock===FIVE_TARGETS_V5_LOCK);
}
function isFixedLock(version){return fixedLockOrder.includes(version);}
function fixedPlanPass(side,p={},lock=FIXED_LOCK){
 const sign=side==='BUY'?1:side==='SELL'?-1:0;
 return !!sign&&Number.isFinite(p.entry)&&p.entry>0&&isFixedLock(lock)&&Object.entries(fixedPlanByLock[lock])
  .every(([key,distance])=>Number.isFinite(p[key])&&p[key]>0&&Math.abs(p[key]-(p.entry+sign*distance))<=1e-6);
}
const SOLID_POLICY='PINE_SOLID_3OF4_FORECAST45_V5';
const NATIVE_POLICY='PINE_NATIVE_SOLID_ENTRY_V7';
const NEW_POLICY='PINE_SOLID_PRICE_WT_HEMA_V6';
const FORECAST_POLICY='PINE_3TRIGGERS_3OF4_FORECAST45_V4';
function nativeConfirmations(side,s={}) {
 const sign=side==='BUY'?1:side==='SELL'?-1:0,e=s.nativeSolid||{},h=s.hema1||s.hema15||{},b=s.currentBar||{};
 const dataReady=!!sign&&e.version==='NATIVE_SOLID_LABEL_V1'&&e.pulse===true&&e.barTime===b.time&&b.confirmed===true&&[s.price,s.sourceEntry,s.atrReference,e.basis,e.rsi,h.waveTrend1,h.waveTrend2].every(Number.isFinite)&&s.atrReference>0&&e.rsi>=0&&e.rsi<=100;
 const values={entry:dataReady&&sign*(s.price-s.sourceEntry)>0,basis:dataReady&&sign*(s.price-e.basis)>0,wt:dataReady&&sign*(h.waveTrend1-h.waveTrend2)>0,rsi:dataReady&&(sign>0?e.rsi<75:e.rsi>25),hema:[h.fast,h.slow].every(v=>finite(v)&&v>0)&&sign*(h.fast-h.slow)>0};
 const gates=Object.entries(values).map(([key,pass])=>({key,pass,label:{entry:'Harga lepas entry SOLID',basis:'Harga searah SMA20',wt:'WT searah',rsi:'RSI belum ekstrem',hema:'HEMA hijau BUY / merah SELL'}[key]})),passed=gates.filter(g=>g.pass).length;
 return {dataReady,gates,passed,total:5,scorePercent:passed/5*100,movement:values.wt,ribbon:values.hema,chopPass:true,checklistMandatory:false,checklistPass:true,mandatoryDirectionRemoved:false,pass:dataReady&&passed===5};
}

function confirmations(side,s={}){
 if(s.entryPolicyVersion===NATIVE_POLICY&&s.cycleKind!=='FOLLOWUP')return nativeConfirmations(side,s);
 if(s.entryPolicyVersion===NATIVE_POLICY)return confirmations(side,{...s,entryPolicyVersion:NEW_POLICY});
 if(s.entryPolicyVersion===NEW_POLICY){
  const sign=side==='BUY'?1:side==='SELL'?-1:0,h=s.hema1||{};
  const dataReady=!!sign&&[s.price,s.sourceEntry,s.atrReference,h.fast,h.slow,h.waveTrend1,h.waveTrend2].every(finite)&&s.atrReference>0;
  const values={entry:dataReady&&sign*(s.price-s.sourceEntry)>0,wt:dataReady&&sign*(h.waveTrend1-h.waveTrend2)>0,hema:dataReady&&sign*(h.fast-h.slow)>0};
  const gates=Object.entries(values).map(([key,pass])=>({key,pass,label:{entry:'Harga lepas SOLID',wt:'WT searah',hema:'HEMA searah'}[key]})),passed=gates.filter(g=>g.pass).length;
  return {dataReady,gates,passed,total:3,scorePercent:passed/3*100,movement:values.wt,ribbon:values.hema,chopPass:true,checklistMandatory:false,checklistPass:true,mandatoryDirectionRemoved:false,pass:dataReady&&passed===3};
 }

 if([FORECAST_POLICY,SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(s.entryPolicyVersion)){
  const solidOnly=[SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(s.entryPolicyVersion);
  const sign=side==='BUY'?1:side==='SELL'?-1:0,h=s.hema1||{},g=s.sopGreen,p=s.marketPower;
  const dataReady=!!sign&&[s.atrReference,s.price,s.sourceEntry].every(finite)&&s.atrReference>0&&(solidOnly||[h.fast,h.slow,h.waveTrend1,h.waveTrend2,g].every(finite)&&Number.isInteger(g)&&g>=0&&g<=5);
  const movement=dataReady&&String(s.advisor?.momentum||'').startsWith(sign===1?'Bullish':'Bearish')&&sign*(h.waveTrend1-h.waveTrend2)>0;
  const ribbon=dataReady&&sign*(h.fast-h.slow)>0;
  const f=String(s.forecast||'').toUpperCase(),powerValid=finite(p)&&p>=0&&p<=100;
  const forecast=powerValid&&(sign===1?(f.startsWith('NEUTRAL')&&p>45||f.startsWith('BULLISH')&&p>50):(f.startsWith('NEUTRAL')&&p<45||f.startsWith('BEARISH')&&p>50));
  const values={entry:dataReady&&sign*(s.price-s.sourceEntry)>0,wt:dataReady&&sign*(h.waveTrend1-h.waveTrend2)>0,sop:dataReady&&Number.isInteger(g)&&g>=4&&g<=5,forecast:dataReady&&forecast};
  const names={entry:'Harga lepas entry SOLID',wt:'WT1/WT2',sop:'Checklist Pine 4/5',forecast:'Forecast Neutral45 / BullishBearish50'};
  const gates=Object.entries(values).map(([key,pass])=>({key,label:names[key],pass})),passed=gates.filter(g=>g.pass).length;
  return {dataReady,movement,ribbon,chopPass:true,gates,passed,total:4,scorePercent:passed/4*100,mandatoryDirectionRemoved:solidOnly,checklistMandatory:true,checklistPass:values.sop,pass:dataReady&&(solidOnly||movement&&ribbon)&&passed>=3&&values.sop};
 }
 const sign=side==='BUY'?1:side==='SELL'?-1:0,h=s.hema1||{},a=s.atrReference,m=s.mtfScore,g=s.sopGreen;
 const dataReady=!!sign&&a>0&&[a,h.fast,h.slow,h.waveTrend1,h.waveTrend2,m,g,s.price,s.sourceEntry].every(finite)&&Number.isInteger(g)&&g>=0&&g<=5&&[1,3,-1,-3].includes(m);
 // Movement is the exact native mom_state expression: WT1 > WT2 ? Bullish : Bearish.
 const expectedMovement=h.waveTrend1>h.waveTrend2?'Bullish':'Bearish';
 const movement=dataReady&&String(s.advisor?.momentum||'').startsWith(expectedMovement)&&(sign===1?expectedMovement==='Bullish':expectedMovement==='Bearish');
 const ribbon=dataReady&&sign*(h.fast-h.slow)>0;
 const values={entry:dataReady&&sign*(s.price-s.sourceEntry)>0,wt:dataReady&&sign*(h.waveTrend1-h.waveTrend2)>0,sop:dataReady&&g>=4,mtf:dataReady&&sign*m>0};
 const names={entry:'Harga lepas entry SOLID',wt:'WT1/WT2',sop:'Checklist Pine 4/5',mtf:'MTF 3/5/10'};
 const gates=Object.entries(values).map(([key,pass])=>({key,label:names[key],pass})),passed=gates.filter(g=>g.pass).length;
 const chopPass=finite(s.chopIndex)&&s.chopIndex>=0&&s.chopIndex<50;
 return {dataReady,movement,ribbon,chopPass,gates,passed,total:4,scorePercent:passed/4*100,checklistMandatory:true,checklistPass:values.sop,pass:dataReady&&movement&&ribbon&&passed>=3&&chopPass&&values.sop};
}
function planPass(side,p={},s={}){
 if(s.riskPlanVersion===BTC_ATR_LOCK)return s.symbol==='BTCUSD'&&s.entryPolicyVersion===NATIVE_POLICY&&s.planMode===`ATR${s.atrPeriod}`&&btcPlanPass(side,p,s,s.tf?.replace(/m$/,''));
 const fixedLock=fixedLockForRisk(s.riskPlanVersion);
 if(fixedLock)return s.entryPolicyVersion===NATIVE_POLICY&&s.atrPeriod===8&&s.planMode==='Fixed Distance'&&fixedPlanPass(side,p,fixedLock);
 const sign=side==='BUY'?1:side==='SELL'?-1:0,a=s.riskAtrReference;
 if(!sign||![a,p.entry,p.sl,p.tp1,p.tp2,p.tp3].every(x=>finite(x)&&x>0)||!['Fixed R:R','Fibonacci'].includes(s.planMode))return false;
 if(isAtr8Risk(s.riskPlanVersion)&&(s.atrPeriod!==8||![SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(s.entryPolicyVersion)))return false;
 const capped=isCapped(s.riskPlanVersion),updated=[RISK8_CAPS3,RISK8_CAPS4].includes(s.riskPlanVersion);
 const sl=p.entry-sign*Math.min(a,s.riskPlanVersion===RISK8_CAPS4?4:capped&&!updated?2:3);
 const targets=s.planMode==='Fibonacci'?[1.618,2.618,4.236].map(r=>sl+(p.entry-sl)*r):[1,2,3].map(r=>p.entry+sign*a*r);
 if(capped)targets.forEach((v,i)=>{targets[i]=p.entry+sign*Math.min(Math.abs(v-p.entry),[1.5,updated?2.5:2.3,3.5][i]);});
 else if(s.riskPlanVersion===RISK8)targets[0]=p.entry+sign*Math.min(Math.abs(targets[0]-p.entry),3);
 return Math.abs(p.sl-sl)<=1e-6&&['tp1','tp2','tp3'].every((k,i)=>Math.abs(p[k]-targets[i])<=1e-6);
}
const CANDLE_VERSION='TF1_NATIVE_CANDLE_DIRECTION_V1';
function entryCandleProof(d={}){
 const version=d.setupMeta?.entryCandleVersion;
 if(!version)return null;
 const time=d.sourceBarTime??d.time;
 return {version,...(String(d.timeframe)==='3'?{timeframe:'3'}:{}),barTime:time,closedAt:time+(String(d.timeframe)==='3'?180000:60000),observedAt:d.signalObservedAt,open:d.open,close:d.close,indicatorAligned:d.normal3Sop4,confirmed:d.confirmed===true};
}
function candlePass(e,side,time){
 const sign=side==='BUY'?1:side==='SELL'?-1:0;
 return !!sign&&e?.version===CANDLE_VERSION&&e.confirmed===true&&e.indicatorAligned===true&&e.barTime===time&&[e.barTime,e.closedAt,e.observedAt,e.open,e.close].every(finite)&&e.barTime>0&&e.open>0&&e.close>0&&e.closedAt===e.barTime+(e.timeframe==='3'?180000:60000)&&e.observedAt>=e.closedAt-1000&&e.observedAt-e.closedAt<=60000&&sign*(e.close-e.open)>0;
}
function strategy(d={},now=Date.now()){
 const m=d.setupMeta||{},side=m.solidSide,h=d.hemaConfirmation?.tf1||{},ai=m.dashboardAi||{};
 const solid=m.entryRuleVersion===RULE&&m.solidHoldActive===true&&m.solidClosedAt==null&&finite(m.solidTriggeredAt)&&m.solidTriggeredAt>0&&m.solidTriggeredAt<=d.signalObservedAt&&fresh(d.signalObservedAt,now,60000)&&fresh(d.receivedAt,now);
 const tf=String(d.timeframe)==='3'?3:1, period=tf*60000;
 const entryCandle=entryCandleProof(d);
 const s={symbol:d.symbol,tf:tf+'m',currentBar:{time:d.time,open:d.open,high:d.high,low:d.low,close:d.close,confirmed:d.confirmed===true},entryCandle,entrySafety:m.entrySafety,decisionTimingVersion:m.decisionTimingVersion,decisionBarCloseAt:m.decisionBarCloseAt,reentryPolicyVersion:m.reentryPolicyVersion,lifecycleVersion:m.lifecycleVersion,cycleKind:m.cycleKind,sourceSetupAt:m.sourceSetupAt,reentryContext:m.reentryContext,nativeSolid:m.nativeSolid,entryPolicyVersion:m.entryPolicyVersion,planMode:m.planMode,solid,solidHoldActive:solid,solidClosedAt:m.solidClosedAt??null,triggerAt:m.solidTriggeredAt,qualifiedAt:m.completedAt,signalObservedAt:d.signalObservedAt,sourceEntry:m.sourceEntry,price:d.normal3Close,atrReference:d.normal3Atr,riskAtrReference:m.riskAtrReference,riskTick:m.riskTick,riskStructure:m.riskStructure,riskPlanVersion:m.riskPlanVersion,atrPeriod:m.atrPeriod,chopIndex:d.chopIndex,mtfScore:ai.mtfScore,sopGreen:[1,2,3,4,5].filter(i=>d['normal3Sop'+i]===true).length,forecast:String(d.normal3Forecast||'').toUpperCase(),marketPower:d.normal3MarketPower,hema1:{...h,waveTrend1:d.waveTrend1,waveTrend2:d.waveTrend2,mode:h.fast>h.slow?'BUY':h.fast<h.slow?'SELL':'NEUTRAL'},advisor:ai,eaEntryCompatible:true};
 if(tf===3)s.hema3=s.hema1;
 const c=confirmations(side,s),p={side,entry:d.normal3Entry,sl:d.initialSl,tp1:d.tp1,tp2:d.tp2,tp3:d.tp3,entryAnchor:'SOP_COMPLETION_PRICE_V1'};
 const fixedLock=fixedLockForRisk(m.riskPlanVersion);
 const fixedMode=m.entryPolicyVersion===NATIVE_POLICY&&fixedLock!==null&&fixedLockAllowsTimeframe(fixedLock,String(tf))&&m.exitLockVersion===fixedLock;
 const btcMode=d.symbol==='BTCUSD'&&m.atrPeriod===BTC_ATR_PERIODS[tf]&&m.riskPlanVersion===BTC_ATR_LOCK&&m.exitLockVersion===BTC_ATR_LOCK;
 const valid=[POLICY.entryPolicyVersion,FORECAST_POLICY,SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(m.entryPolicyVersion)&&((m.atrPeriod===10&&m.riskPlanVersion===RISK)||(m.atrPeriod===8&&(isAtr8Risk(m.riskPlanVersion)&&[SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(m.entryPolicyVersion)||fixedMode))||btcMode)&&m.solidEligible===true&&finite(m.completedAt)&&m.completedAt>=m.solidTriggeredAt&&m.completedAt<=d.signalObservedAt&&m.completionPrice===p.entry&&planPass(side,p,s)&&([FORECAST_POLICY,SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(m.entryPolicyVersion)||JSON.stringify(ai.dashboard?.mtfTimeframes)===JSON.stringify(POLICY.mtf));
 const followup=Lifecycle.supported(m.lifecycleVersion)&&m.cycleKind==='FOLLOWUP';
 const reentryPass=!followup||!!Lifecycle.reentry(side,s,m.reentryContext?.parentQualifiedAt,d.signalObservedAt);
 const expired=finite(m.completedAt)&&now-m.completedAt>60000;
 const closePass=m.decisionTimingVersion!=='TF1_BAR_CLOSE_V1'||!!BarClose?.confirmed(d);
 const safetyPass=m.entryPolicyVersion===NATIVE_POLICY||!m.entrySafety||requireSafety(m.entrySafety,side,d.time);
 const candleReady=m.entryPolicyVersion===NATIVE_POLICY&&m.cycleKind==='INITIAL'||!entryCandle||candlePass(entryCandle,side,d.time);
  const newProtocol=![NEW_POLICY,NATIVE_POLICY].includes(m.entryPolicyVersion)||(m.lifecycleVersion===Lifecycle.NEW_VERSION&&['INITIAL','FOLLOWUP'].includes(m.cycleKind)&&d.confirmed===true&&Number.isFinite(d.time)&&d.signalObservedAt>=d.time+period-1000&&d.signalObservedAt-d.time-period<=60000&&((m.riskPlanVersion===RISK8_CAPS4||fixedMode)&&m.atrPeriod===8||btcMode)&&(m.entryPolicyVersion===NATIVE_POLICY||m.entryCandleVersion===CANDLE_VERSION&&!!m.entrySafety)&&m.decisionTimingVersion==='TF1_BAR_CLOSE_V1');
 const ready=newProtocol&&candleReady&&safetyPass&&solid&&c.pass&&valid&&reentryPass&&!expired&&closePass;
 const lifecycleState=Lifecycle.describe({solid,confirmations:candleReady&&safetyPass&&c.pass&&valid&&reentryPass,completedAt:m.completedAt,observedAt:d.signalObservedAt,now,event:d.entryEvent===true,cycleKind:m.cycleKind});
 return {mode:'NORMAL',entrySopVersion:tf===3?'NORMAL_20261001_TF3_RIBBON_V1':VERSION,tf:tf+'m',side,lifecycleState,state:ready?'READY':'WAIT',solid,entryType:followup?'REENTRY':'SOLID_ENTRY',plan:valid?p:null,sop:{...s,...c,nativeM3:tf===3,requiredPassed:m.entryPolicyVersion===NEW_POLICY?3:3},reason:![POLICY.entryPolicyVersion,FORECAST_POLICY,SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(m.entryPolicyVersion)?'Versi polisi Pine belum disokong':m.entryPolicyVersion===NEW_POLICY?(!newProtocol?'Versi SOP V6 atau bukti candle tidak lengkap':!solid?'Tunggu SOLID aktif dan data segar':!c.pass?'Tunggu syarat wajib: harga, WT dan HEMA searah':!valid?'Pelan ATR/SL/TP V6 tidak sah':!reentryPass?'Tunggu rehat harga dan sambungan selepas posisi tutup':expired?'Event entry luput':!candleReady?'Tunggu candle ZenCore tutup searah':!safetyPass?'Sekat entry: ATR luar julat + pertukaran arah':!closePass?'Tunggu candle TF1 tutup':'SOP V6 lengkap — SOLID, harga, WT dan HEMA'):!candleReady?'HOLD '+side+' — tunggu candle '+(side==='BUY'?'bullish':'bearish')+' ZenCore dan arah badan sepadan selepas tutup':!safetyPass?'Sekat entry TF1 — ATR luar julat + minimum 2 pertukaran arah':!closePass?'Tunggu candle TF1 tutup':expired?'Event luput — tunggu pullback dan momentum untuk setup baharu':!reentryPass?'Re-entry tunggu pullback dan momentum kuat':ready?'SOLID '+side+' TF1 — SOP '+c.passed+'/4 lengkap':!solid?'Tunggu SOLID TF1 aktif dan data segar':!c.mandatoryDirectionRemoved&&!c.movement?'Movement dashboard tidak searah SOLID':!c.mandatoryDirectionRemoved&&!c.ribbon?'HEMA Trend tidak searah SOLID':!c.chopPass?'Entry ditolak — Chop Index mesti bawah 50':!c.checklistPass?'Checklist Pine wajib minimum 4/5 — semasa '+s.sopGreen+'/5':!valid?'Tunggu pelan ATR'+(isAtr8Risk(s.riskPlanVersion)?'8':'10')+' daripada harga entry yang sah':'Tunggu SOP '+c.passed+'/4'};
}
function requireSafety(e,side,time){return typeof module==='object'&&module.exports?require('./tf2-entry-safety').allowed(e,side,time):!!e&&e.version==='TF1_ATR_REVERSALS_V2'&&e.ready===true&&e.barTime===time&&Number.isFinite(e.atr)&&e.atr>0&&Number.isInteger(e.flips)&&e.flips>=0&&e.flips<=5&&e.chopBlocked===false&&!(e.flips>=2&&(e.atr>4.5||e.atr<1.5));}
function entryDecision(m={},now=Date.now()){
 if(typeof process!=='undefined'&&/^(1|true|yes|on)$/i.test(process.env.ZENCORE_ENTRY_SIGNALS_PAUSED||''))return null;
 const tf=String(m.timeframe),version=tf==='3'?'NORMAL_20261001_TF3_RIBBON_V1':VERSION;
 const n=m.strategyNormal||{},s=n.sop||{},p=n.plan||{},c=confirmations(n.side,s),a=m.entryAuthorizedAt;
 if(Lifecycle.supported(s.lifecycleVersion)&&s.cycleKind==='FOLLOWUP'&&!Lifecycle.reentry(n.side,s,s.reentryContext?.parentQualifiedAt,m.signalObservedAt))return null;
 if(s.entryPolicyVersion!==NATIVE_POLICY&&s.entrySafety&&!requireSafety(s.entrySafety,n.side,m.sourceBarTime??m.time))return null;
 const candle=entryCandleProof(m)||s.entryCandle;
 if(!(s.entryPolicyVersion===NATIVE_POLICY&&s.cycleKind==='INITIAL')&&candle&&!candlePass(candle,n.side,m.sourceBarTime??m.time))return null;
 if(!(s.entryPolicyVersion===NATIVE_POLICY&&s.cycleKind==='INITIAL')&&s.entryCandle&&!candlePass(s.entryCandle,n.side,m.sourceBarTime??m.time))return null;
 if([NEW_POLICY,NATIVE_POLICY].includes(s.entryPolicyVersion)&&strategy(m,now).state!=='READY')return null;
 const authorizationMatches=m.entryDeliveryVersion==='FIXED_EVENT_RETRY_V1'?a===s.qualifiedAt&&a<=m.signalObservedAt:a===m.signalObservedAt;
 if(m.symbol!=='XAUUSD'||!['1','3'].includes(tf)||n.tf!==tf+'m'||n.entrySopVersion!==version||n.state!=='READY'||!n.solid||!s.solidHoldActive||s.solidClosedAt!=null||!c.pass||!planPass(n.side,p,s)||![POLICY.entryPolicyVersion,FORECAST_POLICY,SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(s.entryPolicyVersion)||!(s.riskPlanVersion===RISK||fixedLockForRisk(s.riskPlanVersion)||isAtr8Risk(s.riskPlanVersion)&&s.atrPeriod===8&&[SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(s.entryPolicyVersion))||m.feedChannel!=='EXECUTION'||m.feedUpdateVersion!=='SPLIT_CHANNEL_BOOTSTRAP_V2'||m.entryEvent!==true||!authorizationMatches||!fresh(a,now,60000)||!fresh(m.receivedAt,now)||!finite(s.triggerAt)||!finite(s.qualifiedAt)||s.qualifiedAt<s.triggerAt||s.qualifiedAt>a||a-s.qualifiedAt>60000||!finite(m.price))return null;
 if(s.decisionTimingVersion==='TF1_BAR_CLOSE_V1'&&!BarClose?.confirmed(m))return null;
 const snapshot={decisionTimingVersion:s.decisionTimingVersion||null,decisionBarCloseAt:s.decisionBarCloseAt||null,contractVersion:'ZENCORE_ANALYSIS_EXECUTION_V1',decision:'ENTRY_AUTHORIZED',decisionOwner:'ZENCORE_ANALYSIS',strategy:'NORMAL_3M_SOP_V32',schemaVersion:'32.3-EXIT-STEPLOCK',symbol:m.symbol,side:n.side,executionTimeframe:tf,entry:p.entry,sl:p.sl,tp1:p.tp1,tp2:p.tp2,tp3:p.tp3,setupKey:m.setupKey,signalObservedAt:m.signalObservedAt,sourceReceivedAt:m.receivedAt,lifecycleVersion:s.lifecycleVersion||null,cycleKind:s.cycleKind||'INITIAL',sourceSetupAt:s.sourceSetupAt||null,triggerAt:s.triggerAt,qualifiedAt:s.qualifiedAt,entryAuthorizedAt:a,entryDeliveryVersion:m.entryDeliveryVersion||null,analysisSopVersion:version,...([FORECAST_POLICY,SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(s.entryPolicyVersion)?{qualificationPolicyVersion:s.entryPolicyVersion}:{}),entryPolicyVersion:POLICY.entryPolicyVersion,planMode:s.planMode,exitLockVersion:fixedLockForRisk(s.riskPlanVersion)||POLICY.exitLockVersion,confirmationEvidence:{...(s.entryCandle?{entryCandle:JSON.parse(JSON.stringify(s.entryCandle))}:{}),...(s.entrySafety?{entrySafety:JSON.parse(JSON.stringify(s.entrySafety))}:{}),signalObservedAt:m.signalObservedAt,triggerAt:s.triggerAt,qualifiedAt:s.qualifiedAt,sopGreen:s.sopGreen,chopIndex:s.chopIndex,chopIndexExclusiveMaximum:[FORECAST_POLICY,SOLID_POLICY,NEW_POLICY,NATIVE_POLICY].includes(s.entryPolicyVersion)?null:50,forecast:s.forecast,marketPower:s.marketPower,hemaOwn:s.hema1.mode,mtfScore:s.mtfScore,atrPeriod:isAtr8Risk(s.riskPlanVersion)?8:10,...(isAtr8Risk(s.riskPlanVersion)?{riskPlanVersion:s.riskPlanVersion,...(isCapped(s.riskPlanVersion)?{tp1MaximumPrice:1.5,tp2MaximumPrice:[RISK8_CAPS3,RISK8_CAPS4].includes(s.riskPlanVersion)?2.5:2.3,tp3MaximumPrice:3.5,slMaximumPrice:s.riskPlanVersion===RISK8_CAPS4?4:s.riskPlanVersion===RISK8_CAPS3?3:2}:{tp1MaximumPrice:3})}:{}),riskAtrReference:s.riskAtrReference,riskStructure:s.riskStructure,riskTick:s.riskTick,gates:c.gates.map(g=>({key:g.key,passed:g.pass}))}};
 return {signalKey:['ZENCORE_ANALYSIS_EXECUTION_V1',tf,m.symbol,n.side,p.entry,m.setupKey].join('|'),snapshot};
}
return {BTC_ATR_LOCK,BTC_ATR_PREVIOUS_LOCK,btcPlanPass,FIXED_RISK,FIXED_LOCK,FIVE_TARGETS_RISK,FIVE_TARGETS_LOCK,FIVE_TARGETS_V3_RISK,FIVE_TARGETS_V3_LOCK,FIVE_TARGETS_V4_RISK,FIVE_TARGETS_V4_LOCK,FIVE_TARGETS_V5_RISK,FIVE_TARGETS_V5_LOCK,SOLID_RETEST_RISK,SOLID_RETEST_LOCK,SOLID_SPLIT_LOCK,TF3_FIXED_RISK,TF3_FIXED_LOCK,fixedLockAllowsTimeframe,supportsFixedLock,fixedLockForRisk,isFixedLock,fixedPlanPass,NATIVE_POLICY,RULE,VERSION,RISK,RISK8,RISK8_CAPS,RISK8_CAPS3,RISK8_CAPS4,POLICY,FORECAST_POLICY,SOLID_POLICY,NEW_POLICY,CANDLE_VERSION,entryCandleProof,candlePass,confirmations,planPass,strategy,entryDecision};
});
