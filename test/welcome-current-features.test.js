'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../welcome.html'),'utf8');
test('public landing matches active TF1/TF3 and retains registration, video and risk disclosure',()=>{
 assert.match(html,/TF1 \(1 minit\).*TF3 \(3 minit\)/);
 assert.doesNotMatch(html,/TF15|Intraday/);
 for(const term of ['HEMA TF3 semasa','TP1–TP5','StepLock gabungan','setiap 30 minit','Webhook Security','Sistem Status','Owner dan System Admin','5s / 30s'])assert.ok(html.includes(term),term);
 assert.match(html,/<!-- registration-links -->/);
 assert.match(html,/src="\/media\/zencore-promotion-150s\.mp4"/);
 assert.match(html,/poster="\/media\/zencore-promotion-150s\.jpg"/);
 assert.match(html,/href="\/login"/);
 assert.match(html,/tidak menjamin profit/i);
 assert.doesNotMatch(html,/href="\/admin\/|\/api\/admin\/|ZENCORE_WEBHOOK_SECRET/);
 assert.equal((html.match(/<article class="feature">/g)||[]).length,9);
 const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]));
 for(const m of html.matchAll(/href="#([^"]+)"/g))assert.ok(ids.has(m[1]),'missing anchor '+m[1]);
});
test('dashboard marketing uses genuine captured images, dated scope and no live signal claim',()=>{
 for(const name of ['dashboard-scanner-20261216.jpg','dashboard-chart-20261216.jpg','dashboard-insights-20261216.jpg']){
  assert.ok(html.includes('/media/'+name),name);
  const b=fs.readFileSync(path.join(__dirname,'../assets/landing',name));assert.ok(b.length>20000);assert.equal(b.readUInt16BE(0),0xffd8);
 }
 for(const term of ['Scanner Entry','Peta Harga 3D','Power Meter','Forecast','Chop Index','Trend MTF','Bukan win rate','Bukan signal semasa','tangkapan skrin dashboard sebenar'])assert.ok(html.includes(term),term);
 assert.doesNotMatch(html,/Ilustrasi antaramuka|Contoh antaramuka/);
});
