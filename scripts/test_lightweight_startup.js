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
 const rngCalls=[],rng=await openPage('rng.html',{fetchLog:rngCalls});
 const w=rng.dom.window,page=w.document;
 const rankings=()=>[...page.querySelectorAll('.clog-luck-player-row')].map(row=>row.textContent);
 const fullHistoryRequested=()=>rngCalls.some(r=>new URL(r.url).pathname.endsWith('/data/wom-cache.json'));
 await waitFor(()=>rankings().length===31,'all RNG team rankings');
 const all=rankings();
 assert(!fullHistoryRequested(),'RNG should start with the summary');
 assert.equal(page.querySelector('#clogLuckImpossible').children.length,0,'hidden exclusions are deferred');
 w.UGV21.saveMemberSelection(new Set(['dikste']));
 assert.equal(rankings().length,1);
 w.UGV21.saveMemberSelection(w.UGV21.ALL_KEYS);
 assert.deepEqual(rankings(),all,'switching the selection back preserves all ranks');
 page.querySelector('[data-luck-view="impossible"]').click();
 const icons=page.querySelectorAll('#clogLuckImpossible img');
 assert(icons.length>0&&[...icons].every(img=>img.getAttribute('loading')==='lazy'),'excluded icons load on demand');
 w.localStorage.setItem('ug-v29-wom-version',String(Number.MAX_SAFE_INTEGER));
 await w.UGV21.loadCurrentWom({chambers:true});
 assert(fullHistoryRequested(),'a newer browser snapshot falls back to the full history');
 assert.equal(rng.errors.length,0,rng.errors.join('; '));
 // Keep both documents alive until queued animation frames have run.
 // Closing Overview earlier can invalidate jsdom's pending frame callbacks.
 assert.equal(errors.length,0,errors.join('; '));
 dom.window.close();
 rng.dom.window.close();
 console.log('Lightweight RNG startup, selection, exclusions and full data fallback passed.');
 process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
