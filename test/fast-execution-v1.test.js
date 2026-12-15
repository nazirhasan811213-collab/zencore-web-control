const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('crypto');
const {MemoryAutoTradeStore}=require('../auto-trade-store');
const {createAutoTradeService}=require('../auto-trade-service');
const {readyMarket}=require('./fixtures/current-market');
const SIGNING_KEY='test-signing-key-that-is-longer-than-thirty-two-bytes';
const LEGACY_WINDOWS_CONNECTOR='1.4.0-demo-execution';
for(const count of [10,15,20])test('Fast V1: '+count+' concurrent demo waiters receive one signed command each', async () => {
  let currentTime = 1_790_200_000_000;
  const store = new MemoryAutoTradeStore();
  const service = createAutoTradeService({
    store,
    commandSigningKey: SIGNING_KEY,
    allowDemoExecution: true,
    requiredDemoConnectorVersion: LEGACY_WINDOWS_CONNECTOR,
    allowedDemoOwnershipModes: ['INTERNAL_DEMO'],
    allowedDemoSymbols: ['XAUUSD'],
    now: () => currentTime
  });
  const users = Array.from({length:count},(_,i)=>({id:crypto.randomUUID(),lotPerLayer:i%2?0.02:0.01,layers:2,accountMask:'****'+String(i).padStart(4,'0')}));
  for (const user of users) {
    const pod = await service.connectLocalEa(user.id);
    user.token = pod.podToken;
    await service.heartbeat(user.token, {
      accountMask: user.accountMask,
      serverMask: '****Demo',
      brokerMask: '****Stellar',
      tradeMode: 'DEMO',
      terminalTradeAllowed: true,
      accountTradeAllowed: true,
      expertTradeAllowed: true,
      demoExecutionUnlocked: true,
      connectorVersion: '1.3.0-ea-local',
      terminalBuild: '5000',
      symbolSpecs: [
        { symbol: 'XAUUSD', tickSize: 0.01, tickValue: 1, volumeMin: 0.01, volumeMax: 100, volumeStep: 0.01 },
        { symbol: 'EURUSD', tickSize: 0.00001, tickValue: 1, volumeMin: 0.01, volumeMax: 100, volumeStep: 0.01 }
      ],
      positions: []
    });
    const saved = await service.saveSettings(user.id, {
      capitalUsd: 1000,
      lotPerLayer: user.lotPerLayer,
      layers: user.layers,
      symbols: ['XAUUSD'],
      riskAcknowledged: true
    });
    assert.deepEqual(saved.settings.symbols, ['XAUUSD']);
    await service.turnOn(user.id, { confirmation: 'AKTIFKAN DEMO' });
    const on = await service.nextCommand(user.token);
    await service.acknowledgeCommand(user.token, on.command.id, {
      status: 'EXECUTED', code: 'POOL_ARMED'
    });
  }

  const markets = [
    {
      symbol: 'XAUUSD', receivedAt: currentTime,
      strategyNormal: { state: 'READY', side: 'BUY', plan: {
        entry: 2500, sl: 2495, tp1: 2505, tp2: 2510, tp3: 2515
      } }
    },
    {
      symbol: 'EURUSD', receivedAt: currentTime + 1,
      strategyNormal: { state: 'READY', side: 'SELL', plan: {
        entry: 1.1, sl: 1.101, tp1: 1.099, tp2: 1.098, tp3: 1.097
      } }
    }
  ];
  for(const m of markets)Object.assign(m,readyMarket({at:m.receivedAt,symbol:m.symbol,side:m.strategyNormal.side,plan:m.strategyNormal.plan}));

  const waiters=users.map(user=>service.nextCommand(user.token,1500));
  await new Promise(resolve=>setImmediate(resolve));
  const started=performance.now();
  assert.deepEqual(await service.dispatchMarkets(markets), {queued:count});
  const results=await Promise.all(waiters);
  const elapsed=performance.now()-started;
  assert.ok(elapsed<1400,'wake-on-write must return before idle timer');
  assert.equal(new Set(results.map(r=>r.command.id)).size,count);
  for(let i=0;i<count;i++){
    const command=results[i].command;
    assert.equal(command.type,'PLACE_SETUP');
    assert.equal(command.payload.lotPerLayer,users[i].lotPerLayer);
    assert.ok(command.signature);assert.ok(command.signedEnvelope);
    await service.acknowledgeCommand(users[i].token,command.id,{status:'EXECUTED',code:'SETUP_ACCEPTED'});
  }
  assert.deepEqual(await service.dispatchMarkets(markets),{queued:0});
  console.log('FAST V1 simulated '+count+' users: '+elapsed.toFixed(1)+' ms (in-memory only, not broker latency)');
});

test('Fast V1 authorized direct entry is ahead of routine snapshot when dispatcher is busy',async()=>{
 const {createRealtimeDispatcher}=require('../realtime-dispatcher');
 const direct={hema20:4001,hema40:4000,symbol:'XAUUSD',timeframe:'1',feedChannel:'EXECUTION',feedUpdateVersion:'SPLIT_CHANNEL_BOOTSTRAP_V2',entryEvent:true,
  setupKey:'1|test',entryAuthorizedAt:1000,signalObservedAt:1000,receivedAt:1000,
  setupMeta:{entryPolicyVersion:'PINE_NATIVE_SOLID_ENTRY_V7',solidSide:'BUY',completedAt:1000,cycleKind:'INITIAL'},
  normal3Entry:4000,initialSl:3998,tp1:4001.5,tp2:4002.5,tp3:4003.5};
 assert.ok(require('../pine-direct-entry').decision(direct));
 let release; const gate=new Promise(r=>release=r),seen=[];
 const d=createRealtimeDispatcher({dispatch:async batch=>{seen.push(batch);if(seen.length===1)await gate},fetchMarkets:async()=>[]});
 const first=d.onMarket({symbol:'EURUSD',timeframe:'1',receivedAt:1000});
 d.onMarket({symbol:'BTCUSD',timeframe:'3',receivedAt:1000});
 d.onMarket(direct);release();await first;
 assert.equal(seen[1][0],direct);
 assert.equal(seen[1][1].symbol,'BTCUSD');
});
