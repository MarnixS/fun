'use strict';
const assert=require('node:assert/strict');
const {openPage,waitFor}=require('./audit_v25_jsdom');

(async()=>{
 const requests=[];
 const {dom,errors}=await openPage('index.html',{fetchLog:requests});
 const d=dom.window.document;
 await waitFor(()=>d.querySelectorAll('#playerCards .player-card').length===5,'overview player cards');
 await waitFor(()=>/\d/.test(d.querySelector('[data-mast-log]')?.textContent||''),'mast Collection Log summary');
 const urls=requests.map(r=>new URL(r.url).pathname),heavyRequests=requests.filter(r=>/\/(?:wom-cache|temple-clog|ge-prices)\.json$/.test(new URL(r.url).pathname)),heavy=heavyRequests.map(r=>new URL(r.url).pathname),heavyTrace=heavyRequests.map(r=>r.stack).join('\n---\n');
 assert(urls.some(p=>p.endsWith('/data/site-summary.json')),'overview loads the lightweight summary');
 assert(!urls.some(p=>p.endsWith('/data/wom-cache.json')),'overview must not download full WOM history; requests: '+heavy.join(', ')+'\n'+heavyTrace);
 assert(!urls.some(p=>p.endsWith('/data/temple-clog.json')),'overview must not download full Temple document; requests: '+heavy.join(', ')+'\n'+heavyTrace);
 assert(!urls.some(p=>p.endsWith('/data/ge-prices.json')),'mast value must use the lightweight precomputed summary; requests: '+heavy.join(', ')+'\n'+heavyTrace);
 assert.equal(errors.length,0,errors.join('; '));
 console.log('Lightweight Overview startup passed: no full WOM, Temple or GE JSON downloads.');
 dom.window.close();
})().catch(e=>{console.error(e);process.exit(1)});
