#property strict
#ifndef ZENCORE_SPLIT_ROLE
 #define ZENCORE_SPLIT_ROLE 0
 #define ZENCORE_RELEASE "2.64"
 #property version "2.64"
#else
 #define ZENCORE_RELEASE "2.64"
 #property version "2.64"
#endif
#property description "ZenCore local executor: no WebRequest, DLL or Python API. REAL and DEMO."
#include <Trade/Trade.mqh>
CTrade trade;
const string BTC_ATR_LOCK="BTC_ATR_STEPLOCK_V2";
const string TF3_FIXED_LOCK="TF3_XAU_FIXED_STEPLOCK_V1";
const string SOLID_SPLIT_LOCK="TF1_XAU_FIXED_STEPLOCK_V7";
const string SOLID_SPLIT_FILE="pending-solid-m1.tsv";
const ulong MAGIC=32603231;
const ulong MAGIC15=32601545;
input bool EnableCashBasketStepLock=true;
input string GoldBrokerSymbol="";
input string BitcoinBrokerSymbol="";
enum ZenCoreChartRole{CHART_AUTO=0,CHART_XAUUSD=1,CHART_BTCUSD=2};
input ZenCoreChartRole EntryChartRole=CHART_AUTO;
int registeredRole=0;
long primaryChart=-1;
ulong nextOwnerAttempt=0,nextRegistrationAttempt=0;
bool chartRegistrationReported=false;
string channel,account,server,eaSession,ownerPod,boundMode;
string keys[],values[];
int lockHandle=INVALID_HANDLE;
int splitWorkerLock=INVALID_HANDLE;
ulong nextSplitPulse=0;
bool armed=false;
bool resumePending=false;
bool manualEnabled=false;
string manualPairScope="XAUUSD";
long manualSince=0;
double manualTp1=0,manualTp2=0,manualTp3=0,manualSl=0;
struct ManualAtrSource{string symbol;int handle;};
ManualAtrSource manualAtrSources[];
ulong processingStarted=0;
string enabledSymbols="";
string lastEntryCode="ENTRY_REJECTED";
string canonical[9]={"XAUUSD","EURUSD","GBPUSD","USDJPY","USDCAD","USDCHF","EURJPY","GBPJPY","EURGBP"};
string brokerSymbols[9];

long UtcMs(){return (long)TimeGMT()*1000;}
string Escape(string s){StringReplace(s,"\t"," ");StringReplace(s,"\r"," ");StringReplace(s,"\n"," ");return s;}
string Row(string k,string v){return k+"\t"+Escape(v)+"\n";}
string Num(double x){return DoubleToString(x,10);}
string Hash(string text){
 uchar data[],empty[],result[];
 StringToCharArray(text,data,0,WHOLE_ARRAY,CP_UTF8);
 ArrayResize(data,ArraySize(data)-1);
 if(CryptEncode(CRYPT_HASH_SHA256,data,empty,result)<=0)return "";
 string out="";for(int i=0;i<ArraySize(result);i++)out+=StringFormat("%02x",result[i]);return out;
}
bool WriteAtomic(string name,string content){
 string tmp=channel+"\\"+name+".tmp",dst=channel+"\\"+name;
 int f=FileOpen(tmp,FILE_WRITE|FILE_TXT|FILE_ANSI|FILE_COMMON,0,CP_UTF8);
 if(f==INVALID_HANDLE)return false;
 FileWriteString(f,content);FileFlush(f);FileClose(f);
 return FileMove(tmp,FILE_COMMON,dst,FILE_COMMON|FILE_REWRITE);
}
bool ReadFields(string name){
 ArrayResize(keys,0);ArrayResize(values,0);
 int f=FileOpen(channel+"\\"+name,FILE_READ|FILE_TXT|FILE_ANSI|FILE_COMMON,0,CP_UTF8);
 if(f==INVALID_HANDLE)return false;
 bool valid=true;
 while(!FileIsEnding(f)){
  string line=FileReadString(f);if(line=="")continue;
  int tab=StringFind(line,"\t");if(tab<1){valid=false;break;}
  string k=StringSubstr(line,0,tab),v=StringSubstr(line,tab+1);
  if(StringLen(v)>4096){valid=false;break;}
  for(int i=0;i<ArraySize(keys);i++)if(keys[i]==k)valid=false;
  if(!valid)break;
  int n=ArraySize(keys);if(n>100){valid=false;break;}
  ArrayResize(keys,n+1);ArrayResize(values,n+1);keys[n]=k;values[n]=v;
 }
 FileClose(f);return valid;
}
bool LoadOwnRisk(ulong ticket){
 if(!IsOwn(ticket))return false;
 string symbol=PositionGetString(POSITION_SYMBOL),comment=PositionGetString(POSITION_COMMENT);
 long identifier=PositionGetInteger(POSITION_IDENTIFIER);
 if(ReadFields("fill-risk-"+(string)identifier+".tsv") && Get("symbol")==symbol && (Get("version")=="FILL_PRICE_ATR_V1" || Get("version")=="MT5_FILL_PLAN_V1"))return true;
 int prefix=StringFind(comment,"ZC15:")==0?5:StringFind(comment,"ZC:")==0?3:0;
 return prefix>0 && ReadFields("risk-"+StringSubstr(comment,prefix)+".tsv") && Get("symbol")==symbol;
}
string Get(string key){for(int i=0;i<ArraySize(keys);i++)if(keys[i]==key)return values[i];return "";}
double Val(string key){return StringToDouble(Get(key));}
string Broker(string source){for(int i=0;i<9;i++)if(canonical[i]==source)return brokerSymbols[i];return "";}
string Canonical(string symbol){for(int i=0;i<9;i++)if(brokerSymbols[i]==symbol)return canonical[i];StringToUpper(symbol);return symbol;}
// Symbol resolution: prefer an explicitly chosen Gold chart, never an arbitrary suffix.
bool GoldUsdSymbol(string name){
 string base=SymbolInfoString(name,SYMBOL_CURRENCY_BASE),profit=SymbolInfoString(name,SYMBOL_CURRENCY_PROFIT),upper=name;
 StringToUpper(base);StringToUpper(profit);StringToUpper(upper);
 if(profit!="" && profit!="USD")return false;
 if(base!="")return base=="XAU" && profit=="USD";
 return StringFind(upper,"XAUUSD")>=0 || upper=="GOLD" ||
        StringFind(upper,"GOLD.")==0 || StringFind(upper,"GOLD_")==0 || StringFind(upper,"GOLD-")==0;
}
bool GoldEntryCandidate(string name){
 if(!GoldUsdSymbol(name))return false;
 long mode=SymbolInfoInteger(name,SYMBOL_TRADE_MODE);
 return mode!=SYMBOL_TRADE_MODE_DISABLED && mode!=SYMBOL_TRADE_MODE_CLOSEONLY;
}
void MapSymbols(){
 for(int i=0;i<9;i++){
  brokerSymbols[i]="";
  if(i==0 && GoldBrokerSymbol!=""){if(GoldUsdSymbol(GoldBrokerSymbol)&&SymbolSelect(GoldBrokerSymbol,true))brokerSymbols[i]=GoldBrokerSymbol;continue;}
  if((i!=0 || GoldUsdSymbol(canonical[i])) && SymbolSelect(canonical[i],true)){brokerSymbols[i]=canonical[i];continue;}
  if(i==0 && GoldUsdSymbol(_Symbol) && SymbolSelect(_Symbol,true)){brokerSymbols[i]=_Symbol;continue;}
  string found="";int count=0;
  for(int j=0;j<SymbolsTotal(false);j++){
   string candidate=SymbolName(j,false),upper=candidate;StringToUpper(upper);
   bool matches=i==0?GoldUsdSymbol(candidate):StringFind(upper,canonical[i])>=0;
   long mode=SymbolInfoInteger(candidate,SYMBOL_TRADE_MODE);
   if(matches && (i!=0 || (mode!=SYMBOL_TRADE_MODE_DISABLED && mode!=SYMBOL_TRADE_MODE_CLOSEONLY))){found=candidate;count++;}
  }
  if(count==1 && SymbolSelect(found,true))brokerSymbols[i]=found;
 }
}
// End symbol resolution.
string EntrySymbol(string source){
 if(source=="XAUUSD"){
  string preferred[3];
  preferred[0]=GoldBrokerSymbol;preferred[1]=source;preferred[2]=_Symbol;
  for(int i=0;i<3;i++)
   if(preferred[i]!="" && GoldEntryCandidate(preferred[i]) && SymbolSelect(preferred[i],true))return preferred[i];
  // Select a unique active Gold/USD contract even if the configured override disappeared.
  string found="";int matches=0;
  for(int i=0;i<SymbolsTotal(false);i++){
   string candidate=SymbolName(i,false);
   if(GoldEntryCandidate(candidate)){found=candidate;matches++;}
  }
  if(matches==1 && SymbolSelect(found,true))return found;
  return "";
 }
 // Preserve explicit Gold overrides and canonical aliases for existing profiles.
 string mapped=Broker(source);
 if(mapped!="" && SymbolSelect(mapped,true))return mapped;
 if(SymbolSelect(source,true))return source;
 for(int i=0;i<SymbolsTotal(false);i++){
  string candidate=SymbolName(i,false),upper=candidate;
  StringToUpper(upper);
  if(upper==source && SymbolSelect(candidate,true))return candidate;
 }
 return "";
}
bool IsManual(ulong ticket){
 if(!PositionSelectByTicket(ticket) || (ulong)PositionGetInteger(POSITION_MAGIC)!=0 || !ManualPairSelected(ManualPair(PositionGetString(POSITION_SYMBOL)),manualPairScope) || AccountInfoInteger(ACCOUNT_MARGIN_MODE)!=ACCOUNT_MARGIN_MODE_RETAIL_HEDGING)return false;
 string name="manual-"+(string)PositionGetInteger(POSITION_IDENTIFIER)+".tsv";
 if(!ReadFields(name))return false;
 return Get("podId")==ownerPod && Get("symbol")==PositionGetString(POSITION_SYMBOL) && Get("side")== (PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY?"BUY":"SELL") && MathAbs(Val("entry")-PositionGetDouble(POSITION_PRICE_OPEN))<1e-8;
}
bool IsManaged(ulong ticket){return IsManual(ticket) || IsOwn(ticket);}
bool IsOwn(ulong ticket){return PositionSelectByTicket(ticket) && ((ulong)PositionGetInteger(POSITION_MAGIC)==MAGIC || (ulong)PositionGetInteger(POSITION_MAGIC)==MAGIC15);}
string AccountMode(){long mode=AccountInfoInteger(ACCOUNT_TRADE_MODE);return mode==ACCOUNT_TRADE_MODE_DEMO?"DEMO":mode==ACCOUNT_TRADE_MODE_REAL?"REAL":"UNSUPPORTED";}
bool SupportedAccount(){return AccountMode()!="UNSUPPORTED";}
bool AllowedServer(){return AccountInfoInteger(ACCOUNT_LOGIN)>0 && StringLen(AccountInfoString(ACCOUNT_SERVER))>0;}
bool Permissions(){return account==(string)AccountInfoInteger(ACCOUNT_LOGIN) && server==AccountInfoString(ACCOUNT_SERVER) && AllowedServer() && SupportedAccount() &&
 TerminalInfoInteger(TERMINAL_CONNECTED) && TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) &&
 MQLInfoInteger(MQL_TRADE_ALLOWED) && AccountInfoInteger(ACCOUNT_TRADE_ALLOWED) && AccountInfoInteger(ACCOUNT_TRADE_EXPERT);}
string PermissionReason(){
 if(account!=(string)AccountInfoInteger(ACCOUNT_LOGIN) || server!=AccountInfoString(ACCOUNT_SERVER))return "ACCOUNT_BINDING_CHANGED";
 if(!AllowedServer() || !SupportedAccount())return "ACCOUNT_MODE_REJECTED";
 if(!TerminalInfoInteger(TERMINAL_CONNECTED))return "TERMINAL_OFFLINE";
 if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED))return "TERMINAL_ALGO_DISABLED";
 if(!MQLInfoInteger(MQL_TRADE_ALLOWED))return "EA_ALGO_DISABLED";
 if(!AccountInfoInteger(ACCOUNT_TRADE_ALLOWED))return "ACCOUNT_TRADE_DISABLED";
 if(!AccountInfoInteger(ACCOUNT_TRADE_EXPERT))return "ACCOUNT_EXPERT_DISABLED";
 return "READY";
}
string LeaseReason(string pod,bool requireArmed=true){
 if(!ReadFields("lease.tsv"))return "LEASE_NOT_FOUND";
 if(Get("account")!=account || Get("server")!=server || Get("tradeMode")!=AccountMode() ||
    Get("podId")!=pod || Get("eaSession")!=eaSession)return "LEASE_BINDING_CHANGED";
 if((long)StringToInteger(Get("expiresAt"))<=UtcMs())return "LEASE_EXPIRED";
 if(requireArmed && Get("desiredState")!="ON")return "LEASE_STOPPED";
 return "READY";
}
bool BrokerDone(){uint r=trade.ResultRetcode();return r==TRADE_RETCODE_DONE || r==TRADE_RETCODE_DONE_PARTIAL || r==TRADE_RETCODE_NO_CHANGES;}
double Price(string symbol,double value){double tick=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);if(tick<=0)return 0;return NormalizeDouble(MathRound(value/tick)*tick,(int)SymbolInfoInteger(symbol,SYMBOL_DIGITS));}
bool VolumeValid(string symbol,double value){
 double minv=SymbolInfoDouble(symbol,SYMBOL_VOLUME_MIN),maxv=SymbolInfoDouble(symbol,SYMBOL_VOLUME_MAX),step=SymbolInfoDouble(symbol,SYMBOL_VOLUME_STEP);
 return step>0 && value>=minv-1e-9 && value<=maxv+1e-9 && MathAbs(value/step-MathRound(value/step))<1e-6;
}
void SaveState(){WriteAtomic("state.tsv",Row("armed",(armed||resumePending)?"1":"0")+Row("symbols",enabledSymbols)+Row("ownerPod",ownerPod));}
// Bitcoin symbol resolution.
bool IsBtcUsdSymbol(string symbol){
 string base=SymbolInfoString(symbol,SYMBOL_CURRENCY_BASE),profit=SymbolInfoString(symbol,SYMBOL_CURRENCY_PROFIT);
 StringToUpper(base);StringToUpper(profit);
 if((base!="" && base!="BTC" && base!="XBT") || (profit!="" && profit!="USD"))return false;
 if(base!="" && profit=="USD")return true;
 string name=symbol;StringToUpper(name);
 const string aliases[2]={"BTCUSD","XBTUSD"};
 for(int i=0;i<2;i++){
  string alias=aliases[i];
  if(name==alias || name==alias+"M" || StringFind(name,alias+".")==0 ||
     StringFind(name,alias+"_")==0 || StringFind(name,alias+"-")==0) return true;
 }
 return false;
}
bool BtcEntryCandidate(string symbol){
 if(symbol=="" || !IsBtcUsdSymbol(symbol))return false;
 long mode=SymbolInfoInteger(symbol,SYMBOL_TRADE_MODE);
 return mode!=SYMBOL_TRADE_MODE_DISABLED && mode!=SYMBOL_TRADE_MODE_CLOSEONLY;
}
string BtcEntrySymbol(){
 if(BitcoinBrokerSymbol!="")return BtcEntryCandidate(BitcoinBrokerSymbol) && SymbolSelect(BitcoinBrokerSymbol,true)?BitcoinBrokerSymbol:"";
 if(BtcEntryCandidate(_Symbol) && SymbolSelect(_Symbol,true))return _Symbol;
 if(BtcEntryCandidate("BTCUSD") && SymbolSelect("BTCUSD",true))return "BTCUSD";
 string match="";
 for(int i=0;i<SymbolsTotal(false);i++){
  string candidate=SymbolName(i,false);
  if(!BtcEntryCandidate(candidate))continue;
  if(match!="")return "";
  match=candidate;
 }
 return match!="" && SymbolSelect(match,true)?match:"";
}
// End Bitcoin symbol resolution.
// Direct entries use a chart role registered when the EA starts.
string ChartRoleKey(long chart){return "ZenCore.EntryChart."+(string)chart;}
int SignalChartRole(string source){return source=="XAUUSD"?CHART_XAUUSD:source=="BTCUSD"?CHART_BTCUSD:CHART_AUTO;}
// Recognize the chart name directly, including the suffix shown by Errante.
bool ChartPairName(string name,string stem){
 return name==stem || name==stem+"M" || StringFind(name,stem+".")==0 ||
        StringFind(name,stem+"_")==0 || StringFind(name,stem+"-")==0;
}
int ChartRoleFromName(string name){
 StringToUpper(name);
 if(ChartPairName(name,"XAUUSD") || ChartPairName(name,"GOLD"))return CHART_XAUUSD;
 if(ChartPairName(name,"BTCUSD") || ChartPairName(name,"XBTUSD"))return CHART_BTCUSD;
 return CHART_AUTO;
}
void RegisterEntryChart(){
 if(registeredRole!=CHART_AUTO || GetTickCount64()<nextRegistrationAttempt)return;
 nextRegistrationAttempt=GetTickCount64()+2000;
 int role=ZENCORE_SPLIT_ROLE!=CHART_AUTO?ZENCORE_SPLIT_ROLE:EntryChartRole;
 if(ZENCORE_SPLIT_ROLE!=CHART_AUTO &&
    !(role==CHART_XAUUSD?GoldUsdSymbol(_Symbol):IsBtcUsdSymbol(_Symbol))){
  if(!chartRegistrationReported)Print("ZenCore: SPLIT_WRONG_CHART symbol=",_Symbol);
  chartRegistrationReported=true;return;
 }
 if(role==CHART_AUTO)role=ChartRoleFromName(_Symbol);
 if(role==CHART_AUTO)
  role=IsBtcUsdSymbol(_Symbol)?CHART_BTCUSD:GoldUsdSymbol(_Symbol)?CHART_XAUUSD:CHART_AUTO;
 if(role==CHART_AUTO){
  if(!chartRegistrationReported)Print("ZenCore: ENTRY_CHART_ROLE_REQUIRED symbol=",_Symbol,". Pilih EntryChartRole dalam Inputs EA.");
  chartRegistrationReported=true;
  return;
 }
 string key=ChartRoleKey(ChartID());
 GlobalVariableTemp(key);
 GlobalVariableSet(key,role);
 double storedRole=0;
 if(!GlobalVariableGet(key,storedRole) || storedRole!=role){
  if(!chartRegistrationReported)Print("ZenCore: ENTRY_CHART_REGISTRATION_RETRY symbol=",_Symbol);
  chartRegistrationReported=true;
  return;
 }
 registeredRole=role;
 Print("ZenCore: ENTRY_CHART_READY pair=",role==CHART_BTCUSD?"BTCUSD":"XAUUSD"," symbol=",_Symbol);
}
long DirectEntryChart(string source){
 int role=SignalChartRole(source);
 if(role==CHART_AUTO)return ChartID();
 long selected=-1;
 for(long chart=ChartFirst();chart>=0;chart=ChartNext(chart)){
  int chartRole=chart==ChartID()?registeredRole:(int)GlobalVariableGet(ChartRoleKey(chart));
  if(chartRole!=role)continue;
  if(chart==primaryChart)return chart;
  if(selected<0 || chart<selected)selected=chart;
 }
 return selected;
}
// A split worker may consume only its own direct orders.
int SplitEntryRoute(int role,bool worker,bool direct,string source,bool btcAttached){
 if(role==CHART_BTCUSD)return worker && direct && source=="BTCUSD"?1:0;
 if(role==CHART_XAUUSD && direct && source!="XAUUSD")return source=="BTCUSD" && btcAttached?0:-1;
 return 1;
}
// The BTC terminal owns this registration while its dedicated chart is attached.
string SplitBtcSymbol(bool requireAtr=false){
 int file=FileOpen(channel+"\\split-btc.tsv",FILE_READ|FILE_TXT|FILE_ANSI|FILE_SHARE_READ|FILE_COMMON,0,CP_UTF8);
 if(file==INVALID_HANDLE)return "";
 string line=FileReadString(file);
 FileClose(file);
 int tab=StringFind(line,"\t");
 int pathStart=StringFind(line,"\t",tab+1);
 if(tab<=0 || pathStart<=tab+1)return "";
 int capabilityStart=StringFind(line,"\t",pathStart+1);
 string workerPath=capabilityStart<0?StringSubstr(line,pathStart+1):StringSubstr(line,pathStart+1,capabilityStart-pathStart-1);
 if(workerPath==TerminalInfoString(TERMINAL_DATA_PATH))return "";
 if(requireAtr && (capabilityStart<0 || StringSubstr(line,capabilityStart+1)!=BTC_ATR_LOCK))return "";
 long age=UtcMs()-StringToInteger(StringSubstr(line,0,tab));
 return age>=-2000 && age<=15000?StringSubstr(line,tab+1,pathStart-tab-1):"";
}
string RegisteredChartSymbol(string source){
 if(ZENCORE_SPLIT_ROLE==CHART_XAUUSD){
  if(source=="XAUUSD")return registeredRole==CHART_XAUUSD?_Symbol:"";
  if(source=="BTCUSD")return SplitBtcSymbol();
 }
 long chart=DirectEntryChart(source);
 return chart>=0?ChartSymbol(chart):"";
}
string ManualPair(string symbol){
 if(symbol==RegisteredChartSymbol("BTCUSD") || IsBtcUsdSymbol(symbol))return "BTCUSD";
 if(symbol==RegisteredChartSymbol("XAUUSD") || Canonical(symbol)=="XAUUSD")return "XAUUSD";
 return "";
}
bool ValidManualPairScope(string scope){return scope=="XAUUSD" || scope=="BTCUSD" || scope=="XAUUSD,BTCUSD";}
bool ManualPairSelected(string pair,string scope){return pair!="" && (scope==pair || scope=="XAUUSD,BTCUSD");}
bool IsBtcUsdChart(){return registeredRole==CHART_BTCUSD;}
bool CashLayerAccount(){
 return AccountInfoString(ACCOUNT_CURRENCY)=="USD" &&
        AccountInfoInteger(ACCOUNT_MARGIN_MODE)==ACCOUNT_MARGIN_MODE_RETAIL_HEDGING;
}
bool Heartbeat(){
 if(lockHandle==INVALID_HANDLE)return false;
 bool identity=account==(string)AccountInfoInteger(ACCOUNT_LOGIN) && server==AccountInfoString(ACCOUNT_SERVER);
 string mode=AccountMode();
 string text=Row("writtenAt",(string)UtcMs())+Row("account",(string)AccountInfoInteger(ACCOUNT_LOGIN))+Row("server",AccountInfoString(ACCOUNT_SERVER))+
 Row("manualMarketOrderVersion","MANUAL_MARKET_ORDER_V2")+Row("manualCloseAllVersion","ACCOUNT_POSITIONS_V1")+Row("tf1FixedExitVersion",SOLID_SPLIT_LOCK)+Row("tf3FixedExitVersion",TF3_FIXED_LOCK)+Row("btcAtrExitVersion",(ZENCORE_SPLIT_ROLE==CHART_XAUUSD?SplitBtcSymbol(true)!="":RegisteredChartSymbol("BTCUSD")!="")?BTC_ATR_LOCK:"")+Row("solidSplitVersion","TF1_SOLID_SPLIT_V1")+Row("masterResetVersion","MASTER_RESET_FORCE_V2")+Row("executorPolicyVersion","EXACT_ANALYSIS_V2")+Row("eaVersion",ZENCORE_RELEASE)+Row("splitTerminalMode",ZENCORE_SPLIT_ROLE==CHART_XAUUSD?"XAU_OWNER_V1":"")+Row("m3SolidVersion","NATIVE_SOLID_M3_V1")+Row("directEntryPolicy","PINE_DIRECT_FILL_GAP4_V1")+Row("expandedEntryPolicy","1")+Row("btcUsdChart",IsBtcUsdChart()?"1":"0")+Row("dualPairExecution","1")+Row("entryOwnerChart",(string)primaryChart)+Row("reentryVersion","TF2_POST_CLOSE_HALF_LAYERS_V1")+Row("fillRiskVersion","FILL_PRICE_ATR_V1")+Row("terminalDataPath",TerminalInfoString(TERMINAL_DATA_PATH))+Row("executionArmed",armed?"1":"0")+Row("resumePending",resumePending?"1":"0")+Row("terminalConnected",TerminalInfoInteger(TERMINAL_CONNECTED)?"1":"0")+Row("accountBindingVersion","ACCOUNT_SESSION_V1")+Row("eaSession",eaSession)+Row("accountExecutionVersion","REAL_DEMO_V1")+Row("strategyExecutionVersion","TF2_TF15_V1")+Row("exitPolicyVersion","TF2_TIGHT_SL_3C_V1")+Row("manualExitVersion","MANUAL_PAIR_STEPLOCK_V5")+Row("manualExitEnabled",manualEnabled?"1":"0")+Row("tradeMode",mode)+Row("terminalBuild",(string)TerminalInfoInteger(TERMINAL_BUILD))+
 Row("terminalTradeAllowed",identity && TerminalInfoInteger(TERMINAL_CONNECTED) && TerminalInfoInteger(TERMINAL_TRADE_ALLOWED)?"1":"0")+
 Row("accountTradeAllowed",identity && AccountInfoInteger(ACCOUNT_TRADE_ALLOWED)?"1":"0")+
 Row("expertTradeAllowed",identity && MQLInfoInteger(MQL_TRADE_ALLOWED) && AccountInfoInteger(ACCOUNT_TRADE_EXPERT)?"1":"0");
 if(identity && CashLayerAccount())text+=Row("cashLayerPolicy","USD_TP050_SL200_V1");
 string goldChart=RegisteredChartSymbol("XAUUSD");
 if(goldChart!="")brokerSymbols[0]=goldChart;
 int count=0;
 for(int i=0;i<9;i++){
  string symbol=brokerSymbols[i];if(symbol=="")continue;
  string p="s"+(string)count;
  text+=Row(p+"symbol",canonical[i])+Row(p+"tickSize",Num(SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE)))+
  Row(p+"tickValue",Num(SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_VALUE)))+
  Row(p+"volumeMin",Num(SymbolInfoDouble(symbol,SYMBOL_VOLUME_MIN)))+Row(p+"volumeMax",Num(SymbolInfoDouble(symbol,SYMBOL_VOLUME_MAX)))+
  Row(p+"volumeStep",Num(SymbolInfoDouble(symbol,SYMBOL_VOLUME_STEP)));count++;
 }
 string btcSymbol=RegisteredChartSymbol("BTCUSD");
 if(btcSymbol!=""){
  if(ZENCORE_SPLIT_ROLE==CHART_XAUUSD)SymbolSelect(btcSymbol,true);
  string p="s"+(string)count;
  text+=Row(p+"symbol","BTCUSD")+Row(p+"tickSize",Num(SymbolInfoDouble(btcSymbol,SYMBOL_TRADE_TICK_SIZE)))+
   Row(p+"tickValue",Num(SymbolInfoDouble(btcSymbol,SYMBOL_TRADE_TICK_VALUE)))+
   Row(p+"volumeMin",Num(SymbolInfoDouble(btcSymbol,SYMBOL_VOLUME_MIN)))+
   Row(p+"volumeMax",Num(SymbolInfoDouble(btcSymbol,SYMBOL_VOLUME_MAX)))+
   Row(p+"volumeStep",Num(SymbolInfoDouble(btcSymbol,SYMBOL_VOLUME_STEP)));count++;
 }
 text+=Row("specCount",(string)count);count=0;
 for(int i=0;i<PositionsTotal();i++){
  ulong ticket=PositionGetTicket(i);if(!IsManaged(ticket))continue;
  string symbol=PositionGetString(POSITION_SYMBOL),c=(symbol==btcSymbol || IsBtcUsdSymbol(symbol))?"BTCUSD":Canonical(symbol);if(c=="")continue;
  string p="p"+(string)count;
  string comment=PositionGetString(POSITION_COMMENT);int prefix=StringFind(comment,"ZC15:")==0?5:StringFind(comment,"ZC:")==0?3:0;
  if(prefix>0){
   text+=Row(p+"setupId",StringSubstr(comment,prefix,20));
   if(CashLayerPosition()){
    text+=Row(p+"exitStage","CASH_LAYER")+Row(p+"activeTp",Num(PositionGetDouble(POSITION_TP)))+
          Row(p+"initialSl",Num(PositionGetDouble(POSITION_SL)));
   }else if(LoadOwnRisk(ticket)){
    text+=Row(p+"fillRiskVersion",Get("version"))+Row(p+"tp1",Get("tp1"))+Row(p+"tp2",Get("tp2"))+Row(p+"tp3",Get("tp3"));
    if(Get("sl")!="")text+=Row(p+"initialSl",Get("sl"));
   }
  }else if(IsManual(ticket)){
   text+=Row(p+"tp1",Get("tp1"))+Row(p+"tp2",Get("tp2"))+Row(p+"tp3",Get("tp3"))+Row(p+"initialSl",Get("sl"));
  }
  text+=Row(p+"origin",IsManual(ticket)?"MANUAL":"ZENCORE")+Row(p+"positionId",(string)PositionGetInteger(POSITION_IDENTIFIER))+Row(p+"strategyMode",(ulong)PositionGetInteger(POSITION_MAGIC)==MAGIC15?"TF15_INTRA":"TF2_SCALPING")+Row(p+"ticket",(string)ticket)+Row(p+"symbol",c)+Row(p+"side",PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY?"BUY":"SELL")+
  Row(p+"volume",Num(PositionGetDouble(POSITION_VOLUME)))+Row(p+"entry",Num(PositionGetDouble(POSITION_PRICE_OPEN)))+
  Row(p+"currentPrice",Num(PositionGetDouble(POSITION_PRICE_CURRENT)))+Row(p+"activeSl",Num(PositionGetDouble(POSITION_SL)))+
  Row(p+"profitUsd",Num(PositionGetDouble(POSITION_PROFIT)))+Row(p+"openedAt",(string)(PositionGetInteger(POSITION_TIME)*1000-((long)TimeTradeServer()-(long)TimeGMT())*1000));count++;
 }
 text+=Row("positionCount",(string)count);return WriteAtomic("heartbeat.tsv",text);
}
bool FreshLease(){
 if(!ReadFields("lease.tsv"))return false;
 return Get("account")==account && Get("server")==server && Get("tradeMode")==AccountMode() && Get("podId")==ownerPod && Get("eaSession")==eaSession && (long)StringToInteger(Get("expiresAt"))>UtcMs() && Get("desiredState")=="ON";
}
bool CloseTicket(ulong ticket,double volume){
 if(!IsManaged(ticket))return false;
 trade.SetExpertMagicNumber((ulong)PositionGetInteger(POSITION_MAGIC));
 string symbol=PositionGetString(POSITION_SYMBOL);
 double full=PositionGetDouble(POSITION_VOLUME);
 if(volume>=full-1e-8)return trade.PositionClose(ticket) && BrokerDone();
 if(!VolumeValid(symbol,volume) || !VolumeValid(symbol,full-volume))return false;
 trade.SetTypeFillingBySymbol(symbol);
 if(AccountInfoInteger(ACCOUNT_MARGIN_MODE)==ACCOUNT_MARGIN_MODE_RETAIL_HEDGING)
  return trade.PositionClosePartial(ticket,volume) && BrokerDone();
 // Netting: send a reducing deal with the exact position ticket. No concurrent EA may share this symbol.
 MqlTradeRequest req={};MqlTradeResult res={};
 req.action=TRADE_ACTION_DEAL;req.position=ticket;req.symbol=symbol;req.magic=(ulong)PositionGetInteger(POSITION_MAGIC);req.volume=volume;req.deviation=30;
 bool buy=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY;
 req.type=buy?ORDER_TYPE_SELL:ORDER_TYPE_BUY;req.price=SymbolInfoDouble(symbol,buy?SYMBOL_BID:SYMBOL_ASK);
 long fill=SymbolInfoInteger(symbol,SYMBOL_FILLING_MODE);
 req.type_filling=(fill & SYMBOL_FILLING_FOK)!=0?ORDER_FILLING_FOK:ORDER_FILLING_IOC;
 return OrderSend(req,res) && (res.retcode==TRADE_RETCODE_DONE || res.retcode==TRADE_RETCODE_DONE_PARTIAL);
}
// BEGIN CASH_BASKET_STEPLOCK_V1 — new normal TF1/TF3 setup only.
double CashBasketFloor(double pnl,double previous){
 double lock=-25.0;
 if(pnl>=25.0)lock=21.0;
 else if(pnl>=21.0)lock=18.0;
 else if(pnl>=18.0)lock=16.0;
 else if(pnl>=15.0)lock=12.0;
 else if(pnl>=12.0)lock=9.0;
 else if(pnl>=9.0)lock=6.0;
 else if(pnl>=6.0)lock=3.0;
 else if(pnl>=3.0)lock=0.0;
 return MathMax(previous,lock);
}
bool BasketOwn(ulong ticket,string symbol,string comment,long side){
 return IsOwn(ticket) && (ulong)PositionGetInteger(POSITION_MAGIC)==MAGIC &&
  PositionGetString(POSITION_SYMBOL)==symbol && PositionGetString(POSITION_COMMENT)==comment &&
  PositionGetInteger(POSITION_TYPE)==side;
}
string BasketStateName(string symbol,string comment,long side){
 return "basket-"+StringSubstr(Hash(symbol+"|"+comment+"|"+(string)side),0,32)+".tsv";
}
bool BasketRead(string name,string symbol,string comment,long side,double &floor,bool &closing,string &members){
 if(!ReadFields(name) || Get("version")!="CASH_BASKET_STEPLOCK_V1" || Get("symbol")!=symbol ||
     Get("comment")!=comment || Get("side")!=(string)side)return false;
 floor=Val("floor");closing=Get("closing")=="1";members=Get("members");
 return floor==-25 || floor==-10 || floor==-6 || floor==0 || floor==3 || floor==6 || floor==9 || floor==12 || floor==16 || floor==18 || floor==21;
}
bool BasketWrite(string name,string symbol,string comment,long side,double floor,bool closing,string members){
 return WriteAtomic(name,Row("version","CASH_BASKET_STEPLOCK_V1")+Row("symbol",symbol)+Row("comment",comment)+
  Row("side",(string)side)+Row("floor",Num(floor))+Row("closing",closing?"1":"0")+Row("members",members));
}
bool BasketMarked(ulong ticket){
 if(!IsOwn(ticket) || (ulong)PositionGetInteger(POSITION_MAGIC)!=MAGIC)return false;
 string symbol=PositionGetString(POSITION_SYMBOL),comment=PositionGetString(POSITION_COMMENT);
 long side=PositionGetInteger(POSITION_TYPE);
 if(StringFind(comment,"ZC:")!=0)return false;
 // A corrupted record must never fall back to the old price StepLock.
 return FileIsExist(channel+"\\"+BasketStateName(symbol,comment,side),FILE_COMMON);
}
bool BasketProfitAt(ulong &tickets[],string symbol,bool buy,double quote,double booked,double &pnl,double projectedLot=0,double projectedFill=0){
 pnl=booked;
 for(int i=0;i<ArraySize(tickets);i++){
  if(!PositionSelectByTicket(tickets[i]))return false;
  double value=0;
  if(!OrderCalcProfit(buy?ORDER_TYPE_BUY:ORDER_TYPE_SELL,symbol,PositionGetDouble(POSITION_VOLUME),
      PositionGetDouble(POSITION_PRICE_OPEN),quote,value))return false;
  pnl+=value+PositionGetDouble(POSITION_SWAP);
 }
 if(projectedLot>0){
  double value=0;
  if(projectedFill<=0 || !OrderCalcProfit(buy?ORDER_TYPE_BUY:ORDER_TYPE_SELL,symbol,projectedLot,projectedFill,quote,value))return false;
  pnl+=value;
 }
 return MathIsValidNumber(pnl);
}
// Solve the live cash floor including an optional NEXT layer; never use the Pine price SL.
bool BasketGuardPrice(ulong &tickets[],string symbol,bool buy,double floor,double booked,double &target,double projectedLot=0,double projectedFill=0){
 target=0;
 MqlTick q;if(!SymbolInfoTick(symbol,q))return false;
 double now=buy?q.bid:q.ask,unit=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);
 if(now<=0 || unit<=0)return false;
 double nowP;if(!BasketProfitAt(tickets,symbol,buy,now,booked,nowP,projectedLot,projectedFill) || nowP<=floor)return false;
 double step=unit,edge=now,edgeP=nowP;
 for(int k=0;k<48 && edgeP>floor;k++){
  edge=buy?MathMax(unit,now-step):now+step;
  if(!BasketProfitAt(tickets,symbol,buy,edge,booked,edgeP,projectedLot,projectedFill))return false;
  if(buy && edge<=unit && edgeP>floor)return false;
  step*=2;
 }
 if(edgeP>floor)return false;
 double safe=now,unsafe=edge;
 for(int i=0;i<48;i++){
  double mid=(safe+unsafe)*0.5,p=0;
  if(!BasketProfitAt(tickets,symbol,buy,mid,booked,p,projectedLot,projectedFill))return false;
  if(p>=floor)safe=mid;else unsafe=mid;
 }
 target=Price(symbol,(buy?MathCeil(safe/unit-1e-8):MathFloor(safe/unit+1e-8))*unit);
 double distance=MathMax(SymbolInfoInteger(symbol,SYMBOL_TRADE_STOPS_LEVEL),SymbolInfoInteger(symbol,SYMBOL_TRADE_FREEZE_LEVEL))*SymbolInfoDouble(symbol,SYMBOL_POINT);
 if(target<=0 || (buy?target>=q.bid-distance:target<=q.ask+distance))return false;
 return true;
}
// Shared broker SL is a backup estimate; the synthetic cash floor is authoritative.
bool BasketBrokerGuard(ulong &tickets[],string symbol,bool buy,double floor,double booked,bool strict=false){
 double target=0; if(!BasketGuardPrice(tickets,symbol,buy,floor,booked,target))return false;
 double unit=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);bool ok=true;
 for(int i=0;i<ArraySize(tickets);i++){
  if(!PositionSelectByTicket(tickets[i])){ok=false;continue;}
  if(MathAbs(PositionGetDouble(POSITION_SL)-target)<unit*0.5 && PositionGetDouble(POSITION_TP)==0)continue;
  if(!strict && !ProtectionAttemptAllowed(tickets[i])){ok=false;continue;}
  trade.SetExpertMagicNumber(MAGIC);
  if(!trade.PositionModify(tickets[i],target,0) || !BrokerDone()){
   ok=false;Print("ZenCore BASKET_BROKER_GUARD_PENDING ticket=",tickets[i]," target=",Num(target)," floor=",Num(floor));
  }
 }
 return ok;
}
// Include booked commission/swap/fees and any already-closed member, exactly once.
bool BasketBooked(string members,double &booked,bool &brokerStopTriggered){
 booked=0;brokerStopTriggered=false;
 if(members=="")return true;
 string ids[];int count=StringSplit(members,124,ids);
 for(int i=0;i<count;i++){
  long id=StringToInteger(ids[i]);if(id<=0 || !HistorySelectByPosition((ulong)id))return false;
  for(int j=0;j<HistoryDealsTotal();j++){
   ulong deal=HistoryDealGetTicket(j);if(deal==0)return false;
   if(HistoryDealGetInteger(deal,DEAL_REASON)==DEAL_REASON_SL && HistoryDealGetInteger(deal,DEAL_ENTRY)!=DEAL_ENTRY_IN)brokerStopTriggered=true;
   booked+=HistoryDealGetDouble(deal,DEAL_PROFIT)+HistoryDealGetDouble(deal,DEAL_SWAP)+
           HistoryDealGetDouble(deal,DEAL_COMMISSION)+HistoryDealGetDouble(deal,DEAL_FEE);
  }
 }
 return MathIsValidNumber(booked);
}
// Initial broker stop is derived from current members plus the next quoted fill,
// not a per-layer allocation or a legacy fixed price stop.
bool BasketInitialGuard(string symbol,string comment,long side,double lot,double quote,double &target){
 string name=BasketStateName(symbol,comment,side),members="";
 double floor=-25,booked=0;bool closing=false,brokerStopped=false;
 if(lot<=0 || !BasketRead(name,symbol,comment,side,floor,closing,members) || closing)return false;
 ulong tickets[];
 for(int i=PositionsTotal()-1;i>=0;i--){
  ulong t=PositionGetTicket(i);if(!BasketOwn(t,symbol,comment,side))continue;
  int n=ArraySize(tickets);ArrayResize(tickets,n+1);tickets[n]=t;
  string id=(string)PositionGetInteger(POSITION_IDENTIFIER);
  if(StringFind("|"+members+"|","|"+id+"|")<0)members+=(members==""?"":"|")+id;
 }
 if(!BasketBooked(members,booked,brokerStopped) || brokerStopped)return false;
 return BasketGuardPrice(tickets,symbol,side==POSITION_TYPE_BUY,floor,booked,target,lot,quote);
}
// Returns true when the basket is closing/unavailable; callers must not add layers.
bool ManageCashBasketUnlocked(string symbol,string comment,long side,bool updateBroker,bool strictGuard,bool advance){
 string name=BasketStateName(symbol,comment,side),members="";
 double floor=-25;bool closing=false;
 if(!BasketRead(name,symbol,comment,side,floor,closing,members)){
  Print("ZenCore BASKET_STATE_INVALID ",name);return true;
 }
 if(AccountInfoString(ACCOUNT_CURRENCY)!="USD" || !Permissions())return true;
 ulong tickets[];double floating=0;string previousMembers=members;
 for(int i=PositionsTotal()-1;i>=0;i--){
  ulong t=PositionGetTicket(i);if(!BasketOwn(t,symbol,comment,side))continue;
  int n=ArraySize(tickets);ArrayResize(tickets,n+1);tickets[n]=t;
  floating+=PositionGetDouble(POSITION_PROFIT)+PositionGetDouble(POSITION_SWAP);
  string id=(string)PositionGetInteger(POSITION_IDENTIFIER);
  if(StringFind("|"+members+"|","|"+id+"|")<0)members+=(members==""?"":"|")+id;
 }
 if(ArraySize(tickets)==0)return closing;
 // Persist member identities before calculating realized P/L and fees.
 if(members!=previousMembers && !BasketWrite(name,symbol,comment,side,floor,closing,members)){
  Print("ZenCore BASKET_MEMBERS_SAVE_FAILED ",name);return true;
 }
 double booked=0;bool brokerStopTriggered=false;
 if(!BasketBooked(members,booked,brokerStopTriggered))return true;
 double pnl=floating+booked;
 if(!MathIsValidNumber(pnl))return true;
 double next=advance?CashBasketFloor(pnl,floor):floor;
 bool mustClose=closing || brokerStopTriggered || pnl<=floor;
 bool newlyClosing=mustClose && !closing;
 if(next!=floor || mustClose!=closing){
  if(!BasketWrite(name,symbol,comment,side,next,mustClose,members)){
   Print("ZenCore BASKET_LOCK_SAVE_FAILED ",name);
   // Attempt a risk exit instead of operating with an unpersisted floor.
   mustClose=true;
  }
  if(next>floor)Print("ZenCore CASH_BASKET_LOCK USD=",Num(next)," pnl=",Num(pnl)," setup=",comment);
  floor=next;closing=mustClose;
 }
 if(closing){
  if(newlyClosing)Print("ZenCore CASH_BASKET_EXIT reason=",brokerStopTriggered?"BROKER_SL":pnl<=floor?"CASH_FLOOR":"CLOSE_LATCH"," floor=",Num(floor)," pnl=",Num(pnl)," setup=",comment);
  for(int i=0;i<ArraySize(tickets);i++){
   ulong t=tickets[i];if(!BasketOwn(t,symbol,comment,side))continue;
   if(ProtectionAttemptAllowed(t) && !CloseTicket(t,PositionGetDouble(POSITION_VOLUME)))
    Print("ZenCore CASH_BASKET_CLOSE_PENDING ticket=",t);
  }
  return true;
 }
 if(updateBroker && !BasketBrokerGuard(tickets,symbol,side==POSITION_TYPE_BUY,floor,booked,strictGuard) && strictGuard){
  Print("ZenCore CASH_BASKET_GUARD_NOT_CONFIRMED floor=",Num(floor)," setup=",comment);
  return true; // Stop adding exposure until the actual common guard is confirmed.
 }
 return false;
}
// Serialize updates between the main owner and a secondary entry chart.
bool ManageCashBasket(string symbol,string comment,long side,bool updateBroker=true,bool strictGuard=false,bool advance=true){
 string mutex=channel+"\\"+BasketStateName(symbol,comment,side)+".lck";
 int handle=FileOpen(mutex,FILE_READ|FILE_WRITE|FILE_BIN|FILE_COMMON);
 if(handle==INVALID_HANDLE)return true;
 bool stopped=ManageCashBasketUnlocked(symbol,comment,side,updateBroker,strictGuard,advance);
 FileClose(handle);
 return stopped;
}
// END CASH_BASKET_STEPLOCK_V1
bool CashLayerPosition(){
 string comment=PositionGetString(POSITION_COMMENT);
 int length=StringLen(comment);
 return length>=3 && StringSubstr(comment,length-3)==":LR" &&
        (StringFind(comment,"ZC:")==0 || StringFind(comment,"ZC15:")==0);
}
bool CloseGroup(string symbol,int percent,ulong scope=0,bool chartStop=false,bool preserveCashLayers=false){
 ulong tickets[];double total=0;
 for(int i=0;i<PositionsTotal();i++){
  ulong t=PositionGetTicket(i);if(!IsOwn(t) || (scope!=0 && (ulong)PositionGetInteger(POSITION_MAGIC)!=scope) || (symbol!="" && PositionGetString(POSITION_SYMBOL)!=symbol))continue;
  if(preserveCashLayers && CashLayerPosition())continue;
  if(chartStop && LoadOwnRisk(t) && Get("version")=="MT5_FILL_PLAN_V1")continue;
  if(percent==50 && FileIsExist(channel+"\\half-"+(string)PositionGetInteger(POSITION_IDENTIFIER)+".done",FILE_COMMON))continue;
  int n=ArraySize(tickets);ArrayResize(tickets,n+1);tickets[n]=t;total+=PositionGetDouble(POSITION_VOLUME);
 }
 if(total<=0)return true;
 double remaining=total;
 if(percent==50){
  double step=SymbolInfoDouble(symbol,SYMBOL_VOLUME_STEP),minv=SymbolInfoDouble(symbol,SYMBOL_VOLUME_MIN);
  if(step<=0)return false;
  remaining=MathMin(total-minv,MathCeil((total*0.5-1e-9)/step)*step);
  if(remaining<minv-1e-9)return false;
  // Persist once-only intent before any partial close; interruption must not repeat it.
  for(int i=0;i<ArraySize(tickets);i++){
   if(!IsOwn(tickets[i]))continue;
   if(!WriteAtomic("half-"+(string)PositionGetInteger(POSITION_IDENTIFIER)+".done","intent"))return false;
  }
 }
 for(int i=0;i<ArraySize(tickets) && remaining>1e-8;i++){
  if(!IsOwn(tickets[i]))return false;
  double v=MathMin(remaining,PositionGetDouble(POSITION_VOLUME));
  if(!CloseTicket(tickets[i],v))return false;remaining-=v;
 }
 return remaining<1e-8;
}
bool MoveGroup(string symbol,string kind,double target,ulong scope=0){
 bool ok=true;
 for(int i=0;i<PositionsTotal();i++){
  ulong ticket=PositionGetTicket(i);if(!IsOwn(ticket) || (scope!=0 && (ulong)PositionGetInteger(POSITION_MAGIC)!=scope) || PositionGetString(POSITION_SYMBOL)!=symbol)continue;
  if(BasketMarked(ticket) || CashLayerPosition() || (LoadOwnRisk(ticket) && Get("version")=="MT5_FILL_PLAN_V1"))continue; // Per-ticket locks are managed locally.
  double old=PositionGetDouble(POSITION_SL),sl=Price(symbol,kind=="MOVE_SL_ENTRY"?PositionGetDouble(POSITION_PRICE_OPEN):target);
  bool buy=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY;
  if((ulong)PositionGetInteger(POSITION_MAGIC)==MAGIC && LoadOwnRisk(ticket) && Get("exitLockVersion")=="PINE_STEPLOCK_150_TP3_PLUS3_V1"){
   double fill=PositionGetDouble(POSITION_PRICE_OPEN);MqlTick tick;
   sl=Price(symbol,buy?MathMax(sl,fill):MathMin(sl,fill));
   if(!SymbolInfoTick(symbol,tick) || (buy?tick.bid<=fill:tick.ask>=fill))continue;
  }
  if(sl<=0){ok=false;continue;}
  if(old>0 && (buy?sl<=old+1e-9:sl>=old-1e-9))continue;
  if(!(trade.PositionModify(ticket,sl,PositionGetDouble(POSITION_TP)) && BrokerDone()))ok=false;
 }
 return ok;
}
bool RejectEntry(string code){lastEntryCode=code;return false;}
// BTCUSD TF2 uses a fixed strategy pip of 10 price units.
const double BTC_TF2_PIP=10.0;
bool BtcPipTargets(string symbol,bool buy,double fill,double &tp1,double &tp2,double &tp3,double &tp3Lock){
 double tick=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);
 if(tick<=0 || fill<=0)return false;
 double sign=buy?1.0:-1.0;
 tp1=Price(symbol,fill+sign*15*BTC_TF2_PIP);
 tp2=Price(symbol,fill+sign*25*BTC_TF2_PIP);
 tp3=Price(symbol,fill+sign*40*BTC_TF2_PIP);
 double lockTicks=(fill+sign*70*BTC_TF2_PIP)/tick;
 // The last StepLock stage requires a candle beyond TP3 plus 30 pips.
 tp3Lock=Price(symbol,(buy?MathFloor(lockTicks+1e-8)+1:MathCeil(lockTicks-1e-8)-1)*tick);
 return buy?fill<tp1 && tp1<tp2 && tp2<tp3 && tp3<tp3Lock:
            tp3Lock>0 && tp3Lock<tp3 && tp3<tp2 && tp2<tp1 && tp1<fill;
}
// Pure price rules: also exercised by the offline native regression harness.
bool Tf2EntryPriceAllowed(bool buy,double quote,double tp1){
 return quote>0 && tp1>0 && (buy?quote<tp1:quote>tp1);
}
double ExecutionStop(bool buy,double price,double distance,double tickSize){
 if(price<=0 || distance<=0 || tickSize<=0)return 0;
 double ticks=(price+(buy?-distance:distance))/tickSize;
 // Round toward entry if the broker cannot represent the requested offset.
 return (buy?MathCeil(ticks-1e-8):MathFloor(ticks+1e-8))*tickSize;
}
bool Tf2EntryRiskAllowed(bool buy,double fill,double sl,double maximumRisk){
 double risk=buy?fill-sl:sl-fill;
 return fill>0 && sl>0 && maximumRisk>0 && maximumRisk<=4.0 && risk>0 && risk<=maximumRisk+1e-8;
}
bool PineEntryGapAllowed(string signalSymbol,double quote,double pineEntry){
 return MathIsValidNumber(quote) && MathIsValidNumber(pineEntry) && quote>0 && pineEntry>0 &&
        (signalSymbol=="BTCUSD" || MathAbs(quote-pineEntry)<4.0-1e-8);
}
double ExecutionTarget(double fill,double planEntry,double target){return fill+(target-planEntry);}
// End pure TF2 entry price rules.
// OnTimer cannot run again while Entry is waiting for synchronous broker calls.
void PulseEntryHeartbeat(ulong &lastPulse){
 ulong now=GetTickCount64();
 if(now-lastPulse>=2000 && Heartbeat())lastPulse=now;
}
bool RetryableEntryRejection(uint code,ulong deal,ulong order){
 return deal==0 && order==0 &&
  (code==TRADE_RETCODE_REQUOTE || code==TRADE_RETCODE_PRICE_CHANGED ||
   code==TRADE_RETCODE_PRICE_OFF || code==TRADE_RETCODE_TOO_MANY_REQUESTS);
}
const double CASH_LAYER_TP=0.50;
const double CASH_LAYER_SL=2.00;
bool CashLayerLevels(string symbol,bool buy,double lot,double fill,double &sl,double &tp){
 double tick=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);
 if(tick<=0 || fill<=0 || lot<=0)return false;
 ENUM_ORDER_TYPE type=buy?ORDER_TYPE_BUY:ORDER_TYPE_SELL;
 double sign=buy?1.0:-1.0;
 double span=MathMin(100.0,MathFloor(fill/tick/2.0));
 if(span<1)return false;
 double loss=0,gain=0;
 if(!OrderCalcProfit(type,symbol,lot,fill,fill-sign*span*tick,loss) || loss>=0 ||
    !OrderCalcProfit(type,symbol,lot,fill,fill+sign*span*tick,gain) || gain<=0)return false;
 double rawSl=(fill-sign*tick*span*CASH_LAYER_SL/-loss)/tick;
 double rawTp=(fill+sign*tick*span*CASH_LAYER_TP/gain)/tick;
 sl=Price(symbol,(buy?MathCeil(rawSl-1e-8):MathFloor(rawSl+1e-8))*tick);
 tp=Price(symbol,(buy?MathCeil(rawTp-1e-8):MathFloor(rawTp+1e-8))*tick);
 if(sl<=0 || tp<=0 || (buy?sl>=fill || tp<=fill:sl<=fill || tp>=fill))return false;
 return OrderCalcProfit(type,symbol,lot,fill,sl,loss) && loss<0 && loss>=-CASH_LAYER_SL-1e-7 &&
        OrderCalcProfit(type,symbol,lot,fill,tp,gain) && gain>=CASH_LAYER_TP-1e-7;
}
bool Entry(string c,string symbol,string side,double lot,int layers,double entry,double sl,double tp1,double tp2,double tp3,string id,bool tightTf2=false,string strategyMode="TF2_SCALPING",bool fillAnchor=false,double riskAtr=0,string exitLockVersion="",string executionTf="",bool directEntry=false,bool cashLayer=false,long commandExpiresAt=0,bool splitContinuation=false){
 lastEntryCode="ENTRY_REJECTED";
 if(cashLayer && (!directEntry || tightTf2 || fillAnchor || !CashLayerAccount()))return RejectEntry("CASH_LAYER_ACCOUNT_OR_POLICY_UNSUPPORTED");
 if(!directEntry && c!="XAUUSD")return RejectEntry("SYMBOL_REJECTED");
 if(strategyMode!="TF2_SCALPING" && strategyMode!="TF15_INTRA")return RejectEntry("STRATEGY_MODE_INVALID");
 if(strategyMode=="TF15_INTRA" && tightTf2)return RejectEntry("TIMEFRAME_POLICY_MISMATCH");
 ulong lastPulse=GetTickCount64();
 Heartbeat();
 ulong entryScope=strategyMode=="TF15_INTRA"?MAGIC15:MAGIC;
 trade.SetExpertMagicNumber(entryScope);
 if(!armed)return RejectEntry("ENTRY_STOPPED");
 if(!directEntry && StringFind(","+enabledSymbols+",",","+c+",")<0)return RejectEntry("SYMBOL_DISABLED");
 if(!Permissions())return RejectEntry(PermissionReason());
 string leaseCode=LeaseReason(ownerPod);if(leaseCode!="READY")return RejectEntry(leaseCode);
 if(layers<1)return RejectEntry("LAYERS_INVALID");
 const int quoteRetryDelayMs=200;
 const int quoteRetryLimit=4000/quoteRetryDelayMs;
 if(directEntry){
  if((c=="BTCUSD" || c=="XAUUSD") && StringFind(","+enabledSymbols+",",","+c+",")<0)return RejectEntry("SYMBOL_DISABLED");
  // Process has routed this signal to its registered EA instance.
  symbol=_Symbol;
  if(c=="XAUUSD")brokerSymbols[0]=symbol;
 }
 if(symbol=="")return RejectEntry("MT5_SYMBOL_UNRESOLVED");
 if((!directEntry || cashLayer) && !VolumeValid(symbol,lot))return RejectEntry("VOLUME_INVALID");
 if(side!="BUY" && side!="SELL")return RejectEntry("SIDE_REJECTED");
 bool buy=side=="BUY";
 bool guardedTf2=strategyMode=="TF2_SCALPING" && (executionTf=="1" || executionTf=="2") && !fillAnchor && !tightTf2 && exitLockVersion=="PINE_STEPLOCK_150_TP3_PLUS3_V1";
 bool fillTf15=strategyMode=="TF15_INTRA" && executionTf=="15" && (exitLockVersion=="PINE_STEPLOCK_BE_TF15_V1" || exitLockVersion=="PINE_STEPLOCK_150_TP3_PLUS3_V1");
 bool solidRetest=exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V6";
 if(solidRetest && !directEntry)return RejectEntry("EXIT_POLICY_REJECTED");
 bool fixedTf3=exitLockVersion==TF3_FIXED_LOCK;
 bool fixedTf1=solidRetest || exitLockVersion==SOLID_SPLIT_LOCK || exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V1" || exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V2" || exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V3" || exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V4" || exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V5";
 bool fixedTimeframe=fixedTf3?executionTf=="3":executionTf=="1" || (executionTf=="3" && exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V5");
 if((fixedTf1 || fixedTf3) && (c!="XAUUSD" || !fixedTimeframe || strategyMode!="TF2_SCALPING" || cashLayer || fillAnchor || tightTf2))
  return RejectEntry("EXIT_POLICY_REJECTED");
 bool fillPlan=directEntry || guardedTf2 || fillTf15 || fixedTf1 || fixedTf3;
 bool btcAtr=exitLockVersion==BTC_ATR_LOCK;
 if(btcAtr && (!directEntry || c!="BTCUSD" || (executionTf!="1" && executionTf!="3") || strategyMode!="TF2_SCALPING" || cashLayer || fillAnchor || tightTf2))
  return RejectEntry("EXIT_POLICY_REJECTED");
 double btcUnit=MathAbs(tp1-entry);
 if(btcAtr && (btcUnit<=0 || MathAbs(MathAbs(sl-entry)-btcUnit)>1e-6 || MathAbs(MathAbs(tp2-entry)-2*btcUnit)>1e-6 ||
               MathAbs(MathAbs(tp3-entry)-3*btcUnit)>1e-6 || (!buy && entry<=6*btcUnit)))
  return RejectEntry("ENTRY_PLAN_INVALID");
 bool btcPip=!btcAtr && !cashLayer && ZENCORE_SPLIT_ROLE==0 && directEntry && c=="BTCUSD" && strategyMode=="TF2_SCALPING";
 if(btcPip)exitLockVersion="BTC_TF2_PIP_STEPLOCK_V1";

 const double guardRisk=4.0;
 double stopDistance=fixedTf3?4.5:fixedTf1?3.0:btcPip?30*BTC_TF2_PIP:directEntry?MathAbs(entry-sl):guardedTf2?guardRisk:MathAbs(entry-sl);
 double entryTickSize=fillPlan?SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE):0;
 if(fillAnchor && (strategyMode!="TF2_SCALPING" || tightTf2 || !MathIsValidNumber(riskAtr) || riskAtr<=0))return RejectEntry("FILL_RISK_REJECTED");
 // Per-position targets require hedging; netting merges the layers/fill prices.
 if(fillAnchor && AccountInfoInteger(ACCOUNT_MARGIN_MODE)!=ACCOUNT_MARGIN_MODE_RETAIL_HEDGING)return RejectEntry("FILL_REENTRY_HEDGING_REQUIRED");
 if(entry<=0 || ((directEntry || !guardedTf2) && (sl<=0 || (buy?sl>=entry:sl<=entry))) || !(buy?(entry<tp1 && tp1<tp2 && tp2<tp3):(entry>tp1 && tp1>tp2 && tp2>tp3)))return RejectEntry("ENTRY_PLAN_INVALID");
 bool netting=AccountInfoInteger(ACCOUNT_MARGIN_MODE)!=ACCOUNT_MARGIN_MODE_RETAIL_HEDGING;
 string orderComment=(strategyMode=="TF15_INTRA"?"ZC15:":"ZC:")+StringSubstr(id,0,20);
 if(cashLayer)orderComment+=":LR";
 bool cashBasket=EnableCashBasketStepLock && directEntry && !cashLayer && !fillAnchor && !tightTf2 &&
   strategyMode=="TF2_SCALPING" && (executionTf=="1" || executionTf=="3") && (c=="XAUUSD" || c=="BTCUSD");
 long basketSide=buy?POSITION_TYPE_BUY:POSITION_TYPE_SELL;
 if(cashBasket && AccountInfoString(ACCOUNT_CURRENCY)!="USD")return RejectEntry("CASH_BASKET_USD_ACCOUNT_REQUIRED");
 long netPositionId=0;
 double netVolume=0,netEntry=0;
 if(netting && PositionSelect(symbol)){
  if(!splitContinuation || !IsOwn(PositionGetInteger(POSITION_TICKET)) ||
     (ulong)PositionGetInteger(POSITION_MAGIC)!=entryScope || PositionGetString(POSITION_COMMENT)!=orderComment ||
     (PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY)!=buy)return RejectEntry("NETTING_POSITION_CONFLICT");
  netPositionId=PositionGetInteger(POSITION_IDENTIFIER);
  netEntry=PositionGetDouble(POSITION_PRICE_OPEN);
  netVolume=PositionGetDouble(POSITION_VOLUME);
 }
 for(int i=0;i<PositionsTotal();i++){
  ulong ticket=PositionGetTicket(i);if(!directEntry && IsOwn(ticket) && (ulong)PositionGetInteger(POSITION_MAGIC)==entryScope && PositionGetString(POSITION_SYMBOL)==symbol &&
   (PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY)!=buy)return RejectEntry("OPPOSITE_POSITION_EXISTS");
 }
 // A netting merge or second setup would lose setup-level metadata: refuse rather than close unrelated trades.
 if(!directEntry){
  for(int j=0;j<PositionsTotal();j++){ulong existing=PositionGetTicket(j);if(IsOwn(existing) && (ulong)PositionGetInteger(POSITION_MAGIC)==entryScope && PositionGetString(POSITION_SYMBOL)==symbol)return RejectEntry("SETUP_POSITION_EXISTS");}
  if(tightTf2)sl=entry+(sl-entry)*0.8; // Only an explicitly signed legacy preset may shrink SL.
 }
 trade.SetTypeFillingBySymbol(symbol);sl=Price(symbol,sl);
 MqlTick tick;
 // Analysis owns entry qualification. Broker stop-distance and quote checks remain.
 double distance=SymbolInfoInteger(symbol,SYMBOL_TRADE_STOPS_LEVEL)*SymbolInfoDouble(symbol,SYMBOL_POINT);
 if(tightTf2 && !WriteAtomic("tf2-"+StringSubstr(id,0,20)+".tsv",Row("symbol",symbol)+Row("openedServerAt",(string)TimeCurrent())+Row("tp1",Num(tp1))+Row("side",side)+Row("touched","0")))return RejectEntry("RISK_FILE_WRITE_FAILED");
 // Store chart targets locally so StepLock survives a TradingView/feed outage.
 if(!fillPlan && !WriteAtomic("risk-"+StringSubstr(id,0,20)+".tsv",Row("symbol",symbol)+Row("side",side)+Row("entry",Num(entry))+Row("executionTimeframe",executionTf)+Row("exitLockVersion",exitLockVersion)+Row("tp1",Num(tp1))+Row("tp2",Num(tp2))+Row("tp3",Num(tp3))))return RejectEntry("RISK_FILE_WRITE_FAILED");
 if(cashBasket){
  string basketName=BasketStateName(symbol,orderComment,basketSide);
  if(!FileIsExist(channel+"\\"+basketName,FILE_COMMON)){
   if(!BasketWrite(basketName,symbol,orderComment,basketSide,-25,false,""))return RejectEntry("CASH_BASKET_STATE_WRITE_FAILED");
  }else if(!splitContinuation)return RejectEntry("CASH_BASKET_REPLAY");
 }
 for(int i=0;i<layers;i++){
  if(cashBasket && (i>0 || splitContinuation) && ManageCashBasket(symbol,orderComment,basketSide,false,false,false))
   return RejectEntry("CASH_BASKET_STOPPED");
  int quoteRetries=0,brokerRetries=0;
  while(true){
   if((solidRetest || exitLockVersion==SOLID_SPLIT_LOCK) && commandExpiresAt>0 && UtcMs()>=commandExpiresAt)return RejectEntry(i>0?"SETUP_PARTIAL":"COMMAND_EXPIRED");
   if(IsStopped())return RejectEntry(i>0?"SETUP_PARTIAL":"ENTRY_STOPPED");
   PulseEntryHeartbeat(lastPulse);
   if(!Permissions())return RejectEntry(i>0?"SETUP_PARTIAL":PermissionReason());
   leaseCode=LeaseReason(ownerPod);if(leaseCode!="READY")return RejectEntry(i>0?"SETUP_PARTIAL":leaseCode);
   if(!SymbolInfoTick(symbol,tick) || tick.ask<=0 || tick.bid<=0){
    if(directEntry && quoteRetries++<quoteRetryLimit){Sleep(quoteRetryDelayMs);continue;}
    return RejectEntry("QUOTE_NOT_READY");
   }
   if(fillPlan){
    double quote=buy?tick.ask:tick.bid;
    if(solidRetest && MathAbs(quote-entry)>1e-8){
     if(i==0 && quoteRetries++<quoteRetryLimit){Sleep(quoteRetryDelayMs);continue;}
     return RejectEntry(i>0?"SETUP_PARTIAL":"WAIT_SOLID_PRICE");
    }
    if(directEntry && !PineEntryGapAllowed(c,quote,entry))return RejectEntry(i>0?"PARTIAL_PINE_ENTRY_GAP_4USD":"PINE_ENTRY_GAP_4USD");
    if(!directEntry && guardedTf2 && !Tf2EntryPriceAllowed(buy,quote,tp1))return RejectEntry(i>0?"TF2_PARTIAL_ENTRY_PAST_TP1":"TF2_ENTRY_PAST_TP1");
    if(!cashLayer && !cashBasket){
     sl=Price(symbol,ExecutionStop(buy,quote,stopDistance,entryTickSize));
     double quoteRisk=buy?quote-sl:sl-quote;
     if(sl<=0 || quoteRisk<=0 || quoteRisk>stopDistance+1e-8)return RejectEntry("EXECUTION_SL_INVALID");
    }
   }
   // No TP3 broker close: EXIT-STEPLOCK moves SL at TP3; Analysis owns close decisions.
   if(btcPip){
    double previewTp1,previewTp2,previewTp3,previewLock;
    if(!BtcPipTargets(symbol,buy,buy?tick.ask:tick.bid,previewTp1,previewTp2,previewTp3,previewLock))
     return RejectEntry(i>0?"SETUP_PARTIAL":"BTC_PIP_TARGET_INVALID");
   }
   double initialSl=fillAnchor?Price(symbol,(buy?tick.ask:tick.bid)+(buy?-1:1)*.75*riskAtr):sl;
   if(cashBasket && !BasketInitialGuard(symbol,orderComment,basketSide,lot,buy?tick.ask:tick.bid,initialSl))
    return RejectEntry("CASH_BASKET_INITIAL_GUARD_UNAVAILABLE");
   double initialTp=0;
   if(cashLayer && !CashLayerLevels(symbol,buy,lot,buy?tick.ask:tick.bid,initialSl,initialTp))
    return RejectEntry(i>0?"SETUP_PARTIAL":"CASH_LAYER_LEVELS_UNAVAILABLE");
   if(cashLayer && (buy?initialTp<=tick.bid+distance:initialTp>=tick.ask-distance))
    return RejectEntry(i>0?"SETUP_PARTIAL":"CASH_LAYER_BROKER_DISTANCE");
   if(netting){
    bool hasPosition=PositionSelect(symbol);
    if((hasPosition && (!directEntry || netPositionId==0 ||
        PositionGetInteger(POSITION_IDENTIFIER)!=netPositionId ||
        MathAbs(PositionGetDouble(POSITION_VOLUME)-netVolume)>1e-8 ||
        MathAbs(PositionGetDouble(POSITION_PRICE_OPEN)-netEntry)>1e-8 ||
        (ulong)PositionGetInteger(POSITION_MAGIC)!=entryScope ||
        (PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY)!=buy)) ||
       (!hasPosition && netPositionId!=0))return RejectEntry("NETTING_POSITION_CONFLICT");
    if(hasPosition && !cashBasket){
     // Preserve the existing stop while the broker adds this layer.
     double existingSl=PositionGetDouble(POSITION_SL);
     if(existingSl>0)initialSl=existingSl;
    }
   }
   // Check the stop sent to the broker. For later netting layers this is
   // the position's existing stop, which can be valid even if the new quote-based stop is too close.
   if((cashLayer || !guardedTf2 || fillAnchor) && (buy?initialSl>=tick.bid-distance:initialSl<=tick.ask+distance))
    return RejectEntry(cashLayer?(i>0?"SETUP_PARTIAL":"CASH_LAYER_BROKER_DISTANCE"):"BROKER_STOP_DISTANCE");
   if(directEntry && !netting){
    // Only layers from this command can coexist within a strategy and symbol.
    for(int j=PositionsTotal()-1;j>=0;j--){
     ulong existing=PositionGetTicket(j);
     if(IsOwn(existing) && (ulong)PositionGetInteger(POSITION_MAGIC)==entryScope &&
        PositionGetString(POSITION_SYMBOL)==symbol && ((i==0 && !splitContinuation) || PositionGetString(POSITION_COMMENT)!=orderComment))
      return RejectEntry(i>0?"SETUP_PARTIAL":"SETUP_POSITION_EXISTS");
    }
   }
   bool sent=buy?trade.Buy(lot,symbol,0,initialSl,initialTp,orderComment):trade.Sell(lot,symbol,0,initialSl,initialTp,orderComment);
   if(sent && BrokerDone() && trade.ResultVolume()>0)break;
   uint retcode=trade.ResultRetcode();
   if(!directEntry || trade.ResultVolume()>0 ||
      !RetryableEntryRejection(retcode,trade.ResultDeal(),trade.ResultOrder()) || brokerRetries++>=2)
    return RejectEntry(i>0?"SETUP_PARTIAL":"BROKER_ENTRY_REJECTED");
   Sleep(retcode==TRADE_RETCODE_TOO_MANY_REQUESTS?750:250);
  }
  double filledVolume=trade.ResultVolume(),dealPrice=trade.ResultPrice();
  bool partial=MathAbs(filledVolume-lot)>1e-8;
  if(partial && !fillPlan)return RejectEntry("SETUP_PARTIAL");
  if(fillPlan){
   ulong deal=trade.ResultDeal(),filledTicket=0;long identifier=0;
   if(HistoryDealSelect(deal)){
    identifier=HistoryDealGetInteger(deal,DEAL_POSITION_ID);
    dealPrice=HistoryDealGetDouble(deal,DEAL_PRICE);
   }
   for(int j=PositionsTotal()-1;j>=0;j--){ulong t=PositionGetTicket(j);if(IsOwn(t) && PositionGetInteger(POSITION_IDENTIFIER)==identifier){filledTicket=t;break;}}
   if(filledTicket==0)return RejectEntry("EXECUTION_FILL_LOOKUP_FAILED");
   if(netting && (PositionGetString(POSITION_SYMBOL)!=symbol ||
       (PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY)!=buy ||
       (netPositionId!=0 && identifier!=netPositionId)))return RejectEntry("NETTING_POSITION_CONFLICT");
   double fill=PositionGetDouble(POSITION_PRICE_OPEN),currentSl=PositionGetDouble(POSITION_SL);
   bool addingNetLayer=netting && netPositionId!=0;
   if(addingNetLayer && MathAbs(PositionGetDouble(POSITION_VOLUME)-netVolume-filledVolume)>1e-8)
    return RejectEntry("NETTING_POSITION_CONFLICT");
   if(directEntry && (!PineEntryGapAllowed(c,dealPrice,entry) || (solidRetest && MathAbs(dealPrice-entry)>1e-8))){
    if(!CloseTicket(filledTicket,filledVolume))Print("ZenCore FILL_GAP_CLOSE_PENDING ticket=",filledTicket);
    return RejectEntry(solidRetest?"FILL_SOLID_PRICE_MISMATCH":"FILL_PINE_ENTRY_GAP_4USD");
   }
   if(cashLayer){
    double cashSl=0,cashTp=0,volume=PositionGetDouble(POSITION_VOLUME);
    bool protectedLayer=CashLayerPosition() && CashLayerLevels(symbol,buy,volume,fill,cashSl,cashTp);
    if(protectedLayer && (MathAbs(cashSl-currentSl)>1e-8 || MathAbs(cashTp-PositionGetDouble(POSITION_TP))>1e-8))
     protectedLayer=trade.PositionModify(filledTicket,cashSl,cashTp) && BrokerDone();
    if(!protectedLayer){
     if(!CloseTicket(filledTicket,volume))Print("ZenCore CASH_LAYER_CLOSE_PENDING ticket=",filledTicket);
     return RejectEntry(i>0?"SETUP_PARTIAL":"CASH_LAYER_PROTECTION_FAILED");
    }
    PulseEntryHeartbeat(lastPulse);
    if(partial)return RejectEntry("SETUP_PARTIAL");
    continue;
   }
   double safeSl=cashBasket?currentSl:Price(symbol,ExecutionStop(buy,fill,stopDistance,entryTickSize));
   double t1=0,t2=0,t3=0,lockTrigger=0;
   bool targetsReady=true;
   if(btcPip)targetsReady=BtcPipTargets(symbol,buy,fill,t1,t2,t3,lockTrigger);
   else{
    t1=Price(symbol,ExecutionTarget(fill,entry,tp1));
    t2=Price(symbol,ExecutionTarget(fill,entry,tp2));
    t3=Price(symbol,ExecutionTarget(fill,entry,tp3));
    targetsReady=buy?fill<t1 && t1<t2 && t2<t3:t3>0 && fill>t1 && t1>t2 && t2>t3;
   }
   if(btcAtr){
    double sign=buy?1.0:-1.0,t4=Price(symbol,fill+sign*btcUnit*4),t5=Price(symbol,fill+sign*btcUnit*5),extension=Price(symbol,fill+sign*btcUnit*6);
    targetsReady=targetsReady && extension>0 && sign*(t4-t3)>0 && sign*(t5-t4)>0 && sign*(extension-t5)>0;
   }
   double fillRisk=buy?fill-safeSl:safeSl-fill;
   bool protectedFill=targetsReady && (!guardedTf2 || directEntry || Tf2EntryPriceAllowed(buy,fill,tp1)) &&
     safeSl>0 && (cashBasket || (fillRisk>0 && fillRisk<=stopDistance+1e-8));
   // Keep the previous plan on disk until the new broker stop is confirmed.
   bool stopChanged=false;
   double brokerSl=splitContinuation && addingNetLayer && currentSl>0?(buy?MathMax(safeSl,currentSl):MathMin(safeSl,currentSl)):safeSl;
   if(protectedFill && !cashBasket && MathAbs(brokerSl-currentSl)>1e-8){
    stopChanged=trade.PositionModify(filledTicket,brokerSl,0) && BrokerDone();
    protectedFill=stopChanged;
   }
   if(protectedFill)protectedFill=WriteAtomic("fill-risk-"+(string)identifier+".tsv",Row("version","MT5_FILL_PLAN_V1")+Row("symbol",symbol)+Row("side",side)+Row("entry",Num(fill))+Row("executionTimeframe",executionTf)+Row("exitLockVersion",exitLockVersion)+Row("sl",Num(safeSl))+Row("tp1",Num(t1))+Row("tp2",Num(t2))+Row("tp3",Num(t3))+(btcPip?Row("tp3LockTrigger",Num(lockTrigger)):"")+(btcAtr?Row("btcAtrUnit",Num(btcUnit)):""));
   if(!protectedFill){
    if(addingNetLayer && stopChanged && !(trade.PositionModify(filledTicket,currentSl,0) && BrokerDone()))
     Print("ZenCore PRIOR_STOP_RESTORE_PENDING ticket=",filledTicket);
    if(!CloseTicket(filledTicket,filledVolume))Print("ZenCore EXECUTION_PLAN_CLOSE_PENDING ticket=",filledTicket);
    return RejectEntry("EXECUTION_PLAN_REJECTED");
   }
   if(netting){
    netPositionId=identifier;
    netEntry=fill;
    netVolume+=filledVolume;
   }
  }
  if(cashBasket && ManageCashBasket(symbol,orderComment,basketSide,true,true,i==layers-1 || partial))
   return RejectEntry("CASH_BASKET_STOPPED_OR_PENDING");
  PulseEntryHeartbeat(lastPulse);
  if(partial)return RejectEntry("SETUP_PARTIAL");
  if(fillAnchor){
   ulong deal=trade.ResultDeal(),ticket=0;long identifier=0;
   if(HistoryDealSelect(deal))identifier=HistoryDealGetInteger(deal,DEAL_POSITION_ID);
   for(int j=PositionsTotal()-1;j>=0;j--){ulong t=PositionGetTicket(j);if(IsOwn(t) && PositionGetInteger(POSITION_IDENTIFIER)==identifier){ticket=t;break;}}
   if(ticket==0)return RejectEntry("FILL_POSITION_LOOKUP_FAILED");
   double fill=PositionGetDouble(POSITION_PRICE_OPEN),sign=buy?1:-1;
   double s=Price(symbol,fill-sign*.75*riskAtr),t1=Price(symbol,fill+sign*MathMin(.5*riskAtr,2.0)),t2=Price(symbol,fill+sign*riskAtr),t3=Price(symbol,fill+sign*1.5*riskAtr);
   if(s<=0 || !(buy?s<fill && fill<t1 && t1<t2 && t2<t3:s>fill && fill>t1 && t1>t2 && t2>t3)){
    CloseTicket(ticket,PositionGetDouble(POSITION_VOLUME));return RejectEntry("FILL_TICK_RANGE_INVALID");
   }
   bool saved=WriteAtomic("fill-risk-"+(string)identifier+".tsv",Row("version","FILL_PRICE_ATR_V1")+Row("symbol",symbol)+Row("side",side)+Row("entry",Num(fill))+Row("atr",Num(riskAtr))+Row("sl",Num(s))+Row("tp1",Num(t1))+Row("tp2",Num(t2))+Row("tp3",Num(t3)));
   if(!saved || !trade.PositionModify(ticket,s,0) || !BrokerDone()){
    if(!CloseTicket(ticket,PositionGetDouble(POSITION_VOLUME)))Print("ZenCore FILL_RISK_CLOSE_PENDING ticket=",ticket);
    return RejectEntry("FILL_RISK_INSTALL_FAILED");
   }
  }
 }
 return true;
}
struct SolidSplitBatch{
 string id,symbol,side,pod;
 long bar;
 double lot,entry;
 int totalLayers;
};
bool LoadSolidSplit(SolidSplitBatch &batch){
 if(!ReadFields(SOLID_SPLIT_FILE))return false;
 batch.id=Get("id");batch.symbol=Get("symbol");batch.side=Get("side");batch.pod=Get("pod");
 batch.bar=StringToInteger(Get("bar"));batch.lot=Val("lot");batch.entry=Val("entry");
 batch.totalLayers=(int)StringToInteger(Get("layers"));
 return ValidId(batch.id) && batch.symbol!="" && (batch.side=="BUY" || batch.side=="SELL") &&
        batch.bar>0 && batch.lot>0 && batch.entry>8 && batch.totalLayers>0;
}
bool IsSolidSplitPosition(ulong ticket,const SolidSplitBatch &batch){
 return IsOwn(ticket) && (ulong)PositionGetInteger(POSITION_MAGIC)==MAGIC &&
        PositionGetString(POSITION_SYMBOL)==batch.symbol &&
        PositionGetString(POSITION_COMMENT)=="ZC:"+StringSubstr(batch.id,0,20) &&
        (PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY)==(batch.side=="BUY");
}
double SolidSplitVolume(const SolidSplitBatch &batch){
 double volume=0;
 for(int i=PositionsTotal()-1;i>=0;i--){
  ulong ticket=PositionGetTicket(i);
  if(IsSolidSplitPosition(ticket,batch))volume+=PositionGetDouble(POSITION_VOLUME);
 }
 return volume;
}
bool CancelSolidSplit(const SolidSplitBatch &batch){
 if(!Permissions())return false;
 double earlyVolume=(batch.totalLayers/2)*batch.lot;
 if(SolidSplitVolume(batch)>earlyVolume+1e-8){
  Print("ZenCore: SOLID_SPLIT_POSITION_CHANGED; check MT5 symbol ",batch.symbol);
  return false;
 }
 for(int i=PositionsTotal()-1;i>=0;i--){
  ulong ticket=PositionGetTicket(i);
  if(IsSolidSplitPosition(ticket,batch))CloseTicket(ticket,PositionGetDouble(POSITION_VOLUME));
 }
 return SolidSplitVolume(batch)<1e-8 && FileDelete(channel+"\\"+SOLID_SPLIT_FILE,FILE_COMMON);
}
void ManageSolidSplit(){
 if(!FileIsExist(channel+"\\"+SOLID_SPLIT_FILE,FILE_COMMON))return;
 int dispatchLock=FileOpen(channel+"\\entry-dispatch.lock",FILE_WRITE|FILE_BIN|FILE_COMMON);
 if(dispatchLock==INVALID_HANDLE)return;
 SolidSplitBatch batch;
 if(LoadSolidSplit(batch) && UtcMs()>=batch.bar+75000)CancelSolidSplit(batch);
 FileClose(dispatchLock);
}
bool ExecuteSolidSplit(string phase,long bar,string symbol,string side,double lot,int layers,double entry,double sl,double tp1,double tp2,double tp3,string id,long expiresAt){
 long now=UtcMs();
 if(bar<=0 || bar%60000!=0 || symbol=="" || (side!="BUY" && side!="SELL"))
  return RejectEntry("SOLID_SPLIT_POLICY_REJECTED");
 SolidSplitBatch batch;
 bool exists=FileIsExist(channel+"\\"+SOLID_SPLIT_FILE,FILE_COMMON);
 int earlyLayers=layers/2;
 if(phase=="EARLY"){
  if(exists || now<bar || now>=bar+60000 || !armed || !Permissions() ||
     LeaseReason(ownerPod)!="READY" || layers<1 || !VolumeValid(symbol,lot))
   return RejectEntry("SOLID_SPLIT_EARLY_NOT_READY");
  if(!WriteAtomic(SOLID_SPLIT_FILE,Row("id",id)+Row("symbol",symbol)+Row("side",side)+Row("pod",ownerPod)+
     Row("bar",(string)bar)+Row("lot",Num(lot))+Row("entry",Num(entry))+Row("layers",(string)layers)))
   return RejectEntry("SOLID_SPLIT_WRITE_FAILED");
  if(earlyLayers==0)return true;
  bool opened=Entry("XAUUSD",symbol,side,lot,earlyLayers,entry,sl,tp1,tp2,tp3,id,false,"TF2_SCALPING",false,0,SOLID_SPLIT_LOCK,"1",true,false,expiresAt);
  if(!opened && LoadSolidSplit(batch))CancelSolidSplit(batch);
  return opened;
 }
 if(!exists || !LoadSolidSplit(batch) || batch.bar!=bar || batch.symbol!=symbol ||
    batch.side!=side || batch.pod!=ownerPod || MathAbs(batch.entry-entry)>1e-8 || now<bar+60000 || now>=bar+75000)
  return RejectEntry("SOLID_SPLIT_PARENT_MISSING");
 if(phase=="ABORT")return CancelSolidSplit(batch);
 if(phase!="CONFIRM" || !armed || !Permissions() || LeaseReason(ownerPod)!="READY")
  return RejectEntry("SOLID_SPLIT_CONFIRM_NOT_READY");
 earlyLayers=batch.totalLayers/2;
 if(MathAbs(SolidSplitVolume(batch)-earlyLayers*batch.lot)>1e-8)
  return RejectEntry("SOLID_SPLIT_EARLY_CHANGED");
 // Consume confirmation durably before sending any remainder, including after restart.
 if(!FileDelete(channel+"\\"+SOLID_SPLIT_FILE,FILE_COMMON))return RejectEntry("SOLID_SPLIT_WRITE_FAILED");
 return Entry("XAUUSD",symbol,side,batch.lot,batch.totalLayers-earlyLayers,entry,sl,tp1,tp2,tp3,batch.id,false,"TF2_SCALPING",false,0,SOLID_SPLIT_LOCK,"1",true,false,expiresAt,earlyLayers>0);
}
// Persistent per-setup policy. Runs during entry pauses and SYSTEM_STOP as well.
void ManageTf2Timeout(){
 if(account!=(string)AccountInfoInteger(ACCOUNT_LOGIN) || server!=AccountInfoString(ACCOUNT_SERVER) || !Permissions())return;
 string processed="|";
 for(int i=PositionsTotal()-1;i>=0;i--){
  ulong ticket=PositionGetTicket(i);if(!IsOwn(ticket))continue;
  string comment=PositionGetString(POSITION_COMMENT),symbol=PositionGetString(POSITION_SYMBOL);
  if(BasketMarked(ticket) || CashLayerPosition() || StringFind(comment,"ZC:")!=0)continue;
  string suffix=StringSubstr(comment,3),name="tf2-"+suffix+".tsv";
  if(StringFind(processed,"|"+suffix+"|")>=0)continue;processed+=suffix+"|";
  if(!ReadFields(name) || Get("symbol")!=symbol || Get("touched")=="1")continue;
  datetime opened=(datetime)StringToInteger(Get("openedServerAt"));double target=Val("tp1");string side=Get("side");bool buy=side=="BUY";
  if(opened<=0 || target<=0 || (side!="BUY" && side!="SELL"))continue;
  MqlTick ticks[];
  int n=CopyTicksRange(symbol,ticks,COPY_TICKS_INFO,(ulong)opened*1000,(ulong)TimeCurrent()*1000+999);
  // Without tick history, do not assume TP1 was never touched. Retry after history sync.
  if(n<=0)continue;
  bool touched=false;
  for(int j=0;j<n;j++){double px=buy?ticks[j].bid:ticks[j].ask;if(px>0 && (buy?px>=target:px<=target)){touched=true;break;}}
  if(touched){WriteAtomic(name,Row("symbol",symbol)+Row("openedServerAt",(string)opened)+Row("tp1",Num(target))+Row("side",side)+Row("touched","1"));continue;}
  MqlRates rates[];int count=CopyRates(symbol,PERIOD_M2,opened,TimeCurrent(),rates),complete=0;
  for(int j=0;j<count;j++)if(rates[j].time>=opened && rates[j].time+120<=TimeCurrent())complete++;
  if(complete<3)continue;
  for(int j=PositionsTotal()-1;j>=0;j--){
   ulong own=PositionGetTicket(j);if(!IsOwn(own) || PositionGetString(POSITION_SYMBOL)!=symbol || PositionGetString(POSITION_COMMENT)!=comment)continue;
   if(!CloseTicket(own,PositionGetDouble(POSITION_VOLUME)))Print("ZenCore TF2 timeout: close retry pending.");
  }
 }
}
void Result(string id,string status,string code){
 string detail="";if(status!="EXECUTED"){detail=(code=="BROKER_ENTRY_REJECTED"||code=="SETUP_PARTIAL")?"retcode="+(string)trade.ResultRetcode()+"; "+code:code;Print("ZenCore rejected id=",id," code=",code," ",detail);}
 if(WriteAtomic(id+".result",Row("id",id)+Row("status",status)+Row("code",code)+Row("detail",detail)+Row("brokerOrderId",(string)trade.ResultOrder())+Row("eaProcessingMs",(string)(GetTickCount64()-processingStarted))))
  FileDelete(channel+"\\command.tsv",FILE_COMMON);
 Heartbeat();
}
bool ValidId(string id){
 if(StringLen(id)!=36)return false;
 for(int i=0;i<36;i++){
  ushort x=StringGetCharacter(id,i);
  if(i==8 || i==13 || i==18 || i==23){if(x!='-')return false;}
  else if(!((x>='0' && x<='9') || (x>='a' && x<='f')))return false;
 }
 return true;
}
// Broker SL remains installed even when this EA/PC is offline. Local StepLock
// needs a running connected terminal, but never needs a TradingView heartbeat.
ulong protectionTickets[],protectionTryAt[];
bool ProtectionAttemptAllowed(ulong ticket){
 ulong now=GetTickCount64();
 for(int i=0;i<ArraySize(protectionTickets);i++)if(protectionTickets[i]==ticket){if(now-protectionTryAt[i]<500)return false;protectionTryAt[i]=now;return true;}
 int n=ArraySize(protectionTickets);if(n<128){ArrayResize(protectionTickets,n+1);ArrayResize(protectionTryAt,n+1);protectionTickets[n]=ticket;protectionTryAt[n]=now;}
 return true;
}
// Use the last completed broker candle for the position's execution timeframe.
double ClosedStepLockQuote(string symbol,ENUM_TIMEFRAMES timeframe,long openedAt,bool useExecutableSide,bool buy){
 MqlRates closedBars[];
 if(CopyRates(symbol,timeframe,1,1,closedBars)!=1)return 0;
 long closedAt=(long)closedBars[0].time+PeriodSeconds(timeframe);
 if(closedAt>TimeCurrent() || closedAt<=openedAt || closedBars[0].close<=0)return 0;
 if(!useExecutableSide)return closedBars[0].close;
 // Chart closes may be Bid prices. Use the actual last Bid/Ask tick of the candle for BTC.
 static string cachedSymbol="";
 static long cachedClose=0;
 static ENUM_TIMEFRAMES cachedTimeframe=PERIOD_CURRENT;
 static ulong retryAt=0;
 static MqlTick lastTick;
 ulong now=GetTickCount64();
 if(cachedSymbol!=symbol || cachedClose!=closedAt || cachedTimeframe!=timeframe){
  cachedSymbol=symbol;cachedClose=closedAt;cachedTimeframe=timeframe;retryAt=0;
  lastTick.bid=0;lastTick.ask=0;
 }
 if(lastTick.bid>0 && lastTick.ask>0)return buy?lastTick.bid:lastTick.ask;
 if(now<retryAt)return 0;
 retryAt=now+1000;
 MqlTick quotes[];
 int count=CopyTicksRange(symbol,quotes,COPY_TICKS_INFO,(ulong)closedBars[0].time*1000,(ulong)closedAt*1000-1);
 if(count<=0)return 0;
 lastTick=quotes[count-1];
 return buy?lastTick.bid:lastTick.ask;
}
void ManageLocalStepLock(){
 if(!Permissions())return;
 string basketsSeen="|";
 for(int i=PositionsTotal()-1;i>=0;i--){
  ulong ticket=PositionGetTicket(i);if(!IsOwn(ticket))continue;
  if(BasketMarked(ticket)){
   string bs=PositionGetString(POSITION_SYMBOL),bc=PositionGetString(POSITION_COMMENT);
   long sd=PositionGetInteger(POSITION_TYPE);string bn=BasketStateName(bs,bc,sd);
   if(StringFind(basketsSeen,"|"+bn+"|")<0){
    basketsSeen+=bn+"|";ManageCashBasket(bs,bc,sd);
   }
   continue;
  }
  if(CashLayerPosition()){
   double profit=PositionGetDouble(POSITION_PROFIT);
   if(profit>=CASH_LAYER_TP || profit<=-CASH_LAYER_SL)CloseTicket(ticket,PositionGetDouble(POSITION_VOLUME));
   continue;
  }
  string comment=PositionGetString(POSITION_COMMENT),symbol=PositionGetString(POSITION_SYMBOL);
  int prefix=StringFind(comment,"ZC15:")==0?5:StringFind(comment,"ZC:")==0?3:0;
  if(prefix==0 || !LoadOwnRisk(ticket))continue;
  bool fillAnchor=Get("version")=="FILL_PRICE_ATR_V1";
  bool pineLock=Get("exitLockVersion")=="PINE_STEPLOCK_150_TP3_PLUS3_V1";
  string exitLockVersion=Get("exitLockVersion");
  bool fixedTf3=exitLockVersion==TF3_FIXED_LOCK;
  bool btcAtr=exitLockVersion==BTC_ATR_LOCK;
  bool lockTp1AtTp2=btcAtr || fixedTf3 || exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V4" || exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V5" || exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V6" || exitLockVersion==SOLID_SPLIT_LOCK;
  bool revisedTargets=lockTp1AtTp2 || Get("exitLockVersion")=="TF1_XAU_FIXED_STEPLOCK_V3";
  bool fiveTargets=revisedTargets || Get("exitLockVersion")=="TF1_XAU_FIXED_STEPLOCK_V2";
  bool fixedTf1=fiveTargets || Get("exitLockVersion")=="TF1_XAU_FIXED_STEPLOCK_V1";
  bool tf15Be=prefix==5 && Get("exitLockVersion")=="PINE_STEPLOCK_BE_TF15_V1";double planEntry=Val("entry");
  bool buy=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY;
  if(Get("symbol")!=symbol || Get("side")!=(buy?"BUY":"SELL"))continue;
  double t1=Val("tp1"),t2=Val("tp2"),t3=Val("tp3"),entry=PositionGetDouble(POSITION_PRICE_OPEN);
  bool btcCandleLock=Get("exitLockVersion")=="BTC_TF2_PIP_STEPLOCK_V1" || Get("exitLockVersion")=="BTC_TF2_CASH_STEPLOCK_V2";
  string executionTf=Get("executionTimeframe"),phase=Get("solidSplitPhase");
  // Older TF1 Pine Direct fills lack a timeframe. Keep legacy risk files on M2.
  bool untaggedTf1=executionTf=="" && prefix==3 && Get("version")=="MT5_FILL_PLAN_V1" &&
                   (pineLock || Get("exitLockVersion")=="BTC_TF2_PIP_STEPLOCK_V1");
  ENUM_TIMEFRAMES lockTimeframe=executionTf=="3"?PERIOD_M3:(executionTf=="1" || untaggedTf1)?PERIOD_M1:PERIOD_M2;
  bool cashTargets=btcCandleLock || Get("exitLockVersion")=="BTC_TF2_CASH_STEPLOCK_V1";
  double lockTrigger=Val("tp3LockTrigger"),btcUnit=Val("btcAtrUnit");
  if(btcAtr && btcUnit<=0)continue;
  bool candleLock=pineLock || btcCandleLock;
  bool ordered=buy?(cashTargets?t1<=t2 && t2<=t3:t1<t2 && t2<t3):
                   (cashTargets?t1>=t2 && t2>=t3:t1>t2 && t2>t3);
  if(t1<=0 || !ordered)continue;
  MqlTick tick;if(!SymbolInfoTick(symbol,tick))continue;
  double quote=buy?tick.bid:tick.ask,target=0;
  if(fixedTf1 && quote<=0)continue;
  if((pineLock || tf15Be) && planEntry>0)entry=planEntry;
  string stageFile="lock-"+(string)PositionGetInteger(POSITION_IDENTIFIER)+".tsv";
  int stage=0;
  if(ReadFields(stageFile) && Get("symbol")==symbol && Get("side")== (buy?"BUY":"SELL"))stage=(int)Val("stage");
  double decisionQuote=candleLock?ClosedStepLockQuote(symbol,lockTimeframe,(long)PositionGetInteger(POSITION_TIME),btcCandleLock,buy):quote;
  int observed=decisionQuote<=0?0:buy?(decisionQuote>=t3?3:decisionQuote>=t2?2:decisionQuote>=t1?1:0):(decisionQuote<=t3?3:decisionQuote<=t2?2:decisionQuote<=t1?1:0);
  double sign=buy?1.0:-1.0;
  // The policy version defines TP4 and TP5 as fixed offsets from this fill.
  double t4=0,t5=0;
  if(fiveTargets){
   t4=Price(symbol,entry+sign*(btcAtr?btcUnit*4:fixedTf3?8.0:revisedTargets?6.0:5.0));
   double tp5Distance=btcAtr?btcUnit*5:fixedTf3?10.0:revisedTargets?8.0:7.0;
   t5=Price(symbol,entry+sign*tp5Distance);
   double extension=Price(symbol,entry+sign*(tp5Distance+(btcAtr?btcUnit:3.0)));
   if(sign*(quote-extension)>=-1e-8)observed=6;
   else if(sign*(quote-t5)>=-1e-8)observed=5;
   else if(sign*(quote-t4)>=-1e-8)observed=4;
  }else if(fixedTf1 && (buy?quote>=t3+3.0-1e-8:quote<=t3-3.0+1e-8))observed=4;
  if(pineLock){
   if(decisionQuote>0 && (buy?decisionQuote>t3+3.0:decisionQuote<t3-3.0))observed=4;
   if(observed==1 && (buy?decisionQuote<=entry+1.50:decisionQuote>=entry-1.50))observed=0;
  }
  if(btcCandleLock && decisionQuote>0){
   if(lockTrigger>0 && (buy?decisionQuote>=lockTrigger:decisionQuote<=lockTrigger))observed=4;
   else if(observed==1 && decisionQuote==t1)observed=0;
  }
  if(observed>stage){stage=observed;if(!WriteAtomic(stageFile,Row("symbol",symbol)+Row("side",buy?"BUY":"SELL")+Row("stage",(string)stage)))continue;}
  if(fillAnchor && stage>=1){
   string half="half-"+(string)PositionGetInteger(POSITION_IDENTIFIER)+".done";
   double full=PositionGetDouble(POSITION_VOLUME),step=SymbolInfoDouble(symbol,SYMBOL_VOLUME_STEP),volume=step>0?MathFloor(full*.5/step)*step:0;
   if(!FileIsExist(channel+"\\"+half,FILE_COMMON) && VolumeValid(symbol,volume) && VolumeValid(symbol,full-volume)){
    if(!WriteAtomic(half,"intent"))continue;
    if(!CloseTicket(ticket,volume))Print("ZenCore FILL_PARTIAL_CLOSE_FAILED ticket=",ticket);
    if(!IsOwn(ticket))continue;
   }
  }
  if(fiveTargets){
   target=stage>=6?t5:stage==5?t4:stage==4?t3:stage==3?t2:stage==2?(lockTp1AtTp2?t1:t2):stage==1?entry:0;
  }else if((candleLock || fixedTf1) && stage>=4)target=t3;else if(stage==3)target=fixedTf1?t1:t2;else if(stage==2)target=t1;else if(stage==1)target=pineLock?entry+(buy?1.50:-1.50):entry;
  if(pineLock && target>0){
   // A Pine reference reached TP1 before this account filled. Never convert
   // that reference lock into a loss-making stop or a forced market close.
   double actualEntry=PositionGetDouble(POSITION_PRICE_OPEN);
   target=buy?MathMax(target,actualEntry):MathMin(target,actualEntry);
   if(buy?quote<=actualEntry:quote>=actualEntry)continue;
  }
  if(target<=0)continue;
  double old=PositionGetDouble(POSITION_SL),sl=Price(symbol,target);
  if(sl<=0 || (old>0 && (buy?sl<=old:sl>=old)))continue;
  if(!fiveTargets && !ProtectionAttemptAllowed(ticket))continue;
  // The level was already observed. If broker freeze/delay prevented installing
  // it and price crossed back through it, close this owned position only.
  // TP2 can be touched at the exact requested stop price. Arm the lock
  // on that tick; an adverse move can trigger a market exit before SL installs.
  bool sameLevelTrigger=fiveTargets && !lockTp1AtTp2 && (stage==2 || stage==3);
  bool lockBreached=sameLevelTrigger?sign*(quote-sl)<-1e-8:candleLock?(decisionQuote>0 && (buy?decisionQuote<=sl:decisionQuote>=sl)):(buy?quote<=sl:quote>=sl);
  if(lockBreached){
   if((!fiveTargets || ProtectionAttemptAllowed(ticket)) && !CloseTicket(ticket,PositionGetDouble(POSITION_VOLUME)))
    Print("ZenCore LOCK_EXIT_PENDING retcode=",trade.ResultRetcode());
   continue;
  }
  double distance=MathMax(SymbolInfoInteger(symbol,SYMBOL_TRADE_STOPS_LEVEL),SymbolInfoInteger(symbol,SYMBOL_TRADE_FREEZE_LEVEL))*SymbolInfoDouble(symbol,SYMBOL_POINT);
  if(buy?sl>=tick.bid-distance:sl<=tick.ask+distance)continue;
  if(fiveTargets && !ProtectionAttemptAllowed(ticket))continue;
  if(!trade.PositionModify(ticket,sl,PositionGetDouble(POSITION_TP)) || !BrokerDone())Print("ZenCore local StepLock pending ticket=",ticket," retcode=",trade.ResultRetcode());
 }
}

bool ValidManualDistances(double t1,double t2,double t3,double sl){return MathIsValidNumber(t1)&&MathIsValidNumber(t2)&&MathIsValidNumber(t3)&&MathIsValidNumber(sl)&&t1>0&&t2>t1&&t3>t2&&sl>0;}
bool SaveManualConfig(){return WriteAtomic("manual-config.tsv",Row("version","MANUAL_TF2_EXIT_V3")+Row("podId",ownerPod)+Row("enabled",manualEnabled?"1":"0")+Row("since",(string)manualSince)+Row("pairScope",manualPairScope)+Row("tp1",Num(manualTp1))+Row("tp2",Num(manualTp2))+Row("tp3",Num(manualTp3))+Row("sl",Num(manualSl)));}
bool ManualLease(){
 if(!ReadFields("lease.tsv"))return false;
 return Get("account")==account && Get("server")==server && Get("tradeMode")==AccountMode() && Get("podId")==ownerPod && Get("eaSession")==eaSession && (long)StringToInteger(Get("expiresAt"))>UtcMs();
}
void ManualWarning(string code,ulong ticket){static ulong lastWarning=0;ulong now=GetTickCount64();if(now-lastWarning<10000)return;lastWarning=now;Print("ZenCore ",code," ticket=",ticket);}
bool ExcludeExistingManual(string scope,bool newlyEnabled){
 for(int i=0;i<PositionsTotal();i++){
  ulong ticket=PositionGetTicket(i);if(!PositionSelectByTicket(ticket)||PositionGetInteger(POSITION_MAGIC)!=0)continue;
  string pair=ManualPair(PositionGetString(POSITION_SYMBOL));
  if(!ManualPairSelected(pair,scope) || (!newlyEnabled && ManualPairSelected(pair,manualPairScope)))continue;
  if(!WriteAtomic("manual-excluded-"+(string)PositionGetInteger(POSITION_IDENTIFIER)+".done","existing"))return false;
 }
 return true;
}
int ManualLayerCount(){
 int count=0;for(int i=0;i<PositionsTotal();i++){ulong ticket=PositionGetTicket(i);if(IsManual(ticket))count++;}return count;
}
// Pure manual step-lock rules: target distances are anchored to each MT5 fill.
int ManualReachedStage(bool buy,double quote,double t1,double t2,double t3,double extension=2.0){
 double sign=buy?1.0:-1.0;
 if(sign*(quote-t3)>=extension-1e-8)return 4;
 if(sign*(quote-t3)>=-1e-8)return 3;
 if(sign*(quote-t2)>=-1e-8)return 2;
 if(sign*(quote-t1)>=-1e-8)return 1;
 return 0;
}
double ManualStageStop(int stage,double entry,double initial,double t1,double t2,double t3){
 return stage>=4?t3:stage>=3?t2:stage>=2?t1:stage>=1?entry:initial;
}
void ManualBtcDistances(double step,double &sl,double &tp1,double &tp2,double &tp3){
 sl=step;tp1=step;tp2=2.0*step;tp3=3.0*step;
}
// End pure manual step-lock rules.
int ManualAtrHandle(string symbol){
 int count=ArraySize(manualAtrSources);
 for(int i=0;i<count;i++)if(manualAtrSources[i].symbol==symbol)return manualAtrSources[i].handle;
 int handle=iATR(symbol,PERIOD_M2,8);
 if(handle==INVALID_HANDLE)return INVALID_HANDLE;
 if(ArrayResize(manualAtrSources,count+1)!=count+1){IndicatorRelease(handle);return INVALID_HANDLE;}
 manualAtrSources[count].symbol=symbol;manualAtrSources[count].handle=handle;
 return handle;
}
double ManualBtcStep(string symbol,long opened){
 int handle=ManualAtrHandle(symbol);
 if(handle==INVALID_HANDLE)return 0;
 int fillBar=iBarShift(symbol,PERIOD_M2,(datetime)(opened/1000),false);
 double atr[1],tickSize=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);
 // The bar before the fill candle is the last completed M2 candle at entry.
 if(fillBar<0 || tickSize<=0 || CopyBuffer(handle,0,fillBar+1,1,atr)!=1 ||
    !MathIsValidNumber(atr[0]) || atr[0]==EMPTY_VALUE || atr[0]<=0)return 0;
 return MathMax(tickSize,Price(symbol,atr[0]));
}
void ManageManual(){
 if(!manualEnabled || !Permissions() || AccountInfoInteger(ACCOUNT_MARGIN_MODE)!=ACCOUNT_MARGIN_MODE_RETAIL_HEDGING)return;
 if(Broker("XAUUSD")=="")MapSymbols();
 bool canAdopt=manualEnabled && ManualLease();
 for(int i=PositionsTotal()-1;i>=0;i--){
  ulong ticket=PositionGetTicket(i);
  if(!PositionSelectByTicket(ticket) || PositionGetInteger(POSITION_MAGIC)!=0)continue;
  string symbol=PositionGetString(POSITION_SYMBOL),pair=ManualPair(symbol);
  if(!ManualPairSelected(pair,manualPairScope))continue;
  string side=PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY?"BUY":"SELL";bool buy=side=="BUY";
  long identifier=PositionGetInteger(POSITION_IDENTIFIER),opened=PositionGetInteger(POSITION_TIME_MSC);
  double entry=PositionGetDouble(POSITION_PRICE_OPEN),sign=buy?1:-1;
  string name="manual-"+(string)identifier+".tsv";
  if(!FileIsExist(channel+"\\"+name,FILE_COMMON)){
   if(!canAdopt || opened<=manualSince || FileIsExist(channel+"\\manual-excluded-"+(string)identifier+".done",FILE_COMMON))continue;
   double slDistance=manualSl,tp1Distance=manualTp1,tp2Distance=manualTp2,tp3Distance=manualTp3,extension=2.0;
   if(pair=="BTCUSD"){
    extension=ManualBtcStep(symbol,opened);
    if(extension<=0){ManualWarning("MANUAL_BTC_ATR_NOT_READY",ticket);continue;}
    ManualBtcDistances(extension,slDistance,tp1Distance,tp2Distance,tp3Distance);
   }
   if(!WriteAtomic(name,Row("podId",ownerPod)+Row("symbol",symbol)+Row("side",side)+Row("entry",Num(entry))+
      Row("adoptedAt",(string)UtcMs())+Row("tp1",Num(Price(symbol,entry+sign*tp1Distance)))+
      Row("tp2",Num(Price(symbol,entry+sign*tp2Distance)))+Row("tp3",Num(Price(symbol,entry+sign*tp3Distance)))+
      Row("sl",Num(Price(symbol,entry-sign*slDistance)))+Row("lockExtension",Num(extension))))continue;
  }
  if(!IsManual(ticket))continue;
  double t1=Val("tp1"),t2=Val("tp2"),t3=Val("tp3"),initial=Val("sl"),extension=Val("lockExtension");
  if(extension<=0)extension=2.0; // Existing managed tickets keep their stored targets.
  MqlTick tick;if(!SymbolInfoTick(symbol,tick))continue;
  double quote=buy?tick.bid:tick.ask;
  if(!MathIsValidNumber(quote)||quote<=0||initial<=0||t1<=0||t2<=0||t3<=0)continue;
  if(buy?quote<=initial:quote>=initial){CloseTicket(ticket,PositionGetDouble(POSITION_VOLUME));continue;}
  // Persist maximum touched stage; do not forget TP1 after a quick pullback.
  string stageName="manual-stage-"+(string)identifier+".tsv";int stage=0;
  if(ReadFields(stageName))stage=(int)Val("stage");
  int reached=ManualReachedStage(buy,quote,t1,t2,t3,extension);
  if(reached>stage){stage=reached;if(!WriteAtomic(stageName,Row("stage",(string)stage)))continue;}
  double target=ManualStageStop(stage,entry,initial,t1,t2,t3);
  // If price returns through a latched lock, close this ticket only.
  if(stage>0&&(buy?quote<=target:quote>=target)){CloseTicket(ticket,PositionGetDouble(POSITION_VOLUME));continue;}
  double old=PositionGetDouble(POSITION_SL);if(old>0&&(buy?old>target:old<target))target=old;
  // TP1/2/3 are milestones, not broker take-profit orders. Clear the old
  // broker TP during takeover so it cannot close the position at TP3.
  double tp=PositionGetDouble(POSITION_TP);
  double distance=MathMax(SymbolInfoInteger(symbol,SYMBOL_TRADE_STOPS_LEVEL),SymbolInfoInteger(symbol,SYMBOL_TRADE_FREEZE_LEVEL))*SymbolInfoDouble(symbol,SYMBOL_POINT);
  if(buy?target>=tick.bid-distance:target<=tick.ask+distance){ManualWarning("MANUAL_EXIT_BROKER_DISTANCE",ticket);continue;}
  if(MathAbs(old-target)>1e-8 || tp>0){trade.SetExpertMagicNumber(0);if(!trade.PositionModify(ticket,target,0)||!BrokerDone())ManualWarning("MANUAL_EXIT_MODIFY_PENDING",ticket);}
 }
}
void OnTradeTransaction(const MqlTradeTransaction &trans,const MqlTradeRequest &request,const MqlTradeResult &result){
 if(lockHandle!=INVALID_HANDLE && trans.type==TRADE_TRANSACTION_DEAL_ADD){ManageManual();Heartbeat();}
}

string CloseAccountPositions(){
 if(!Permissions())return PermissionReason();
 ulong tickets[];
 int total=PositionsTotal();
 for(int i=0;i<total;i++){
  ulong ticket=PositionGetTicket(i);
  if(ticket==0)continue;
  int size=ArraySize(tickets);
  ArrayResize(tickets,size+1);
  tickets[size]=ticket;
 }
 for(int i=0;i<ArraySize(tickets);i++){
  if(!Permissions())return PermissionReason();
  if(!PositionSelectByTicket(tickets[i]))continue;
  trade.SetExpertMagicNumber((ulong)PositionGetInteger(POSITION_MAGIC));
  trade.SetTypeFillingBySymbol(PositionGetString(POSITION_SYMBOL));
  trade.PositionClose(tickets[i]);
 }
 if(PositionsTotal()!=0)return "POSITIONS_REMAIN";
 return total==0?"NO_OPEN_POSITIONS":"CLOSED_ALL";
}
string MasterResetIdle(){
 for(int k=PositionsTotal()-1;k>=0;k--){ulong ticket=PositionGetTicket(k);if(IsManaged(ticket))return "MASTER_RESET_POSITIONS_OPEN";}
 armed=false;resumePending=false;manualEnabled=false;manualSince=0;ownerPod="";enabledSymbols="";
 manualTp1=2;manualTp2=4;manualTp3=6;manualSl=3;
 bool saved=WriteAtomic("state.tsv",Row("armed","0")+Row("symbols","")+Row("ownerPod","")) && SaveManualConfig();
 return saved?"MASTER_RESET_READY":"MASTER_RESET_SAVE_FAILED";
}
bool MasterResetLease(string pod){
 if(!ReadFields("lease.tsv"))return false;
 return Get("account")==account && Get("server")==server && Get("tradeMode")==AccountMode() && Get("podId")==pod && Get("eaSession")==eaSession && (long)StringToInteger(Get("expiresAt"))>UtcMs() && Get("desiredState")=="STOPPED" && (ownerPod=="" || ownerPod==pod);
}
string MasterResetForce(string pod){
 if(!MasterResetLease(pod))return "MASTER_RESET_LEASE_REQUIRED";
 if(PermissionReason()!="READY")return PermissionReason();
 bool done=true;
 // This signed admin-only operation intentionally includes every origin and symbol.
 for(int k=OrdersTotal()-1;k>=0;k--){
  if(PermissionReason()!="READY")return "MASTER_RESET_PERMISSION_CHANGED";
  ulong ticket=OrderGetTicket(k);if(ticket==0 || !trade.OrderDelete(ticket) || !BrokerDone())done=false;
 }
 for(int k=PositionsTotal()-1;k>=0;k--){
  if(PermissionReason()!="READY")return "MASTER_RESET_PERMISSION_CHANGED";
  ulong ticket=PositionGetTicket(k);if(ticket==0){done=false;continue;}
  trade.SetExpertMagicNumber((ulong)PositionGetInteger(POSITION_MAGIC));
  trade.SetTypeFillingBySymbol(PositionGetString(POSITION_SYMBOL));
  if(!trade.PositionClose(ticket) || !BrokerDone())done=false;
 }
 if(!done || PositionsTotal()!=0 || OrdersTotal()!=0)return "MASTER_RESET_CLOSE_FAILED";
 string reset=MasterResetIdle();
 return reset=="MASTER_RESET_READY"?"MASTER_RESET_FORCE_READY":reset;
}
void Process(bool chartWorker){
 if(!FileIsExist(channel+"\\command.tsv",FILE_COMMON))return;
 if(!ReadFields("command.tsv")){resumePending=armed||resumePending;armed=false;return;}
 string masterResetVersion=Get("masterResetVersion"),masterResetScope=Get("masterResetScope");
 processingStarted=GetTickCount64();
 string id=Get("id"),type=Get("type"),c=Get("symbol"),commandPod=Get("podId");
 bool cashLayerMailbox=type=="PLACE_CASH_SETUP";
 string cashPolicy=Get("cashLayerPolicy");
 if(cashLayerMailbox)type="PLACE_SETUP";
 bool solidSplitMailbox=type=="PLACE_SOLID_SPLIT";
 if(solidSplitMailbox)type="PLACE_SETUP";
 bool sessionMatches=Get("eaSession")==eaSession && commandPod!="";
 string strategyMode=Get("strategyMode");if(strategyMode=="")strategyMode="TF2_SCALPING";
 ulong scope=strategyMode=="TF15_INTRA"?MAGIC15:MAGIC;
 string side=Get("side"),symbols=Get("symbols");
 bool directEntry=type=="PLACE_SETUP" && Get("executionPolicy")=="PINE_DIRECT_FILL_GAP4_V1";
 long target=directEntry?DirectEntryChart(c):-1;
 if(ZENCORE_SPLIT_ROLE!=CHART_AUTO){
  bool btcAttached=ZENCORE_SPLIT_ROLE==CHART_XAUUSD && directEntry && c=="BTCUSD" && armed && SplitBtcSymbol(Get("exitLockVersion")==BTC_ATR_LOCK)!="";
  int route=SplitEntryRoute(ZENCORE_SPLIT_ROLE,chartWorker,directEntry,c,btcAttached);
  if(route==0)return;
  if(directEntry)target=route<0?-1:ChartID();
 }else if(chartWorker){
  if(!directEntry || SignalChartRole(c)==CHART_AUTO || target!=ChartID())return;
 }else if(directEntry && target>=0 && target!=ChartID())return;
 string symbol=directEntry?_Symbol:Broker(c);
 if(!directEntry && c=="BTCUSD"){
  symbol=RegisteredChartSymbol(c);
  if(symbol=="")symbol=BtcEntrySymbol();
 }
 bool tightTf2=Get("exitPolicyVersion")=="TF2_TIGHT_SL_3C_V1";
 string slPolicy=Get("slPolicy"),manualSlMode=Get("manualSlMode");
 double manualSlDistance=Val("manualSlDistance");
 bool fillAnchor=Get("fillAnchor")=="FILL_PRICE_ATR_V1";double riskAtr=Val("riskAtr");string exitLockVersion=Get("exitLockVersion");
 double lot=Val("lot"),entry=Val("entry"),sl=Val("sl"),tp1=Val("tp1"),tp2=Val("tp2"),tp3=Val("tp3");
 int layers=(int)StringToInteger(Get("layers")),actions=(int)StringToInteger(Get("actions"));
 long manualSourceAt=(long)Val("sourceAt");ulong manualTicket=(ulong)StringToInteger(Get("ticket"));string manualId=Get("positionId");
 bool layerPolicyValid=Get("manualMaxLayers")=="10" && Get("manualLimitAction")=="WARN_ONLY";
 string cfgPairScope=Get("manualPairScope");if(cfgPairScope=="")cfgPairScope="XAUUSD";
 string configVersion=Get("manualVersion");if(configVersion=="")configVersion="MANUAL_TF2_EXIT_V2";
 bool configEnabled=Get("manualEnabled")=="1";double cfgTp1=Val("manualtp1"),cfgTp2=Val("manualtp2"),cfgTp3=Val("manualtp3"),cfgSl=Val("manualsl");
 string actionReason[4];string actionType[4];double actionValue[4];
 for(int i=0;i<4;i++){actionType[i]=Get("a"+(string)i+"type");actionValue[i]=Val("a"+(string)i+"value");actionReason[i]=Get("a"+(string)i+"reason");}
 if(!ValidId(id)){armed=false;resumePending=false;return;}
 if(!sessionMatches || (type!="SYSTEM_ON" && type!="SYSTEM_STOP" && type!="MANUAL_EXIT_CONFIG" && type!="MANUAL_MARKET_ORDER" && type!="MANUAL_CLOSE_ALL" && commandPod!=ownerPod) || Get("protocol")!="1" || Get("account")!=account || Get("server")!=server ||
 account!=(string)AccountInfoInteger(ACCOUNT_LOGIN) || server!=AccountInfoString(ACCOUNT_SERVER) ||
 !SupportedAccount() || Get("tradeMode")!=AccountMode()){armed=false;resumePending=false;Result(id,"REJECTED","ACCOUNT_OR_PROTOCOL_REJECTED");return;}
 long commandExpiresAt=StringToInteger(Get("expiresAt"));
 if((!directEntry || solidSplitMailbox || exitLockVersion=="TF1_XAU_FIXED_STEPLOCK_V6") && commandExpiresAt<=UtcMs()){Result(id,"REJECTED","COMMAND_EXPIRED");return;}
 if(FileIsExist(channel+"\\"+id+".started",FILE_COMMON)){
  // Existing result is authoritative. Never overwrite it or execute a replay.
  if(!FileIsExist(channel+"\\"+id+".result",FILE_COMMON))Result(id,"REJECTED","REPLAY_OR_INTERRUPTED");
  else FileDelete(channel+"\\command.tsv",FILE_COMMON);
  return;
 }
 if(!WriteAtomic(id+".started","intent")){armed=false;resumePending=false;return;}
 bool ok=false;string code="BROKER_REJECTED";
 if(type=="MANUAL_EXIT_CONFIG"){
  // Signed by Connector; fresh lease binds even when auto entry is STOPPED.
  code=LeaseReason(commandPod,false);
  if(code=="READY"){
   if(!layerPolicyValid)code="MANUAL_EXIT_LAYER_POLICY_INVALID";
   else if(!ValidManualPairScope(cfgPairScope))code="MANUAL_EXIT_PAIR_SCOPE_INVALID";
   else if(configEnabled){
    code=PermissionReason();
    if(code=="READY"){
     if(AccountInfoInteger(ACCOUNT_MARGIN_MODE)!=ACCOUNT_MARGIN_MODE_RETAIL_HEDGING)code="MANUAL_EXIT_HEDGING_REQUIRED";
     else if(!ValidManualDistances(cfgTp1,cfgTp2,cfgTp3,cfgSl))code="MANUAL_EXIT_DISTANCES_INVALID";
     else if(configVersion!="MANUAL_TF2_EXIT_V3" && (configVersion!="MANUAL_TF2_EXIT_V2" || cfgTp1!=2 || cfgTp2!=4 || cfgTp3!=6 || cfgSl!=3))code="MANUAL_EXIT_VERSION_INVALID";
    }
   }
  }
  bool newlyEnabled=!manualEnabled || ownerPod!=commandPod;
  if(code=="READY" && configEnabled && (newlyEnabled||manualPairScope!=cfgPairScope) && !ExcludeExistingManual(cfgPairScope,newlyEnabled))code="MANUAL_EXIT_EXCLUSION_WRITE_FAILED";
  ok=code=="READY";
  if(ok){if(ownerPod!=commandPod)resumePending=false;ownerPod=commandPod;manualEnabled=configEnabled;manualPairScope=cfgPairScope;manualTp1=cfgTp1;manualTp2=cfgTp2;manualTp3=cfgTp3;manualSl=cfgSl;if(configEnabled&&newlyEnabled)manualSince=(long)TimeTradeServer()*1000;if(!SaveManualConfig()){manualEnabled=false;ok=false;}SaveState();code=!ok?"MANUAL_EXIT_SAVE_FAILED":configEnabled?"MANUAL_EXIT_ON":"MANUAL_EXIT_OFF";}
 }
 else if(type=="MANUAL_EXIT_ACTION"){
  // Manual entry uses its own local SL milestones, never Pine close signals.
  ok=false;code="MANUAL_EXIT_STEPLOCK_ONLY";
 }
 else if(type=="SYSTEM_STOP"){
  armed=false;resumePending=false;SaveState();ok=true;code="STOPPED";
  if(masterResetVersion=="MASTER_RESET_V1"){code=MasterResetIdle();ok=code=="MASTER_RESET_READY";}
  else if(masterResetVersion=="MASTER_RESET_FORCE_V2"){code=masterResetScope=="ALL_ACCOUNT"?MasterResetForce(commandPod):"MASTER_RESET_SCOPE_REJECTED";ok=code=="MASTER_RESET_FORCE_READY";}
 }
 else if(type=="SYSTEM_ON"){
  // ON must come from a fresh lease for this exact account, pod and EA instance.
  code=PermissionReason();
  if(code=="READY" && !(layers>=1 && lot>0 && symbols!=""))code="ON_SETTINGS_INVALID";
  if(code=="READY")code=LeaseReason(commandPod);
  ok=code=="READY";
  if(ok){ownerPod=commandPod;armed=true;resumePending=false;enabledSymbols=symbols;code="ARMED";}else{armed=false;resumePending=false;}
  if(!ok)Print("ZenCore SYSTEM_ON rejected: ",code);
  SaveState();
 }
 else if(type=="MANUAL_MARKET_ORDER"){
  code=PermissionReason();
  if(code=="READY")code=LeaseReason(commandPod,false);
  if(code=="READY"){
   if((c!="XAUUSD" && c!="BTCUSD") || symbol=="" || (side!="BUY" && side!="SELL"))code="MANUAL_ORDER_SYMBOL_INVALID";
   else if(!SymbolSelect(symbol,true))code="MANUAL_ORDER_SYMBOL_INVALID";
   else if(AccountInfoInteger(ACCOUNT_MARGIN_MODE)!=ACCOUNT_MARGIN_MODE_RETAIL_HEDGING && PositionSelect(symbol))code="MANUAL_ORDER_NETTING_POSITION_EXISTS";
   else{
    double step=SymbolInfoDouble(symbol,SYMBOL_VOLUME_STEP);
    if(step<=0 || lot<MathMax(0.01,SymbolInfoDouble(symbol,SYMBOL_VOLUME_MIN)) ||
       lot>MathMin(1.0,SymbolInfoDouble(symbol,SYMBOL_VOLUME_MAX)) ||
       MathAbs(lot/step-MathRound(lot/step))>1e-7)code="MANUAL_ORDER_LOT_INVALID";
    else if(!trade.SetTypeFillingBySymbol(symbol))code="MANUAL_ORDER_FILL_MODE_INVALID";
    else{
     MqlTick quote;
     bool buy=side=="BUY";
     double tickSize=SymbolInfoDouble(symbol,SYMBOL_TRADE_TICK_SIZE);
     double distance=SymbolInfoInteger(symbol,SYMBOL_TRADE_STOPS_LEVEL)*SymbolInfoDouble(symbol,SYMBOL_POINT);
     bool hasQuote=SymbolInfoTick(symbol,quote) && quote.bid>0 && quote.ask>0;
     if(manualSlMode!=""){
      double risk=manualSlMode=="AUTO_TRADE_DISTANCE" && c=="XAUUSD"?manualSlDistance:
                  manualSlMode=="MANUAL_BTC_ATR8_M2" && c=="BTCUSD"?ManualBtcStep(symbol,(long)TimeCurrent()*1000):0;
      sl=0;
      if(hasQuote && tickSize>0 && MathIsValidNumber(risk) && risk>0){
       double raw=(buy?quote.ask-risk:quote.bid+risk)/tickSize;
       sl=Price(symbol,(buy?MathFloor(raw+1e-8):MathCeil(raw-1e-8))*tickSize);
      }
     }
     if(!hasQuote ||
        !MathIsValidNumber(sl) || sl<=0 || tickSize<=0 ||
        MathAbs(sl-MathRound(sl/tickSize)*tickSize)>tickSize*1e-6 ||
        (buy?sl>=quote.bid-distance:sl<=quote.ask+distance)){
      code="MANUAL_ORDER_SL_INVALID";
     }else{
      trade.SetExpertMagicNumber(0);
      bool sent=buy?trade.Buy(lot,symbol,0,sl,0,"ZenCore manual"):trade.Sell(lot,symbol,0,sl,0,"ZenCore manual");
      ok=sent && BrokerDone() && trade.ResultVolume()>0;
      code=ok?"MANUAL_ORDER_FILLED":"MANUAL_ORDER_RETCODE_"+(string)trade.ResultRetcode();
     }
    }
   }
  }
 }
 else if(type=="PLACE_SETUP"){
  if(!directEntry && symbol==""){MapSymbols();symbol=EntrySymbol(c);}
  lastEntryCode=directEntry?(armed?"EA_ENTRY_CHART_NOT_ATTACHED":"ENTRY_STOPPED"):"MT5_SYMBOL_UNRESOLVED";
  string executionTf=Get("executionTimeframe"),phase=Get("solidSplitPhase");
  if(executionTf!="" && ((strategyMode=="TF15_INTRA" && executionTf!="15") || (strategyMode=="TF2_SCALPING" && executionTf!="1" && executionTf!="3" && executionTf!="2"))){lastEntryCode="TIMEFRAME_MODE_MISMATCH";}
  else if((tightTf2&&slPolicy!="LEGACY_TIGHT_SL_80")||(!tightTf2&&slPolicy!="EXACT_ANALYSIS_V2")){lastEntryCode="SL_POLICY_REJECTED";}
  else if(cashLayerMailbox ? cashPolicy!="USD_TP050_SL200_V1" : cashPolicy!=""){lastEntryCode="CASH_LAYER_POLICY_UNSUPPORTED";}
  else if(solidSplitMailbox || exitLockVersion==SOLID_SPLIT_LOCK){
   if(solidSplitMailbox && directEntry && target>=0 && c=="XAUUSD" && executionTf=="1" && strategyMode=="TF2_SCALPING" && exitLockVersion==SOLID_SPLIT_LOCK)
    ok=ExecuteSolidSplit(phase,StringToInteger(Get("solidSplitBar")),symbol,side,lot,layers,entry,sl,tp1,tp2,tp3,id,commandExpiresAt);
   else lastEntryCode="SOLID_SPLIT_POLICY_REJECTED";
  }
  else if(c=="XAUUSD" && executionTf=="1" && FileIsExist(channel+"\\"+SOLID_SPLIT_FILE,FILE_COMMON))lastEntryCode="SOLID_SPLIT_PENDING";
  else if((!directEntry && symbol!="") || (directEntry && target>=0))ok=Entry(c,symbol,side,lot,layers,entry,sl,tp1,tp2,tp3,id,tightTf2,strategyMode,fillAnchor,riskAtr,exitLockVersion,executionTf,directEntry,cashLayerMailbox,commandExpiresAt);
  code=ok?(solidSplitMailbox && phase=="ABORT"?"SOLID_SPLIT_ABORTED":"SETUP_OPENED"):lastEntryCode;
 }
 else if(type=="MANUAL_CLOSE_ALL"){code=CloseAccountPositions();ok=code=="CLOSED_ALL" || code=="NO_OPEN_POSITIONS";}
 else if(type=="EMERGENCY_CLOSE_ALL"){armed=false;resumePending=false;SaveState();ok=Permissions() && CloseGroup("",100);code=ok?"CLOSED_ALL":"CLOSE_FAILED";}
 else if(type=="MANAGE_POSITION" && symbol!="" && actions>=1 && actions<=4 && Permissions()){
  ok=true;
  for(int i=0;i<actions;i++){
   bool done=false;
   if(actionType[i]=="CLOSE_PERCENT" && (actionValue[i]==50 || actionValue[i]==100))done=CloseGroup(symbol,(int)actionValue[i],scope,actionReason[i]=="EXIT_SL",true);
   else if(actionType[i]=="MOVE_SL_ENTRY" || actionType[i]=="MOVE_SL_TP1" || actionType[i]=="MOVE_SL_TP2")done=MoveGroup(symbol,actionType[i],actionValue[i],scope);
   if(!done)ok=false;
  }
  code=ok?"MANAGED":"MANAGEMENT_FAILED";
 }
 Result(id,ok?"EXECUTED":"FAILED",code);
}
bool ReadChartWorkerState(){
 if(!ReadFields("heartbeat.tsv") ||
    Get("account")!=account || Get("server")!=server || Get("tradeMode")!=boundMode ||
    UtcMs()-(long)Val("writtenAt")>15000 || Get("executionArmed")!="1")return false;
 bool sameTerminal=Get("terminalDataPath")==TerminalInfoString(TERMINAL_DATA_PATH);
 if(ZENCORE_SPLIT_ROLE==CHART_BTCUSD){
  if(splitWorkerLock==INVALID_HANDLE || sameTerminal || Get("splitTerminalMode")!="XAU_OWNER_V1")return false;
 }else if(!sameTerminal || Get("splitTerminalMode")!="")return false;
 eaSession=Get("eaSession");primaryChart=StringToInteger(Get("entryOwnerChart"));
 if(eaSession=="" || primaryChart<=0)return false;
 if(!ReadFields("state.tsv") || Get("armed")!="1")return false;
 ownerPod=Get("ownerPod");enabledSymbols=Get("symbols");armed=ownerPod!="" && enabledSymbols!="";
 return armed;
}
void ProcessMailbox(bool chartWorker){
 if(!FileIsExist(channel+"\\command.tsv",FILE_COMMON))return;
 // One chart may read and act on the mailbox at a time.
 int processingLock=FileOpen(channel+"\\entry-dispatch.lock",FILE_WRITE|FILE_BIN|FILE_COMMON);
 if(processingLock==INVALID_HANDLE)return;
 if(!chartWorker || ReadChartWorkerState())Process(chartWorker);
 FileClose(processingLock);
}
void ReleaseSplitWorker(){
 if(splitWorkerLock==INVALID_HANDLE)return;
 FileDelete(channel+"\\split-btc.tsv",FILE_COMMON);
 FileClose(splitWorkerLock);splitWorkerLock=INVALID_HANDLE;
 nextSplitPulse=0;
}
bool RegisterSplitWorker(){
 string currentAccount=(string)AccountInfoInteger(ACCOUNT_LOGIN),currentServer=AccountInfoString(ACCOUNT_SERVER),mode=AccountMode();
 if(account!=currentAccount || server!=currentServer || boundMode!=mode)ReleaseSplitWorker();
 if(registeredRole!=CHART_BTCUSD || !AllowedServer() || !SupportedAccount())return false;
 if(splitWorkerLock==INVALID_HANDLE){
  account=currentAccount;server=currentServer;boundMode=mode;
  string digest=Hash(server+"|"+boundMode);
  if(digest=="")return false;
  channel="ZenCore\\"+account+"-"+StringSubstr(digest,0,16);
  FolderCreate("ZenCore",FILE_COMMON);FolderCreate(channel,FILE_COMMON);
  splitWorkerLock=FileOpen(channel+"\\split-btc.lock",FILE_WRITE|FILE_BIN|FILE_COMMON);
  if(splitWorkerLock==INVALID_HANDLE)return false;
 }
 ulong now=GetTickCount64();
 if(now>=nextSplitPulse){
  if(!WriteAtomic("split-btc.tsv",(string)UtcMs()+"\t"+_Symbol+"\t"+TerminalInfoString(TERMINAL_DATA_PATH)+"\t"+BTC_ATR_LOCK+"\n"))return false;
  if(nextSplitPulse==0)Print("ZenCore: SPLIT_BTC_WORKER_REGISTERED symbol=",_Symbol);
  nextSplitPulse=now+2000;
 }
 return true;
}
bool BindCurrentAccount(){
 if(ZENCORE_SPLIT_ROLE==CHART_BTCUSD || (ZENCORE_SPLIT_ROLE==CHART_XAUUSD && registeredRole!=CHART_XAUUSD))return false;
 string currentAccount=(string)AccountInfoInteger(ACCOUNT_LOGIN),currentServer=AccountInfoString(ACCOUNT_SERVER);
 if(lockHandle!=INVALID_HANDLE && account==currentAccount && server==currentServer && boundMode==AccountMode())return true;
 if(lockHandle==INVALID_HANDLE && account==currentAccount && server==currentServer && boundMode==AccountMode() && GetTickCount64()<nextOwnerAttempt)return false;
 armed=false;resumePending=false;manualEnabled=false;manualSince=0;
 if(lockHandle!=INVALID_HANDLE){
  SaveState();FileDelete(channel+"\\heartbeat.tsv",FILE_COMMON);
  FileClose(lockHandle);lockHandle=INVALID_HANDLE;
 }
 if(!AllowedServer() || !SupportedAccount())return false;
 account=currentAccount;server=currentServer;boundMode=AccountMode();ownerPod="";enabledSymbols="";
 string digest=Hash(server+"|"+boundMode);if(digest=="")return false;
 channel="ZenCore\\"+account+"-"+StringSubstr(digest,0,16);
 // Existing folders are valid. The exclusive file open proves writability/ownership.
 FolderCreate("ZenCore",FILE_COMMON);FolderCreate(channel,FILE_COMMON);
 lockHandle=FileOpen(channel+"\\ea.lock",FILE_WRITE|FILE_BIN|FILE_COMMON);
 if(lockHandle==INVALID_HANDLE){nextOwnerAttempt=GetTickCount64()+2000;return false;}
 primaryChart=ChartID();
 eaSession=StringSubstr(Hash(account+server+(string)GetMicrosecondCount()+(string)ChartID()),0,32);
 if(eaSession==""){FileClose(lockHandle);lockHandle=INVALID_HANDLE;return false;}
 MapSymbols();
 if(ReadFields("state.tsv")){armed=Get("armed")=="1";enabledSymbols=Get("symbols");ownerPod=Get("ownerPod");resumePending=armed && ownerPod!="" && enabledSymbols!="";}
 if(ReadFields("manual-config.tsv") && Get("podId")==ownerPod && ((Get("version")=="MANUAL_TF2_EXIT_V2" && Val("tp1")==2 && Val("tp2")==4 && Val("tp3")==6 && Val("sl")==3) || (Get("version")=="MANUAL_TF2_EXIT_V3" && ValidManualDistances(Val("tp1"),Val("tp2"),Val("tp3"),Val("sl"))))){manualEnabled=Get("enabled")=="1";manualPairScope=ValidManualPairScope(Get("pairScope"))?Get("pairScope"):"XAUUSD";manualSince=(long)Val("since");manualTp1=Val("tp1");manualTp2=Val("tp2");manualTp3=Val("tp3");manualSl=Val("sl");}
 // A restored ARMED state cannot enter until this session receives a fresh owner lease.
 armed=false; // Wait for a fresh owner lease before restoring an earlier signed ON.
 return Heartbeat();
}
// Restores only the same account/owner's previously signed ON. No order is issued here.
void TryResumeEntry(){
 if(!resumePending || armed || ownerPod=="" || enabledSymbols=="")return;
 if(!Permissions() || !FreshLease())return;
 armed=true;resumePending=false;SaveState();Print("ZenCore ENTRY_RESUMED_FROM_OWNER_LEASE");
}
int OnInit(){
 trade.SetExpertMagicNumber(MAGIC);trade.SetDeviationInPoints(30);trade.SetAsyncMode(false);
 if(!EventSetMillisecondTimer(250)){Print("ZenCore: INIT_TIMER_FAILED error=",GetLastError());return INIT_FAILED;}
 RegisterEntryChart();
 if(ZENCORE_SPLIT_ROLE==CHART_BTCUSD)RegisterSplitWorker();
 else if(BindCurrentAccount())Print("ZenCore: EA_READY version=",ZENCORE_RELEASE," mode=",AccountMode());
 else if(registeredRole!=CHART_AUTO)Print("ZenCore: ENTRY_CHART_SECONDARY symbol=",_Symbol,". Guna Connector yang sama.");
 return INIT_SUCCEEDED;
}
void OnTick(){
 if(lockHandle!=INVALID_HANDLE && account==(string)AccountInfoInteger(ACCOUNT_LOGIN) && server==AccountInfoString(ACCOUNT_SERVER)){ManageLocalStepLock();ManageManual();}
}
void OnTimer(){
 RegisterEntryChart();
 if(ZENCORE_SPLIT_ROLE==CHART_BTCUSD){
  bool ready=RegisterSplitWorker();
  if(ready)ProcessMailbox(true);
  Comment("ZenCore ",ZENCORE_RELEASE," • BTCUSD • ",ready?"TERMINAL WORKER":"SEMAK CARTA / AKAUN / WORKER");
  return;
 }
 if(!BindCurrentAccount()){
  if(registeredRole!=CHART_AUTO && channel!=""){
   ProcessMailbox(true);
   Comment("ZenCore ",ZENCORE_RELEASE," • Carta entry ",registeredRole==CHART_BTCUSD?"BTCUSD":"XAUUSD");
  }else if(registeredRole==CHART_AUTO)Comment("ZenCore ",ZENCORE_RELEASE," • Pilih EntryChartRole dalam Inputs EA");
  else Comment("ZenCore ",ZENCORE_RELEASE," • Menunggu akaun MT5");
  return;
 }
 TryResumeEntry();
 static ulong lastManagement=0,lastHeartbeat=0;
 ulong now=GetTickCount64();
 // Process commands every 250ms; costly position/tick-history scans stay bounded.
 ProcessMailbox(false);
 if(now-lastHeartbeat>=2000){Heartbeat();lastHeartbeat=now;}
 if(now-lastManagement>=1000){ManageSolidSplit();ManageLocalStepLock();ManageTf2Timeout();lastManagement=now;}
 ManageManual();
 int manualLayers=ManualLayerCount();if(manualLayers>=10)ManualWarning("MANUAL_LAYER_LIMIT_WARN",0);
 Comment("ZenCore ",ZENCORE_RELEASE," • ",AccountMode()," • ",armed?"ARMED":"STOPPED","\nManual layers: ",manualLayers," / 10",manualLayers>=10?" • HAD DICAPAI (amaran sahaja)":"","\nSetting dan ON/OFF melalui web ZenCore.");
}
void OnDeinit(const int reason){EventKillTimer();ReleaseSplitWorker();for(int i=0;i<ArraySize(manualAtrSources);i++)IndicatorRelease(manualAtrSources[i].handle);if(registeredRole!=CHART_AUTO)GlobalVariableDel(ChartRoleKey(ChartID()));if(lockHandle!=INVALID_HANDLE){FileDelete(channel+"\\heartbeat.tsv",FILE_COMMON);FileClose(lockHandle);lockHandle=INVALID_HANDLE;}Comment("");}

