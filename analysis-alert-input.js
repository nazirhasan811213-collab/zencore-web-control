'use strict';
function ingestMarket(alerts,market,scalpingTf){
 if(!alerts)return;
 // Dashboard may display/manage a setup, but only execution data can announce
 // an authorized TF1 entry. Do not suppress legitimate execution READY state.
 const tf=String(market.timeframe);
 if((scalpingTf==='both' && !['1','3'].includes(tf)) ||
   (scalpingTf && ['1','3'].includes(tf) && ((scalpingTf!=='both' && tf!==scalpingTf) || tf==='3'&&market.strategyNormal?.sop?.nativeM3!==true))){
  return alerts.ingest({...market,entryEvent:false,setupMeta:{...market.setupMeta,solidEntryTick:null,solidSplit:null}});
 }
 const input=(tf==='1'||market.strategyNormal?.sop?.nativeM3===true)&&market.feedChannel!=='EXECUTION'
  ?{...market,strategyNormal:{...market.strategyNormal,state:'WAIT'}}:market;
 return alerts.ingest(input);
}
module.exports={ingestMarket};
