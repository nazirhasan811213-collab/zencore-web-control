(() => {
 'use strict';
 const Core=window.ZenCoreIndicatorData;
 if(!Core)return;
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
 const clock=t=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit'}).format(t);
 const observedClock=t=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(t);
 function mount(host,tf,symbol='XAUUSD',native=false){
  let points=[],planState=null,market=null,live=false,visible=80,hover=null,closed=false,loadFailed=false,request=0,lastLiveBar=null,inFlight=null,lastHistoryRequest=0,brokerQuote=null,quoteFrame=0,brokerShown=false;
  const derived=!native&&[3,5].includes(Number(tf)),sourceTf=derived?'1':String(tf);
  const sourceLabel=derived?'Gabungan candle Pine M1':'Data Pine';
  const layers={hema:true,basis:false,plan:true,wave:false,labels:true};
  const fmt=v=>Number.isFinite(v)?v.toFixed(symbol==='XAUUSD'?3:2):'—';
  const box=node('section',null,'zc-indicator-chart');box.setAttribute('aria-label','Chart indikator ZenCore TF'+tf);
  const top=node('div',null,'zc-chart-top'),heading=node('div'),badge=node('span','TUNGGU FEED','zc-chart-status');
  const subtitle=node('small',symbol+' · TF'+tf+' · '+sourceLabel);
  heading.append(node('strong','ZENCORE CHART'),subtitle);
  const controls=node('div',null,'zc-chart-controls');
  for(const [text,title,change] of [['−','Lihat lebih banyak candle',()=>{visible=Math.min(300,visible+20);}],['+','Besarkan candle',()=>{visible=Math.max(12,visible-20);}],['Reset','Reset zoom chart',()=>{visible=80;hover=null;}]]){
   const b=node('button',text);b.type='button';b.setAttribute('aria-label',title+' TF'+tf);b.onclick=()=>{change();draw();};controls.append(b);
  }
  for(const [key,label] of [['hema','HEMA'],['basis','Basis'],['plan','Pelan'],['wave','WaveTrend'],['labels','Label Pine']]){
   const button=node('button',label);
   button.type='button';button.setAttribute('aria-pressed',String(layers[key]));
   button.onclick=()=>{layers[key]=!layers[key];button.setAttribute('aria-pressed',String(layers[key]));draw();};
   controls.append(button);
  }
  top.append(heading,badge,controls);
  const legend=node('div',null,'zc-chart-legend');
  for(const [text,cls] of [['Warna candle Pine','candle'],['HEMA20','fast'],['HEMA40','slow'],['SOLID ENTRY BUY / SELL','solid'],['SOLID · ENTRY · SL · TP','plan']])legend.append(node('span',text,cls));
  const readout=node('div','O —  H —  L —  C —','zc-chart-ohlc'),stage=node('div',null,'zc-chart-stage'),canvas=node('canvas'),empty=node('div',derived?'Menunggu '+tf+' candle M1 berturutan yang sudah tutup.':'Menunggu candle Pine TF'+tf+'. Tiada candle rekaan.','zc-chart-empty');
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Candle '+symbol+' TF'+tf+(derived?', candle dan elemen Pine M1':', ribbon HEMA dan paras pelan indikator'));stage.append(canvas,empty);
  const alert=node('div',null,'zc-chart-market-alert'),alertDetail=node('span');
  alert.hidden=true;
  alert.setAttribute('role','status');
  alert.append(node('strong','MARKET ALERT · MARKET SIDEWAY'),alertDetail);
  const note=node('p','Sejarah dikumpul sejak server bermula, maksimum 5 jam. Pelan indikator, bukan pengesahan order MT5.','zc-chart-note');
  box.append(top);
  box.append(legend);
  box.append(alert,readout,stage,note);host.append(box);
  function draw(){
   if(closed)return;
   const rect=stage.getBoundingClientRect();if(rect.width<220)return;
   const w=Math.round(rect.width),h=Math.round(rect.height),dpr=Math.min(window.devicePixelRatio||1,2);
   canvas.width=w*dpr;canvas.height=h*dpr;canvas.style.width=w+'px';canvas.style.height=h+'px';
   const ctx=canvas.getContext('2d');if(!ctx)return;ctx.scale(dpr,dpr);ctx.fillStyle='#111315';ctx.fillRect(0,0,w,h);
   points=Core.merge(points,null,sourceTf);
   // TF5 retains a genuine partial current bucket even if SSE is interrupted.
   const now=Date.now();
   const pineCandles=derived?Core.aggregateM1(points,tf,symbol,now):points;
   const displayCandles=Core.brokerCandle(pineCandles,brokerQuote,symbol,tf,now);
   brokerShown=displayCandles.active;
   const data=displayCandles.candles.slice(-visible),last=data.at(-1);
   const display=Core.chartDisplay(planState,market,points),overlay=layers.plan?display.overlay:null,plan=overlay?.plan??{},side=overlay?.side;
   alert.hidden=!display.chop?.sideways;
   if(!alert.hidden){
    const stamp=display.chop.stale?' · Bacaan terakhir':'';
    alertDetail.textContent='Choppiness Index '+display.chop.index.toFixed(2)+stamp+' · Zon pelan disorok sementara.';
   }
   empty.hidden=!!last||Object.keys(plan).length>0;
   const observed=last?.observedAt||0,age=Date.now()-observed;
   // Freshness is derived from the actual latest accepted Pine candle, whether
   // recovered by HTTP or received through SSE. Never promote a stale quote.
   const fresh=observed>0&&age>=-5000&&age<=25000;
   badge.textContent=brokerShown?'LIVE · MT5':last?(fresh?(last.confirmed?'CANDLE TUTUP':'CANDLE LIVE'):'DATA TERAKHIR'):'TUNGGU FEED';badge.className='zc-chart-status'+(fresh?' is-live':'');
   note.textContent=(loadFailed?'Sejarah belum tersedia; paparan daripada feed yang diterima. ':'Sejarah sejak server bermula · maksimum 5 jam. ')+(last?'Candle: '+data.length+' · '+clock(last.time)+' MYT. ':'')+'Pelan indikator, bukan pengesahan order MT5.';
   if(derived)note.textContent=(loadFailed?'Sejarah M1 belum tersedia. ':'')+'TF'+tf+' daripada gabungan candle M1. Warna dan indikator ikut candle Pine M1 terakhir dalam blok.';
   const pineAt=points.at(-1)?.observedAt;
   if(pineAt>0)note.textContent+=' · Feed Pine: '+observedClock(pineAt)+' MYT · '+Math.max(0,Math.floor((now-pineAt)/1000))+'s lalu.';
   if(market?.signalObservedAt>0&&Number.isFinite(market.receivedAt)&&market.receivedAt>=market.signalObservedAt)
    note.textContent+=' · Pine ke server '+(market.receivedAt-market.signalObservedAt)+' ms.';
   if(brokerShown)note.textContent+=' · Tick MT5: '+observedClock(brokerQuote.at)+' MYT · umur '+Math.max(0,now-brokerQuote.at)+' ms.';
   if(layers.plan&&!display.chop?.sideways){
    if(overlay?.mode==='CANDIDATE')note.textContent+=' · '+(overlay.retained?'CALON TERAKHIR ':'CALON ')+side+' · SOP belum sah.';
    else if((!overlay||overlay.retained)&&display.direction)note.textContent+=' · HEMA '+display.direction+' · Tunggu pelan SOP.';
    if(display.previous?.plan?.entry)note.textContent+=' · Pelan '+display.previous.side+' terakhir '+fmt(display.previous.plan.entry)+
     (display.ended?(display.stopped?' · Harga lepas SL.':' · Harga capai TP5.'):' · Rujukan.');
    else if(overlay?.retained&&overlay.mode==='SOP')note.textContent+=' · PELAN TERAKHIR '+side+' · Tunggu setup baharu; bukan entry aktif.';
   }
   const levels=Object.keys(plan);
   if(!last&&!levels.length){readout.textContent='O —  H —  L —  C —';return;}
   const values=data.flatMap(p=>[p.low,p.high,...(layers.hema?[p.hema20,p.hema40]:[]),...(layers.basis?[p.basis]:[])]).filter(Number.isFinite);
   const price=brokerShown?brokerQuote.price:last?.close;
   values.push(...[price,...levels.map(k=>plan[k])].filter(Number.isFinite));
   if(layers.plan)values.push(...data.map(p=>p.solidTrail).filter(Number.isFinite));
   if(overlay?.solid!==null&&Number.isFinite(overlay?.solid))values.push(overlay.solid);
   let min=Math.min(...values),max=Math.max(...values),range=Math.max(max-min,.1);min-=range*.13;max+=range*.16;range=max-min;
   const left=12,right=w-83,topY=24,waveHeight=layers.wave&&h>=260?68:0,bottom=h-32-waveHeight;
   const plotW=right-left,plotH=bottom-topY;
   const reserve=(levels.length||Number.isFinite(overlay?.solid))?Math.min(175,plotW*.3):Math.max(8,plotW*.06);
   const step=(plotW-reserve)/Math.max(data.length,12);
   const x=i=>left+(i+.5)*step,y=v=>topY+(max-v)/range*plotH;
   const labelX=left+plotW-reserve+5;
   const startX=time=>{
    if(!data.length||!time||time<data[0].time)return left;
    const interval=Number(tf)*60000;
    const anchor=Math.floor(time/interval)*interval;
    const index=data.findIndex(p=>p.time>=anchor);
    return index===-1?x(data.length-1):Math.max(left,x(index));
   };
   const line=(x1,y1,x2,y2,color,width=1)=>{
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
   };
   ctx.font='11px system-ui';
   for(let i=0;i<=8;i++){
    const yy=topY+i*plotH/8;
    line(left,yy,right,yy,'#202426');
    ctx.fillStyle='#a3adb2';ctx.fillText(fmt(max-i*range/8),right+7,yy+4);
   }
   for(let i=0;i<=6;i++)line(left+i*plotW/6,topY,left+i*plotW/6,bottom,'#202426');
   if(overlay?.zone){
    const [a,b]=overlay.zone.map(y),zoneX=startX(overlay.startedAt);
    const box=[zoneX,Math.min(a,b),labelX-zoneX,Math.abs(a-b)];
    ctx.fillStyle='#ffd82627';ctx.fillRect(...box);
    ctx.strokeStyle='#ddbb4488';ctx.lineWidth=1;ctx.strokeRect(...box);
   }
   // Draw only received points. Missing feed intervals are never interpolated.
   if(layers.hema)for(let i=1;i<data.length;i++){
    const a=data[i-1],b=data[i];if(b.time-a.time>Number(tf)*60000||![a.hema20,a.hema40,b.hema20,b.hema40].every(Number.isFinite))continue;
    const trend=b.hema20>b.hema40?'0,255,187':'255,17,0';
    ctx.fillStyle='rgba('+trend+',.30)';ctx.beginPath();ctx.moveTo(x(i-1),y(a.hema20));ctx.lineTo(x(i),y(b.hema20));ctx.lineTo(x(i),y(b.hema40));ctx.lineTo(x(i-1),y(a.hema40));ctx.closePath();ctx.fill();
    for(const key of ['hema20','hema40'])line(x(i-1),y(a[key]),x(i),y(b[key]),'rgba('+trend+',.34)');
   }
   if(layers.basis){
    ctx.strokeStyle='#ad7dcf';ctx.lineWidth=1;ctx.beginPath();let prev=null;
    data.forEach((p,i)=>{
     if(!Number.isFinite(p.basis)){prev=null;return;}
     if(prev===null||p.time-prev>Number(tf)*60000)ctx.moveTo(x(i),y(p.basis));else ctx.lineTo(x(i),y(p.basis));
     prev=p.time;
    });ctx.stroke();
   }
   const body=Math.max(2,Math.min(11,step*.65));
   data.forEach((p,i)=>{
    const xx=x(i),up=p.close>=p.open;ctx.strokeStyle=ctx.fillStyle=p.barColor??(up?'#26a69a':'#ef5350');ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(xx,y(p.high));ctx.lineTo(xx,y(p.low));ctx.stroke();ctx.fillRect(xx-body/2,Math.min(y(p.open),y(p.close)),body,Math.max(1.5,Math.abs(y(p.open)-y(p.close))));
   });
   if(layers.plan){
    ctx.strokeStyle='#e8c359';ctx.beginPath();let prev=null;
    data.forEach((p,i)=>{
     if(!Number.isFinite(p.solidTrail)){prev=null;return;}
     if(prev===null||p.time-prev.time>Number(tf)*60000)ctx.moveTo(x(i),y(p.solidTrail));
     else {ctx.lineTo(x(i),y(prev.solidTrail));ctx.lineTo(x(i),y(p.solidTrail));}
     prev=p;
    });ctx.stroke();
   }
   if(layers.labels){
    const bars=new Map(data.map((p,i)=>[p.time,i])),labels=new Map();
    for(const p of data)for(const a of p.annotations??[]){
     const index=bars.get(a[0]);
     if(index!==undefined&&!(data[index].solid&&/solid entry/i.test(a[2])))labels.set(JSON.stringify(a),a);
    }
    ctx.font='10px system-ui';
    for(const [index,price,text] of [...labels.values()].slice(-36)){
     const yy=y(price);
     if(yy<topY||yy>bottom)continue;
     const words=text.split('\n').slice(0,2).map(t=>t.slice(0,44));
     const width=Math.max(...words.map(t=>ctx.measureText(t).width))+12;
     const xx=Math.max(left,Math.min(right-width,x(bars.get(index))-width/2));
     const boxY=Math.max(topY,Math.min(bottom-words.length*12-5,yy-9));
     ctx.fillStyle=/CLOSE SEPARUH|SOLID V7/i.test(text)?'#e99619':/SELL|REJECT|CLOSE ALL|STOPLOSS/i.test(text)?'#d8384f':/Momentum Buy/i.test(text)?'#3561e0':'#08835c';
     ctx.fillRect(xx,boxY,width,words.length*12+5);
     ctx.fillStyle='#fff';
     words.forEach((t,i)=>ctx.fillText(t,xx+6,boxY+11+i*12));
    }
   }
   if(layers.labels)data.forEach((p,i)=>{
    if(!p.solid)return;
    const buy=p.solid==='BUY',xx=x(i);
    const caption='SOLID ENTRY '+p.solid+(Number.isFinite(p.solidPrice)?' · '+fmt(p.solidPrice):'');
    ctx.font='bold 10px system-ui';
    const width=ctx.measureText(caption).width+12;
    const px=Math.max(left,Math.min(right-width,xx-width/2));
    const anchor=y(buy?p.low:p.high);
    const py=Math.max(topY,Math.min(bottom-18,anchor+(buy?10:-29)));
    ctx.fillStyle=ctx.strokeStyle=buy?'#23775d':'#aa394c';
    ctx.beginPath();ctx.moveTo(xx,anchor);ctx.lineTo(xx,py+(buy?0:17));ctx.stroke();
    ctx.fillRect(px,py,width,18);
    ctx.fillStyle='#fff';ctx.fillText(caption,px+6,py+12);
   });
   const tags=[];
   const levelColors={sl:'#ff4057',entry:'#ffa51d',tp1:'#16dc91',tp2:'#16dc91',tp3:'#16dc91',tp4:'#13a99e',tp5:'#14c9e2'};
   if(Number.isFinite(overlay?.solid)){
    const refSide=overlay.solidSide||side,yy=y(overlay.solid),color=refSide==='BUY'?'#199d68':'#e74054';
    ctx.setLineDash([6,5]);line(startX(overlay.solidStartedAt??overlay.startedAt),yy,labelX,yy,color,1.5);ctx.setLineDash([]);
    tags.push({label:(overlay.solidLabel||'SOLID ')+refSide+' '+fmt(overlay.solid),yy,color,ink:'#fff'});
   }
   for(const key of levels){
    const yy=y(plan[key]),color=overlay.retained&&display.ended?'#708590':levelColors[key];
    const preview=overlay.mode==='CANDIDATE'||overlay.retained===true;
    if(preview)ctx.setLineDash([5,4]);
    line(startX(overlay.startedAt),yy,labelX,yy,color,preview?1:1.5);
    ctx.setLineDash([]);
    const label=overlay.retained?(key==='entry'?(overlay.mode==='SOP'?(display.ended?'ENTRY TAMAT ':'ENTRY SOP TERAKHIR '):'CALON TERAKHIR ')+side:'LAMA '+key.toUpperCase()):key==='entry'?(preview?'CALON '+side+' (BUKAN ENTRY)':(overlay.entryLabel||'ENTRY ')+side):(preview?'CALON ':'')+key.toUpperCase()+(overlay.mode==='SOP'?' SOP':'');
    tags.push({label:label+' '+fmt(plan[key]),yy,color,ink:'#131719'});
   }
   tags.sort((a,b)=>a.yy-b.yy);
   let previous=topY-18;
   for(const [i,tag] of tags.entries()){
    const yy=Math.min(bottom-9-(tags.length-i-1)*18,Math.max(previous+18,tag.yy));
    previous=yy;
    ctx.font='bold 10px system-ui';
    const width=Math.min(right-labelX-2,ctx.measureText(tag.label).width+16);
    line(labelX,tag.yy,labelX+6,yy,tag.color);
    ctx.fillStyle=tag.color;
    ctx.beginPath();ctx.moveTo(labelX,yy);ctx.lineTo(labelX+6,yy-8);ctx.lineTo(labelX+width,yy-8);
    ctx.lineTo(labelX+width,yy+8);ctx.lineTo(labelX+6,yy+8);ctx.closePath();ctx.fill();
    ctx.fillStyle=tag.ink;ctx.fillText(tag.label,labelX+8,yy+3,width-10);
   }
   if(last){const priceY=y(price),priceColor=last.barColor??(last.close>=last.open?'#15957f':'#e44951');
   ctx.setLineDash([2,4]);line(left,priceY,right,priceY,priceColor);ctx.setLineDash([]);
   ctx.fillStyle=priceColor;ctx.fillRect(right+2,priceY-8,w-right-4,16);
   ctx.fillStyle='#fff';ctx.font='bold 10px system-ui';ctx.fillText(fmt(price),right+7,priceY+3);}
   if(waveHeight){
    const waves=data.flatMap(p=>[p.waveTrend1,p.waveTrend2]).filter(Number.isFinite);
    const a=Math.min(0,...waves),b=Math.max(0,...waves);
    const waveY=v=>bottom+15+(b-v)*39/Math.max(1,b-a);
    ctx.strokeStyle='#263c46';ctx.beginPath();ctx.moveTo(left,bottom+5);ctx.lineTo(right,bottom+5);ctx.stroke();
    ctx.fillStyle='#a7bfca';ctx.font='10px system-ui';ctx.fillText('WaveTrend',right+6,bottom+19);
    for(const [key,color] of [['waveTrend1','#5fe1cc'],['waveTrend2','#f2bd78']]){
     ctx.strokeStyle=color;ctx.beginPath();let prev=null;
     data.forEach((p,i)=>{
      if(!Number.isFinite(p[key])){prev=null;return;}
      if(prev===null||p.time-prev>Number(tf)*60000)ctx.moveTo(x(i),waveY(p[key]));else ctx.lineTo(x(i),waveY(p[key]));
      prev=p.time;
     });ctx.stroke();
    }
   }
   ctx.fillStyle='#7893a7';ctx.font='10px system-ui';const tick=Math.max(1,Math.ceil(data.length/4));data.forEach((p,i)=>{if(i%tick===0)ctx.fillText(clock(p.time),x(i)-15,h-10);});
   if(!last){readout.textContent="Tiada candle terkini · pelan terakhir sahaja";return;}
   let chosen=last;
   if(hover!==null){const i=Math.max(0,Math.min(data.length-1,Math.round((hover-left)/step-.5)));chosen=data[i];const xx=x(i);ctx.setLineDash([3,4]);ctx.strokeStyle='#a0b8c166';ctx.beginPath();ctx.moveTo(xx,topY);ctx.lineTo(xx,bottom);ctx.stroke();ctx.setLineDash([]);}
   readout.textContent=clock(chosen.time)+' MYT  ·  O '+fmt(chosen.open)+'  H '+fmt(chosen.high)+'  L '+fmt(chosen.low)+'  C '+fmt(chosen.close)+'  ·  WT1 '+fmt(chosen.waveTrend1)+' / WT2 '+fmt(chosen.waveTrend2);
  }
  async function load(full=false){
   if(closed||inFlight===symbol)return;
   const id=++request,pair=symbol,tail=!full&&points.length>0?'&tail=12':'';inFlight=pair;lastHistoryRequest=Date.now();
   try{
    const r=await fetch('/api/analysis/chart?symbol='+encodeURIComponent(pair)+'&tf='+sourceTf+tail,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error('CHART_UNAVAILABLE');
    const j=await r.json();
    if(id!==request||closed)return;
    if(!j.ok||j.symbol!==pair||String(j.timeframe)!==sourceTf||!Array.isArray(j.candles))throw Error('CHART_INVALID');
    planState=Core.mergePlanState(planState,j.planState);
    for(const p of [...j.candles].sort((a,b)=>(a.overlayObservedAt??0)-(b.overlayObservedAt??0)))planState=Core.rememberPlan(planState,p);
    points=Core.merge(points,j.candles,sourceTf);loadFailed=false;
   }catch(_){if(id===request)loadFailed=true;}
   finally{if(id===request){inFlight=null;draw();}}
  }
  canvas.addEventListener('pointermove',e=>{hover=e.clientX-canvas.getBoundingClientRect().left;draw();});canvas.addEventListener('pointerleave',()=>{hover=null;draw();});
  const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(draw):null;observer?.observe(stage);
  // SSE pushes immediately; bounded HTTP reconciliation also keeps the visible
  // chart current if SSE is idle, out of order, or resumes after tab suspension.
  // Authenticated history is the actual Pine feed, not synthetic market data.
  function recoverHistory(force=false){
   if(closed||document.visibilityState==='hidden'||host.hidden||!box.getClientRects().length)return;
   if(force||Date.now()-lastHistoryRequest>=5000)load(force);
  }
  const refresh=setInterval(recoverHistory,5000);
  const onVisible=()=>{if(document.visibilityState!=='hidden')recoverHistory(true);};
  const onPageShow=e=>{if(e.persisted)recoverHistory(true);};
  function dispose(){
   if(closed)return;closed=true;clearInterval(refresh);cancelAnimationFrame(quoteFrame);observer?.disconnect();
   document.removeEventListener('visibilitychange',onVisible);
   window.removeEventListener('pageshow',onPageShow);
   window.removeEventListener('pagehide',onPageHide);
  }
  // A BFCache pagehide is a temporary suspension, not the end of this chart.
  const onPageHide=e=>{if(!e.persisted)dispose();};
  document.addEventListener('visibilitychange',onVisible);
  window.addEventListener('pageshow',onPageShow);
  window.addEventListener('pagehide',onPageHide);
  load();
  return {
   dispose(){dispose();box.remove();},
   update(m,isLive,chartMarket=null){
    market=m?.symbol===symbol&&String(m.timeframe)===sourceTf?m:null;live=!!market&&isLive;
    if(chartMarket?.symbol===symbol&&String(chartMarket.timeframe)===sourceTf){
     const exact=Core.point(chartMarket);
     if(exact){planState=Core.rememberPlan(planState,exact);points=Core.merge(points,exact,sourceTf);}
    }
    const p=Core.point(market);if(p){
     const previous=lastLiveBar;
     if(previous===null||p.time>previous){
      lastLiveBar=p.time;
      if(previous!==null&&live&&(p.time-previous>Number(sourceTf)*60000||
       !points.some(candle=>candle.time===previous&&candle.confirmed===true)))load(true);
     }
     planState=Core.rememberPlan(planState,p);
     points=Core.merge(points,p,sourceTf);
    }draw();},
   updateQuote(quote){
    if(closed||quote?.symbol!==symbol||!Number.isFinite(quote.at)||quote.at<=(brokerQuote?.at??0))return;
    brokerQuote=quote;
    if(!quoteFrame)quoteFrame=requestAnimationFrame(()=>{quoteFrame=0;draw();});
   },
   checkQuote(){
    if(brokerShown&&!Core.brokerCandle([],brokerQuote,symbol,tf).active)draw();
   },
   clear(pair=symbol){
    cancelAnimationFrame(quoteFrame);quoteFrame=0;brokerQuote=null;brokerShown=false;
    symbol=pair;points=[];planState=null;lastLiveBar=null;market=null;live=false;loadFailed=false;hover=null;request++;inFlight=null;lastHistoryRequest=0;
    subtitle.textContent=symbol+' · TF'+tf+' · '+sourceLabel;
    canvas.setAttribute('aria-label','Candle '+symbol+' TF'+tf+(derived?', candle dan elemen Pine M1':', ribbon HEMA dan paras pelan indikator'));
    draw();load();
   },
   resize(){draw();recoverHistory();}
  };
 }
 window.ZenCoreIndicatorChart={mount};
})();
