"""Local EA transport. No MetaTrader Python API, broker password or network listener."""
import base64
import hashlib
import hmac
import json
import math
import os
import re
import time
from pathlib import Path

VERSION = '1.4.0-ea-local'
TF1_FIXED_EXIT = 'TF1_XAU_FIXED_STEPLOCK_V1'
TF1_FIVE_TARGETS_EXIT = 'TF1_XAU_FIXED_STEPLOCK_V2'
TF1_FIVE_TARGETS_V3_EXIT = 'TF1_XAU_FIXED_STEPLOCK_V3'
TF1_FIVE_TARGETS_V4_EXIT = 'TF1_XAU_FIXED_STEPLOCK_V4'
TF1_FIVE_TARGETS_V5_EXIT = 'TF1_XAU_FIXED_STEPLOCK_V5'
TF1_SOLID_RETEST_EXIT = 'TF1_XAU_FIXED_STEPLOCK_V6'
TF1_SOLID_SPLIT_EXIT = 'TF1_XAU_FIXED_STEPLOCK_V7'
BTC_ATR_EXIT = 'BTC_ATR_STEPLOCK_V2'
TF3_FIXED_EXIT = 'TF3_XAU_FIXED_STEPLOCK_V1'
TF1_SOLID_SPLIT = 'TF1_SOLID_SPLIT_V1'
TF1_FIXED_EXIT_TARGETS = {
    TF1_FIXED_EXIT: (2.5, 4, 6),
    TF1_FIVE_TARGETS_EXIT: (1.5, 2.5, 4),
    TF1_FIVE_TARGETS_V3_EXIT: (1.5, 3.5, 4.5),
    TF1_FIVE_TARGETS_V4_EXIT: (1.5, 3.5, 4.5),
    TF1_FIVE_TARGETS_V5_EXIT: (1.5, 3, 4.5),
    TF1_SOLID_RETEST_EXIT: (1.5, 3, 4.5),
    TF1_SOLID_SPLIT_EXIT: (1.5, 3, 4.5),
    TF3_FIXED_EXIT: (2, 4, 6),
}

def supports_tf1_fixed_exit(capability, requested):
    versions = tuple(TF1_FIXED_EXIT_TARGETS)
    return (requested not in versions or
            (capability in versions and versions.index(capability) >= versions.index(requested)))

EA_VERSION = '2.60'
CONNECTOR_BUILD = '2.1.61'
CONTRACT = 'ZENCORE_ANALYSIS_EXECUTION_V1'
STRATEGY = 'NORMAL_3M_SOP_V32'
SCHEMA = '32.3-EXIT-STEPLOCK'
UUID = re.compile(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
def valid_identity(identity):
    account = str(identity.get('account', ''))
    server = str(identity.get('server', ''))
    return bool(re.fullmatch(r'[1-9][0-9]{0,19}', account) and server.strip() == server and
                0 < len(server) <= 128 and not any(ord(c) < 32 or ord(c) == 127 for c in server))


def account_fingerprint(identity):
    if not valid_identity(identity): raise ValueError('INVALID_MT5_IDENTITY')
    return hashlib.sha256(json.dumps([identity['server'], str(identity['account']), identity.get('tradeMode','DEMO')],
                                   ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()

MT5_SYMBOL = re.compile(r'[A-Z0-9][A-Z0-9._#&+!-]{0,31}')
SUPPORTED = ('XAUUSD','EURUSD','GBPUSD','USDJPY','USDCAD','USDCHF','EURJPY','GBPJPY','EURGBP','BTCUSD')


def atomic_write(path, text):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + '.tmp')
    with open(tmp, 'w', encoding='utf-8', newline='\n') as stream:
        stream.write(text)
        stream.flush()
        os.fsync(stream.fileno())
    # MT5 can briefly hold the destination open on Windows. Retry the same atomic
    # replacement; never remove the valid destination or rewrite a partial command.
    for attempt in range(6):
        try:
            os.replace(tmp, path)
            break
        except PermissionError:
            if attempt==5:raise
            time.sleep(.02*(attempt+1))


def read_fields(path):
    fields = {}
    # MT5 briefly opens files without sharing on Windows. A single sharing
    # violation must not be treated as a lost EA session. Never reuse cached data.
    for attempt in range(3):
        try:
            text = Path(path).read_text(encoding='utf-8-sig')
            break
        except PermissionError:
            if attempt == 2: raise
            time.sleep(.01*(attempt+1))
    if len(text) > 100000: raise ValueError('LOCAL_FILE_TOO_LARGE')
    for row in text.splitlines():
        if '\t' not in row: raise ValueError('INVALID_LOCAL_ROW')
        key, value = row.split('\t', 1)
        if key in fields: raise ValueError('DUPLICATE_LOCAL_FIELD')
        fields[key] = value
    return fields


def encode_fields(fields):
    def clean(value):
        text = str(value)
        if any(c in text for c in '\t\r\n\x00'): raise ValueError('INVALID_LOCAL_FIELD')
        return text
    return ''.join(clean(k) + '\t' + clean(v) + '\n' for k,v in fields.items())


def verified_command(command, signing_key, pod_id, now_ms=None):
    encoded = command.get('signedEnvelope', '')
    if len(encoded) > 100000: raise ValueError('ENVELOPE_TOO_LARGE')
    raw = base64.urlsafe_b64decode(encoded + '=' * (-len(encoded) % 4))
    # Server uses the UTF-8 base64url key string as the HMAC key, not decoded bytes.
    signature = hmac.new(signing_key.encode(), raw, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature, str(command.get('signature', ''))):
        raise ValueError('SIGNATURE_REJECTED')
    signed = json.loads(raw)
    for field in ('id','type','payload','createdAt','expiresAt'):
        if command.get(field) != signed.get(field): raise ValueError('ENVELOPE_MISMATCH')
    if signed.get('podId') != pod_id: raise ValueError('WRONG_POD')
    if not UUID.fullmatch(str(signed.get('id',''))): raise ValueError('INVALID_COMMAND_ID')
    now_ms = int(time.time()*1000) if now_ms is None else now_ms
    direct = signed.get('type')=='PLACE_SETUP' and signed.get('payload',{}).get('analysisSnapshot',{}).get('executionPolicy')=='PINE_DIRECT_FILL_GAP4_V1'
    split = signed.get('payload',{}).get('analysisSnapshot',{}).get('solidSplit') is not None
    if not isinstance(signed.get('expiresAt'), (int,float)) or ((not direct or split) and signed['expiresAt'] <= now_ms):
        raise ValueError('COMMAND_EXPIRED')
    if signed.get('createdAt', now_ms+1) > now_ms+30000: raise ValueError('CLOCK_SKEW')
    return signed


def number(value):
    if isinstance(value, bool): raise ValueError('INVALID_NUMBER')
    result = float(value)
    if not math.isfinite(result): raise ValueError('INVALID_NUMBER')
    return format(result, '.12g')


def command_fields(command, identity):
    if not valid_identity(identity): raise ValueError('INVALID_MT5_IDENTITY')
    kind = command['type']
    payload = command['payload']
    if identity.get('eaSession') and payload.get('accountFingerprint') != account_fingerprint(identity):
        raise ValueError('ACCOUNT_BINDING_CHANGED')
    mode=payload.get('strategyMode','TF2_SCALPING')
    if mode not in ('TF2_SCALPING','TF15_INTRA'):raise ValueError('STRATEGY_MODE_REJECTED')
    if mode=='TF15_INTRA' and kind in ('PLACE_SETUP','MANAGE_POSITION'):
        if str(payload.get('analysisSnapshot',{}).get('executionTimeframe','')).replace('m','')!='15':raise ValueError('TF15_SNAPSHOT_REQUIRED')
    fields = {'strategyMode':mode,'protocol':1, 'id':command['id'], 'type':kind,
              'expiresAt':command['expiresAt'], 'account':identity['account'],
              'server':identity['server'], 'tradeMode':identity.get('tradeMode','DEMO')}
    if identity.get('eaSession'):
        fields.update(podId=identity['podId'], eaSession=identity['eaSession'])
    if kind == 'MANUAL_EXIT_CONFIG':
        cfg=payload['manualExit']
        if cfg.get('version') not in ('MANUAL_TF2_EXIT_V2','MANUAL_TF2_EXIT_V3') or cfg.get('timeframeMinutes')!=2 or not isinstance(cfg.get('enabled'),bool):raise ValueError('EXIT_POLICY_REJECTED')
        if cfg.get('maxActiveLayers')!=10 or cfg.get('limitAction')!='WARN_ONLY':raise ValueError('EXIT_POLICY_REJECTED')
        fields['manualVersion']=cfg['version'];fields['manualMaxLayers']=10;fields['manualLimitAction']='WARN_ONLY'
        scope=cfg.get('pairScope','XAUUSD')
        if scope not in ('XAUUSD','BTCUSD','XAUUSD,BTCUSD'):raise ValueError('EXIT_POLICY_REJECTED')
        fields['manualPairScope']=scope
        fields['manualEnabled']='1' if cfg['enabled'] else '0'
        if cfg['enabled']:
            distances=[float(number(cfg[k])) for k in ('tp1','tp2','tp3','sl')]
            if not (0<distances[0]<distances[1]<distances[2] and distances[3]>0):raise ValueError('EXIT_POLICY_REJECTED')
            if cfg['version']=='MANUAL_TF2_EXIT_V2' and distances != [2,4,6,3]:raise ValueError('EXIT_POLICY_REJECTED')
            for k in ('tp1','tp2','tp3','sl'):fields['manual'+k]=number(cfg[k])
    elif kind == 'MANUAL_EXIT_ACTION':
        if payload.get('symbol')!='XAUUSD' or payload.get('side') not in ('BUY','SELL'):raise ValueError('SYMBOL_REJECTED')
        for k in ('ticket','positionId'):
            if not re.fullmatch(r'[1-9][0-9]{0,19}',str(payload[k])):raise ValueError('TYPE_REJECTED')
            fields[k]=str(payload[k])
        fields.update(symbol='XAUUSD',side=payload['side'],sourceAt=number(payload['sourceAt']),actions=len(payload['actions']))
        if not 1<=len(payload['actions'])<=2:raise ValueError('ACTIONS_REJECTED')
        for i,a in enumerate(payload['actions']):
            if a.get('type')!='CLOSE_PERCENT' or (a.get('reason'),a.get('percent')) not in (('CLOSE_SEPARUH',50),('EXIT_REMAINING',100)):raise ValueError('ACTION_REJECTED')
            fields[f'a{i}type']='CLOSE_PERCENT';fields[f'a{i}value']=a['percent'];fields[f'a{i}reason']=a['reason']
    elif kind == 'MANUAL_CLOSE_ALL':
        if not identity.get('eaSession') or payload.get('scope') != 'ALL_OPEN_POSITIONS':
            raise ValueError('TYPE_REJECTED')
    elif kind == 'MANUAL_MARKET_ORDER':
        lot = number(payload['lot'])
        symbol, side, sl_mode = payload.get('symbol'), payload.get('side'), payload.get('slMode')
        if not identity.get('eaSession') or symbol not in SUPPORTED or side not in ('BUY','SELL') or not 0.01 <= float(lot) <= 1:
            raise ValueError('MANUAL_ORDER_INVALID')
        fields.update(symbol=symbol,side=side,lot=lot)
        if sl_mode is None:
            sl = number(payload['sl'])
            if float(sl) <= 0: raise ValueError('MANUAL_ORDER_INVALID')
            fields['sl'] = sl
        elif sl_mode == 'AUTO_TRADE_DISTANCE' and symbol == 'XAUUSD':
            distance = number(payload['slDistance'])
            if float(distance) <= 0: raise ValueError('MANUAL_ORDER_INVALID')
            fields.update(manualSlMode=sl_mode,manualSlDistance=distance)
        elif sl_mode == 'MANUAL_BTC_ATR8_M2' and symbol == 'BTCUSD':
            fields['manualSlMode'] = sl_mode
        else:
            raise ValueError('MANUAL_ORDER_INVALID')
    elif kind == 'SYSTEM_ON':
        if payload.get('mode') != identity.get('tradeMode','DEMO') or payload.get('mode') not in ('DEMO','REAL') or payload.get('strategy') != STRATEGY or payload.get('exitSchema') != SCHEMA:
            raise ValueError('SYSTEM_CONTRACT_REJECTED')
        settings = payload['settings']
        symbols = settings['symbols']
        if not symbols or any(not MT5_SYMBOL.fullmatch(s) for s in symbols): raise ValueError('INVALID_SYMBOLS')
        fields.update(symbols=','.join(symbols), lot=number(settings['lotPerLayer']), layers=int(settings['layers']))
    elif kind in ('PLACE_SETUP', 'MANAGE_POSITION'):
        snap = payload.get('analysisSnapshot', {})
        decision = 'ENTRY_AUTHORIZED' if kind == 'PLACE_SETUP' else 'POSITION_ACTION_AUTHORIZED'
        if (payload.get('analysisContractVersion') != CONTRACT or snap.get('contractVersion') != CONTRACT or
            payload.get('strategy') != STRATEGY or payload.get('schemaVersion') != SCHEMA or
            snap.get('decisionOwner') != 'ZENCORE_ANALYSIS' or snap.get('decision') != decision):
            raise ValueError('ANALYSIS_CONTRACT_REJECTED')
        symbol = payload.get('symbol')
        if (not isinstance(symbol,str) or not MT5_SYMBOL.fullmatch(symbol) or
                (symbol not in SUPPORTED and not (kind=='PLACE_SETUP' and snap.get('executionPolicy')=='PINE_DIRECT_FILL_GAP4_V1')) or snap.get('symbol') != symbol): raise ValueError('SYMBOL_REJECTED')
        fields['symbol'] = symbol
        if kind == 'PLACE_SETUP':
            for key in ('side','entry','sl','tp1','tp2','tp3'):
                if snap.get(key) != payload.get(key): raise ValueError('ANALYSIS_PRICE_MISMATCH')
            if payload['side'] not in ('BUY','SELL'): raise ValueError('SIDE_REJECTED')
            execution_tf=str(snap.get('executionTimeframe','')).replace('m','')
            if snap.get('analysisSopVersion') in ('NORMAL_20261001_TF1_RIBBON_V1','NORMAL_20261001_TF2_RIBBON_V1','NORMAL_20261001_TF3_RIBBON_V1','NORMAL_20261001_TF15_RIBBON_V1'):
                expected_tf='15' if mode=='TF15_INTRA' else '1' if snap.get('analysisSopVersion')=='NORMAL_20261001_TF1_RIBBON_V1' else '2' if snap.get('analysisSopVersion')=='NORMAL_20261001_TF2_RIBBON_V1' else '3'
                if execution_tf!=expected_tf: raise ValueError('TIMEFRAME_MODE_MISMATCH')
                fields['executionTimeframe']=execution_tf
                if snap.get('entryPolicyVersion') in ('PINE_3TRIGGERS_4OF5_V2','PINE_3TRIGGERS_3OF4_CHOP50_V3'):
                    lock_version = snap.get('exitLockVersion')
                    fixed_targets = TF1_FIXED_EXIT_TARGETS.get(lock_version)
                    if fixed_targets:
                        valid_tf = execution_tf == '3' if lock_version == TF3_FIXED_EXIT else (
                            execution_tf == '1' or (execution_tf == '3' and lock_version == TF1_FIVE_TARGETS_V5_EXIT))
                        if symbol != 'XAUUSD' or not valid_tf or mode != 'TF2_SCALPING':
                            raise ValueError('EXIT_POLICY_REJECTED')
                        sign = 1 if payload['side'] == 'BUY' else -1
                        entry = float(number(payload['entry']))
                        sl_distance = -4.5 if lock_version == TF3_FIXED_EXIT else -3
                        for key, distance in zip(('sl','tp1','tp2','tp3'), (sl_distance,*fixed_targets)):
                            if abs(float(number(payload[key]))-(entry+sign*distance)) > 1e-6:
                                raise ValueError('ANALYSIS_PRICE_MISMATCH')
                    btc_atr = lock_version == BTC_ATR_EXIT
                    if btc_atr:
                        if symbol != 'BTCUSD' or execution_tf not in ('1','3') or mode != 'TF2_SCALPING' or snap.get('executionPolicy') != 'PINE_DIRECT_FILL_GAP4_V1':
                            raise ValueError('EXIT_POLICY_REJECTED')
                        evidence = snap.get('confirmationEvidence')
                        if not isinstance(evidence, dict) or evidence.get('atrPeriod') != {'1': 14, '3': 20}[execution_tf]:
                            raise ValueError('EXIT_POLICY_REJECTED')
                        entry, sl, tp1, tp2, tp3 = (float(number(payload[k])) for k in ('entry','sl','tp1','tp2','tp3'))
                        sign = 1 if payload['side'] == 'BUY' else -1
                        unit = sign * (tp1-entry)
                        if min(entry, sl, tp3, unit) <= 0 or (sign < 0 and entry <= 6*unit) or any(
                            abs(level - (entry + sign * unit * step)) > 1e-6
                            for level, step in ((sl,-1),(tp2,2),(tp3,3))
                        ):
                            raise ValueError('ANALYSIS_PRICE_MISMATCH')
                    if not fixed_targets and not btc_atr and not (snap.get('executionPolicy')=='PINE_DIRECT_FILL_GAP4_V1' and snap.get('exitLockVersion')=='MT5_FILL_STEPLOCK') and snap.get('exitLockVersion')!='PINE_STEPLOCK_150_TP3_PLUS3_V1' and not (snap.get('exitLockVersion')=='PINE_STEPLOCK_BE_TF15_V1' and mode=='TF15_INTRA' and execution_tf=='15' and snap.get('analysisSopVersion')=='NORMAL_20261001_TF15_RIBBON_V1'): raise ValueError('EXIT_POLICY_REJECTED')
                    fields['exitLockVersion']=snap['exitLockVersion']
            if snap.get('executionPolicy')=='PINE_DIRECT_FILL_GAP4_V1':
                if snap.get('maxEntryGap')!=4 or execution_tf not in ('1','2','3','15'):raise ValueError('DIRECT_POLICY_REJECTED')
                fields['executionPolicy']='PINE_DIRECT_FILL_GAP4_V1'
            split = snap.get('solidSplit')
            if split is not None or snap.get('exitLockVersion') == TF1_SOLID_SPLIT_EXIT:
                if (not isinstance(split, dict) or split.get('version') != TF1_SOLID_SPLIT or
                    split.get('phase') not in ('EARLY', 'CONFIRM', 'ABORT') or type(split.get('bar')) is not int or
                    split['bar'] <= 0 or split['bar'] % 60000 or
                    fields.get('executionPolicy') != 'PINE_DIRECT_FILL_GAP4_V1' or
                    fields.get('exitLockVersion') != TF1_SOLID_SPLIT_EXIT):
                    raise ValueError('SOLID_SPLIT_POLICY_REJECTED')
                fields.update(type='PLACE_SOLID_SPLIT', solidSplitPhase=split['phase'], solidSplitBar=split['bar'])
            cash_policy = snap.get('cashLayerPolicy')
            if cash_policy is not None:
                if cash_policy != 'USD_TP050_SL200_V1' or fields.get('executionPolicy') != 'PINE_DIRECT_FILL_GAP4_V1':
                    raise ValueError('CASH_LAYER_POLICY_REJECTED')
                # A chart running older MQL ignores the distinct local command type.
                fields['type'] = 'PLACE_CASH_SETUP'
                fields['cashLayerPolicy'] = cash_policy
            fields['side'] = payload['side']
            fields['slPolicy']='EXACT_ANALYSIS_V2'
            for key in ('entry','sl','tp1','tp2','tp3'): fields[key] = number(payload[key])
            fields['lot'] = number(payload['lotPerLayer'])
            fields['layers'] = int(payload['layers'])
            if snap.get('entryAnchor') == 'FILL_PRICE_ATR_V1':
                risk=payload.get('fillRisk', {})
                reentry=payload.get('reentry', {})
                if (risk.get('version')!='FILL_PRICE_ATR_V1' or reentry.get('version')!='TF2_POST_CLOSE_HALF_LAYERS_V1' or
                    reentry!=snap.get('reentry') or payload.get('strategyMode')!='TF2_SCALPING' or payload.get('exitPolicy') is not None):
                    raise ValueError('FILL_RISK_REJECTED')
                atr=float(number(risk.get('atr')))
                expected={'tp1':min(.5*atr,2),'tp2':atr,'tp3':1.5*atr,'sl':.75*atr}
                if atr<=0 or risk.get('distances')!=expected: raise ValueError('FILL_RISK_REJECTED')
                sign=1 if payload['side']=='BUY' else -1
                for k,d in expected.items():
                    target=float(payload['entry'])+(-sign if k=='sl' else sign)*d
                    if abs(float(payload[k])-target)>1e-6: raise ValueError('FILL_RISK_REJECTED')
                fields['fillAnchor']='FILL_PRICE_ATR_V1'
                fields['riskAtr']=number(atr)
            policy=payload.get('exitPolicy')
            if policy is not None:
                if (payload.get('strategyMode')!='TF2_SCALPING' or policy.get('version')!='TF2_TIGHT_SL_3C_V1' or
                    policy.get('slDistanceFactor')!=.8 or policy.get('maxCompletedCandlesWithoutTp1')!=3 or policy.get('timeframeMinutes')!=2):
                    raise ValueError('EXIT_POLICY_REJECTED')
                fields['exitPolicyVersion']='TF2_TIGHT_SL_3C_V1'
                fields['slPolicy']='LEGACY_TIGHT_SL_80'
        else:
            actions = payload.get('actions')
            if actions != snap.get('actions') or not actions or len(actions)>4: raise ValueError('ACTIONS_REJECTED')
            fields['actions'] = len(actions)
            for i, action in enumerate(actions):
                typ = action['type']
                if typ not in ('MOVE_SL_ENTRY','MOVE_SL_TP1','MOVE_SL_TP2','CLOSE_PERCENT'): raise ValueError('ACTION_REJECTED')
                fields[f'a{i}type'] = typ
                if typ == 'CLOSE_PERCENT':
                    if action['percent'] not in (50,100): raise ValueError('PERCENT_REJECTED')
                    fields[f'a{i}value'] = action['percent']
                    fields[f'a{i}reason'] = action.get('reason','')
                else: fields[f'a{i}value'] = number(action['activeSl'])
    elif kind == 'SYSTEM_STOP':
        if payload.get('masterResetVersion') is not None:
            if payload['masterResetVersion'] not in ('MASTER_RESET_V1','MASTER_RESET_FORCE_V2'):raise ValueError('TYPE_REJECTED')
            fields['masterResetVersion']=payload['masterResetVersion']
            if payload['masterResetVersion']=='MASTER_RESET_FORCE_V2':
                if payload.get('masterResetScope')!='ALL_ACCOUNT':raise ValueError('TYPE_REJECTED')
                fields['masterResetScope']='ALL_ACCOUNT'
    elif kind != 'EMERGENCY_CLOSE_ALL':
        raise ValueError('TYPE_REJECTED')
    return fields


def heartbeat(fields, selected_identity, now_ms=None):
    now_ms = int(time.time()*1000) if now_ms is None else now_ms
    if now_ms - int(fields['writtenAt']) > 15000 or int(fields['writtenAt']) > now_ms+30000:
        raise ValueError('EA_OFFLINE')
    if not valid_identity(fields) or not valid_identity(selected_identity):
        raise ValueError('INVALID_MT5_IDENTITY')
    if fields['account'] != selected_identity['account'] or fields['server'] != selected_identity['server']:
        raise ValueError('ACCOUNT_CHANGED')
    if fields['tradeMode'] not in ('DEMO','REAL'): raise ValueError('ACCOUNT_MODE_REJECTED')
    if fields['tradeMode'] != selected_identity.get('tradeMode','DEMO'): raise ValueError('ACCOUNT_MODE_CHANGED')
    if fields['tradeMode']=='REAL' and fields.get('accountExecutionVersion')!='REAL_DEMO_V1': raise ValueError('REAL_EA_UPGRADE_REQUIRED')
    value = {
      'accountMask':'****'+fields['account'][-4:].zfill(2),
      'serverMask':'****'+(re.sub(r'[^A-Za-z0-9._-]','',fields['server'])[-8:] if len(re.sub(r'[^A-Za-z0-9._-]','',fields['server']))>=2 else hashlib.sha256(fields['server'].encode()).hexdigest()[-8:]),
      'brokerMask':'****MT5', 'tradeMode':fields['tradeMode'], 'connectorVersion':(VERSION if fields.get('accountBindingVersion')=='ACCOUNT_SESSION_V1' else '1.3.0-ea-local') if fields.get('strategyExecutionVersion')=='TF2_TF15_V1' else ('1.1.0-ea-local' if fields.get('exitPolicyVersion')=='TF2_TIGHT_SL_3C_V1' else '1.0.0-ea-local'),
      'btcAtrExitVersion': BTC_ATR_EXIT if fields.get('btcAtrExitVersion') == BTC_ATR_EXIT else None,
      'tf3FixedExitVersion': TF3_FIXED_EXIT if fields.get('tf3FixedExitVersion') == TF3_FIXED_EXIT else None,
      'connectorBuild':CONNECTOR_BUILD, 'm3SolidVersion':fields.get('m3SolidVersion'), 'eaVersion':fields.get('eaVersion','UNKNOWN'), 'terminalBuild':fields['terminalBuild'], 'terminalTradeAllowed':fields['terminalTradeAllowed']=='1',
      'accountTradeAllowed':fields['accountTradeAllowed']=='1', 'expertTradeAllowed':fields['expertTradeAllowed']=='1',
      'demoExecutionUnlocked':True, 'manualExitVersion':fields.get('manualExitVersion',''), 'manualExitCustomSupported':fields.get('manualExitVersion') in ('MANUAL_TF2_EXIT_V3','MANUAL_STEPLOCK_V4','MANUAL_PAIR_STEPLOCK_V5'), 'manualExitEnabled':fields.get('manualExitEnabled')=='1', 'positions':[], 'symbolSpecs':[],
      'solidSplitVersion':fields.get('solidSplitVersion'), 'cashLayerPolicy':fields.get('cashLayerPolicy'), 'manualMarketOrderVersion':fields.get('manualMarketOrderVersion'), 'manualCloseAllVersion':fields.get('manualCloseAllVersion'), 'tf1FixedExitVersion':fields.get('tf1FixedExitVersion'), 'directEntryPolicy':fields.get('directEntryPolicy'), 'expandedEntryPolicy':fields.get('expandedEntryPolicy')=='1', 'btcUsdChart':fields.get('btcUsdChart')=='1', 'dualPairExecution':fields.get('dualPairExecution')=='1', 'terminalConnected':fields.get('terminalConnected')=='1', 'reentryVersion':fields.get('reentryVersion'), 'fillRiskVersion':fields.get('fillRiskVersion')
    }
    if fields.get('accountBindingVersion')=='ACCOUNT_SESSION_V1':
        if not re.fullmatch(r'[0-9a-f]{32}', fields.get('eaSession','')): raise ValueError('EA_SESSION_INVALID')
        value['accountFingerprint'] = account_fingerprint(fields)
    for i in range(min(int(fields.get('specCount',0)),len(SUPPORTED))):
        prefix = f's{i}'
        value['symbolSpecs'].append({key:(fields[prefix+key] if key=='symbol' else float(fields[prefix+key]))
          for key in ('symbol','tickSize','tickValue','volumeMin','volumeMax','volumeStep')})
    for i in range(min(int(fields.get('positionCount',0)),50)):
        prefix = f'p{i}'
        position = {'strategyMode':fields.get(prefix+'strategyMode','TF2_SCALPING'),'ticket':fields[prefix+'ticket'], 'symbol':fields[prefix+'symbol'], 'side':fields[prefix+'side']}
        position['origin']=fields.get(prefix+'origin','ZENCORE')
        position['positionId']=fields.get(prefix+'positionId',position['ticket'])
        position['setupId']=fields.get(prefix+'setupId')
        position['fillRiskVersion']=fields.get(prefix+'fillRiskVersion')
        if fields.get(prefix+'exitStage')=='CASH_LAYER': position['exitStage']='CASH_LAYER'
        for key in ('tp1','tp2','tp3','initialSl','activeTp'):
            if prefix+key in fields: position[key]=float(fields[prefix+key])
        for key in ('volume','entry','currentPrice','activeSl','profitUsd','openedAt'):
            position[key] = float(fields[prefix+key])
        value['positions'].append(position)
    return value


def broker_metadata(fields, selected_identity, now_ms=None):
    # Separate optional monitor request. Do not add server identity to execution heartbeat.
    heartbeat(fields, selected_identity, now_ms)
    if fields.get('accountBindingVersion') != 'ACCOUNT_SESSION_V1':
        raise ValueError('EA_UPGRADE_REQUIRED')
    return {'version':'MT5_SERVER_MONITOR_V1', 'mt5ServerName':fields['server'],
            'accountFingerprint':account_fingerprint(fields)}


VALIDATION_CODES = frozenset((
 'EA_MASTER_RESET_UPGRADE_REQUIRED','EA_DIRECT_POLICY_UPGRADE_REQUIRED','EA_NATIVE_M3_UPGRADE_REQUIRED','DIRECT_POLICY_REJECTED',
 'ACCOUNT_BINDING_CHANGED','INVALID_MT5_IDENTITY','EA_SESSION_INVALID','ENVELOPE_TOO_LARGE','SIGNATURE_REJECTED','ENVELOPE_MISMATCH','WRONG_POD',
 'INVALID_COMMAND_ID','COMMAND_EXPIRED','CLOCK_SKEW','INVALID_NUMBER',
 'STRATEGY_MODE_REJECTED','TIMEFRAME_MODE_MISMATCH','VOLUME_INVALID','LAYERS_INVALID','TF15_SNAPSHOT_REQUIRED','SYSTEM_CONTRACT_REJECTED',
 'INVALID_SYMBOLS','ANALYSIS_CONTRACT_REJECTED','SYMBOL_REJECTED',
 'ANALYSIS_PRICE_MISMATCH','SIDE_REJECTED','EXIT_POLICY_REJECTED',
 'ACTIONS_REJECTED','ACTION_REJECTED','PERCENT_REJECTED','TYPE_REJECTED',
 'EA_STRATEGY_UPGRADE_REQUIRED','EA_POLICY_UPGRADE_REQUIRED','SERVER_TIME_REQUIRED','CONTROL_STOPPED','FILL_RISK_REJECTED'
))

def validation_code(error):
    if isinstance(error, KeyError): return 'REQUIRED_FIELD_MISSING'
    if isinstance(error, TypeError): return 'INVALID_COMMAND_TYPE'
    code = str(error)
    return code if code in VALIDATION_CODES else 'COMMAND_VALIDATION_FAILED'

def command_server_time(result, request_elapsed_ms):
    value = result.get('serverTime')
    if isinstance(value, bool) or not isinstance(value, (int,float)) or not math.isfinite(value) or value <= 0:
        raise ValueError('SERVER_TIME_REQUIRED')
    # Add the full measured round trip conservatively; never extend the signed deadline.
    return value + max(0, request_elapsed_ms)

