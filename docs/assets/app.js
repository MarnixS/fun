(async()=>{
'use strict';
// Modern portrait data is loaded by the theme controller only when selected.
function portraitFor(p){
 // The HTML starts in Old School even if its theme script is slow or unavailable.
 if(document.documentElement.dataset.theme==='osrs')return 'img/osrs-theme/players/'+p.key.replace(/ /g,'-')+'.png';
 return window.UGExperimentalTheme?.playerImage(p.key,p.portrait)||p.portrait;
}
const PLAYERS=[
 {key:'dikste',name:'Dikste',core:true,color:'#a99bb8',portrait:'img/dikste.webp',role:'eyyy',mantra:''},
 {key:'big dog aura',name:'Big Dog Aura',core:true,color:'#e6ad43',portrait:'img/bigdog.webp',role:'wuu2',mantra:''},
 {key:'lijpste',name:'Lijpste',core:true,color:'#d94ff0',portrait:'img/lijpste.webp',role:'moi eem',mantra:''},
 {key:'poep aura',name:'Poep Aura',core:false,color:'#d77878',portrait:'img/poep-aura.png',role:'crab enjoyer',mantra:''},
 {key:'lompste',name:'Lompste',core:false,color:'#f0eee8',portrait:'img/lompste.png',role:'eoc pl0x',mantra:''}
];
const PERIODS={7:'1 week',30:'1 month',90:'3 months',180:'6 months',365:'1 year'};
const WKEY='ug-v20-wom-cache',TKEY='ug-v20-temple-cache',MKEY='ug-v25-member-selection';
const state={profiles:{},gains:{},snapshots:{},achievements:{},womFetchedAt:0,womSourceLatestAt:0,temple:null,templeShared:null,mastSummary:null,fullWom:false,fullTemple:false,period:([7,30,90,180,365].includes(+new URLSearchParams(location.search).get('period'))?+new URLSearchParams(location.search).get('period'):365),mode:'gain',timeTarget:null,timeResults:null};
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const fmt=n=>Number.isFinite(+n)?Math.round(+n).toLocaleString('en-GB'):'—';
const fmt1=n=>Number.isFinite(+n)?(+n).toLocaleString('en-GB',{maximumFractionDigits:1}):'—';
const compact=n=>{n=+n;if(!Number.isFinite(n))return'—';const a=Math.abs(n);if(a>=1e9)return(n/1e9).toFixed(a>=1e10?1:2).replace(/\.0+$/,'')+'B';if(a>=1e6)return(n/1e6).toFixed(a>=1e7?1:2).replace(/\.0+$/,'')+'M';if(a>=1e3)return(n/1e3).toFixed(a>=1e4?1:2).replace(/\.0+$/,'')+'K';return fmt(n)};
const money=n=>{n=+n;if(!Number.isFinite(n))return'—';if(n>=1e9)return(n/1e9).toFixed(2)+'b gp';if(n>=1e6)return(n/1e6).toFixed(1)+'m gp';if(n>=1e3)return(n/1e3).toFixed(1)+'k gp';return fmt(n)+' gp'};
const nice=s=>String(s||'').replace(/_/g,' ').replace(/\b\w/g,m=>m.toUpperCase()).replace(/Of /g,'of ').replace(/The /g,'the ');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const dateOnly=x=>{const d=new Date(x);return Number.isNaN(+d)?'—':d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})};
const dateTime=x=>{const d=new Date(x);return Number.isNaN(+d)?'—':d.toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})};
function loadJSON(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}}
async function announceDataUpdate(key,doc){
 const updates=[];
 window.dispatchEvent(new CustomEvent('ug:data-updated',{detail:{key,document:doc,source:'app',waitUntil:promise=>updates.push(Promise.resolve(promise))}}));
 if(!updates.length)return;
 let timer;
 try{await Promise.race([Promise.all(updates),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('The shared update is saved, but the page did not finish updating. Reload to display it.')),15000)})])}
 finally{clearTimeout(timer)}
}
async function saveJSON(k,v){let stored=true;try{localStorage.setItem(k,JSON.stringify(v))}catch(e){stored=false;console.warn('Browser data storage failed',k,e)}if(k===WKEY||k===TKEY)await announceDataUpdate(k,v);return stored}
async function persistWomDoc(doc){if(await window.UGWomStore.save(doc)){await announceDataUpdate(WKEY,doc);return true}return saveJSON(WKEY,doc)}
function selectedMemberKeys(){const raw=loadJSON(MKEY),keys=Array.isArray(raw)?raw:raw?.keys,valid=new Set(PLAYERS.map(p=>p.key)),chosen=new Set((Array.isArray(keys)?keys:PLAYERS.map(p=>p.key)).filter(k=>valid.has(k)));if(!chosen.size)PLAYERS.forEach(p=>chosen.add(p.key));return chosen}
function selectedPlayers(){const keys=selectedMemberKeys();return PLAYERS.filter(p=>keys.has(p.key))}

async function staticJSON(path){const r=await fetch(path,{cache:'no-store',headers:{Accept:'application/json'}});if(!r.ok)throw new Error(`HTTP ${r.status}`);return r.json()}
function snapData(key){return state.profiles[key]?.latestSnapshot?.data||state.profiles[key]?.latest_snapshot?.data||null}
function overall(key){return snapData(key)?.skills?.overall||{}}
function currentBoss(key,b){const k=+snapData(key)?.bosses?.[b]?.kills;return Number.isFinite(k)&&k>=0?k:null}
function currentComputed(key,k){const v=+snapData(key)?.computed?.[k]?.value;return Number.isFinite(v)?v:+state.profiles[key]?.[k]||0}
function playerByKey(k){return PLAYERS.find(p=>p.key===k)}
function playerKey(name){const s=String(name||'').toLowerCase();return PLAYERS.find(p=>p.key===s||p.name.toLowerCase()===s)?.key}
function rankValues(vals){const pairs=vals.map((v,i)=>({v:+v,i})).filter(x=>Number.isFinite(x.v)).sort((a,b)=>b.v-a.v);const ranks=Array(vals.length).fill(0);let last=null,rank=0;pairs.forEach((x,pos)=>{if(last===null||x.v!==last)rank=pos+1;ranks[x.i]=rank;last=x.v});return ranks}
function ordinal(r){return r===1?'1st':r===2?'2nd':r===3?'3rd':r===4?'4th':r===5?'5th':`${r}th`}
function rankCell(v,rank,sub=''){return `<td class="${rank?`rank-${rank}`:''}"><b>${esc(v)}</b>${sub?`<small class="cell-sub">${esc(sub)}</small>`:''}${rank?`<span class="rank-chip">${ordinal(rank)}</span>`:''}</td>`}
function setNotice(msg,kind=''){const n=$('#pageNotice');if(n)n.innerHTML=msg?`<div class="notice ${kind}">${msg}</div>`:''}
function womLatestAt(profiles=state.profiles){return Math.max(0,...Object.values(profiles||{}).map(p=>+new Date(p?.latestSnapshot?.createdAt||p?.latest_snapshot?.createdAt||0)).filter(Number.isFinite))}
function applyWomDoc(doc){if(!doc?.profiles)return false;state.profiles=doc.profiles||{};state.gains=doc.gains||{};state.snapshots=doc.snapshots||doc.history||{};state.achievements=doc.achievements||{};state.womFetchedAt=+(doc.fetchedAt||doc.savedAt||0);state.womSourceLatestAt=+(doc.sourceLatestAt||womLatestAt(state.profiles));state.fullWom=true;return true}
async function loadWomSaved(){const doc=await window.UGV21.loadWom();return applyWomDoc(doc)?'saved baseline':'no saved WOM data'}
async function loadSiteSummarySaved(){
 const summary=await window.UGV21.loadSiteSummary();state.mastSummary=summary;
 const wom=summary.wom||{};window.UGV21.historicalSources?.(wom);state.profiles=wom.profiles||{};state.gains=wom.gains||{};state.snapshots=wom.snapshots||{};state.achievements={};state.womFetchedAt=+(wom.fetchedAt||0);state.womSourceLatestAt=+(wom.sourceLatestAt||womLatestAt(state.profiles));
 state.temple=summary.temple||null;state.templeShared=state.temple;
 try{if(localStorage.getItem('ug-temple-version')){const local=await window.UGTempleStore.latest(null);if(local?._browserOverride){state.temple=local;state.fullTemple=true}}}catch{}
 return summary
}
function validTemple(x){if(!x||typeof x!=='object'||x.error||x.errors)return false;const d=x.data??x;return !!(d&&typeof d==='object'&&d.items&&typeof d.items==='object')}
async function loadTempleSaved({discardBrowser=false}={}){if(!discardBrowser){state.temple=await window.UGV21.loadClog();state.templeShared=state.temple;state.fullTemple=true;return state.temple}let shared;try{shared=await window.UGSharedData.load('temple')}catch{shared=await staticJSON('data/temple-clog.json')}if(!shared?.players)throw new Error('No usable shared Collection Log');await window.UGTempleStore.clear(shared);state.templeShared=state.temple=shared;state.fullTemple=true;window.dispatchEvent(new CustomEvent('ug:data-updated',{detail:{key:TKEY,document:shared,source:'app'}}));return shared}
async function persistTempleDoc(doc,options){const stored=await window.UGTempleStore.save(doc,options);if(!stored)return saveJSON(TKEY,doc);await announceDataUpdate(TKEY,doc);return true}
function templePlayers(){return state.temple?.players||{}}
function syncedKeys(){return PLAYERS.map(p=>p.key).filter(k=>validTemple(templePlayers()[k]))}
function templeDateMs(value){const n=+value;if(Number.isFinite(n)&&n>0)return n>1e12?n:n*1000;const parsed=+new Date(value);return Number.isFinite(parsed)&&parsed>0?parsed:0}
function templeItemsFromLog(log){if(!validTemple(log))return[];const d=log.data??log,root=d.items||{},out=[],seen=new Set();function walk(n,cat=''){if(Array.isArray(n)){for(const v of n)walk(v,cat);return}if(!n||typeof n!=='object')return;if(Number.isFinite(+(n.id??n.item_id))){const id=+(n.id??n.item_id),count=Math.max(0,+(n.count??n.quantity??0)),sig=`${id}:${cat}`;if(!seen.has(sig)){out.push({...n,id,count,_category:cat||n.category||''});seen.add(sig)}return}for(const [k,v] of Object.entries(n)){const next=cat||(!/^\d+$/.test(k)?k:'');walk(v,next)}}walk(root);return out}
function templeItemsFor(key){return templeItemsFromLog(templePlayers()[key])}
function cleanTempleRecent(row,fallbackPlayer=''){if(!row||typeof row!=='object'||row.Code||row.code||row.error||row.errors)return null;const id=+(row.id??row.item_id),name=String(row.name??row.item_name??'').trim(),player=String(row.player_name_with_capitalization||row.player||row.username||fallbackPlayer).trim(),date=templeDateMs(row.date_unix??row.date);if(!Number.isInteger(id)||id<=0||!name||!player||!date)return null;return{...row,id,name,player,player_name_with_capitalization:player,date_unix:Math.floor(date/1000),date:new Date(date).toISOString().slice(0,19).replace('T',' '),notable_item:!!(row.notable_item??row.notable)}}

function templeCount(value){if(value==null||String(value).trim()==='')return null;const count=Number(value);return Number.isSafeInteger(count)&&count>=0?count:null}
function templeRecent(){let rows=state.temple?.recent||state.temple?.recent_items||[];if(!Array.isArray(rows)){if(rows?.data)rows=Array.isArray(rows.data)?rows.data:Object.values(rows.data);else rows=Object.values(rows||{})}return rows.map(x=>cleanTempleRecent(x)).filter(Boolean).map(x=>({id:x.id,name:x.name,player:x.player,date:x.date_unix*1000,notable:!!x.notable_item,countDelta:templeCount(x.count_delta)||0,previousCount:templeCount(x.previous_count),currentCount:templeCount(x.current_count),groupPreviousCount:templeCount(x.group_previous_count),groupCurrentCount:templeCount(x.group_current_count),groupCountScope:String(x.group_count_scope||''),detectedAt:templeDateMs(x.detected_at),repeatDrop:!!x.repeat_drop,detectedFromCount:!!x.detected_from_count,source:String(x.source||'')})).sort((a,b)=>b.date-a.date)}
function normalizeCatalog(){const map=new Map(),raw=state.temple?.catalog||state.temple?.items_catalog||state.temple?.all_items;const add=(id,name,cat='')=>{id=+id;if(!id)return;const old=map.get(id)||{id,name:`Item ${id}`,categories:new Set()};if(name&&String(name)!=='[object Object]')old.name=String(name);if(cat)old.categories.add(nice(cat));map.set(id,old)};if(Array.isArray(raw)){raw.forEach(x=>{if(typeof x==='number')add(x);else if(x&&typeof x==='object')add(x.id??x.item_id,x.name??x.item_name,x.category??x.tab)})}else if(raw&&typeof raw==='object'){for(const [k,v] of Object.entries(raw)){if(typeof v==='string')add(k,v);else if(v&&typeof v==='object')add(v.id??k,v.name??v.item_name,v.category??v.tab)}}for(const k of syncedKeys())for(const it of templeItemsFor(k))add(it.id,it.name,it._category);const cats=state.temple?.categories?.data??state.temple?.categories;if(cats&&typeof cats==='object'){const scan=(n,label='')=>{if(Array.isArray(n)){for(const v of n){if(Number.isFinite(+v))add(v,null,label);else if(v&&typeof v==='object'&&Number.isFinite(+(v.id??v.item_id)))add(v.id??v.item_id,v.name,label)}return}if(!n||typeof n!=='object')return;for(const [k,v] of Object.entries(n)){if(/^\d+$/.test(k)&&typeof v==='string')add(k,v,label);else scan(v,label||k)}};scan(cats)}return map}
function templeCoverage(){const keys=syncedKeys();return{synced:keys.length,total:5,keys,unsynced:PLAYERS.filter(p=>!keys.includes(p.key)).map(p=>p.name)}}
function collectionModel(all=false){const catalog=normalizeCatalog(),keys=syncedKeys().filter(k=>all||selectedMemberKeys().has(k)),byPlayer={};for(const p of PLAYERS)byPlayer[p.key]=new Map();for(const k of keys)for(const it of templeItemsFor(k)){const old=byPlayer[k].get(it.id)||{count:0,date:null};old.count=Math.max(old.count,+it.count||0);old.date=it.date||old.date;byPlayer[k].set(it.id,old)}const rows=[];const ids=new Set(catalog.keys());keys.forEach(k=>byPlayer[k].forEach((v,id)=>ids.add(id)));for(const id of ids){const cat=catalog.get(id)||{id,name:`Item ${id}`,categories:new Set()};const counts={},owners={};for(const p of PLAYERS){const rec=byPlayer[p.key].get(id);counts[p.key]=rec?.count||0;owners[p.key]=keys.includes(p.key)?counts[p.key]>0:null}const ownerKeys=keys.filter(k=>owners[k]);rows.push({id,name:cat.name,categories:[...(cat.categories||[])],counts,owners,ownerKeys,ownerCount:ownerKeys.length})}const union=rows.filter(r=>r.ownerCount>0),known=Math.max(catalog.size,...keys.map(k=>+(templePlayers()[k]?.data?.total_collections_available||0)),0);return{rows,keys,byPlayer,union,got:union.length,known:known||rows.length}}

function gainPeriodKey(days){return{7:'week',30:'month',365:'year'}[days]}
function latestSnapshot(profile){return profile?.latestSnapshot||profile?.latest_snapshot||null}
function sameSnapshot(a,b){const sameDate=!!(a?.createdAt&&b?.createdAt&&String(a.createdAt)===String(b.createdAt)),sameRealId=Number(a?.id)>0&&Number(b?.id)>0&&String(a.id)===String(b.id);return sameDate||sameRealId}

function snapshotsFor(key){const a=Array.isArray(state.snapshots?.[key])?state.snapshots[key].slice():[],lp=latestSnapshot(state.profiles[key]);if(lp?.createdAt&&!a.some(s=>sameSnapshot(s,lp)))a.push(lp);return a.filter(s=>s?.createdAt&&s?.data).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt))}
function nearestBefore(arr,t){let best=null;for(const s of arr){if(+new Date(s.createdAt)<=t)best=s;else break}return best||arr[0]}
function derivedGain(key,days){const arr=snapshotsFor(key);if(arr.length<2)return null;const end=arr[arr.length-1],target=+new Date(end.createdAt)-days*864e5,start=nearestBefore(arr,target);if(!start||start===end)return null;const out={skills:{},bosses:{}};const ks=new Set([...Object.keys(start.data?.skills||{}),...Object.keys(end.data?.skills||{})]);for(const k of ks){const a=start.data?.skills?.[k]||{},b=end.data?.skills?.[k]||{};out.skills[k]={experience:{gained:(+b.experience||0)-(+a.experience||0)},level:{gained:(+b.level||0)-(+a.level||0)}}}const bs=new Set([...Object.keys(start.data?.bosses||{}),...Object.keys(end.data?.bosses||{})]);for(const k of bs){const a=Math.max(0,+start.data?.bosses?.[k]?.kills||0),b=Math.max(0,+end.data?.bosses?.[k]?.kills||0);out.bosses[k]={kills:{gained:Math.max(0,b-a)}}}return{data:out,derived:true,start:start.createdAt,end:end.createdAt}}
function gainNode(key){const pk=gainPeriodKey(state.period),saved=pk?state.gains?.[pk]?.[key]:null;return saved?.data?saved:derivedGain(key,state.period)}
function gainXp(p){return +(gainNode(p.key)?.data?.skills?.overall?.experience?.gained||0)}
function gainLevel(p){return +(gainNode(p.key)?.data?.skills?.overall?.level?.gained||0)}
function topGainSkill(p){const s=gainNode(p.key)?.data?.skills||{};let best=null;for(const [k,v] of Object.entries(s)){if(k==='overall')continue;const x=+v?.experience?.gained||0;if(!best||x>best.x)best={k,x}}return best}

function templeFinished(log){const d=log?.data??log;return Math.max(0,+(d?.total_collections_finished||0))}

async function refreshSharedWom(){
 const progress=window.UGSyncProgress.start('wom',[...PLAYERS.map(p=>({id:p.key,label:p.name})),{id:'snapshot',label:'Load shared snapshot',weight:.5},{id:'apply',label:'Update website',weight:.5}]);
 setNotice('');const controls=$$('[data-refresh-wom]');controls.forEach(b=>{b.disabled=true;b.setAttribute('aria-busy','true');$('b',b).textContent='Refreshing stats…'});
 try{
  const beforeLevels=PLAYERS.reduce((n,p)=>n+derivedLevelEvents(p).length,0),results=[],failed=[];
  let receipt=null;
  for(const p of PLAYERS){
   progress.step(p.key,'running',`${p.name}: requesting stats, history, gains and achievements, then saving them for everyone. Progress advances when this member finishes.`);
   try{
    receipt=await window.UGSharedData.refresh('wom',p.key);const diagnostics=receipt.diagnostics||{};results.push(diagnostics);
    const issues=[];
    if(diagnostics.detailFailures?.length)issues.push('some gains or achievements kept from the previous update');
    if(diagnostics.historyFailures?.length)issues.push('some history kept from the previous update');
    if(diagnostics.trackedOnly?.length)issues.push('latest tracked snapshot used; new hiscores update unavailable');
    progress.step(p.key,issues.length?'warning':'done',issues.length?'Saved with warnings: '+issues.join('; ')+'.':'Stats, history, gains and achievements saved for everyone.');
   }catch(e){failed.push(p.name);progress.step(p.key,'failed','Refresh failed; saved data retained. '+(e.message||e));console.warn('Shared WOM update',p.name,e)}
  }
  if(!receipt)throw new Error('No shared WOM update could be confirmed. The previous baseline is still saved.');
  progress.step('snapshot','running','Loading the saved group stats and history.');
  const doc=await window.UGSharedData.read(receipt);progress.step('snapshot','done','Shared group snapshot loaded.');
  progress.step('apply','running','Applying stats, charts and Chronicle updates to the website.');
  state.mastSummary=null;applyWomDoc(doc);const cached=await persistWomDoc(doc);
  const newLevels=Math.max(0,PLAYERS.reduce((n,p)=>n+derivedLevelEvents(p).length,0)-beforeLevels),newer=results.reduce((n,r)=>n+(r.newerSnapshots||0),0);
  const parts=[`WOM data received for ${results.length}/5 members`,`${newer} newer snapshot${newer===1?'':'s'}`,`${newLevels} new level event${newLevels===1?'':'s'} added to Chronicle`,'saved for everyone'];
  if(failed.length)parts.push(`saved data retained for ${failed.join(', ')}`);
  if(results.some(r=>r.detailFailures?.length))parts.push('some gains or achievements could not refresh; last successful values retained');
  if(results.some(r=>r.historyFailures?.length))parts.push('some history requests failed; latest stats and saved history were kept');
  if(results.some(r=>r.trackedOnly?.length))parts.push('some accounts returned their latest tracked WOM snapshot; a new hiscores update was unavailable');
  if(!cached)parts.push('browser storage failed; the shared baseline is safely saved');
  const warned=failed.length||!cached||results.some(r=>r.detailFailures?.length||r.historyFailures?.length||r.trackedOnly?.length);
  await renderPage();progress.step('apply',cached?'done':'warning',cached?'Website updated.':'Website updated; browser storage failed, but the shared baseline is saved.');
  progress.finish(warned?'warning':'done',parts.join(' · ')+'.',`${results.length}/5`);return doc;
 }catch(e){progress.finish('failed',(e.message||String(e))+'. The last known good WOM data is still loaded.');throw e}
 finally{controls.forEach(b=>{b.disabled=false;b.removeAttribute('aria-busy')});updateDataStatus()}
}
async function refreshSharedTemple(){
 const progress=window.UGSyncProgress.start('temple',[{id:'logs',label:'Refresh five Collection Logs',weight:8},{id:'snapshot',label:'Load shared snapshot'},{id:'apply',label:'Update website'}]);
 setNotice('');const controls=$$('[data-refresh-temple]');controls.forEach(b=>{b.disabled=true;b.setAttribute('aria-busy','true');$('b',b).textContent='Updating Collection Log…'});
 try{
  progress.step('logs','running','Requesting all five Collection Logs and saving them for everyone. Temple returns the group together; progress advances when the response arrives.');
  const receipt=await window.UGSharedData.refresh('temple');
  const confirmedFresh=receipt.diagnostics?.freshPlayers;
  progress.step('logs',Array.isArray(confirmedFresh)&&confirmedFresh.length<PLAYERS.length?'warning':'done','Temple response received and shared snapshot saved.');
  progress.step('snapshot','running','Loading the saved Collection Logs and recent drops.');
  const doc=await window.UGSharedData.read(receipt),old=state.temple||{},diagnostics=receipt.diagnostics||doc.refreshDiagnostics||{};
  const fresh=diagnostics.freshPlayers||PLAYERS.map(p=>p.key).filter(k=>validTemple(doc.players?.[k]));
  const failed=PLAYERS.filter(p=>!fresh.includes(p.key)),delta=fresh.reduce((n,k)=>n+Math.max(0,templeFinished(doc.players[k])-templeFinished(old.players?.[k])),0);
  progress.step('logs',failed.length?'warning':'done',`${fresh.length}/5 refreshed${fresh.length?': '+PLAYERS.filter(p=>fresh.includes(p.key)).map(p=>p.name).join(', '):''}${failed.length?'; refresh failed for '+failed.map(p=>p.name).join(', ')+', saved data retained where available':''}.`);
  progress.step('snapshot','done','Shared Collection Log snapshot loaded.');
  progress.step('apply','running','Applying Collection Log totals, recent drops and Chronicle updates to the website.');
  state.temple=doc;state.templeShared=doc;state.fullTemple=true;const cached=await persistTempleDoc(doc,{replace:true});await renderPage();
  const retained=failed.filter(p=>validTemple(doc.players?.[p.key]));
  const issues=[];if(retained.length)issues.push(`saved data retained for ${retained.map(p=>p.name).join(', ')}`);
  const missing=failed.filter(p=>!validTemple(doc.players?.[p.key]));if(missing.length)issues.push(`no valid saved Collection Log for ${missing.map(p=>p.name).join(', ')}`);
  if(!cached)issues.push('browser storage failed; the shared baseline is safely saved');
  const message=`Collection Log updated from Temple for ${fresh.length}/5 members · ${delta} new unique${delta===1?'':'s'} · ${diagnostics.derivedRecentItems||0} recent drops recovered from the full logs · saved for everyone${issues.length?'; '+issues.join('; '):''}.`;
  progress.step('apply',cached?'done':'warning',cached?'Website updated.':'Website updated; browser storage failed, but the shared baseline is saved.');
  progress.finish(failed.length||!cached?'warning':'done',message,`${fresh.length}/5`);return doc;
 }catch(e){progress.finish('failed',(e.message||String(e))+'. The last known good Collection Log is still loaded.');console.warn('Shared Temple update',e)}
 finally{controls.forEach(b=>{b.disabled=false;b.removeAttribute('aria-busy')});updateDataStatus()}
}
let womRefreshInFlight=null,templeRefreshInFlight=null;
function directRefreshWom(options={}){if(!womRefreshInFlight)womRefreshInFlight=refreshSharedWom().finally(()=>{womRefreshInFlight=null});return womRefreshInFlight}
function directRefreshTemple(options={}){if(!templeRefreshInFlight)templeRefreshInFlight=refreshSharedTemple().finally(()=>{templeRefreshInFlight=null});return templeRefreshInFlight}
function updateDataStatus(source='saved'){const wom=$('[data-wom-status]');if(wom){const b=$('b',wom),d=$('.dot',wom),at=state.womFetchedAt,latest=state.womSourceLatestAt;b.textContent=at?`${dateTime(at)}`:source;wom.title='Refresh stats via WOM'+(latest?` · newest snapshot: ${dateTime(latest)}`:'');wom.setAttribute('aria-label',`Refresh stats via WOM. ${b.textContent}`);d.classList.toggle('ok',Object.keys(state.profiles).length>0);d.classList.toggle('warn',!Object.keys(state.profiles).length)}const t=$('[data-temple-status]');if(t){const b=$('b',t),d=$('.dot',t),at=state.temple?.fetchedAt||state.temple?.fetched_at;b.textContent=at?`${state.temple?._browserOverride?'browser import · ':''}${dateTime(at)}`:(state.temple?'saved cache':'unavailable');t.setAttribute('aria-label',`Update Collection Log via Temple. ${b.textContent}`);d.classList.toggle('ok',!!state.temple);d.classList.toggle('warn',!state.temple)}}
function bindCommon(){$$('[data-reload-temple]').forEach(b=>{b.textContent='Restore shared Collection Log';b.title='Replace this browser’s Collection Log with the shared website snapshot. This can undo a newer local refresh or import; it does not fetch Temple.'});$$('[data-refresh-wom]').forEach(b=>b.onclick=()=>directRefreshWom().catch(e=>console.warn('WOM update',e)));$$('[data-refresh-temple]').forEach(b=>b.onclick=directRefreshTemple);$$('[data-reload-temple]').forEach(b=>b.onclick=async()=>{b.disabled=true;const old=b.textContent;b.textContent='Reloading saved data…';try{await loadTempleSaved({discardBrowser:true});await renderPage();setNotice('Shared Collection Log restored. This did not request new data from Temple.')}catch(e){setNotice('Restore failed; your current Collection Log was kept.','warn')}finally{b.disabled=false;b.textContent=old}});$$('[data-period-button]').forEach(b=>b.onclick=async()=>{state.period=+b.dataset.periodButton;$$('[data-period-button]').forEach(x=>x.classList.toggle('active',+x.dataset.periodButton===state.period));$$('[data-period-copy]').forEach(x=>x.textContent=PERIODS[state.period]||`${state.period} days`);updateDataStatus();await renderPage()});$$('[data-mode]').forEach(b=>b.onclick=()=>{state.mode=b.dataset.mode;$$('[data-mode]').forEach(x=>x.classList.toggle('active',x===b));window.dispatchEvent(new CustomEvent('ug:mode-changed'))})}
let mastPrices=null;
async function loadMastPrices(){mastPrices=await window.UGPrices.load();renderPriceFreshness();return mastPrices}
function mastItemPrice(id){return window.UGPrices.price(id)}
function renderPriceFreshness(){const live=window.UGPrices.status(),saved=state.mastSummary?.mast?.ge||{},checkedAt=live.available?live.checkedAt:+saved.checkedAt||0,sourceLatestAt=live.available?live.sourceLatestAt:+saved.sourceLatestAt||0,available=live.available||checkedAt>0,stale=available&&Date.now()-checkedAt>=12*60*60*1000;$('[data-ge-freshness]').forEach(x=>{const stamp=$('b',x),dot=$('.dot',x);if(stamp){stamp.textContent=available?dateTime(checkedAt):'unavailable';if(dot)dot.className='dot '+(available&&!stale?'ok':stale?'bad':'')}else x.textContent=!available?'GE prices · unavailable':(stale?'Stale GE prices · ':'GE prices · ')+(sourceLatestAt?'latest quote '+dateTime(sourceLatestAt):'source date unavailable');x.title=available?`Shared Wiki price snapshot. Last refresh ${dateTime(checkedAt)}. Automatic refresh at most once every 12 hours. ${sourceLatestAt?'Latest quote '+dateTime(sourceLatestAt)+'. Individual item quote times vary.':'Item quote source date unavailable.'}`:'Shared Wiki price snapshot, refreshed automatically at most once every 12 hours.';x.dataset.stale=String(stale)})}
window.addEventListener('ug:prices-updated',()=>{renderPriceFreshness();if(state.fullTemple)renderLatestItem();else renderMastSummary();if(document.body.dataset.page==='chronicle')renderChronicle()});
function mastMoney(n){if(!Number.isFinite(+n)||+n<=0)return'—';n=+n;return n>=1e9?(n/1e9).toFixed(2)+'b':n>=1e6?(n/1e6).toFixed(2)+'m':n>=1e3?(n/1e3).toFixed(2)+'k':fmt(n)}
function renderSummaryPriceFreshness(summary){
 const g=summary?.mast?.ge||{},checked=+g.checkedAt||0,latest=+g.sourceLatestAt||0,stale=!!checked&&Date.now()-checked>=12*60*60*1000;
 $$('[data-ge-freshness]').forEach(x=>{const stamp=$('b',x),dot=$('.dot',x),label=checked?dateTime(checked):'unavailable';if(stamp){stamp.textContent=label;if(dot)dot.className='dot '+(checked&&!stale?'ok':stale?'bad':'warn')}else x.textContent=checked?(stale?'Stale GE prices · ':'GE prices · ')+(latest?'latest quote '+dateTime(latest):label):'GE prices · unavailable';x.title=checked?`Shared Wiki price snapshot. Last refresh ${dateTime(checked)}.`:'Shared Wiki price snapshot unavailable.';x.dataset.stale=String(stale)})
}
function renderMastSummary(summary=state.mastSummary){
 if(!summary?.mast)return false;ensureSixMast();const m=summary.mast,gl=m.groupLog||{},cv=m.collectionValue||{},li=m.latestItem,ll=m.latestLevel,w=m.weekly||{};
 $$('[data-mast-log]').forEach(x=>x.textContent=gl.known?`${fmt(gl.got)} / ${fmt(gl.known)}`:'—');
 $$('[data-mast-log-sub]').forEach(x=>{x.textContent=gl.totalCategories?`${gl.synced?fmt(gl.completed):'—'} / ${fmt(gl.totalCategories)} collections green logged`:'Collection completion unavailable';x.title=gl.unsynced?.length?'No saved log for '+gl.unsynced.join(', ')+'.':''});
 $$('[data-mast-xp]').forEach(x=>{x.textContent=m.totalXp?`${fmt(m.totalXp)} XP`:'—';x.title=`${fmt(m.totalXp||0)} XP across all five accounts`});
 $$('[data-mast-xp-exact]').forEach(x=>x.textContent=`${fmt(m.totalLevel||0)} total levels across all five accounts`);
 const lp=li?playerByKey(li.key):null,itemLabel=li?(li.repeatDrop&&li.currentCount>1?`${li.name} · #${fmt(li.currentCount)}`:li.name):'';
 $$('[data-mast-drop]').forEach(x=>x.innerHTML=li?window.UGV21.itemLink(li.id,itemLabel):'No recent item activity');
 $$('[data-mast-drop-sub]').forEach(x=>x.textContent=li?`${dateOnly(li.date)} · ${li.player}`:'No qualifying item events');
 $$('[data-mast-drop-avatar]').forEach(x=>{if(lp?.portrait){x.dataset.modernSrc=lp.portrait;x.src=portraitFor(lp);x.alt=lp.name;x.hidden=false;x.onerror=()=>{x.hidden=true}}else{x.hidden=true;x.removeAttribute('src');x.alt=''}});
 $$('[data-mast-drop-icon]').forEach(x=>{if(li){x.src=`https://static.runelite.net/cache/item/icon/${li.id}.png`;x.hidden=false}else x.hidden=true});
 const levelPlayer=ll?playerByKey(ll.key):null;
 $$('[data-mast-level]').forEach(x=>x.textContent=ll?`${fmt(ll.level)} ${nice(ll.metric)}`:'No recorded level yet');
 $$('[data-mast-level-sub]').forEach(x=>x.textContent=ll?`${dateOnly(ll.date)} · ${ll.player}`:'No saved level history');
 $$('[data-mast-level-icon]').forEach(x=>{if(levelPlayer?.portrait){x.dataset.modernSrc=levelPlayer.portrait;x.src=portraitFor(levelPlayer);x.alt=levelPlayer.name;x.hidden=false;x.onerror=()=>{x.hidden=true}}else{x.hidden=true;x.removeAttribute('src');x.alt=''}});
 $$('[data-mast-level-skill-icon]').forEach(x=>{const src=ll?window.UGV21.skillIconUrl?.(ll.metric):'';if(src){x.src=src;x.alt=nice(ll.metric);x.hidden=false;x.onerror=()=>{x.hidden=true}}else{x.hidden=true;x.removeAttribute('src');x.alt=''}});
 const winners=(w.winners||[]).map(row=>({...row,p:playerByKey(row.key)})).filter(x=>x.p),best=Number.isFinite(+w.best)?+w.best:null,label=best==null?'Weekly gains unavailable':best===0?'No XP gained':winners.length===PLAYERS.length?'All accounts tied':winners.map(x=>x.p.name).join(' & ');
 $$('[data-mast-weekly-player]').forEach(x=>{x.textContent=label;x.title=label});
 $$('[data-mast-weekly-avatars]').forEach(x=>{x.hidden=!winners.length||best<=0;x.innerHTML=best>0?winners.map(({p})=>`<img class="mast-player-avatar" src="${esc(portraitFor(p))}" data-modern-src="${esc(p.portrait)}" alt="${esc(p.name)}" title="${esc(p.name)}">`).join(''):''});
 $$('[data-mast-weekly-xp]').forEach(x=>x.textContent=best==null?'—':`+${fmt(best)} XP`);
 $$('[data-mast-weekly-sub]').forEach(x=>{x.textContent=`Last 7 days${best>0&&winners.length?' · '+winners.map(x=>x.p.name).join(' & '):''}`;x.title=winners.map(x=>x.start&&x.end?`${x.p.name}: ${dateOnly(x.start)} – ${dateOnly(x.end)}`:'').filter(Boolean).join('; ')});
 const vals=(cv.byPlayer||[]).map(v=>({...v,p:playerByKey(v.key)})).filter(v=>v.p&&v.value>0),total=+cv.total||0,slots=$$('[data-mast-value]');
 if(total&&vals.length){let cursor=0;const stops=[];for(const v of vals){const start=cursor,end=cursor+v.value/total*100;stops.push(`${v.p.color} ${start.toFixed(2)}% ${end.toFixed(2)}%`);cursor=end}const description=vals.map(v=>`${v.p.name}: ${mastMoney(v.value)} gp (${(100*v.value/total).toFixed(1)}%)`).join('; ');slots.forEach(x=>x.innerHTML=`<div class="mast-card-title"><img class="mast-summary-icon mast-coins-icon" src="img/ui/coins-10000.png" alt=""><span>Total Collection Log Value</span></div><div class="mast-card-body"><div class="mast-value-amount"><div class="mast-value-pie" style="background:conic-gradient(${stops.join(',')})" role="img" title="${esc(description)}" aria-label="${esc('Logged item value contribution: '+description)}"><i></i></div><b title="${fmt(Math.round(total))} gp">${mastMoney(total)} gp</b></div><div class="mast-value-legend" aria-label="Player colours">${PLAYERS.map(p=>`<span><i style="background:${p.color}"></i><span>${esc(p.name)}</span></span>`).join('')}</div></div>`)}else slots.forEach(x=>x.innerHTML='<div class="mast-card-title"><img class="mast-summary-icon mast-coins-icon" src="img/ui/coins-10000.png" alt=""><span>Total Collection Log Value</span></div><div class="mast-card-body"><b>—</b><small>No priced logged items</small></div>');
 if(!mastPrices)loadMastPrices().catch(error=>console.warn('Saved GE prices unavailable for masthead freshness',error));
 return true
}
function ensureSixMast(){
 const host=$('.mast-status');if(!host||host.dataset.layout==='six')return;
 host.dataset.layout='six';host.classList.remove('mast-status-five');host.classList.add('mast-status-six');
 host.innerHTML=`<a class="mast-stat mast-stat-clog" href="collection-log.html"><div class="mast-card-title"><img class="mast-summary-icon" src="img/ui/collection-log.png" alt=""><span>Group Collection Log</span></div><div class="mast-card-body"><b data-mast-log>—</b><small data-mast-log-sub>Across all five accounts</small></div></a><a class="mast-stat mast-stat-value" href="gim.html#value" data-mast-value><div class="mast-card-title"><img class="mast-summary-icon mast-coins-icon" src="img/ui/coins-10000.png" alt=""><span>Total Collection Log Value</span></div><div class="mast-card-body"><b>—</b><small>Loading GE value…</small></div></a><a class="mast-stat mast-stat-xp" href="cumulative-xp.html#cumulativeSummary"><div class="mast-card-title"><img class="mast-summary-icon" src="img/ui/skills.png" alt=""><span>Cumulative XP</span></div><div class="mast-card-body"><b data-mast-xp>—</b><small data-mast-xp-exact>Across all five accounts</small></div></a><div class="mast-stat mast-stat-drop"><a class="mast-card-link" href="chronicle.html" aria-label="Latest item activity in Chronicle"></a><div class="mast-card-title"><img class="mast-player-avatar" data-mast-drop-avatar hidden alt=""><span>Latest item</span></div><div class="mast-card-body"><div class="mast-achievement-row"><img class="mast-summary-icon" data-mast-drop-icon hidden alt=""><b data-mast-drop>—</b></div><small data-mast-drop-sub>Latest item activity</small></div></div><a class="mast-stat mast-stat-level" href="chronicle.html"><div class="mast-card-title"><img class="mast-player-avatar" data-mast-level-icon hidden alt=""><span>Latest gained level</span></div><div class="mast-card-body"><div class="mast-achievement-row"><img class="mast-summary-icon" data-mast-level-skill-icon hidden alt=""><b data-mast-level>—</b></div><small data-mast-level-sub>Latest skill activity</small></div></a><a class="mast-stat mast-stat-weekly" href="progress.html?period=7#gainCards"><div class="mast-card-title"><span class="mast-weekly-avatars" data-mast-weekly-avatars hidden></span><span>Top weekly XP gainer</span></div><div class="mast-card-body"><div class="mast-achievement-row"><img class="mast-summary-icon mast-award-icon" src="img/ui/weekly-xp-award.png" alt=""><b data-mast-weekly-player>—</b></div><strong data-mast-weekly-xp>—</strong><small data-mast-weekly-sub>Last 7 days</small></div></a>`;
}
function renderWeeklyLeader(){
 const rows=PLAYERS.map(p=>{const node=state.gains?.week?.[p.key]?.data?state.gains.week[p.key]:derivedGain(p.key,7),xp=node?.data?.skills?.overall?.experience?.gained;return{p,node,xp}}).filter(x=>typeof x.xp==='number'&&Number.isFinite(x.xp)&&x.xp>=0),best=rows.length?Math.max(...rows.map(x=>x.xp)):null,winners=rows.filter(x=>x.xp===best),label=best==null?'Weekly gains unavailable':best===0?'No XP gained':winners.length===5?'All accounts tied':winners.map(x=>x.p.name).join(' & '),periods=winners.map(x=>`${x.p.name}: ${dateOnly(x.node.startsAt||x.node.start)} – ${dateOnly(x.node.endsAt||x.node.end)}`);
 $$('[data-mast-weekly-player]').forEach(x=>{x.textContent=label;x.title=label});
 $$('[data-mast-weekly-avatars]').forEach(x=>{const avatars=best>0?winners.filter(x=>x.p.portrait):[];x.hidden=!avatars.length;x.innerHTML=avatars.map(({p})=>`<img class="mast-player-avatar" src="${esc(portraitFor(p))}" data-modern-src="${esc(p.portrait)}" alt="${esc(p.name)}" title="${esc(p.name)}">`).join('');$$('img',x).forEach(img=>img.onerror=()=>{img.hidden=true})});
 $$('[data-mast-weekly-xp]').forEach(x=>x.textContent=best==null?'—':`+${fmt(best)} XP`);
 $$('[data-mast-weekly-sub]').forEach(x=>{x.textContent=`Last 7 days${best>0?' · '+winners.map(x=>x.p.name).join(' & '):''}${rows.length<5?' · '+rows.length+'/5 accounts':''}`;x.title=periods.join('; ')});
}
async function renderMastValue(){
 const slots=$$('[data-mast-value]');if(!slots.length)return;
 const saved=state.mastSummary?.mast?.collectionValue;
 if(saved?.total>0){
  const vals=(saved.byPlayer||[]).map(v=>{const p=playerByKey(v.key);return{...v,name:p?.name||v.key,color:p?.color||'#8b887f'}}).filter(v=>v.value>0),total=+saved.total||vals.reduce((n,v)=>n+(+v.value||0),0);
  let cursor=0;const stops=[];for(const v of vals){const start=cursor,end=cursor+v.value/total*100;stops.push(`${v.color} ${start.toFixed(2)}% ${end.toFixed(2)}%`);cursor=end}
  const description=vals.map(v=>`${v.name}: ${mastMoney(v.value)} gp (${(100*v.value/total).toFixed(1)}%)`).join('; ');
  slots.forEach(x=>{x.innerHTML=`<div class="mast-card-title"><img class="mast-summary-icon mast-coins-icon" src="img/ui/coins-10000.png" alt=""><span>Total Collection Log Value</span></div><div class="mast-card-body"><div class="mast-value-amount"><div class="mast-value-pie" style="background:conic-gradient(${stops.join(',')})" role="img" title="${esc(description)}" aria-label="${esc('Logged item value contribution: '+description)}"><i></i></div><b title="${fmt(Math.round(total))} gp">${mastMoney(total)} gp</b></div><div class="mast-value-legend" aria-label="Player colours">${PLAYERS.map(p=>`<span><i style="background:${p.color}"></i><span>${esc(p.name)}</span></span>`).join('')}</div></div>`});
  return
 }
 slots.forEach(x=>{x.className='mast-stat mast-stat-value';x.innerHTML='<div class="mast-card-title"><img class="mast-summary-icon mast-coins-icon" src="img/ui/coins-10000.png" alt=""><span>Total Collection Log Value</span></div><div class="mast-card-body"><b>—</b><small>Loading GE value…</small></div>'});
 const prices=await loadMastPrices();if(!prices){slots.forEach(x=>x.innerHTML='<div class="mast-card-title"><img class="mast-summary-icon mast-coins-icon" src="img/ui/coins-10000.png" alt=""><span>Total Collection Log Value</span></div><div class="mast-card-body"><b>—</b><small>GE prices unavailable</small></div>');return}
 const m=collectionModel(true),vals=m.keys.map(k=>{const p=PLAYERS.find(x=>x.key===k),value=m.rows.reduce((n,row)=>n+mastItemPrice(row.id)*(row.counts[k]||0),0);return{key:k,name:p?.name||k,color:p?.color||'#8b887f',value}}).filter(x=>x.value>0),total=vals.reduce((n,x)=>n+x.value,0);
 if(!total){slots.forEach(x=>x.innerHTML='<div class="mast-card-title"><img class="mast-summary-icon mast-coins-icon" src="img/ui/coins-10000.png" alt=""><span>Total Collection Log Value</span></div><div class="mast-card-body"><b>—</b><small>No priced logged items</small></div>');return}
 let cursor=0;const stops=[];for(const v of vals){const start=cursor,end=cursor+v.value/total*100;stops.push(`${v.color} ${start.toFixed(2)}% ${end.toFixed(2)}%`);cursor=end}
 const description=vals.map(v=>`${v.name}: ${mastMoney(v.value)} gp (${(100*v.value/total).toFixed(1)}%)`).join('; ');
 slots.forEach(x=>{x.innerHTML=`<div class="mast-card-title"><img class="mast-summary-icon mast-coins-icon" src="img/ui/coins-10000.png" alt=""><span>Total Collection Log Value</span></div><div class="mast-card-body"><div class="mast-value-amount"><div class="mast-value-pie" style="background:conic-gradient(${stops.join(',')})" role="img" title="${esc(description)}" aria-label="${esc('Logged item value contribution: '+description)}"><i></i></div><b title="${fmt(Math.round(total))} gp">${mastMoney(total)} gp</b></div><div class="mast-value-legend" aria-label="Player colours">${PLAYERS.map(p=>`<span><i style="background:${p.color}"></i><span>${esc(p.name)}</span></span>`).join('')}</div></div>`});
}
function latestRecordedLevel(){
 const events=PLAYERS.flatMap(derivedLevelEvents).filter(x=>x?.date>0&&x?.type==='level');
 if(!events.length)return null;
 events.sort((a,b)=>b.date-a.date||b.level-a.level||String(a.player).localeCompare(String(b.player)));
 return events[0]
}
function renderLatestItem(){
 const saved=state.mastSummary?.mast?.latestItem;
 const dr=saved?{...saved,itemId:saved.id}:chronicleDropEvents().filter(e=>e.date>0).sort(window.UGHistory.compareEvents)[0],dp=dr?playerByKey(dr.key):null;
 $$('[data-mast-drop]').forEach(x=>x.innerHTML=dr?window.UGV21.itemLink(dr.itemId,dr.repeatDrop&&dr.currentCount>1?`${dr.name} · #${fmt(dr.currentCount)}`:dr.name):'No recent item activity');
 $$('[data-mast-drop-sub]').forEach(x=>x.textContent=dr?`${dateOnly(dr.date)} · ${dr.player||'Group'}`:'No qualifying item events');
 $$('[data-mast-drop-avatar]').forEach(x=>{if(dp?.portrait){x.dataset.modernSrc=dp.portrait;x.src=portraitFor(dp);x.alt=dp.name;x.hidden=false;x.onerror=()=>{x.hidden=true}}else{x.hidden=true;x.removeAttribute('src');x.alt=''}});
 $$('[data-mast-drop-icon]').forEach(x=>{if(dr){x.src=`https://static.runelite.net/cache/item/icon/${dr.itemId}.png`;x.hidden=false}else x.hidden=true});
}
function renderMast(){
 ensureSixMast();
 const summary=state.mastSummary?.mast,gs=summary?.groupLog||collectionModel(true),cov=summary?.groupLog||templeCoverage(),totalXp=summary?.totalXp??PLAYERS.reduce((n,p)=>n+(+overall(p.key).experience||0),0),totalLevel=summary?.totalLevel??PLAYERS.reduce((n,p)=>n+(+overall(p.key).level||0),0);
 let completed=summary?.groupLog?.completed,totalCategories=summary?.groupLog?.totalCategories;
 if(completed==null||totalCategories==null){const categories=window.UGClogBetaModel?.build?.(state.temple,PLAYERS)?.categories||[],obtained=new Set(gs.union?.map?.(row=>row.id)||[]);completed=categories.filter(category=>category.ids.length&&category.ids.every(id=>obtained.has(id))).length;totalCategories=categories.length}
 $$('[data-mast-log]').forEach(x=>x.textContent=gs.known?`${fmt(gs.got)} / ${fmt(gs.known)}`:'—');
 $$('[data-mast-log-sub]').forEach(x=>{x.textContent=totalCategories?`${cov.synced?fmt(completed):'—'} / ${fmt(totalCategories)} collections green logged`:'Collection completion unavailable';x.title='A collection is green logged when the group has obtained every item in that category.'+(cov.unsynced?.length?' No saved log for '+cov.unsynced.join(', ')+'.':'')});
 $$('[data-mast-xp]').forEach(x=>{x.textContent=totalXp?`${fmt(totalXp)} XP`:'—';x.title=`${fmt(totalXp)} XP across all five accounts`});
 $$('[data-mast-xp-exact]').forEach(x=>x.textContent=`${fmt(totalLevel)} total levels across all five accounts`);
 renderLatestItem();
 const lv=summary?.latestLevel||latestRecordedLevel(),lp=lv?playerByKey(lv.key):null;
 $$('[data-mast-level]').forEach(x=>x.textContent=lv?`${fmt(lv.level)} ${nice(lv.metric)}`:'No recorded level yet');
 $$('[data-mast-level-sub]').forEach(x=>x.textContent=lv?`${dateOnly(lv.date)} · ${lv.player}`:'No saved level history');
 $$('[data-mast-level-icon]').forEach(x=>{if(lv&&lp?.portrait){x.dataset.modernSrc=lp.portrait;x.src=portraitFor(lp);x.alt=lp.name;x.hidden=false;x.onerror=()=>{x.hidden=true}}else{x.hidden=true;x.removeAttribute('src');x.alt=''}});
 $$('[data-mast-level-skill-icon]').forEach(x=>{const src=lv?window.UGV21.skillIconUrl?.(lv.metric):'';if(!src){x.onload=x.onerror=null;x.hidden=true;x.removeAttribute('src');x.alt='';return}let retried=false;x.onload=()=>{x.hidden=false};x.onerror=()=>{if(!retried){retried=true;x.src=src+(src.includes('?')?'&':'?')+'retry=1'}else x.hidden=true};x.alt=nice(lv.metric);x.hidden=false;x.src=src});
 renderWeeklyLeader();renderMastValue();renderPriceFreshness()
}
function cardFor(p,side=false){const o=overall(p.key),ehp=currentComputed(p.key,'ehp'),ehb=currentComputed(p.key,'ehb'),raid=['chambers_of_xeric','chambers_of_xeric_challenge_mode','theatre_of_blood','theatre_of_blood_hard_mode','tombs_of_amascut','tombs_of_amascut_expert'].reduce((n,b)=>n+(currentBoss(p.key,b)||0),0),synced=syncedKeys().includes(p.key);if(side)return `<article class="side-card" style="--pc:${p.color}"><img src="${portraitFor(p)}" data-modern-src="${p.portrait}" alt="${p.name}"><div><h3>${p.name}</h3><div class="side-rule">${p.role} · ${synced?'WOM + Temple':'WOM; Collection Log unavailable'}</div><div class="side-stats"><div><span>${window.UGV21.summaryMetric('Total level')}</span><b>${fmt(o.level)}</b></div><div><span>${window.UGV21.summaryMetric('Total XP')}</span><b>${compact(o.experience)}</b></div><div><span>${window.UGV21.summaryMetric('EHP')} / ${window.UGV21.summaryMetric('EHB')}</span><b>${fmt1(ehp)} / ${fmt1(ehb)}</b></div></div><span class="side-badge">${synced?'Collection Log included in current group totals':'Collection Log unknown, not counted as zero'}</span></div></article>`;return `<article class="player-card" data-player-key="${p.key}" style="--pc:${p.color}"><div class="player-card-head"><img class="player-portrait" src="${portraitFor(p)}" data-modern-src="${p.portrait}" alt="${p.name}"><div><h3>${p.name}</h3><div class="player-role">${p.role}</div></div></div><div class="stat-grid"><div class="stat-box"><span>${window.UGV21.summaryMetric('Total level')}</span><b>${fmt(o.level)}</b></div><div class="stat-box"><span>${window.UGV21.summaryMetric('Total XP')}</span><b>${compact(o.experience)}</b></div><div class="stat-box"><span>${window.UGV21.summaryMetric('EHP')}</span><b>${fmt1(ehp)}</b></div><div class="stat-box"><span>${window.UGV21.summaryMetric('EHB')}</span><b>${fmt1(ehb)}</b></div><div class="stat-box"><span>${window.UGV21.summaryMetric('Raid KC')}</span><b>${fmt(raid)}</b></div></div></article>`}
function renderOverview(){const ps=selectedPlayers(),pc=$('#playerCards');if(pc)pc.innerHTML=ps.map(p=>cardFor(p)).join('');renderStanding();renderGainCards()}
function renderStanding(){const t=$('#standingTable');if(!t)return;const ps=selectedPlayers(),metrics=[['Total level',p=>+overall(p.key).level||0],['Total XP',p=>+overall(p.key).experience||0],['EHP',p=>currentComputed(p.key,'ehp')],['EHB',p=>currentComputed(p.key,'ehb')],['99s',p=>Object.entries(snapData(p.key)?.skills||{}).filter(([k,v])=>k!=='overall'&&+v.level>=99).length]];let h='<thead><tr><th>Metric</th>'+ps.map(p=>`<th>${p.name}</th>`).join('')+'</tr></thead><tbody>';for(const [label,fn] of metrics){const vals=ps.map(fn),r=rankValues(vals);h+=`<tr><td>${window.UGV21.summaryMetric(label)}</td>${vals.map((v,i)=>rankCell(label.includes('XP')?compact(v):label.includes('E')?fmt1(v):fmt(v),r[i])).join('')}</tr>`}t.innerHTML=h+'</tbody>'}
function renderGainCards(){const host=$('#gainCards');if(!host)return;const ps=selectedPlayers(),vals=ps.map(gainXp),r=rankValues(vals);host.innerHTML=ps.map((p,i)=>{const top=topGainSkill(p),node=gainNode(p.key);return `<article class="gain-card rank-${r[i]||3}" style="--pc:${p.color}"><div class="name">${p.name}</div><div class="big">+${compact(vals[i])}</div><small>${PERIODS[state.period]} · ${gainLevel(p)>=0?'+':''}${fmt(gainLevel(p))} total levels${node?.derived?' · derived from saved WOM snapshots':''}</small><div class="top">Top skill: ${top?`<button class="metric-link" data-skill="${top.k}" data-recent="1">${nice(top.k)}</button> · +${compact(top.x)}`:'No saved gain data for this window'}</div></article>`}).join('')}

function renderGim(){bindGimTabs();bindRecovery()}

function bindGimTabs(){
 const buttons=$$('[data-gim-tab]'),panels=$$('[data-gim-panel]');
 function activate(b,scroll=false){const view=b.dataset.gimTab;buttons.forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-selected',String(x===b))});panels.forEach(p=>{const hide=p.dataset.gimPanel!==view;p.classList.toggle('hidden',hide);p.hidden=hide});const picker=$('#clogMemberPicker');if(picker)picker.dataset.view=view;document.dispatchEvent(new CustomEvent('ug:gim-view-changed',{detail:{view}}));if(scroll)requestAnimationFrame(()=>panels.find(p=>p.dataset.gimPanel===view)?.scrollIntoView?.({block:'start'}))}
 buttons.forEach(b=>{if(b.dataset.bound)return;b.dataset.bound='1';b.onclick=()=>{if(location.hash!=='#'+b.dataset.gimTab)history.pushState(null,'',location.pathname+location.search+'#'+b.dataset.gimTab);activate(b)}});
 if(buttons.length&&!buttons[0].dataset.initialized){buttons[0].dataset.initialized='1';const fromHash=()=>{const b=buttons.find(b=>b.dataset.gimTab===location.hash.slice(1));if(b)activate(b,true);else if(!location.hash)activate(buttons[0])};window.addEventListener('hashchange',fromHash);window.addEventListener('popstate',fromHash);activate(buttons.find(b=>b.dataset.gimTab===location.hash.slice(1))||buttons.find(b=>b.classList.contains('active'))||buttons[0],!!location.hash)}
}
function parseClogHunter(j,target){const root=j?.collectionLog||j?.collection_log||j;if(!root?.tabs)throw new Error('No Collection Log tabs found.');const items=[];function walk(n){if(Array.isArray(n)){n.forEach(walk);return}if(!n||typeof n!=='object')return;if(Number.isFinite(+(n.id??n.itemId))){items.push({id:+(n.id??n.itemId),name:n.name||n.itemName,count:+(n.count??n.quantity??(n.obtained?1:0))||0,date:n.date||null});return}Object.values(n).forEach(walk)}walk(root.tabs);if(items.length<20)throw new Error('Import looks incomplete.');const p=playerByKey(target);return{data:{player:p.name,player_name_with_capitalization:p.name,items,total_collections_in_response:items.length,total_collections_finished:items.filter(x=>x.count>0).length,total_collections_available:Math.max(items.length,collectionModel().known)}}}
function bindRecovery(){const input=$('#clogImport');if(input&&!input.dataset.bound){input.dataset.bound='1';input.onchange=async()=>{try{const file=input.files?.[0];if(!file)return;const j=JSON.parse(await file.text()),target=$('#clogImportTarget')?.value||'dikste';if(j?.players){const players=Object.fromEntries(Object.entries(j.players).filter(([key,value])=>playerByKey(key)&&validTemple(value)));if(!Object.keys(players).length)throw new Error('No valid group Collection Logs found.');state.temple={...j,players}}else if(validTemple(j)){state.temple={...(state.temple||{}),players:{...(state.temple?.players||{}),[target]:j},fetchedAt:Date.now()}}else{const p=parseClogHunter(j,target);state.temple={...(state.temple||{}),players:{...(state.temple?.players||{}),[target]:p},fetchedAt:Date.now()}}state.temple={...state.temple,_browserOverride:true};state.fullTemple=true;const stored=await persistTempleDoc(state.temple,{replace:true});setNotice('Browser-only Collection Log import applied. Shared GitHub data was not changed.'+(stored?'':' Browser storage failed; the import lasts only on this page.'),stored?'':'warn');if(!state.fullWom)await loadWomSaved();renderMast();updateDataStatus();renderGim()}catch(e){setNotice('Import failed: '+esc(e.message||e),'warn')}finally{input.value=''}}}const ex=$('#clogExport');if(ex&&!ex.dataset.bound){ex.dataset.bound='1';ex.onclick=()=>{const blob=new Blob([JSON.stringify(state.temple,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`united-gimps-collection-log-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}}const reset=$('#clogReset');if(reset&&!reset.dataset.bound){reset.dataset.bound='1';reset.onclick=async()=>{await loadTempleSaved({discardBrowser:true});renderMast();updateDataStatus();renderGim();setNotice('Browser Collection Log override cleared; shared saved Temple snapshot restored.','')}}}
function cachedNearest(p,target){const arr=snapshotsFor(p.key);if(!arr.length)return null;const snap=arr.reduce((best,s)=>Math.abs(+new Date(s.createdAt)-target)<Math.abs(+new Date(best.createdAt)-target)?s:best,arr[0]);return{snap,diffDays:Math.abs(+new Date(snap.createdAt)-target)/864e5,source:snap.provenance?.kind==='historical-screenshot'?'historical screenshot · minimum XP':'saved WOM snapshot'}}

function quality(diff){if(diff==null)return['approx','No datapoint'];if(diff<.6)return['exact','Same day'];if(diff<=7)return['near',`${Math.round(diff)} days away`];return['approx',`${Math.round(diff)} days away`]}
async function runTimeMachine(dateStr){const target=new Date(`${dateStr}T12:00:00`);if(Number.isNaN(+target))return;const go=$('#timeGo');if(go){go.disabled=true;go.textContent='Searching saved history…'}setNotice('Using shared saved history, including historical skill entries. No new WOM request is made by Time Machine.','warn');const res={};for(const p of PLAYERS){res[p.key]=cachedNearest(p,+target)||{snap:null,diffDays:null};await sleep(100)}state.timeTarget=target;state.timeResults=res;renderTimeResults(target,res);setNotice('');if(go){go.disabled=false;go.textContent='Enter the time machine'}}
function renderTimeResults(target,res){const ps=selectedPlayers(),title=$('#timeResultBanner');if(title)title.innerHTML=`<strong>TIME MACHINE · ${dateOnly(target)}</strong><span>Nearest saved checkpoints for the selected members. Screenshot entries use minimum skill XP; unknown counters remain unknown.</span>`;const host=$('#timeCore');if(host)host.innerHTML=ps.filter(p=>p.core).map(p=>timeCard(p,res[p.key])).join('')||'<div class="notice">No players selected in this row.</div>';const side=$('#timeSide');if(side)side.innerHTML=ps.filter(p=>!p.core).map(p=>timeCard(p,res[p.key],true)).join('')||'<div class="notice">No players selected in this row.</div>';renderTimeStanding(res);renderTimeSkills(res);renderTimeBosses(res)}
function timeCard(p,r,side=false){const s=r?.snap,o=s?.data?.skills?.overall||{},now=overall(p.key),ehp=+s?.data?.computed?.ehp?.value,ehb=+s?.data?.computed?.ehb?.value,[qc,ql]=quality(r?.diffDays),historical=s?.provenance?.kind==='historical-screenshot';if(!s)return `<article class="${side?'side-card':'time-card'}" style="--pc:${p.color}"><div><h3>${p.name}</h3><div class="muted">No WOM snapshot found around this date.</div></div></article>`;return `<article class="time-card" style="--pc:${p.color};${side?'opacity:.76':''}"><div class="snap-date">${historical?'Historical skill entry '+dateOnly(s.createdAt)+' · time unknown':'Closest WOM snapshot in time '+dateTime(s.createdAt)}</div><h3>${p.name}</h3><div class="time-metrics"><div class="time-metric"><span>${window.UGV21.summaryMetric('Total level')}</span><b>${fmt(o.level)}</b><em>→ now ${fmt(now.level)} · ${(+now.level||0)-(+o.level||0)>=0?'+':''}${fmt((+now.level||0)-(+o.level||0))}</em></div><div class="time-metric"><span>${window.UGV21.summaryMetric('Total XP')}</span><b>${compact(o.experience)}</b><em>→ +${compact((+now.experience||0)-(+o.experience||0))}</em></div><div class="time-metric"><span>${window.UGV21.summaryMetric('EHP')}</span><b>${Number.isFinite(ehp)?fmt1(ehp):'—'}</b><em>→ ${fmt1(currentComputed(p.key,'ehp'))}</em></div><div class="time-metric"><span>${window.UGV21.summaryMetric('EHB')}</span><b>${Number.isFinite(ehb)?fmt1(ehb):'—'}</b><em>→ ${fmt1(currentComputed(p.key,'ehb'))}</em></div></div><span class="quality ${qc}">${ql} · ${esc(r.source||'WOM')}</span></article>`}
function renderTimeStanding(res){const t=$('#timeStanding');if(!t)return;const ps=selectedPlayers(),rows=[['Total level',p=>+res[p.key]?.snap?.data?.skills?.overall?.level],['Total XP',p=>+res[p.key]?.snap?.data?.skills?.overall?.experience],['EHP',p=>+res[p.key]?.snap?.data?.computed?.ehp?.value],['EHB',p=>+res[p.key]?.snap?.data?.computed?.ehb?.value]];let h='<thead><tr><th>Metric</th>'+ps.map(p=>`<th>${p.name}</th>`).join('')+'</tr></thead><tbody>';for(const [l,f] of rows){const vals=ps.map(f),r=rankValues(vals);h+=`<tr><td>${window.UGV21.summaryMetric(l)}</td>${vals.map((v,i)=>rankCell(!Number.isFinite(v)?'—':l==='Total XP'?compact(v):l.startsWith('E')?fmt1(v):fmt(v),r[i])).join('')}</tr>`}t.innerHTML=h+'</tbody>'}
function renderTimeSkills(res){const t=$('#timeSkills');if(!t)return;const ps=selectedPlayers(),ks=new Set();ps.forEach(p=>Object.keys(res[p.key]?.snap?.data?.skills||{}).forEach(k=>{if(k!=='overall')ks.add(k)}));let h='<thead><tr><th>Skill</th>'+ps.map(p=>`<th>${p.name}</th>`).join('')+'</tr></thead><tbody>';for(const k of ks){const vals=ps.map(p=>{const value=res[p.key]?.snap?.data?.skills?.[k]?.experience;return typeof value==='number'&&value>=0?value:NaN}),r=rankValues(vals);h+=`<tr><td>${window.UGV21.metricLink('skill',k)}</td>${ps.map((p,i)=>{const x=res[p.key]?.snap?.data?.skills?.[k];return rankCell(x&&Number.isFinite(vals[i])?`Lv ${fmt(x.level)} · ${compact(x.experience)}`:'—',r[i],x?.assumed?'Assumed · last known '+dateOnly(x.assumedFrom):'')}).join('')}</tr>`}t.innerHTML=h+'</tbody>'}
function historicalBossCount(node){return typeof node?.kills==='number'&&Number.isFinite(node.kills)&&node.kills>=0&&!(node.kills===0&&node.rank===-1)?node.kills:NaN}
function renderTimeBosses(res){
 const t=$('#timeBosses');if(!t)return;const ps=selectedPlayers(),ks=new Set();
 ps.forEach(p=>Object.keys(res[p.key]?.snap?.data?.bosses||{}).forEach(k=>{if(ps.some(q=>historicalBossCount(res[q.key]?.snap?.data?.bosses?.[k])>0))ks.add(k)}));
 const rows=[...ks].map(k=>({k,vals:ps.map(p=>historicalBossCount(res[p.key]?.snap?.data?.bosses?.[k]))})).sort((a,b)=>Math.max(...b.vals.map(v=>Number.isFinite(v)?v:0))-Math.max(...a.vals.map(v=>Number.isFinite(v)?v:0))).slice(0,50);
 let h='<thead><tr><th>Boss</th>'+ps.map(p=>`<th>${p.name}</th>`).join('')+'</tr></thead><tbody>';
 for(const x of rows){const r=rankValues(x.vals);h+=`<tr><td>${window.UGV21.metricLink('boss',x.k)}</td>${x.vals.map((v,i)=>rankCell(Number.isFinite(v)?fmt(v):'—',r[i])).join('')}</tr>`}
 t.innerHTML=h+'</tbody>';
}
function renderTimeMachine(){const inp=$('#timeDate');if(!inp)return;inp.max=new Date().toISOString().slice(0,10);if(!inp.value){const d=new Date();d.setFullYear(d.getFullYear()-1);inp.value=d.toISOString().slice(0,10)}$('#timeGo').onclick=()=>runTimeMachine(inp.value);$$('[data-time-preset]').forEach(b=>b.onclick=()=>{const v=b.dataset.timePreset;if(v==='1y'){const d=new Date();d.setFullYear(d.getFullYear()-1);inp.value=d.toISOString().slice(0,10)}else if(v==='6m'){const d=new Date();d.setMonth(d.getMonth()-6);inp.value=d.toISOString().slice(0,10)}else inp.value=v;runTimeMachine(inp.value)});if(state.timeTarget&&state.timeResults){state.timeResults=Object.fromEntries(PLAYERS.map(p=>[p.key,cachedNearest(p,+state.timeTarget)||{snap:null,diffDays:null}]));renderTimeResults(state.timeTarget,state.timeResults);}else{const banner=$('#timeResultBanner');if(banner)banner.innerHTML='<strong>READY</strong><span>No WOM request has been made. Pick a date to use saved history first.</span>'}}
function milestoneEvent(p,date,name,metric,score=3,intervalStart=null,source='WOM snapshot'){return{type:'achievement',player:p.name,key:p.key,core:p.core,date:+new Date(date),name,metric,measure:'tracker_derived',accuracy:intervalStart?Math.max(0,Math.round((+new Date(date)-+new Date(intervalStart))/2)):0,score,source}}
function levelScore(level){return level===99?9:level>=95?6:level>=90?5:level>=80?4:level>=70?3:1}
function derivedLevelEvents(p){
 const out=[],known=new Map();
 for(const b of snapshotsFor(p.key))for(const [skill,value] of Object.entries(b.data?.skills||{})){
  const after=+value?.level;
  // A carried value is not a new observation. Keep the last known level as
  // the anchor so an obscured screenshot cannot hide or misdate level-ups.
  if(skill==='overall'||value?.assumed||value?.levelRange&&value.levelRange.min!==value.levelRange.max||!Number.isInteger(after)||after<1||after>126)continue;
  const a=known.get(skill);known.set(skill,b);if(!a)continue;
  const before=+a.data.skills[skill].level;if(after<=before)continue;
  const start=+new Date(a.createdAt),end=+new Date(b.createdAt)+(b.provenance?.datePrecision==='day'?864e5-1:0),accuracy=Math.max(0,Math.round((end-start)/2));
  for(let level=before+1;level<=after;level++)out.push({type:'level',player:p.name,key:p.key,core:p.core,date:end,name:`${level} ${nice(skill)}`,metric:skill,measure:'level',level,accuracy,intervalStart:start,score:levelScore(level),source:a.provenance||b.provenance?'Historical screenshot comparison':'WOM snapshot comparison'});
 }
 return out;
}
function derivedMilestones(p){const arr=snapshotsFor(p.key),out=[];if(arr.length<2)return out;const bossMarks=[25,50,100,250,500,1000,2000],totalMarks=[1000,1250,1500,1750,2000,2100,2200,2300,2350,2376],xpMarks=[10e6,20e6,30e6,50e6,75e6,100e6,150e6,200e6,300e6,500e6,750e6,1e9];for(let i=1;i<arr.length;i++){const a=arr[i-1],b=arr[i],ad=a.data||{},bd=b.data||{},date=b.createdAt;const al=+ad.skills?.overall?.level||0,bl=+bd.skills?.overall?.level||0;const tm=totalMarks.filter(x=>al<x&&bl>=x).at(-1);if(tm)out.push(milestoneEvent(p,date,`${fmt(tm)} total level`,'overall',tm>=2300?7:tm>=2000?5:3,a.createdAt,a.provenance||b.provenance?'Historical screenshot comparison':'WOM snapshot'));const ax=+(ad.skills?.overall?.experienceRange?.max??ad.skills?.overall?.experience)||0,bx=+bd.skills?.overall?.experience||0,xm=xpMarks.filter(x=>ax<x&&bx>=x).at(-1);if(xm)out.push(milestoneEvent(p,date,`${compact(xm)} total XP`,'overall',xm>=200e6?7:xm>=100e6?5:3,a.createdAt,a.provenance||b.provenance?'Historical screenshot comparison':'WOM snapshot'));for(const [k,v] of Object.entries(bd.bosses||{})){if(!Number.isFinite(historicalBossCount(ad.bosses?.[k]))||!Number.isFinite(historicalBossCount(v)))continue;const av=Math.max(0,+ad.bosses?.[k]?.kills||0),bv=Math.max(0,+v.kills||0),bm=bossMarks.filter(x=>av<x&&bv>=x).at(-1);if(bm)out.push(milestoneEvent(p,date,`${fmt(bm)} ${nice(k)} KC`,k,bm>=1000?8:bm>=500?7:bm>=250?6:bm>=100?5:bm>=50?4:3,a.createdAt))}}return out}
function officialAchievements(){const out=[];for(const p of PLAYERS){const a=state.achievements?.[p.key]||[];for(const x of Array.isArray(a)?a:[]){if(x.measure==='kills'||x.metric in (snapData(p.key)?.bosses||{}))continue;const rawDate=x.createdAt||x.date,d=rawDate&&Number.isFinite(+new Date(rawDate))&&+new Date(rawDate)>0?+new Date(rawDate):0;const name=x.name||x.title||`${nice(x.metric)} milestone`,match=String(name).match(/^(\d{1,3})\s+/),level=match?+match[1]:null,isLevel=x.measure==='experience'&&x.metric&&x.metric!=='overall'&&Number.isInteger(level)&&level>=2&&level<=126;out.push({type:isLevel?'level':'achievement',player:p.name,key:p.key,core:p.core,date:+new Date(d),name,metric:x.metric,measure:x.measure,level:isLevel?level:null,accuracy:+x.accuracy||0,score:achievementScore(x),source:'WOM achievement'})}}return out}
function achievementScore(x){const s=String(x.name||'').toLowerCase(),n=+(s.match(/\d[\d,]*/)?.[0]||'0').replace(/,/g,'');if(/99\b/.test(s))return 9;if(/200m|100m/.test(s))return 9;if(n>=1000)return 8;if(n>=500)return 7;if(n>=250)return 6;if(n>=100)return 5;if(n>=50)return 4;if(n>=25)return 3;return 2}
function chronicleGroupCounts(recent,keys){
 const result=new Map(),byItem=new Map();
 for(const d of recent){
  if(d.groupPreviousCount!=null&&d.groupCurrentCount!=null&&d.previousCount!=null&&d.currentCount!=null&&d.groupPreviousCount>=d.previousCount&&d.groupCurrentCount>=d.currentCount)result.set(d,{groupPreviousCount:d.groupPreviousCount,groupCurrentCount:d.groupCurrentCount,groupCountScope:d.groupCountScope||'refresh'});
  if(!playerByKey(playerKey(d.player)))continue;
  if(!byItem.has(d.id))byItem.set(d.id,[]);
  byItem.get(d.id).push(d);
 }
 if(keys.length!==PLAYERS.length)return result;
 const logs=new Map(keys.map(key=>{
  const counts=new Map();
  for(const item of templeItemsFor(key))counts.set(item.id,Math.max(counts.get(item.id)||0,item.count||0));
  return[key,counts];
 }));
 for(const [id,items] of byItem){
  const counts=new Map(keys.map(key=>[key,logs.get(key).get(id)||0])),batches=new Map();
  for(const d of items){
   const time=d.detectedAt||d.date;
   if(!batches.has(time))batches.set(time,[]);
   batches.get(time).push(d);
  }
  // Rewind every saved count change, including events below the broadcast
  // threshold. A gap or correction stops reconstruction rather than guessing.
  for(const [time,batch] of [...batches].sort((a,b)=>b[0]-a[0])){
   const changes=new Map();let complete=true;
   for(const d of batch){
    const key=playerKey(d.player),old=changes.get(key);
    if(d.previousCount==null||d.currentCount==null||d.currentCount<=d.previousCount||counts.get(key)!==d.currentCount||old&&(old.previousCount!==d.previousCount||old.currentCount!==d.currentCount)){complete=false;break}
    changes.set(key,d);
   }
   if(!complete)break;
   const after=[...counts.values()].reduce((total,count)=>total+count,0);
   for(const [key,d] of changes)counts.set(key,d.previousCount);
   const before=[...counts.values()].reduce((total,count)=>total+count,0);
   for(const d of batch)if(!result.has(d))result.set(d,{groupPreviousCount:before,groupCurrentCount:after,groupCountScope:'refresh'});
  }
 }
 return result;
}
function chronicleLogHistory(recent,keys){
 const logs=new Map(),totals=new Map(),byItem=new Map(),out=[];
 for(const key of keys){
  const items=new Map();
  for(const item of templeItemsFor(key))if(Number.isSafeInteger(item.count)&&item.count>0&&item.count>(items.get(item.id)?.count||0))items.set(item.id,item);
  logs.set(key,items);
  for(const item of items.values())totals.set(item.id,(totals.get(item.id)||0)+item.count);
 }
 for(const d of recent){const key=playerKey(d.player),sig=`${key}|${d.id}`;if(!byItem.has(sig))byItem.set(sig,[]);byItem.get(sig).push(d)}
 for(const [key,items] of logs)for(const item of items.values()){
  const value=mastItemPrice(item.id);if(!item.name||value<=500000)continue;
  const rows=byItem.get(`${key}|${item.id}`)||[],ranges=[],countedDates=new Set(),rawDates=new Set();
  for(const d of rows){
   if(Number.isSafeInteger(d.previousCount)&&d.previousCount>=0&&Number.isSafeInteger(d.currentCount)&&d.currentCount>d.previousCount){
    ranges.push([d.previousCount,Math.min(item.count,d.currentCount)]);countedDates.add(d.date);
   }else rawDates.add(d.date);
  }
  // Count only the copies actually represented by saved events. Overlapping
  // transitions and repeated raw feed rows must not hide missing history.
  let represented=0,end=0;
  for(const [a,b] of ranges.sort((a,b)=>a[0]-b[0])){represented+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b)}
  represented+=[...rawDates].filter(date=>!countedDates.has(date)).length;
  const unrecordedCount=Math.max(0,item.count-represented);if(!unrecordedCount)continue;
  const p=playerByKey(key);
  // Temple's full-log date may be a bulk import, not an acquisition date.
  // Retain an honest count summary instead of inventing individual drop times.
  out.push({type:'drop',player:p.name,key,core:p.core,date:0,name:item.name,itemId:item.id,value,broadcast:true,newPlayerUnlock:false,newGroupUnlock:false,notable:true,score:9,repeatDrop:item.count>1,historicalLog:true,recordedCount:item.count,unrecordedCount,groupRecordedCount:keys.length===PLAYERS.length?totals.get(item.id):null,source:'Saved Collection Log history via Temple'});
 }
 return out;
}
function chronicleDropEvents(){
 const recent=templeRecent(),ownersByItem=new Map(),keys=syncedKeys(),groupCounts=chronicleGroupCounts(recent,keys);
 const record=(id,key,date)=>{if(!key)return;let owners=ownersByItem.get(id);if(!owners){owners=new Map();ownersByItem.set(id,owners)}const old=owners.get(key);if(old===undefined||date>0&&(!old||date<old))owners.set(key,date)};
 // Group novelty always uses all five logs, including earlier owners outside
 // the selected members or the recent feed. Unknown dates cannot prove a first.
 for(const key of keys)for(const item of templeItemsFor(key))if(item.count>0)record(item.id,key,templeDateMs(item.date_unix??item.date));
 for(const d of recent){const key=playerKey(d.player);record(d.id,key,d.repeatDrop||d.previousCount>0?0:d.date)}
 const events=recent.flatMap(d=>{
  const key=playerKey(d.player),p=playerByKey(key),value=mastItemPrice(d.id),newPlayerUnlock=!d.repeatDrop&&!(d.previousCount>0),broadcast=value>500000;
  if(!p||!newPlayerUnlock&&!broadcast)return[];
  const owners=ownersByItem.get(d.id),newGroupUnlock=newPlayerUnlock&&keys.length===PLAYERS.length&&[...owners].every(([owner,date])=>owner===key||date>d.date);
  return[{type:'drop',player:p.name,key,core:p.core,date:d.date,name:d.name,itemId:d.id,value,broadcast,newPlayerUnlock,newGroupUnlock,notable:d.notable||broadcast,score:d.notable||broadcast?9:3,countDelta:d.countDelta,previousCount:d.previousCount,currentCount:d.currentCount,...groupCounts.get(d),repeatDrop:!newPlayerUnlock,detectedFromCount:d.detectedFromCount,source:d.source||'Collection Log recent unlock via Temple'}];
 });
 return [...events,...chronicleLogHistory(recent,keys)];
}
function chronicleEvents(){const all=[...officialAchievements(),...PLAYERS.flatMap(derivedLevelEvents),...PLAYERS.flatMap(derivedMilestones),...chronicleDropEvents()];const seen=new Set(),out=[];for(const e of all.sort((a,b)=>(a.date>0?0:1)-(b.date>0?0:1))){const bucket=Math.round(e.date/864e5),sig=e.type==='level'&&e.metric&&e.level?`${e.key}|level|${e.metric}|${e.level}`:e.type==='drop'?`${e.key}|drop|${e.itemId}|${e.date}|${e.currentCount??''}`:`${e.key}|${e.type}|${String(e.name).toLowerCase()}|${bucket}`;if(seen.has(sig))continue;seen.add(sig);out.push(e)}return out.sort(window.UGHistory.compareEvents)}
function nextMark(v,marks){return marks.find(x=>x>v)}
function trackerGoals(p){
 const data=snapData(p.key)||{},goals=[],o=overall(p.key),tl=+o.level||0,tm=nextMark(tl,[1000,1250,1500,1750,2000,2100,2200,2300,2350,2376]);
 if(tm)goals.push({label:`${fmt(tm)} total level`,left:tm-tl,source:'WOM stats',kind:'level',metric:'overall',targetValue:tm});
 const skills=[],xpGoals=[],bosses=[];
 for(const [k,v] of Object.entries(data.skills||{})){if(k==='overall')continue;const level=+v.level||0,n=nextMark(level,[70,80,90,95,99]);if(n)skills.push({label:`${n} ${nice(k)}`,left:n-level,source:'WOM stats',skill:k,kind:'level',metric:k,targetValue:n});const xp=+v.experience||0,target=nextMark(xp,[20e6,25e6,50e6,75e6,100e6,150e6,200e6]);if(level>=99&&target)xpGoals.push({label:`${compact(target)} ${nice(k)} XP`,left:target-xp,source:'WOM stats',skill:k,kind:'xp',metric:k,targetValue:target})}
 for(const [k,v] of Object.entries(data.bosses||{})){const c=+v.kills;if(!Number.isFinite(c)||c<=0)continue;const n=nextMark(c,[25,50,100,250,500,1000,2000,2500,5000,10000]);if(n)bosses.push({label:`${fmt(n)} ${nice(k)} KC`,left:n-c,source:'WOM stats',kind:'boss',metric:k,targetValue:n})}
 for(const pool of [skills,xpGoals,bosses])pool.sort((a,b)=>a.left-b.left);
 goals.push(...skills.slice(0,2),...bosses.slice(0,2));
 const m=collectionModel();if(m.keys.includes(p.key)){const own=m.union.filter(r=>r.owners[p.key]).length,n=Math.ceil((own+1)/25)*25;goals.push({label:`${n} personal Collection Log uniques`,left:n-own,source:'Collection Log via Temple',kind:'collection',metric:'',targetValue:n})}
 goals.push(...xpGoals.slice(0,2),...bosses.slice(2),...skills.slice(2),...xpGoals.slice(2));
 return goals.slice(0,10);
}
function renderGoals(){
 const h=$('#chronicleGoals');if(!h)return;
 const expanded=new Set([...h.querySelectorAll('details[open]')].map(d=>d.dataset.goalPlayer));
 const line=g=>{
  const href=window.UGGoalProgress?.statsHref(g,g.player)||'';
  return `<div class="goal-line"><span class="${g.skill?'skill-heading':''}">${g.skill?window.UGV21.skillIcon(g.skill):''}<span>${esc(g.label)}</span></span><b>${fmt(g.left)} away</b><small>${esc(g.source)} · suggested goal</small><div class="goal-line-actions"><button type="button" data-pick-goal data-goal-kind="${g.kind}" data-goal-metric="${esc(g.metric)}" data-goal-target="${g.targetValue}" data-goal-text="${esc(g.label)}" disabled>Set this goal</button>${href?`<a href="${esc(href)}">View stats ↗</a>`:''}</div></div>`;
 };
 h.innerHTML=selectedPlayers().map(p=>{
  const goals=trackerGoals(p).map(g=>({...g,player:p.key}));
  return `<article class="goal-card ${p.core?'':'side'}" data-goal-player="${p.key}" style="--pc:${p.color}"><div class="goal-head"><img src="${portraitFor(p)}" data-modern-src="${p.portrait}" alt=""><h3>${p.name}</h3></div>${goals.slice(0,4).map(line).join('')}${goals.length>4?`<details data-goal-player="${p.key}"${expanded.has(p.key)?' open':''}><summary>Show ${goals.length-4} more goals</summary>${goals.slice(4).map(line).join('')}</details>`:''}${goals.length?'':'<div class="muted">Not enough data for suggested goals.</div>'}</article>`;
 }).join('');
}
function chronicleEventLink(e){if(e.type==='drop')return window.UGV21.itemLink(e.itemId,e.historicalLog?`${e.name} · ${fmt(e.recordedCount)} logged`:e.repeatDrop&&e.currentCount>1?`${e.name} · #${fmt(e.currentCount)}`:e.name);const data=snapData(e.key)||{},kind=e.metric in (data.skills||{})?(e.metric==='overall'&&/total level/i.test(e.name)?'level':'skill'):e.metric in (data.bosses||{})?'boss':e.metric in (data.activities||{})?'activity':e.metric in (data.computed||{})?'computed':null;return kind?window.UGV21.metricLink(kind,e.metric,e.name,e.type!=='level'):esc(e.name)}
function chronicleEventCategory(e){
 if(e.type==='drop')return'drops';
 const data=snapData(e.key)||{};
 if(e.measure==='kills'||e.metric in (data.bosses||{})||/\sKC$/i.test(e.name||''))return'kc';
 if(e.type==='level'||e.metric==='overall'||e.metric in (data.skills||{}))return'skills';
 return'other';
}
let chronoFilter='all',chronoPage=1,chronoPageSize=100;
function chroniclePagerHtml(total,totalPages,start,end){
 if(!total)return'';
 const all=chronoPageSize==='all';
 const pages=all?'':`<div class="chronicle-page-list"><button type="button" class="chronicle-page-arrow" data-chrono-page="${Math.max(1,chronoPage-1)}" ${chronoPage<=1?'disabled':''} aria-label="Previous Chronicle page">‹</button><select data-chrono-select aria-label="Chronicle page">${Array.from({length:totalPages},(_,i)=>`<option value="${i+1}" ${i+1===chronoPage?'selected':''}>Page ${i+1} of ${totalPages}</option>`).join('')}</select><button type="button" class="chronicle-page-arrow" data-chrono-page="${Math.min(totalPages,chronoPage+1)}" ${chronoPage>=totalPages?'disabled':''} aria-label="Next Chronicle page">›</button></div>`;
 return `<div class="chronicle-pager-inner"><span class="chronicle-page-summary">${all?`${fmt(total)} events`:`${fmt(start+1)}–${fmt(end)} of ${fmt(total)}`}</span>${pages}<div class="chronicle-page-size" role="group" aria-label="Events per page"><span>Show</span><button type="button" data-chrono-size="100" class="${!all?'active':''}">100</button><button type="button" data-chrono-size="all" class="${all?'active':''}">All</button></div></div>`;
}
function bindChroniclePager(){
 const go=page=>{chronoPage=Math.max(1,+page||1);renderChronicle();$('#chroniclePagerTop')?.scrollIntoView?.({block:'start',behavior:'smooth'})};
 $$('[data-chrono-page]').forEach(b=>b.onclick=()=>{if(!b.disabled)go(b.dataset.chronoPage)});
 $$('[data-chrono-select]').forEach(select=>select.onchange=()=>go(select.value));
 $$('[data-chrono-size]').forEach(b=>b.onclick=()=>{chronoPageSize=b.dataset.chronoSize==='all'?'all':100;chronoPage=1;renderChronicle()});
}
function chronicleCountDetail(e){
 if(e.historicalLog)return `<p class="chronicle-counts">Recorded Collection Log counts: Individual ${fmt(e.recordedCount)}${e.groupRecordedCount!=null?`, Group ${fmt(e.groupRecordedCount)}`:''}</p>`;
 if(e.type!=='drop'||e.previousCount==null||e.currentCount==null)return '';
 const group=e.groupPreviousCount!=null&&e.groupCurrentCount!=null?`${fmt(e.groupPreviousCount)} → ${fmt(e.groupCurrentCount)}`:'not recorded';
 return `<p class="chronicle-counts">Individual Collection Log count ${fmt(e.previousCount)} → ${fmt(e.currentCount)}, <span${e.groupCountScope==='refresh'?' title="Group totals across all five saved logs before and after the same Collection Log refresh"':''}>Group Collection Log count ${group}</span></p>`;
}
async function renderChronicle(){
 const host=$('#chronicle');if(!host)return;
 if(!mastPrices)loadMastPrices().then(()=>{if(mastPrices&&document.body.dataset.page==='chronicle')renderChronicle()});
 const keys=selectedMemberKeys();let ev=chronicleEvents().filter(e=>keys.has(e.key));
 if(chronoFilter==='skills'||chronoFilter==='kc')ev=ev.filter(e=>chronicleEventCategory(e)===chronoFilter);
 else if(chronoFilter==='milestones')ev=ev.filter(e=>e.type==='achievement'||e.type==='level');
 else if(chronoFilter==='drops')ev=ev.filter(e=>e.type==='drop');
 else if(chronoFilter==='core')ev=ev.filter(e=>e.core);
 else if(chronoFilter==='side')ev=ev.filter(e=>!e.core);
 const total=ev.length,all=chronoPageSize==='all',totalPages=all?1:Math.max(1,Math.ceil(total/100));
 chronoPage=Math.min(Math.max(1,chronoPage),totalPages);
 const start=all?0:(chronoPage-1)*100,end=all?total:Math.min(total,start+100),pageEvents=ev.slice(start,end);
 let year=null,h='';
 for(const e of pageEvents){
  const y=e.date>0?new Date(e.date).getFullYear():'Date unknown';
  if(y!==year){h+=`<div class="chronicle-year">${y}</div>`;year=y}
  const side=e.core===false?'side':'',notable=e.notable||e.score>=8?'notable':'',broadcast=e.broadcast?'broadcast':'';
  const historical=e.source==='Historical screenshot comparison';
  const kind=e.historicalLog?`${fmt(e.unrecordedCount)} ${e.unrecordedCount===1?'copy has':'copies have'} no individual drop date`:e.type==='drop'?(e.repeatDrop?'Repeat drop detected from Collection Log count change':'New Collection Log unlock for this player'):historical?(e.type==='level'?'Skill level gained between historical observations':'Stats milestone between historical observations'):e.type==='level'?'Skill level gained via WOM snapshot comparison':'Stats milestone via WOM';
  const dateLabel=e.historicalLog?'Date unknown · recorded in Collection Log':historical?`${dateOnly(e.intervalStart)} → ${dateOnly(e.date)} · exact time unknown`:`${e.date>0?dateTime(e.date):'Date unknown · recorded by WOM'}${e.accuracy>0?` · WOM accuracy ±${Math.round(e.accuracy/36e5)}h`:''}`;
  const detection=e.detectedFromCount?` title="Exact drop time unavailable; detected on Collection Log refresh" aria-label="${esc(dateLabel)}. Exact drop time unavailable; detected on Collection Log refresh"`:'';
  const image=e.type==='drop'?`<img src="https://static.runelite.net/cache/item/icon/${e.itemId}.png" alt="">`:e.type==='level'&&window.UGV21.skillIconUrl?.(e.metric)?`<img class="chronicle-skill-icon" src="${window.UGV21.skillIconUrl(e.metric)}" alt="${esc(nice(e.metric))}">`:'';
  const price=e.type==='drop'?` · <span class="chronicle-item-price">${mastPrices?(e.value>0?`GE value: ${fmt(Math.round(e.value))} gp each`:'GE value unavailable'):'GE prices loading / unavailable'}</span>`:'';
  h+=`<article class="chronicle-event ${side} ${notable} ${broadcast}" data-event-type="${e.type}" data-player-key="${esc(e.key)}"${e.historicalLog?' data-log-history="true"':''}${e.newGroupUnlock?' data-group-unlock="true"':''}${e.level?` data-level="${e.level}" data-metric="${esc(e.metric)}"`:''}><div class="chronicle-date"${detection}>${dateLabel}</div><div class="chronicle-main">${image}<div><h4>${esc(e.player)} · ${chronicleEventLink(e)}</h4><p>${kind}${e.newGroupUnlock?' · <strong class="chronicle-group-unlock">New group Collection Log unlock</strong>':''}${price}${e.source==='WOM snapshot'?' · derived from saved snapshot crossing':''}${e.type==='level'&&e.source==='WOM snapshot comparison'?' · every crossed level is listed':''}</p>${chronicleCountDetail(e)}</div></div></article>`;
 }
 host.innerHTML=h||'<div class="notice">No Chronicle events matched this filter.</div>';
 const pager=chroniclePagerHtml(total,totalPages,start,end);
 for(const id of ['#chroniclePagerTop','#chroniclePagerBottom']){const el=$(id);if(el)el.innerHTML=pager}
 bindChroniclePager();renderGoals();
 $$('[data-chrono-filter]').forEach(b=>{const active=b.dataset.chronoFilter===chronoFilter;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});
}
function bindChronicle(){$$('[data-chrono-filter]').forEach(b=>{if(b.dataset.bound)return;b.dataset.bound='1';b.onclick=()=>{chronoFilter=b.dataset.chronoFilter;chronoPage=1;renderChronicle()}})}
let eraWindowDays=7,timelineRange='365';
const timelineRanges=[['365','1 year'],['max','Max'],['90','3 months'],['30','1 month'],['7','1 week']];
function playerEras(p){return window.UGHistory.eras(snapshotsFor(p.key),{windowDays:eraWindowDays}).map(e=>({...e,
 type:({'No recorded gains':'Inactive','Mixed or changing activity':'Mixed activities','Mixed activity':'Mixed activities','Varied bossing':'Boss hopping','Varied skilling':'Skilling','Insufficient comparable data':'Not enough history yet'}[e.type]||e.type),
 confidence:e.type==='No recorded gains'?'':({'Sparse history':'Missing chapters','Incomplete evidence':'Part of the story is missing','Small sample':'A taste of the grind','Clear lead':'Main grind','Likely focus':'Likely grind','No clear single focus':'A bit of everything'}[e.confidence]||e.confidence)
}))}
function eraEvidence(e){return `+${compact(e.xp)} XP · +${fmt(e.levels)} levels · +${fmt(e.kc)} boss KC`}
function renderActivityEras(){
 const host=$('#activityEras');if(!host)return;
 const all=selectedPlayers().map(p=>({p,eras:playerEras(p)}));
 const recorded=PLAYERS.flatMap(p=>snapshotsFor(p.key)).map(s=>+new Date(s.createdAt)).filter(Number.isFinite);
 const end=recorded.length?Math.max(...recorded):Date.now(),first=all.flatMap(x=>x.eras.map(e=>+new Date(e.start)));
 const start=timelineRange==='max'?(first.length?Math.min(...first):end-864e5):end-Number(timelineRange)*864e5,span=Math.max(1,end-start);
 const data=all.map(({p,eras})=>({p,eras:eras.filter(e=>+new Date(e.end)>start&&+new Date(e.start)<=end).map((e,i)=>({...e,domId:'timeline-'+p.key.replace(/[^a-z]/g,'-')+'-'+i}))}));
 const colours={bossing:'#c47e52',skilling:'#73a775',combat:'#b66b65',mixed:'#aa91bd',unknown:'#8b887f',quiet:'#625b4c'};
 const timeline=`<div class="activity-timeline" aria-label="Activity timeline" data-start="${start}" data-end="${end}"><div class="timeline-axis"><span></span><div>${[0,.25,.5,.75,1].map(f=>`<span style="left:${100*f}%">${dateOnly(start+span*f)}</span>`).join('')}</div></div>${data.map(({p,eras})=>`<div class="timeline-row"><span class="timeline-player" style="--pc:${p.color}">${p.name}</span><div class="timeline-track" aria-label="${p.name} activity">${eras.map(e=>{const left=100*(Math.max(start,+new Date(e.start))-start)/span,width=100*(Math.min(end,+new Date(e.end))-Math.max(start,+new Date(e.start)))/span;return `<button type="button" class="timeline-era ${e.gaps?'timeline-gap':''}" style="left:${left}%;width:${width}%;--era:${colours[e.kind]||colours.mixed}" data-era-target="${e.domId}" aria-label="${esc(p.name+' · '+e.type+' · '+dateOnly(e.start)+' to '+dateOnly(e.end))}" title="${esc(e.type+' · '+dateOnly(e.start)+' – '+dateOnly(e.end)+' · '+e.confidence)}"><span>${esc(e.type)}</span></button>`}).join('')}${!eras.length?'<span class="timeline-empty">No adventures logged here yet</span>':''}</div></div>`).join('')}<div class="timeline-legend">${[['bossing','Bossing'],['skilling','Skilling'],['combat','Combat'],['mixed','Mixed'],['unknown','Missing chapters'],['quiet','Inactive']].map(([key,label])=>`<span><i style="background:${colours[key]}"></i>${label}</span>`).join('')}</div></div>`;

 const metric=x=>window.UGV21.metricLink(x.source==='boss'?'boss':'skill',x.key);
 const period=e=>`<details id="${e.domId}" data-start="${+new Date(e.start)}" data-end="${+new Date(e.end)}" class="era-period era-story era-${e.kind}"><summary><span class="era-story-date">${dateOnly(e.start)} – ${dateOnly(e.end)}</span><b>${esc(e.type)}</b><span class="era-confidence">${esc(e.confidence)}</span><small>${eraEvidence(e)}</small></summary>
 <p class="section-note">${+new Date(e.start)<start?'This chapter started earlier. These gains cover the whole chapter, including the days before your selected dates.':''}</p><p class="era-reason">${e.gaps?'There’s a gap in the log here. These gains may come from several different grinds.':'The grinds behind this chapter:'}</p>
 <div class="era-weight-list">${e.weights.slice(0,4).map(x=>`<div><span>${metric(x)} · ${x.source==='boss'?`+${fmt(x.kc)} KC`:`+${compact(x.xp)} XP`}</span><b>${Math.round(100*x.score/e.totalWeight)}%</b><span class="era-weight-bar"><i style="width:${100*x.score/e.totalWeight}%"></i></span></div>`).join('')||'<p>No gains this chapter.</p>'}</div>
 <p class="section-note">Estimated share of the grind, not a playtime counter.</p><details class="era-calculation"><summary>Behind the scenes</summary><p class="section-note">Percentages are shares of the model’s activity weight, not measured playtime. ${e.observations} snapshot interval${e.observations===1?'':'s'}; largest gap ${Math.ceil(e.maxGap)} day${Math.ceil(e.maxGap)===1?'':'s'}.</p>
 ${e.notes.map(n=>`<p class="section-note">${esc(n)}</p>`).join('')}</details>
 <div class="grid grid-2"><div><h4>Skill gains</h4>${e.skillsRanked.length?`<ul>${e.skillsRanked.map(x=>`<li>${window.UGV21.metricLink('skill',x.key)}: +${fmt(x.xp)} XP${x.levels?` · +${x.levels} levels`:''}${x.key==='hitpoints'?' · along for the ride':x.overlap?' · shared with another grind':''}</li>`).join('')}</ul>`:'No XP gained.'}</div><div><h4>Boss kills</h4>${e.bossesRanked.length?`<ul>${e.bossesRanked.map(x=>`<li>${window.UGV21.metricLink('boss',x.key)}: +${fmt(x.kc)} KC</li>`).join('')}</ul>`:'No boss kills.'}</div></div></details>`;
 host.innerHTML=`<div class="timeline-range" role="group" aria-label="Timeline time range">${timelineRanges.map(([value,label])=>`<button type="button" data-timeline-range="${value}" aria-pressed="${value===timelineRange}">${label}</button>`).join('')}</div><p class="section-note">${dateOnly(start)} – ${dateOnly(end)} · up to the latest group update. Pick a chapter to see the gains. Stripes mark gaps in the adventure log.</p>${timeline}<div class="era-controls"><label for="eraResolution">Chapter size</label> <select id="eraResolution"><option value="7">Weekly</option><option value="14">Fortnightly</option><option value="28">Monthly</option></select><p class="section-note">Latest adventures first. Sticking with a grind joins nearby chapters together.</p></div>
 <div class="era-details">${data.map(({p,eras})=>{const recent=[...eras].reverse();return `<section class="era-lane era-player card card-pad"><div class="era-player-head"><img src="${portraitFor(p)}" data-modern-src="${p.portrait}" alt=""><h3>${p.name}</h3><span>${eras.length} chapters</span></div>${recent.length?recent.slice(0,3).map(period).join(''):'This adventure needs a few more updates.'}${recent.length>3?`<details class="era-older"><summary>Show ${recent.length-3} earlier chapters for ${p.name}</summary>${recent.slice(3).map(period).join('')}</details>`:''}</section>`}).join('')}</div>
 <details class="era-method"><summary>How we read the adventure log</summary><p>Inactive means no XP or boss KC gained between updates. You might still have been bankstanding, questing or hanging out. Missing chapters mean the log is patchy, not that you were inactive.</p><p>Boss kills use activity-specific WOM ironman efficiency rates: raid completions carry more weight than quick kills. Skills use a frozen XP-rate schedule, rather than changes in EHP that can be affected by bonus XP and rate revisions. These are comparison weights, not a measurement of hours played.</p><p>Hitpoints is supporting XP. Combat plausibly accompanying bossing or Slayer is discounted, with excess combat XP retained. Task-only bosses overlap with Slayer; skilling bosses overlap with their primary skill. These overlap allowances are estimates, not proof of how each XP point was earned.</p><p>A named focus needs at least 60% of the weight. Otherwise a category needs 65% to be called varied skilling, varied bossing or combat training; the rest is mixed activity. A gap over 21 days prevents a continuous-grind claim. Quests, bankstanding and untracked activities cannot be reconstructed.</p><p><a href="https://wiseoldman.net/ehb/ironman" target="_blank" rel="noopener">WOM boss rates</a> · <a href="https://wiseoldman.net/ehp/ironman" target="_blank" rel="noopener">WOM skill rates</a> · <a href="activity-model.md" target="_blank" rel="noopener">Model assumptions and sources</a></p></details>`;
 host.querySelectorAll('[data-timeline-range]').forEach(b=>b.onclick=()=>{timelineRange=b.dataset.timelineRange;renderActivityEras();host.querySelector(`[data-timeline-range="${timelineRange}"]`).focus()});
 host.querySelectorAll('[data-era-target]').forEach(b=>b.onclick=()=>{const detail=document.getElementById(b.dataset.eraTarget);if(!detail)return;detail.open=true;const older=detail.closest('.era-older');if(older)older.open=true;detail.scrollIntoView?.({block:'center',behavior:'smooth'});detail.querySelector('summary').focus()});
 $('#eraResolution').value=String(eraWindowDays);$('#eraResolution').onchange=e=>{eraWindowDays=+e.target.value;renderActivityEras()};
}
function renderHistory(){const host=$('#historyCoverage');if(host)host.innerHTML=selectedPlayers().map(p=>{const arr=snapshotsFor(p.key);return `<div class="kpi ${p.core?'':'side-kpi'}"><span>${p.name}</span><b>${arr.length?fmt(arr.length)+' checkpoints':'—'}</b><small>${arr.length?`${dateOnly(arr[0].createdAt)} → ${dateOnly(arr.at(-1).createdAt)}`:'no chapters logged yet'}</small></div>`}).join('');const c=$('#historyCta');if(c)c.innerHTML='<a class="btn" href="time-machine.html">Open Time Machine →</a> <a class="btn" href="chronicle.html">Open Chronicle →</a>';renderActivityEras()}
async function renderPage(){
 try{if(state.fullWom||state.fullTemple)renderMast();else if(!renderMastSummary())renderMast()}catch(e){console.error('Masthead render failed',e)}
 try{updateDataStatus()}catch(e){console.error('Data status render failed',e)}
 const pg=document.body.dataset.page;
 try{
  if(pg==='home')renderOverview();
  else if(pg==='hiscores'){const side=$('#hiscoreSide');if(side)side.innerHTML=selectedPlayers().filter(p=>!p.core).map(p=>cardFor(p,true)).join('')}
  else if(pg==='progress'){}
  else if(pg==='gim')renderGim();
  else if(pg==='history')renderHistory();
  else if(pg==='time')renderTimeMachine();
  else if(pg==='chronicle'){bindChronicle();await renderChronicle()}
  else if(pg==='goals')renderGoals()
 }catch(e){console.error('Page render failed',pg,e);setNotice('A page section failed to render. The rest of the site remains available.','warn')}
 window.dispatchEvent(new CustomEvent('ug:page-rendered'))
}
window.addEventListener('ug:members-changed',()=>renderPage());
window.addEventListener('ug:data-updated',async function dataUpdatedListener(e){if(e.detail?.source==='app')return;const key=e.detail?.key,doc=e.detail?.document||loadJSON(key);try{state.mastSummary=null;if(key===WKEY&&doc?.profiles){applyWomDoc(doc);renderPage();if(!state.fullTemple)await loadTempleSaved()}else if(key===TKEY&&doc?.players){state.temple=doc;state.fullTemple=true;renderPage();if(!state.fullWom)await loadWomSaved()}else return;await renderPage()}catch(error){console.error('Updated data could not refresh the masthead',error)}});
async function init(){
 ensureSixMast();
 bindCommon();
 if(document.body.dataset.page==='gim'){bindGimTabs();bindRecovery()}
 let summaryReady=false;
 try{await loadSiteSummarySaved();summaryReady=true}catch(e){console.warn('Lightweight site summary unavailable; falling back to full saved data',e)}
 const pg=document.body.dataset.page,loads=[];
 if(pg==='history'||pg==='time'||state.fullTemple)loads.push(loadWomSaved());
 else if(pg==='chronicle')loads.push(loadWomSaved(),loadTempleSaved());
 if(!summaryReady)loads.push(loadWomSaved(),loadTempleSaved());
 const loaded=await Promise.allSettled(loads);
 loaded.forEach(r=>{if(r.status==='rejected')console.error('Saved startup data failed',r.reason)});
 $$('[data-period-button]').forEach(x=>x.classList.toggle('active',+x.dataset.periodButton===state.period));
 $$('[data-period-copy]').forEach(x=>x.textContent=PERIODS[state.period]||`${state.period} days`);
 await renderPage()
}
if(document.readyState==='loading'||!window.UGV21)document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
