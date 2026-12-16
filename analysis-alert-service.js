'use strict';
const crypto = require('crypto');
const {signals,transitions,defaults,advances} = require('./analysis-alert-core');
const {prepareTelegram,messageQuality,telegramMessage,entryFresh,entrySopAllowed} = require('./analysis-telegram');
const {notificationKey}=require('./telegram-notification-key');
const {TELEGRAM_GUIDE_TIMEFRAMES}=require('./telegram-trade-guide');
const {progress,allowed:progressAllowed}=require('./telegram-progress');
const fail = message => Object.assign(new Error(message), {status:400});
class AnalysisAlerts {
  constructor({pool=null,token='',botName='',fetchFn=fetch,reentryAllowed=null}={}) {
    this.reentryAllowed=reentryAllowed; this.pool=pool; this.token=token; this.botName=/^[A-Za-z0-9_]+$/.test(botName)?botName:''; this.fetch=fetchFn;
    this.notificationKeys=new Set();this.prefs=new Map(); this.states=new Map(); this.events=[]; this.sequence=0; this.queue=Promise.resolve(); this.ready=false;
  }
  async init() {
    if(this.pool) await this.pool.query(`
      CREATE TABLE IF NOT EXISTS zencore_alert_preferences(user_id UUID PRIMARY KEY REFERENCES zencore_users(id) ON DELETE CASCADE, data JSONB NOT NULL);
      CREATE TABLE IF NOT EXISTS zencore_alert_states(symbol TEXT PRIMARY KEY, data JSONB NOT NULL);
      CREATE TABLE IF NOT EXISTS zencore_analysis_alerts(id BIGSERIAL PRIMARY KEY, data JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
      CREATE TABLE IF NOT EXISTS zencore_telegram_deliveries(id BIGSERIAL PRIMARY KEY, event_id BIGINT REFERENCES zencore_analysis_alerts(id) ON DELETE CASCADE, user_id UUID REFERENCES zencore_users(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'pending', UNIQUE(event_id,user_id));
      ALTER TABLE zencore_telegram_deliveries ADD COLUMN IF NOT EXISTS delivery_updated_at TIMESTAMPTZ;
      CREATE TABLE IF NOT EXISTS zencore_notification_keys(notification_key TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
      CREATE TABLE IF NOT EXISTS zencore_telegram_signal_claims(notification_key TEXT NOT NULL, chat_id TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(notification_key,chat_id));
      CREATE TABLE IF NOT EXISTS zencore_telegram_chat_claims(event_id BIGINT REFERENCES zencore_analysis_alerts(id) ON DELETE CASCADE, chat_id TEXT NOT NULL, PRIMARY KEY(event_id,chat_id));
    `);
    this.ready=true;
    if(this.pool && this.token) { this.timer=setInterval(()=>this.deliver().catch(()=>console.error('Telegram delivery unavailable')),2000); this.timer.unref?.(); }
    this.cleanupTimer=setInterval(()=>this.pool?.query("DELETE FROM zencore_analysis_alerts WHERE created_at < NOW()-INTERVAL '7 days'; DELETE FROM zencore_notification_keys WHERE created_at < NOW()-INTERVAL '30 days'; DELETE FROM zencore_telegram_signal_claims WHERE created_at < NOW()-INTERVAL '30 days'").catch(()=>{}),3600000); this.cleanupTimer.unref?.();
  }
  async withUserLock(user, method, argument) {
    // Serialise code attempts and ID changes across concurrent requests/instances.
    if (!this.pool) {
      this.userLocks ||= new Map();
      const previous=this.userLocks.get(user)||Promise.resolve();
      const pending=previous.catch(()=>{}).then(()=>this[method](user,argument));
      this.userLocks.set(user,pending);
      try{return await pending;}finally{if(this.userLocks.get(user)===pending)this.userLocks.delete(user);}
    }
    const c=await this.pool.connect();
    let result,error;
    try {
      await c.query('BEGIN');
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['alert-user:'+user]);
      const scoped=Object.create(this);scoped.pool=c;
      try {result=await scoped[method](user,argument);}catch(e){error=e;}
      // Failed verification still persists its attempt count / request cooldown.
      await c.query('COMMIT');
      if(error)throw error;
      return result;
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }
  async get(user) {
    const data=this.pool?(await this.pool.query('SELECT data FROM zencore_alert_preferences WHERE user_id=$1',[user])).rows[0]?.data:this.prefs.get(user);
    return {...defaults(),...data};
  }
  async put(user,data) {
    if(this.pool) await this.pool.query('INSERT INTO zencore_alert_preferences(user_id,data) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET data=$2',[user,data]);
    else this.prefs.set(user,data);
  }
  publicPrefs(p) { return {popup:p.popup,sound:p.sound,telegramEnabled:p.telegramEnabled,telegramId:p.telegramId,verified:p.verified,telegramAvailable:!!this.token,botName:this.botName}; }
  async save(user,body) {
    const p=await this.get(user);
    for(const k of ['popup','sound','telegramEnabled']) if(typeof body[k]!=='boolean') throw fail('Tetapan alert tidak sah.');
    const id=String(body.telegramId||'').trim();
    if(id && !/^[1-9][0-9]{4,15}$/.test(id)) throw fail('Masukkan Telegram ID nombor untuk akaun peribadi.');
    if(id!==p.telegramId) {p.verified=false;delete p.code;delete p.expires;}
    if(body.telegramEnabled && (!this.token || !p.verified || id!==p.telegramId)) throw fail('Sahkan Telegram ID sebelum mengaktifkan alert.');
    Object.assign(p,{popup:body.popup,sound:body.sound,telegramEnabled:body.telegramEnabled,telegramId:id});
    await this.put(user,p); return this.publicPrefs(p);
  }
  async healthSettings(user,body) {
    const p=await this.get(user);
    if(body!==undefined){
      if(typeof body.enabled!=='boolean')throw fail('Pilihan alert mesti ON atau OFF.');
      if(body.enabled&&(!this.token||!p.verified||!p.telegramId))throw fail('Sahkan Telegram ID sendiri dalam setting alert Analisis dahulu.');
      p.healthNotificationsEnabled=body.enabled;
      if(!body.enabled)delete p.healthNotificationState;
      await this.put(user,p);
    }
    return {enabled:p.healthNotificationsEnabled===true,verified:!!p.verified,available:!!this.token};
  }
  async deliverHealthSnapshot(user,snapshot) {
    const p=await this.get(user);
    if(!p.healthNotificationsEnabled||!p.verified||!p.telegramId||!this.token)return;
    // Recheck the role inside the same per-user lock, including after role changes.
    if(this.pool){const role=await this.pool.query('SELECT role,status FROM zencore_users WHERE id=$1',[user]);if(role.rows[0]?.role!=='admin'||role.rows[0]?.status!=='active')return;}
    const previous=p.healthNotificationState||{},current={};
    const newAlerts=[];
    for(const a of snapshot.alerts||[]){
      const signature=String(a.severity||'warning');current[a.id]=signature;
      if(previous[a.id]!==signature)newAlerts.push(a);
    }
    const resolved=Object.keys(previous).filter(id=>!Object.hasOwn(current,id));
    if(!newAlerts.length&&!resolved.length)return;
    const stamp=new Date(snapshot.observedAt).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur',hour12:false});
    const lines=newAlerts.slice(0,12).map(a=>`${a.severity==='error'?'🔴':'🟠'} ${a.component}: ${String(a.message||'').slice(0,160)}`);
    if(newAlerts.length>12)lines.push(`+ ${newAlerts.length-12} lagi amaran dalam panel admin.`);
    if(resolved.length)lines.push(`🟢 ${resolved.length} amaran terdahulu sudah tiada pada semakan ini. Semak panel untuk status terkini.`);
    await this.telegram(p.telegramId,`ZENCORE • SYSTEM HEALTH\n${stamp} MYT\n${lines.join('\n')}\nhttps://zencore-precision-entry.onrender.com/admin/monitoring`);
    p.healthNotificationState=current;await this.put(user,p);
  }
  async telegram(chat,text) {
    if(!this.token) throw fail('Telegram belum dikonfigurasi oleh pentadbir.');
    let r,j;
    try { r=await this.fetch(`https://api.telegram.org/bot${this.token}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text}),signal:AbortSignal.timeout(8000)}); j=await r.json(); }
    catch {throw Object.assign(fail('Telegram tidak dapat dihubungi. Cuba lagi.'),{deliveryUnknown:true});}
    if(!r.ok || !j.ok) throw fail('Telegram gagal dihantar. Semak ID dan tekan Start pada bot ZenCore.');
  }
  async requestCode(user) {
    const p=await this.get(user);
    if(!p.telegramId) throw fail('Simpan Telegram ID dahulu.');
    if(Date.now()-(p.requestedAt||0)<60000) throw fail('Tunggu 60 saat sebelum meminta kod baharu.');
    const code=String(crypto.randomInt(100000,1000000));
    p.requestedAt=Date.now();p.code=crypto.createHash('sha256').update(user+code).digest('hex');p.expires=Date.now()+600000;p.attempts=0;
    await this.put(user,p);
    await this.telegram(p.telegramId,`ZenCore: kod pengesahan alert anda ialah ${code}. Sah 10 minit. Abaikan jika anda tidak meminta kod ini.`);
  }
  async verify(user,code) {
    const p=await this.get(user);
    if(!p.code || p.expires<Date.now() || p.attempts>=5) throw fail('Kod tamat atau terlalu banyak percubaan. Minta kod baharu.');
    p.attempts++;
    const match=crypto.createHash('sha256').update(user+String(code)).digest('hex')===p.code;
    if(match){p.verified=true;delete p.code;delete p.expires;}
    await this.put(user,p);
    if(!match) throw fail('Kod tidak sepadan.');
    return this.publicPrefs(p);
  }
  ingest(m) {
    // Preserve feed order; a failure cannot poison later signals.
    this.queue=this.queue.then(()=>this.record(m)).catch(()=>console.error('Analysis alert persistence unavailable'));
    return this.queue;
  }
  async record(m) {
    const safetySignal=require('./tf2-entry-safety').signal(m);
    if(safetySignal)await this.recordGuide(safetySignal);
    if(!['XAUUSD','BTCUSD','GBPUSD','GBPJPY'].includes(m.symbol))return;
    const stateKey=m.symbol+'|'+String(m.timeframe||m.strategyNormal?.tf||'1').replace(/m$/, '');
    const next=signals(m);if(!this.ready||!next)return;
    const notificationEvents=prev=>{const base=prepareTelegram(prev,next,transitions(prev,next)).map(e=>e.kind==='ENTRY'?{
      ...e,setupAssessment:require('./setup-strength').assess(m,Date.now(),require('./indicator-chart-history').history.snapshot(String(m.timeframe),m.signalObservedAt||Date.now(),m.symbol).candles),telegramSop:{pineReading:{rsi:m.rsi??null,momentum:typeof m.momentum==='string'?m.momentum:null,hemaFast:m.hemaFast??m.hema20??null,hemaSlow:m.hemaSlow??m.hema40??null},version:m.strategyNormal.entrySopVersion,tf:m.strategyNormal.tf,solid:m.strategyNormal.solid,
        nativeM3:m.strategyNormal.sop?.nativeM3,nativeSolid:m.strategyNormal.sop?.nativeSolid,currentBar:m.strategyNormal.sop?.currentBar,entryCandle:m.strategyNormal.sop?.entryCandle,entrySafety:m.strategyNormal.sop?.entrySafety,decisionTimingVersion:m.strategyNormal.sop?.decisionTimingVersion,decisionBarCloseAt:m.strategyNormal.sop?.decisionBarCloseAt,reentryPolicyVersion:m.strategyNormal.sop?.reentryPolicyVersion,lifecycleVersion:m.strategyNormal.sop?.lifecycleVersion,cycleKind:m.strategyNormal.sop?.cycleKind,sourceSetupAt:m.strategyNormal.sop?.sourceSetupAt,reentryContext:m.strategyNormal.sop?.reentryContext,entryPolicyVersion:m.strategyNormal.sop?.entryPolicyVersion,planMode:m.strategyNormal.sop?.planMode,riskTick:m.strategyNormal.sop?.riskTick,movement:m.strategyNormal.sop?.movement,ribbon:m.strategyNormal.sop?.ribbon,riskPlanVersion:m.strategyNormal.sop?.riskPlanVersion,atrPeriod:m.strategyNormal.sop?.atrPeriod,advisor:JSON.parse(JSON.stringify(m.strategyNormal.sop?.advisor||m.dashboard||{})),mtfScore:m.strategyNormal.sop?.mtfScore,window:m.strategyNormal.sop?.window,
        solidHoldActive:m.strategyNormal.sop?.solidHoldActive,solidClosedAt:m.strategyNormal.sop?.solidClosedAt,riskAtrReference:m.strategyNormal.sop?.riskAtrReference,signalObservedAt:m.signalObservedAt,
        chopIndex:m.strategyNormal.sop?.chopIndex,sourceEntry:m.strategyNormal.sop?.sourceEntry,price:m.strategyNormal.sop?.price,triggerAt:m.strategyNormal.sop?.triggerAt,qualifiedAt:m.strategyNormal.sop?.qualifiedAt,
        entryAnchor:m.strategyNormal.plan?.entryAnchor,atrReference:m.strategyNormal.sop?.atrReference,eaEntryCompatible:m.strategyNormal.sop?.eaEntryCompatible,pullback:m.strategyNormal.sop?.pullback,green:m.strategyNormal.sop?.sopGreen,forecast:m.strategyNormal.sop?.forecast,power:m.strategyNormal.sop?.marketPower,
        m5Position:m.strategyNormal.sop?.m5Position,m5Pass:m.strategyNormal.sop?.m5Pass,hema1:m.strategyNormal.sop?.hema1,hema3:m.strategyNormal.sop?.hema3,hema15:m.strategyNormal.sop?.hema15,hema45:m.strategyNormal.sop?.hema45,hema30:m.strategyNormal.sop?.hema30,gates:m.strategyNormal.sop?.gates},
      telegramMarket:{pineDirect:m.symbol==='BTCUSD'&&!!require('./pine-direct-entry').decision(m),confirmed:m.confirmed,entryAuthorizedAt:m.entryAuthorizedAt,signalObservedAt:m.signalObservedAt,sourceBarTime:m.sourceBarTime,price:m.price,timeframe:m.timeframe,feedMode:m.feedMode},telegramQuality:messageQuality(m),telegramPlan:e.telegramPlan||Object.fromEntries(['entry','sl','tp1','tp2','tp3'].map(k=>[k,m.strategyNormal.plan[k]]))
    }:e);const updates=progress(prev,next,m,base);return [...base.filter(e=>e.kind!=='CLOSE'),...updates,...base.filter(e=>e.kind==='CLOSE')].map(e=>({...e,notificationKey:notificationKey(e,prev)}));};
    if(!this.pool){
      const prev=this.states.get(stateKey);if(!advances(prev,next))return;
      const events=notificationEvents(prev);
      next.activePlan=events.some(e=>e.kind==='CLOSE'&&e.percent===100)?null:
        events.find(e=>e.kind==='ENTRY'&&!e.telegramDuplicate)?.telegramPlan
          ? {side:events.find(e=>e.kind==='ENTRY').side,entryType:events.find(e=>e.kind==='ENTRY').entryType,
             setupKey:events.find(e=>e.kind==='ENTRY')?.setupKey||null,openedAt:next.time,atrReference:events.find(e=>e.kind==='ENTRY').telegramSop?.riskAtrReference||events.find(e=>e.kind==='ENTRY').telegramSop?.atrReference,plan:events.find(e=>e.kind==='ENTRY').telegramPlan}
          : prev?.activePlan||null;
      this.states.set(stateKey,next);
      for(const e of events){
        if(this.notificationKeys.has(e.notificationKey))e.telegramDuplicate=true;else this.notificationKeys.add(e.notificationKey);
        this.events.push({...e,id:++this.sequence});
      }
      this.events=this.events.slice(-500);return;
    }
    let queued=false;
    const c=await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['analysis-alert:'+stateKey]);
      const prev=(await c.query('SELECT data FROM zencore_alert_states WHERE symbol=$1',[stateKey])).rows[0]?.data;
      if(advances(prev,next)){
        const events=notificationEvents(prev);
        const opened=events.find(e=>e.kind==='ENTRY'&&!e.telegramDuplicate);
        next.activePlan=events.some(e=>e.kind==='CLOSE'&&e.percent===100)?null:
          opened?.telegramPlan?{side:opened.side,entryType:opened.entryType,setupKey:opened.setupKey||null,openedAt:next.time,atrReference:opened.telegramSop?.riskAtrReference||opened.telegramSop?.atrReference,plan:opened.telegramPlan}:prev?.activePlan||null;
        await c.query('INSERT INTO zencore_alert_states(symbol,data) VALUES($1,$2) ON CONFLICT(symbol) DO UPDATE SET data=$2',[stateKey,next]);
        for(const e of events){
          const claimed=await c.query('INSERT INTO zencore_notification_keys(notification_key) VALUES($1) ON CONFLICT DO NOTHING RETURNING notification_key',[e.notificationKey]);
          if(!claimed.rows.length)e.telegramDuplicate=true;
          const row=(await c.query('INSERT INTO zencore_analysis_alerts(data) VALUES($1) RETURNING id',[e])).rows[0];
          if(e.telegramDuplicate)continue;
          queued=true;
          await c.query(`INSERT INTO zencore_telegram_deliveries(event_id,user_id)
            SELECT $1,p.user_id FROM zencore_alert_preferences p JOIN zencore_users u ON u.id=p.user_id
            WHERE u.status='active' AND u.role<>'viewer' AND (u.role<>'client' OR COALESCE(u.handover_state,'LIVE')='LIVE') AND p.data->>'telegramEnabled'='true' AND p.data->>'verified'='true' AND (u.role<>'client' OR u.access_expires_at>NOW())`,[row.id]);
        }
      }
      await c.query('COMMIT');
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
    if(queued && this.token)this.deliver().catch(()=>console.error('Telegram delivery unavailable'));
  }
  async recordGuide(event){
    if(/^(1|true|yes|on)$/i.test(process.env.ZENCORE_ANALYSIS_SIGNALS_PAUSED||''))return false;
    if(!this.ready)return false;
    if(event.kind!=='GUIDE'||!['XAUUSD','BTCUSD'].includes(event.symbol)||!event.notificationKey||typeof event.guideText!=='string')throw new Error('Invalid scheduled guide');
    if(!TELEGRAM_GUIDE_TIMEFRAMES.includes(event.timeframe))return false;
    if(!this.pool){
      if(this.notificationKeys.has(event.notificationKey))return true;
      this.notificationKeys.add(event.notificationKey);this.events.push({...event,id:++this.sequence});this.events=this.events.slice(-500);return true;
    }
    const c=await this.pool.connect();let queued=false;
    try{
      await c.query('BEGIN');
      const claimed=await c.query('INSERT INTO zencore_notification_keys(notification_key) VALUES($1) ON CONFLICT DO NOTHING RETURNING notification_key',[event.notificationKey]);
      if(claimed.rows.length){
        const row=(await c.query('INSERT INTO zencore_analysis_alerts(data) VALUES($1) RETURNING id',[event])).rows[0];
        await c.query(`INSERT INTO zencore_telegram_deliveries(event_id,user_id)
          SELECT $1,p.user_id FROM zencore_alert_preferences p JOIN zencore_users u ON u.id=p.user_id
          WHERE u.status='active' AND u.role<>'viewer' AND (u.role<>'client' OR COALESCE(u.handover_state,'LIVE')='LIVE') AND p.data->>'telegramEnabled'='true' AND p.data->>'verified'='true' AND (u.role<>'client' OR u.access_expires_at>NOW())`,[row.id]);
        queued=true;
      }
      await c.query('COMMIT');
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
    if(queued&&this.token)this.deliver().catch(()=>console.error('Scheduled guide delivery unavailable'));
    return true;
  }
  async activePlan(symbol,timeframe=1) {
    if(![1,3,15].includes(timeframe))throw fail('Timeframe tidak sah.');
    if (!/^[A-Z0-9._-]{2,20}$/.test(symbol)) throw fail('Pair tidak sah.');
    const state=this.pool?(await this.pool.query('SELECT data FROM zencore_alert_states WHERE symbol=$1',[symbol+'|'+timeframe])).rows[0]?.data:this.states.get(symbol+'|'+timeframe);
    if (state?.activePlan) return state.activePlan;
    if (!state?.telegramPosition || state.telegramPosition.closed) return null;
    // Recover signals issued before activePlan was added to the state.
    const rows=this.pool?(await this.pool.query(
      "SELECT data FROM zencore_analysis_alerts WHERE data->>'symbol'=$1 AND data->>'kind'='ENTRY' ORDER BY id DESC LIMIT 20",[symbol])).rows.map(r=>r.data):
      this.events.filter(e=>e.symbol===symbol&&e.kind==='ENTRY').reverse();
    const entry=rows.find(e=>Number(e.timeframe||1)===timeframe&&e.telegramPlan&&e.side===state.telegramPosition.side&&!e.telegramDuplicate);
    return entry?{side:entry.side,entryType:entry.entryType,openedAt:entry.time,plan:entry.telegramPlan}:null;
  }
  async feed(after) {
    if(after===null){const id=this.pool?(await this.pool.query('SELECT COALESCE(MAX(id),0) AS id FROM zencore_analysis_alerts')).rows[0].id:this.sequence;return {events:[],cursor:String(id)};}
    if(!/^\d{1,18}$/.test(after))throw fail('Cursor tidak sah.');
    const rows=this.pool?(await this.pool.query('SELECT id,data FROM zencore_analysis_alerts WHERE id>$1 ORDER BY id LIMIT 100',[after])).rows.map(r=>({...r.data,id:String(r.id)})):this.events.filter(x=>x.id>Number(after)).slice(0,100);
    return {events:/^(1|true|yes|on)$/i.test(process.env.ZENCORE_ANALYSIS_SIGNALS_PAUSED||'')?[]:rows.filter(e=>e.kind!=='GUIDE'),cursor:rows.length?String(rows.at(-1).id):after};
  }
  async deliver() {
    if(/^(1|true|yes|on)$/i.test(process.env.ZENCORE_ANALYSIS_SIGNALS_PAUSED||'')){
      // Discard pending trading notices, never replay them after maintenance.
      if(this.pool)await this.pool.query("UPDATE zencore_telegram_deliveries SET status='skipped',delivery_updated_at=NOW() WHERE status='pending'");
      return;
    }
    if(this.delivering){this.deliveryRequested=true;return;}this.delivering=true;
    try{
      // Interrupted sends are ambiguous: preserve the record, never resend it.
      // Expire only genuinely old claims; the three-minute lease exceeds the
      // ten-message batch's maximum Telegram HTTP wait (10 x 8 seconds).
      if(!this.lastDeliveryRecovery||Date.now()-this.lastDeliveryRecovery>=30000){
        const recovered=await this.pool.query(`UPDATE zencore_telegram_deliveries d
          SET status='unknown',delivery_updated_at=NOW()
          FROM zencore_analysis_alerts a
          WHERE d.event_id=a.id AND d.status='sending'
            AND COALESCE(d.delivery_updated_at,a.created_at)<NOW()-INTERVAL '3 minutes'`);
        const expired=await this.pool.query(`UPDATE zencore_telegram_deliveries d
          SET status='skipped',delivery_updated_at=NOW()
          FROM zencore_analysis_alerts a
          WHERE d.event_id=a.id AND d.status='pending' AND a.created_at<NOW()-INTERVAL '3 minutes'`);
        this.lastDeliveryRecovery=Date.now();
        if(recovered.rowCount||expired.rowCount)console.log('Analysis Telegram queue recovery:',JSON.stringify({unknown:recovered.rowCount||0,expired:expired.rowCount||0}));
      }
      // Claim once before sending: never duplicate an ambiguous Telegram timeout.
      let rows;
      do {
      this.deliveryRequested=false;
      rows=(await this.pool.query(`UPDATE zencore_telegram_deliveries SET status='sending',delivery_updated_at=NOW() WHERE id IN
        (SELECT id FROM zencore_telegram_deliveries WHERE status='pending' ORDER BY id LIMIT 10 FOR UPDATE SKIP LOCKED) RETURNING *`)).rows;
      for(const row of rows){
        let status='skipped';
        try{
          const p=await this.get(row.user_id);
          const u=(await this.pool.query('SELECT status,role,access_expires_at,handover_state FROM zencore_users WHERE id=$1',[row.user_id])).rows[0];
          const e=(await this.pool.query('SELECT data FROM zencore_analysis_alerts WHERE id=$1',[row.event_id])).rows[0]?.data;
          // Apply to every notification, including closes and already queued events.
          if(p.telegramEnabled&&p.verified&&require('./account-access').allowed(u)&&require('./account-handover').canTrade(u)&&u.role!=='viewer'&&['XAUUSD','BTCUSD'].includes(e?.symbol)&&!e.telegramDuplicate&&Date.now()-e.time<180000&&
             (e.kind!=='GUIDE'||(TELEGRAM_GUIDE_TIMEFRAMES.includes(e.timeframe)&&typeof e.guideText==='string'&&Date.now()<e.guideValidUntil))&&
             (!['TP_HIT','PULLBACK'].includes(e.kind)||progressAllowed(e))&&
             (e.kind!=='ENTRY'||(e.telegramVersion===1&&!e.telegramDuplicate&&entrySopAllowed(e)&&entryFresh(e)))){
            let stableKey=e.notificationKey||notificationKey(e);
            // Claim one signal for this account's confirmed broker-close cycle.
            // Pine retries/new candidates cannot consume another slot until a
            // later executed setup has itself been confirmed fully closed.
            if(e.kind==='ENTRY'&&['1','3','15'].includes(e.timeframe)&&e.telegramSop?.cycleKind==='FOLLOWUP'&&(['TF1_BROKER_CLOSE_CYCLES_V1'].includes(e.telegramSop?.reentryPolicyVersion)||e.telegramSop?.lifecycleVersion==='CLOSED_PAUSE_RESUME_V2')){
              const cycle=this.reentryAllowed&&await this.reentryAllowed(row.user_id,e);
              if(!cycle?.allowed||!cycle.cycleKey){await this.pool.query('UPDATE zencore_telegram_deliveries SET status=$2,delivery_updated_at=NOW() WHERE id=$1 AND status=\'sending\'',[row.id,'skipped']);continue;}
              stableKey=notificationKey({...e,brokerCycle:cycle.cycleKey});
            }
            const claim=await this.pool.query('INSERT INTO zencore_telegram_chat_claims(event_id,chat_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING event_id',[row.event_id,p.telegramId]);
            if(claim.rows.length){
              const stableClaim=await this.pool.query('INSERT INTO zencore_telegram_signal_claims(notification_key,chat_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING notification_key',[stableKey,p.telegramId]);
              if(!stableClaim.rows.length){await this.pool.query('UPDATE zencore_telegram_deliveries SET status=$2,delivery_updated_at=NOW() WHERE id=$1 AND status=\'sending\'',[row.id,'skipped']);continue;}
              await this.telegram(p.telegramId,telegramMessage({...e,id:String(row.event_id)}));status='sent';
            }
          }
        }catch(error){status=error?.deliveryUnknown?'unknown':'failed';}
        await this.pool.query('UPDATE zencore_telegram_deliveries SET status=$2,delivery_updated_at=NOW() WHERE id=$1 AND status=\'sending\'',[row.id,status]);
      }
      } while(rows.length===10 || this.deliveryRequested);
    }finally{this.delivering=false;}
  }
}
module.exports={AnalysisAlerts};

