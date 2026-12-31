const { initializeWithRetry, safeCode } = require('./database-recovery');
const http = require('http');
const { listConnectionMonitor } = require('./connection-monitor');
const {AnalysisAIService}=require('./analysis-ai-service');
const aiAnalysis=new AnalysisAIService({liveSopProvider:fetchLocalSop});
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createAuthStore } = require('./auth-store');
const { createAuthService } = require('./auth-service');
const { hashPassword, validateEmail } = require('./auth-core');
const { createAutoTradeStore } = require('./auto-trade-store');
const { createAutoTradeService } = require('./auto-trade-service');
const {
  createGcpInstanceIdentityVerifier,
  createGcpRequestReplayGuard,
  identityError
} = require('./gcp-instance-identity');
const { parseGcpWorkerFleet } = require('./gcp-worker-fleet');

const { AnalysisAlerts } = require('./analysis-alert-service');
const { SignalOutcomeStore } = require('./signal-outcome-store');
const { targetReachMap } = require('./target-reach-map');
let analysisAlerts = null;
let positionTelegram = null;
let globalUserTradeMonitor = null;
let adminTelegram = null;
let accountHandover = null;
let signalOutcomes = null;
let currentSignalRecords = null;
let guideTelemetry={enabled:false,lastAt:null,error:false};
require('./analysis-alert-bus').on('market', market => require('./analysis-alert-input').ingestMarket(analysisAlerts,market,'both'));

const scalpingTf=1;
const entryTimeframes=[1,3];
const PUBLIC_PORT = Number(process.env.PORT || 8080);
const V17_PORT = Number(process.env.ZENCORE_INTERNAL_V17_PORT || (process.env.NODE_ENV==='test'?PUBLIC_PORT+3:10003));
const SITE_MODE = String(process.env.SITE_MODE || 'legacy').toLowerCase();
const AUTH_ENABLED = /^(?:1|true|yes|on)$/i.test(String(process.env.ZENCORE_AUTH_ENABLED || ''));
const AUTH_MEMORY = /^(?:1|true|yes|on)$/i.test(String(process.env.ZENCORE_AUTH_MEMORY || ''));
const INSECURE_COOKIE = /^(?:1|true|yes|on)$/i.test(String(process.env.ZENCORE_INSECURE_COOKIE || ''));
const ALLOW_ORIGINLESS_AUTH = /^(?:1|true|yes|on)$/i.test(String(process.env.ZENCORE_ALLOW_ORIGINLESS_AUTH || ''));
const REGISTRATION_ENABLED = !/^(?:0|false|no|off)$/i.test(String(process.env.ZENCORE_REGISTRATION_ENABLED || 'true'));
const DEFAULT_IB_CODE = String(process.env.ZENCORE_DEFAULT_IB_CODE || 'nazir').trim().toLowerCase();
const IB_REGISTRY_JSON = String(process.env.ZENCORE_IB_REGISTRY_JSON || '').trim();
const { systemRole, adminActivityPath } = require('./system-owner');
const PUBLIC_VIEWER_ENABLED = /^(?:1|true|yes|on)$/i.test(
  String(process.env.ZENCORE_PUBLIC_VIEWER_ENABLED || '')
);
const PUBLIC_VIEWER_EMAIL = String(process.env.ZENCORE_PUBLIC_VIEWER_EMAIL || '').trim().toLowerCase();
const PUBLIC_VIEWER_PASSWORD = String(process.env.ZENCORE_PUBLIC_VIEWER_PASSWORD || '');
const PUBLIC_VIEWER_NAME = String(process.env.ZENCORE_PUBLIC_VIEWER_NAME || 'ZenCore Public Viewer').trim();
const AUTOTRADE_ENABLED = AUTH_ENABLED && /^(?:1|true|yes|on)$/i.test(String(process.env.ZENCORE_AUTOTRADE_ENABLED || ''));
const AUTOTRADE_EXECUTION_ENABLED = AUTOTRADE_ENABLED && /^(?:1|true|yes|on)$/i.test(String(process.env.ZENCORE_AUTOTRADE_EXECUTION_ENABLED || ''));
// Client EA transport supports REAL/DEMO independently of the legacy hosted gate.
// Trader ON/confirmation, account binding and MT5 permissions still gate orders.
const LOCAL_EA_EXECUTION_ENABLED = AUTOTRADE_ENABLED && /^(?:1|true|yes|on)$/i.test(String(process.env.ZENCORE_LOCAL_EA_EXECUTION_ENABLED ?? 'true'));
const AUTOTRADE_MEMORY = /^(?:1|true|yes|on)$/i.test(String(process.env.ZENCORE_AUTOTRADE_MEMORY || ''));
const POD_PROVISIONING_SECRET = String(process.env.ZENCORE_POD_PROVISIONING_SECRET || '');
const COMMAND_SIGNING_KEY = String(process.env.ZENCORE_COMMAND_SIGNING_KEY || '');
const {createWebhookIngress,readWebhook}=require('./webhook-ingress');
const webhookIngress=createWebhookIngress({secret:process.env.ZENCORE_WEBHOOK_SECRET||'',mode:process.env.ZENCORE_WEBHOOK_MODE||undefined});
const feedRelay=require('./feed-relay').createFeedRelay({target:process.env.ZENCORE_RELAY_TARGET_URL||'',secret:process.env.ZENCORE_RELAY_SECRET||'',receive:/^(1|true)$/i.test(process.env.ZENCORE_RELAY_RECEIVE_ENABLED||'')});
const AUTOTRADE_DEMO_SYMBOLS = ['XAUUSD'];
const AUTOTRADE_DEMO_CONNECTOR_VERSION = String(
  process.env.ZENCORE_AUTOTRADE_DEMO_CONNECTOR_VERSION || '2.2.2-gcp-multiuser-multipair'
);
const HOSTED_MT5_ENABLED = AUTOTRADE_ENABLED && /^(?:1|true|yes|on)$/i.test(
  String(process.env.ZENCORE_HOSTED_MT5_ENABLED || '')
);
const GCP_HOSTED_WORKER_ENABLED = HOSTED_MT5_ENABLED && /^(?:1|true|yes|on)$/i.test(
  String(process.env.ZENCORE_GCP_HOSTED_WORKER_ENABLED || '')
);
const MT5_CREDENTIAL_KEY_ID = String(process.env.ZENCORE_MT5_CREDENTIAL_KEY_ID || '');
const MT5_CREDENTIAL_PUBLIC_KEY = String(process.env.ZENCORE_MT5_CREDENTIAL_PUBLIC_KEY || '').replace(/\\n/g, '\n');
const GCP_HOSTED_WORKER_SLOT_CAPACITY = Math.min(
  50,
  Math.max(1, Number(process.env.ZENCORE_GCP_WORKER_SLOT_CAPACITY || 10) || 10)
);
const GCP_HOSTED_WORKER_FLEET_JSON = String(process.env.ZENCORE_GCP_WORKER_FLEET_JSON || '').trim();

process.env.PORT = String(V17_PORT);
require('./server-v17.js');
process.env.PORT = String(PUBLIC_PORT);

const authState = {
  ready: !AUTH_ENABLED,
  error: null,
  store: null,
  service: null
};

const autoTradeState = {
  enabled: AUTOTRADE_ENABLED,
  ready: false,
  error: null,
  store: null,
  service: null,
  workerIdentityVerifier: null,
  workerReplayGuard: null,
  dispatchTimer: null
};

const adminMonitoring = require('./admin-monitoring-service').createAdminMonitoring({
  auth: authState, trading: autoTradeState, telegram: () => analysisAlerts,
  isPaused:()=>/^(1|true|yes|on)$/i.test(process.env.ZENCORE_ENTRY_SIGNALS_PAUSED||''),
  fetchMarkets: fetchLocalAnalysisMarkets, hostedEnabled: HOSTED_MT5_ENABLED, webhook: webhookIngress
});

const chartBroker=require('./chart-broker-feed');
const systemStatus=require('./system-status-service').createSystemStatus({
  monitor:adminMonitoring,webhook:webhookIngress,relay:feedRelay,auth:authState,trading:autoTradeState,
  history:require('./indicator-chart-history').history,chartBroker,
  services:()=>({guideEnabled:guideTelemetry.enabled,guideLastAt:guideTelemetry.lastAt,guideError:guideTelemetry.error,
    positionEnabled:!!positionTelegram?.timer&&!!analysisAlerts?.token,positionLastAt:positionTelegram?.lastHealthyAt,
    adminTelegramEnabled:!!adminTelegram?.timer&&!!analysisAlerts?.token,adminTelegramLastAt:adminTelegram?.lastHealthyAt,
    recordsEnabled:!!currentSignalRecords,recordsLastAt:currentSignalRecords?.lastSync,recordsError:!!currentSignalRecords?.error,
    outcomesEnabled:!!signalOutcomes,outcomesLastAt:signalOutcomes?.lastSync,outcomesError:!!signalOutcomes?.lastError,handoverEnabled:!!accountHandover})
});

const readiness=require('./service-readiness').createReadiness({auth:authState,trading:autoTradeState,autotradeEnabled:AUTOTRADE_ENABLED,allowMemoryDatabase:process.env.NODE_ENV==='test'&&AUTH_MEMORY,webhook:webhookIngress});

const adminHealthWatchdog=require('./admin-health-watchdog').createHealthWatchdog({monitor:adminMonitoring,alerts:()=>analysisAlerts,ready:()=>authState.ready});
adminHealthWatchdog.start();

if (AUTH_ENABLED) {
  let bootstrapStore;
  let bootstrapAutoStore;
  initializeWithRetry(async () => {
    const usingMemory = !process.env.DATABASE_URL;
    const store = bootstrapStore ||= createAuthStore({
      databaseUrl: process.env.DATABASE_URL,
      allowMemory: AUTH_MEMORY && process.env.NODE_ENV !== 'production'
    });
    if (!authState.ready) {
    await store.init();
    if (IB_REGISTRY_JSON && typeof store.createIbReferrer === 'function') {
      let ibRegistry;
      try {
        ibRegistry = JSON.parse(IB_REGISTRY_JSON);
      } catch (_) {
        throw new Error('ZENCORE_IB_REGISTRY_JSON must be valid JSON.');
      }
      if (!Array.isArray(ibRegistry)) {
        throw new Error('ZENCORE_IB_REGISTRY_JSON must be a JSON array.');
      }
      for (const item of ibRegistry) {
        const code = String(item?.code || '').trim().toLowerCase();
        const displayName = String(item?.displayName || '').trim();
        if (!/^[a-z0-9][a-z0-9_-]{1,47}$/.test(code) || displayName.length < 2 || displayName.length > 80) {
          throw new Error('ZENCORE_IB_REGISTRY_JSON contains an invalid IB entry.');
        }
        await store.createIbReferrer({ code, displayName });
      }
    }
    if (PUBLIC_VIEWER_ENABLED) {
      if (!validateEmail(PUBLIC_VIEWER_EMAIL)) {
        throw new Error('ZENCORE_PUBLIC_VIEWER_EMAIL must be a valid email address.');
      }
      if (PUBLIC_VIEWER_PASSWORD.length < 10 ||
          !/[A-Za-z]/.test(PUBLIC_VIEWER_PASSWORD) ||
          !/\d/.test(PUBLIC_VIEWER_PASSWORD)) {
        throw new Error('ZENCORE_PUBLIC_VIEWER_PASSWORD must be at least 10 characters with a letter and number.');
      }
      if (PUBLIC_VIEWER_NAME.length < 2 || PUBLIC_VIEWER_NAME.length > 60) {
        throw new Error('ZENCORE_PUBLIC_VIEWER_NAME must be between 2 and 60 characters.');
      }
      if (typeof store.upsertPublicViewer !== 'function') {
        throw new Error('Public viewer store support is unavailable.');
      }
      const viewer = await store.upsertPublicViewer({
        displayName: PUBLIC_VIEWER_NAME,
        email: PUBLIC_VIEWER_EMAIL,
        passwordHash: await hashPassword(PUBLIC_VIEWER_PASSWORD)
      });
      console.log(`ZenCore public viewer ready (${viewer.email}) • VIEW ONLY`);
    }
    if(process.env.ZENCORE_MANAGED_VPS_BATCH){try{const managed=await require('./managed-vps-accounts').bootstrap(store.pool,{batch:process.env.ZENCORE_MANAGED_VPS_BATCH,defaultIbCode:DEFAULT_IB_CODE});console.log(`Managed VPS accounts ready: count=${managed.count} new=${managed.created}`);}catch(_){console.error('Managed VPS account provisioning unavailable; existing accounts unchanged');}}
    if(process.env.ZENCORE_MANAGED_VPS_EXTENSION_BATCH){try{const managed=await require('./managed-vps-accounts').bootstrap(store.pool,{batch:process.env.ZENCORE_MANAGED_VPS_EXTENSION_BATCH,defaultIbCode:DEFAULT_IB_CODE});console.log(`Managed VPS extension accounts ready: count=${managed.count} new=${managed.created}`);}catch(_){console.error('Managed VPS extension provisioning unavailable; existing accounts unchanged');}}
    if(store.pool){accountHandover=new (require('./account-handover').AccountHandover)({pool:store.pool,tradingState:userId=>autoTradeState.service.state(userId),stopTrading:(id,reset)=>autoTradeState.service.stop(id,reset)});await accountHandover.init();console.log(`Account handover ready: initialized=${accountHandover.initialized}`);}
    authState.store = store;
    authState.service = createAuthService({
      store,
      secureCookies: !INSECURE_COOKIE,
      sessionTtlMs: Number(process.env.ZENCORE_SESSION_TTL_MS) || undefined,
      defaultIbCode: DEFAULT_IB_CODE,
      publicViewerEmail: PUBLIC_VIEWER_EMAIL
    });
    analysisAlerts = new AnalysisAlerts({reentryAllowed:(user,event)=>autoTradeState.service?.reentrySignalAllowed(user,event)??false,pool:store.pool, token:process.env.ZENCORE_TELEGRAM_BOT_TOKEN || '', botName:process.env.ZENCORE_TELEGRAM_BOT_USERNAME || ''});
    try { await analysisAlerts.init(); } catch (_) { console.error('Analysis alert storage unavailable'); }
    if(store.pool&&analysisAlerts.ready){try{adminTelegram=new (require('./admin-telegram-service').AdminTelegram)({pool:store.pool,alerts:analysisAlerts});await adminTelegram.init();}catch(_){adminTelegram=null;console.error('Admin Telegram storage unavailable');}}
    try{await require('./indicator-chart-history').history.init(store.pool);}catch(_){console.error('Guide history restore unavailable; collecting live candles');}
    if(analysisAlerts.ready&&analysisAlerts.token){
      const guideScheduler=require('./telegram-trade-guide').createScheduler({getMarkets:fetchLocalAnalysisMarkets,
        history:(tf,at,symbol)=>require('./indicator-chart-history').history.snapshot(tf,at,symbol).candles,
        record:event=>analysisAlerts.recordGuide(event),timeframes:entryTimeframes.map(String)});
      guideTelemetry.enabled=true;
      const guideTimer=setInterval(()=>guideScheduler.tick().then(()=>{guideTelemetry.lastAt=Date.now();guideTelemetry.error=false;}).catch(()=>{guideTelemetry.error=true;console.error('Scheduled trade guide unavailable');}),15000);
      guideTimer.unref?.();
    }

    if(store.pool){
      const records=new (require('./current-signal-records').CurrentSignalRecords)({pool:store.pool});
      try{await records.init();currentSignalRecords=records;records.start();console.log('Durable TF1/TF15 signal records ready');}
      catch(_){console.error('Durable TF1/TF15 signal records unavailable');}
    }
    if (store.pool) {
      const collector = new SignalOutcomeStore({pool:store.pool,fetchSummary:fetchLocalValidation});
      try { await collector.init();collector.start();signalOutcomes=collector; }
      catch (_) { console.error('Persistent signal outcome storage unavailable'); }
    }
    authState.ready = true;
    console.log(`ZenCore authentication ready (${usingMemory ? 'development memory store' : 'PostgreSQL'})`);
    authState.error = null;
    }

    if (AUTOTRADE_ENABLED) {
      if (process.env.NODE_ENV === 'production' && Buffer.byteLength(POD_PROVISIONING_SECRET) < 32) {
        throw new Error('ZENCORE_POD_PROVISIONING_SECRET must be at least 32 bytes in production.');
      }
      const autoStore = bootstrapAutoStore ||= createAutoTradeStore({
        databaseUrl: process.env.DATABASE_URL,
        allowMemory: AUTOTRADE_MEMORY && process.env.NODE_ENV !== 'production'
      });
      await autoStore.init();
      if (process.env.ZENCORE_DEMO_SLOT_TRANSFER_JSON) {
        const { transferDemoSlot } = require('./demo-slot-transfer');
        try {
          const result = await transferDemoSlot(autoStore.pool, JSON.parse(process.env.ZENCORE_DEMO_SLOT_TRANSFER_JSON));
          console.log('ZenCore DEMO slot transfer:', JSON.stringify(result));
        } catch (error) {
          console.error('ZenCore DEMO slot transfer failed:', error.message);
        }
      }
      let workerFleet = [];
      if (GCP_HOSTED_WORKER_ENABLED) {
        workerFleet = parseGcpWorkerFleet(GCP_HOSTED_WORKER_FLEET_JSON, {
          projectId: process.env.ZENCORE_GCP_WORKER_PROJECT_ID,
          zone: process.env.ZENCORE_GCP_WORKER_ZONE,
          instanceName: process.env.ZENCORE_GCP_WORKER_INSTANCE,
          serviceAccountEmail: process.env.ZENCORE_GCP_WORKER_SERVICE_ACCOUNT,
          capacity: GCP_HOSTED_WORKER_SLOT_CAPACITY
        });
      }
      if (GCP_HOSTED_WORKER_ENABLED && typeof autoStore.ensureHostedWorkerHost === 'function') {
        for (const configuredWorker of workerFleet) {
          const workerHost = await autoStore.ensureHostedWorkerHost({
            provider: 'GOOGLE_CLOUD',
            projectId: configuredWorker.projectId,
            zone: configuredWorker.zone,
            instanceName: configuredWorker.instanceName,
            capacity: configuredWorker.capacity
          });
          if (workerHost) {
            console.log(`ZenCore hosted worker pool ready: ${workerHost.instanceName} • ${workerHost.capacity} slots`);
          }
        }
      }
      autoTradeState.store = autoStore;
      if (GCP_HOSTED_WORKER_ENABLED) {
        autoTradeState.workerIdentityVerifier = createGcpInstanceIdentityVerifier({
          audience: process.env.ZENCORE_GCP_WORKER_AUDIENCE,
          workers: workerFleet
        });
        autoTradeState.workerReplayGuard = createGcpRequestReplayGuard();
      }
      const localEaExecutionEmails = String(process.env.ZENCORE_LOCAL_EA_EXECUTION_EMAILS || '')
        .split(',').map(email => email.trim().toLowerCase()).filter(Boolean);
      const localEaExecutionUserIds = [];
      for (const email of localEaExecutionEmails) {
        const user = await store.findUserForLogin(email);
        if (user && user.role !== 'viewer' && user.status === 'active') localEaExecutionUserIds.push(user.id);
      }
      console.log(`ZenCore local EA scoped account gate: ${localEaExecutionUserIds.length} account(s)`);
      const localEaDemoExecutionUserIds=[];
      for(const email of String(process.env.ZENCORE_LOCAL_EA_DEMO_EXECUTION_EMAILS||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean)){
        const user=await store.findUserForLogin(email);
        if(user&&user.role!=='viewer'&&user.status==='active')localEaDemoExecutionUserIds.push(user.id);
      }
      console.log(`ZenCore local EA demo-only scoped gate: ${localEaDemoExecutionUserIds.length} account(s)`);
      autoTradeState.service = createAutoTradeService({
        store: autoStore,
        getAutoEntryPause: () => store.getAutoEntryPause(),
        scalpingChoices:true,
        onConfirmedPositions: snapshot=>positionTelegram?.observe(snapshot),
        viewerAccount:async userId=>(await authState.store.findUserByIdForLogin(userId))?.role==='viewer',
        entryAccessAllowed:async userId=>{const u=await authState.store.findUserByIdForLogin(userId);return require('./account-access').allowed(u)&&require('./account-handover').canTrade(u);},
        commandSigningKey: COMMAND_SIGNING_KEY,
        allowDemoExecution: AUTOTRADE_EXECUTION_ENABLED,
        allowLocalEaExecution: LOCAL_EA_EXECUTION_ENABLED,
        allowLocalEaDemoExecution:/^(1|true|yes|on)$/i.test(process.env.ZENCORE_LOCAL_EA_DEMO_EXECUTION_ENABLED||''),
        localEaExecutionUserIds,
        localEaDemoExecutionUserIds,
        localEaDemoAccountMask:process.env.ZENCORE_LOCAL_EA_DEMO_ACCOUNT_MASK||'',
        getLatestMarket:(symbol,tf)=>autoTradeState.realtimeDispatcher?.getLatestMarket(symbol,tf),
        onDispatchDiagnostic: report => console.log('ZenCore pair dispatch:', JSON.stringify(report)),
        allowedDemoSymbols: AUTOTRADE_DEMO_SYMBOLS,
        allowMt5Symbols: true,
        requiredDemoConnectorVersion: AUTOTRADE_DEMO_CONNECTOR_VERSION,
        hostedMt5Enabled: HOSTED_MT5_ENABLED,
        hostedWorkerEnabled: GCP_HOSTED_WORKER_ENABLED,
        hostedWorkerAccountId: process.env.ZENCORE_GCP_WORKER_HOSTED_ACCOUNT_ID,
        credentialKeyId: MT5_CREDENTIAL_KEY_ID,
        credentialPublicKey: MT5_CREDENTIAL_PUBLIC_KEY
      });
      if(store.pool&&analysisAlerts?.ready){try{positionTelegram?.stop();positionTelegram=new (require('./position-telegram').PositionTelegram)({pool:store.pool,store:autoStore,alerts:analysisAlerts});await positionTelegram.init();positionTelegram.diagnostics=true;positionTelegram.start();console.log('Personal MT5 position Telegram notifications ready');}catch(_){positionTelegram=null;console.error('Position Telegram notifications unavailable');}}
      autoTradeState.error = null;
      autoTradeState.ready = true;
      console.log(`ZenCore Auto Trade control plane ready (${usingMemory ? 'development memory store' : 'PostgreSQL'}) • execution ${AUTOTRADE_EXECUTION_ENABLED ? 'UNLOCKED' : 'LOCKED'} • hosted MT5 ${HOSTED_MT5_ENABLED ? 'ENVELOPE ENABLED' : 'LOCKED'} • GCP worker ${GCP_HOSTED_WORKER_ENABLED ? 'IDENTITY ENABLED' : 'LOCKED'}`);
      startAutoTradeDispatcher();
    }
  }, {onError(error, {retry}) {
    const state = authState.ready ? autoTradeState : authState;
    state.error = error;
    state.ready = false;
    console.error(`ZenCore initialization unavailable (${safeCode(error)}); ${retry ? 'retry scheduled' : 'configuration requires repair'}.`);
  }});

}

const AUTH_CSP = [
  "default-src 'self'",
  "base-uri 'none'",
  "connect-src 'self'",
  "font-src 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "img-src 'self' data:",
  "object-src 'none'",
  "script-src 'self'",
  "style-src 'self'"
].join('; ');

const authAttempts = new Map();
const AUTH_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const AUTH_ATTEMPT_LIMIT = 10;
let authAttemptOperations = 0;

function securityHeaders(csp = null) {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
  };
  if (csp) headers['Content-Security-Policy'] = csp;
  return headers;
}

function sendAsset(res, file, type, extraHeaders = {}) {
  try {
    const body = fs.readFileSync(path.join(__dirname, file));
    res.writeHead(200, {
      'Content-Type': type,
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      ...securityHeaders(),
      ...extraHeaders
    });
    return res.end(body);
  } catch (_) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...securityHeaders() });
    return res.end('Asset not found');
  }
}

function sendAuthAsset(res, file, type) {
  return sendAsset(res, file, type, securityHeaders(AUTH_CSP));
}

function sendJson(res, code, value, extraHeaders = {}) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    ...securityHeaders(),
    ...extraHeaders
  });
  res.end(JSON.stringify(value));
}

function redirect(res, location, code = 302) {
  res.writeHead(code, {
    Location: location,
    'Cache-Control': 'no-store',
    ...securityHeaders()
  });
  res.end();
}

function proxy(req, res, targetPath, body=null) {
  const headers = { ...req.headers, host: `127.0.0.1:${V17_PORT}` };
  if(body!==null){headers['content-length']=Buffer.byteLength(body);delete headers['transfer-encoding'];}
  delete headers['authorization'];
  const proxied = http.request({
    hostname: '127.0.0.1',
    port: V17_PORT,
    path: targetPath || req.url,
    method: req.method,
    headers
  }, upstream => {
    res.writeHead(upstream.statusCode || 200, upstream.headers);
    upstream.pipe(res);
  });
  proxied.on('error', error => {
    if (res.headersSent) {
      try { res.end(); } catch (_) {}
      return;
    }
    sendJson(res, 503, { ok: false, error: 'ZenCore analysis stack is starting', detail: error.message });
  });
  if(body!==null)proxied.end(body);else req.pipe(proxied);
}

function readJson(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    let overflow = false;
    req.setEncoding('utf8');
    req.on('data', chunk => {
      if (overflow) return;
      body += chunk;
      if (Buffer.byteLength(body) > limit) overflow = true;
    });
    req.on('end', () => {
      if (overflow) return reject(Object.assign(new Error('Request too large'), { code: 'TOO_LARGE' }));
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (_) {
        reject(Object.assign(new Error('Invalid JSON'), { code: 'INVALID_JSON' }));
      }
    });
    req.on('error', reject);
  });
}

function requestOriginAllowed(req) {
  const origin = String(req.headers.origin || '');
  if (!origin) return process.env.NODE_ENV !== 'production' || ALLOW_ORIGINLESS_AUTH;
  const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const forwardedProto = String(req.headers['x-forwarded-proto'] || (INSECURE_COOKIE ? 'http' : 'https')).split(',')[0].trim();
  try {
    const parsed = new URL(origin);
    return parsed.host === forwardedHost && parsed.protocol === `${forwardedProto}:`;
  } catch (_) {
    return false;
  }
}

function attemptKey(req, pathname, email) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = forwarded || req.socket.remoteAddress || 'unknown';
  return crypto.createHash('sha256').update(`${pathname}|${ip}|${String(email || '').toLowerCase()}`).digest('hex');
}

function consumeAttempt(key) {
  const now = Date.now();
  authAttemptOperations += 1;
  if (authAttemptOperations % 100 === 0) {
    for (const [storedKey, value] of authAttempts) {
      if (value.resetAt <= now) authAttempts.delete(storedKey);
    }
  }
  const current = authAttempts.get(key);
  if (!current || current.resetAt <= now) {
    authAttempts.set(key, { count: 1, resetAt: now + AUTH_ATTEMPT_WINDOW_MS });
    return { allowed: true, retryAfter: 0 };
  }
  if (current.count >= AUTH_ATTEMPT_LIMIT) {
    return { allowed: false, retryAfter: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
  }
  current.count += 1;
  return { allowed: true, retryAfter: 0 };
}

function authUnavailable(res) {
  return sendJson(res, 503, {
    ok: false,
    error: 'Sistem akaun ZenCore belum tersedia. Cuba semula sebentar lagi.'
  });
}

async function requireSession(req, res, redirectTo = null) {
  if (!authState.ready || !authState.service) {
    if (redirectTo) redirect(res, redirectTo);
    else authUnavailable(res);
    return null;
  }
  try {
    const session = await authState.service.sessionFromRequest(req);
    if (!session) {
      if (redirectTo) redirect(res, redirectTo);
      else sendJson(res, 401, { ok: false, error: 'Sesi tamat. Sila log masuk semula.' });
      return null;
    }
    if(session.user.role==='client'&&session.user.handoverState!=='LIVE'&&!require('./account-handover').allowedPath(new URL(req.url,'http://localhost').pathname,session.user.handoverState)){if(redirectTo)redirect(res,'/onboarding');else sendJson(res,403,{ok:false,code:'ACCOUNT_HANDOVER_REQUIRED',error:'Lengkapkan serahan admin dan profil dahulu.',handoverState:session.user.handoverState});return null;}
    if (session.user.role === 'viewer' && !['GET', 'HEAD'].includes(req.method)) {
      sendJson(res, 403, { ok: false, code: 'VIEW_ONLY', error: 'Akaun View Public untuk paparan sahaja.' });
      return null;
    }
    // End authenticated streams when the client's access period ends as well.
    const deadline=session.user.role==='client'?new Date(session.user.accessExpiresAt).getTime():NaN;
    if(Number.isFinite(deadline)&&deadline>Date.now()){
      const expiryTimer=setTimeout(()=>res.end(),deadline-Date.now());expiryTimer.unref?.();
      res.once('close',()=>clearTimeout(expiryTimer));
    }
    return session;
  } catch (_) {
    if (redirectTo) redirect(res, redirectTo);
    else authUnavailable(res);
    return null;
  }
}


function landingForRole(role) {
  return '/app';
}

function ibActor(user) {
  if (user?.role === 'ib') return user;
  if (user?.role === 'admin' && user.ibPartnerAccess === true) return { ...user, role: 'ib', adminIbContext: true };
  return null;
}

async function requireRole(req, res, role, redirectTo = null) {
  const session = await requireSession(req, res, redirectTo);
  if (!session) return null;
  if (role === 'ib' ? !ibActor(session.user) : session.user.role !== role) {
    if (redirectTo) {
      redirect(res, landingForRole(session.user.role));
    } else {
      sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'Akses tidak dibenarkan untuk akaun ini.' });
    }
    return null;
  }
  return session;
}


async function clientTradingSummary(userId) {
  if (!autoTradeState.ready || !autoTradeState.service) {
    return { available: false, status: 'STARTING' };
  }
  try {
    const state = await autoTradeState.service.state(userId);
    return {
      available: true,
      mode: state.mode || 'DEMO',
      connection: state.connection ? {
        state: state.connection.state || null,
        label: state.connection.label || null,
        online: state.connection.online === true,
        connected: state.connection.connected === true,
        ready: state.connection.ready === true
      } : null,
      control: {
        desiredState: state.control?.desiredState || 'STOPPED',
        effectiveState: state.control?.effectiveState || 'STOPPED',
        executionRolloutUnlocked: state.control?.executionRolloutUnlocked === true
      },
      mt5: {
        status: state.hostedMt5?.status || state.hostedAccount?.status || 'NOT_CONNECTED',
        executionReady: state.hostedMt5?.executionReady === true,
        accountMask: state.hostedAccount?.accountMask || state.pod?.accountMask || null,
        serverMask: state.hostedAccount?.serverMask || state.pod?.serverMask || null,
        brokerMask: state.hostedAccount?.brokerMask || state.pod?.brokerMask || null,
        workerSlotCode: state.hostedAccount?.workerSlotCode || null,
        workerSlotNumber: state.hostedAccount?.workerSlotNumber || null,
        workerHostName: state.hostedAccount?.workerHostName || state.hostedAccount?.workerCell || null
      },
      settings: state.settings ? {
        capitalUsd: state.settings.capitalUsd ?? null,
        lotPerLayer: state.settings.lotPerLayer ?? null,
        layers: state.settings.layers ?? null,
        totalLot: state.settings.totalLot ?? null,
        symbols: Array.isArray(state.settings.symbols) ? state.settings.symbols : []
      } : null,
      summary: {
        openPositions: Number(state.summary?.openPositions || 0),
        floatingProfitUsd: Number(state.summary?.floatingProfitUsd || 0),
        totalVolume: Number(state.summary?.totalVolume || 0)
      }
    };
  } catch (error) {
    return { available: false, status: 'UNAVAILABLE' };
  }
}


function sanitizeAdminAuditDetail(value, depth = 0) {
  if (depth > 5) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.slice(0, 30).map(item => sanitizeAdminAuditDetail(item, depth + 1));
  if (!value || typeof value !== 'object') {
    if (typeof value === 'string') return value.slice(0, 240);
    return value;
  }
  const blocked = /(password|credential|token|secret|private|cipher|wrapped|envelope|authorization|cookie)/i;
  const output = {};
  for (const [key, item] of Object.entries(value).slice(0, 40)) {
    output[key] = blocked.test(key) ? '[REDACTED]' : sanitizeAdminAuditDetail(item, depth + 1);
  }
  return output;
}

async function effectiveRegistrationSetting() {
  let databaseEnabled = true;
  if (authState.store && typeof authState.store.getSystemSettings === 'function') {
    try {
      const settings = await authState.store.getSystemSettings();
      databaseEnabled = settings?.registrationEnabled !== false;
    } catch (_) {}
  }
  return {
    envEnabled: REGISTRATION_ENABLED,
    databaseEnabled,
    effective: REGISTRATION_ENABLED && databaseEnabled
  };
}

async function handleManagementApi(req, res, pathname, session) {
  if (!authState.ready || !authState.service) return authUnavailable(res);
  try {
    if (pathname.startsWith('/api/admin/') && (systemRole(session.user) === 'system_admin' ||
        (pathname === '/api/admin/system/auto-entry' && systemRole(session.user) === 'owner')) &&
        ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const { action, target } = adminActivityPath(pathname);
      const auditId = await authState.store.beginAdminActivity(session.user, action, target);
      res.once('finish', () => {
        authState.store.finishAdminActivity(auditId, res.statusCode)
          .catch(() => console.error('ZenCore admin activity result not recorded', auditId));
      });
    }
    if (pathname.startsWith('/api/admin/owner/')) {
      res.setHeader('Cache-Control', 'no-store');
      if (systemRole(session.user) !== 'owner') return sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'System Owner sahaja.' });
      if (req.method === 'GET' && pathname === '/api/admin/owner/admins') {
        return sendJson(res, 200, { ok: true, admins: await authState.service.systemAdmins(session.user) });
      }
      if (req.method === 'GET' && pathname === '/api/admin/owner/activity') {
        const before = new URL(req.url, 'http://localhost').searchParams.get('before');
        return sendJson(res, 200, { ok: true, ...await authState.service.systemAdminActivity(session.user, before) });
      }
      if (req.method === 'GET' && pathname === '/api/admin/owner/accounts') {
        const query = new URL(req.url, 'http://localhost').searchParams;
        return sendJson(res, 200, { ok: true, ...await authState.service.listRoleAccounts(session.user, {
          search: query.get('search'), offset: query.get('offset')
        }) });
      }
      const ibAccessUpdate = /^\/api\/admin\/owner\/accounts\/([0-9a-f-]{36})\/ib-access$/i.exec(pathname);
      const roleUpdate = /^\/api\/admin\/owner\/accounts\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/role$/i.exec(pathname);
      const revoke = /^\/api\/admin\/owner\/admins\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/revoke$/i.exec(pathname);
      if (req.method === 'POST' && (pathname === '/api/admin/owner/admins' || revoke || roleUpdate || ibAccessUpdate)) {
        if (!requestOriginAllowed(req)) return sendJson(res, 403, { ok: false, error: 'Origin tidak dibenarkan.' });
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const key = attemptKey(req, '/api/admin/owner/reauth', session.user.id);
        const limit = consumeAttempt(key);
        if (!limit.allowed) return sendJson(res, 429, { ok: false, error: 'Terlalu banyak cubaan. Cuba semula sebentar lagi.' }, { 'Retry-After': String(limit.retryAfter) });
        if (ibAccessUpdate) {
          const result = await authState.service.setAdminIbAccess(session.user, ibAccessUpdate[1], body);
          authAttempts.delete(key);
          return sendJson(res, 200, { ok: true, ...result });
        }
        if (roleUpdate) {
          const result = await authState.service.changeAccountRole(session.user, roleUpdate[1], body);
          authAttempts.delete(key);
          return sendJson(res, 200, { ok: true, ...result });
        }
        const admin = await authState.service.changeSystemAdmin(session.user, body, revoke?.[1] ?? null);
        authAttempts.delete(key);
        return sendJson(res, revoke ? 200 : 201, { ok: true, admin });
      }
      return sendJson(res, 404, { ok: false, error: 'Laluan System Owner tidak dijumpai.' });
    }
    const promotionMatch = pathname.match(/^\/api\/(admin|ib)\/promotion(?:\/([a-z0-9_-]{1,48}))?$/i);
    if (promotionMatch) {
      const actor = promotionMatch[1] === 'ib' ? ibActor(session.user) : session.user.role === 'admin' ? session.user : null;
      if (!actor) return sendJson(res, 403, { ok: false, code: 'FORBIDDEN' });
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'GET') return sendJson(res, 200, { ok: true, promotion: await authState.service.promotionForUser(actor, promotionMatch[2] || '') });
      if (req.method === 'PATCH') {
        if (!requestOriginAllowed(req)) return sendJson(res, 403, { ok: false, error: 'Origin tidak dibenarkan.' });
        const body = await parseApiJson(req, res);
        if (body === null) return;
        return sendJson(res, 200, { ok: true, promotion: await authState.service.updatePromotionPhone(actor, body, promotionMatch[2] || '') });
      }
      return sendJson(res, 405, { ok: false, error: 'Method tidak dibenarkan.' });
    }
    if (req.method === 'GET' && ['/api/admin/connections', '/api/ib/connections'].includes(pathname)) {
      const actor = pathname.startsWith('/api/ib/') ? ibActor(session.user) : session.user.role === 'admin' ? session.user : null;
      if (!actor) return sendJson(res, 403, { ok: false, code: 'FORBIDDEN' });
      res.setHeader('Cache-Control', 'no-store');
      if (!autoTradeState.ready || !autoTradeState.service) return sendJson(res, 503, { ok: false, error: 'Connection monitor unavailable.' });
      return sendJson(res, 200, await listConnectionMonitor(actor, authState.service, autoTradeState.service));
    }
    if (pathname.startsWith('/api/admin/')) {
      if (session.user.role !== 'admin') {
        return sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'Admin access required.' });
      }
      if (pathname === '/api/admin/system/auto-entry') {
        res.setHeader('Cache-Control', 'no-store');
        if (!systemRole(session.user)) return sendJson(res,403,{ok:false,error:'Admin atau Owner aktif diperlukan.'});
        const environmentPaused = /^(1|true|yes|on)$/i.test(process.env.ZENCORE_ENTRY_SIGNALS_PAUSED||'');
        if (req.method === 'GET') return sendJson(res,200,{ok:true,...await authState.store.getAutoEntryPause(),environmentPaused});
        if (req.method !== 'PATCH') return sendJson(res,405,{ok:false,error:'Method tidak dibenarkan.'});
        if (!requestOriginAllowed(req)) return sendJson(res,403,{ok:false,error:'Origin tidak dibenarkan.'});
        const body = await parseApiJson(req,res);
        if (body === null && res.headersSent) return;
        if (typeof body?.paused !== 'boolean') return sendJson(res,400,{ok:false,error:'Pilihan STOP atau sambung diperlukan.'});
        return sendJson(res,200,{ok:true,...await authState.store.setAutoEntryPause(body.paused),environmentPaused});
      }
      if(pathname==='/api/admin/vps/resolve'&&req.method==='POST'){
        if(!requestOriginAllowed(req))return sendJson(res,403,{ok:false,error:'Origin tidak dibenarkan.'});
        const body=await parseApiJson(req,res);if(body===null)return;
        return sendJson(res,200,await require('./admin-vps-setup').resolve(session.user,authState.store,body.loginId));
      }
      const lifecycle=pathname.match(/^\/api\/admin\/clients\/([0-9a-f-]{36})\/(handover|handover\/release|reset-account|master-reset|switch-mt5|setup\/state|setup\/settings|setup\/manual-exit|setup\/execution-diagnostics|setup\/ea-connect)$/i);
      if(lifecycle){res.setHeader('Cache-Control','no-store');if(!accountHandover)return sendJson(res,503,{ok:false,error:'Servis serahan belum tersedia.'});const id=lifecycle[1],action=lifecycle[2];
        if(req.method==='GET'&&action==='handover')return sendJson(res,200,await accountHandover.status(id));
        if(req.method==='GET'&&action==='setup/state'){await accountHandover.row(id);const state=await autoTradeState.service.state(id);state.control.canTurnOn=false;state.control.canEnter=false;state.control.strategyReason='SETUP ADMIN — lengkapkan serahan dan profil user dahulu.';state.setupTarget=await accountHandover.status(id);return sendJson(res,200,state);}
        if(req.method==='GET'&&action==='setup/execution-diagnostics')return sendJson(res,200,{ok:true,commands:[]});
        if(!requestOriginAllowed(req))return sendJson(res,403,{ok:false,error:'Origin tidak dibenarkan.'});const body=await parseApiJson(req,res);if(body===null){if(!res.headersSent)sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});return;}if(typeof body!=='object'||Array.isArray(body))return sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});
        if(req.method==='PUT'&&action==='setup/settings'){const target=await accountHandover.row(id);if(require('./account-handover').state(target)!=='ADMIN_SETUP')return sendJson(res,409,{ok:false,error:'Setup ini hanya dibuka pada fasa Admin Setup.'});return sendJson(res,200,await autoTradeState.service.saveSettings(id,body));}
        if(req.method==='PUT'&&action==='setup/manual-exit'){
          if(!autoTradeState.ready||!autoTradeState.service)return autoTradeUnavailable(res);
          const target=await accountHandover.row(id);
          if(require('./account-handover').state(target)!=='ADMIN_SETUP')return sendJson(res,409,{ok:false,error:'Setup ini hanya dibuka pada fasa Admin Setup.'});
          return sendJson(res,200,await autoTradeState.service.saveManualExit(id,body));
        }
        if(req.method==='POST'&&action==='setup/ea-connect'){if(!autoTradeState.ready||!autoTradeState.service)return autoTradeUnavailable(res);return sendJson(res,201,await require('./admin-vps-setup').connect(session.user,accountHandover,autoTradeState.service,id));}
        if(req.method==='POST'&&action==='handover/release')return sendJson(res,200,await accountHandover.release(session.user,id));
        if(req.method==='POST'&&action==='switch-mt5')return sendJson(res,200,await accountHandover.switchMt5(session.user,id,body));
        if(req.method==='POST'&&action==='master-reset')return sendJson(res,200,await accountHandover.masterReset(session.user,id,body));
        if(req.method==='POST'&&action==='reset-account')return sendJson(res,200,await accountHandover.reset(session.user,id,body));
        return sendJson(res,405,{ok:false,error:'Kaedah tidak dibenarkan.'});
      }
      if(pathname.startsWith('/api/admin/telegram/')){
        res.setHeader('Cache-Control','no-store');
        if(!adminTelegram)return sendJson(res,503,{ok:false,error:'Servis mesej admin belum tersedia.'});
        try{
          if(req.method==='GET'&&pathname==='/api/admin/telegram/recipients')return sendJson(res,200,await adminTelegram.catalog(session.user));
          if(req.method==='GET'&&pathname==='/api/admin/telegram/history')return sendJson(res,200,await adminTelegram.history(session.user));
          if(req.method==='GET'&&/^\/api\/admin\/telegram\/jobs\/[0-9a-f-]{36}$/i.test(pathname))return sendJson(res,200,await adminTelegram.details(session.user,pathname.split('/').pop()));
          if(req.method!=='POST')return sendJson(res,405,{ok:false,error:'Method tidak dibenarkan.'});
          if(!requestOriginAllowed(req))return sendJson(res,403,{ok:false,error:'Origin tidak dibenarkan.'});
          const body=await parseApiJson(req,res);if(body===null){if(!res.headersSent)sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});return;}if(typeof body!=='object'||Array.isArray(body))return sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});
          if(!body||typeof body!=='object'||Array.isArray(body))return sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});
          if(pathname==='/api/admin/telegram/preview')return sendJson(res,200,await adminTelegram.preview(session.user,body));
          if(pathname==='/api/admin/telegram/send')return sendJson(res,200,await adminTelegram.send(session.user,body.draftId));
          return sendJson(res,404,{ok:false,error:'Endpoint tidak dijumpai.'});
        }catch(e){return sendJson(res,e.status||503,{ok:false,error:e.status?e.message:'Servis mesej admin tidak tersedia. Cuba lagi.'});}
      }
      if(pathname==='/api/admin/monitoring/notifications'){
        res.setHeader('Cache-Control','no-store');
        if(!analysisAlerts?.ready)return sendJson(res,503,{ok:false,error:'Servis alert belum tersedia.'});
        if(req.method==='GET')return sendJson(res,200,{ok:true,...await analysisAlerts.healthSettings(session.user.id)});
        if(req.method==='POST'){
          if(!requestOriginAllowed(req))return sendJson(res,403,{ok:false,error:'Origin tidak dibenarkan.'});
          const body=await readJson(req);
          return sendJson(res,200,{ok:true,...await analysisAlerts.withUserLock(session.user.id,'healthSettings',body)});
        }
        return sendJson(res,405,{ok:false,error:'Method tidak dibenarkan.'});
      }
      if(pathname==='/api/admin/user-trade-monitor') {
        res.setHeader('Cache-Control','no-store');
        if(!globalUserTradeMonitor) globalUserTradeMonitor=require('./admin-user-trade-service').createUserTradeMonitoring({auth:authState,trading:autoTradeState});
        if(req.method==='GET')return sendJson(res,200,await globalUserTradeMonitor.snapshot(session.user));
        if(req.method==='POST') {
          if(!requestOriginAllowed(req))return sendJson(res,403,{ok:false,error:'Origin tidak dibenarkan.'});
          const body=await readJson(req);return sendJson(res,200,await globalUserTradeMonitor.save(session.user,body));
        }
        return sendJson(res,405,{ok:false,error:'Method tidak dibenarkan.'});
      }
      if (pathname === '/api/admin/system-status') {
        res.setHeader('Cache-Control','no-store');
        if(!systemRole(session.user))return sendJson(res,403,{ok:false,code:'FORBIDDEN'});
        if(req.method!=='GET')return sendJson(res,405,{ok:false,error:'Method tidak dibenarkan.'});
        return sendJson(res,200,await systemStatus.snapshot(session.user));
      }
      if (req.method === 'GET' && pathname === '/api/admin/monitoring') {
        res.setHeader('Cache-Control', 'no-store');
        return sendJson(res, 200, await adminMonitoring.snapshot(session.user));
      }
      if (req.method === 'GET' && pathname === '/api/admin/registrations') {
        const url = new URL(req.url, 'http://localhost');
        return sendJson(res, 200, {ok:true, ...await authState.service.adminRegistrations(session.user, {
          status:url.searchParams.get('status')||'pending', offset:url.searchParams.get('offset')
        })});
      }
      const registrationReview = pathname.match(/^\/api\/admin\/registrations\/([0-9a-f-]{36})\/review$/i);
      if (req.method === 'POST' && registrationReview) {
        if (!requestOriginAllowed(req)) return sendJson(res,403,{ok:false,error:'Permintaan tidak dibenarkan.'});
        const body = await parseApiJson(req,res); if (body === null) return;
        return sendJson(res,200,{ok:true,client:await authState.service.reviewRegistration(session.user,registrationReview[1],body)});
      }
      if (req.method === 'GET' && pathname === '/api/admin/overview') {
        return sendJson(res, 200, { ok: true, ...(await authState.service.adminOverview(session.user)) });
      }
      if (req.method === 'GET' && pathname === '/api/admin/mt5') {
        if (!autoTradeState.ready || !autoTradeState.store ||
            typeof autoTradeState.store.listAdminMt5Overview !== 'function') {
          return sendJson(res, 200, { ok: true, ready: false, accounts: [] });
        }
        const [accounts, workerPool] = await Promise.all([
          autoTradeState.store.listAdminMt5Overview(1000),
          typeof autoTradeState.store.getHostedWorkerPoolOverview === 'function'
            ? autoTradeState.store.getHostedWorkerPoolOverview()
            : Promise.resolve({
                hosts: [],
                totals: { capacity: 0, assigned: 0, active: 0, waiting: 0 }
              })
        ]);
        return sendJson(res, 200, {
          ok: true,
          ready: true,
          executionUnlocked: AUTOTRADE_EXECUTION_ENABLED,
          requiredConnectorVersion: AUTOTRADE_EXECUTION_ENABLED ? AUTOTRADE_DEMO_CONNECTOR_VERSION : null,
          workerPool,
          accounts: await Promise.all(accounts.map(async row => ({
            ...row, monitor: await autoTradeState.service.connectionMonitor(row.userId)
          })))
        });
      }
      if (req.method === 'GET' && pathname === '/api/admin/activity') {
        if (!autoTradeState.ready || !autoTradeState.store ||
            typeof autoTradeState.store.listAdminAudit !== 'function') {
          return sendJson(res, 200, { ok: true, ready: false, events: [] });
        }
        const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
        const window = {};
        for (const key of ['after','before']) {
          if (!url.searchParams.has(key)) continue;
          const raw=url.searchParams.get(key), value=Number(raw);
          if(!raw || !Number.isSafeInteger(value) || value<=0 || value>8640000000000000) return sendJson(res,400,{ok:false,error:'Masa audit tidak sah.'});
          window[key]=value;
        }
        if(window.after && window.before && window.after>window.before) return sendJson(res,400,{ok:false,error:'Julat masa audit tidak sah.'});
        const events = await autoTradeState.store.listAdminAudit(Number(url.searchParams.get('limit') || 150),window);
        return sendJson(res, 200, {
          ok: true,
          ready: true,
          events: events.map(event => ({
            ...event,
            detail: sanitizeAdminAuditDetail(event.detail || {})
          }))
        });
      }
      if (req.method === 'GET' && pathname === '/api/admin/system') {
        const registration = await effectiveRegistrationSetting();
        return sendJson(res, 200, {
          ok: true,
          settings: {
            authentication: AUTH_ENABLED,
            registration,
            autoTrade: AUTOTRADE_ENABLED,
            executionUnlocked: AUTOTRADE_EXECUTION_ENABLED,
            hostedMt5: HOSTED_MT5_ENABLED,
            gcpWorkerIdentity: GCP_HOSTED_WORKER_ENABLED,
            defaultIbCode: DEFAULT_IB_CODE,
            demoSymbols: AUTOTRADE_DEMO_SYMBOLS,
            requiredConnectorVersion: AUTOTRADE_DEMO_CONNECTOR_VERSION
          }
        });
      }
      if (req.method === 'PATCH' && pathname === '/api/admin/system/registration') {
        if (!requestOriginAllowed(req)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
        }
        if (!authState.store || typeof authState.store.setRegistrationEnabled !== 'function') {
          return sendJson(res, 503, { ok: false, error: 'System settings store belum tersedia.' });
        }
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const requested = body.enabled === true;
        if (requested && !REGISTRATION_ENABLED) {
          return sendJson(res, 409, {
            ok: false,
            code: 'REGISTRATION_ENV_LOCKED',
            error: 'Registration dikunci oleh environment production dan tidak boleh dibuka dari dashboard.'
          });
        }
        await authState.store.setRegistrationEnabled(requested);
        return sendJson(res, 200, {
          ok: true,
          registration: await effectiveRegistrationSetting()
        });
      }
      if (req.method === 'GET' && pathname === '/api/admin/clients') {
        const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
        const clients = await authState.service.adminClients(session.user, {
          ibCode: String(url.searchParams.get('ib') || '').trim().toLowerCase(),
          limit: Number(url.searchParams.get('limit') || 200)
        });
        return sendJson(res, 200, { ok: true, clients });
      }
      const adminClientDetailMatch = pathname.match(/^\/api\/admin\/clients\/([0-9a-f-]{36})$/i);
      if (req.method === 'GET' && adminClientDetailMatch) {
        const client = await authState.service.adminClientDetail(session.user, adminClientDetailMatch[1]);
        return sendJson(res, 200, {
          ok: true,
          client,
          trading: await clientTradingSummary(client.id)
        });
      }
      const adminIbDetailMatch = pathname.match(/^\/api\/admin\/ibs\/([a-z0-9_-]{2,48})$/i);
      if (req.method === 'GET' && adminIbDetailMatch) {
        const detail = await authState.service.adminIbDetail(session.user, adminIbDetailMatch[1]);
        return sendJson(res, 200, { ok: true, ...detail });
      }
      const adminClientStatusMatch = pathname.match(/^\/api\/admin\/clients\/([0-9a-f-]{36})\/status$/i);
      if (req.method === 'PATCH' && adminClientStatusMatch) {
        if (!requestOriginAllowed(req)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
        }
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const client = await authState.service.setAdminClientActive(
          session.user, adminClientStatusMatch[1], body.active === true
        );
        return sendJson(res, 200, { ok: true, client });
      }
      const adminClientProfileMatch = pathname.match(/^\/api\/admin\/clients\/([0-9a-f-]{36})\/profile$/i);
      if (req.method === 'PATCH' && adminClientProfileMatch) {
        if (!requestOriginAllowed(req)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
        }
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const client = await authState.service.updateAdminClientProfile(
          session.user, adminClientProfileMatch[1], body
        );
        return sendJson(res, 200, { ok: true, client });
      }

      const adminClientPasswordMatch = pathname.match(/^\/api\/admin\/clients\/([0-9a-f-]{36})\/password$/i);
      if (req.method === 'POST' && adminClientPasswordMatch) {
        if (!requestOriginAllowed(req)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
        }
        const body = await parseApiJson(req, res);
        if (body === null) return;
        await authState.service.resetAdminClientPassword(
          session.user, adminClientPasswordMatch[1], body
        );
        return sendJson(res, 200, {
          ok: true,
          changed: true,
          message: 'Password client berjaya direset. Semua sesi client telah ditamatkan.'
        });
      }

      const adminClientIbMatch = pathname.match(/^\/api\/admin\/clients\/([0-9a-f-]{36})\/ib$/i);
      if (req.method === 'PATCH' && adminClientIbMatch) {
        if (!requestOriginAllowed(req)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
        }
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const result = await authState.service.reassignAdminClientIb(
          session.user, adminClientIbMatch[1], body.ibCode
        );
        return sendJson(res, 200, { ok: true, ...result });
      }

      const adminClientPromoteMatch = pathname.match(/^\/api\/admin\/clients\/([0-9a-f-]{36})\/promote-ib$/i);
      if (req.method === 'POST' && adminClientPromoteMatch) {
        if (!requestOriginAllowed(req)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
        }
        const trading = await clientTradingSummary(adminClientPromoteMatch[1]);
        const effective = String(trading?.control?.effectiveState || 'STOPPED').toUpperCase();
        const openPositions = Number(trading?.summary?.openPositions || 0);
        if (trading?.available === true &&
            (openPositions > 0 || !['STOPPED', 'UNPROVISIONED'].includes(effective))) {
          return sendJson(res, 409, {
            ok: false,
            code: 'CLIENT_TRADING_ACTIVE',
            error: 'Hentikan Auto Trade dan pastikan tiada posisi terbuka sebelum client ditukar kepada IB.'
          });
        }
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const promoted = await authState.service.promoteAdminClientToIb(
          session.user, adminClientPromoteMatch[1], body
        );
        return sendJson(res, 200, { ok: true, ...promoted });
      }
      if (req.method === 'POST' && pathname === '/api/admin/ibs') {
        if (!requestOriginAllowed(req)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
        }
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const created = await authState.service.createIb(session.user, body);
        return sendJson(res, 201, { ok: true, ...created });
      }
      const adminIbPasswordMatch = pathname.match(/^\/api\/admin\/ibs\/([a-z0-9_-]{2,48})\/password$/i);
      if (req.method === 'POST' && adminIbPasswordMatch) {
        if (!requestOriginAllowed(req)) return sendJson(res, 403, { ok:false, error:'Permintaan tidak dibenarkan.' });
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const key=attemptKey(req, '/api/admin/ibs/password', session.user.id);
        const limit=consumeAttempt(key);
        if (!limit.allowed) return sendJson(res, 429, { ok:false, error:'Terlalu banyak cubaan. Cuba lagi sebentar.' },
          { 'Retry-After': String(limit.retryAfter) });
        await authState.service.resetAdminIbPassword(session.user, adminIbPasswordMatch[1], body);
        authAttempts.delete(key);
        return sendJson(res, 200, {
          ok:true, changed:true, message:'Kata laluan akaun IB telah ditetapkan semula. Semua sesi IB telah ditamatkan.'
        });
      }
      const ibStatusMatch = pathname.match(/^\/api\/admin\/ibs\/([0-9a-f-]{36})\/status$/i);
      if (req.method === 'PATCH' && ibStatusMatch) {
        if (!requestOriginAllowed(req)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
        }
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const referrer = await authState.service.setIbActive(session.user, ibStatusMatch[1], body.active === true);
        return sendJson(res, 200, { ok: true, referrer });
      }
      return sendJson(res, 404, { ok: false, error: 'Admin route tidak dijumpai.' });
    }

    if (pathname.startsWith('/api/ib/')) {
      const actor = ibActor(session.user);
      if (!actor) {
        return sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'IB access required.' });
      }
      if(pathname.startsWith('/api/ib/telegram/')){
        res.setHeader('Cache-Control','no-store');
        if(!adminTelegram)return sendJson(res,503,{ok:false,error:'Servis mesej admin belum tersedia.'});
        try{
          if(req.method==='GET'&&pathname==='/api/ib/telegram/recipients')return sendJson(res,200,await adminTelegram.catalog(actor,true));
          if(req.method==='GET'&&pathname==='/api/ib/telegram/history')return sendJson(res,200,await adminTelegram.history(actor,true));
          if(req.method==='GET'&&/^\/api\/ib\/telegram\/jobs\/[0-9a-f-]{36}$/i.test(pathname))return sendJson(res,200,await adminTelegram.details(actor,pathname.split('/').pop(),true));
          if(req.method!=='POST')return sendJson(res,405,{ok:false,error:'Method tidak dibenarkan.'});
          if(!requestOriginAllowed(req))return sendJson(res,403,{ok:false,error:'Origin tidak dibenarkan.'});
          const body=await parseApiJson(req,res);if(body===null){if(!res.headersSent)sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});return;}if(typeof body!=='object'||Array.isArray(body))return sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});
          if(!body||typeof body!=='object'||Array.isArray(body))return sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});
          if(pathname==='/api/ib/telegram/preview')return sendJson(res,200,await adminTelegram.preview(actor,body,true));
          if(pathname==='/api/ib/telegram/send')return sendJson(res,200,await adminTelegram.send(actor,body.draftId,true));
          return sendJson(res,404,{ok:false,error:'Endpoint tidak dijumpai.'});
        }catch(e){return sendJson(res,e.status||503,{ok:false,error:e.status?e.message:'Servis mesej admin tidak tersedia. Cuba lagi.'});}
      }
      if (req.method === 'GET' && pathname === '/api/ib/overview') {
        return sendJson(res, 200, { ok: true, ...(await authState.service.ibOverview(actor)) });
      }
      if (req.method === 'GET' && pathname === '/api/ib/clients') {
        return sendJson(res, 200, { ok: true, clients: await authState.service.ibClients(actor) });
      }
      const ibClientDetailMatch = pathname.match(/^\/api\/ib\/clients\/([0-9a-f-]{36})$/i);
      if (req.method === 'GET' && ibClientDetailMatch) {
        const client = await authState.service.ibClientDetail(actor, ibClientDetailMatch[1]);
        return sendJson(res, 200, {
          ok: true,
          client,
          trading: await clientTradingSummary(client.id)
        });
      }
      const ibClientPasswordMatch = pathname.match(/^\/api\/ib\/clients\/([0-9a-f-]{36})\/password$/i);
      if (req.method === 'POST' && ibClientPasswordMatch) {
        if (!requestOriginAllowed(req)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
        }
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const key = attemptKey(req, 'ib-client-password', actor.id);
        const limit = consumeAttempt(key);
        if (!limit.allowed) {
          return sendJson(res, 429, { ok: false, error: 'Terlalu banyak cubaan. Cuba lagi sebentar.' },
            { 'Retry-After': String(limit.retryAfter) });
        }
        await authState.service.resetIbClientPassword(actor, ibClientPasswordMatch[1], body);
        authAttempts.delete(key);
        return sendJson(res, 200, {
          ok: true, changed: true,
          message: 'Kata laluan pengguna berjaya ditetapkan semula. Semua sesi log masuk pengguna telah ditamatkan.'
        });
      }
      const ibClientStatusMatch = pathname.match(/^\/api\/ib\/clients\/([0-9a-f-]{36})\/status$/i);
      if (req.method === 'PATCH' && ibClientStatusMatch) {
        if (!requestOriginAllowed(req)) {
          return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
        }
        const body = await parseApiJson(req, res);
        if (body === null) return;
        const client = await authState.service.setIbClientActive(
          actor, ibClientStatusMatch[1], body.active === true
        );
        return sendJson(res, 200, { ok: true, client });
      }
      return sendJson(res, 404, { ok: false, error: 'IB route tidak dijumpai.' });
    }

    return sendJson(res, 404, { ok: false, error: 'Management route tidak dijumpai.' });
  } catch (error) {
    if (error?.status) {
      return sendJson(res, error.status, {
        ok: false, code: error.code, error: error.message, fields: error.fields || undefined
      });
    }
    console.error('ZenCore management request failed:', error?.message || 'Unknown error');
    return sendJson(res, 500, { ok: false, error: 'Permintaan management tidak dapat diselesaikan.' });
  }
}


async function handleAccountApi(req, res, pathname, session) {
  if (!authState.ready || !authState.service) return authUnavailable(res);
  if (session.user.role !== 'client') {
    return sendJson(res, 403, { ok: false, code: 'FORBIDDEN', error: 'Client access required.' });
  }
  try {
    if (req.method === 'GET' && pathname === '/api/account/profile') {
      const profile = await authState.service.ownClientProfile(session.user);
      return sendJson(res, 200, {
        ok: true,
        profile,
        trading: await clientTradingSummary(profile.id)
      });
    }
    if (req.method === 'PATCH' && pathname === '/api/account/profile') {
      if (!requestOriginAllowed(req)) {
        return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
      }
      const body = await parseApiJson(req, res);
      if (body === null) return;
      const profile = await authState.service.updateOwnClientProfile(session.user, body);
      return sendJson(res, 200, { ok: true, profile });
    }
    if (req.method === 'POST' && pathname === '/api/account/password') {
      if (!requestOriginAllowed(req)) {
        return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
      }
      const body = await parseApiJson(req, res);
      if (body === null) return;
      await authState.service.changeOwnClientPassword(session.user, body);
      return sendJson(res, 200, {
        ok: true,
        changed: true,
        message: 'Password berjaya ditukar. Sila log masuk semula.'
      }, { 'Set-Cookie': authState.service.clearCookie() });
    }
    return sendJson(res, 404, { ok: false, error: 'Account route tidak dijumpai.' });
  } catch (error) {
    if (error?.status) {
      return sendJson(res, error.status, {
        ok: false, code: error.code, error: error.message, fields: error.fields || undefined
      });
    }
    console.error('ZenCore account request failed:', error?.message || 'Unknown error');
    return sendJson(res, 500, { ok: false, error: 'Permintaan akaun tidak dapat diselesaikan.' });
  }
}

async function handleAuthApi(req, res, pathname) {
  if (!authState.ready || !authState.service) return authUnavailable(res);

  const promotionMatch = pathname.match(/^\/auth\/promotion\/([a-z0-9_-]{1,48})$/i);
  if (req.method === 'GET' && promotionMatch) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Origin');
    if (req.headers.origin === 'https://zencore-terminal.magicpeony2.chatgpt.site') res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    try { return sendJson(res, 200, { ok: true, promotion: await authState.service.publicPromotion(promotionMatch[1]) }); }
    catch (error) { return sendJson(res, error.status || 503, { ok: false, error: error.status ? error.message : 'Maklumat IB belum tersedia.' }); }
  }

  const referrerMatch = pathname.match(/^\/auth\/referrer\/([a-z0-9_-]{1,48})$/i);
  if (req.method === 'GET' && referrerMatch) {
    try {
      const referrer = await authState.service.resolveReferrer(decodeURIComponent(referrerMatch[1]));
      return sendJson(res, 200, { ok: true, referrer });
    } catch (error) {
      if (error?.status) return sendJson(res, error.status, { ok: false, code: error.code, error: error.message });
      return authUnavailable(res);
    }
  }

  if (req.method === 'GET' && pathname === '/auth/me') {
    const session = await authState.service.sessionFromRequest(req);
    if (!session) return sendJson(res, 401, { ok: false, authenticated: false });
    return sendJson(res, 200, { ok: true, authenticated: true, user: session.user });
  }

  if (req.method !== 'POST' || !['/auth/login', '/auth/register', '/auth/logout'].includes(pathname)) {
    return sendJson(res, 404, { ok: false, error: 'Route tidak dijumpai.' });
  }

  if (!requestOriginAllowed(req)) {
    return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
  }

  if (pathname === '/auth/logout') {
    await authState.service.logoutFromRequest(req);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': authState.service.clearCookie() });
  }

  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    return sendJson(res, error.code === 'TOO_LARGE' ? 413 : 400, {
      ok: false,
      error: error.code === 'TOO_LARGE' ? 'Permintaan terlalu besar.' : 'Format permintaan tidak sah.'
    });
  }

  const key = attemptKey(req, pathname, body.email);
  const limit = consumeAttempt(key);
  if (!limit.allowed) {
    return sendJson(res, 429, {
      ok: false,
      error: 'Terlalu banyak cubaan. Tunggu sebentar dan cuba semula.'
    }, { 'Retry-After': String(limit.retryAfter) });
  }

  if (pathname === '/auth/register') {
    const registration = await effectiveRegistrationSetting();
    if (!registration.effective) {
      return sendJson(res, 403, { ok: false, error: 'Pendaftaran baharu sedang ditutup oleh Admin.' });
    }
    const ibCode = String(body.ibCode || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(ibCode)) {
      return sendJson(res, 400, {
        ok: false,
        code: 'REGISTRATION_LINK_REQUIRED',
        error: 'Pendaftaran hanya melalui link rasmi Admin atau IB.',
        fields: { ibCode: 'Link pendaftaran yang sah diperlukan.' }
      });
    }
    try {
      const referrer = await authState.service.resolveReferrer(ibCode);
      if (referrer?.fallback === true || String(referrer?.code || '').toLowerCase() !== ibCode) {
        return sendJson(res, 400, {
          ok: false,
          code: 'INVALID_REGISTRATION_LINK',
          error: 'Link pendaftaran tidak sah atau tidak aktif.',
          fields: { ibCode: 'Minta link baharu daripada Admin atau IB.' }
        });
      }
    } catch (_) {
      return sendJson(res, 400, {
        ok: false,
        code: 'INVALID_REGISTRATION_LINK',
        error: 'Link pendaftaran tidak sah atau tidak aktif.',
        fields: { ibCode: 'Minta link baharu daripada Admin atau IB.' }
      });
    }
  }
  if (pathname === '/auth/register' && body.riskAccepted !== true) {
    return sendJson(res, 400, {
      ok: false,
      error: 'Pengesahan risiko diperlukan.',
      fields: { riskAck: 'Tandakan pengesahan ini untuk meneruskan.' }
    });
  }

  try {
    const result = pathname === '/auth/register'
      ? await authState.service.register(body)
      : await authState.service.login(body);
    authAttempts.delete(key);
    return sendJson(res, pathname === '/auth/register' ? 201 : 200, {
      ok: true,
      user: result.user,
      pendingApproval: result.pendingApproval === true
    }, result.token ? { 'Set-Cookie': authState.service.createCookie(result.token) } : {});
  } catch (error) {
    if (error?.status) {
      return sendJson(res, error.status, {
        ok: false,
        code: error.code,
        error: error.message,
        fields: error.fields || undefined
      });
    }
    console.error('ZenCore auth request failed:', error.message);
    return sendJson(res, 500, { ok: false, error: 'Permintaan tidak dapat diselesaikan.' });
  }
}

function autoTradeUnavailable(res) {
  return sendJson(res, 503, {
    ok: false,
    code: autoTradeState.enabled ? 'AUTOTRADE_STARTING' : 'AUTOTRADE_DISABLED',
    error: autoTradeState.enabled
      ? 'Auto Trade control plane belum tersedia.'
      : 'Auto Trade belum diaktifkan pada environment ini.'
  });
}

function autoTradeError(res, error) {
  if (error?.status) {
    return sendJson(res, error.status, {
      ok: false,
      code: error.code,
      error: error.message,
      fields: error.fields || undefined
    });
  }
  console.error('ZenCore Auto Trade request failed:', error?.message || 'Unknown error');
  return sendJson(res, 500, { ok: false, error: 'Permintaan Auto Trade tidak dapat diselesaikan.' });
}

function bearerToken(req) {
  const header = String(req.headers.authorization || '');
  const match = header.match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1] : '';
}

function safeSecretEqual(actual, expected) {
  const left = Buffer.from(String(actual || ''));
  const right = Buffer.from(String(expected || ''));
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

async function parseApiJson(req, res) {
  try {
    return await readJson(req, 32 * 1024);
  } catch (error) {
    sendJson(res, error.code === 'TOO_LARGE' ? 413 : 400, {
      ok: false,
      error: error.code === 'TOO_LARGE' ? 'Permintaan terlalu besar.' : 'Format permintaan tidak sah.'
    });
    return null;
  }
}

async function handleHostedExecutionApi(req, res, pathname) {
  if (!autoTradeState.ready || !autoTradeState.service) return autoTradeUnavailable(res);
  if (!GCP_HOSTED_WORKER_ENABLED || !autoTradeState.workerIdentityVerifier ||
      !autoTradeState.workerReplayGuard) {
    return sendJson(res, 409, {
      ok: false,
      code: 'HOSTED_WORKER_LOCKED',
      error: 'Google hosted worker masih dikunci.'
    });
  }
  const hostedAckMatch = pathname.match(/^\/api\/hosted-execution\/commands\/([0-9a-f-]{36})\/ack$/i);
  const hostedRouteAllowed = req.method === 'POST' && (
    pathname === '/api/hosted-execution/assignments' ||
    pathname === '/api/hosted-execution/lease' ||
    pathname === '/api/hosted-execution/heartbeat' ||
    pathname === '/api/hosted-execution/commands/next' ||
    !!hostedAckMatch
  );
  if (!hostedRouteAllowed) {
    return sendJson(res, 404, { ok: false, error: 'Route hosted worker tidak dijumpai.' });
  }
  const token = bearerToken(req);
  if (!token || token.length > 20_000) {
    return sendJson(res, 401, { ok: false, error: 'Google hosted worker tidak dibenarkan.' });
  }
  try {
    // Compute metadata identity tokens can be cached for their lifetime. The signed
    // identity is therefore reusable, while each HTTPS request carries a fresh,
    // instance-bound request ID that is accepted only once.
    const identity = await autoTradeState.workerIdentityVerifier.verify(token, { consume: false });
    const body = await parseApiJson(req, res);
    if (body === null) return;
    const request = autoTradeState.workerReplayGuard.consume(identity, body);
    if (typeof autoTradeState.store.consumeHostedWorkerRequest !== 'function') {
      throw identityError('GCP_REPLAY_STORE_UNAVAILABLE', 'Google worker replay store tidak tersedia.', 503);
    }
    const persisted = await autoTradeState.store.consumeHostedWorkerRequest(
      identity, request.requestId, request.requestTimestamp, Date.now()
    );
    if (!persisted) {
      throw identityError('GCP_REQUEST_REPLAY', 'Google worker request telah digunakan.', 409);
    }
    if (pathname === '/api/hosted-execution/assignments') {
      return sendJson(res, 200, await autoTradeState.service.listHostedAssignments(identity));
    }
    if (pathname === '/api/hosted-execution/lease') {
      return sendJson(res, 200, await autoTradeState.service.leaseHostedAccount(identity, body));
    }
    if (pathname === '/api/hosted-execution/heartbeat') {
      return sendJson(res, 200, await autoTradeState.service.hostedHeartbeat(identity, body));
    }
    if (pathname === '/api/hosted-execution/commands/next') {
      return sendJson(res, 200, await autoTradeState.service.nextHostedCommand(identity, body));
    }
    return sendJson(res, 200, await autoTradeState.service.acknowledgeHostedCommand(
      identity, hostedAckMatch[1], body
    ));
  } catch (error) {
    return autoTradeError(res, error);
  }
}

async function handleAutoTradeUserApi(req, res, pathname, session) {
  if (session.user.role === 'viewer') {
    if (req.method === 'GET' && pathname === '/api/auto-trade/state') {
      return sendJson(res, 200, {
        ok: true,
        mode: 'DEMO',
        viewerMode: true,
        control: {
          desiredState: 'STOPPED',
          effectiveState: 'STOPPED',
          canEnter: false,
          canTurnOn: false,
          executionRolloutUnlocked: false,
          executionSymbols: ['XAUUSD'],
          lastError: null
        },
        connection: {
          state: 'VIEW_ONLY',
          label: 'PUBLIC DEMO • NO MT5 CONNECTION',
          online: false,
          connected: false,
          ready: false
        },
        pod: null,
        pairing: null,
        hostedAccount: null,
        hostedMt5: {
          available: false,
          executionReady: false,
          status: 'VIEW_ONLY',
          message: 'Public demo memaparkan Auto Trade tanpa sambungan MT5.'
        },
        settings: {
          capitalUsd: 1000,
          lotPerLayer: 0.01,
          layers: 3,
          totalLot: 0.03,
          symbols: ['XAUUSD'],
          riskAcknowledgedAt: null
        },
        positions: [],
        audit: [],
        summary: {
          openPositions: 0,
          floatingProfitUsd: 0,
          totalVolume: 0
        },
        ui: { autoTradeConfigured: true },
        generatedAt: Date.now()
      });
    }
    return sendJson(res, 403, {
      ok: false,
      code: 'VIEW_ONLY',
      error: 'Public demo ialah paparan view-only. Tiada sambungan atau kawalan Auto Trade dibenarkan.'
    });
  }
  if (!autoTradeState.ready || !autoTradeState.service) return autoTradeUnavailable(res);
  const userId = session.user.id;
  try {
    if (req.method === 'GET' && pathname === '/api/auto-trade/state') {
      return sendJson(res, 200, await autoTradeState.service.state(userId));
    }
    if (req.method === 'POST' && pathname === '/api/auto-trade/reset-link') {
      if (!requestOriginAllowed(req)) return sendJson(res,403,{ok:false,error:'Origin tidak dibenarkan.'});
      const limit=consumeAttempt(attemptKey(req,pathname,userId));
      if(!limit.allowed) return sendJson(res,429,{ok:false,error:'Cuba semula sebentar lagi.'});
      return sendJson(res,200,await autoTradeState.service.resetLocalEaLink(userId));
    }
    if (req.method === 'POST' && pathname === '/api/auto-trade/ea-connect') {
      if (!requestOriginAllowed(req)) return sendJson(res, 403, { ok: false, error: 'Origin tidak dibenarkan.' });
      const key = attemptKey(req, pathname, userId);
      const limit = consumeAttempt(key);
      if (!limit.allowed) return sendJson(res, 429, { ok: false, error: 'Cuba semula sebentar lagi.' });
      return sendJson(res, 201, await autoTradeState.service.connectLocalEa(userId));
    }
    if (req.method === 'GET' && pathname === '/api/auto-trade/execution-diagnostics') {
      return sendJson(res, 200, await autoTradeState.service.executionDiagnostics(userId));
    }
    if (req.method === 'GET' && pathname === '/api/auto-trade/credential-key') {
      return sendJson(res, 200, autoTradeState.service.credentialEncryptionConfig());
    }
    if (req.method === 'GET' && pathname === '/api/auto-trade/manual-order') {
      const params = new URL(req.url,'http://localhost').searchParams;
      return sendJson(res,200,await autoTradeState.service.manualOrderStatus(userId,params.get('id'),params.get('after')));
    }
    if (!requestOriginAllowed(req)) {
      return sendJson(res, 403, { ok: false, error: 'Permintaan tidak dibenarkan.' });
    }
    if (req.method === 'PUT' && pathname === '/api/auto-trade/settings') {
      const body = await parseApiJson(req, res);
      if (body === null) return;
      return sendJson(res, 200, await autoTradeState.service.saveSettings(userId, body));
    }
    if (req.method === 'PUT' && pathname === '/api/auto-trade/manual-exit') {
      const body = await parseApiJson(req, res);
      if (body === null) return;
      return sendJson(res, 200, await autoTradeState.service.saveManualExit(userId, body));
    }
    if (req.method === 'POST' && pathname === '/api/auto-trade/pairing') {
      const body = await parseApiJson(req, res);
      if (body === null) return;
      const key = attemptKey(req, pathname, userId);
      const limit = consumeAttempt(key);
      if (!limit.allowed) {
        return sendJson(res, 429, {
          ok: false,
          error: 'Terlalu banyak kod pairing dijana. Tunggu sebentar dan cuba semula.'
        }, { 'Retry-After': String(limit.retryAfter) });
      }
      return sendJson(res, 201, await autoTradeState.service.createPairingSession(userId, body));
    }
    if (req.method === 'POST' && pathname === '/api/auto-trade/hosted-account') {
      const body = await parseApiJson(req, res);
      if (body === null) return;
      const key = attemptKey(req, pathname, userId);
      const limit = consumeAttempt(key);
      if (!limit.allowed) {
        return sendJson(res, 429, {
          ok: false,
          error: 'Terlalu banyak cubaan sambungan MT5. Tunggu sebentar dan cuba semula.'
        }, { 'Retry-After': String(limit.retryAfter) });
      }
      const stepUp = await authState.service.reauthenticate(userId, body.zencorePassword);
      if (stepUp) authAttempts.delete(key);
      const { zencorePassword: _discardedPassword, ...encryptedOnly } = body;
      return sendJson(res, 202, await autoTradeState.service.connectHostedAccount(
        userId,
        encryptedOnly,
        stepUp
      ));
    }
    if (req.method === 'POST' && pathname === '/api/auto-trade/manual-order') {
      const body = await parseApiJson(req,res);
      if (body === null) return;
      return sendJson(res,202,await autoTradeState.service.manualOrder(userId,body));
    }
    if (req.method === 'POST' && pathname === '/api/auto-trade/manual-close-all') {
      const body = await parseApiJson(req,res);
      if (body === null) return;
      return sendJson(res,202,await autoTradeState.service.manualCloseAll(userId,body));
    }
    if (req.method === 'POST' && pathname === '/api/auto-trade/on') {
      const body = await parseApiJson(req, res);
      if (body === null) return;
      return sendJson(res, 202, await autoTradeState.service.turnOn(userId, body));
    }
    if (req.method === 'POST' && pathname === '/api/auto-trade/stop') {
      const body = await parseApiJson(req, res);
      if (body === null) return;
      return sendJson(res, 202, await autoTradeState.service.stop(userId));
    }
    if (req.method === 'POST' && pathname === '/api/auto-trade/emergency-close') {
      const body = await parseApiJson(req, res);
      if (body === null) return;
      const key = attemptKey(req, pathname, userId);
      const limit = consumeAttempt(key);
      if (!limit.allowed) {
        return sendJson(res, 429, {
          ok: false,
          error: 'Terlalu banyak cubaan pengesahan. Tunggu sebentar dan cuba semula.'
        }, { 'Retry-After': String(limit.retryAfter) });
      }
      const stepUp = await authState.service.reauthenticate(userId, body.password);
      if (stepUp) authAttempts.delete(key);
      return sendJson(res, 202, await autoTradeState.service.emergencyCloseAll(
        userId,
        { confirmation: body.confirmation },
        stepUp
      ));
    }
    return sendJson(res, 404, { ok: false, error: 'Route Auto Trade tidak dijumpai.' });
  } catch (error) {
    return autoTradeError(res, error);
  }
}

async function handleExecutionApi(req, res, pathname) {
  if (!autoTradeState.ready || !autoTradeState.service) return autoTradeUnavailable(res);
  if (req.method === 'POST' && pathname === '/api/execution/pair') {
    const key = attemptKey(req, pathname, 'secure-pod');
    const limit = consumeAttempt(key);
    if (!limit.allowed) {
      return sendJson(res, 429, {
        ok: false,
        error: 'Terlalu banyak cubaan pairing. Tunggu sebentar dan cuba semula.'
      }, { 'Retry-After': String(limit.retryAfter) });
    }
    const body = await parseApiJson(req, res);
    if (body === null) return;
    try {
      const result = await autoTradeState.service.pairTraderOwnedPod(body);
      authAttempts.delete(key);
      return sendJson(res, 201, result);
    } catch (error) {
      return autoTradeError(res, error);
    }
  }
  const token = bearerToken(req) || String(req.headers['x-zencore-pod-token'] || '');
  if (!token || token.length > 256) {
    return sendJson(res, 401, { ok: false, error: 'Secure Pod tidak dibenarkan.' });
  }
  try {
    if (req.method === 'GET' && pathname === '/api/execution/link-status') return sendJson(res,200,await autoTradeState.service.executionLinkStatus(token));
    if(req.method==='POST'&&pathname==='/api/execution/broker-metadata') {
      const body=await parseApiJson(req,res);if(body===null){if(!res.headersSent)sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});return;}if(typeof body!=='object'||Array.isArray(body))return sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});
      return sendJson(res,200,await autoTradeState.service.reportBrokerMetadata(token,body));
    }
    if (req.method === 'POST' && pathname === '/api/execution/heartbeat') {
      const body = await parseApiJson(req, res);
      if (body === null) return;
      return sendJson(res, 200, await autoTradeState.service.heartbeat(token, body));
    }
    if (req.method === 'GET' && pathname === '/api/execution/commands/next') {
      const waitMode = new URL(req.url, 'http://localhost').searchParams.get('wait');
      return sendJson(res, 200, await autoTradeState.service.nextCommand(token, waitMode === '2' ? 1500 : waitMode === '1' ? 500 : 0));
    }
    const match = pathname.match(/^\/api\/execution\/commands\/([0-9a-f-]{36})\/ack$/i);
    if (req.method === 'POST' && match) {
      const body = await parseApiJson(req, res);
      if (body === null) return;
      return sendJson(res, 200, await autoTradeState.service.acknowledgeCommand(token, match[1], body));
    }
    return sendJson(res, 404, { ok: false, error: 'Route Secure Pod tidak dijumpai.' });
  } catch (error) {
    return autoTradeError(res, error);
  }
}

async function handlePodProvisioning(req, res) {
  if (!autoTradeState.ready || !autoTradeState.service) return autoTradeUnavailable(res);
  if (!safeSecretEqual(bearerToken(req), POD_PROVISIONING_SECRET)) {
    return sendJson(res, 401, { ok: false, error: 'Provisioning tidak dibenarkan.' });
  }
  const body = await parseApiJson(req, res);
  if (body === null) return;
  const userId = String(body.userId || '');
  if (!/^[0-9a-f-]{36}$/i.test(userId)) {
    return sendJson(res, 400, { ok: false, error: 'User ID tidak sah.' });
  }
  try {
    const user = await authState.store.findUserByIdForLogin(userId);
    if (!require('./account-access').allowed(user) || user.role === 'viewer') {
      return sendJson(res, 404, { ok: false, error: 'Akaun ZenCore tidak dijumpai.' });
    }
    const result = await autoTradeState.service.provisionDemoPod(userId, body.label);
    return sendJson(res, 201, {
      ok: true,
      pod: result.pod,
      token: result.token,
      commandSigningKey: result.commandSigningKey,
      tokenNotice: 'Machine credentials ini dipaparkan sekali sahaja dan mesti dihantar terus ke Secure Pod.'
    });
  } catch (error) {
    return autoTradeError(res, error);
  }
}

// Read-only analysis projection. Never pass this snapshot to order dispatch.
let dashboardCockpitReader;
async function fetchLocalAnalysisMarkets(live=false){
  const markets=await fetchLocalMarkets();
  const analysis=[
    ...require('./tf2-ribbon-market-hub').analysisMarkets(),
    ...require('./tf15-market-hub').analysisMarkets()
  ];
  if(live)return markets.concat(analysis);
  const keys=new Set(analysis.map(m=>m.symbol+'|'+m.timeframe));
  return markets.filter(m=>!keys.has(m.symbol+'|'+m.timeframe)).concat(analysis);
}

function fetchLocalMarkets() {
  return new Promise((resolve, reject) => {
    const request = http.get({
      hostname: '127.0.0.1', port: V17_PORT, path: '/api/markets',
      headers: { Accept: 'application/json' }, timeout: 3000
    }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        if (body.length < 2 * 1024 * 1024) body += chunk;
      });
      response.on('end', () => {
        if (response.statusCode !== 200) return reject(new Error(`Market API HTTP ${response.statusCode}`));
        try {
          const parsed = JSON.parse(body);
          resolve([...(Array.isArray(parsed.markets) ? parsed.markets : []),...require('./strategy-market-hub').markets(),...require('./tf3-market-hub').markets(),...require('./tf2-ribbon-market-hub').markets()]);
        } catch (_) {
          reject(new Error('Market API returned invalid JSON'));
        }
      });
    });
    request.on('timeout', () => request.destroy(new Error('Market API timeout')));
    request.on('error', reject);
  });
}

function fetchLocalSop(symbol) {
  return new Promise((resolve, reject) => {
    const request = http.get({
      hostname: '127.0.0.1', port: V17_PORT,
      path: `/api/prediction/${encodeURIComponent(symbol)}`,
      headers: { Accept: 'application/json' }, timeout: 3000
    }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        body += chunk;
        if (body.length > 128 * 1024) request.destroy(new Error('SOP response too large'));
      });
      response.on('end', () => {
        if (response.statusCode !== 200) return reject(new Error('SOP unavailable'));
        try {
          const data = JSON.parse(body), sop = data.strategyNormal || {};
          const dataAt = typeof data.receivedAt === 'number' ? data.receivedAt : Date.parse(data.receivedAt);
          if (data.symbol !== symbol || data.freshness !== 'LIVE' || !Number.isFinite(dataAt))
            return resolve(null);
          const sourceBarTime = typeof data.sourceBarTime === 'number' ? data.sourceBarTime : Date.parse(data.sourceBarTime);
          const plan = sop.plan && Object.fromEntries(['entry','sl','tp1','tp2','tp3']
            .map(key => [key, sop.plan[key] != null && Number.isFinite(Number(sop.plan[key])) ? Number(sop.plan[key]) : null]));
          resolve({symbol,side: ['BUY','SELL'].includes(sop.side) ? sop.side : 'WAIT',
            state: String(sop.state || 'WAIT').slice(0, 24),
            reason: String(sop.reason || '').slice(0, 200), dataAt, sourceBarTime, plan,
            gates: Array.isArray(sop.sop?.gates) ? sop.sop.gates.map(g=>({label:String(g.label||'').slice(0,90),pass:g.pass===true})) : [],
            score: sop.score != null && Number.isFinite(Number(sop.score)) ? Math.max(0, Math.min(100, Number(sop.score))) : null,
            grade: String(data.grade || '').slice(0, 8),
            stability: data.stability != null && Number.isFinite(Number(data.stability)) ? Math.max(0, Math.min(100, Number(data.stability))) : null,
            readiness: data.readiness != null && Number.isFinite(Number(data.readiness)) ? Math.max(0, Math.min(100, Number(data.readiness))) : null,
            dashboard: data.dashboard ? Object.fromEntries(
              ['barStatus','marketStructure','momentum','demand','volumeState','hemaTrend','dxyStatus','sdClearance','whaleState','riskState','mtfOverall','forecast3Bars','proTip','mtfTotal','globalTrend','setupProbability','confluence','relativeVolume','chop']
                .map(k=>[k,data.dashboard[k]])) : null,
            indicator: sop.sop ? {
              close: sop.sop.close3, atr: sop.sop.atr3, forecast: sop.sop.forecast,
              power: sop.sop.marketPower, green: sop.sop.sopGreen, m5Position:sop.sop.m5Position,
              ...Object.fromEntries(['ema9','ema20','ema50','hema20','hema40','waveTrend1','waveTrend2','rsi','chop','relativeVolume','globalTrend','basis']
                .map(k=>[k,sop.sop.indicatorContext?.[k]]))} : null});
        } catch (_) { reject(new Error('SOP response invalid')); }
      });
    });
    request.on('timeout', () => request.destroy(new Error('SOP timeout')));
    request.on('error', reject);
  });
}
function fetchLocalValidation(symbol) {
  return new Promise((resolve,reject)=>{
    const request=http.get({hostname:'127.0.0.1',port:V17_PORT,
      path:`/api/strategy-performance/${encodeURIComponent(symbol)}/NORMAL`,timeout:3000},response=>{
      let body='';response.setEncoding('utf8');response.on('data',chunk=>{
        body+=chunk;if(body.length>256*1024)request.destroy(new Error('Validation response too large'));
      });response.on('end',()=>{
        if(response.statusCode!==200)return reject(new Error('Validation unavailable'));
        try{resolve(JSON.parse(body));}catch{reject(new Error('Invalid validation JSON'));}
      });
    });request.on('timeout',()=>request.destroy(new Error('Validation timeout')));request.on('error',reject);
  });
}

function startAutoTradeDispatcher() {
  if (autoTradeState.dispatchTimer || !autoTradeState.service) return;
  let lastErrorLogAt = 0;
  const {createRealtimeDispatcher}=require('./realtime-dispatcher');
  const dispatcher=createRealtimeDispatcher({
    fetchMarkets:fetchLocalMarkets,
    dispatch:async (markets,isCurrent)=>{if(autoTradeState.ready){await autoTradeState.service.dispatchMarkets(markets,isCurrent);autoTradeState.dispatchLastSuccessAt=Date.now();autoTradeState.dispatchError=false;}},
    onError:error => {
    autoTradeState.dispatchError=true;
    if (Date.now() - lastErrorLogAt > 60_000) {
      lastErrorLogAt = Date.now();
      console.error('ZenCore Auto Trade dispatcher waiting:', error.message);
    }
  }});
  autoTradeState.realtimeDispatcher=dispatcher;
  const {tick,onMarket}=dispatcher;
  // Dispatch intrabar entry payload immediately; periodic checks are recovery only.
  require('./analysis-alert-bus').on('market', onMarket);
  autoTradeState.dispatchTimer = setInterval(tick, 3000);
  autoTradeState.dispatchTimer.unref?.();
  setTimeout(tick, 1000).unref?.();
}

const ibDemoHandler=require('./ib-demo-server').createDemoHandler({secure:process.env.ZENCORE_INSECURE_COOKIE!=='true'});
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  if(await ibDemoHandler(req,res,pathname))return;

  if(pathname==='/api/analysis/chart-quotes'){
    if(!['GET','POST'].includes(req.method))return sendJson(res,405,{ok:false});
    if(!chartBroker.enabled())return sendJson(res,404,{ok:false});
    if(!chartBroker.authorized(req.headers.authorization))return sendJson(res,401,{ok:false});
    if(req.method==='GET'){
      const now=Date.now();
      const feeds=Object.fromEntries(['XAUUSD','BTCUSD'].map(symbol=>[symbol,!!chartBroker.snapshot(symbol,now)]));
      return sendJson(res,200,{ok:true,feeds},{'Cache-Control':'no-store'});
    }
    try{
      const frame=chartBroker.observe(await readJson(req,4096));
      if(frame===null)return sendJson(res,422,{ok:false,error:'INVALID_QUOTE'});
      return sendJson(res,200,{ok:true,accepted:!!frame});
    }catch(error){return sendJson(res,error.code==='TOO_LARGE'?413:400,{ok:false,error:'INVALID_PAYLOAD'});}
  }

  if(req.method==='POST'&&pathname==='/webhook'){
    try{
      const receipt=webhookIngress.begin(await readWebhook(req,webhookIngress.maxBytes));
      if(receipt.duplicate)return sendJson(res,200,{ok:true,duplicate:true});
      res.once('finish',()=>receipt.finish(res.statusCode>=200&&res.statusCode<300));
      res.once('close',()=>receipt.finish(false));
      feedRelay.send(receipt.body);return proxy(req,res,'/webhook',receipt.body);
    }
    catch(error){return sendJson(res,error.status||400,{ok:false,code:error.code||'WEBHOOK_INVALID',error:'Webhook ditolak.'});}
  }
  if(req.method==='POST'&&pathname==='/relay/webhook'){
    try{
      const receipt=feedRelay.accept(await readWebhook(req,feedRelay.maxBytes),req.headers);
      res.once('finish',()=>feedRelay.applied(receipt.sourceAt,res.statusCode));
      res.setHeader('X-ZenCore-Relay-Received-At',String(receipt.receivedAt));
      return proxy(req,res,'/webhook',receipt.body);
    }catch(error){return sendJson(res,error.status||400,{ok:false,code:error.code||'RELAY_INVALID'});}
  }
  if(req.method==='GET'&&pathname==='/ready'){
    const status=await readiness.snapshot();
    status.relay=feedRelay.status();
    return sendJson(res,status.ok?200:503,{...status,autoEntry:{enabled:AUTOTRADE_EXECUTION_ENABLED||LOCAL_EA_EXECUTION_ENABLED||!!String(process.env.ZENCORE_LOCAL_EA_EXECUTION_EMAILS||'').trim(),signalsPaused:/^(1|true|yes|on)$/i.test(process.env.ZENCORE_ENTRY_SIGNALS_PAUSED||'')},demoEntry:{allUsers:/^(1|true|yes|on)$/i.test(process.env.ZENCORE_LOCAL_EA_DEMO_EXECUTION_ENABLED||''),scoped:!!String(process.env.ZENCORE_LOCAL_EA_DEMO_EXECUTION_EMAILS||'').trim(),mode:'DEMO',accountRestricted:!!String(process.env.ZENCORE_LOCAL_EA_DEMO_ACCOUNT_MASK||'')}});
  }

  if (SITE_MODE === 'closed') {
    try {
      const body = fs.readFileSync(path.join(__dirname, 'retired.html'));
      res.writeHead(410, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        ...securityHeaders()
      });
      return res.end(body);
    } catch (_) {
      res.writeHead(410, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('ZenCore legacy service is closed.');
    }
  }

  if(req.method==='GET'&&['/onboarding.js','/onboarding.css','/admin-handover.js','/admin-setup-context.js'].includes(pathname))return sendAuthAsset(res,pathname.slice(1),pathname.endsWith('.css')?'text/css; charset=utf-8':'application/javascript; charset=utf-8');
  if(AUTH_ENABLED&&req.method==='GET'&&pathname==='/onboarding'){const session=await requireRole(req,res,'client','/login');if(!session)return;return sendAuthAsset(res,'onboarding.html','text/html; charset=utf-8');}
  if(pathname==='/api/account/handover'){const session=await requireSession(req,res);if(!session)return;if(session.user.role!=='client')return sendJson(res,403,{ok:false,error:'Akaun client sahaja.'});if(!accountHandover)return sendJson(res,503,{ok:false,error:'Servis serahan belum tersedia.'});try{if(req.method==='GET')return sendJson(res,200,await accountHandover.status(session.user.id));if(req.method==='POST'&&requestOriginAllowed(req)){const body=await parseApiJson(req,res);if(body===null){if(!res.headersSent)sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});return;}if(typeof body!=='object'||Array.isArray(body))return sendJson(res,400,{ok:false,error:'Permintaan tidak sah.'});const done=await accountHandover.complete(session.user.id,body);return sendJson(res,200,done,{'Set-Cookie':authState.service.clearCookie()});}return sendJson(res,403,{ok:false,error:'Permintaan tidak dibenarkan.'});}catch(e){return sendJson(res,e.status||503,{ok:false,error:e.status?e.message:'Servis serahan tidak tersedia.'});}}
  const setupPage=pathname.match(/^\/admin\/client\/([0-9a-f-]{36})\/setup$/i);
  if(AUTH_ENABLED&&req.method==='GET'&&setupPage){const session=await requireRole(req,res,'admin','/login');if(!session)return;res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end(fs.readFileSync(path.join(__dirname,'auto-trade.html'),'utf8').replace('<head>','<head><script src="/admin-setup-context.js"></script>'));}
  if (req.method === 'GET' && ['/system-status.js','/system-status.css','/admin-user-trade.js','/admin-user-trade.css','/admin-registrations.js','/admin-registrations.css','/pine-insights.js','/pine-insights.css','/admin-monitoring-snapshot.js','/admin-monitoring.js','/admin-monitoring.css','/gold-copilot-core.js','/gold-copilot.js','/dashboard-live-core.js','/terminal-v2.css','/zencore-desk-theme.css','/ui-refresh.css','/zencore-logo.css','/price-map-3d.js','/trading-cockpit.js','/trading-cockpit.css','/analysis-dual.js','/analysis-dual.css','/analysis-workspace.js','/analysis-workspace.css','/workspace-shell.js','/workspace-shell.css','/zencore-motion.js','/zencore-motion.css'].includes(pathname)) {
    return sendAuthAsset(res, pathname.slice(1), pathname.endsWith('.js') ? 'application/javascript; charset=utf-8' : 'text/css; charset=utf-8');
  }
  if (pathname === '/webhook/v33' && req.method === 'POST') {
    try {
      const body=await readJson(req);
      if(Array.isArray(body.contexts)){
        if(body.contexts.length>9)return sendJson(res,400,{error:'Maksimum 9 pair.'});
        const results=body.contexts.map(context=>aiAnalysis.ingest({token:body.token,context}));
        return sendJson(res,results.some(r=>r.code===403)?403:results.some(r=>r.code===503)?503:200,{results});
      }
      const result=aiAnalysis.ingest(body);return sendJson(res,result.code,result);
    }
    catch (_) { return sendJson(res,400,{error:'Payload V33 tidak sah.'}); }
  }
  if (pathname === '/api/analysis-v33' || pathname === '/api/analysis-ai') {
    const session=await requireSession(req,res);
    if(!session)return;
    if(pathname==='/api/analysis-v33' && req.method==='GET')return sendJson(res,200,aiAnalysis.snapshot(url.searchParams.get('symbol')));
    if(pathname==='/api/analysis-ai' && req.method==='POST'){
      if(!requestOriginAllowed(req))return sendJson(res,403,{error:'Origin tidak dibenarkan.'});
      if(session.user.role==='viewer')return sendJson(res,403,{error:'Jana AI tersedia untuk akaun berdaftar.'});
      try { const body=await readJson(req);const result=await aiAnalysis.generate(body.symbol,session.user.id);
        if(result.code===200){
          result.targetMap=targetReachMap({symbol:body.symbol,sop:result.liveSop});
        }
        return sendJson(res,result.code,result); }
      catch(_){return sendJson(res,503,{error:'Analisis tidak tersedia.'});}
    }
    return sendJson(res,405,{error:'Kaedah tidak dibenarkan.'});
  }
  if (pathname === '/api/target-map') {
    const session=await requireSession(req,res);if(!session)return;
    if(req.method!=='GET')return sendJson(res,405,{error:'Kaedah tidak dibenarkan.'});
    const symbol=url.searchParams.get('symbol');
    if(!require('./analysis-v33').PAIRS.includes(symbol))return sendJson(res,400,{error:'Pair tidak disokong.'});
    try { const sop=await fetchLocalSop(symbol),now=Date.now();
      const safe=sop&&now-sop.dataAt<=240000&&sop.dataAt<=now+5000&&Number.isFinite(sop.sourceBarTime)&&
        now-sop.sourceBarTime<=420000&&sop.sourceBarTime<=now?sop:null;
      return sendJson(res,200,{symbol,generatedAt:now,targetMap:targetReachMap({symbol,sop:safe})});
    }catch{return sendJson(res,503,{error:'Peta sasaran tidak tersedia.'});}
  }
  if(pathname==='/api/signal-records'){
    if(!await requireSession(req,res))return;
    if(req.method!=='GET')return sendJson(res,405,{error:'Kaedah tidak dibenarkan.'});
    if(!currentSignalRecords)return sendJson(res,503,{error:'Simpanan rekod belum tersedia.'});
    try{return sendJson(res,200,await currentSignalRecords.read());}
    catch(_){return sendJson(res,503,{error:'Gagal membaca rekod database. Cuba lagi.'});}
  }
  if (pathname === '/api/signal-outcomes') {
    const session=await requireSession(req,res);if(!session)return;
    if(req.method!=='GET')return sendJson(res,405,{error:'Kaedah tidak dibenarkan.'});
    if(!signalOutcomes)return sendJson(res,503,{error:'Rekod kekal belum tersedia.'});
    const symbol=url.searchParams.get('symbol');
    if(symbol && !require('./analysis-v33').PAIRS.includes(symbol))return sendJson(res,400,{error:'Pair tidak disokong.'});
    try{return sendJson(res,200,await signalOutcomes.read(symbol));}
    catch{return sendJson(res,503,{error:'Rekod hasil tidak tersedia.'});}
  }

  if (req.method === 'GET' && pathname === '/auth.css') return sendAuthAsset(res, 'auth.css', 'text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/management.css') return sendAuthAsset(res, 'management.css', 'text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/system-owner.css') return sendAuthAsset(res, 'system-owner.css', 'text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/system-owner-panel.js') return sendAuthAsset(res, 'system-owner-panel.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/management.js') return sendAuthAsset(res, 'management.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/detail.js') return sendAuthAsset(res, 'detail.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/account.js') return sendAuthAsset(res, 'account.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/client-connections.js') return sendAuthAsset(res, 'client-connections.js', 'application/javascript; charset=utf-8');
  if(req.method==='GET'&&['/admin-telegram.js','/admin-telegram.css'].includes(pathname))return sendAuthAsset(res,pathname.slice(1),pathname.endsWith('.js')?'application/javascript; charset=utf-8':'text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/admin-auto-entry.js') return sendAuthAsset(res, 'admin-auto-entry.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/admin-ops.js') return sendAuthAsset(res, 'admin-ops.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/auth.js') return sendAuthAsset(res, 'auth.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/home.css') return sendAuthAsset(res, 'home.css', 'text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/market-radar-core.js') return sendAuthAsset(res, 'market-radar-core.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/portal.js') return sendAuthAsset(res, 'portal.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/results.css') return sendAuthAsset(res, 'results.css', 'text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/results-core.js') return sendAuthAsset(res, 'results-core.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/results.js') return sendAuthAsset(res, 'results.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/auto-trade.css') return sendAuthAsset(res, 'auto-trade.css', 'text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_Gold_065_Main.pine') return sendAuthAsset(res, 'ZenCore_AI_Dashboard_Pro_WebBridge.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_Gold_065_MultiPair.pine') return sendAuthAsset(res, 'ZenCore_Multi_Pair_Feed_32_3.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_SOP_HEMA13.md') return sendAuthAsset(res, 'docs/LIVE_SOP_HEMA13.md', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_2M_Main.pine') return sendAuthAsset(res, 'ZenCore_AI_Dashboard_Pro_WebBridge.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_TF3_V7.18_SOLID_Asal.pine') return sendAuthAsset(res, 'ZenCore_TF3_V7.18_SOLID_Asal.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_TF1_SOP_V7.pine') return sendAuthAsset(res, 'ZenCore_TF1_SOP_V7.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_2M_MultiPair.pine') return sendAuthAsset(res, 'ZenCore_TF2_Realtime_Feed.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_TF2_Realtime_Feed.pine') return sendAuthAsset(res, 'ZenCore_TF2_Realtime_Feed.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_TF15_Realtime_Feed.pine') return sendAuthAsset(res, 'ZenCore_TF15_Intraday.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && ['/downloads/ZenCore_TF2_SOP_V6.pine','/downloads/ZenCore_TF15_SOP_V6.pine','/downloads/ZenCore_TF2_SOP_V7.pine','/downloads/ZenCore_TF15_SOP_V7.pine'].includes(pathname)) return sendAuthAsset(res, pathname.split('/').pop(), 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_TF2_ATR8_TP1Max3.pine') return sendAuthAsset(res, 'ZenCore_TF2_ATR8_TP1Max3.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && ['/downloads/ZenCore_TF2_SolidOnly.pine','/downloads/ZenCore_TF15_SolidOnly.pine'].includes(pathname)) return sendAuthAsset(res, pathname.split('/').pop(), 'text/plain; charset=utf-8');
  if (req.method === 'GET' && ['/downloads/ZenCore_TF2_Forecast45.pine','/downloads/ZenCore_TF15_Forecast45.pine'].includes(pathname)) return sendAuthAsset(res, pathname.split('/').pop(), 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_TF2_Scalp.pine') return sendAuthAsset(res, 'ZenCore_TF2_Scalp.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/tf2-ribbon-scalping.js') return sendAuthAsset(res, 'tf2-ribbon-scalping.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_TF3_Scalp.pine') return sendAuthAsset(res, 'ZenCore_TF2_Scalp.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/tf15-intraday.js') return sendAuthAsset(res, 'tf15-intraday.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_TF15_Intraday.pine') return sendAuthAsset(res, 'ZenCore_TF15_Intraday.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/tf2-bar-close.js') return sendAuthAsset(res, 'tf2-bar-close.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/setup-lifecycle.js') return sendAuthAsset(res, 'setup-lifecycle.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/tf3-scalping.js') return sendAuthAsset(res, 'tf3-scalping.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_TF2_Scalp_Caps.pine') return sendAuthAsset(res, 'ZenCore_Original_Full_TF2_Scalp_Caps.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCore_TF2_SOLID80.pine') return sendAuthAsset(res, 'ZenCore_TF2_SOLID_80PCT_Draft.pine', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/downloads/ZenCoreExecutor.mq5') return sendAuthAsset(res, 'ea-local-connector/ZenCoreExecutor.mq5', 'text/plain; charset=utf-8');
  if (req.method === 'GET' && pathname === '/analysis-execution-contract.js') return sendAuthAsset(res, 'analysis-execution-contract.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/auto-trade-core.js') return sendAuthAsset(res, 'auto-trade-core.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/auto-trade.js') return sendAuthAsset(res, 'auto-trade.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/auto-trade-monitor.css') return sendAuthAsset(res, 'auto-trade-monitor.css', 'text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/auto-trade-monitor.js') return sendAuthAsset(res, 'auto-trade-monitor.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/viewer-mode.css') return sendAuthAsset(res, 'viewer-mode.css', 'text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/viewer-mode.js') return sendAuthAsset(res, 'viewer-mode.js', 'application/javascript; charset=utf-8');

  if (pathname.startsWith('/api/execution/')) {
    return handleExecutionApi(req, res, pathname);
  }
  if (pathname.startsWith('/api/hosted-execution/')) {
    return handleHostedExecutionApi(req, res, pathname);
  }
  if (req.method === 'POST' && pathname === '/internal/auto-trade/provision-demo') {
    return handlePodProvisioning(req, res);
  }

  if (AUTH_ENABLED && pathname.startsWith('/auth/')) {
    return handleAuthApi(req, res, pathname);
  }

  if (AUTH_ENABLED && req.method === 'GET' && (pathname === '/login' || pathname === '/register')) {
    if (authState.ready && authState.service) {
      try {
        const session = await authState.service.sessionFromRequest(req);
        if (session) return redirect(res, landingForRole(session.user.role));
      } catch (_) {}
    }
    if (pathname === '/register') {
      if (!authState.ready || !authState.service) return redirect(res, '/login');
      const pageUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const ibCode = String(pageUrl.searchParams.get('ib') || '').trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(ibCode)) return redirect(res, '/login');
      try {
        const referrer = await authState.service.resolveReferrer(ibCode);
        if (referrer?.fallback === true || String(referrer?.code || '').toLowerCase() !== ibCode) {
          return redirect(res, '/login');
        }
      } catch (_) {
        return redirect(res, '/login');
      }
    }
    return sendAuthAsset(res, pathname === '/login' ? 'login.html' : 'register.html', 'text/html; charset=utf-8');
  }

  const shortReferralMatch = pathname.match(/^\/u\/([a-z0-9_-]{1,48})$/i);
  if (AUTH_ENABLED && req.method === 'GET' && shortReferralMatch) {
    if (authState.ready && authState.service) {
      try {
        const session = await authState.service.sessionFromRequest(req);
        if (session) return redirect(res, landingForRole(session.user.role));
      } catch (_) {}
    }
    if (!authState.ready || !authState.service) return redirect(res, '/login');
    const ibCode = shortReferralMatch[1].toLowerCase();
    try {
      const referrer = await authState.service.resolveReferrer(ibCode);
      if (referrer?.fallback === true || String(referrer?.code || '').toLowerCase() !== ibCode) {
        return redirect(res, '/login');
      }
    } catch (_) {
      return redirect(res, '/login');
    }
    return redirect(res, `/register?ib=${encodeURIComponent(ibCode)}`);
  }

  if (req.method === 'GET' && pathname === '/precision-entry.css') return sendAsset(res, 'precision-entry.css', 'text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/analysis-alerts.js') return sendAsset(res, 'analysis-alerts.js', 'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/analysis-alerts.css') return sendAsset(res, 'analysis-alerts.css', 'text/css; charset=utf-8');
  if(req.method==='GET'&&['/indicator-chart-core.js','/indicator-chart.js','/indicator-chart.css'].includes(pathname))return sendAuthAsset(res,pathname.slice(1),pathname.endsWith('.css')?'text/css; charset=utf-8':'application/javascript; charset=utf-8');
  if (req.method === 'GET' && pathname === '/precision-entry.js') return sendAsset(res, 'precision-entry.js', 'application/javascript; charset=utf-8');

  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    if (SITE_MODE !== 'precision-entry') return sendAsset(res, 'retired.html', 'text/html; charset=utf-8');
    if (!AUTH_ENABLED) return sendAsset(res, 'precision-entry.html', 'text/html; charset=utf-8');
    if (!authState.ready || !authState.service) return redirect(res, '/login');
    try {
      const session = await authState.service.sessionFromRequest(req);
      return redirect(res, session ? landingForRole(session.user.role) : '/login');
    } catch (_) {
      return redirect(res, '/login');
    }
  }

  if (SITE_MODE !== 'precision-entry' && req.method === 'GET') {
    return sendAsset(res, 'retired.html', 'text/html; charset=utf-8');
  }

  // Aurora: shared authenticated dashboard. Legacy admin URLs stay admin-only.
  const auroraAssets = {
    '/admin/aurora': ['aurora-admin.html', 'text/html; charset=utf-8'],
    '/admin/aurora/logo.webp': ['zencore-aurora-logo.webp', 'image/webp'],
    '/admin/aurora/theme.css': ['aurora-admin.css', 'text/css; charset=utf-8'],
    '/admin/aurora/fusion.js': ['aurora-admin.js', 'application/javascript; charset=utf-8'],
    '/admin/aurora/cockpit.js': ['aurora-admin-cockpit.js', 'application/javascript; charset=utf-8'],
    '/admin/aurora/language.js': ['zencore-language.js', 'application/javascript; charset=utf-8'],
    '/admin/aurora/language.css': ['zencore-language.css', 'text/css; charset=utf-8']
  };
  // Shared aliases serve only the fixed, allowlisted assets; never expose admin APIs.
  const sharedAuroraAsset = pathname.startsWith('/aurora/') ? '/admin'+pathname : null;
  if (sharedAuroraAsset && Object.hasOwn(auroraAssets, sharedAuroraAsset)) {
    if (!AUTH_ENABLED) return sendJson(res, 503, {ok:false,error:'Aurora memerlukan login ZenCore.'});
    if (req.method !== 'GET') return sendJson(res, 405, {ok:false,error:'Paparan sahaja.'});
    const session = await requireSession(req, res);
    if (!session) return;
    if (!['admin','client','ib','viewer'].includes(session.user.role)) return sendJson(res,403,{ok:false,error:'Akses tidak dibenarkan.'});
    return sendAuthAsset(res, ...auroraAssets[sharedAuroraAsset]);
  }
  if (Object.hasOwn(auroraAssets, pathname)) {
    if (!AUTH_ENABLED) return sendJson(res, 503, {ok:false,error:'Aurora memerlukan login admin.'});
    if (req.method !== 'GET') return sendJson(res, 405, {ok:false,error:'Paparan sahaja.'});
    const session = await requireRole(req, res, 'admin', pathname === '/admin/aurora' ? '/login' : null);
    if (!session) return;
    return sendAuthAsset(res, ...auroraAssets[pathname]);
  }
  if (pathname.startsWith('/aurora-admin') || pathname.startsWith('/aurora/')) return sendJson(res, 404, {ok:false,error:'Tidak tersedia.'});

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/admin/owner') {
    const session = await requireSession(req, res, '/login');
    if (!session) return;
    if (systemRole(session.user) !== 'owner') return redirect(res, '/app');
    return sendAuthAsset(res, 'system-owner.html', 'text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/admin') {
    const session = await requireRole(req, res, 'admin', '/login');
    if (!session) return;
    return sendAuthAsset(res, 'admin.html', 'text/html; charset=utf-8');
  }

  if(AUTH_ENABLED&&req.method==='GET'&&pathname==='/ib/telegram'){const session=await requireRole(req,res,'ib','/login');if(!session)return;return sendAuthAsset(res,'ib-telegram.html','text/html; charset=utf-8');}
  if(AUTH_ENABLED&&req.method==='GET'&&pathname==='/admin/telegram'){const session=await requireRole(req,res,'admin','/login');if(!session)return;return sendAuthAsset(res,'admin-telegram.html','text/html; charset=utf-8');}
  if(AUTH_ENABLED&&req.method==='GET'&&pathname==='/admin/user-trade-monitor') {
    const session=await requireRole(req,res,'admin','/login');if(!session)return;
    return sendAuthAsset(res,'admin-user-trade.html','text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/admin/system-status') {
    const session=await requireRole(req,res,'admin','/login');if(!session)return;
    if(!systemRole(session.user))return redirect(res,'/app');
    return sendAuthAsset(res,'system-status.html','text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/admin/monitoring') {
    const session = await requireRole(req, res, 'admin', '/login');
    if (!session) return;
    return sendAuthAsset(res, 'admin-monitoring.html', 'text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/admin/registrations') {
    const session = await requireRole(req,res,'admin','/login'); if (!session) return;
    return sendAuthAsset(res,'admin-registrations.html','text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/admin/mt5') {
    const session = await requireRole(req, res, 'admin', '/login');
    if (!session) return;
    return sendAuthAsset(res, 'admin-mt5.html', 'text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/admin/activity') {
    const session = await requireRole(req, res, 'admin', '/login');
    if (!session) return;
    return sendAuthAsset(res, 'admin-activity.html', 'text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/admin/system') {
    const session = await requireRole(req, res, 'admin', '/login');
    if (!session) return;
    return sendAuthAsset(res, 'admin-system.html', 'text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/ib') {
    const session = await requireRole(req, res, 'ib', '/login');
    if (!session) return;
    return sendAuthAsset(res, 'ib.html', 'text/html; charset=utf-8');
  }

  const adminIbPageMatch = pathname.match(/^\/admin\/ib\/([a-z0-9_-]{2,48})$/i);
  if (AUTH_ENABLED && req.method === 'GET' && adminIbPageMatch) {
    const session = await requireRole(req, res, 'admin', '/login');
    if (!session) return;
    return sendAuthAsset(res, 'ib-detail.html', 'text/html; charset=utf-8');
  }

  const adminClientPageMatch = pathname.match(/^\/admin\/client\/([0-9a-f-]{36})$/i);
  if (AUTH_ENABLED && req.method === 'GET' && adminClientPageMatch) {
    const session = await requireRole(req, res, 'admin', '/login');
    if (!session) return;
    return sendAuthAsset(res, 'client-detail.html', 'text/html; charset=utf-8');
  }

  const ibClientPageMatch = pathname.match(/^\/ib\/client\/([0-9a-f-]{36})$/i);
  if (AUTH_ENABLED && req.method === 'GET' && ibClientPageMatch) {
    const session = await requireRole(req, res, 'ib', '/login');
    if (!session) return;
    return sendAuthAsset(res, 'client-detail.html', 'text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/account') {
    const session = await requireRole(req, res, 'client', '/login');
    if (!session) return;
    return sendAuthAsset(res, 'account.html', 'text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && pathname.startsWith('/api/account/')) {
    const session = await requireSession(req, res);
    if (!session) return;
    return handleAccountApi(req, res, pathname, session);
  }

  if (AUTH_ENABLED && (pathname.startsWith('/api/admin/') || pathname.startsWith('/api/ib/'))) {
    const session = await requireSession(req, res);
    if (!session) return;
    return handleManagementApi(req, res, pathname, session);
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/app') {
    const session = await requireSession(req, res, '/login');
    if (!session) return;
    // Keep classic available for existing trade controls. Every eligible signed-in
    // role gets the same read-only Aurora analysis, without changing any account permissions.
    if (url.searchParams.get('view') === 'classic')
      return sendAuthAsset(res, 'home.html', 'text/html; charset=utf-8');
    if (!['admin','client','ib','viewer'].includes(session.user.role))
      return sendJson(res,403,{ok:false,error:'Akses tidak dibenarkan.'});
    return sendAuthAsset(res, 'aurora-admin.html', 'text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/analysis') {
    const session = await requireSession(req, res, '/login');
    if (!session) return;
    return sendAsset(res, 'precision-entry.html', 'text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/results') {
    const session = await requireSession(req, res, '/login');
    if (!session) return;
    return sendAuthAsset(res, 'results.html', 'text/html; charset=utf-8');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/auto-trade.html') {
    return redirect(res, '/auto-trade');
  }

  if (AUTH_ENABLED && req.method === 'GET' && pathname === '/auto-trade') {
    const session = await requireSession(req, res, '/login');
    if (!session) return;
    if (url.searchParams.get('view') === 'dashboard-settings') {
      const csp = AUTH_CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'");
      const html = fs.readFileSync(path.join(__dirname, 'auto-trade.html'), 'utf8')
        .replace('<body>', '<body class="dashboard-settings-view">');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        ...securityHeaders(csp),
        'X-Frame-Options': 'SAMEORIGIN'
      });
      return res.end(html);
    }
    return sendAuthAsset(res, 'auto-trade.html', 'text/html; charset=utf-8');
  }

  if(require('./public-intro-video').serveIntroVideo(req,res,pathname))return;
  if(req.method==='GET' && pathname==='/welcome.css')return sendAuthAsset(res,'welcome.css','text/css; charset=utf-8');
  if (req.method === 'GET' && pathname === '/welcome') {
    const code = url.searchParams.get('ib') ?? DEFAULT_IB_CODE;
    let promotion;
    try {
      if (authState.ready && authState.service) promotion = await authState.service.publicPromotion(code);
    } catch (error) {
      if (error.status !== 404) console.warn('ZenCore welcome promotion lookup failed');
    }

    let links = '';
    if (promotion) {
      const registrationPath = '/u/' + encodeURIComponent(promotion.code);
      links = `<a class="btn" href="${registrationPath}">Daftar ZenCore ↗</a>`;
      if (promotion.whatsappReady) {
        const whatsappUrl = promotion.whatsappRegisterUrl.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
        links += `<a class="textlink" href="${whatsappUrl}" target="_blank" rel="noopener noreferrer">Daftar melalui WhatsApp ↗</a>`;
      }
    }
    const body = fs.readFileSync(path.join(__dirname, 'welcome.html'), 'utf8').replace('<!-- registration-links -->', links);
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      ...securityHeaders(AUTH_CSP)
    });
    return res.end(body);
  }
  if(req.method==='GET' && pathname==='/api/trading-cockpit') {
    if(AUTH_ENABLED && !await requireSession(req,res))return;
    try{dashboardCockpitReader??=require('./trading-cockpit-model').createCockpitReader(fetchLocalAnalysisMarkets,scalpingTf,entryTimeframes);return sendJson(res,200,await dashboardCockpitReader());}
    catch(_){return sendJson(res,503,{ok:false,error:'Feed tidak tersedia.'});}
  }

  if(req.method==='GET' && pathname==='/api/analysis/chart'){
    if(AUTH_ENABLED && !await requireSession(req,res))return;
    const symbol=url.searchParams.get('symbol')||'XAUUSD',tf=url.searchParams.get('tf');
    if(!require('./analysis-dual-model').SYMBOLS.includes(symbol)||!entryTimeframes.map(String).includes(tf))return sendJson(res,400,{ok:false,error:'Pair atau timeframe carta tidak disokong.'});
    const snapshot=require('./indicator-chart-history').history.snapshot(tf,Date.now(),symbol);
    // Visible-chart reconciliation requests a bounded tail. Existing clients
    // still receive the full retained history when no tail is provided.
    const tail=Number(url.searchParams.get('tail'));
    if(Number.isSafeInteger(tail)&&tail>0&&tail<=300)snapshot.candles=snapshot.candles.slice(-tail);
    return sendJson(res,200,snapshot);
  }

  if(req.method==='GET' && pathname==='/api/analysis/timeframes/events'){
    if(AUTH_ENABLED && !await requireSession(req,res))return;
    const symbol=String(url.searchParams.get('symbol')||'XAUUSD').toUpperCase();
    if(!require('./analysis-dual-model').SYMBOLS.includes(symbol))return sendJson(res,400,{ok:false,error:'Pair tidak disokong.'});
    const live=url.searchParams.get('view')==='live';
    require('./analysis-stream').openAnalysisStream({req,res,symbol,bus:require('./analysis-alert-bus'),fetchMarkets:()=>fetchLocalAnalysisMarkets(live),scalpingTf,timeframes:entryTimeframes,live,fetchChartQuote:chartBroker.snapshot});
    return;
  }

  if (req.method==='GET' && pathname==='/api/analysis/timeframes') {
    if(AUTH_ENABLED && !await requireSession(req,res))return;
    const symbol=String(url.searchParams.get('symbol')||'XAUUSD').toUpperCase();
    if(!require('./analysis-dual-model').SYMBOLS.includes(symbol))return sendJson(res,400,{ok:false,error:'Pair tidak disokong.'});
    try{
      const live=url.searchParams.get('view')==='live';
      const markets=await fetchLocalAnalysisMarkets(live);
      const snapshot=live?require('./analysis-stream').liveSnapshot(symbol,markets,entryTimeframes):
        require('./analysis-dual-model').dualAnalysis(markets,symbol,Date.now(),scalpingTf,entryTimeframes);
      if(live)snapshot.chartQuote=chartBroker.snapshot(symbol);
      return sendJson(res,200,snapshot);
    }
    catch(_){return sendJson(res,503,{ok:false,error:'Feed tidak tersedia. Cuba lagi.'});}
  }

  if (pathname.startsWith('/api/analysis-alerts')) {
    if (!AUTH_ENABLED) return sendJson(res, 503, {ok:false,error:'Alert memerlukan login ZenCore.'});
    const session = await requireSession(req,res);
    if (!session) return;
    if (!analysisAlerts?.ready) return sendJson(res,503,{ok:false,error:'Alert belum tersedia. Cuba lagi.'});
    if (req.method !== 'GET' && (session.user.role === 'viewer' || !requestOriginAllowed(req)))
      return sendJson(res,403,{ok:false,error:'Permintaan tidak dibenarkan.'});
    try {
      const user=session.user.id;
      if (req.method==='GET' && pathname==='/api/analysis-alerts/settings')
        return sendJson(res,200,{ok:true,userId:user,settings:analysisAlerts.publicPrefs(await analysisAlerts.get(user)),readOnly:session.user.role==='viewer'});
      if (req.method==='GET' && pathname==='/api/analysis-alerts/events')
        return sendJson(res,200,{ok:true,...await analysisAlerts.feed(new URL(req.url,'http://localhost').searchParams.get('after'))});
      if (req.method==='GET' && pathname==='/api/analysis-alerts/active-plan') {
        const symbol=String(new URL(req.url,'http://localhost').searchParams.get('symbol')||'').toUpperCase();
        return sendJson(res,200,{ok:true,activePlan:await analysisAlerts.activePlan(symbol,Number(url.searchParams.get('timeframe')||1))});
      }
      if(req.method==='POST') {
        const body=await readJson(req);
        if(pathname==='/api/analysis-alerts/settings') return sendJson(res,200,{ok:true,settings:await analysisAlerts.withUserLock(user,'save',body)});
        if(pathname==='/api/analysis-alerts/telegram/code') {await analysisAlerts.withUserLock(user,'requestCode');return sendJson(res,200,{ok:true});}
        if(pathname==='/api/analysis-alerts/telegram/verify') return sendJson(res,200,{ok:true,settings:await analysisAlerts.withUserLock(user,'verify',body.code)});
      }
      return sendJson(res,404,{ok:false,error:'Alert route tidak ditemui.'});
    }catch(e){return sendJson(res,e.status||500,{ok:false,error:e.status?e.message:'Permintaan alert gagal. Cuba lagi.'});}
  }

  if (AUTH_ENABLED && pathname.startsWith('/api/auto-trade/')) {
    const session = await requireSession(req, res);
    if (!session) return;
    return handleAutoTradeUserApi(req, res, pathname, session);
  }

  const publicProxy = (req.method === 'POST' && pathname === '/webhook') ||
    (req.method === 'GET' && ['/health','/sop-version'].includes(pathname));
  if (AUTH_ENABLED && !publicProxy) {
    const session = await requireSession(req, res);
    if (!session) return;
  }

  return proxy(req, res);
});

server.listen(PUBLIC_PORT, '0.0.0.0', () => {
  console.log(`ZenCore ${SITE_MODE === 'precision-entry' ? 'Precision Entry' : 'Retired Legacy'} gateway running on port ${PUBLIC_PORT} -> V17 ${V17_PORT}${AUTH_ENABLED ? ' • AUTH ON' : ' • AUTH OFF'}`);
});


