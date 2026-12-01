(() => {
 'use strict';
 const Core=window.ZenCoreIndicatorData;
 if(!Core)return;
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
 const clock=t=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit'}).format(t);
 function mount(host,tf,symbol='XAUUSD'){
  let points=[],market=null,live=false,visible=80,hover=null,closed=false,loadFailed=false,request=0;
  const layers={hema:true,basis:true,plan:true,wave:true,panels:true,labels:true};
  let panelKey='';
  const fmt=v=>Number.isFinite(v)?v.toFixed(symbol==='XAUUSD'?3:2):'—';
  const box=node('section',null,'zc-indicator-chart');box.setAttribute('aria-label','Chart indikator ZenCore TF'+tf);
  const top=node('div',null,'zc-chart-top'),heading=node('div'),badge=node('span','TUNGGU FEED','zc-chart-status');
  const subtitle=node('small',symbol+' · TF'+tf+' · Data Pine');
  heading.append(node('strong','ZENCORE CHART'),subtitle);
  const controls=node('div',null,'zc-chart-controls');
  for(const [text,title,change] of [['−','Lihat lebih banyak candle',()=>{visible=Math.min(300,visible+20);}],['+','Besarkan candle',()=>{visible=Math.max(12,visible-20);}],['Reset','Reset zoom chart',()=>{visible=80;hover=null;}]]){
   const b=node('button',text);b.type='button';b.setAttribute('aria-label',title+' TF'+tf);b.onclick=()=>{change();draw();};controls.append(b);
  }
  for(const [key,label] of [['hema','HEMA'],['basis','Basis'],['plan','Pelan'],['wave','WaveTrend'],['panels','Pro Fusion'],['labels','Label Pine']]){
   const button=node('button',label);
   button.type='button';button.setAttribute('aria-pressed','true');
   button.onclick=()=>{layers[key]=!layers[key];button.setAttribute('aria-pressed',String(layers[key]));draw();};
   controls.append(button);
  }
  top.append(heading,badge,controls);
  const legend=node('div',null,'zc-chart-legend');
  for(const [text,cls] of [['Warna candle Pine','candle'],['HEMA20','fast'],['HEMA40','slow'],['SOLID ENTRY BUY / SELL','solid'],['SOLID · ENTRY · SL · TP','plan']])legend.append(node('span',text,cls));
  const readout=node('div','O —  H —  L —  C —','zc-chart-ohlc'),stage=node('div',null,'zc-chart-stage'),canvas=node('canvas'),empty=node('div','Menunggu candle Pine TF'+tf+'. Tiada candle rekaan.','zc-chart-empty');
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Candle '+symbol+' TF'+tf+', ribbon HEMA dan paras pelan indikator');stage.append(canvas,empty);
  const note=node('p','Sejarah dikumpul sejak server bermula, maksimum 5 jam. Pelan indikator, bukan pengesahan order MT5.','zc-chart-note');
  const nativePanels=node('div',null,'zc-native-panels');
  const panelMessage=node('small','Menunggu snapshot panel daripada Pine.','zc-native-message');
  nativePanels.append(panelMessage);
  box.append(top,legend,readout,stage,nativePanels,note);host.append(box);
  function drawPanels(){
   nativePanels.hidden=!layers.panels;
   if(!layers.panels)return;
   const groups=Core.chartPanels(market?.setupMeta?.chartVisual),key=JSON.stringify(groups);
   if(key===panelKey)return;
   panelKey=key;
   nativePanels.replaceChildren(...Object.entries(groups).map(([name,cells])=>{
    const section=node('section',null,'zc-native-panel');
    section.dataset.panel=name;
    section.setAttribute('aria-label','ZenCore Pro Fusion');
    const rows=new Map();
    for(const cell of cells){if(!rows.has(cell[1]))rows.set(cell[1],[]);rows.get(cell[1]).push(cell);}
    for(const [rowIndex,items] of [...rows].sort(([a],[b])=>a-b)){
     const row=node('div',null,'zc-native-row');
     items.sort((a,b)=>a[0]-b[0]).forEach(([column, ,value,fg,bg])=>{
      const item=node('span',value);
      const isHeading=[0,1,5,9,13,16,18,19].includes(rowIndex);
      item.style.gridColumn=isHeading?'1 / -1':rowIndex===17&&column===1?'2 / -1':String(column+1);
      if(fg)item.style.color=fg;
      if(bg)item.style.backgroundColor=bg;
      row.append(item);
     });
     section.append(row);
    }
    return section;
   }));
   if(!nativePanels.childElementCount)nativePanels.append(panelMessage);
  }
  function draw(){
   if(closed)return;
   drawPanels();
   const rect=stage.getBoundingClientRect();if(rect.width<20)return;
   const w=Math.round(rect.width),h=Math.round(rect.height),dpr=Math.min(window.devicePixelRatio||1,2);
   canvas.width=w*dpr;canvas.height=h*dpr;canvas.style.width=w+'px';canvas.style.height=h+'px';
   const ctx=canvas.getContext('2d');if(!ctx)return;ctx.scale(dpr,dpr);ctx.fillStyle='#07131e';ctx.fillRect(0,0,w,h);
   points=Core.merge(points,null,tf);
   const data=points.slice(-visible),last=data.at(-1);
   empty.hidden=!!last;
   const observed=last?.observedAt||0,age=Date.now()-observed;
   const fresh=live&&age>=-5000&&age<=(Number(tf)===1?60000:30000);
   badge.textContent=last?(fresh?'FEED LIVE':'DATA TERAKHIR'):'TUNGGU FEED';badge.className='zc-chart-status'+(fresh?' is-live':'');
   note.textContent=(loadFailed?'Sejarah belum tersedia; paparan daripada feed yang diterima. ':'Sejarah sejak server bermula · maksimum 5 jam. ')+(last?'Candle: '+data.length+' · '+clock(last.time)+' MYT. ':'')+'Pelan indikator, bukan pengesahan order MT5.';
   if(!last){readout.textContent='O —  H —  L —  C —';return;}
   const overlay=layers.plan?Core.planOverlay(market):null,plan=overlay?.plan??{},side=overlay?.side;
   const levels=Object.keys(plan);
   const values=data.flatMap(p=>[p.low,p.high,...(layers.hema?[p.hema20,p.hema40]:[]),...(layers.basis?[p.basis]:[])]).filter(Number.isFinite);
   values.push(...levels.map(k=>plan[k]));
   if(layers.plan)values.push(...data.map(p=>p.solidTrail).filter(Number.isFinite));
   if(overlay?.solid!==null&&Number.isFinite(overlay?.solid))values.push(overlay.solid);
   let min=Math.min(...values),max=Math.max(...values),range=Math.max(max-min,.1);min-=range*.13;max+=range*.16;range=max-min;
   const left=12,right=w<500?91:106,topY=24,waveHeight=layers.wave&&h>=260?68:0,bottom=h-32-waveHeight,plotW=w-left-right,plotH=bottom-topY;
   const step=plotW/Math.max(data.length,12),x=i=>left+(i+.5)*step,y=v=>topY+(max-v)/range*plotH;
   ctx.font='11px system-ui';ctx.lineWidth=1;
   for(let i=0;i<=5;i++){const yy=topY+i*plotH/5;ctx.strokeStyle='#18303e';ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right+2,yy);ctx.stroke();ctx.fillStyle='#8ba3b5';ctx.fillText(fmt(max-i*range/5),w-right+7,yy+4);}
   const setupIndex=overlay?.startedAt?data.findIndex(p=>p.time>=overlay.startedAt):-1;
   const startX=setupIndex>0?x(setupIndex):left;
   if(overlay?.zone){
    const [a,b]=overlay.zone.map(y);
    ctx.fillStyle='#e2b65d22';
    ctx.fillRect(startX,Math.min(a,b),w-right-startX,Math.abs(a-b));
   }
   // Draw only received points. Missing feed intervals are never interpolated.
   if(layers.hema)for(let i=1;i<data.length;i++){
    const a=data[i-1],b=data[i];if(b.time-a.time>Number(tf)*60000||![a.hema20,a.hema40,b.hema20,b.hema40].every(Number.isFinite))continue;
    ctx.fillStyle=b.hema20>=b.hema40?'#27d5ae24':'#f2718524';ctx.beginPath();ctx.moveTo(x(i-1),y(a.hema20));ctx.lineTo(x(i),y(b.hema20));ctx.lineTo(x(i),y(b.hema40));ctx.lineTo(x(i-1),y(a.hema40));ctx.closePath();ctx.fill();
   }
   for(const [key,color] of [...(layers.hema?[['hema20','#45ddbd'],['hema40','#eeaf67']]:[]),...(layers.basis?[['basis','#c7a2ff']]:[])]){
    ctx.strokeStyle=color;ctx.lineWidth=1.7;ctx.beginPath();let started=false,prev=null;
    data.forEach((p,i)=>{if(!Number.isFinite(p[key])){started=false;return;}if(!started||p.time-prev>Number(tf)*60000)ctx.moveTo(x(i),y(p[key]));else ctx.lineTo(x(i),y(p[key]));started=true;prev=p.time;});ctx.stroke();
   }
   const body=Math.max(2,Math.min(11,step*.65));
   data.forEach((p,i)=>{
    const xx=x(i),up=p.close>=p.open;ctx.strokeStyle=ctx.fillStyle=p.barColor??(up?'#4bd8b4':'#f47788');ctx.lineWidth=1;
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
     if(index!==undefined&&!(data[index].solid&&/solid entry|(?:BUY|SELL) SOLID V7/i.test(a[2])))labels.set(JSON.stringify(a),a);
    }
    ctx.font='10px system-ui';
    for(const [index,price,text] of [...labels.values()].slice(-36)){
     const yy=y(price);
     if(yy<topY||yy>bottom)continue;
     const words=text.split('\n').slice(0,2).map(t=>t.slice(0,44));
     const width=Math.max(...words.map(t=>ctx.measureText(t).width))+12;
     const xx=Math.max(left,Math.min(w-right-width,x(bars.get(index))-width/2));
     const boxY=Math.max(topY,Math.min(bottom-words.length*12-5,yy-9));
     ctx.fillStyle=/CLOSE ALL|SELL|REJECT|STOPLOSS/i.test(text)?'#a9394d':/CLOSE SEPARUH|FIGHTER/i.test(text)?'#9a5f12':'#246b56';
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
    const px=Math.max(left,Math.min(w-right-width,xx-width/2));
    const anchor=y(buy?p.low:p.high);
    const py=Math.max(topY,Math.min(bottom-18,anchor+(buy?10:-29)));
    ctx.fillStyle=ctx.strokeStyle=buy?'#23775d':'#aa394c';
    ctx.beginPath();ctx.moveTo(xx,anchor);ctx.lineTo(xx,py+(buy?0:17));ctx.stroke();
    ctx.fillRect(px,py,width,18);
    ctx.fillStyle='#fff';ctx.fillText(caption,px+6,py+12);
   });
   const tags=[];
   if(Number.isFinite(overlay?.solid)){
    const sy=y(overlay.solid);
    ctx.strokeStyle=side==='BUY'?'#8affc9':'#ff9cac';
    ctx.setLineDash([6,5]);ctx.beginPath();ctx.moveTo(startX,sy);ctx.lineTo(w-right,sy);ctx.stroke();ctx.setLineDash([]);
    tags.push({label:'SOLID '+fmt(overlay.solid),yy:sy,color:ctx.strokeStyle});
   }
   for(const k of levels){
    const yy=y(plan[k]),color=k==='sl'?'#f47788':k==='entry'?'#e2ecf7':'#4bd8b4';ctx.strokeStyle=color;ctx.lineWidth=.9;ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(startX,yy);ctx.lineTo(w-right+3,yy);ctx.stroke();ctx.setLineDash([]);tags.push({label:k.toUpperCase()+' '+fmt(plan[k]),yy,color});
   }
   tags.sort((a,b)=>a.yy-b.yy);let prior=-100;
   for(const tag of tags){const yy=Math.min(bottom,Math.max(topY,tag.yy,prior+14));prior=yy;ctx.fillStyle='#091923';ctx.fillRect(w-right+3,yy-9,right-5,14);ctx.fillStyle=tag.color;ctx.font='bold 10px system-ui';ctx.fillText(tag.label,w-right+7,yy+2);}
   if(waveHeight){
    const waves=data.flatMap(p=>[p.waveTrend1,p.waveTrend2]).filter(Number.isFinite);
    const a=Math.min(0,...waves),b=Math.max(0,...waves);
    const waveY=v=>bottom+15+(b-v)*39/Math.max(1,b-a);
    ctx.strokeStyle='#263c46';ctx.beginPath();ctx.moveTo(left,bottom+5);ctx.lineTo(w-right,bottom+5);ctx.stroke();
    ctx.fillStyle='#a7bfca';ctx.font='10px system-ui';ctx.fillText('WaveTrend',w-right+6,bottom+19);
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
   let chosen=last;
   if(hover!==null){const i=Math.max(0,Math.min(data.length-1,Math.round((hover-left)/step-.5)));chosen=data[i];const xx=x(i);ctx.setLineDash([3,4]);ctx.strokeStyle='#a0b8c166';ctx.beginPath();ctx.moveTo(xx,topY);ctx.lineTo(xx,bottom);ctx.stroke();ctx.setLineDash([]);}
   readout.textContent=clock(chosen.time)+' MYT  ·  O '+fmt(chosen.open)+'  H '+fmt(chosen.high)+'  L '+fmt(chosen.low)+'  C '+fmt(chosen.close)+'  ·  WT1 '+fmt(chosen.waveTrend1)+' / WT2 '+fmt(chosen.waveTrend2);
  }
  async function load(){
   if(closed)return;
   const id=++request,pair=symbol;
   try{
    const r=await fetch('/api/analysis/chart?symbol='+encodeURIComponent(pair)+'&tf='+tf,{credentials:'same-origin',cache:'no-store'});
    if(!r.ok)throw Error('CHART_UNAVAILABLE');
    const j=await r.json();
    if(id!==request||closed)return;
    if(!j.ok||j.symbol!==pair||String(j.timeframe)!==String(tf)||!Array.isArray(j.candles))throw Error('CHART_INVALID');
    points=Core.merge(points,j.candles,tf);loadFailed=false;
   }catch(_){if(id===request)loadFailed=true;}
   finally{if(id===request)draw();}
  }
  canvas.addEventListener('pointermove',e=>{hover=e.clientX-canvas.getBoundingClientRect().left;draw();});canvas.addEventListener('pointerleave',()=>{hover=null;draw();});
  const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(draw):null;observer?.observe(stage);
  const refresh=setInterval(load,60000);load();
  window.addEventListener('pagehide',()=>{closed=true;clearInterval(refresh);observer?.disconnect();},{once:true});
  return {
   update(m,isLive){market=m?.symbol===symbol?m:null;live=!!market&&isLive;const p=Core.point(market);if(p)points=Core.merge(points,p,tf);draw();},
   clear(pair=symbol){
    symbol=pair;points=[];market=null;live=false;loadFailed=false;hover=null;
    subtitle.textContent=symbol+' · TF'+tf+' · Data Pine';
    canvas.setAttribute('aria-label','Candle '+symbol+' TF'+tf+', ribbon HEMA dan paras pelan indikator');
    draw();load();
   },
   resize:draw
  };
 }
 window.ZenCoreIndicatorChart={mount};
})();
