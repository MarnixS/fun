'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {openPage,waitFor}=require('./audit_v25_jsdom');

(async()=>{
 const temple=JSON.parse(fs.readFileSync('docs/data/temple-clog.json'));
 const prices=JSON.parse(fs.readFileSync('docs/data/ge-prices.json'));
 const priceData=prices.data||{};
 const {dom,errors}=await openPage('gim.html',{priceData});
 const d=dom.window.document;
 const expectedTotal=Math.max(...Object.values(temple.players).map(log=>Number((log.data||log).total_collections_available)||0));
 const owned=new Set();
 for(const log of Object.values(temple.players)){
  const data=log.data||log;
  (function walk(node){if(Array.isArray(node)){node.forEach(walk);return}if(!node||typeof node!=='object')return;const id=Number(node.id??node.item_id),count=Number(node.count??node.quantity??0);if(Number.isInteger(id)&&id>0){if(count>0)owned.add(id);return}Object.values(node).forEach(walk)})(data.items||{});
 }
 await waitFor(()=>d.querySelector('#clogCollectionSummary b')?.textContent.includes('/'),'advanced Collection Log current summary');
 assert.equal(d.querySelector('#clogCollectionSummary b').textContent,`${owned.size.toLocaleString('en-GB')} / ${expectedTotal.toLocaleString('en-GB')}`);
 d.querySelector('[data-gim-tab="value"]').click();
 await waitFor(()=>d.querySelector('[data-clog-value-total]')&&d.querySelector('#clogValueHistory'),'Collection Log value history');
 assert(d.querySelector('.clog-value-history-head').textContent.includes('Total Collection Log value history'));
 assert(/Backfilled|Backfill pending/.test(d.querySelector('[data-clog-value-history-range]').textContent));
 assert.equal(errors.length,0,errors.join('; '));
 console.log(`Advanced Collection Log current total and value-history panel passed: ${owned.size}/${expectedTotal}.`);
 dom.window.close();
})().catch(e=>{console.error(e);process.exit(1)});
