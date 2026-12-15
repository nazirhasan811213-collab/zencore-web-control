const PineDirect=require('./pine-direct-entry');
const {supportsFixedLock,isFixedLock,TF3_FIXED_LOCK}=require('./tf2-ribbon-scalping');
const crypto = require('crypto');
const Core = require('./auto-trade-core');
const {rebasedManagement}=require('./live-entry-management');
const Reentry=require('./tf2-post-close-reentry');

function serviceError(code, message, status = 400, fields = null) {
  const error = new Error(message);
  error.code = code;
  error.status = status;
  error.fields = fields;
  return error;
}

function tokenHash(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function ownershipMode(input, fallback = 'TRADER_OWNED_WINDOWS_PC') {
  const value = String(input || fallback).trim().toUpperCase();
  if (!Core.POD_OWNERSHIP_MODES.includes(value) || value === 'TRADER_OWNED_EA_LOCAL') {
    throw serviceError(
      'INVALID_OWNERSHIP_MODE',
      'Pilih Secure Pod PC Windows sendiri atau Azure milik trader.',
      400
    );
  }
  return value;
}

function defaultPodLabel(mode) {
  return mode === 'TRADER_OWNED_AZURE'
    ? 'Trader-owned Azure Secure Pod'
    : 'Trader-owned Windows PC Secure Pod';
}

function canonicalCommand(command) {
  return JSON.stringify({
    id: command.id,
    userId: command.userId,
    podId: command.podId,
    type: command.type,
    payload: command.payload || {},
    createdAt: command.createdAt,
    expiresAt: command.expiresAt
  });
}

function base64urlBytes(value) {
  const text = String(value || '');
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return -1;
  try { return Buffer.from(text, 'base64url').length; } catch (_) { return -1; }
}

function validateCredentialEnvelope(input, expectedKeyId) {
  const envelope = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const allowed = new Set(['version', 'algorithm', 'keyId', 'wrappedKey', 'iv', 'ciphertext']);
  const errors = {};
  if (Object.keys(envelope).some(key => !allowed.has(key))) errors.envelope = 'Credential envelope mengandungi field yang tidak dibenarkan.';
  if (envelope.version !== 1) errors.version = 'Versi credential envelope tidak disokong.';
  if (envelope.algorithm !== 'RSA-OAEP-256+A256GCM') errors.algorithm = 'Algoritma credential envelope tidak disokong.';
  if (String(envelope.keyId || '') !== expectedKeyId) errors.keyId = 'Encryption key telah berubah. Buka semula popup MT5.';
  const wrappedBytes = base64urlBytes(envelope.wrappedKey);
  const ivBytes = base64urlBytes(envelope.iv);
  const cipherBytes = base64urlBytes(envelope.ciphertext);
  if (wrappedBytes < 128 || wrappedBytes > 1024) errors.wrappedKey = 'Wrapped key tidak sah.';
  if (ivBytes !== 12) errors.iv = 'Encryption IV tidak sah.';
  if (cipherBytes < 32 || cipherBytes > 8192) errors.ciphertext = 'Encrypted credential tidak sah.';
  return { ok: Object.keys(errors).length === 0, errors };
}

function buildCredentialEncryptionConfig(enabled, keyId, publicKeyPem) {
  if (!enabled) return { enabled: false, algorithm: 'RSA-OAEP-256+A256GCM' };
  if (!keyId || !/^[A-Za-z0-9._:-]{3,80}$/.test(keyId)) {
    throw new Error('ZENCORE_MT5_CREDENTIAL_KEY_ID is required for hosted MT5.');
  }
  let key;
  try { key = crypto.createPublicKey(publicKeyPem); } catch (_) {
    throw new Error('ZENCORE_MT5_CREDENTIAL_PUBLIC_KEY must be a valid RSA public key.');
  }
  if (key.asymmetricKeyType !== 'rsa' || Number(key.asymmetricKeyDetails?.modulusLength || 0) < 2048) {
    throw new Error('Hosted MT5 credential key must be RSA.');
  }
  return {
    enabled: true,
    version: 1,
    algorithm: 'RSA-OAEP-256+A256GCM',
    keyId,
    publicKeySpki: key.export({ type: 'spki', format: 'der' }).toString('base64')
  };
}

const RETIRED_ENTRY_STRATEGY_MESSAGE = 'Entry dijeda. Simpan konfigurasi untuk menggunakan Normal Auto Trade.';

function createAutoTradeService(options = {}) {
  const store = options.store;
  if (!store) throw new Error('Auto Trade store is required');
  const signingKey = String(options.commandSigningKey || '');
  if (Buffer.byteLength(signingKey) < 32) throw new Error('ZENCORE_COMMAND_SIGNING_KEY must be at least 32 bytes.');
  async function autoEntryPause() {
    try {
      return await options.getAutoEntryPause?.() || { paused: false, changedAt: 0 };
    } catch (error) {
      console.error('ZenCore global Auto Trade setting unavailable', error.code || 'UNKNOWN');
      return { paused: true, changedAt: 0 };
    }
  }

  function entryPausedByEnvironment() {
    return /^(1|true|yes|on)$/i.test(process.env.ZENCORE_ENTRY_SIGNALS_PAUSED||'');
  }

  const allowDemoExecution = options.allowDemoExecution === true;
  const allowLocalEaExecution = options.allowLocalEaExecution === true;
  const allowLocalEaDemoExecution = options.allowLocalEaDemoExecution === true;
  const localEaExecutionUserIds = new Set(Array.isArray(options.localEaExecutionUserIds) ? options.localEaExecutionUserIds : []);
  const localEaDemoExecutionUserIds = new Set(Array.isArray(options.localEaDemoExecutionUserIds) ? options.localEaDemoExecutionUserIds : []);
  const localEaDemoAccountMask = String(options.localEaDemoAccountMask || '');
  function executionAllowed(userId, pod) {
    return allowDemoExecution || ((allowLocalEaExecution || localEaExecutionUserIds.has(userId)) && isLocalEa(pod)) ||
      (isLocalEa(pod) && pod.tradeMode === 'DEMO' && (allowLocalEaDemoExecution ||
        localEaDemoExecutionUserIds.has(userId) && (!localEaDemoAccountMask || pod.accountMask === localEaDemoAccountMask)));
  }
  const hostedMt5Enabled = options.hostedMt5Enabled === true;
  const hostedWorkerEnabled = hostedMt5Enabled && options.hostedWorkerEnabled === true;
  const hostedWorkerAccountId = String(options.hostedWorkerAccountId || '');
  if (hostedWorkerAccountId &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(hostedWorkerAccountId)) {
    throw new Error('ZENCORE_GCP_WORKER_HOSTED_ACCOUNT_ID must be a UUIDv4 when configured.');
  }
  const credentialEncryption = buildCredentialEncryptionConfig(
    hostedMt5Enabled,
    String(options.credentialKeyId || ''),
    String(options.credentialPublicKey || '')
  );
  const requiredDemoConnectorVersion = String(
    options.requiredDemoConnectorVersion || '2.2.2-gcp-multiuser-multipair'
  );
  const allowedDemoSymbols = [...new Set(
    (Array.isArray(options.allowedDemoSymbols) ? options.allowedDemoSymbols : ['XAUUSD'])
      .map(Core.normaliseSymbol)
      .filter(symbol => Core.TRADE_SYMBOLS.includes(symbol))
  )];
  if (!allowedDemoSymbols.length) throw new Error('At least one DEMO execution symbol is required.');
  const allowedDemoOwnershipModes = [...new Set(
    (Array.isArray(options.allowedDemoOwnershipModes)
      ? options.allowedDemoOwnershipModes : ['TRADER_OWNED_WINDOWS_PC'])
      .map(value => String(value || '').toUpperCase())
      .filter(value => Core.POD_OWNERSHIP_MODES.includes(value) || value === 'INTERNAL_DEMO')
  )];
  if (!allowedDemoOwnershipModes.length) throw new Error('At least one DEMO execution host mode is required.');
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const dispatchDiagnosticAt = new Map();
  const entryCycleReset=require('./entry-cycle-reset').createEntryCycleReset(store);

  const reentryTracker=new Reentry.Tracker(),reentryCapability=new Map(),heartbeatChains=new Map();
  const commandTtlMs = Math.max(15_000, Number(options.commandTtlMs) || 2 * 60 * 1000);
  const hostedLeaseTtlMs = Math.max(30_000, Math.min(5 * 60 * 1000,
    Number(options.hostedLeaseTtlMs) || 2 * 60 * 1000));
  const pairingTtlMs = Math.max(2 * 60 * 1000, Math.min(30 * 60 * 1000,
    Number(options.pairingTtlMs) || 10 * 60 * 1000));

  function commandSigningKeyForPod(podId) {
    return crypto.createHmac('sha256', signingKey)
      .update(`zencore-pod-command-v1:${String(podId || '')}`)
      .digest('base64url');
  }

  function signCommand(command) {
    return crypto.createHmac('sha256', commandSigningKeyForPod(command.podId))
      .update(canonicalCommand(command)).digest('hex');
  }

  const LOCAL_EA_VERSION = '1.0.0-ea-local';
  function isLocalEa(pod) { return pod?.ownershipMode === 'TRADER_OWNED_EA_LOCAL'; }
  async function activeHostedAccount(userId) {
    if (isLocalEa(await store.getPodForUser(userId))) return null;
    return typeof store.getHostedAccount === 'function' ? store.getHostedAccount(userId) : null;
  }
  async function requireHostedTransport(userId) {
    if (isLocalEa(await store.getPodForUser(userId))) {
      throw serviceError('TRANSPORT_REPLACED', 'Akaun ini menggunakan EA tempatan.', 409);
    }
  }
  async function resetLocalEaLink(userId) {
    const code=await store.resetLocalEaLink(userId,now());
    if(code==='LOCAL_EA_REQUIRED') throw serviceError(code,'Reset ini untuk pautan EA + Connector Windows sahaja.',409);
    await store.appendAudit(userId,'EA_LOCAL_LINK_RESET',{result:code});
    return {ok:true,code,reconnectAfterSeconds:30,message:'Reset selesai. Semua setting dan rekod posisi web dikosongkan. Pilih akaun MT5 baharu dalam Connector. Posisi broker masih kekal: tutup sendiri di MT5.'};
  }
  async function executionLinkStatus(rawToken) {
    if(!await authenticatePod(rawToken)) throw serviceError('INVALID_POD_TOKEN','Pautan MT5 telah dibatalkan. Pautkan semula.',401);
    return {ok:true};
  }
  async function connectLocalEa(userId) {
    const resetAt=await store.getLinkResetAt(userId);
    if(resetAt && now()-resetAt<30000) throw serviceError('LINK_RESET_WAIT','Tunggu 30 saat selepas reset untuk tamatkan kebenaran entry akaun lama.',409);
    const [profile, positions, oldPod, hosted] = await Promise.all([
      store.getProfile(userId), store.listPositions(userId), store.getPodForUser(userId),
      typeof store.getHostedAccount === 'function' ? store.getHostedAccount(userId) : null
    ]);
    // A lost local Connector cannot acknowledge STOP. Recover only after its
    // lease has long expired, with no recorded positions and STOP still requested.
    const recoverOfflineStop = isLocalEa(oldPod) && profile?.desiredState === 'STOPPED' &&
      profile.effectiveState === 'STOPPING' && oldPod.lastSeenAt &&
      now() - oldPod.lastSeenAt >= 120000 &&
      (!hosted?.lastSeenAt || now() - hosted.lastSeenAt >= 120000);
    if (positions.length || (profile && (profile.desiredState !== 'STOPPED' ||
        (!['STOPPED', 'ERROR', 'UNPROVISIONED'].includes(profile.effectiveState) && !recoverOfflineStop)))) {
      throw serviceError('STOP_BEFORE_PAIRING', 'Tekan OFF dan selesaikan posisi ZenCore sebelum pautkan EA.', 409);
    }
    // Never rotate credentials or switch execution engines while an old engine can still trade.
    if ((oldPod?.lastSeenAt && now() - oldPod.lastSeenAt < 120000) ||
        (hosted?.lastSeenAt && now() - hosted.lastSeenAt < 120000)) {
      throw serviceError('OLD_CONNECTOR_ACTIVE', 'Tutup Connector/worker lama dan tunggu 2 minit sebelum pautkan EA.', 409);
    }
    await store.retireExecutionCommands(userId);
    const token = `zcpod_${crypto.randomBytes(32).toString('base64url')}`;
    const pod = await store.provisionPod({ id: crypto.randomUUID(), userId,
      label: 'ZenCore EA + Local Connector', ownershipMode: 'TRADER_OWNED_EA_LOCAL', tokenHash: tokenHash(token) });
    await store.setControl(userId, { desiredState: 'STOPPED', effectiveState: 'STOPPED', pendingCommandId: null, lastError: null });
    await store.appendAudit(userId, 'EA_LOCAL_CONNECTED', { podId: pod.id, mode: 'UNPAIRED' });
    return { ok: true, podToken: token, commandSigningKey: commandSigningKeyForPod(pod.id),
      podId: pod.id, connectorVersion: LOCAL_EA_VERSION, executionEnabled: executionAllowed(userId, pod) };
  }

  function connectionState(pod) {
    if (pod && !executionAllowed(pod.userId, pod)) pod = { ...pod, demoExecutionUnlocked: false };
    return Core.podConnectionState(pod, now(), {
      connectorVersion: isLocalEa(pod) ? (['1.1.0-ea-local','1.2.0-ea-local','1.3.0-ea-local','1.4.0-ea-local'].includes(pod.connectorVersion)?pod.connectorVersion:LOCAL_EA_VERSION) : requiredDemoConnectorVersion,
      realAccountAllowed: isLocalEa(pod) && ['1.3.0-ea-local','1.4.0-ea-local'].includes(pod.connectorVersion),
      ownershipModes: isLocalEa(pod) ? ['TRADER_OWNED_EA_LOCAL'] : allowedDemoOwnershipModes
    });
  }

  function hostedConnectionState(hostedAccount) {
    if (!hostedAccount) return null;
    const online = !!hostedAccount.lastSeenAt && now() - hostedAccount.lastSeenAt <= 30_000;
    if (hostedAccount.status === 'ERROR') {
      return { state: 'HOSTED_ERROR', label: 'MT5 HOSTED PERLU PERHATIAN', online, connected: false, ready: false };
    }
    if (!online || hostedAccount.status !== 'CONNECTED_LOCKED') {
      return {
        state: hostedAccount.status === 'LEASED' ? 'HOSTED_CONNECTING' : 'HOSTED_PENDING',
        label: hostedAccount.status === 'LEASED' ? 'MT5 HOSTED SEDANG DISAHKAN' : 'MT5 HOSTED MENUNGGU WORKER',
        online: false, connected: false, ready: false
      };
    }
    const executionReady = allowDemoExecution &&
      String(hostedAccount.connectorVersion || '') === requiredDemoConnectorVersion &&
      hostedAccount.terminalTradeAllowed === true &&
      hostedAccount.accountTradeAllowed === true &&
      hostedAccount.expertTradeAllowed === true;
    return {
      state: executionReady ? 'HOSTED_READY' : 'HOSTED_CONNECTED_LOCKED',
      label: executionReady ? 'MT5 HOSTED READY • DEMO' : 'CONNECTED • EXECUTION LOCKED',
      online: true, connected: true, ready: executionReady
    };
  }

  // The durable queue is authoritative. Wake only the matching waiter after a write.
  const commandWaiters = new Map();
  const manualStatusWaiters = new Map();
  function prepareWait(waiters, key, waitMs) {
    if (!(waitMs > 0) || waiters.has(key) || waiters.size >= 256) return null;
    let wake;
    const ready = new Promise(resolve => { wake = resolve; });
    const timer = setTimeout(() => wake(false), waitMs);
    const notify = () => wake(true);
    waiters.set(key, notify);
    return { ready, close() {
      clearTimeout(timer);
      if (waiters.get(key) === notify) waiters.delete(key);
    }};
  }
  function wakeManualStatus(command) {
    if (['MANUAL_MARKET_ORDER','MANUAL_CLOSE_ALL'].includes(command?.type)) {
      manualStatusWaiters.get(command.id)?.();
    }
  }
  async function issueCommand({ userId, podId, type, payload = {}, dedupeKey = null, ttlMs = commandTtlMs, notAfterMs = Infinity }) {
    if (!Core.COMMAND_TYPES.includes(type)) throw serviceError('INVALID_COMMAND', 'Jenis arahan tidak sah.');
    if (Core.containsForbiddenCredentialKey(payload)) {
      throw serviceError('CREDENTIAL_REJECTED', 'Credential broker tidak dibenarkan dalam arahan ZenCore.', 400);
    }
    const boundPod = await store.getPodForUser(userId);
    if (isLocalEa(boundPod) && boundPod.accountFingerprint) {
      if (boundPod.id !== podId || (['MANUAL_MARKET_ORDER','MANUAL_CLOSE_ALL'].includes(type) && payload.accountFingerprint !== boundPod.accountFingerprint)) throw serviceError('ACCOUNT_BINDING_CHANGED', 'Pautan akaun berubah.', 409);
      payload = {...payload, accountFingerprint: boundPod.accountFingerprint};
    }
    const createdAt = now();
    const unsigned = {
      id: crypto.randomUUID(), userId, podId, type, payload,
      createdAt, expiresAt: type==='MANUAL_EXIT_CONFIG' ? PineDirect.NO_DEADLINE :
        Math.min(PineDirect.isCommand({type,payload}) ? PineDirect.NO_DEADLINE : createdAt + Math.max(15_000, ttlMs), notAfterMs)
    };
    const command = {
      ...unsigned,
      signature: signCommand(unsigned),
      signedEnvelope: Buffer.from(canonicalCommand(unsigned)).toString('base64url'),
      dedupeKey
    };
    const issued = await store.createCommand(command,type==='SYSTEM_ON');
    if (issued.created) commandWaiters.get(podId)?.();
    return issued;
  }

  async function issueHostedCommand({ userId, accountId, type, payload = {}, dedupeKey = null, ttlMs = commandTtlMs, notAfterMs = Infinity }) {
    if (!Core.COMMAND_TYPES.includes(type)) throw serviceError('INVALID_COMMAND', 'Jenis arahan tidak sah.');
    if (Core.containsForbiddenCredentialKey(payload)) {
      throw serviceError('CREDENTIAL_REJECTED', 'Credential broker tidak dibenarkan dalam arahan ZenCore.', 400);
    }
    const createdAt = now();
    return store.createHostedCommand({
      id: crypto.randomUUID(), userId, accountId, type, payload,
      createdAt, expiresAt: Math.min(createdAt + Math.max(15_000, ttlMs), notAfterMs), dedupeKey
    });
  }


  async function executionDiagnostics(userId) {
    const commands = await store.listRecentCommands(userId, 10);
    return { ok: true, commands: commands.map(command => {
      const checks = [];
      let signed;
      try {
        const raw = Buffer.from(command.signedEnvelope || '', 'base64url');
        signed = JSON.parse(raw.toString('utf8'));
        const expected = crypto.createHmac('sha256', commandSigningKeyForPod(command.podId)).update(raw).digest('hex');
        if (expected !== command.signature) checks.push('SIGNATURE_REJECTED');
        const { isDeepStrictEqual } = require('node:util');
        for (const key of ['id','type','payload','createdAt','expiresAt']) {
          if (!isDeepStrictEqual(command[key], signed[key])) checks.push('ENVELOPE_MISMATCH_' + key.toUpperCase());
        }
        if (signed.podId !== command.podId) checks.push('WRONG_POD');
        const p = signed.payload || {}, snap = p.analysisSnapshot || {};
        if (['PLACE_SETUP','MANAGE_POSITION'].includes(signed.type)) {
          if (p.analysisContractVersion !== 'ZENCORE_ANALYSIS_EXECUTION_V1' || snap.contractVersion !== 'ZENCORE_ANALYSIS_EXECUTION_V1' ||
              p.strategy !== 'NORMAL_3M_SOP_V32' || p.schemaVersion !== '32.3-EXIT-STEPLOCK' || snap.decisionOwner !== 'ZENCORE_ANALYSIS' ||
              snap.decision !== (signed.type === 'PLACE_SETUP' ? 'ENTRY_AUTHORIZED' : 'POSITION_ACTION_AUTHORIZED')) checks.push('ANALYSIS_CONTRACT_REJECTED');
          if (p.strategyMode === 'TF15_INTRA' && String(snap.executionTimeframe).replace('m','') !== '15') checks.push('TF15_SNAPSHOT_REQUIRED');
          if (p.symbol !== snap.symbol) checks.push('SYMBOL_REJECTED');
          if (signed.type === 'PLACE_SETUP') {
            for (const key of ['side','entry','sl','tp1','tp2','tp3']) if (p[key] !== snap[key]) checks.push('ANALYSIS_PRICE_MISMATCH_' + key.toUpperCase());
            if (p.exitPolicy != null && (p.strategyMode !== 'TF2_SCALPING' || p.exitPolicy.version !== 'TF2_TIGHT_SL_3C_V1' || p.exitPolicy.slDistanceFactor !== .8 || p.exitPolicy.maxCompletedCandlesWithoutTp1 !== 3 || p.exitPolicy.timeframeMinutes !== 2)) checks.push('EXIT_POLICY_REJECTED');
          }
        }
      } catch (_) { checks.push('ENVELOPE_INVALID'); }
      // Whitelist metadata only: never return keys, tokens, signatures, envelopes, credentials or raw payloads.
      return { type: command.type, symbol: command.payload?.symbol || null,
        timeframe: command.payload?.analysisSnapshot?.executionTimeframe || (command.payload?.strategyMode === 'TF15_INTRA' ? '15' : '1'), status: command.status,
        createdAt: command.createdAt, deliveredAt: command.deliveredAt, acknowledgedAt: command.acknowledgedAt,
        resultCode: String(command.result?.code || '').replace(/[^A-Za-z0-9_.-]/g,'').slice(0,40), checks };
    }) };
  }

  const brokerMonitorWrites=new Map();
  async function reportBrokerMetadata(rawToken,input={}) {
    const pod=await authenticatePod(rawToken);
    if(!pod||!isLocalEa(pod))throw serviceError('INVALID_POD_TOKEN','Connector tidak dibenarkan.',401);
    const data=require('./broker-monitor-metadata').report(input);
    if(!data)throw serviceError('INVALID_BROKER_METADATA','Metadata server tidak sah.',400);
    if(!pod.accountFingerprint||data.accountFingerprint!==pod.accountFingerprint||!pod.lastSeenAt||now()-pod.lastSeenAt>30000||pod.lastSeenAt>now()+5000)throw serviceError('BROKER_IDENTITY_NOT_CURRENT','Tunggu heartbeat akaun semasa.',409);
    const previousAt=brokerMonitorWrites.get(pod.id);
    if(previousAt!==undefined&&now()-previousAt<60000)return {ok:true,updated:false};
    if(brokerMonitorWrites.size>=2000)brokerMonitorWrites.clear();
    brokerMonitorWrites.set(pod.id,now());
    const prior=await store.getBrokerMonitorRecord(pod.userId);
    if(prior?.podId===pod.id&&prior?.accountFingerprint===data.accountFingerprint&&prior?.mt5ServerName===data.mt5ServerName)return {ok:true,updated:false};
    await store.appendAudit(pod.userId,'BROKER_METADATA_REPORTED',{...data,podId:pod.id,reportedAt:now(),source:'CONNECTOR_REPORTED'});
    return {ok:true,updated:true};
  }
  async function userTradeMonitoring(userId) {
    const [connection,detail,pod,hosted]=await Promise.all([connectionMonitor(userId),store.userTradeMonitorDetails(userId),store.getPodForUser(userId),activeHostedAccount(userId)]);
    return {...detail,connection,podId:hosted?null:pod?.id,accountFingerprint:hosted?null:pod?.accountFingerprint};
  }

  async function connectionMonitor(userId) {
    const [profile, pod, hosted, events, usage, positions] = await Promise.all([
      store.getProfile(userId), store.getPodForUser(userId), activeHostedAccount(userId), store.listAudit(userId, 30),
      store.traderActivitySummary(userId, now()), store.listPositions(userId)
    ]);
    const endpoint = hosted || pod;
    const connection = hosted ? hostedConnectionState(hosted) : connectionState(pod);
    return {
      tradingActivity: require('./trader-activity').activityView(usage, positions, now()),
      activity: events.filter(event => ['EA_LOCAL_CONNECTED', 'SECURE_POD_PAIRED', 'HOSTED_WORKER_ERROR', 'SYSTEM_ON_REQUESTED', 'SYSTEM_STOP_REQUESTED', 'HOSTED_SYSTEM_ON_REQUESTED', 'HOSTED_SYSTEM_STOP_REQUESTED', 'SYSTEM_STOPPED'].includes(event.type)).slice(0, 5).map(event => ({ type: event.type, createdAt: event.createdAt })),
      transport: hosted ? 'HOSTED' : isLocalEa(pod) ? 'EA_LOCAL' : pod ? 'SECURE_POD' : 'NOT_LINKED',
      tradeMode: endpoint?.tradeMode || null,
      connectorVersion: endpoint?.connectorVersion || null,
      accountMask: endpoint?.accountMask || null,
      serverMask: endpoint?.serverMask || null,
      lastSeenAt: endpoint?.lastSeenAt || null,
      connection,
      permissions: {
        terminal: endpoint?.terminalTradeAllowed === true,
        account: endpoint?.accountTradeAllowed === true,
        expert: endpoint?.expertTradeAllowed === true
      },
      control: {
        desiredState: profile?.desiredState || 'STOPPED',
        effectiveState: profile?.effectiveState || 'STOPPED'
      }
    };
  }

  function selectedScalpingTimeframe(profile) {
    if (!profile || profile.strategyMode==='TF15_INTRA') return null;
    return profile.scalpingTimeframe==='3'?'3':'1';
  }

  function entryTimeframeAllowed(profile, timeframe) {
    return !options.scalpingChoices || selectedScalpingTimeframe(profile)===String(timeframe);
  }

  function scalpingReadiness(profile, pod) {
    if (!options.scalpingChoices) return null;
    const timeframe=selectedScalpingTimeframe(profile);
    if (!timeframe) return {code:'SCALPING_STRATEGY_REQUIRED', message:'Simpan pilihan TF1 atau TF3 untuk aktifkan entry.'};
    if (timeframe==='3' && (!pod?.accountFingerprint || m3Pods.get(pod.id)!==pod.accountFingerprint))
      return {code:'EA_NATIVE_M3_UPGRADE_REQUIRED', message:'TF3 memerlukan EA 2.59 dan Connector 2.1.60 atau lebih baharu.'};
    return null;
  }

  async function state(userId) {
    let [profile, pod, positions, audit, pairing, hostedAccount, recentCommands] = await Promise.all([
      store.getProfile(userId),
      store.getPodForUser(userId),
      store.listPositions(userId),
      store.listAudit(userId, 30),
      typeof store.getActivePairingForUser === 'function'
        ? store.getActivePairingForUser(userId, now()) : null,
      activeHostedAccount(userId),
      store.listRecentCommands(userId,100)
    ]);
    if(!hostedAccount&&pod&&profile?.effectiveState==='ARMING'&&profile.pendingCommandId){
      const command=await store.getControlCommand(userId,pod.id,profile.pendingCommandId);
      if(command?.type==='SYSTEM_ON'){
        const status=['PENDING','DELIVERED'].includes(command.status)&&command.expiresAt<=now()?'EXPIRED':command.status;
        if(!['PENDING','DELIVERED'].includes(status))profile=await settleSystemOn(pod,command,status,command.result)||await store.getProfile(userId);
      }
    }
    if(isLocalEa(pod)&&positions.length){
      const plans=new Map();
      for(const position of positions){
        if(position.origin==='MANUAL'||position.exitStage==='CASH_LAYER')continue;
        const mode=position.strategyMode||'TF2_SCALPING',key=position.symbol+'|'+mode;
        if(!plans.has(key))plans.set(key,await require('./pine-position-plan').resolve(store,userId,pod.id,positions,position.symbol,mode));
        const command=plans.get(key);
        if(command)position.exitPlan=require('./pine-position-plan').view(command);
      }
    }
    const allowDemoExecution = executionAllowed(userId, pod);
    const podConnection = connectionState(pod);
    const connection = hostedAccount ? hostedConnectionState(hostedAccount) : podConnection;
    const settings = profile ? {
      strategyMode: profile.strategyMode,
      scalpingTimeframe: selectedScalpingTimeframe(profile),
      entryExitStrategy: profile.entryExitStrategy || 'NORMAL',
      modeSettings: profile.modeSettings,
      tradingSchedule: Core.malaysiaTradingSchedule(profile.tradingSchedule?.enabled === true, profile.tradingSchedule?.skipNews),
      strategyExitPolicies: profile.strategyExitPolicies,
      manualExit:profile.manualExit || {enabled:false},
      capitalUsd: profile.capitalUsd,
      lotPerLayer: profile.lotPerLayer,
      layers: profile.layers,
      symbols: profile.symbols.filter(Core.validTradeSymbol),
      totalLot: profile.lotPerLayer != null && profile.layers != null
        ? Math.round(profile.lotPerLayer * profile.layers * 100000) / 100000 : null,
      riskAcknowledgedAt: profile.riskAcknowledgedAt
    } : null;
    const entryAccessReady=!options.entryAccessAllowed||await options.entryAccessAllowed(userId);
    const globalAutoEntryPaused = (await autoEntryPause()).paused;
    const effectiveState = !pod && !hostedAccount ? 'UNPROVISIONED' : (profile?.effectiveState || 'STOPPED');
    const desiredState = profile?.desiredState || 'STOPPED';
    const entryWindow=Core.tradingWindow(profile?.tradingSchedule,now());
    const strategyIssue=scalpingReadiness(profile,pod);
    const strategyReady=options.scalpingChoices?!strategyIssue:profile?.strategyMode==='TF2_SCALPING'||!profile?.strategyMode||(!hostedAccount&&isLocalEa(pod)&&['1.2.0-ea-local','1.3.0-ea-local','1.4.0-ea-local'].includes(pod?.connectorVersion));
    const exitPolicyReady = !(profile?.strategyMode!=='TF15_INTRA' && profile?.strategyExitPolicies?.TF2_SCALPING) || (!hostedAccount && isLocalEa(pod) && ['1.1.0-ea-local','1.2.0-ea-local','1.3.0-ea-local','1.4.0-ea-local'].includes(pod?.connectorVersion));
    const retiredStrategy = profile?.entryExitStrategy === 'LOW_RISK';
    const settingsReady = !!profile && Core.validateSettings(profile).ok && !!profile.riskAcknowledgedAt;
    const closeAll = manualCloseAllState(pod);
    return {
      ok: true,
      scalpingTimeframe: Number(selectedScalpingTimeframe(profile) || options.scalpingTimeframe || 1),
      mode: hostedAccount?.tradeMode || pod?.tradeMode || 'UNPAIRED',
      supportedAccountModes: ['DEMO', 'REAL'],
      realAccountTransport: 'TRADER_OWNED_EA_LOCAL',
      control: {
        desiredState,
        effectiveState: globalAutoEntryPaused && desiredState === 'ON' ? 'STOPPED' : effectiveState,
        globalAutoEntryPaused,
        executionRolloutUnlocked: allowDemoExecution,
        executionSymbols: allowedDemoSymbols,
        requiredConnectorVersion: allowDemoExecution ? (isLocalEa(pod) ? (pod.tradeMode === 'REAL' ? '1.3.0-ea-local' : LOCAL_EA_VERSION) : requiredDemoConnectorVersion) : null,
        stateVersion: profile?.stateVersion || 0,
        pendingCommandId: profile?.pendingCommandId || null,
        lastError: profile?.lastError || null,
        tradingWindow: entryWindow,
        strategyReady,
        strategyReason: strategyIssue?.message || (strategyReady?null:'TF15/Both memerlukan EA/Connector 1.2.'),
        exitPolicyReady,
        entryStrategyReason: retiredStrategy ? RETIRED_ENTRY_STRATEGY_MESSAGE : null,
        exitPolicyReason: exitPolicyReady ? null : 'Rule TF1 memerlukan EA/Connector 1.1; entry menunggu kemas kini.',
        canEnter: !globalAutoEntryPaused && entryAccessReady && !retiredStrategy && exitPolicyReady && entryWindow.allowed && strategyReady && executionAllowed(userId,pod) && desiredState === 'ON' && effectiveState === 'ON' && connection.ready,
        canTurnOn: !globalAutoEntryPaused && entryAccessReady && !retiredStrategy && exitPolicyReady && strategyReady && executionAllowed(userId,pod) && settingsReady && connection.ready
      },
      connection,
      manualOrderReady: entryAccessReady && manualOrderConnectionReady(userId,pod),
      manualCloseAllBinding: closeAll.binding,
      manualCloseAllUnavailableReason: closeAll.reason,
      manualExitSync:(()=>{if(profile?.manualExit?.enabled&&!supportsManualExit(pod,profile.manualExit))return {status:'WAITING_EA',code:null};const c=recentCommands.find(c=>c.type==='MANUAL_EXIT_CONFIG'&&c.podId===pod?.id);return c?{status:c.status,code:c.result?.code||null,settings:c.payload?.manualExit}:null;})(),
      pod: pod ? {
        label: pod.label,
        ownershipMode: pod.ownershipMode,
        accountMask: pod.accountMask,
        serverMask: pod.serverMask,
        brokerMask: pod.brokerMask,
        tradeMode: pod.tradeMode,
        terminalTradeAllowed: pod.terminalTradeAllowed,
        accountTradeAllowed: pod.accountTradeAllowed,
        expertTradeAllowed: pod.expertTradeAllowed,
        demoExecutionUnlocked: pod.demoExecutionUnlocked === true,
        connectorVersion: pod.connectorVersion,
        manualExitVersion:pod.manualExitVersion, manualExitEnabled:pod.manualExitEnabled,
        terminalBuild: pod.terminalBuild,
        lastSeenAt: pod.lastSeenAt,
        symbolSpecs: pod.symbolSpecs || {}
      } : null,
      pairing: pairing ? {
        status: 'WAITING_FOR_SECURE_POD',
        ownershipMode: pairing.ownershipMode,
        expiresAt: pairing.expiresAt
      } : null,
      hostedAccount,
      hostedMt5: {
        available: hostedMt5Enabled,
        workerIdentityEnabled: hostedWorkerEnabled,
        provider: 'GOOGLE_CLOUD',
        executionReady: !!(hostedAccount && connection.ready),
        status: hostedAccount?.status || 'NOT_CONNECTED',
        encryptionAlgorithm: credentialEncryption.algorithm,
        keyId: credentialEncryption.keyId || null,
        message: hostedMt5Enabled
          ? 'Credential plaintext dienkripsi dalam browser dan hanya envelope disimpan. Worker hosted masih perlu lulus Demo.'
          : 'Hosted MT5 masih dikunci sehingga external vault dan managed Windows worker tersedia.'
      },
      ui: {
        autoTradeConfigured: !!profile || !!pod || !!hostedAccount || positions.length > 0
      },
      settings,
      positions,
      summary: {
        openPositions: positions.length,
        floatingProfitUsd: Math.round(positions.reduce((sum, item) => sum + (Number(item.profitUsd) || 0), 0) * 100) / 100,
        totalVolume: Math.round(positions.reduce((sum, item) => sum + (Number(item.volume) || 0), 0) * 100000) / 100000
      },
      audit,
      safeguards: {
        brokerCredentialsInControlPlane: hostedAccount ? 'ENCRYPTED_ENVELOPE_ONLY' : false,
        plaintextBrokerCredentialsInControlPlane: false,
        hostedCredentialEnvelopeOnly: true,
        hostedCredentialPrivateKeyInWebApp: false,
        hostedWorkerIdentity: hostedWorkerEnabled ? 'GOOGLE_SIGNED_INSTANCE_JWT' : 'LOCKED',
        traderOwnsExecutionHost: !hostedAccount,
        brokerCredentialsStayOnExecutionHost: !hostedAccount,
        controlPlaneExecutionUnlocked: allowDemoExecution,
        demoOnly: !isLocalEa(pod),
        allowedDemoSymbols,
        requiredConnectorVersion: allowDemoExecution ? (isLocalEa(pod) ? (pod.tradeMode === 'REAL' ? '1.3.0-ea-local' : LOCAL_EA_VERSION) : requiredDemoConnectorVersion) : null,
        podCommandKeyIsPerPod: true,
        riskWarningOnly: true,
        stopKeepsExitManagement: true,
        postCloseReentry:{version:Reentry.VERSION,timeframe:options.scalpingTimeframe==='3'?'3':'1',layerFraction:.5,rounding:'FLOOR',
          enabled:!!pod&&reentryCapability.get(userId)?.podId===pod.id&&now()-reentryCapability.get(userId).at<=15000,
          ribbonGapAtrMinimum:.10,momentum:'WT_DIRECTIONAL',minimumSopPassed:'5/6',anchor:Reentry.FILL},
        emergencyRequiresStepUp: true
      },
      generatedAt: now()
    };
  }

  function credentialEncryptionConfig() {
    if (!credentialEncryption.enabled) {
      throw serviceError(
        'HOSTED_MT5_LOCKED',
        'Hosted MT5 masih dikunci sehingga external vault dan managed Windows worker tersedia.',
        409
      );
    }
    return { ok: true, encryption: { ...credentialEncryption } };
  }

  async function connectHostedAccount(userId, input = {}, stepUpVerified = false) {
    if (!hostedMt5Enabled) {
      throw serviceError(
        'HOSTED_MT5_LOCKED',
        'Hosted MT5 masih dikunci sehingga external vault dan managed Windows worker tersedia.',
        409
      );
    }
    if (!stepUpVerified) throw serviceError('STEP_UP_REQUIRED', 'Pengesahan password ZenCore diperlukan.', 401);
    if (String(input.confirmation || '').trim().toUpperCase() !== 'CONNECT MT5 DEMO') {
      throw serviceError('CONFIRMATION_REQUIRED', 'Taip CONNECT MT5 DEMO untuk menyimpan sambungan terenkripsi.', 400);
    }
    if (Core.containsForbiddenCredentialKey(input)) {
      throw serviceError('PLAINTEXT_CREDENTIAL_REJECTED', 'Plaintext ID, password atau server MT5 tidak dibenarkan ke web server.', 400);
    }
    const identity = Core.validateMaskedIdentity(input);
    if (!identity.ok) throw serviceError('INVALID_MASKED_IDENTITY', 'Identiti bertopeng tidak sah.', 400, identity.errors);
    const tradeMode = String(input.tradeMode || '').toUpperCase();
    if (tradeMode !== 'DEMO') {
      throw serviceError('DEMO_ONLY', 'Fasa hosted MT5 ini hanya menerima akaun DEMO.', 409);
    }
    const envelopeValidation = validateCredentialEnvelope(
      input.credentialEnvelope,
      credentialEncryption.keyId
    );
    if (!envelopeValidation.ok) {
      throw serviceError('INVALID_CREDENTIAL_ENVELOPE', 'Credential envelope ditolak.', 400, envelopeValidation.errors);
    }
    if (typeof store.saveHostedAccountEnvelope !== 'function') {
      throw serviceError('HOSTED_MT5_STORE_UNAVAILABLE', 'Encrypted account vault belum tersedia.', 503);
    }
    const positions = await store.listPositions(userId);
    if (positions.length) {
      throw serviceError(
        'OPEN_POSITIONS',
        'Akaun execution tidak boleh ditukar ketika posisi ZenCore masih terbuka.',
        409
      );
    }
    if (typeof store.cancelPendingEntryCommands === 'function') {
      await store.cancelPendingEntryCommands(userId, 'HOSTED_MT5_MIGRATION');
    }
    await store.setControl(userId, {
      desiredState: 'STOPPED', effectiveState: 'STOPPED', pendingCommandId: null, lastError: null
    });
    const saved = await store.saveHostedAccountEnvelope({
      id: crypto.randomUUID(),
      userId,
      ...identity.value,
      tradeMode,
      keyId: credentialEncryption.keyId,
      credentialEnvelope: input.credentialEnvelope,
      now: now()
    });
    let assignedSlot = null;
    if (typeof store.assignHostedAccountSlot === 'function') {
      assignedSlot = await store.assignHostedAccountSlot(saved.id);
    }
    await store.appendAudit(userId, 'HOSTED_MT5_ENVELOPE_SAVED', {
      accountMask: saved.accountMask,
      serverMask: saved.serverMask,
      tradeMode: saved.tradeMode,
      keyId: saved.keyId,
      plaintextStored: false,
      status: saved.status,
      workerSlot: assignedSlot?.slot_code || assignedSlot?.slotCode || null,
      waitingForCapacity: !assignedSlot
    });
    return state(userId);
  }

  async function listHostedAssignments(workerIdentity) {
    if (!hostedWorkerEnabled) {
      throw serviceError('HOSTED_WORKER_LOCKED', 'Google hosted worker masih dikunci.', 409);
    }
    if (workerIdentity?.provider !== 'GOOGLE_CLOUD') {
      throw serviceError('INVALID_WORKER_IDENTITY', 'Google worker identity diperlukan.', 403);
    }
    if (typeof store.listHostedAssignmentsForWorker !== 'function') {
      throw serviceError('HOSTED_POOL_UNAVAILABLE', 'Worker pool belum tersedia.', 503);
    }
    const assignments = await store.listHostedAssignmentsForWorker(workerIdentity);
    return {
      ok: true,
      host: {
        provider: workerIdentity.provider,
        projectId: workerIdentity.projectId,
        zone: workerIdentity.zone,
        instanceName: workerIdentity.instanceName
      },
      assignments
    };
  }

  async function leaseHostedAccount(workerIdentity, input = {}) {
    if (!hostedWorkerEnabled) {
      throw serviceError('HOSTED_WORKER_LOCKED', 'Google hosted worker masih dikunci.', 409);
    }
    if (workerIdentity?.provider !== 'GOOGLE_CLOUD') {
      throw serviceError('INVALID_WORKER_IDENTITY', 'Google worker identity diperlukan.', 403);
    }
    const {
      accountId: _accountId,
      cellId: _cellId,
      requestId: _requestId,
      requestTimestamp: _requestTimestamp,
      ...leaseOnly
    } = input;
    if (Core.containsForbiddenCredentialKey(leaseOnly)) {
      throw serviceError('PLAINTEXT_CREDENTIAL_REJECTED', 'Hosted lease tidak menerima credential MT5 plaintext.', 400);
    }
    const accountId = String(input.accountId || '');
    const cellId = String(input.cellId || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId) ||
        !/^[A-Za-z0-9._-]{2,80}$/.test(cellId)) {
      throw serviceError('INVALID_HOSTED_LEASE', 'Hosted account atau worker slot tidak sah.', 400);
    }
    if (typeof store.leaseHostedAccount !== 'function') {
      throw serviceError('HOSTED_MT5_STORE_UNAVAILABLE', 'Hosted account lease belum tersedia.', 503);
    }

    const assignedSlot = typeof store.getHostedSlotForAccount === 'function'
      ? await store.getHostedSlotForAccount(accountId)
      : null;
    const assignedSlotCode = assignedSlot?.slot_code || assignedSlot?.slotCode || '';
    const legacyLease = hostedWorkerAccountId &&
      accountId === hostedWorkerAccountId &&
      cellId === workerIdentity.instanceName;

    if (assignedSlotCode) {
      if (cellId !== assignedSlotCode) {
        throw serviceError('INVALID_HOSTED_SLOT', 'Worker slot tidak sepadan dengan akaun ini.', 409);
      }
    } else if (!legacyLease) {
      throw serviceError('INVALID_HOSTED_LEASE', 'Hosted account atau worker slot tidak sah.', 400);
    }

    if (await store.isHostedTransportReplaced(accountId)) {
      throw serviceError('TRANSPORT_REPLACED', 'Akaun ini menggunakan EA tempatan.', 409);
    }
    const issuedAt = now();
    const lease = await store.leaseHostedAccount(
      accountId,
      workerIdentity,
      crypto.randomUUID(),
      issuedAt,
      issuedAt + hostedLeaseTtlMs,
      assignedSlotCode || null
    );
    if (!lease) {
      throw serviceError('HOSTED_ACCOUNT_NOT_AVAILABLE', 'Hosted account tidak tersedia untuk worker ini.', 409);
    }
    await requireHostedTransport(lease.userId);
    if (lease.keyId !== credentialEncryption.keyId) {
      throw serviceError('HOSTED_KEY_MISMATCH', 'Hosted account menggunakan encryption key yang berbeza.', 409);
    }
    const validation = validateCredentialEnvelope(lease.credentialEnvelope, credentialEncryption.keyId);
    if (!validation.ok) {
      throw serviceError('INVALID_CREDENTIAL_ENVELOPE', 'Credential envelope dalam vault ditolak.', 409);
    }
    await store.appendAudit(lease.userId, 'HOSTED_ENVELOPE_LEASED', {
      provider: workerIdentity.provider,
      workerCell: cellId,
      workerHost: workerIdentity.instanceName,
      leaseId: lease.leaseId,
      expiresAt: lease.leaseExpiresAt,
      plaintextReleased: false
    });
    return {
      ok: true,
      lease: {
        id: lease.leaseId,
        accountId: lease.id,
        keyId: lease.keyId,
        credentialEnvelope: lease.credentialEnvelope,
        expiresAt: lease.leaseExpiresAt,
        demoOnly: true,
        executionEnabled: allowDemoExecution,
        accountMask: lease.accountMask,
        serverMask: lease.serverMask,
        brokerMask: lease.brokerMask
      },
      serverTime: issuedAt
    };
  }

  async function hostedHeartbeat(workerIdentity, input = {}) {
    if (!hostedWorkerEnabled) {
      throw serviceError('HOSTED_WORKER_LOCKED', 'Google hosted worker masih dikunci.', 409);
    }
    if (workerIdentity?.provider !== 'GOOGLE_CLOUD') {
      throw serviceError('INVALID_WORKER_IDENTITY', 'Google worker identity diperlukan.', 403);
    }
    const accountId = String(input.accountId || '');
    const leaseId = String(input.leaseId || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId) ||
        !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(leaseId)) {
      throw serviceError('INVALID_HOSTED_HEARTBEAT', 'Hosted account atau lease ID tidak sah.', 400);
    }
    const {
      accountId: _accountId,
      leaseId: _leaseId,
      connectionStatus: _connectionStatus,
      lastError: _lastError,
      requestId: _requestId,
      requestTimestamp: _requestTimestamp,
      ...heartbeatOnly
    } = input;
    if (String(heartbeatOnly.tradeMode).toUpperCase() !== 'DEMO') {
      throw serviceError('HOSTED_REAL_NOT_SUPPORTED', 'Worker cloud lama masih DEMO. Guna EA/Connector untuk REAL.', 409);
    }
    const heartbeatValidation = Core.normaliseHeartbeat(heartbeatOnly);
    if (!heartbeatValidation.ok) {
      throw serviceError('INVALID_HOSTED_HEARTBEAT', 'Hosted worker heartbeat ditolak.', 400,
        heartbeatValidation.errors);
    }
    if (heartbeatValidation.value.demoExecutionUnlocked !== allowDemoExecution) {
      throw serviceError(
        allowDemoExecution ? 'HOSTED_EXECUTION_GATE_REQUIRED' : 'HOSTED_EXECUTION_LOCKED',
        allowDemoExecution ? 'Hosted worker belum membuka gate DEMO execution.' : 'Hosted order execution masih dikunci.',
        409
      );
    }
    const reportedStatus = String(input.connectionStatus || 'CONNECTED').toUpperCase();
    if (!['CONNECTED', 'CONNECTING', 'ERROR'].includes(reportedStatus)) {
      throw serviceError('INVALID_HOSTED_HEARTBEAT', 'Status hosted worker tidak sah.', 400);
    }
    const rawErrorCode = String(input.lastError || '').toUpperCase();
    if (rawErrorCode && !/^[A-Z][A-Z0-9_.-]{0,63}$/.test(rawErrorCode)) {
      throw serviceError('INVALID_HOSTED_HEARTBEAT', 'Kod ralat hosted worker tidak sah.', 400);
    }
    const lastError = rawErrorCode || 'CONNECTION_FAILED';
    const connected = reportedStatus !== 'ERROR' &&
      heartbeatValidation.value.terminalTradeAllowed &&
      heartbeatValidation.value.accountTradeAllowed &&
      heartbeatValidation.value.expertTradeAllowed;
    const status = reportedStatus === 'ERROR' ? 'ERROR' : (connected ? 'CONNECTED_LOCKED' : 'LEASED');
    const leaseUserId = await store.validateHostedLease(accountId, workerIdentity, leaseId, now());
    if (!leaseUserId) throw serviceError('HOSTED_LEASE_NOT_FOUND', 'Lease tidak tersedia.', 404);
    await requireHostedTransport(leaseUserId);
    const seenAt = now();
    const updated = await store.updateHostedHeartbeat(
      accountId, workerIdentity, leaseId, heartbeatValidation.value,
      status, status === 'ERROR' ? (lastError || 'MT5 hosted connection failed.') : null, seenAt
    );
    if (!updated) {
      throw serviceError('HOSTED_LEASE_NOT_FOUND', 'Hosted worker lease tidak dijumpai.', 404);
    }
    await store.replacePositions(updated.userId, heartbeatValidation.value.positions, seenAt);
    if (status === 'ERROR') {
      await store.appendAudit(updated.userId, 'HOSTED_WORKER_ERROR', {
        workerCell: workerIdentity.instanceName,
        error: lastError || 'CONNECTION_FAILED'
      });
    }
    const entryAccessAllowed = !options.entryAccessAllowed || await options.entryAccessAllowed(updated.userId);
    return {
      ok: true,
      connectionState: status,
      desiredState: entryAccessAllowed ? ((await store.getProfile(updated.userId))?.desiredState || 'STOPPED') : 'STOPPED',
      executionEnabled: false,
      serverTime: seenAt
    };
  }

  async function createPairingSession(userId, input = {}) {
    if (Core.containsForbiddenCredentialKey(input)) {
      throw serviceError('CREDENTIAL_REJECTED', 'Pairing tidak menerima ID, password atau server MT5.', 400);
    }
    if (String(input.confirmation || '').trim().toUpperCase() !== 'PAIR SECURE POD') {
      throw serviceError('CONFIRMATION_REQUIRED', 'Taip PAIR SECURE POD untuk menjana kod pairing.', 400);
    }
    const positions = await store.listPositions(userId);
    if (positions.length) {
      throw serviceError(
        'OPEN_POSITIONS',
        'Secure Pod tidak boleh diganti ketika posisi ZenCore masih terbuka.',
        409
      );
    }
    const createdAt = now();
    const requestedOwnershipMode = ownershipMode(input.ownershipMode);
    const pairingCode = `zcpair_${crypto.randomBytes(32).toString('base64url')}`;
    const fallbackLabel = defaultPodLabel(requestedOwnershipMode);
    const label = String(input.label || fallbackLabel)
      .replace(/[^A-Za-z0-9 ._-]/g, '').trim().slice(0, 60) || fallbackLabel;
    const pairing = await store.createPairingSession({
      id: crypto.randomUUID(),
      userId,
      label,
      ownershipMode: requestedOwnershipMode,
      codeHash: tokenHash(pairingCode),
      createdAt,
      expiresAt: createdAt + pairingTtlMs
    });
    await store.appendAudit(userId, 'PAIRING_CODE_CREATED', {
      pairingId: pairing.id,
      ownershipMode: pairing.ownershipMode,
      expiresAt: pairing.expiresAt
    });
    return {
      ok: true,
      pairing: {
        code: pairingCode,
        ownershipMode: pairing.ownershipMode,
        expiresAt: pairing.expiresAt,
        displayedOnce: true
      }
    };
  }

  async function pairTraderOwnedPod(input = {}) {
    if (Core.containsForbiddenCredentialKey(input)) {
      throw serviceError('CREDENTIAL_REJECTED', 'Pairing Secure Pod tidak menerima credential broker.', 400);
    }
    const pairingCode = String(input.pairingCode || '');
    if (!/^zcpair_[A-Za-z0-9_-]{40,}$/.test(pairingCode)) {
      throw serviceError('INVALID_PAIRING_CODE', 'Kod pairing tidak sah atau telah tamat.', 401);
    }
    const requestedOwnershipMode = ownershipMode(input.ownershipMode, '');
    const pairing = await store.consumePairingSession(tokenHash(pairingCode), now());
    if (!pairing || (options.viewerAccount && await options.viewerAccount(pairing.userId))) throw serviceError('INVALID_PAIRING_CODE', 'Kod pairing tidak sah atau telah tamat.', 401);
    if (pairing.ownershipMode !== requestedOwnershipMode) {
      throw serviceError(
        'PAIRING_HOST_MISMATCH',
        'Jenis Secure Pod tidak sepadan dengan kod pairing. Jana kod baharu untuk host ini.',
        409
      );
    }

    const rawToken = `zcpod_${crypto.randomBytes(32).toString('base64url')}`;
    const podId = crypto.randomUUID();
    const pod = await store.provisionPod({
      id: podId,
      userId: pairing.userId,
      label: pairing.label,
      ownershipMode: pairing.ownershipMode,
      tokenHash: tokenHash(rawToken)
    });
    await store.setControl(pairing.userId, {
      desiredState: 'STOPPED', effectiveState: 'STOPPED', pendingCommandId: null, lastError: null
    });
    await store.appendAudit(pairing.userId, 'SECURE_POD_PAIRED', {
      podId: pod.id,
      ownershipMode: pod.ownershipMode,
      mode: 'DEMO'
    });
    return {
      ok: true,
      ownershipMode: pod.ownershipMode,
      podToken: rawToken,
      commandSigningKey: commandSigningKeyForPod(pod.id),
      tokenNotice: 'Machine credentials are returned once and must remain inside the trader-owned Secure Pod.'
    };
  }

  async function requireNoMasterReset(userId) {
    const c=await store.masterResetCommand?.(userId);
    if(c?.payload?.masterResetVersion==='MASTER_RESET_FORCE_V2'||(c && ((['PENDING','DELIVERED'].includes(c.status)&&c.expiresAt>now())||(c.status==='EXECUTED'&&['MASTER_RESET_READY','MASTER_RESET_FORCE_READY'].includes(c.result?.code)))))
      throw serviceError('MASTER_RESET_PENDING','Master Reset sedang berjalan. Tunggu admin menyelesaikan reset.',409);
  }
  function supportsManualExit(pod, config) {
    if(!isLocalEa(pod))return false;
    if(config?.enabled&&config.pairScope&&config.pairScope!=='XAUUSD')return pod.manualExitVersion==='MANUAL_PAIR_STEPLOCK_V5';
    return ['MANUAL_TF2_EXIT_V3','MANUAL_STEPLOCK_V4','MANUAL_PAIR_STEPLOCK_V5'].includes(pod.manualExitVersion) ||
      (pod.manualExitVersion==='MANUAL_TF2_EXIT_V2' && (!config?.enabled||config.version!=='MANUAL_TF2_EXIT_V3'));
  }
  function sameManualExit(saved,queued) {
    return saved.enabled===queued.enabled &&
      (!saved.enabled||['pairScope','tp1','tp2','tp3','sl','maxActiveLayers','limitAction'].every(k=>saved[k]===queued[k]));
  }
  async function restoreManualExit(pod,config,seenAt) {
    const recent=await store.listRecentCommands(pod.userId,20);
    const current=recent.find(c=>c.podId===pod.id && c.type==='MANUAL_EXIT_CONFIG' &&
      sameManualExit(config,c.payload?.manualExit||{}));
    if(current && (['PENDING','DELIVERED'].includes(current.status)||seenAt-current.createdAt<30000))return;
    await requireNoMasterReset(pod.userId);
    await queueManualExit(pod.userId,pod,config);
  }
  async function queueManualExit(userId,pod,config) {
    const manualExit=config.enabled?config:Core.validateSettings({manualExit:{enabled:false}}).value.manualExit;
    return issueCommand({userId,podId:pod.id,type:'MANUAL_EXIT_CONFIG',payload:{manualExit}});
  }
  async function saveManualExit(userId, input = {}) {
    await requireNoMasterReset(userId);
    if(Core.containsForbiddenCredentialKey(input))throw serviceError('CREDENTIAL_REJECTED','Credential tidak dibenarkan.',400);
    if(typeof input.enabled!=='boolean')throw serviceError('VALIDATION_ERROR','Pilih ON atau OFF Auto Exit.',400);
    const validation=Core.validateSettings({manualExit:input});
    const errors=Object.fromEntries(Object.entries(validation.errors).filter(([key])=>key.startsWith('manualExit.')));
    if(Object.keys(errors).length)throw serviceError('VALIDATION_ERROR',Object.values(errors)[0],400,errors);
    const config=validation.value.manualExit;
    // Preserve entry controls and presets; a manual toggle must never arm auto entry.
    await store.saveManualExit(userId,config);
    await store.appendAudit(userId,'MANUAL_EXIT_SETTINGS_SAVED',{manualExit:config});
    const pod=await store.getPodForUser(userId);
    if(supportsManualExit(pod,config))await queueManualExit(userId,pod,config);
    return state(userId);
  }

  async function saveSettings(userId, input = {}) {
    await requireNoMasterReset(userId);
    if (Core.containsForbiddenCredentialKey(input)) {
      throw serviceError('CREDENTIAL_REJECTED', 'Jangan masukkan ID, password atau server MT5 pada halaman ini.', 400);
    }
    const localEa = isLocalEa(await store.getPodForUser(userId));
    const previous = await store.getProfile(userId);
    if(options.scalpingChoices && input.scalpingTimeframe==null && (input.strategyMode==='TF15_INTRA'||previous?.strategyMode==='TF15_INTRA')){
      throw serviceError('SCALPING_STRATEGY_REQUIRED','Pilih TF1 atau TF3.',400);
    }
    if (localEa && (!Array.isArray(input.symbols) || !input.symbols.length ||
        input.symbols.some(symbol => options.allowMt5Symbols ? !Core.validTradeSymbol(String(symbol).trim().toUpperCase()) : !allowedDemoSymbols.includes(Core.normaliseSymbol(symbol))))) {
      throw serviceError('DEMO_SYMBOL_NOT_VALIDATED', 'Pilih pair daripada skop broker yang disahkan.', 400);
    }
    const validation = Core.validateSettings({
      ...input,
      ...(options.scalpingChoices ? {strategyMode: 'TF2_SCALPING', scalpingTimeframe: input.scalpingTimeframe ?? selectedScalpingTimeframe(previous) ?? '1'} : {}),
      manualExit:input.manualExit ?? previous?.manualExit,
      entryExitStrategy:input.entryExitStrategy ?? previous?.entryExitStrategy,
      tradingSchedule: input.tradingSchedule ?? previous?.tradingSchedule,
      strategyExitPolicies: previous?.strategyExitPolicies,
      symbols: localEa ? input.symbols : allowedDemoSymbols
    });
    if (!validation.ok) throw serviceError('VALIDATION_ERROR', 'Semak konfigurasi Auto Trade.', 400, validation.errors);
    if (input.riskAcknowledged !== true) {
      throw serviceError('RISK_ACK_REQUIRED', 'Pengesahan risiko diperlukan.', 400, {
        riskAcknowledged: 'Tandakan pengesahan risiko untuk menyimpan.'
      });
    }
    const modeChanged = previous && (options.scalpingChoices
      ? selectedScalpingTimeframe(previous) !== validation.value.scalpingTimeframe
      : (previous.strategyMode || 'TF2_SCALPING') !== validation.value.strategyMode);
    if (modeChanged && (previous.desiredState === 'ON' || (await store.listPositions(userId)).length > 0)) {
      throw serviceError('STOP_BEFORE_STRATEGY_CHANGE', 'STOP ENTRY dan tunggu posisi sedia ada selesai sebelum menukar strategi.', 409);
    }
    if (typeof store.cancelPendingEntryCommands === 'function') await store.cancelPendingEntryCommands(userId, 'SETTINGS_UPDATED');
    if (typeof store.cancelPendingHostedEntryCommands === 'function') await store.cancelPendingHostedEntryCommands(userId, 'SETTINGS_UPDATED');
    const saved = await store.saveSettings(userId, {
      ...validation.value,
      riskAcknowledgedAt: now()
    });
    await store.appendAudit(userId, 'SETTINGS_SAVED', {
      strategyMode: saved.strategyMode, modeSettings: saved.modeSettings, tradingSchedule: saved.tradingSchedule,
      capitalUsd: saved.capitalUsd,
      lotPerLayer: saved.lotPerLayer,
      layers: saved.layers,
      symbols: saved.symbols,
      symbolScope: localEa ? 'USER_SELECTED' : 'ZENCORE_MANAGED',
      totalLot: validation.value.totalLot
    });
    if (localEa && saved.desiredState === 'ON') {
      const pod = await store.getPodForUser(userId);
      await issueCommand({ userId, podId: pod.id, type: 'SYSTEM_ON',
        payload: { mode: pod.tradeMode, strategy: 'NORMAL_3M_SOP_V32', exitSchema: '32.3-EXIT-STEPLOCK', settings: validation.value } });
    }
    const manualPod=localEa?await store.getPodForUser(userId):null;
    if(supportsManualExit(manualPod,validation.value.manualExit))await queueManualExit(userId,manualPod,validation.value.manualExit);
    return state(userId);
  }

  async function turnOn(userId, input = {}) {
    if ((await autoEntryPause()).paused || entryPausedByEnvironment()) {
      throw serviceError('GLOBAL_ENTRY_PAUSED', 'Auto Trade dihentikan untuk semua pengguna.', 409);
    }
    await requireNoMasterReset(userId);
    if(options.entryAccessAllowed&&!await options.entryAccessAllowed(userId))throw serviceError('ACCOUNT_NOT_LIVE','Akaun belum live. Lengkapkan serahan admin dan profil dahulu.',403);
    const allowDemoExecution = executionAllowed(userId, await store.getPodForUser(userId));
    if (!allowDemoExecution) {
      throw serviceError(
        'EXECUTION_ROLLOUT_LOCKED',
        'Fasa ini hanya membenarkan pairing dan monitoring. Execution DEMO masih dikunci.',
        409
      );
    }
    const paired = await store.getPodForUser(userId);
    const expectedConfirmation = paired?.tradeMode === 'REAL' ? 'AKTIFKAN REAL' : 'AKTIFKAN DEMO';
    if (String(input.confirmation || '').trim().toUpperCase() !== expectedConfirmation) {
      throw serviceError('CONFIRMATION_REQUIRED', `Taip ${expectedConfirmation} untuk menghidupkan sistem.`, 400);
    }
    const [profile, pod, hostedAccount] = await Promise.all([
      store.getProfile(userId),
      store.getPodForUser(userId),
      activeHostedAccount(userId)
    ]);
    if(!hostedAccount&&!connectionState(pod).ready)throw serviceError('POD_NOT_READY','Sambungan Connector/EA belum ready.',409);
    if(profile?.entryExitStrategy==='LOW_RISK')
      throw serviceError('ENTRY_STRATEGY_RETIRED',RETIRED_ENTRY_STRATEGY_MESSAGE,409);
    if(profile?.strategyMode!=='TF15_INTRA' && profile?.strategyExitPolicies?.TF2_SCALPING &&
      (hostedAccount || !isLocalEa(pod) || !['1.1.0-ea-local','1.2.0-ea-local','1.3.0-ea-local','1.4.0-ea-local'].includes(pod?.connectorVersion))) {
      throw serviceError('TF1_EA_UPGRADE_REQUIRED','Rule TF1 memerlukan EA/Connector 1.1 sebelum entry boleh dihidupkan.',409);
    }
    const strategyIssue=scalpingReadiness(profile,pod);
    if(strategyIssue)throw serviceError(strategyIssue.code,strategyIssue.message,409);
    if(!options.scalpingChoices&&['TF15_INTRA','BOTH'].includes(profile?.strategyMode)&&(hostedAccount||!isLocalEa(pod)||!['1.2.0-ea-local','1.3.0-ea-local','1.4.0-ea-local'].includes(pod?.connectorVersion)))throw serviceError('EA_STRATEGY_UPGRADE_REQUIRED','TF15/Both memerlukan EA/Connector 1.2.',409);
    if (hostedAccount) {
      const hostedConnection = hostedConnectionState(hostedAccount);
      const settingsValidation = Core.validateSettings(profile || {});
      if (!settingsValidation.ok || !profile?.riskAcknowledgedAt) {
        throw serviceError('SETTINGS_REQUIRED', 'Simpan konfigurasi dan pengesahan risiko dahulu.', 409);
      }
      const unsupportedSymbols = settingsValidation.value.symbols
        .filter(symbol => !allowedDemoSymbols.includes(symbol));
      if (unsupportedSymbols.length) {
        throw serviceError('DEMO_SYMBOL_NOT_VALIDATED',
          `Fasa Demo execution ini hanya dibuka untuk ${allowedDemoSymbols.join(', ')}.`, 409);
      }
      if (!hostedConnection.ready) {
        throw serviceError('HOSTED_WORKER_NOT_READY', hostedConnection.label, 409);
      }
      const issued = await issueHostedCommand({
        userId, accountId: hostedAccount.id, type: 'SYSTEM_ON',
        payload: {
          mode: 'DEMO', strategy: 'NORMAL_3M_SOP_V32',
          exitSchema: '32.3-EXIT-STEPLOCK', settings: settingsValidation.value
        }
      });
      await store.setControl(userId, {
        desiredState: 'ON', effectiveState: 'ARMING',
        pendingCommandId: issued.command.id, lastError: null
      });
      await store.appendAudit(userId, 'HOSTED_SYSTEM_ON_REQUESTED', { commandId: issued.command.id });
      return state(userId);
    }
    const settingsValidation = Core.validateSettings(profile || {});
    if (!settingsValidation.ok || !profile?.riskAcknowledgedAt) {
      throw serviceError('SETTINGS_REQUIRED', 'Simpan konfigurasi dan pengesahan risiko dahulu.', 409);
    }
    const unsupportedSymbols = settingsValidation.value.symbols
      .filter(symbol => !allowedDemoSymbols.includes(symbol));
    if (unsupportedSymbols.length && !(options.allowMt5Symbols && isLocalEa(pod))) {
      throw serviceError(
        'DEMO_SYMBOL_NOT_VALIDATED',
        `Fasa Demo execution ini hanya dibuka untuk ${allowedDemoSymbols.join(', ')}.`,
        409,
        { symbols: `Belum divalidasi: ${unsupportedSymbols.join(', ')}` }
      );
    }
    const connection = connectionState(pod);
    if (!connection.ready) {
      throw serviceError('POD_NOT_READY', connection.label, 409);
    }
    const issued = await issueCommand({
      userId, podId: pod.id, type: 'SYSTEM_ON',
      payload: {
        mode: pod.tradeMode,
        strategy: 'NORMAL_3M_SOP_V32',
        exitSchema: '32.3-EXIT-STEPLOCK',
        settings: settingsValidation.value
      }
    });
    await store.appendAudit(userId, 'SYSTEM_ON_REQUESTED', { commandId: issued.command.id });
    return state(userId);
  }

  async function stop(userId, reset = null) {
    const [pod, hostedAccount] = await Promise.all([
      store.getPodForUser(userId),
      activeHostedAccount(userId)
    ]);
    if(reset?.expectedPodTokenHash){const expected=await store.findPodByTokenHash(reset.expectedPodTokenHash);if(!expected||expected.userId!==userId||expected.id!==pod?.id)throw serviceError('ACCOUNT_BINDING_CHANGED','Pautan slot sudah berubah. Reset dibatalkan.',409);}
    if (typeof store.cancelPendingEntryCommands === 'function') {
      await store.cancelPendingEntryCommands(userId, 'SYSTEM_STOP_REQUESTED');
    }
    if (typeof store.cancelPendingHostedEntryCommands === 'function') {
      await store.cancelPendingHostedEntryCommands(userId, 'SYSTEM_STOP_REQUESTED');
    }
    if (hostedAccount) {
      const issued = await issueHostedCommand({
        userId, accountId: hostedAccount.id, type: 'SYSTEM_STOP',
        payload: { keepExitManagement: true, blockNewEntriesImmediately: true }
      });
      await store.setControl(userId, {
        desiredState: 'STOPPED', effectiveState: 'STOPPING',
        pendingCommandId: issued.command.id, lastError: null
      });
      await store.appendAudit(userId, 'HOSTED_SYSTEM_STOP_REQUESTED', { commandId: issued.command.id });
      return state(userId);
    }
    if (!pod) {
      await store.setControl(userId, {
        desiredState: 'STOPPED', effectiveState: 'STOPPED', pendingCommandId: null, lastError: null
      });
      await store.appendAudit(userId, 'SYSTEM_STOPPED', { reason: 'NO_POD' });
      return state(userId);
    }
    if(reset){
      if(!isLocalEa(pod))throw serviceError('MASTER_RESET_LOCAL_REQUIRED','Master Reset memerlukan EA + Connector tempatan.',409);
      if(reset.closeAllAccount!==true)throw serviceError('MASTER_RESET_CONFIRMATION_REQUIRED','Admin perlu sahkan penutupan semua posisi dan pending order akaun ini.',400);
      const profile=await store.getProfile(userId);
      if(profile)await store.saveSettings(userId,{...profile,manualExit:{enabled:false}});
    }
    const issued = await issueCommand({
      userId, podId: pod.id, type: 'SYSTEM_STOP',
      payload: { keepExitManagement: true, blockNewEntriesImmediately: true,
        ...(reset?{masterResetVersion:'MASTER_RESET_FORCE_V2',masterResetScope:'ALL_ACCOUNT',masterResetGeneration:reset.generation,...(reset.expectedPodTokenHash?{bindingEpochHash:reset.expectedPodTokenHash}:{})}:{} ) }
    });
    await store.setControl(userId, {
      desiredState: 'STOPPED', effectiveState: 'STOPPING',
      pendingCommandId: issued.command.id, lastError: null
    });
    await store.appendAudit(userId, 'SYSTEM_STOP_REQUESTED', {
      commandId: issued.command.id, keepExitManagement: true
    });
    return state(userId);
  }

  async function emergencyCloseAll(userId, input = {}, stepUpVerified = false) {
    if (!stepUpVerified) throw serviceError('STEP_UP_REQUIRED', 'Pengesahan password ZenCore diperlukan.', 401);
    if (String(input.confirmation || '').trim().toUpperCase() !== 'TUTUP SEMUA') {
      throw serviceError('CONFIRMATION_REQUIRED', 'Taip TUTUP SEMUA untuk mengesahkan tindakan kecemasan.', 400);
    }
    const [pod, hostedAccount] = await Promise.all([
      store.getPodForUser(userId),
      activeHostedAccount(userId)
    ]);
    if (!pod && !hostedAccount) throw serviceError('POD_NOT_READY', 'Execution host belum disediakan.', 409);
    if (typeof store.cancelPendingEntryCommands === 'function') {
      await store.cancelPendingEntryCommands(userId, 'EMERGENCY_CLOSE_REQUESTED');
    }
    const issued = hostedAccount
      ? await issueHostedCommand({
          userId, accountId: hostedAccount.id, type: 'EMERGENCY_CLOSE_ALL',
          payload: { scope: 'ALL_OPEN_POSITIONS', blockNewEntriesImmediately: true },
          ttlMs: 10 * 60 * 1000
        })
      : await issueCommand({
          userId, podId: pod.id, type: 'EMERGENCY_CLOSE_ALL',
          payload: { scope: 'ALL_OPEN_POSITIONS', blockNewEntriesImmediately: true },
          ttlMs: 10 * 60 * 1000
        });
    await store.setControl(userId, {
      desiredState: 'STOPPED', effectiveState: 'EMERGENCY_CLOSING',
      pendingCommandId: issued.command.id, lastError: null
    });
    await store.appendAudit(userId, 'EMERGENCY_CLOSE_REQUESTED', { commandId: issued.command.id });
    return state(userId);
  }

  async function provisionDemoPod(userId, label = 'ZenCore MT5 Secure Pod') {
    const rawToken = `zcpod_${crypto.randomBytes(32).toString('base64url')}`;
    const pod = await store.provisionPod({
      id: crypto.randomUUID(), userId,
      label: String(label || 'ZenCore MT5 Secure Pod').slice(0, 60),
      ownershipMode: 'INTERNAL_DEMO',
      tokenHash: tokenHash(rawToken)
    });
    await store.setControl(userId, {
      desiredState: 'STOPPED', effectiveState: 'STOPPED', pendingCommandId: null, lastError: null
    });
    await store.appendAudit(userId, 'SECURE_POD_PROVISIONED', { podId: pod.id, mode: 'DEMO' });
    return {
      pod: { id: pod.id, label: pod.label, ownershipMode: pod.ownershipMode },
      token: rawToken,
      commandSigningKey: commandSigningKeyForPod(pod.id)
    };
  }

  async function authenticatePod(rawToken) {
    if (!/^zcpod_[A-Za-z0-9_-]{40,}$/.test(String(rawToken || ''))) return null;
    return store.findPodByTokenHash(tokenHash(rawToken));
  }

  const directEntryPods=new Set();
  const solidSplitPods=new Map();
  const fixedTf1Pods=new Map();
  const btcAtrPods=new Map();
  const manualOrderPods=new Map();
  const manualCloseAllPods=new Map();
  const expandedEntryPods=new Set();
  const m3Pods=new Map();
  const btcChartPods=new Set();
  const dualPairPods=new Set();
  function pairAllowed(profile,podId,symbol){
    if(!['XAUUSD','BTCUSD'].includes(symbol))return !btcChartPods.has(podId);
    if(dualPairPods.has(podId))return profile?.symbols?.includes(symbol)===true;
    return symbol==='BTCUSD'
      ? btcChartPods.has(podId)&&profile?.symbols?.includes(symbol)
      : !btcChartPods.has(podId)&&profile?.symbols?.includes(symbol);
  }
  async function heartbeat(rawToken,input={}){
    const pod=await authenticatePod(rawToken);
    if(!pod)throw serviceError('INVALID_POD_TOKEN','Secure Pod tidak dibenarkan.',401);
    const previous=heartbeatChains.get(pod.id)||Promise.resolve();
    const task=previous.catch(()=>{}).then(()=>heartbeatUnlocked(rawToken,input));
    heartbeatChains.set(pod.id,task);
    try{return await task;}finally{if(heartbeatChains.get(pod.id)===task)heartbeatChains.delete(pod.id);}
  }
  async function heartbeatUnlocked(rawToken, input = {}) {
    const pod = await authenticatePod(rawToken);
    if (!pod) throw serviceError('INVALID_POD_TOKEN', 'Secure Pod tidak dibenarkan.', 401);
    const heartbeatValidation = Core.normaliseHeartbeat(input);
    if (!heartbeatValidation.ok) {
      throw serviceError('INVALID_HEARTBEAT', 'Heartbeat Secure Pod ditolak.', 400, heartbeatValidation.errors);
    }
    if (heartbeatValidation.value.tradeMode === 'REAL' &&
        (!isLocalEa(pod) || !['1.3.0-ea-local','1.4.0-ea-local'].includes(heartbeatValidation.value.connectorVersion))) {
      throw serviceError('REAL_EA_UPGRADE_REQUIRED', 'Akaun REAL memerlukan EA/Connector Windows terbaru.', 409);
    }
    if (pod.tradeMode && pod.tradeMode !== heartbeatValidation.value.tradeMode) {
      throw serviceError('ACCOUNT_MODE_CHANGED', 'Jenis akaun berubah. OFF dan pautkan semula akaun yang dipilih.', 409);
    }
    const seenAt = now();
    const updated = await store.updatePodHeartbeat(pod.id, heartbeatValidation.value, seenAt, pod.tokenHash);
    if (!updated) throw serviceError('ACCOUNT_BINDING_CHANGED', 'Akaun MT5 berubah. OFF dan pautkan semula.', 409);
    if(input.dualPairExecution===true)dualPairPods.add(pod.id);else dualPairPods.delete(pod.id);
    if(input.btcUsdChart===true)btcChartPods.add(pod.id);else btcChartPods.delete(pod.id);
    if(input.expandedEntryPolicy===true)expandedEntryPods.add(pod.id);else expandedEntryPods.delete(pod.id);
    if(input.manualMarketOrderVersion==='MANUAL_MARKET_ORDER_V2')manualOrderPods.set(pod.id,updated.accountFingerprint);
    else manualOrderPods.delete(pod.id);
    if (input.manualCloseAllVersion === 'ACCOUNT_POSITIONS_V1' && input.terminalConnected === true) {
      manualCloseAllPods.set(pod.id, { accountFingerprint: updated.accountFingerprint, tokenHash: pod.tokenHash });
    } else {
      manualCloseAllPods.delete(pod.id);
    }
    const fixedExitVersion=input.tf3FixedExitVersion===TF3_FIXED_LOCK?TF3_FIXED_LOCK:input.tf1FixedExitVersion;
    if(isFixedLock(fixedExitVersion))fixedTf1Pods.set(pod.id,{accountFingerprint:updated.accountFingerprint,version:fixedExitVersion});
    else fixedTf1Pods.delete(pod.id);
    if(input.btcAtrExitVersion===PineDirect.BTC_ATR_LOCK)btcAtrPods.set(pod.id,updated.accountFingerprint);
    else btcAtrPods.delete(pod.id);
    if(input.solidSplitVersion===PineDirect.SOLID_SPLIT)solidSplitPods.set(pod.id,updated.accountFingerprint);
    else solidSplitPods.delete(pod.id);
    if(input.m3SolidVersion==='NATIVE_SOLID_M3_V1')m3Pods.set(pod.id,updated.accountFingerprint);else m3Pods.delete(pod.id);
    if(input.directEntryPolicy===PineDirect.POLICY)directEntryPods.add(pod.id);else directEntryPods.delete(pod.id);
    const cycleBefore=(options.scalpingChoices||['1','3'].includes(options.scalpingTimeframe))&&isLocalEa(pod)?await store.listPositions(pod.userId):[];
    if (!await store.replacePositions(pod.userId, heartbeatValidation.value.positions, seenAt, {id:pod.id,tokenHash:pod.tokenHash})) throw serviceError('INVALID_POD_TOKEN','Pautan lama telah dibatalkan.',401);
    for(const mode of ['TF2_SCALPING','TF15_INTRA']){
      const newPositions=heartbeatValidation.value.positions.filter(p=>p.origin!=='MANUAL'&&(p.strategyMode||'TF2_SCALPING')===mode&&!cycleBefore.some(old=>old.ticket===p.ticket));
      if(input.terminalConnected===true&&newPositions.length&&(options.scalpingChoices||['1','3'].includes(options.scalpingTimeframe))&&isLocalEa(pod))await store.appendAudit(pod.userId,'MT5_POSITION_OBSERVED',{timeframe:mode==='TF15_INTRA'?'15':options.scalpingTimeframe||selectedScalpingTimeframe(await store.getProfile(pod.userId)),observedAt:seenAt,layers:newPositions.length,lifecycleState:'POSITION_OPEN'});
    }
    const profile=await store.getProfile(pod.userId);
    const accountAccessAllowed=!options.entryAccessAllowed||await options.entryAccessAllowed(pod.userId);
    const config=profile?.manualExit;
    if(config&&accountAccessAllowed&&supportsManualExit(updated,config)){
      const becameCompatible=!supportsManualExit(pod,config)&&(config.enabled||updated.manualExitEnabled);
      const needsRecovery=input.terminalConnected===true &&
        typeof input.manualExitEnabled==='boolean' && config.enabled!==updated.manualExitEnabled &&
        (!config.enabled||(updated.terminalTradeAllowed&&updated.accountTradeAllowed&&updated.expertTradeAllowed));
      try{
        if(becameCompatible){
          await requireNoMasterReset(pod.userId);
          await queueManualExit(pod.userId,updated,config);
        }else if(needsRecovery)await restoreManualExit(updated,config,seenAt);
      }catch(error){if(error.code!=='MASTER_RESET_PENDING')throw error;}
    }
    const fullSnapshot=Array.isArray(input.positions)&&input.positions.length===heartbeatValidation.value.positions.length&&input.positions.length<=50;
    if(accountAccessAllowed&&isLocalEa(updated)&&input.terminalConnected===true&&fullSnapshot&&input.positions.length<50&&typeof options.onConfirmedPositions==='function'){
      try{await options.onConfirmedPositions({userId:pod.userId,podId:pod.id,accountFingerprint:updated.accountFingerprint,positions:heartbeatValidation.value.positions,observedAt:seenAt});}
      catch(_){console.error('Position Telegram observation unavailable');}
    }
    if(input.terminalConnected===true&&fullSnapshot&&input.positions.length<50&&(options.scalpingChoices||['1','3'].includes(options.scalpingTimeframe))&&isLocalEa(pod))await entryCycleReset.observe(pod.userId,pod.id,cycleBefore,heartbeatValidation.value.positions,seenAt);
    const globalAutoEntryPaused = (await autoEntryPause()).paused;
    if(accountAccessAllowed&&input.reentryVersion===Reentry.VERSION&&input.fillRiskVersion===Reentry.FILL&&input.terminalConnected===true&&
      fullSnapshot&&connectionState(updated).ready&&profile?.desiredState==='ON'&&executionAllowed(pod.userId,updated)&&
      !globalAutoEntryPaused&&!entryPausedByEnvironment()){
      reentryCapability.set(pod.userId,{podId:pod.id,at:seenAt});
      const latest=await store.latestSetupForMode(pod.userId,'XAUUSD','TF2_SCALPING');
      reentryTracker.observe(pod.userId,updated,heartbeatValidation.value.positions,latest,seenAt);
    }else{reentryTracker.clear(pod.userId);reentryCapability.delete(pod.userId);}
    return {
      ok: true,
      podState: connectionState(updated),
      desiredState: !globalAutoEntryPaused&&accountAccessAllowed&&executionAllowed(pod.userId,pod)&&!entryPausedByEnvironment()?((await store.getProfile(pod.userId))?.desiredState||'STOPPED'):'STOPPED',
      globalAutoEntryPaused,
      entryBlockedReason: !accountAccessAllowed?'ACCOUNT_ACCESS_EXPIRED_OR_DISABLED':/^(1|true|yes|on)$/i.test(process.env.ZENCORE_ENTRY_SIGNALS_PAUSED||'')?'GLOBAL_ENTRY_PAUSED':executionAllowed(pod.userId,pod)?null:'EXECUTION_ROLLOUT_LOCKED',
      serverTime: seenAt
    };
  }

  async function queuedEntryIsCurrent(command, diagnostic = {}){
    if(command.type==='SYSTEM_ON'){
      const profile=await store.getProfile(command.userId);
      if(profile?.desiredState!=='ON'||profile.pendingCommandId!==command.id){diagnostic.reason='ON_COMMAND_SUPERSEDED';return false;}
    }
    if(command.payload?.bindingEpochHash){const expected=await store.findPodByTokenHash(command.payload.bindingEpochHash);if(!expected||expected.id!==command.podId||expected.userId!==command.userId){diagnostic.reason='ACCOUNT_BINDING_CHANGED';return false;}}
    if(['SYSTEM_ON','PLACE_SETUP'].includes(command.type)&&options.entryAccessAllowed&&!await options.entryAccessAllowed(command.userId)){diagnostic.accountAccess='ACCOUNT_EXPIRED_OR_DISABLED';return false;}
    if (['SYSTEM_ON','PLACE_SETUP'].includes(command.type)) {
      const pause = await autoEntryPause();
      if (pause.paused || entryPausedByEnvironment()) { diagnostic.reason='GLOBAL_ENTRY_PAUSED'; return false; }
      const signalAt=command.payload?.analysisSnapshot?.entryAuthorizedAt??command.payload?.analysisSnapshot?.signalObservedAt??command.createdAt;
      if (pause.changedAt && (command.createdAt<=pause.changedAt || signalAt<=pause.changedAt)) {
        diagnostic.reason='ENTRY_BEFORE_GLOBAL_RESUME'; return false;
      }
    }
    if(['SYSTEM_ON','PLACE_SETUP'].includes(command.type)&&!executionAllowed(command.userId,await store.getPodForUser(command.userId)))return false;
    if(command.type==='MANAGE_POSITION'&&command.payload?.analysisSnapshot?.entryAnchor==='PINE_SETUP_PLAN_V1'){
      const p=command.payload,s=p.analysisSnapshot,positions=await store.listPositions(command.userId);
      const plan=require('./pine-position-plan'),active=await plan.resolve(store,command.userId,command.podId,positions,p.symbol,p.strategyMode);
      if(positions.some(x=>x.symbol===p.symbol&&x.strategyMode===p.strategyMode&&x.fillRiskVersion==='MT5_FILL_PLAN_V1')&&
        (p.actions||[]).some(a=>a.type!=='CLOSE_PERCENT'||a.reason==='EXIT_SL'))return false;
      const confirmedClose=s.confirmedChartClose===true&&p.actions?.length===1&&
        p.actions[0].type==='CLOSE_PERCENT'&&p.actions[0].percent===100&&p.actions[0].reason==='EXIT_ALL';
      const sourceAge=now()-s.sourceReceivedAt;
      const current=!!active&&active.id===s.entryCommandId&&active.payload.analysisSnapshot.setupKey===s.setupKey&&
        active.payload.analysisSnapshot.analysisSopVersion===s.analysisSopVersion;
      if(!current)diagnostic.reason='EXIT_SETUP_NO_LONGER_ACTIVE';
      else if(!Number.isFinite(sourceAge)||sourceAge< -5000||(!confirmedClose&&sourceAge>30000))diagnostic.reason='EXIT_SOURCE_EXPIRED';
      return current&&!diagnostic.reason;
    }
    if(command.type==='MANAGE_POSITION'&&typeof store.latestSetupForMode==='function'){
      const p=command.payload||{},latest=await store.latestSetupForMode(command.userId,p.symbol,p.strategyMode||'TF2_SCALPING');
      const latestSnap=latest?.payload?.analysisSnapshot;
      if(['NORMAL_20261001_TF2_RIBBON_V1','NORMAL_20261001_TF1_RIBBON_V1','NORMAL_20261001_TF3_RIBBON_V1','NORMAL_20261001_TF15_RIBBON_V1'].includes(latestSnap?.analysisSopVersion)||['NORMAL_20261001_TF2_RIBBON_V1','NORMAL_20261001_TF1_RIBBON_V1','NORMAL_20261001_TF3_RIBBON_V1','NORMAL_20261001_TF15_RIBBON_V1'].includes(p.analysisSnapshot?.analysisSopVersion)){
        if(latestSnap?.analysisSopVersion!==p.analysisSnapshot?.analysisSopVersion||latestSnap?.setupKey!==p.analysisSnapshot?.setupKey)return false;
      }
      const anchor=latestSnap?.entryAnchor;
      if(['LIVE_SIGNAL_PRICE_V1','FILL_PRICE_ATR_V1'].includes(anchor))return p.analysisSnapshot?.entryAnchor===anchor&&p.analysisSnapshot.entryCommandId===latest.id;
    }
    if(command.type==='MANUAL_EXIT_CONFIG'){
      const current=(await store.getProfile(command.userId))?.manualExit||{enabled:false},queued=command.payload?.manualExit||{};
      if(queued.enabled && !supportsManualExit(await store.getPodForUser(command.userId),queued))return false;
      return sameManualExit(current,queued);
    }
    if(command.type==='MANUAL_EXIT_ACTION'){
      const [manualPod,profile]=await Promise.all([store.getPodForUser(command.userId),store.getProfile(command.userId)]);
      if(['MANUAL_STEPLOCK_V4','MANUAL_PAIR_STEPLOCK_V5'].includes(manualPod?.manualExitVersion)||profile?.manualExit?.enabled!==true||!supportsManualExit(manualPod,profile.manualExit))return false;
      const p=command.payload||{},positions=await store.listPositions(command.userId);
      if(now()-p.sourceAt>30000||p.sourceAt>now()+5000||!positions.some(x=>x.origin==='MANUAL'&&x.ticket===p.ticket&&x.positionId===p.positionId&&x.side===p.side))return false;
      if(typeof options.getLatestMarket==='function'){
        const m=options.getLatestMarket('XAUUSD','1');
        if(!m||m.strategyNormal?.side!==p.side||now()-Number(m.signalObservedAt||m.receivedAt)>30000)return false;
        const allowed=Core.buildManagementCommand(m)?.payload.actions||[];
        return p.actions.every(a=>allowed.some(b=>a.reason===b.reason&&a.percent===b.percent))&&(!p.actions.some(a=>a.reason==='EXIT_REMAINING')||m.positionManagement?.oppositeYellow===true);
      }
      return true;
    }
    if(command.type==='MANUAL_CLOSE_ALL'){
      const pod=await store.getPodForUser(command.userId);
      if (pod?.id !== command.podId || pod?.accountFingerprint !== command.payload.accountFingerprint ||
          manualCloseAllState(pod).binding !== command.payload.binding) {
        diagnostic.reason = 'MT5_CLOSE_ALL_NOT_READY';
        return false;
      }
      return true;
    }
    if(command.type==='MANUAL_MARKET_ORDER'){
      const pod=await store.getPodForUser(command.userId);
      return pod?.id===command.podId && pod.accountFingerprint===command.payload.accountFingerprint &&
        await manualOrderAllowed(command.userId,pod);
    }
    if(command.type!=='PLACE_SETUP')return true;
    if((options.nativeM3||options.scalpingChoices)&&command.payload?.analysisSnapshot?.executionTimeframe==='3'&&!PineDirect.isCommand(command))return false;
    if(['1','3'].includes(options.scalpingTimeframe)&&command.payload?.strategyMode!=='TF15_INTRA'&&(command.payload?.analysisSnapshot?.executionTimeframe!==options.scalpingTimeframe||options.scalpingTimeframe==='1'&&command.payload?.analysisSnapshot?.analysisSopVersion!=='NORMAL_20261001_TF1_RIBBON_V1'))return false;
    const profile=await store.getProfile(command.userId);
    if(!entryTimeframeAllowed(profile,command.payload?.analysisSnapshot?.executionTimeframe))return false;
    if (profile?.entryExitStrategy === 'LOW_RISK' || command.payload?.analysisSnapshot?.cashLayerPolicy) {
      diagnostic.reason = 'ENTRY_STRATEGY_RETIRED'; return false;
    }
    const entryWindow = Core.tradingWindow(profile?.tradingSchedule, now());
    if (!entryWindow.allowed) { diagnostic.reason = entryWindow.reason; return false; }
    if (entryWindow.validUntil !== null &&
        Core.tradingWindow(profile?.tradingSchedule, command.createdAt).validUntil !== entryWindow.validUntil) {
      diagnostic.reason = 'ENTRY_SESSION_CHANGED'; return false;
    }
    const mode=command.payload?.strategyMode||'TF2_SCALPING';
    if((command.payload?.analysisSnapshot?.exitLockVersion===PineDirect.BTC_ATR_LOCK||isFixedLock(command.payload?.analysisSnapshot?.exitLockVersion)||command.payload?.analysisSnapshot?.executionTimeframe==='3'&&PineDirect.isCommand(command)) &&
       !supportsSetupExit(await store.getPodForUser(command.userId),command.payload)){
      diagnostic.reason=command.payload?.analysisSnapshot?.exitLockVersion===PineDirect.BTC_ATR_LOCK?'EA_BTC_ATR_EXIT_UPGRADE_REQUIRED':'EA_TF1_FIXED_EXIT_UPGRADE_REQUIRED';return false;
    }
    // A queued signal may outlive a heartbeat that reports a fill. Recheck at
    // delivery as well as dispatch; every layer of this TF must be closed.
    const split=command.payload?.analysisSnapshot?.solidSplit;
    if(split && (!solidSplitPods.has(command.podId)||solidSplitPods.get(command.podId)!==command.payload.accountFingerprint))return false;
    const deliveryPositions=await store.listPositions(command.userId);
    if((!split||split.phase==='EARLY')&&!Core.permitsPositionEntry({symbol:command.payload?.symbol,
      timeframe:command.payload?.analysisSnapshot?.executionTimeframe||(mode==='TF15_INTRA'?'15':'1'),
      strategyNormal:{sop:{entryPolicyVersion:command.payload?.analysisSnapshot?.entryPolicyVersion}}},deliveryPositions)){
      Object.assign(diagnostic,{ok:false,reason:'POSITION_STILL_OPEN'});return false;
    }
    const v71=require('./entry-v71-guard'),v71Snapshot=command.payload?.analysisSnapshot;
    if(v71.enabled()&&v71.targeted({symbol:command.payload?.symbol,timeframe:v71Snapshot?.executionTimeframe})&&v71Snapshot?.confirmedEntryPolicy!==v71.policyFor({timeframe:v71Snapshot?.executionTimeframe})){Object.assign(diagnostic,{ok:false,reason:'WAIT_V71_CONFIRMED_ENTRY'});return false;}
    if(PineDirect.isCommand(command))return pairAllowed(profile,command.podId,command.payload.symbol)&&((command.payload.symbol==='XAUUSD'&&command.payload.layers<=10)||expandedEntryPods.has(command.podId))&&directEntryPods.has(command.podId)&&profile?.desiredState==='ON'&&Core.effectiveSettings({...profile,strategyMode:mode},command.payload.symbol).enabled;
    if(profile?.modeSettings?.[mode]?.gold?.enabled===false)return false;
    if(typeof options.getLatestMarket!=='function')return command.payload?.reentry?false:true;
    const p=command.payload||{},snap=p.analysisSnapshot||{},tf=snap.analysisSopVersion==='NORMAL_20261001_TF3_RIBBON_V1'?'3':p.strategyMode==='TF15_INTRA'?'15':'1';
    const m=options.getLatestMarket(p.symbol,tf),n=m?.strategyNormal;
    if(p.reentry?.version===Reentry.VERSION){
      const pod=await store.getPodForUser(command.userId),cap=reentryCapability.get(command.userId);
      const positions=await store.listPositions(command.userId);
      return profile?.desiredState==='ON'&&pod?.id===command.podId&&connectionState(pod).ready&&
        cap?.podId===pod.id&&now()-cap.at<=15000&&Reentry.qualifies(m,p.side,now())&&
        m.signalObservedAt>=p.reentry.closedAt&&
        !positions.some(x=>x.origin!=='MANUAL'&&x.symbol===p.symbol&&(x.strategyMode||'TF2_SCALPING')===p.strategyMode);
    }
    const cycle=await entryCycleReset.check(command.userId,command.podId,m);
    if(!cycle.allowed){Object.assign(diagnostic,{ok:false,reason:cycle.reason});return false;}
    const delivery = require('./entry-delivery-check').checkEntryDelivery(command, m, now());
    Object.assign(diagnostic, delivery);
    return delivery.ok;
  }
  const entryDeliverySeen=new Set();
  async function manualOrder(userId, input) {
    const { symbol, side, lot, requestId, accountMask } = input || {};
    if (!['XAUUSD','BTCUSD'].includes(symbol) || !['BUY','SELL'].includes(side) ||
        !Number.isFinite(lot) || lot < 0.01 || lot > 1 || Math.abs(lot * 100 - Math.round(lot * 100)) > 1e-8 ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId || '')) {
      throw serviceError('MANUAL_ORDER_INVALID','Semak pair, arah, lot (0.01–1.00).');
    }
    const pod = await store.getPodForUser(userId);
    const [allowed, profile] = await Promise.all([manualOrderAllowed(userId,pod),store.getProfile(userId)]);
    if (!allowed || pod.accountMask !== accountMask) {
      throw serviceError('MT5_NOT_READY','Sambungan atau akaun MT5 berubah. Semak dashboard.',409);
    }
    const slDistance = symbol === 'XAUUSD' ? Core.validateSettings({manualExit:profile?.manualExit}).value.manualExit.sl : null;
    const issued = await issueCommand({userId,podId:pod.id,type:'MANUAL_MARKET_ORDER',
      payload:{symbol,side,lot,slMode:symbol==='XAUUSD'?'AUTO_TRADE_DISTANCE':'MANUAL_BTC_ATR8_M2',slDistance,accountFingerprint:pod.accountFingerprint},
      dedupeKey:'MANUAL_MARKET_ORDER:'+requestId,ttlMs:15000});
    return {ok:true,commandId:issued.command.id};
  }

  function supportsSetupExit(pod, payload) {
    if(payload.analysisSnapshot?.executionTimeframe==='3' && PineDirect.isCommand({type:'PLACE_SETUP',payload}) && (!pod?.accountFingerprint||m3Pods.get(pod.id)!==pod.accountFingerprint))return false;
    const requested=payload.analysisSnapshot?.exitLockVersion;
    if(requested===PineDirect.BTC_ATR_LOCK)return !!pod?.accountFingerprint&&btcAtrPods.get(pod.id)===pod.accountFingerprint;
    if(!isFixedLock(requested))return true;
    const capability=fixedTf1Pods.get(pod?.id);
    return !!pod?.accountFingerprint && capability?.accountFingerprint===pod.accountFingerprint &&
      supportsFixedLock(capability.version,requested);
  }

  function supportsManualOrder(pod) {
    return isLocalEa(pod) && !!pod.accountFingerprint && manualOrderPods.get(pod.id)===pod.accountFingerprint;
  }

  function manualOrderConnectionReady(userId,pod) {
    return supportsManualOrder(pod) && executionAllowed(userId,pod) && connectionState(pod).ready &&
      !/^(1|true|yes|on)$/i.test(process.env.ZENCORE_ENTRY_SIGNALS_PAUSED||'');
  }

  async function manualOrderAllowed(userId,pod) {
    return manualOrderConnectionReady(userId,pod) &&
      (!options.entryAccessAllowed || await options.entryAccessAllowed(userId));
  }

  function manualCloseAllState(pod) {
    if (!isLocalEa(pod) || !pod.accountFingerprint) {
      return { binding: null, reason: 'Pautkan akaun MT5 melalui Auto Trade untuk guna Close All.' };
    }
    if (!pod.lastSeenAt || now() - pod.lastSeenAt > 30_000) {
      return { binding: null, reason: 'MT5 atau Connector terputus. Sambungkan semula untuk guna Close All.' };
    }
    if (!pod.terminalTradeAllowed || !pod.accountTradeAllowed || !pod.expertTradeAllowed) {
      return { binding: null, reason: 'Semak Algo Trading dan kebenaran EA pada akaun MT5 untuk guna Close All.' };
    }
    const binding = manualCloseAllPods.get(pod.id);
    if (binding?.accountFingerprint !== pod.accountFingerprint || !binding.tokenHash) {
      return { binding: null, reason: 'Sambungan MT5 belum mengesahkan sokongan Close All. Semak versi EA dan Connector.' };
    }
    // Closing positions uses the linked MT5 account's permissions, independently of entry rollout.
    return {
      binding: crypto.createHash('sha256').update(`${pod.id}:${binding.tokenHash}:${pod.accountFingerprint}`).digest('hex'),
      reason: null
    };
  }

  async function manualCloseAll(userId, input = {}) {
    const { requestId, binding } = input;
    if (input.confirmation !== 'CLOSE_ALL' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId || '')) {
      throw serviceError('CONFIRMATION_REQUIRED','Sahkan CLOSE ALL untuk menghantar arahan.');
    }
    const pod = await store.getPodForUser(userId);
    const { binding: current, reason } = manualCloseAllState(pod);
    if (!current || binding !== current) {
      throw serviceError('MT5_NOT_READY',reason || 'Pautan akaun MT5 berubah. Semak dashboard.',409);
    }
    const issued = await issueCommand({userId,podId:pod.id,type:'MANUAL_CLOSE_ALL',
      payload:{scope:'ALL_OPEN_POSITIONS',accountFingerprint:pod.accountFingerprint,binding:current},
      dedupeKey:'MANUAL_CLOSE_ALL:'+requestId,ttlMs:15000});
    return {ok:true,commandId:issued.command.id};
  }

  async function manualOrderStatus(userId,id,after) {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id || '')) throw serviceError('INVALID_ID','ID arahan tidak sah.');
    async function read() {
      const pod = await store.getPodForUser(userId);
      const command = pod && await store.getControlCommand(userId,pod.id,id);
      if(!['MANUAL_MARKET_ORDER','MANUAL_CLOSE_ALL'].includes(command?.type))throw serviceError('ORDER_NOT_FOUND','Arahan tidak ditemui. Semak MT5 sebelum cuba lagi.',404);
      return {ok:true,status:command.status,code:command.result?.code||null};
    }
    const status=await read();
    if(!['PENDING','DELIVERED'].includes(after)||status.status!==after)return status;
    const waiter=prepareWait(manualStatusWaiters,id,1200);
    if(!waiter)return status;
    try {
      // An acknowledgement may arrive between the first read and subscription.
      const current=await read();
      if(current.status!==after)return current;
      await waiter.ready;
      return await read();
    } finally {waiter.close();}
  }

  async function nextCommand(rawToken, waitMs = 0) {
    const pod = await authenticatePod(rawToken);
    if (!pod) throw serviceError('INVALID_POD_TOKEN', 'Secure Pod tidak dibenarkan.', 401);
    const waiter = prepareWait(commandWaiters, pod.id, Math.min(waitMs, 1500));
    let command;
    try {
      command = await store.nextCommandForPod(pod.id, now());
      if (!command && waiter && await waiter.ready) {
        const current = await authenticatePod(rawToken);
        if (!current || current.id !== pod.id) throw serviceError('INVALID_POD_TOKEN', 'Secure Pod tidak dibenarkan.', 401);
        command = await store.nextCommandForPod(pod.id, now());
      }
    } finally {
      waiter?.close();
    }
    if (!command) return { ok: true, command: null, serverTime: now() };
    const deliveryDiagnostic = {};
    if(!await queuedEntryIsCurrent(command, deliveryDiagnostic)){
      const reason = deliveryDiagnostic.reason || 'ENTRY_POLICY_CHANGED';
      const code = command.type === 'MANUAL_CLOSE_ALL' ? 'MT5_CLOSE_ALL_NOT_READY' : 'ENTRY_CONFIRMATION_CHANGED';
      await store.ackCommand(pod.id,command.id,'REJECTED',{code,message:reason});
      wakeManualStatus(command);
      if(command.type==='SYSTEM_ON')await settleSystemOn(pod,command,'REJECTED',{code:reason});
      await store.appendAudit(pod.userId,'ENTRY_REVOKED',{symbol:command.payload?.symbol,code,reason,...deliveryDiagnostic});
      console.warn('ZenCore entry delivery revoked:', JSON.stringify({commandId:command.id,symbol:command.payload?.symbol,reason,...deliveryDiagnostic}));
      return {ok:true,command:null,serverTime:now()};
    }
    wakeManualStatus(command);
    if(command.type==='PLACE_SETUP'&&!entryDeliverySeen.has(command.id)){
      if(entryDeliverySeen.size>=1000)entryDeliverySeen.clear();entryDeliverySeen.add(command.id);
      await store.appendAudit(pod.userId,'ENTRY_DELIVERED',{commandId:command.id,timeframe:command.payload?.analysisSnapshot?.executionTimeframe,deliveredAt:now(),queueToDeliveryMs:Math.max(0,now()-command.createdAt),lifecycleState:'ORDER_SENT_TO_CONNECTOR'});
    }
    return {
      ok: true,
      command: {
        id: command.id,
        type: command.type,
        payload: command.payload,
        createdAt: command.createdAt,
        expiresAt: command.expiresAt,
        signature: command.signature,
        signedEnvelope: command.signedEnvelope
      },
      serverTime: now()
    };
  }

  function settleSystemOn(pod,command,status,result) {
    const executed=status==='EXECUTED';
    return store.setControl(pod.userId,{
      desiredState:executed?'ON':'STOPPED',effectiveState:executed?'ON':'ERROR',pendingCommandId:null,
      lastError:executed?null:status==='EXPIRED'?'EA belum mengesahkan arahan ON sebelum tamat. Tekan ON SISTEM untuk cuba semula.':
        result?.message||result?.code||'EA tidak mengesahkan arahan ON.'
    },{id:pod.id,tokenHash:pod.tokenHash,pendingCommandId:command.id});
  }

  async function acknowledgeCommand(rawToken, commandId, input = {}) {
    const pod = await authenticatePod(rawToken);
    if (!pod) throw serviceError('INVALID_POD_TOKEN', 'Secure Pod tidak dibenarkan.', 401);
    if (Core.containsForbiddenCredentialKey(input)) {
      throw serviceError('CREDENTIAL_REJECTED', 'Credential broker tidak dibenarkan dalam acknowledgement.', 400);
    }
    const status = String(input.status || '').toUpperCase();
    if (!['EXECUTED', 'FAILED', 'REJECTED'].includes(status)) {
      throw serviceError('INVALID_ACK', 'Status acknowledgement tidak sah.', 400);
    }
    const result = {
      code: String(input.code || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40),
      message: String(input.message || '').slice(0, 180),
      brokerOrderId: String(input.brokerOrderId || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 50)
    };
    const command = await store.ackCommand(pod.id, String(commandId || ''), status, result);
    if (!command) throw serviceError('COMMAND_NOT_FOUND', 'Arahan tidak dijumpai atau sudah diproses.', 404);

    wakeManualStatus(command);

    // Connection readiness does not imply that the EA is armed.
    if (command.type === 'PLACE_SETUP' && status !== 'EXECUTED' && result.code === 'ENTRY_STOPPED') {
      await store.setControl(pod.userId, {
        desiredState: 'STOPPED', effectiveState: 'ERROR', pendingCommandId: null,
        lastError: 'EA entry STOPPED. Aktifkan ON SISTEM semula untuk pengesahan EA.'
      }, {id:pod.id,tokenHash:pod.tokenHash});
      if (typeof store.cancelPendingEntryCommands === 'function') {
        await store.cancelPendingEntryCommands(pod.userId, 'EA_ENTRY_STOPPED');
      }
    }

    if (command.type === 'SYSTEM_ON') {
      await settleSystemOn(pod,command,status,result);
    } else if (command.type === 'SYSTEM_STOP' || command.type === 'EMERGENCY_CLOSE_ALL') {
      await store.setControl(pod.userId, status === 'EXECUTED' ? {
        desiredState: 'STOPPED', effectiveState: 'STOPPED', pendingCommandId: null, lastError: null
      } : {
        desiredState: 'STOPPED', effectiveState: 'ERROR', pendingCommandId: null,
        lastError: result.message || 'Secure Pod gagal melaksanakan arahan.'
      }, {id:pod.id,tokenHash:pod.tokenHash});
    }
    await store.appendAudit(pod.userId, 'COMMAND_ACKNOWLEDGED', {
      commandId: command.id, commandType: command.type, status, code: result.code, message: result.message,
      symbol:command.payload?.symbol,timeframe:command.payload?.analysisSnapshot?.executionTimeframe,
      ...(command.type==='MANUAL_MARKET_ORDER'?{
        commandQueuedAt:command.createdAt,commandDeliveredAt:command.deliveredAt,
        mt5AcknowledgedAt:now(),queueToAckMs:Math.max(0,now()-command.createdAt)
      }:{}),
      ...(command.type==='PLACE_SETUP'?{lifecycleState:status==='EXECUTED'?'MT5_ACKNOWLEDGED':'EA_REJECTED',
        sopCompletedAt:command.payload?.analysisSnapshot?.qualifiedAt||command.payload?.analysisSnapshot?.confirmationEvidence?.qualifiedAt,
        commandQueuedAt:command.createdAt,commandDeliveredAt:command.deliveredAt,
        mt5AcknowledgedAt:now(),queueToAckMs:Math.max(0,now()-command.createdAt)}:{})
    });
    return { ok: true, commandId: command.id, status };
  }


  async function nextHostedCommand(workerIdentity, input = {}) {
    if (!allowDemoExecution) {
      throw serviceError('EXECUTION_ROLLOUT_LOCKED', 'Execution DEMO masih dikunci.', 409);
    }
    const accountId = String(input.accountId || '');
    const leaseId = String(input.leaseId || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId) ||
        !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(leaseId)) {
      throw serviceError('INVALID_HOSTED_COMMAND_REQUEST', 'Hosted account atau lease ID tidak sah.', 400);
    }
    const userId = await store.validateHostedLease(accountId, workerIdentity, leaseId, now());
    if (!userId) throw serviceError('HOSTED_LEASE_NOT_FOUND', 'Hosted worker lease tidak dijumpai.', 404);
    await requireHostedTransport(userId);
    const command = await store.nextHostedCommand(accountId, now());
    if (!command) return { ok: true, command: null, serverTime: now() };
    if(!await queuedEntryIsCurrent(command)){
      await store.ackHostedCommand(accountId,command.id,'REJECTED',{code:'ENTRY_CONFIRMATION_CHANGED'});
      return {ok:true,command:null,serverTime:now()};
    }
    return {
      ok: true,
      command: {
        id: command.id, type: command.type, payload: command.payload,
        createdAt: command.createdAt, expiresAt: command.expiresAt
      },
      serverTime: now()
    };
  }

  async function acknowledgeHostedCommand(workerIdentity, commandId, input = {}) {
    if (!allowDemoExecution) {
      throw serviceError('EXECUTION_ROLLOUT_LOCKED', 'Execution DEMO masih dikunci.', 409);
    }
    const {
      accountId: _accountId,
      leaseId: _leaseId,
      requestId: _requestId,
      requestTimestamp: _requestTimestamp,
      ...ackOnly
    } = input;
    if (Core.containsForbiddenCredentialKey(ackOnly)) {
      throw serviceError('CREDENTIAL_REJECTED', 'Credential broker tidak dibenarkan dalam acknowledgement.', 400);
    }
    const accountId = String(input.accountId || '');
    const leaseId = String(input.leaseId || '');
    const userId = await store.validateHostedLease(accountId, workerIdentity, leaseId, now());
    if (!userId) throw serviceError('HOSTED_LEASE_NOT_FOUND', 'Hosted worker lease tidak dijumpai.', 404);
    await requireHostedTransport(userId);
    const status = String(input.status || '').toUpperCase();
    if (!['EXECUTED','FAILED','REJECTED'].includes(status)) {
      throw serviceError('INVALID_ACK', 'Status acknowledgement tidak sah.', 400);
    }
    const result = {
      code: String(input.code || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40),
      message: String(input.message || '').slice(0, 180),
      brokerOrderId: String(input.brokerOrderId || '').replace(/[^A-Za-z0-9._,-]/g, '').slice(0, 180)
    };
    const command = await store.ackHostedCommand(accountId, String(commandId || ''), status, result);
    if (!command) throw serviceError('COMMAND_NOT_FOUND', 'Arahan tidak dijumpai atau sudah diproses.', 404);
    if (command.type === 'SYSTEM_ON') {
      await store.setControl(userId, status === 'EXECUTED' ? {
        desiredState: 'ON', effectiveState: 'ON', pendingCommandId: null, lastError: null
      } : {
        desiredState: 'STOPPED', effectiveState: 'ERROR', pendingCommandId: null,
        lastError: result.message || 'Hosted worker menolak arahan ON.'
      });
    } else if (command.type === 'SYSTEM_STOP' || command.type === 'EMERGENCY_CLOSE_ALL') {
      await store.setControl(userId, status === 'EXECUTED' ? {
        desiredState: 'STOPPED', effectiveState: 'STOPPED', pendingCommandId: null, lastError: null
      } : {
        desiredState: 'STOPPED', effectiveState: 'ERROR', pendingCommandId: null,
        lastError: result.message || 'Hosted worker gagal melaksanakan arahan.'
      });
    }
    await store.appendAudit(userId, 'HOSTED_COMMAND_ACKNOWLEDGED', {
      commandId: command.id, commandType: command.type, status, code: result.code
    });
    return { ok: true, commandId: command.id, status };
  }

  const entryBlockSeen=new Map();
  async function reportEntryBlock(profile,market,reason,extra={}){
    // A dashboard/hold update is not an attempted order. Keep connection health
    // visible in diagnostics without writing a new rejection every minute.
    if(market?.feedUpdateVersion==='SPLIT_CHANNEL_BOOTSTRAP_V2' &&
       (market.feedChannel!=='EXECUTION'||market.entryEvent!==true))return;
    if(market?.entryEvent!==true&&!market?.strategyNormal?.solid&&market?.strategyNormal?.lifecycleState!=='EVENT_EXPIRED')return;
    const k=[profile.userId,market.timeframe,market.setupKey,market.entryAuthorizedAt,reason].join('|'),at=now();
    if(at-(entryBlockSeen.get(k)||0)<60000)return;
    if(entryBlockSeen.size>=1000)entryBlockSeen.clear();
    entryBlockSeen.set(k,at);
    await store.appendAudit(profile.userId,'ENTRY_BLOCKED',{symbol:market.symbol,timeframe:String(market.timeframe),setupKey:market.setupKey,entryEvent:market.entryEvent===true,entryAuthorizedAt:market.entryAuthorizedAt||null,reason,lifecycleState:market.strategyNormal?.lifecycleState||null,analysisReason:market.strategyNormal?.reason||null,...extra});
  }
  async function dispatchMarkets(markets = [], isCurrent = () => true) {
    const pause = await autoEntryPause();
    const entriesPaused = pause.paused || entryPausedByEnvironment();
    const profiles = !entriesPaused && (allowDemoExecution || allowLocalEaExecution || allowLocalEaDemoExecution || localEaExecutionUserIds.size || localEaDemoExecutionUserIds.size) ? await store.listOnProfiles() : [];
    let queued = 0;
    const entryDispatchErrors = await require('./profile-dispatch-pool').dispatchProfiles(profiles, async candidate => {
      // Keep each account sequential; independent accounts share four workers.
      for (const profile of [candidate]) {
      if(options.entryAccessAllowed&&!await options.entryAccessAllowed(profile.userId)){for(const m of markets)await reportEntryBlock(profile,m,'ACCOUNT_ACCESS_EXPIRED_OR_DISABLED');continue;}
      if (profile.entryExitStrategy === 'LOW_RISK') {
        for(const m of markets)await reportEntryBlock(profile,m,'ENTRY_STRATEGY_RETIRED');
        continue;
      }
      const entryWindow=Core.tradingWindow(profile.tradingSchedule,now());
      if (!entryWindow.allowed){for(const m of markets)await reportEntryBlock(profile,m,entryWindow.reason);continue;}
      const [pod, positions, hostedAccount] = await Promise.all([
        store.getPodForUser(profile.userId),
        store.listPositions(profile.userId),
        activeHostedAccount(profile.userId)
      ]);
      if (!executionAllowed(profile.userId, pod)){for(const m of markets)await reportEntryBlock(profile,m,'EXECUTION_ROLLOUT_LOCKED');continue;}
      const hostedConnection = hostedAccount ? hostedConnectionState(hostedAccount) : null;
      if (typeof options.onDispatchDiagnostic === 'function' &&
          now() - (dispatchDiagnosticAt.get(profile.userId) || 0) >= 60_000) {
        dispatchDiagnosticAt.set(profile.userId, now());
        const connection = hostedConnection || connectionState(pod);
        const specs = hostedAccount ? hostedAccount.symbolSpecs : pod?.symbolSpecs;
        const report = {
          connection: connection.state,
          diagnosticProfile:crypto.createHash('sha256').update(profile.userId).digest('hex').slice(0,12),
          enabledSymbols: profile.symbols,
          brokerSymbols: Object.keys(specs || {}),
          pairs: [...new Set([...allowedDemoSymbols,...profile.symbols])].flatMap(symbol => {
            const scoped = markets.filter(item => Core.normaliseSymbol(item?.symbol) === symbol&&(!options.scalpingTimeframe||[options.scalpingTimeframe,'15'].includes(String(item.timeframe))));
            return (scoped.length ? scoped : [null]).map(market => {
            const normal = market?.strategyNormal || {}, sop = normal.sop || {};
            return {
              symbol,
              timeframe: market?.timeframe || null,
              freshness: market?.receivedAt&&market?.signalObservedAt&&now()-market.receivedAt<=require('./entry-data-age').maximumAge(market)&&now()-market.signalObservedAt<=require('./entry-data-age').maximumAge(market)&&market.signalObservedAt<=now()+5000?'LIVE':market?.receivedAt?'STALE':'OFFLINE',
              ageSeconds: market?.receivedAt ? Math.round((now() - market.receivedAt) / 1000) : null,
              state: market?.strategyNormal?.state || 'WAIT',
              side: market?.strategyNormal?.side || 'WAIT',
              observedAgeSeconds: market?.signalObservedAt ? Math.round((now() - market.signalObservedAt) / 1000) : null,
              feedVersion: market?.feedVersion || null,
              entryPolicyVersion:sop.entryPolicyVersion||null,scriptRevision:market?.setupMeta?.scriptRevision||null,entryDeliveryVersion:market?.entryDeliveryVersion||null,
              entrySetupChecks:market?require('./entry-setup-diagnostic').inspect(market,profile,now()).checks:null,
              feedChannel: market?.feedChannel || null,
              entryQuality: market?.setupMeta?.entryQuality ? {
                score: Number.isInteger(market.setupMeta.entryQuality.score) ? market.setupMeta.entryQuality.score : null,
                minimum: Number.isInteger(market.setupMeta.entryQuality.minimum) ? market.setupMeta.entryQuality.minimum : null,
                passed: market.setupMeta.entryQuality.passed === true
              } : null,
              setupSolid: normal.solid === true,
              solidStateReason: market?.setupMeta?.solidStateReason || null,
              triggerAt: sop.triggerAt ?? null, qualifiedAt: sop.qualifiedAt ?? null,
              sourceSetupAt:sop.sourceSetupAt??null,cycleKind:sop.cycleKind||null,
              movementPass: sop.movement ?? null, ribbonPass: sop.ribbon ?? null,
              entryEvent:market?.entryEvent===true,
              entryAuthorizedAt:market?.entryAuthorizedAt??null,
              failedGates: (Array.isArray(sop.gates) ? sop.gates : []).filter(g => g.pass !== true).map(g => ({key:g.key,detail:g.detail || null})),
              sopGreen: sop.sopGreen ?? null,
              forecast: sop.forecast || null,
              marketPower: sop.marketPower ?? null,
              hemaOwn: sop['hema'+String(market?.timeframe)]?.mode || null,
              hemaHigher: String(market?.timeframe)==='15'?sop.hema30?.mode||null:null,
              executionAuthority: String(market?.timeframe)==='1'?'EXECUTION_CHANNEL_ONLY':'CURRENT_POLICY',
              lifecycleState:normal.lifecycleState||null,
              analysisReason:normal.reason||null,
              pullback: sop.pullback?.state || null,
              enabled: profile.symbols.includes(symbol),
              analysisEligible: !!(market && Core.buildSetupCommand(market, profile, specs?.[symbol],now())),
              positionAllowsEntry: !!(market && Core.permitsPositionEntry(market, positions))
            };
            });
          })
        };
        // Read the existing audit through the service's private connection. Diagnostic
        // failure must not change an execution decision or expose account identity.
        try {
          report.recentEntryFlow=require('./entry-flow-evidence').entryFlowEvidence(await store.listAudit(profile.userId,100));
        } catch (_) { report.entryEvidenceUnavailable=true; }
        report.strategyMode=profile.strategyMode;
        report.transport=hostedAccount?'HOSTED':isLocalEa(pod)?'EA_LOCAL':'OTHER';
        try { options.onDispatchDiagnostic(report); } catch (_) {}
      }
      if(!options.scalpingChoices&&['TF15_INTRA','BOTH'].includes(profile.strategyMode)&&(hostedAccount||!isLocalEa(pod)||!['1.2.0-ea-local','1.3.0-ea-local','1.4.0-ea-local'].includes(pod?.connectorVersion)))continue;
      if (hostedAccount ? !hostedConnection.ready : !connectionState(pod).ready){for(const m of markets)await reportEntryBlock(profile,m,'CONNECTION_NOT_READY');continue;}
      // Never dispatch new exit rules to a hosted worker or old EA that would silently ignore them.
      if(profile.strategyMode!=='TF15_INTRA' && profile.strategyExitPolicies?.TF2_SCALPING &&
        (hostedAccount || !isLocalEa(pod) || !['1.1.0-ea-local','1.2.0-ea-local','1.3.0-ea-local','1.4.0-ea-local'].includes(pod.connectorVersion)))continue;
      // Re-entry is an authenticated MT5 close transition, never a webhook flag.
      // It is opt-in by the new EA capability and scalping range feed marker.
      const cap=reentryCapability.get(profile.userId);
      if(!options.scalpingChoices&&!['1','3'].includes(options.scalpingTimeframe)&&typeof options.getLatestMarket==='function'&&!hostedAccount&&isLocalEa(pod)&&cap?.podId===pod.id&&now()-cap.at<=15000&&
        !positions.some(x=>x.origin!=='MANUAL'&&x.symbol==='XAUUSD'&&(x.strategyMode||'TF2_SCALPING')==='TF2_SCALPING')){
        const market=markets.find(m=>m.symbol==='XAUUSD'&&String(m.timeframe)==='1'&&
          (!pause.changedAt || (m.entryAuthorizedAt??m.signalObservedAt??m.receivedAt)>pause.changedAt));
        const closure=reentryTracker.ready(profile.userId,pod,market,now()),half=Reentry.halfSettings(profile);
        if(closure&&half&&isCurrent(market)){
          const setup=Reentry.annotate(Core.buildSetupCommand(Reentry.marketForReentry(market,closure),half,pod.symbolSpecs?.XAUUSD,now()),closure,market.strategyNormal.sop.atrReference);
          if(setup){
            const issued=await issueCommand({userId:profile.userId,podId:pod.id,type:'PLACE_SETUP',payload:setup.payload,
              dedupeKey:closure.id,ttlMs:15000,notAfterMs:Math.min(entryWindow.validUntil??Infinity,setup.notAfterMs??Infinity)});
            reentryTracker.issued(profile.userId,issued.command.id);
            if(issued.created){queued++;await store.appendAudit(profile.userId,'POST_CLOSE_REENTRY_QUEUED',{
              commandId:issued.command.id,parentCommandId:closure.parent,symbol:'XAUUSD',side:closure.side,layers:setup.payload.layers,entryAnchor:Reentry.FILL});}
          }
        }
      }
      for (let market of Array.isArray(markets) ? markets : []) {
        if(pause.changedAt && !((market.entryAuthorizedAt??market.signalObservedAt??market.receivedAt)>pause.changedAt))continue;
        if(!entryTimeframeAllowed(profile,market.timeframe))continue;
        const direct=PineDirect.isEvent(market);
        const v71=require('./entry-v71-guard');
        if(v71.applies(market)&&!v71.check(market,now()).ok){await reportEntryBlock(profile,market,'WAIT_V71_CONFIRMED_ENTRY',{failed:v71.check(market,now()).failed});continue;}
        if(options.scalpingChoices && (String(market.timeframe)==='3' ? !direct || market.setupMeta?.entryRuleVersion!=='TF1_SOLID_RIBBON_V1' : market.strategyNormal?.entrySopVersion!=='NORMAL_20261001_TF1_RIBBON_V1'))continue;
        if(direct&&(hostedAccount||!isLocalEa(pod)||!directEntryPods.has(pod.id))){await reportEntryBlock(profile,market,'EA_DIRECT_POLICY_UPGRADE_REQUIRED');continue;}
        const symbol = Core.normaliseSymbol(market?.symbol);
        if(['1','3'].includes(options.scalpingTimeframe)&&(![options.scalpingTimeframe,'15'].includes(String(market.timeframe))||String(market.timeframe)==='1'&&market.strategyNormal?.entrySopVersion!=='NORMAL_20261001_TF1_RIBBON_V1'||options.nativeM3&&String(market.timeframe)==='3'&&market.setupMeta?.entryRuleVersion!=='TF1_SOLID_RIBBON_V1'))continue;
        if (!direct&&(!market?.receivedAt || now() - market.receivedAt > require('./entry-data-age').maximumAge(market))) continue;
        if(direct && !pairAllowed(profile,pod.id,symbol)){
          if(profile.symbols.includes(symbol))await reportEntryBlock(profile,market,'EA_PAIR_CAPABILITY_UNAVAILABLE');
          continue;
        }
        if (!allowedDemoSymbols.includes(symbol) && !(options.allowMt5Symbols && direct))continue;
        const positionScope=direct?{
          symbol,timeframe:market.timeframe,
          strategyNormal:{sop:{entryPolicyVersion:market.setupMeta?.entryPolicyVersion}}
        }:market;
        if((!market.setupMeta?.solidSplit||market.setupMeta.solidSplit.phase==='EARLY')&&!Core.permitsPositionEntry(positionScope,positions)){await reportEntryBlock(profile,market,'POSITION_STILL_OPEN');continue;}
        const pineCurrent=['PINE_3TRIGGERS_4OF5_V2','PINE_3TRIGGERS_3OF4_FORECAST45_V4','PINE_SOLID_3OF4_FORECAST45_V5','PINE_SOLID_PRICE_WT_HEMA_V6','PINE_NATIVE_SOLID_ENTRY_V7','PINE_3TRIGGERS_3OF4_CHOP50_V3'].includes(market.strategyNormal?.sop?.entryPolicyVersion);
        const cycle=direct?{allowed:true}:await entryCycleReset.check(profile.userId,pod?.id,market);
        if(!cycle.allowed){await reportEntryBlock(profile,market,cycle.reason,{closedAt:cycle.closedAt});continue;}
        if (hostedAccount) {
          if (typeof store.hasRecentHostedEntryCommand === 'function' &&
              await store.hasRecentHostedEntryCommand(profile.userId, symbol, now() - 5 * 60 * 1000, String(market.timeframe)==='15'?'TF15_INTRA':'TF2_SCALPING')) continue;
        } else if (!direct && !pineCurrent && typeof store.hasRecentEntryCommand === 'function' &&
            await store.hasRecentEntryCommand(profile.userId, symbol, now() - 5 * 60 * 1000, String(market.timeframe)==='15'?'TF15_INTRA':'TF2_SCALPING')) continue;
        const symbolSpecs = hostedAccount ? hostedAccount.symbolSpecs : pod.symbolSpecs;
        const setup = Core.buildSetupCommand(market, profile, symbolSpecs?.[symbol],now());
        if (!setup || (!direct&&!isCurrent(market))){const diagnostic=require('./entry-setup-diagnostic').inspect(market,profile,now());await reportEntryBlock(profile,market,!setup?diagnostic.reason:'ENTRY_MARKET_SUPERSEDED',{entryChecks:diagnostic.checks});continue;}
        if(setup.payload.analysisSnapshot?.solidSplit &&
           (!solidSplitPods.has(pod.id)||solidSplitPods.get(pod.id)!==pod.accountFingerprint)){
          await reportEntryBlock(profile,market,'EA_TF1_SOLID_SPLIT_UPGRADE_REQUIRED');continue;
        }
        if((setup.payload.analysisSnapshot?.exitLockVersion===PineDirect.BTC_ATR_LOCK||isFixedLock(setup.payload.analysisSnapshot?.exitLockVersion)||direct&&setup.payload.analysisSnapshot?.executionTimeframe==='3') &&
           (hostedAccount||!supportsSetupExit(pod,setup.payload))){
          await reportEntryBlock(profile,market,setup.payload.analysisSnapshot?.exitLockVersion===PineDirect.BTC_ATR_LOCK?'EA_BTC_ATR_EXIT_UPGRADE_REQUIRED':'EA_TF1_FIXED_EXIT_UPGRADE_REQUIRED');continue;
        }
        if(direct&&(symbol!=='XAUUSD'||setup.payload.layers>10)&&!expandedEntryPods.has(pod.id)){await reportEntryBlock(profile,market,'EA_DIRECT_POLICY_UPGRADE_REQUIRED');continue;}
        if((String(market.timeframe)==='3'||market.strategyNormal?.entrySopVersion==='NORMAL_20261001_TF1_RIBBON_V1')&&(hostedAccount||!isLocalEa(pod)))continue;
        if(setup.payload.analysisSnapshot?.entryAnchor==='LIVE_SIGNAL_PRICE_V1'&&(hostedAccount||!isLocalEa(pod)))continue;
        // Current Pine execution events already carry a fixed 60s authorization
        // deadline. Do not silently shorten them to 15s while they wait for a poll.
        // notAfterMs below still caps retries and session/news boundaries.
        const entryCommandTtlMs = ['1','3','15'].includes(String(market.timeframe)) &&
          market.feedChannel === 'EXECUTION' && market.entryEvent === true ? 60000 : 15000;
        const issued = hostedAccount
          ? await issueHostedCommand({
              userId: profile.userId, accountId: hostedAccount.id,
              type: 'PLACE_SETUP', payload: setup.payload,
              dedupeKey: `SETUP|${setup.signalKey}`, ttlMs: entryCommandTtlMs, notAfterMs: Math.min(entryWindow.validUntil ?? Infinity,setup.notAfterMs ?? Infinity)
            })
          : await issueCommand({
              userId: profile.userId, podId: pod.id,
              type: 'PLACE_SETUP', payload: setup.payload,
              dedupeKey: `SETUP|${setup.signalKey}`, ttlMs: entryCommandTtlMs, notAfterMs: Math.min(entryWindow.validUntil ?? Infinity,setup.notAfterMs ?? Infinity)
            });
        if (issued.created) {
          queued += 1;
          await store.appendAudit(profile.userId, 'SETUP_QUEUED', {
            commandId: issued.command.id,
            symbol: setup.payload.symbol,
            side: setup.payload.side,
            totalLot: setup.payload.totalLot,
            riskLevel: setup.payload.risk.level,
            riskBlocksOrder: false,
            timeframe: String(market.timeframe||''),
            confirmationEvidence: setup.payload.analysisSnapshot.confirmationEvidence || null,
            lifecycleState:'ORDER_QUEUED',
            nativeSolidAt:market.strategyNormal?.sop?.triggerAt,
            sopCompletedAt:market.strategyNormal?.sop?.qualifiedAt,
            webhookReceivedAt:market.receivedAt,
            commandQueuedAt:issued.command.createdAt,
            cycleKind:market.strategyNormal?.sop?.cycleKind||'INITIAL',
            solidToSopMs:Math.max(0,(market.strategyNormal?.sop?.qualifiedAt||market.entryAuthorizedAt)-(market.strategyNormal?.sop?.triggerAt||market.entryAuthorizedAt)),
            sopToWebhookMs:Math.max(0,market.receivedAt-(market.strategyNormal?.sop?.qualifiedAt||market.entryAuthorizedAt)),
            webhookToQueueMs:Math.max(0,issued.command.createdAt-market.receivedAt),
            signalToQueueMs: Math.max(0,now()-(Number(market.signalObservedAt)||market.receivedAt))
          });
        }
      }
    }
    });
    const managedProfiles = typeof store.listManagedProfiles === 'function'
      ? await store.listManagedProfiles() : [];
    const managementDispatchErrors = await require('./profile-dispatch-pool').dispatchProfiles(managedProfiles, async candidate => {
      for (const profile of [candidate]) {
      const [pod, positions, hostedAccount] = await Promise.all([
        store.getPodForUser(profile.userId),
        store.listPositions(profile.userId),
        activeHostedAccount(profile.userId)
      ]);
      if (!hostedAccount && !pod) continue;
      const positionSymbols = new Set(positions.map(position => position.symbol));
      for (let market of Array.isArray(markets) ? markets : []) {
        const symbol = Core.normaliseSymbol(market?.symbol);
        if (!positionSymbols.has(symbol)) continue;
        const mode=String(market.timeframe||market.strategyNormal?.tf||'1').replace(/m$/, '')==='15'?'TF15_INTRA':'TF2_SCALPING';
        if(!positions.some(p=>p.symbol===symbol&&(p.strategyMode||'TF2_SCALPING')===mode))continue;
        if(mode==='TF15_INTRA'&&(hostedAccount||!['1.2.0-ea-local','1.3.0-ea-local','1.4.0-ea-local'].includes(pod?.connectorVersion)))continue;
        const latest=!hostedAccount&&typeof store.latestSetupForMode==='function'?await store.latestSetupForMode(profile.userId,symbol,mode):null;
        const active=pod?await require('./pine-position-plan').resolve(store,profile.userId,pod.id,positions,symbol,mode,latest):null;
        market=require('./native-chart-exit').forActiveSetup(market,active||latest,positions,mode,now());
        const activeMarket=active&&now()-pod.lastSeenAt<=15000?require('./pine-position-plan').management(market,positions,active,now()):null;
        const latestSnap=(active||latest)?.payload?.analysisSnapshot;
        if(activeMarket)market=activeMarket;
        if(!activeMarket)market=require('./native-chart-exit').forActiveSetup(market,active||latest,positions,mode,now());
        if(market.strategyNormal?.entrySopVersion?.endsWith('_RIBBON_V1')||['NORMAL_20261001_TF1_RIBBON_V1','NORMAL_20261001_TF3_RIBBON_V1','NORMAL_20261001_TF15_RIBBON_V1'].includes(latestSnap?.analysisSopVersion)){
          if(hostedAccount||latestSnap?.analysisSopVersion!==market.strategyNormal?.entrySopVersion||String(market.timeframe)!==String(latestSnap.executionTimeframe)||market.setupKey!==latestSnap.setupKey)continue;
        }
        const localFillPlan=positions.some(p=>p.symbol===symbol&&p.strategyMode===mode&&p.fillRiskVersion==='MT5_FILL_PLAN_V1');
        const rebased=activeMarket?{rebased:false,market}:localFillPlan?{rebased:true,market:null}:rebasedManagement(market,positions,latest);
        const management = Core.buildManagementCommand(rebased.market||{});
        const manualManagement=rebased.rebased?Core.buildManagementCommand(market):management;
        if (!management&&!manualManagement) continue;
        const sourceAt=Number(market.signalObservedAt||market.receivedAt);
        if(profile.manualExit?.enabled===true&&!hostedAccount&&supportsManualExit(pod,profile.manualExit)&&['MANUAL_TF2_EXIT_V2','MANUAL_TF2_EXIT_V3'].includes(pod?.manualExitVersion)&&mode==='TF2_SCALPING'&&now()-sourceAt<=30000&&sourceAt<=now()+5000){
          const side=market.strategyNormal?.side;
          const actions=(manualManagement?.payload.actions||[]).filter(a=>a.type==='CLOSE_PERCENT'&&(a.reason==='CLOSE_SEPARUH'||(a.reason==='EXIT_REMAINING'&&market.positionManagement?.oppositeYellow===true)));
          for(const position of positions.filter(p=>p.origin==='MANUAL'&&p.symbol===symbol&&p.side===side&&sourceAt>=p.openedAt)){
            if(actions.length){const issued=await issueCommand({userId:profile.userId,podId:pod.id,type:'MANUAL_EXIT_ACTION',payload:{symbol,side,ticket:position.ticket,positionId:position.positionId,sourceAt,actions},dedupeKey:`MANUAL|${position.positionId}|${manualManagement.managementKey}`,ttlMs:15000,notAfterMs:sourceAt+30000});if(issued.created)queued+=1;}
          }
        }
        if(!management||!positions.some(p=>p.symbol===symbol&&p.origin!=='MANUAL'&&(p.strategyMode||'TF2_SCALPING')===mode))continue;
        const issued = hostedAccount
          ? await issueHostedCommand({
              userId: profile.userId, accountId: hostedAccount.id,
              type: 'MANAGE_POSITION', payload: management.payload,
              dedupeKey: `MANAGE|${management.managementKey}`, ttlMs: 10 * 60 * 1000
            })
          : await issueCommand({
              userId: profile.userId, podId: pod.id,
              type: 'MANAGE_POSITION', payload: management.payload,
              dedupeKey: `MANAGE|${management.managementKey}`, ttlMs: 10 * 60 * 1000
            });
        if (issued.created) {
          queued += 1;
          await store.appendAudit(profile.userId, 'POSITION_MANAGEMENT_QUEUED', {
            commandId: issued.command.id,
            symbol,
            timeframe:String(market.timeframe||''),
            reason:management.payload.reason,
            actions: management.payload.actions.map(action => action.type)
          });
        }
      }
    }
    });
    const dispatchErrors = [...entryDispatchErrors, ...managementDispatchErrors];
    if (dispatchErrors.length) throw new AggregateError(dispatchErrors, 'Dispatch failed for some profiles; other profiles were processed');
    return { queued };
  }

  async function reentrySignalAllowed(userId,event){
    const [pod,positions]=await Promise.all([store.getPodForUser(userId),store.listPositions(userId)]);
    if(!isLocalEa(pod)||!connectionState(pod).ready)return false;
    const sop=event.telegramSop||{};
    const market={symbol:event.symbol,timeframe:event.timeframe||'1',signalObservedAt:sop.signalObservedAt,
      strategyNormal:{side:event.side,sop}};
    if(!Core.permitsPositionEntry(market,positions))return false;
    // A re-entry signal requires an actual preceding fill and broker close.
    const last=await store.latestExecutedSetupForMode(userId,pod.id,String(event.timeframe)==='15'?'TF15_INTRA':'TF2_SCALPING');
    if(!last)return false;
    const cycle=await entryCycleReset.check(userId,pod.id,market);
    return cycle.allowed&&Number.isFinite(cycle.closedAt)?{allowed:true,cycleKey:[pod.id,last.id,cycle.closedAt].join('|')}:false;
  }
  return {
    reentrySignalAllowed,
    state,
    connectionMonitor,
    userTradeMonitoring,
    reportBrokerMetadata,
    executionDiagnostics,
    credentialEncryptionConfig,
    connectHostedAccount,
    listHostedAssignments,
    connectLocalEa,
    resetLocalEaLink,
    executionLinkStatus,
    leaseHostedAccount,
    hostedHeartbeat,
    nextHostedCommand,
    acknowledgeHostedCommand,
    saveSettings,
    saveManualExit,
    manualOrder,
    manualOrderStatus,
    manualCloseAll,
    turnOn,
    stop,
    emergencyCloseAll,
    createPairingSession,
    pairTraderOwnedPod,
    provisionDemoPod,
    authenticatePod,
    heartbeat,
    nextCommand,
    acknowledgeCommand,
    dispatchMarkets,
    signCommand,
    commandSigningKeyForPod
  };
}

module.exports = {
  createAutoTradeService,
  serviceError,
  tokenHash,
  canonicalCommand,
  validateCredentialEnvelope,
  buildCredentialEncryptionConfig
};

