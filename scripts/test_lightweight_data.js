'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {buildSummary}=require('./build_site_summary');
const wom=JSON.parse(fs.readFileSync('docs/data/wom-cache.json')),temple=JSON.parse(fs.readFileSync('docs/data/temple-clog.json')),prices=JSON.parse(fs.readFileSync('docs/data/ge-prices.json')),saved=JSON.parse(fs.readFileSync('docs/data/site-summary.json'));
assert.deepEqual(saved,buildSummary(wom,temple,prices),'committed lightweight summary must match the heavy saved sources');
const heavy=fs.statSync('docs/data/wom-cache.json').size+fs.statSync('docs/data/temple-clog.json').size+fs.statSync('docs/data/ge-prices.json').size,light=fs.statSync('docs/data/site-summary.json').size;
assert(light<heavy*.04,`summary should stay below 4% of the full payload; ${light} / ${heavy}`);
const keys=['dikste','big dog aura','lijpste','poep aura','lompste'],DAY=86400000;
function snaps(doc,key){const rows=[...(doc.snapshots?.[key]||[])],latest=doc.profiles?.[key]?.latestSnapshot;if(latest&&!rows.some(x=>x.createdAt===latest.createdAt))rows.push(latest);return rows.filter(x=>x?.createdAt&&x?.data).sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt))}
function gain(doc,key,days){const rows=snaps(doc,key),end=rows.at(-1),target=Date.parse(end.createdAt)-days*DAY;let start=null;for(const row of rows){if(Date.parse(row.createdAt)<=target)start=row;else break}start=start||rows[0];return (+end.data.skills.overall.experience||0)-(+start.data.skills.overall.experience||0)}
for(const key of keys){
 assert(saved.wom.profiles[key]?.latestSnapshot?.data,'latest profile retained for '+key);
 assert(saved.wom.snapshots[key].length<=6,'only period anchors retained for '+key);
 assert.deepEqual(saved.wom.profiles[key].latestSnapshot,wom.profiles[key].latestSnapshot);
 for(const days of [7,30,90,180,365])assert.equal(gain(saved.wom,key,days),gain(wom,key,days),`${key} ${days}-day overview gain`);
 for(const [period,players] of Object.entries(wom.gains)){
  for(const [name,skill] of Object.entries(players[key]?.data?.skills||{})){
   const lite=saved.wom.gains[period][key].data.skills[name];
   for(const field of ['experience','level'])assert.equal(lite[field].gained,skill?.[field]?.gained,`${key} ${period} ${name} ${field}`);
  }
 }
 for(const metric of ['chambers_of_xeric','chambers_of_xeric_challenge_mode']){
  const observations=rows=>rows.map(r=>[r.createdAt,r.data.bosses?.[metric]?.kills]).filter(([,n])=>Number.isFinite(n)&&n>=0);
  const changes=observations(snaps(wom,key)).filter(([,n],i,rows)=>!i||rows[i-1][1]!==n);
  assert.deepEqual(observations(saved.wom.coxHistory[key]),changes,`${key} ${metric} changes`);
 }
 const full=wom.profiles[key].latestSnapshot.data.skills.overall,lite=saved.wom.profiles[key].latestSnapshot.data.skills.overall;assert.equal(lite.experience,full.experience);assert.equal(lite.level,full.level);
}
const model=require('../docs/assets/stat-progress-model').build(wom,keys);
for(const days of [7,30,90,180,365]){
 for(const row of model.compare('xp','overall',days).rows){
  const card=saved.wom.observed[days][row.key];
  assert.deepEqual([card.xp,card.start,card.end],[row.gain,row.start,row.end]);
  if(card.top)assert.equal(card.top.x,model.compare('xp',card.top.k,days).rows.find(r=>r.key===row.key).gain);
 }
}
for(const key of keys){
 const counts=new Map();
 function walk(node){
  if(!node||typeof node!=='object')return;
  if(node.id){counts.set(node.id,Math.max(counts.get(node.id)||0,node.count));return}
  Object.values(node).forEach(walk);
 }
 walk(temple.players[key].data.items);
 const lite=new Map(saved.temple.players[key].data.items.map(item=>[item.id,item.count]));
 for(const [id,count] of counts)assert.equal(lite.get(id)??0,count,key+' item '+id);
}
assert.equal(saved.mast.totalXp,keys.reduce((n,k)=>n+(+wom.profiles[k].latestSnapshot.data.skills.overall.experience||0),0));
assert.equal(saved.mast.totalLevel,keys.reduce((n,k)=>n+(+wom.profiles[k].latestSnapshot.data.skills.overall.level||0),0));
assert(saved.temple.catalog&&Object.keys(saved.temple.catalog.items||saved.temple.catalog).length>1000,'item names retained for lightweight goal and chemistry views');
assert.equal(saved.wom.historicalSources?.length,7,'FAQ historical source disclosure retained in lightweight data');
console.log(`Lightweight startup data passed: ${(heavy/1048576).toFixed(2)} MiB -> ${(light/1048576).toFixed(2)} MiB (${(100*light/heavy).toFixed(1)}%).`);
