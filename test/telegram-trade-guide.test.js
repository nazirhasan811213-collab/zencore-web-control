'use strict';
const test=require('node:test'),a=require('node:assert/strict'),G=require('../telegram-trade-guide'),{AnalysisAlerts}=require('../analysis-alert-service'),{telegramMessage}=require('../analysis-telegram');
const start=Date.UTC(2026,9,27,2,0),market=(tf,t=start)=>({symbol:'XAUUSD',timeframe:tf,strategyNormal:{sop:{nativeM3:tf==='3'}},signalObservedAt:t,price:101,hema20:100,hema40:99,waveTrend1:4,waveTrend2:1,atr:2,chopIndex:40});
const candles=(tf='1',count=8)=>Array.from({length:count},(_,i)=>({time:start-(count-i)*Number(tf)*60000,timeframe:tf,confirmed:true,observedAt:start-(count-i-1)*Number(tf)*60000,open:100,close:100.5,high:102+(i===3?.2:0),low:99-(i===4?.2:0),hema20:100,hema40:99,waveTrend1:4,waveTrend2:1,atr:2,chopIndex:40}));
test('TF1 and TF3 guide slots run once each and exclude TF15',async()=>{
 let at=start;const output=[],markets=[market('1'),market('3'),market('15')],before=JSON.stringify(markets);
 const scheduler=G.createScheduler({now:()=>at,timeframes:['1','3','15'],getMarkets:async()=>markets,history:tf=>candles(tf).map(c=>({...c,time:c.time+(at-start),observedAt:c.observedAt+(at-start)})),record:async e=>output.push(e)});
 await scheduler.tick();await scheduler.tick();a.deepEqual(output.map(e=>e.timeframe),['1','3']);a.match(output[0].guideText,/10:00–10:30 MYT/);a.match(output[1].guideText,/10:00–10:30 MYT/);
 at+=30*60000;markets.forEach(m=>m.signalObservedAt=at);await scheduler.tick();a.deepEqual(output.map(e=>e.timeframe),['1','3','1','3']);
 at+=30*60000;markets.forEach(m=>m.signalObservedAt=at);await scheduler.tick();a.deepEqual(output.map(e=>e.timeframe),['1','3','1','3','1','3']);a.deepEqual(markets.map(m=>({...m,signalObservedAt:start})),JSON.parse(before));
});
test('missed windows do not replay old reports, failed persistence retries, overlapping ticks serialize',async()=>{
 let at=start+3*60000,calls=0,release,hasData=false;const promise=new Promise(r=>release=r);
 const s=G.createScheduler({now:()=>at,getMarkets:async()=>{await promise;return hasData?[market('1',at)]:[];},history:()=>candles('1').map(c=>({...c,time:c.time+(at-start),observedAt:c.observedAt+(at-start)})),record:async()=>++calls>1});
 await s.tick();a.equal(calls,0);
 at=start+30*60000+105000;const pending=s.tick();await s.tick();release();await pending;a.equal(calls,0);hasData=true;await s.tick();a.equal(calls,1);await s.tick();a.equal(calls,2);await s.tick();a.equal(calls,2);
});
test('stale and invalid data never generate a directional guide or a made-up profit probability',()=>{
 for(const tf of ['1','3'])for(const m of [null,{...market(tf),signalObservedAt:start-61000},{...market(tf),signalObservedAt:start+6000},{...market(tf),atr:0}]){
  const e=G.buildGuide(tf,m,[],start);a.equal(e.guideFresh,false);a.match(e.guideText,/DATA BELUM CUKUP/);a.doesNotMatch(e.guideText,/Harga cenderung/);
 }
 const text=telegramMessage(G.buildGuide('1',market('1'),candles(),start));a.match(text,/📊 PANDUAN TRADER/);a.match(text,/Harga:.*\nArah:/);a.match(text,/Sokongan:.*Rintangan:/);a.match(text,/Tunggu signal entry/);a.doesNotMatch(text,/TF1|AI COACH|Momentum/);a.doesNotMatch(text,/% profit|AKHIR MESEJ/);a.ok(text.endsWith('━━━━━━━━━━━━━━━━━━'));a.ok(text.length<350);a.doesNotMatch(text,/CLOSE ALL|SOLID ENTRY|\d+%/);
});
test('closed candle evidence and current indicators explain dangerous whipsaw; limited history is disclosed',()=>{
 const whipsaw=Array.from({length:6},(_,i)=>({time:start-(i+1)*2*60000,timeframe:'1',confirmed:true,observedAt:start-i*2*60000,hema20:100.05,hema40:100,waveTrend1:0,waveTrend2:1,atr:2,chopIndex:65,open:100,close:i%2?99.9:100.1,high:101,low:99}));
 const m={...market('1'),hema20:100.05,hema40:100,waveTrend1:0,waveTrend2:1,chopIndex:65};
 const e=G.buildGuide('1',m,whipsaw,start);a.match(e.guideCompactText,/Risiko libas tinggi[\s\S]*Elak entry/);a.match(e.guideText,/MARKET BAHAYA/);a.match(e.guideText,/Candle kerap bertukar arah/);a.match(e.guideText,/Jangan tambah posisi atau longgarkan SL/);
 a.match(G.buildGuide('15',market('15'),candles('15',2),start).guideText,/SEJARAH DATA MASIH TERHAD/);
});
test('durable guide slot is claimed once across restart, with Telegram recipients preserving existing opt-ins',async()=>{
 const keys=new Set(),events=[],sqls=[];
 const query=async(sql,args=[])=>{sqls.push(sql);
  if(sql.startsWith('INSERT INTO zencore_notification_keys')){if(keys.has(args[0]))return{rows:[]};keys.add(args[0]);return{rows:[{}]};}
  if(sql.startsWith('INSERT INTO zencore_analysis_alerts')){events.push(args[0]);return{rows:[{id:events.length}]};}
  return{rows:[]};};
 const pool={connect:async()=>({query,release(){}})},one=new AnalysisAlerts({pool}),two=new AnalysisAlerts({pool});one.ready=two.ready=true;
 const e=G.buildGuide('1',market('1'),candles(),start);await one.recordGuide(e);await two.recordGuide(e);a.equal(await two.recordGuide(G.buildGuide('15',market('15'),[],start)),false);
 a.equal(events.length,1);a.ok(sqls.some(s=>s.includes("p.data->>'telegramEnabled'='true'")&&s.includes("p.data->>'verified'='true'")&&s.includes('access_expires_at>NOW()')));
});
test('guide events are Telegram-only and never appear as trade popup events',async()=>{
 const alerts=new AnalysisAlerts();await alerts.init();try{await alerts.recordGuide(G.buildGuide('1',market('1'),candles(),start));const result=await alerts.feed('0');a.equal(result.events.length,0);a.equal(result.cursor,'1');}finally{clearInterval(alerts.cleanupTimer);}
});
test('delivery uses short wording, deduplicates chats and skips expired or retired guides',async()=>{
 const at=Date.now(),events=[
  G.buildGuide('1',market('1',at),[],at),G.buildGuide('1',market('1',at),[],at),
  {...G.buildGuide('3',null,[],at),guideValidUntil:at-1},G.buildGuide('15',market('15',at),[],at),
  G.buildGuide('3',{...market('3',at),symbol:'BTCUSD'},[],at)
 ],sent=[],statuses=[],claims=new Set();
 let batch=events.map((_,i)=>({id:i+1,event_id:i+1,user_id:'user-'+i}));
 const pool={query:async(sql,args=[])=>{
  if(sql.startsWith("UPDATE zencore_telegram_deliveries d"))return{rows:[],rowCount:0};
  if(sql.startsWith("UPDATE zencore_telegram_deliveries SET status='sending'")){const rows=batch;batch=[];return{rows};}
  if(sql.startsWith('SELECT status,role'))return{rows:[{status:'active',role:'admin'}]};
  if(sql.startsWith('SELECT data FROM zencore_analysis_alerts'))return{rows:[{data:events[args[0]-1]}]};
  if(sql.startsWith('INSERT INTO zencore_telegram_chat_claims'))return{rows:[{}]};
  if(sql.startsWith('INSERT INTO zencore_telegram_signal_claims')){const key=args.join('|');if(claims.has(key))return{rows:[]};claims.add(key);return{rows:[{}]};}
  if(sql.startsWith('UPDATE zencore_telegram_deliveries SET status=$2')){statuses.push(args[1]);return{rows:[]};}
  throw Error(sql);
 }};
 const s=new AnalysisAlerts({pool});s.get=async()=>({telegramEnabled:true,verified:true,telegramId:'shared-chat'});s.telegram=async(_,text)=>sent.push(text);
 await s.deliver();a.equal(sent.length,2);a.match(sent[0],/PANDUAN TRADER/);a.doesNotMatch(sent[0],/CLOSE ALL/);a.match(sent[1],/BTCUSD/);a.match(sent[1],/TF3/);a.deepEqual(statuses,['sent','skipped','skipped','skipped','sent']);
});

test('TF1 levels use only nearby confirmed swings and do not reuse TP/SL as levels',()=>{
 const rows=candles();const levels=G.nearbyLevels(rows,101,1,'1');
 a.ok(levels.resistances.every(v=>v>101&&v-101<=2));a.ok(levels.supports.every(v=>v<101&&101-v<=2));
 a.deepEqual(G.nearbyLevels(rows,120,1,'1'),{supports:[],resistances:[]});
 const text=G.buildGuide('1',{...market('1'),strategyNormal:{solid:true,side:'BUY',plan:{entry:100,sl:70,tp1:100.9,tp2:130,tp3:150}}},rows,start).guideText;
 a.match(text,/R1: 102.20/);a.match(text,/S1: 98.80/);a.match(text,/melepasi TP1/);a.doesNotMatch(text,/70.00|130.00|150.00/);
});
test('unconfirmed, future, malformed and wrong-timeframe bars cannot supply levels or direction',()=>{
 const dirty=candles().map(c=>({...c,confirmed:false}));
 a.equal(G.buildGuide('1',market('1'),dirty,start).guideFresh,false);
 const rows=candles();rows.push({...rows[0],time:start+120000,observedAt:start+240000,high:200});
 a.ok(G.closedRows(rows,start,'1').every(c=>c.high<200));a.equal(G.closedRows(rows,start,'15').length,0);
 const report=G.buildGuide('1',market('1'),candles().map(c=>({...c,high:NaN})),start);a.equal(report.guideFresh,false);
});
test('closed indicators drive direction independently of intrabar market changes; TF15 uses own structure',()=>{
 const rows=candles();const m={...market('1'),hema20:90,hema40:110,waveTrend1:-10};
 a.equal(G.assess(m,rows,start,'1').side,'BUY');a.equal(G.assess(m,rows,start,'1').momentum,'stabil');
 const t15=candles('15').map(c=>({...c,hema20:98,hema40:99,waveTrend1:-4,waveTrend2:-1}));
 a.equal(G.assess(market('15'),t15,start,'15').side,'SELL');
 const text=G.buildGuide('15',market('15'),t15,start).guideText;a.match(text,/candle TF15 tutup/);a.match(text,/Pandangan turun terbatal/);
});

test('scheduler retries initially missing data before claiming a valid report in same slot',async()=>{
 let at=start,ready=false;const output=[];const s=G.createScheduler({now:()=>at,getMarkets:async()=>ready?[market('1',at),market('3',at)]:[],history:tf=>ready?candles(tf):[],record:async e=>output.push(e)});
 await s.tick();a.equal(output.length,0);at+=15000;ready=true;await s.tick();a.equal(output.length,2);a.ok(output.every(e=>e.guideFresh));await s.tick();a.equal(output.length,2);
});
test('forecast names conditional next direction and tolerates 45-second dashboard cadence for analysis only',()=>{
 const m=market('15',start-45000),report=G.buildGuide('15',m,candles('15'),start);a.equal(report.guideFresh,true);a.match(report.guideText,/JANGKAAN PERGERAKAN SETERUSNYA/);a.match(report.guideText,/Senario utama/);a.match(report.guideText,/Pandangan naik terbatal/);
 a.equal(G.buildGuide('15',{...m,signalObservedAt:start-90001},candles('15'),start).guideFresh,false);
});

test('BTCUSD and XAUUSD each get independent TF1 and TF3 guide slots and candle history',async()=>{
 const {ChartHistory}=require('../indicator-chart-history'),history=new ChartHistory(),reports=[],markets=[];
 for(const symbol of ['XAUUSD','BTCUSD'])for(const tf of ['1','3']){
  const offset=symbol==='BTCUSD'?64000:0;
  markets.push({...market(tf),symbol,price:101+offset});
  for(const candle of candles(tf))history.observe({...candle,symbol,setupMeta:{entryRuleVersion:"TF1_SOLID_RIBBON_V1"},signalObservedAt:candle.observedAt,
   open:candle.open+offset,close:candle.close+offset,high:candle.high+offset,low:candle.low+offset,
   hema20:candle.hema20+offset,hema40:candle.hema40+offset},start);
 }
 const scheduler=G.createScheduler({now:()=>start,getMarkets:async()=>markets,
  history:(tf,at,symbol)=>history.snapshot(tf,at,symbol).candles,record:async e=>reports.push(e)});
 await scheduler.tick();await scheduler.tick();
 a.equal(reports.length,4);a.equal(new Set(reports.map(e=>e.notificationKey)).size,4);
 for(const report of reports){a.ok(report.guideFresh);a.match(report.guideText,new RegExp(report.symbol));}
 a.ok(history.snapshot('1',start,'BTCUSD').candles.every(c=>c.close>64000));
 a.ok(history.snapshot('1',start).candles.every(c=>c.close<200));
});
