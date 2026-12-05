'use strict';
const Direct = require('./pine-direct-entry');
// Match the authenticated webhook source window. The MT5 order window is separate.
const ORIGINAL_SIGNAL_WINDOW_MS = 30000;
const {FIVE_TARGETS_V5_LOCK,TF3_FIXED_LOCK} = require('./tf2-ribbon-scalping');
const { createEntryDecision, createManagementDecision } = require('./analysis-execution-contract');
function signals(m, now = Date.now()) {
  const scoped=/^NORMAL_20261001_/.test(m.strategyNormal?.entrySopVersion||'');
  const tf=String(m.timeframe||(scoped?'':'1')).replace(/m$/, '');
  if(scoped && (!['1','3','15'].includes(tf) || m.strategyNormal?.tf!==tf+'m'))return null;
  const time = Number(m.receivedAt);
  if (!time || time > now + 30000 || now - time > 180000) return null;
  const originalTick = m.setupMeta?.solidEntryTick?.trigger === Direct.SOLID_ORIGINAL_ENTRY_TRIGGER;
  let entry = (originalTick || m.symbol==='BTCUSD' ? Direct.decision(m) : createEntryDecision(m))?.snapshot;
  if(originalTick && entry && (time-entry.entryAuthorizedAt>ORIGINAL_SIGNAL_WINDOW_MS ||
     /^(1|true|yes|on)$/i.test(process.env.ZENCORE_ENTRY_SIGNALS_PAUSED||'')))entry=null;
  const originalSolid = originalTick && entry ? {
    setupAt: entry.solidEntryTick.setupAt,
    authorizedAt: entry.entryAuthorizedAt,
    sourceEntry: m.setupMeta.sourceEntry,
    basis: m.setupMeta.nativeSolid.basis,
    rsi: m.setupMeta.nativeSolid.rsi,
    wt1: m.waveTrend1,
    wt2: m.waveTrend2
  } : null;
  const setupKey = originalSolid ? `TF${tf}|${m.symbol}|${entry.side}|${originalSolid.setupAt}` : entry?.setupKey || m.setupKey || null;
  const tf3Fixed = entry?.exitLockVersion === TF3_FIXED_LOCK;
  const btcAtr = entry?.exitLockVersion === Direct.BTC_ATR_LOCK;
  const fiveTargets = btcAtr || tf3Fixed || entry?.exitLockVersion === FIVE_TARGETS_V5_LOCK;
  const sign = entry?.side === 'BUY' ? 1 : -1;
  const close = createManagementDecision(m)?.snapshot.actions.find(a => a.type === 'CLOSE_PERCENT');
  const items = [];
  const entryType=String(m.strategyNormal?.entryType||'');
  const reentry=!originalSolid&&/^(?:(?:NORMAL|HIGH)_)?REENTRY$/.test(entryType);
  if (entry) items.push({kind:'ENTRY', signature:`${entry.side}|${entry.entry}|${entry.sl}${reentry?`|${entryType}|${m.sourceBarTime||''}`:''}${setupKey?`|SETUP:${setupKey}`:''}`, side:entry.side,
    ...(originalSolid ? {telegramOriginalSolid: originalSolid} : {}),
    ...(fiveTargets ? {telegramPlan: {
      entry: entry.entry, sl: entry.sl, tp1: entry.tp1, tp2: entry.tp2, tp3: entry.tp3,
      tp4: entry.entry + sign*(btcAtr ? 4*Math.abs(entry.tp1-entry.entry) : tf3Fixed ? 8 : 6), tp5: entry.entry + sign*(btcAtr ? 5*Math.abs(entry.tp1-entry.entry) : tf3Fixed ? 10 : 8)
    }} : {}),
    setupKey,entryType:reentry?entryType:'SOLID_ENTRY',sourceBarTime:m.sourceBarTime||null,
    message:`${m.symbol} • TF${tf} • ${String(m.strategyNormal?.entryType||'').includes('REENTRY')?'RE-ENTRY':'ENTRY'} ${entry.side}\nEntry: ${entry.entry} | SL: ${entry.sl}\nTP1: ${entry.tp1} | TP2: ${entry.tp2} | TP3: ${entry.tp3}`});
  if (close) items.push({kind:'CLOSE', setupKey:m.setupKey||null,signature:close.reason, percent:close.percent,
    message:`${m.symbol} • TF${tf} • ${close.percent === 50 ? 'CLOSE 50%' : close.reason === 'EXIT_REMAINING' ? 'CLOSE BAKI' : 'CLOSE SEMUA'}\n${String(m.positionManagement.reason || close.reason).slice(0,180)}`});
  return {symbol:m.symbol,timeframe:tf,time,entry:items.find(x=>x.kind==='ENTRY')?.signature||'',close:items.find(x=>x.kind==='CLOSE')?.signature||'',items};
}
// Dashboard and Execution can arrive in the same millisecond. Only a
// newly authorized entry may advance an equal-timestamp idle snapshot.
function advances(previous, next) {
  return !!next && (!previous || next.time > previous.time ||
    (next.time === previous.time && !!next.entry && !previous.entry && !previous.close));
}
function transitions(previous, next) {
  if (!advances(previous,next)) return [];
  return next.items.filter(x=> (!previous || previous[x.kind.toLowerCase()] !== x.signature) &&
    (next.time !== previous?.time || x.kind === 'ENTRY'))
    .map(({signature,...x})=>({...x,symbol:next.symbol,time:next.time,timeframe:next.timeframe}));
}
const defaults = () => ({popup:true,sound:true,telegramEnabled:false,telegramId:'',verified:false});
module.exports = {signals,transitions,defaults,advances};

