'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {buildSummary}=require('./build_site_summary');
const wom=JSON.parse(fs.readFileSync('docs/data/wom-cache.json')),temple=JSON.parse(fs.readFileSync('docs/data/temple-clog.json')),prices=JSON.parse(fs.readFileSync('docs/data/ge-prices.json')),saved=JSON.parse(fs.readFileSync('docs/data/site-summary.json'));
assert.deepEqual(saved,buildSummary(wom,temple,prices),'committed lightweight summary must match the heavy saved sources');
const heavy=fs.statSync('docs/data/wom-cache.json').size+fs.statSync('docs/data/temple-clog.json').size+fs.statSync('docs/data/ge-prices.json').size,light=fs.statSync('docs/data/site-summary.json').size;
assert(light<heavy*.12,`summary should stay below 12% of the previous default payload; ${light} / ${heavy}`);
const keys=['dikste','big dog aura','lijpste','poep aura','lompste'],DAY=86400000;
function snaps(doc,key){const rows=[...(doc.snapshots?.[key]||[])],latest=doc.profiles?.[key]?.latestSnapshot;if(latest&&!rows.some(x=>x.createdAt===latest.createdAt))rows.push(latest);return rows.filter(x=>x?.createdAt&&x?.data).sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt))}
function gain(doc,key,days){const rows=snaps(doc,key),end=rows.at(-1),target=Date.parse(end.createdAt)-days*DAY;let start=null;for(const row of rows){if(Date.parse(row.createdAt)<=target)start=row;else break}start=start||rows[0];return (+end.data.skills.overall.experience||0)-(+start.data.skills.overall.experience||0)}
for(const key of keys){
 assert(saved.wom.profiles[key]?.latestSnapshot?.data,'latest profile retained for '+key);
 assert(saved.wom.snapshots[key].length<=7,'only period anchors retained for '+key);
 for(const days of [90,180])assert.equal(gain(saved.wom,key,days),gain(wom,key,days),`${key} ${days}-day overview gain`);
 const full=wom.profiles[key].latestSnapshot.data.skills.overall,lite=saved.wom.profiles[key].latestSnapshot.data.skills.overall;assert.equal(lite.experience,full.experience);assert.equal(lite.level,full.level);
}
assert.equal(saved.mast.totalXp,keys.reduce((n,k)=>n+(+wom.profiles[k].latestSnapshot.data.skills.overall.experience||0),0));
assert.equal(saved.mast.totalLevel,keys.reduce((n,k)=>n+(+wom.profiles[k].latestSnapshot.data.skills.overall.level||0),0));
assert(saved.temple.catalog&&Object.keys(saved.temple.catalog.items||saved.temple.catalog).length>1000,'item names retained for lightweight goal and chemistry views');
assert.equal(saved.wom.historicalSources?.length,7,'FAQ historical source disclosure retained in lightweight data');
console.log(`Lightweight startup data passed: ${(heavy/1048576).toFixed(2)} MiB -> ${(light/1048576).toFixed(2)} MiB (${(100*light/heavy).toFixed(1)}%).`);
