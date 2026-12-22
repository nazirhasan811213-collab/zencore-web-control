(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.ZenCorePriceMap=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const levelNames=[['sl','SL pelan'],['entry','Entry'],['tp1','TP1'],['tp2','TP2'],['tp3','TP3'],['tp4','TP4'],['tp5','TP5']];
 const themes={
  BUY:{sky:'#153a3d',crest:'#267466',valley:'#152c3c',face:'#1c4a4e',outline:'#4b998b',mesh:'#a0ecdf2b',light:'#95ffd0',core:'#dcfff6'},
  SELL:{sky:'#42273e',crest:'#78516d',valley:'#221f36',face:'#4f304e',outline:'#9d667f',mesh:'#f2b9dc2c',light:'#ffa5c4',core:'#fff0f7'},
  WAIT:{sky:'#223545',outline:'#517188',mesh:'#a9c6d52b'}
 };
 function price(value){
  if(typeof value!=='number'&&typeof value!=='string'||String(value).trim()==='')return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>0?n:null;
 }
 function snapshot({market,symbol:pair,tf,current,scan,entryReady,quoteReading},previous){
  const symbol=pair??market?.symbol??previous?.symbol;
  const cached=previous?.tf===tf&&previous.symbol===symbol?previous:null;
  const at=quoteReading?.at??market?.signalObservedAt??market?.receivedAt;
  const latest=price(quoteReading?.price??market?.price);
  const useLatest=latest!==null&&(!cached?.at||!at||at>=cached.at);
  const quote=useLatest?latest:cached?.quote??null,observedAt=useLatest?at:cached?.at;
  const levels=scan?.levels??{};
  const side=[levels.side,market?.strategyNormal?.side].find(value=>value==='BUY'||value==='SELL');
  const direction=side==='BUY'?1:side==='SELL'?-1:0;
  const sl=price(levels.sl),entry=price(levels.entry),tp1=price(levels.tp1);
  const valid=direction&&sl&&entry&&tp1&&direction*(entry-sl)>0&&direction*(tp1-entry)>0;
  let rows=[],planSide=side;
  if(valid){
   rows=[{key:'sl',label:'SL pelan',value:sl},{key:'entry',label:'Entry',value:entry}];
   let last=entry;
   for(const [key,label] of levelNames.slice(2)){
    const value=price(levels[key]);if(!value||direction*(value-last)<=0)break;
    rows.push({key,label,value});last=value;
   }
  }else if(cached?.plan){rows=cached.plan.rows;planSide=cached.plan.side;}
  const stale=quoteReading?!quoteReading.live:!current,retained=scan?.visualMode==='RETAINED'||!current||!valid;
  const label=retained?'Pelan terakhir '+(planSide??'')+' · rujukan sahaja, tunggu setup baharu.':'';
  if(!rows.length)return {symbol,tf,stale,quote,at:observedAt,retained:false,plan:null,message:quote?'Menunggu pelan harga Pine untuk timeframe ini.':'Harga Pine belum tersedia.'};
  const sign=planSide==='BUY'?1:-1,first=rows[0].value,last=rows.at(-1).value;
  const span=sign*(last-first),toProgress=value=>.08+.84*sign*(value-first)/span;
  const above=quote===null?null:rows.filter(r=>r.key.startsWith('tp')&&sign*(quote-r.value)>=0).at(-1);
  const status=retained?label+(stale?' · Data Pine lewat.':''):scan?.visualMode==='CANDIDATE'?'Calon '+planSide+' dari Pine · belum sah untuk entry.':
   quote!==null&&sign*(quote-first)<=0?'Harga di paras SL pelan atau lebih jauh.':
   above?'Harga Pine berada di '+above.label+' atau lebih jauh.':
   !entryReady?'Pelan '+planSide+' tersedia. Tunggu pengesahan entry.':'Semak pelan '+planSide+' dan status posisi MT5.';
  return {symbol,tf,quote,at:observedAt,stale,retained,message:status,plan:{side:planSide,rows:rows.map(r=>({...r,progress:toProgress(r.value)})),
    marker:quote===null?null:Math.min(.96,Math.max(.04,toProgress(quote)))}};
 }
 function mount(card){
  const scene=card.querySelector('[data-price-map]');
  if(!scene)return null;
  const viewport=scene.querySelector('[data-map-viewport]'),canvas=viewport.querySelector('canvas');
  const ctx=canvas.getContext('2d');
  const heading=scene.querySelector('[data-map-timeframe]'),state=scene.querySelector('[data-map-status]');
  const quote=scene.querySelector('[data-map-quote]'),quoteLabel=scene.querySelector('[data-map-quote-label]');
  const levels=scene.querySelector('[data-map-levels]'),readout=scene.querySelector('[data-map-readout]');
  const time=new Intl.DateTimeFormat('ms-MY',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let width=0,height=0,model,selected,format,geometry='',marker=null,request=0;
  const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  function updateDetail(){
   const row=model.plan?.rows.find(row=>row.key===selected);
   if(!row||model.stale||model.retained||model.quote===null){text(readout,model.message);return;}
   const labels=levels.querySelectorAll('button');
   labels.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.level===selected)));
   text(readout,row.label+' '+format(row.value)+' · Jarak '+format(Math.abs(model.quote-row.value))+' dari harga Pine.');
  }
  function point(p,depth=0,lift=0){
   const inset=width<420?15:30;
   const side=model.plan.side==='BUY'?1:-1;
   const bend=.085*Math.sin(Math.PI*(p-.03))-.015;
   return [inset+p*(width-2*inset)+(depth+bend)*width*.105,height*.53-side*height*.51*(p-.5)+(depth+bend)*height*.145-lift];
  }
  function path(points, close = false) {
    ctx.beginPath();
    points.forEach(([x,y], i) => i === 0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y));
    if (close) ctx.closePath();
  }
  function stroke(points, color, size = 1) {
    path(points); ctx.strokeStyle = color; ctx.lineWidth = size; ctx.stroke();
  }
  function solid(points, color, edge) {
    path(points,true); ctx.fillStyle = color; ctx.fill();
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 1; ctx.stroke(); }
  }
  function strip(a,b,back,front,heightAt = () => 0) {
    const sections = Array.from({length: 27}, (_,i) => a + (b-a)*i/26);
    return [...sections.map(p=>point(p,back,heightAt(p))), ...sections.reverse().map(p=>point(p,front,heightAt(p)))];
  }
  function ramp(x0,y0,x1,y1,stops) {
    const g = ctx.createLinearGradient(x0,y0,x1,y1);
    stops.forEach(([stop,color])=>g.addColorStop(stop,color));
    return g;
  }
  function drawSky(theme) {
    const sky = ctx.createRadialGradient(width*.5,height*.20,4,width*.54,height*.35,width*.68);
    sky.addColorStop(0,theme.sky); sky.addColorStop(1,'#08111e');
    ctx.fillStyle = sky; ctx.fillRect(0,0,width,height);
    const ground = height * .61;
    for (let i=0;i<=14;i++) {
      const x=width*i/14;
      stroke([[width*.49+(x-width*.49)*.26,ground],[x,height]],'#bce6ff16');
    }
    for (let i=0;i<7;i++) {
      const y=ground+(height-ground)*(i/6)**2;
      stroke([[0,y],[width,y]],'#bce6ff16');
    }
  }
  function drawHill(theme) {
    const a=.033, b=.954, back=-.71, front=.69;
    const bottom = p => -Math.max(height*.09,height*.78-point(p,front)[1]);
    solid(strip(a,b,front,front+.13,bottom),'#070f1c');
    const rim = Array.from({length:27},(_,i)=>a+(b-a)*i/26);
    const face = [...rim.map(p=>point(p,front)),...rim.reverse().map(p=>point(p,front,bottom(p)))];
    solid(face,ramp(0,height*.39,0,height*.9,[[0,theme.face],[1,'#111929']]),theme.outline);
    const end=model.plan.side==="BUY"?b:a;
    solid([point(end,back),point(end,front),point(end,front,bottom(end)),point(end,back,bottom(end))],theme.face,theme.outline);
    solid(strip(a,b,back,front),ramp(0,height*.26,width,height*.65,[[0,theme.valley],[.50,theme.crest],[1,theme.valley]]),theme.outline);
    for (let i=0;i<=21;i++) {
      const at=a+(b-a)*i/21;
      stroke([point(at,back),point(at,front)],theme.mesh);
      if(i%2===0)stroke([point(at,front),point(at,front,bottom(at))],theme.mesh);
    }
    for (let rank=-3;rank<=3;rank++) {
      stroke(Array.from({length:27},(_,i)=>point(a+(b-a)*i/26,rank*.17)),theme.mesh);
    }
    solid(strip(a,b,-.205,.205),'#0b1726dc',theme.outline);
    ctx.setLineDash([4,7]);
    stroke(Array.from({length:27},(_,i)=>point(a+(b-a)*i/26)),'#bacdde77');
    ctx.setLineDash([]);
  }
  function draw(){
   if(!ctx||!width||!height||!model)return;
   const theme=themes[model.plan?.side??'WAIT'];
   drawSky(theme);
   if(!model.plan)return;
   drawHill(theme);
   const last=model.plan.rows.at(-1);
   ctx.font='600 10px system-ui';
   ctx.textAlign='center';
   let previousRight=-Infinity;
   for(const row of model.plan.rows){
    const color=row.key==='sl'?'#ffadb7':row.key==='entry'?'#ffda93':theme.light;
    stroke([point(row.progress,-.26),point(row.progress,.26)],color,row.key==='entry'?3:1.5);
    if(width<440&&row!==last&&!['sl','entry','tp1'].includes(row.key))continue;
    const [x,y]=point(row.progress,.43);
    const label=row.key==='sl'?'SL':row.label;
    const half=ctx.measureText(label).width/2;
    if(x-half<previousRight+5||x-half<2||x+half>width-2)continue;
    ctx.fillStyle=color;
    ctx.fillText(label,x,y+12);
    previousRight=x+half;
   }
   if(marker===null)return;
   const [x,y]=point(marker);
   ctx.save();
   ctx.shadowColor=model.stale?'#afbdcb':theme.light;
   ctx.shadowBlur=14;
   ctx.fillStyle=model.stale?'#becbd1':theme.core;
   ctx.beginPath();ctx.arc(x,y-5,7,0,Math.PI*2);ctx.fill();
   ctx.restore();
  }
  function resize(){
   width=viewport.clientWidth;height=viewport.clientHeight;
   if(!ctx||!width||!height)return;
   const scale=Math.min(window.devicePixelRatio||1,2);
   canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
   ctx.setTransform(scale,0,0,scale,0,0);
   draw();
  }
  new ResizeObserver(resize).observe(viewport);
  function move(target,interpolate){
   cancelAnimationFrame(request);
   if(target===null||!interpolate||marker===null||reduced.matches){marker=target;draw();return;}
   const start=marker,at=performance.now();
   function frame(now){
    const progress=Math.min(1,(now-at)/320);
    marker=start+(target-start)*(1-(1-progress)**3);draw();
    if(progress<1)request=requestAnimationFrame(frame);
   }
   request=requestAnimationFrame(frame);
  }
  return {update(input,formatter){
   const next=snapshot(input,model);
   if(JSON.stringify(next)===JSON.stringify(model))return;
   format=formatter;
   const signature=JSON.stringify([next.tf,next.plan?.side,next.plan?.rows]);
   const changed=signature!==geometry;
   const animate=!next.stale&&!changed&&model?.quote!==next.quote;
   if(changed){
    geometry=signature;selected=undefined;
    levels.replaceChildren(...(next.plan?.rows??[]).map(row=>{
     const button=document.createElement('button'),label=document.createElement('span');
     button.type='button';button.dataset.level=row.key;button.setAttribute('aria-pressed','false');
     label.textContent=row.label;button.append(label,format(row.value));
     button.addEventListener('click',()=>{selected=row.key;updateDetail();});
     return button;
    }));
   }
   model=next;
   scene.dataset.direction=next.plan?.side.toLowerCase()??'wait';
   scene.dataset.stale=String(next.stale);
   text(heading,'TF'+next.tf+(Number.isFinite(next.at)?' · '+time.format(next.at)+' MYT':''));
   text(state,next.retained?'Pelan terakhir':next.stale?'Data lewat':next.plan?.side??(next.quote?'Tunggu setup':'Tunggu data'));
   text(quoteLabel,next.stale?'Harga terakhir':'Harga Pine');
   text(quote,format(next.quote));
   updateDetail();
   move(next.plan?.marker??null,animate);
  }};
 }
 return {mount,snapshot};
});

