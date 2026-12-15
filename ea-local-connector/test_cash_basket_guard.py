"""Exercise the actual MQL5 guard solver with deterministic profit and broker stubs."""
import pathlib, shutil, subprocess, tempfile, unittest

class CashBasketGuardTest(unittest.TestCase):
 def test_guard(self):
  compiler=shutil.which('g++')
  if not compiler:self.skipTest('g++ unavailable')
  src=pathlib.Path(__file__).with_name('ZenCoreExecutor.mq5').read_text()
  a=src.index('bool BasketProfitAt(');b=src.index('// Shared broker SL',a)
  functions=src[a:b].replace('ulong &tickets[]','std::vector<ulong> &tickets')
  mock=r'''
#include <algorithm>
#include <cassert>
#include <cmath>
#include <string>
#include <vector>
using std::string;
using ulong=unsigned long;
#define MathMax std::max
#define MathCeil std::ceil
#define MathFloor std::floor
#define MathIsValidNumber std::isfinite
template <class T> int ArraySize(const std::vector<T>&v){return v.size();}
enum {POSITION_VOLUME,POSITION_PRICE_OPEN,POSITION_SWAP,SYMBOL_TRADE_TICK_SIZE,SYMBOL_POINT,SYMBOL_TRADE_STOPS_LEVEL,SYMBOL_TRADE_FREEZE_LEVEL,ORDER_TYPE_BUY,ORDER_TYPE_SELL};
struct MqlTick {double bid,ask;};
static MqlTick market{3999.9,4000.1};
struct P {double lot,fill,swap;};
std::vector<P> positions;
ulong selected=0;
bool PositionSelectByTicket(ulong t){if(t>=positions.size())return false;selected=t;return true;}
double PositionGetDouble(int k){auto p=positions[selected];return k==POSITION_VOLUME?p.lot:k==POSITION_PRICE_OPEN?p.fill:p.swap;}
bool OrderCalcProfit(int side,string,double lot,double fill,double quote,double &pnl){
 pnl=(side==ORDER_TYPE_BUY?1:-1)*100*lot*(quote-fill);return true;
}
bool SymbolInfoTick(string,MqlTick &q){q=market;return true;}
double SymbolInfoDouble(string,int){return .01;}
long stopLevel=0;
long SymbolInfoInteger(string,int){return stopLevel;}
double Price(string,double x){return std::round(x*100)/100;}
'''
  checks=r'''
int main(){
 for(bool buy:{false,true}){
  auto sign=buy?1:-1;double target=0,pnl=0;
  std::vector<ulong> tickets;
  positions.clear();market={3999.9,4000.1};
  assert(BasketGuardPrice(tickets,"XAUUSD",buy,-25,0,target,.01,4000));
  assert(std::abs(target-(4000-sign*25))<.011); // first layer receives whole current basket floor
  for(int i=0;i<4;i++){positions.push_back({.01,4000,0});tickets.push_back(i);}
  assert(BasketGuardPrice(tickets,"XAUUSD",buy,-25,0,target,.01,4000));
  assert(std::abs(target-(4000-sign*5))<.011); // projected fifth layer shares $25
  assert(BasketProfitAt(tickets,"XAUUSD",buy,target,0,pnl,.01,4000)&&pnl>=-25.001);
  positions.push_back({.01,4000+sign*.5,0});tickets.push_back(4);
  assert(BasketGuardPrice(tickets,"XAUUSD",buy,-25,-1.5,target));
  assert(BasketProfitAt(tickets,"XAUUSD",buy,target,-1.5,pnl)&&pnl>=-25.001&&pnl<-24.94);
  assert(!BasketGuardPrice(tickets,"XAUUSD",buy,0,0,target)); // current P/L below floor
  market={4000+sign*5-.1,4000+sign*5+.1};
  assert(BasketGuardPrice(tickets,"XAUUSD",buy,16,0,target));
  assert(BasketProfitAt(tickets,"XAUUSD",buy,target,0,pnl)&&pnl>=15.999&&pnl<16.051);
  stopLevel=5000;assert(!BasketGuardPrice(tickets,"XAUUSD",buy,16,0,target));stopLevel=0;
 }
}
'''
  with tempfile.TemporaryDirectory() as d:
   root=pathlib.Path(d);c=root/'guard.cpp';x=root/'guard.exe';c.write_text(mock+functions+checks)
   r=subprocess.run([compiler,'-std=c++17',str(c),'-o',str(x)],capture_output=True,text=True)
   self.assertEqual(r.returncode,0,r.stderr);subprocess.run([str(x)],check=True)
 def test_entry_wiring(self):
  s=pathlib.Path(__file__).with_name('ZenCoreExecutor.mq5').read_text()
  self.assertIn('if(!cashLayer && !cashBasket)',s)
  self.assertIn('BasketInitialGuard(symbol,orderComment,basketSide,lot,buy?tick.ask:tick.bid,initialSl)',s)
  self.assertIn('double safeSl=cashBasket?currentSl:',s)
  self.assertIn('if(protectedFill && !cashBasket',s)
  self.assertIn('ManageCashBasket(symbol,orderComment,basketSide,true,true,i==layers-1 || partial)',s)
