import pathlib, tempfile, subprocess, shutil, unittest
class CashBasketFloorTest(unittest.TestCase):
 def test_floor(self):
  if not shutil.which("g++"): self.skipTest("g++ unavailable")
  src=pathlib.Path(__file__).with_name("ZenCoreExecutor.mq5").read_text()
  function=src[src.index("double CashBasketFloor("):src.index("\nbool BasketOwn(")]
  program = r'''
  #include <algorithm>
  #include <cassert>
  #include <iostream>
  double MathMax(double a,double b){return std::max(a,b);}
  ''' + function + r'''
  int main(){
   double floors[]={-25,0,3,6,9,12,16,18,21};
   double thresholds[]={0,3,6,9,12,15,18,21,25};
   for(int i=0;i<9;i++){
    assert(CashBasketFloor(thresholds[i],-25)==floors[i]);
    if(i>0)assert(CashBasketFloor(thresholds[i]-0.001,-25)==floors[i-1]);
    assert(CashBasketFloor(-100,floors[i])==floors[i]);
   }
   assert(CashBasketFloor(200,-25)==21);
   assert(CashBasketFloor(0,-6)==-6);
   assert(CashBasketFloor(0,-10)==-10);
   assert(CashBasketFloor(-15,-10)==-10);
   assert(CashBasketFloor(-7,-6)==-6);
   assert(CashBasketFloor(18,3)==16);
   assert(CashBasketFloor(17,16)==16);
   // Combined layers, including negative legs.
   double p=4.2+3.1-1.0;
   assert(CashBasketFloor(p,-25)==3);
   // Replay a rising then falling path: it must close at 16, never reset to 12.
   double floor=-25;
   double path[]={2,3,8,12,18,17,16};
   for(int i=0;i<7;i++){
    bool close=path[i]<=floor;
    assert(close==(i==6));
    floor=CashBasketFloor(path[i],floor);
   }
   assert(floor==16);
   assert(-25.0<=CashBasketFloor(0,-25));
   std::cout<<"PASS: 31+ boundary, monotonic, jump, combined-layer and retracement assertions\n";
  }
  '''
  with tempfile.TemporaryDirectory() as tmp:
   f=pathlib.Path(tmp)
   (f/"test.cpp").write_text(program)
   subprocess.run(["g++","-std=c++17",str(f/"test.cpp"),"-o",str(f/"test.exe")],check=True)
   subprocess.run([str(f/"test.exe")],check=True)
