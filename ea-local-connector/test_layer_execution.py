"""Exercise the production Entry function with simulated MT5 quotes, fills and positions."""
import pathlib
import shutil
import subprocess
import tempfile
import unittest


class LayerExecution(unittest.TestCase):
    def test_entry_orders_and_fill_protection(self):
        compiler = shutil.which('g++')
        if not compiler:
            self.skipTest('g++ unavailable')
        source = pathlib.Path(__file__).with_name('ZenCoreExecutor.mq5').read_text()
        start = source.index('const double BTC_TF2_PIP=')
        end = source.index('\n}', source.index('\n return true;', source.index('bool Entry(', start))) + 2
        entry = source[start:end].replace('(string)identifier', 'std::to_string(identifier)').replace('(string)TimeCurrent()', 'std::to_string(TimeCurrent())')
        batch = source[source.index('struct SolidSplitBatch{'):source.index('// Persistent per-setup policy.')].replace('(string)bar', 'std::to_string(bar)').replace('(string)layers', 'std::to_string(layers)')
        mock = r'''
#include <algorithm>
#include <cassert>
#include <cmath>
#include <string>
#include <map>
#include <sstream>
#include <vector>
using std::string;
using ulong = unsigned long;
using uint = unsigned int;
#define MathAbs std::abs
#define MathIsValidNumber std::isfinite
#define MathCeil std::ceil
#define MathFloor std::floor
#define MathMin std::min
#define MathMax std::max
#define ZENCORE_SPLIT_ROLE 0
enum {ACCOUNT_MARGIN_MODE, ACCOUNT_MARGIN_MODE_RETAIL_HEDGING,
      POSITION_MAGIC, POSITION_IDENTIFIER, POSITION_TYPE, POSITION_TYPE_BUY,
      POSITION_SYMBOL, POSITION_TICKET, POSITION_COMMENT, POSITION_PRICE_OPEN, POSITION_SL, POSITION_TP, POSITION_VOLUME,
      SYMBOL_TRADE_TICK_SIZE, SYMBOL_TRADE_STOPS_LEVEL, SYMBOL_POINT,
      DEAL_POSITION_ID, DEAL_PRICE, TRADE_RETCODE_REQUOTE,
      TRADE_RETCODE_PRICE_CHANGED, TRADE_RETCODE_PRICE_OFF,
      TRADE_RETCODE_TOO_MANY_REQUESTS, TRADE_RETCODE_TIMEOUT};
const ulong MAGIC=100, MAGIC15=150;
const string BTC_ATR_LOCK="BTC_ATR_STEPLOCK_V2";
const string TF3_FIXED_LOCK="TF3_XAU_FIXED_STEPLOCK_V1";
const string SOLID_SPLIT_LOCK="TF1_XAU_FIXED_STEPLOCK_V7", SOLID_SPLIT_FILE="pending-solid-m1.tsv", channel="test";
constexpr int FILE_COMMON=1, FILE_WRITE=2, FILE_BIN=4, INVALID_HANDLE=-1;
constexpr int POSITION_TYPE_SELL=1, ACCOUNT_CURRENCY=10001;
bool EnableCashBasketStepLock=false; // legacy entry route is regression-tested separately
string AccountInfoString(int){return "USD";}
string BasketStateName(string,string,long){return "";}
bool BasketInitialGuard(string,string,long,double,double,double &){assert(false);return false;}
bool BasketWrite(string,string,string,long,double,bool,string){assert(false);return false;}
bool ManageCashBasket(string,string,long,bool=true,bool=false,bool=true){assert(false);return true;}
std::map<string,string> files, fields;
bool FileIsExist(string path,int){return files.count(path)>0;}
bool FileDelete(string path,int){return files.erase(path)>0;}
int FileOpen(string,int){return 1;}
void FileClose(int){}
bool ValidId(string id){return !id.empty();}
long StringToInteger(string n){return n.empty()?0:std::stol(n);}
string Get(string key){return fields[key];}
double Val(string key){return fields[key].empty()?0:std::stod(fields[key]);}
bool ReadFields(string name){
 if(!files.count(channel+"\\"+name))return false;
 fields.clear();
 std::istringstream input(files.at(channel+"\\"+name));string row;
 while(std::getline(input,row)){auto p=row.find('=');fields[row.substr(0,p)]=row.substr(p+1);}
 return true;
}
enum ENUM_ORDER_TYPE {ORDER_TYPE_BUY, ORDER_TYPE_SELL};
bool armed=true, netting=false, slip=false;
double minimumStop=0;
bool CashLayerAccount(){return !netting;}
bool OrderCalcProfit(ENUM_ORDER_TYPE type,string,double lot,double open,double close,double &profit){
 profit=(type==ORDER_TYPE_BUY?1:-1)*(close-open)*100*lot;
 return true;
}
string enabledSymbols="XAUUSD", ownerPod="pod", lastEntryCode, brokerSymbols[9], _Symbol="GOLD.pro";
int calls=0, selected=-1, rejectAt=-1, partialAt=-1;
double quoteOffset=0;
ulong now=0, lastPulse=0, longestPulseGap=0, brokerDelay=0;
int missingQuotes=0, sends=0, transientAt=-1;
int leaseStopsAt=-1;
uint errorCode=TRADE_RETCODE_REQUOTE;
bool hasOrder=false, moveQuoteAfterReject=false;
int transientCount=1;
ulong GetTickCount64(){return now;}
long UtcMs(){return now;}
bool exactFill=false;
bool IsBtcUsdChart(){return false;}
bool GoldUsdSymbol(string){return true;}
string EntrySymbol(string){return _Symbol;}
string BtcEntrySymbol(){return "BTCUSD";}
bool IsStopped(){return false;}
void Sleep(int ms){now+=ms;}
bool Heartbeat(){longestPulseGap=std::max(longestPulseGap,now-lastPulse);lastPulse=now;return true;}
double lastDeal=0;
string lastRisk;
struct Position { long id; ulong magic; bool buy; double volume, entry, sl, tp; string comment; };
std::vector<Position> positions;
bool RejectEntry(string code){lastEntryCode=code;return false;}
int StringFind(string s,string q){return s.find(q)==string::npos?-1:int(s.find(q));}
string StringSubstr(string s,int p,int n){return s.substr(p,n);}
bool Permissions(){return true;}
string PermissionReason(){return "READY";}
string LeaseReason(string){return leaseStopsAt>=0 && sends>=leaseStopsAt?"LEASE_STOPPED":"READY";}
bool VolumeValid(string,double){return true;}
int AccountInfoInteger(int){return netting?0:ACCOUNT_MARGIN_MODE_RETAIL_HEDGING;}
int PositionsTotal(){return int(positions.size());}
ulong PositionGetTicket(int i){selected=i;return i+1;}
bool PositionSelect(string){selected=positions.empty()?-1:0;return selected>=0;}
long PositionGetInteger(int key){
 const auto &p=positions.at(selected);
 if(key==POSITION_IDENTIFIER)return p.id;
 if(key==POSITION_TICKET)return selected+1;
 if(key==POSITION_MAGIC)return p.magic;
 return p.buy?POSITION_TYPE_BUY:-1;
}
string PositionGetString(int key){return key==POSITION_COMMENT?positions.at(selected).comment:_Symbol;}
double PositionGetDouble(int key){
 const auto &p=positions.at(selected);
 return key==POSITION_PRICE_OPEN?p.entry:key==POSITION_SL?p.sl:key==POSITION_TP?p.tp:p.volume;
}
bool CashLayerPosition(){return positions.at(selected).comment.find(":LR")!=string::npos;}
bool IsOwn(ulong ticket){
 selected=int(ticket)-1;
 auto m=positions.at(selected).magic;
 return m==MAGIC||m==MAGIC15;
}
double SymbolInfoDouble(string,int){return .01;}
long SymbolInfoInteger(string,int){return minimumStop;}
double Price(string,double p){return std::round(p*100)/100;}
struct MqlTick{double bid,ask;};
bool SymbolInfoTick(string,MqlTick &q){if(missingQuotes-->0)return false;q={4000+quoteOffset,4000.10+quoteOffset};return true;}
bool BrokerDone(){return true;}
long TimeCurrent(){return 1;}
string Num(double n){return std::to_string(n);}
string Row(string key,string val){return key+"="+val+"\n";}
bool WriteAtomic(string name,string data){if(name==SOLID_SPLIT_FILE)files[channel+"\\"+name]=data;else lastRisk=data;return true;}
bool HistoryDealSelect(ulong){return true;}
long HistoryDealGetInteger(ulong,int){return positions.back().id;}
double HistoryDealGetDouble(ulong,int){return lastDeal;}
bool CloseTicket(ulong ticket,double volume){auto &p=positions.at(ticket-1);p.volume-=volume;if(p.volume<=1e-8)positions.erase(positions.begin()+ticket-1);return true;}
template<class... Args> void Print(Args...){}
struct Trade{
 ulong magic=0;
 double volume=0;
 uint retcode=0;
 ulong deal=0, order=0;
 void SetExpertMagicNumber(ulong m){magic=m;}
 void SetTypeFillingBySymbol(string){}
 bool Send(bool buy,double v,double sl,double tp,string comment){
  assert(std::abs(v-.01)<1e-8);
  now+=brokerDelay;
  ++sends; retcode=0; deal=0; order=0; volume=0;
  if(transientAt>0 && sends>=transientAt && sends<transientAt+transientCount){
   retcode=errorCode;order=hasOrder?1:0;
   if(moveQuoteAfterReject)quoteOffset=4;
   return false;
  }
  if(calls==rejectAt){++calls;volume=0;return false;}
  if(calls==partialAt)v*=.5;
  lastDeal=4000+(buy?1:-1)*(.11+calls*.01);
  if(slip&&calls==2)lastDeal=4004.01;
  if(exactFill)lastDeal=4000;
  ++calls;volume=v;deal=calls;
  if(netting&&!positions.empty()){
   auto &p=positions.back();
   p.entry=(p.entry*p.volume+lastDeal*v)/(p.volume+v);
   p.volume+=v;p.sl=sl;
  }else positions.push_back({calls,magic,buy,v,lastDeal,sl,tp,comment});
  return true;
 }
 bool Buy(double v,string symbol,double,double sl,double tp,string comment){assert(symbol==_Symbol);return Send(true,v,sl,tp,comment);}
 bool Sell(double v,string symbol,double,double sl,double tp,string comment){assert(symbol==_Symbol);return Send(false,v,sl,tp,comment);}
 double ResultVolume(){return volume;}
 double ResultPrice(){return lastDeal;}
 ulong ResultDeal(){return deal;}
 ulong ResultOrder(){return order;}
 uint ResultRetcode(){return retcode;}
 bool PositionModify(ulong t,double sl,double tp){auto &p=positions.at(t-1);p.sl=sl;p.tp=tp;return true;}
} trade;
'''
        checks = r'''
bool Run(bool buy,int layers,string symbol="XAUUSD",bool cashLayer=false){
 int sign=buy?1:-1;
 return Entry("XAUUSD",symbol,buy?"BUY":"SELL",.01,layers,4000,
  4000-sign*2,4000+sign,4000+sign*2,4000+sign*3,"setup",false,
  "TF2_SCALPING",false,0,"MT5_FILL_STEPLOCK","2",true,cashLayer);
}
int main(){
 for(bool merged:{false,true})for(bool buy:{false,true})for(int layers:{12,50,75}){
  netting=merged;calls=0;positions.clear();
  assert(Run(buy,layers));
  assert(calls==layers);
  assert(PositionsTotal()==(merged?1:layers));
  double sum=0;
  for(const auto &p:positions){
   sum+=p.volume;
   assert(std::abs(p.sl-ExecutionStop(buy,p.entry,2,.01))<1e-8);
  }
  assert(std::abs(sum-layers*.01)<1e-8);
  assert(lastRisk.find("tp1="+Num(Price("XAUUSD",positions.back().entry+(buy?1:-1))))!=string::npos);
 }
 for(bool buy:{false,true}){
  netting=false;calls=0;
  positions={{99,MAGIC,true,.10,4000,3998,0,"ZC:previous-setup"}};
  assert(!Run(buy,8)&&calls==0&&PositionsTotal()==1&&lastEntryCode=="SETUP_POSITION_EXISTS");
  positions.clear();
  assert(Run(buy,8)&&calls==8&&PositionsTotal()==8);
 }
 for(bool buy:{false,true}){
  netting=false;calls=0;positions.clear();quoteOffset=2.56;
  int sign=buy?1:-1;
  auto retest=[&](long expiry){
   return Entry("XAUUSD",_Symbol,buy?"BUY":"SELL",.01,1,4000,4000-sign*3,4000+sign*1.5,
    4000+sign*3,4000+sign*4.5,"setup",false,"TF2_SCALPING",false,0,
    "TF1_XAU_FIXED_STEPLOCK_V6","1",true,false,expiry);
  };
  assert(!retest(now+10000)&&calls==0&&lastEntryCode=="WAIT_SOLID_PRICE");
  assert(!retest(now+300)&&calls==0&&lastEntryCode=="COMMAND_EXPIRED");
  quoteOffset=buy?-.10:0;exactFill=true;
  assert(retest(now+10000)&&calls==1&&positions.back().entry==4000);
  exactFill=false;calls=0;positions.clear();
  assert(!retest(now+10000)&&calls==1&&lastEntryCode=="FILL_SOLID_PRICE_MISMATCH");
 }
 for(bool buy:{false,true}){
  netting=false;calls=0;positions.clear();quoteOffset=.6;
  int sign=buy?1:-1;
  auto tf3=[&](string timeframe){
   return Entry("XAUUSD",_Symbol,buy?"BUY":"SELL",.01,1,4000,4000-sign*4.5,4000+sign*2,
    4000+sign*4,4000+sign*6,"setup",false,"TF2_SCALPING",false,0,TF3_FIXED_LOCK,timeframe,true,false);
  };
  assert(!tf3("1")&&calls==0&&lastEntryCode=="EXIT_POLICY_REJECTED");
  assert(tf3("3")&&calls==1);
  const auto &filled=positions.back();
  assert(filled.entry!=4000);
  assert(std::abs(filled.sl-(filled.entry-sign*4.5))<1e-8);
  assert(lastRisk.find("tp1="+Num(Price(_Symbol,filled.entry+sign*2)))!=string::npos);
 }
 netting=true;calls=0;positions={{99,0,true,.10,4000,3998}};
 assert(!Run(true,12)&&calls==0&&lastEntryCode=="NETTING_POSITION_CONFLICT");
 positions.clear();slip=true;
 assert(!Run(true,12)&&calls==3&&lastEntryCode=="FILL_PINE_ENTRY_GAP_4USD");
 assert(std::abs(positions[0].volume-.02)<1e-8);
 slip=false;calls=0;positions.clear();quoteOffset=4;
 assert(!Run(true,12)&&calls==0&&lastEntryCode=="PINE_ENTRY_GAP_4USD");
 quoteOffset=0;rejectAt=3;
 assert(!Run(true,12)&&calls==4&&lastEntryCode=="SETUP_PARTIAL");
 assert(std::abs(positions[0].volume-.03)<1e-8);
 rejectAt=-1;partialAt=2;calls=0;positions.clear();
 assert(!Run(true,12)&&calls==3&&lastEntryCode=="SETUP_PARTIAL");
 assert(std::abs(positions[0].volume-.025)<1e-8);
 assert(std::abs(positions[0].sl-ExecutionStop(true,positions[0].entry,2,.01))<1e-8);
 partialAt=-1;calls=0;sends=0;positions.clear();missingQuotes=20;
 enabledSymbols="XAUUSD,BTCUSD";
 assert(Run(true,12,"")&&calls==12&&sends==12);
 for(uint reason:{TRADE_RETCODE_REQUOTE,TRADE_RETCODE_PRICE_CHANGED,TRADE_RETCODE_PRICE_OFF,TRADE_RETCODE_TOO_MANY_REQUESTS}){
  calls=0;sends=0;positions.clear();transientAt=4;errorCode=reason;
  assert(Run(true,12)&&calls==12&&sends==13);
  assert(std::abs(positions[0].volume-.12)<1e-8);
 }
 calls=0;sends=0;positions.clear();transientAt=4;errorCode=TRADE_RETCODE_TIMEOUT;
 assert(!Run(true,12)&&calls==3&&sends==4);
 calls=0;sends=0;positions.clear();errorCode=TRADE_RETCODE_REQUOTE;hasOrder=true;
 assert(!Run(true,12)&&calls==3&&sends==4);
 calls=0;sends=0;positions.clear();hasOrder=false;leaseStopsAt=4;
 assert(!Run(true,12)&&calls==3&&sends==4);
 calls=0;sends=0;positions.clear();leaseStopsAt=-1;moveQuoteAfterReject=true;
 assert(!Run(true,12)&&calls==3&&sends==4&&lastEntryCode=="PARTIAL_PINE_ENTRY_GAP_4USD");
 calls=0;sends=0;positions.clear();moveQuoteAfterReject=false;quoteOffset=0;transientCount=5;
 assert(!Run(true,12)&&calls==3&&sends==6&&lastEntryCode=="SETUP_PARTIAL");
 calls=0;sends=0;positions.clear();transientAt=-1;
 brokerDelay=900;now=0;lastPulse=0;longestPulseGap=0;
 assert(Run(false,75)&&now==67500&&longestPulseGap<=2700&&now-lastPulse<2000);
 calls=0;sends=0;positions.clear();missingQuotes=99;
 const ulong quoteWaitStarted=now;
 assert(!Run(true,12)&&sends==0&&lastEntryCode=="QUOTE_NOT_READY");
 assert(now-quoteWaitStarted==4000);
 assert(brokerSymbols[0]==_Symbol);
 enabledSymbols="XAUUSD,BTCUSD";_Symbol="BTCUSD.pro";missingQuotes=0;brokerDelay=0;
 for(bool merged:{false,true})for(bool buy:{false,true}){
  netting=merged;positions.clear();calls=0;sends=0;
  int sign=buy?1:-1;
  assert(Entry("BTCUSD",_Symbol,buy?"BUY":"SELL",.01,2,4000,
    4000-sign*2,4000+sign,4000+sign*2,4000+sign*3,"btc",false,
    "TF2_SCALPING",false,0,"MT5_FILL_STEPLOCK","2",true));
  assert(lastRisk.find("exitLockVersion=BTC_TF2_PIP_STEPLOCK_V1")!=string::npos);
  const auto &position=positions.back();
  double p1,p2,p3,lock;
  assert(BtcPipTargets(_Symbol,buy,position.entry,p1,p2,p3,lock));
  assert(std::abs(position.sl-(position.entry-300*sign))<=.0100001);
  assert(std::abs(lock-position.entry-sign*700)>0 && std::abs(lock-position.entry-sign*700)<=.0100001);
  assert(lastRisk.find("tp3LockTrigger="+Num(lock))!=string::npos);
  double targets[3]={p1,p2,p3},distances[3]={150,250,400};
  for(int i=0;i<3;i++){
   assert(std::abs(sign*(targets[i]-position.entry)-distances[i])<=.005001);
   assert(lastRisk.find("tp"+std::to_string(i+1)+"="+Num(targets[i]))!=string::npos);
  }
 }
 _Symbol="GOLD.pro";
 netting=false;
 for(bool buy:{false,true}){
  positions.clear();calls=0;sends=0;lastRisk.clear();
  assert(Run(buy,8,"XAUUSD",true)&&calls==8&&PositionsTotal()==8&&lastRisk.empty());
  for(const auto &p:positions){
   assert(p.volume==.01&&p.comment=="ZC:setup:LR");
   const double sign=buy?1:-1;
   assert(std::abs(sign*(p.sl-p.entry)+2)<1e-8);
   assert(std::abs(sign*(p.tp-p.entry)-.50)<1e-8);
  }
 }
 netting=true;positions.clear();calls=0;sends=0;
 assert(!Run(true,8,"XAUUSD",true)&&sends==0&&lastEntryCode=="CASH_LAYER_ACCOUNT_OR_POLICY_UNSUPPORTED");
 netting=false;minimumStop=100;
 assert(!Run(true,8,"XAUUSD",true)&&sends==0&&lastEntryCode=="CASH_LAYER_BROKER_DISTANCE");
 minimumStop=0;
 for(bool merged:{false,true})for(bool buy:{false,true})for(int layers:{1,7,8}){
  netting=merged;calls=0;sends=0;positions.clear();files.clear();now=130000;quoteOffset=0;
  const int sign=buy?1:-1;
  auto split=[&](string phase,int count,long bar=120000){
   return ExecuteSolidSplit(phase,bar,_Symbol,buy?"BUY":"SELL",.01,count,4000,
    4000-sign*3,4000+sign*1.5,4000+sign*3,4000+sign*4.5,phase,bar+75000);
  };
  assert(split("EARLY",layers)&&calls==layers/2);
  assert(!split("EARLY",layers)&&calls==layers/2);
  now=180001;
  assert(!split("CONFIRM",layers,180000)&&calls==layers/2);
  assert(split("CONFIRM",20)&&calls==layers);
  assert(!split("CONFIRM",20)&&calls==layers);
  positions.clear();files.clear();calls=0;now=130000;
  assert(split("EARLY",layers));
  now=180001;
  assert(split("ABORT",layers)&&positions.empty()&&files.empty());
  now=130000;
  assert(split("EARLY",layers));
  now=195000;
  ManageSolidSplit();
  assert(positions.empty()&&files.empty());
 }
 double a,b,c,d;
 assert(BtcPipTargets(_Symbol,true,64000,a,b,c,d));
 assert(a==64150 && b==64250 && c==64400 && d==64700.01);
 assert(BtcPipTargets(_Symbol,false,64000,a,b,c,d));
 assert(a==63850 && b==63750 && c==63600 && d==63299.99);
}
'''
        with tempfile.TemporaryDirectory() as folder:
            cpp = pathlib.Path(folder) / 'entry.cpp'
            binary = cpp.with_suffix('')
            cpp.write_text(mock + entry + batch + checks)
            result = subprocess.run([compiler, '-std=c++17', str(cpp), '-o', str(binary)],
                                    capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            subprocess.run([str(binary)], check=True, cwd=folder)

