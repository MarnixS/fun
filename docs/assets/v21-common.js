(()=>{
'use strict';
const PLAYERS=[
 {key:'dikste',name:'Dikste',color:'#a99bb8'},
 {key:'big dog aura',name:'Big Dog Aura',color:'#e6ad43'},
 {key:'lijpste',name:'Lijpste',color:'#d94ff0'},
 {key:'poep aura',name:'Poep Aura',color:'#d77878'},
 {key:'lompste',name:'Lompste',color:'#f0eee8'}
];
const CORE_KEYS=['dikste','big dog aura','lijpste'];
const ALL_KEYS=PLAYERS.map(p=>p.key);
const PERIODS={7:'1 week',30:'1 month',90:'3 months',180:'6 months',365:'1 year'};
const WKEY='ug-v20-wom-cache',TKEY='ug-v20-temple-cache',MKEY='ug-v25-member-selection';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const fmt=n=>Number.isFinite(+n)?Math.round(+n).toLocaleString('en-GB'):'—';
const fmt1=n=>Number.isFinite(+n)?(+n).toLocaleString('en-GB',{maximumFractionDigits:1}):'—';
const compact=n=>{n=+n;if(!Number.isFinite(n))return'—';const a=Math.abs(n);if(a>=1e9)return(n/1e9).toFixed(a>=1e10?1:2).replace(/\.0+$/,'')+'B';if(a>=1e6)return(n/1e6).toFixed(a>=1e7?1:2).replace(/\.0+$/,'')+'M';if(a>=1e3)return(n/1e3).toFixed(a>=1e4?1:2).replace(/\.0+$/,'')+'K';return fmt(n)};
const nice=s=>String(s||'').replace(/_/g,' ').replace(/\b\w/g,m=>m.toUpperCase()).replace(/Of /g,'of ').replace(/The /g,'the ');
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function itemLink(id,name){return `<a class="item-link" data-item-id="${+id}" href="https://oldschool.runescape.wiki/w/Special:Lookup?type=item&amp;id=${+id}" target="_blank" rel="noopener noreferrer" title="Open ${escapeHtml(name)} on the OSRS Wiki">${escapeHtml(name)}</a>`}
const SKILL_ICON_FILES={attack:'attack',strength:'strength',defence:'defence',hitpoints:'hitpoints',ranged:'ranged',prayer:'prayer',magic:'magic',cooking:'cooking',woodcutting:'woodcutting',fletching:'fletching',fishing:'fishing',firemaking:'firemaking',crafting:'crafting',smithing:'smithing',mining:'mining',herblore:'herblore',agility:'agility',thieving:'thieving',slayer:'slayer',farming:'farming',runecrafting:'runecraft',runecraft:'runecraft',hunter:'hunter',construction:'construction',sailing:'sailing'};
function skillIconUrl(key){const file=SKILL_ICON_FILES[String(key||'').toLowerCase()];return file?`img/skills/${file}.png`:''}
function skillIcon(key,{className='skill-icon',alt=''}={}){const src=skillIconUrl(key);return src?`<img class="${escapeHtml(className)}" src="${src}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async" onerror="this.hidden=true">`:''}
function metricLink(kind,key,label=nice(key),showIcon=true){const attr=kind==='skill'?'data-v21-skill':kind==='boss'?'data-v21-boss':'data-v21-metric',icon=showIcon&&kind==='skill'&&key!=='overall'?skillIcon(key):'';return `<button type="button" class="metric-link inline-metric${icon?' metric-link-skill':''}" ${attr}="${escapeHtml(key)}" data-metric-kind="${escapeHtml(kind)}">${icon}<span>${escapeHtml(label)}</span></button>`}
function summaryMetric(label){const metric={'Total level':['level','overall'],'Total XP':['skill','overall'],EHP:['computed','ehp'],EHB:['computed','ehb'],'99s':['maxed','overall'],'Raid KC':['raids','overall']}[label];return metric?metricLink(...metric,label):escapeHtml(label)}
function localJSON(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch{return null}}
async function staticJSON(path){const r=await fetch(path,{cache:'no-cache',headers:{Accept:'application/json'}});if(!r.ok)throw new Error(`HTTP ${r.status}`);return r.json()}
let siteSummary=null,summaryRequest=null;
function currentSummary(doc){
 const wom=documents.get(WKEY),temple=documents.get(TKEY);
 const fullWom=!!wom?.profiles&&wom.fetchedAt>=doc.wom.fetchedAt;
 const fullTemple=!!temple?.players&&(temple._browserOverride||temple.fetchedAt>=doc.temple.fetchedAt);
 return {...doc,fullWom,fullTemple,wom:fullWom?wom:doc.wom,temple:fullTemple?temple:doc.temple};
}
async function loadSiteSummary(){
 return currentSummary(await deployedSummary());
}
async function deployedSummary(){
 if(siteSummary)return siteSummary;
 if(summaryRequest)return summaryRequest;
 summaryRequest=(async()=>{const doc=await staticJSON('data/site-summary.json');if(!doc?.wom?.profiles||!doc?.temple?.players||!doc?.mast)throw new Error('Invalid lightweight site summary');// A sync can finish before the static deployment. Never regress on navigation.
 try{
  if(localStorage.getItem(WKEY)||Number(localStorage.getItem('ug-v29-wom-version'))>doc.wom.fetchedAt)await loadWom();
  if(localStorage.getItem(TKEY)||Number(localStorage.getItem('ug-temple-version'))>doc.temple.fetchedAt)await loadClog();
 }catch(e){console.warn('Local snapshot unavailable',e)}
 siteSummary=doc;return doc})();
 try{return await summaryRequest}finally{summaryRequest=null}
}
async function loadWomLite(){const doc=(await loadSiteSummary()).wom;historicalSources(doc);return doc}
async function loadClogLite(){return (await loadSiteSummary()).temple}
// One in-memory document per source. A successful sync is usable even when browser storage is full.
const documents=new Map(),pending=new Map();
window.addEventListener('ug:data-updated',e=>{const {key,document:doc}=e.detail||{};if(doc)documents.set(key,doc);else documents.delete(key)});
async function loadDocument(key,path,field){
 if(documents.has(key))return documents.get(key);
 if(pending.has(key))return pending.get(key);
 const request=(async()=>{
  const override=key===TKEY?await window.UGTempleStore.latest(localJSON(key)):null;
  if(override?._browserOverride){if(!documents.has(key))documents.set(key,override);return documents.get(key)}
  // The deployed JSON is the canonical page-start baseline. Load it first so
  // normal page rendering never depends on the external receipt/raw-GitHub path.
  let shared=null;try{shared=await staticJSON(path)}catch(e){console.warn('Deployed baseline unavailable',path,e)}
  const local=key===WKEY?await window.UGWomStore.latest(localJSON(key)):override;
  let chosen=key===TKEY?(window.UGTempleStore.merge(shared,local)||null):(window.UGWomStore.merge(shared,local)||null);
  if(chosen?.[field]){if(!documents.has(key))documents.set(key,chosen);return documents.get(key)}
  let confirmed=null;try{confirmed=await window.UGSharedData.load(key===WKEY?'wom':'temple')}catch(e){console.warn('External shared fallback unavailable',e)}
  chosen=confirmed||chosen||(key===TKEY?{players:{}}:{profiles:{}});
  if(!documents.has(key))documents.set(key,chosen);return documents.get(key)
 })();
 pending.set(key,request);try{return await request}finally{pending.delete(key)}
}
// Sync completion waits for subscribed views as well as browser persistence.
function onDataUpdate(listener){
 window.addEventListener('ug:data-updated',event=>{
  const update=Promise.resolve().then(()=>listener(event));
  event.detail?.waitUntil?.(update);
  update.catch(error=>console.error('Updated data could not be displayed',error));
 });
}
function historicalSources(doc){
 const host=document.querySelector('#historicalSourceNote');if(!host)return;
 const rows=(Array.isArray(doc?.historicalSources)?doc.historicalSources:Object.entries(doc?.snapshots||{}).flatMap(([key,list])=>(list||[]).filter(row=>row.provenance?.kind==='historical-screenshot').map(row=>({key,...row})))).sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt));
 const signature=rows.map(row=>row.key+row.createdAt).join('|');if(host.dataset.sources===signature)return;
 host.dataset.sources=signature;
 host.querySelector('[data-historical-count]').textContent=rows.length+' dated entries';
 host.querySelector('[data-historical-rows]').innerHTML=rows.map(row=>'<li>'+escapeHtml(player(row.key).name)+' · '+escapeHtml(row.createdAt.slice(0,10))+' · '+fmt(row.data.skills.overall.level)+' total level'+(row.provenance.assumedSkills?.length?' · carried forward: '+row.provenance.assumedSkills.map(nice).join(', '):'')+(row.provenance.unallocatedLevels?' · '+row.provenance.unallocatedLevels+' levels in the visible total cannot be assigned to individual skills.':'')+'</li>').join('');
}
async function loadWom(){const doc=await loadDocument(WKEY,'data/wom-cache.json','profiles');historicalSources(doc);return doc}
// A full sync, a local override or an older summary must never lose data
// just because the current page can usually work from the compact copy.
async function loadCurrentWom({chambers=false}={}){
 if(documents.has(WKEY)||pending.has(WKEY))return loadWom();
 try{
  const lite=await loadWomLite();
  if(documents.has(WKEY)||pending.has(WKEY))return loadWom();
  if((!chambers||lite.coxHistory)&&!localStorage.getItem(WKEY)&&
     !(Number(localStorage.getItem('ug-v29-wom-version'))>Number(lite.fetchedAt)))return lite;
 }catch{/* Fall back to the full shared and browser baselines. */}
 return loadWom();
}
async function loadClog(){return loadDocument(TKEY,'data/temple-clog.json','players')}
function snapData(w,key){return w?.profiles?.[key]?.latestSnapshot?.data||w?.profiles?.[key]?.latest_snapshot?.data||null}
function player(key){return PLAYERS.find(p=>p.key===key)}
function cleanSelection(sel,fallback=ALL_KEYS){const ok=new Set(ALL_KEYS),out=new Set([...(sel||[])].filter(k=>ok.has(k)));if(!out.size)fallback.forEach(k=>out.add(k));return out}
// Keep one in-page selection when privacy settings prevent storage writes.
let unsavedSelection=null;
function loadMemberSelection(){
 if(unsavedSelection)return new Set(unsavedSelection);
 const saved=localJSON(MKEY),raw=Array.isArray(saved)?saved:saved?.keys;
 return cleanSelection(Array.isArray(raw)?raw:[],ALL_KEYS)
}
function saveMemberSelection(selection){
 const next=cleanSelection(selection,ALL_KEYS),keys=ALL_KEYS.filter(k=>next.has(k));
 try{localStorage.setItem(MKEY,JSON.stringify(keys));unsavedSelection=null}catch{unsavedSelection=keys}
 window.dispatchEvent(new CustomEvent('ug:members-changed',{detail:{keys}}));
 return next
}
function sameSelection(a,b){return ALL_KEYS.every(k=>a?.has?.(k)===b?.has?.(k))}
function memberSummary(sel){const a=PLAYERS.filter(p=>sel.has(p.key));return a.length===PLAYERS.length?'All five selected':a.length===1?`${a[0].name} selected`:`${a.length} members selected`}
// Visual and keyboard order follow the figures. Keep the data and saved
// keys in their original order for comparisons, exports and deep links.
const bannerOrder=$$('[data-banner-player]').map(el=>el.dataset.bannerPlayer);
const pickerPlayers=[...PLAYERS].sort((a,b)=>bannerOrder.indexOf(a.key)-bannerOrder.indexOf(b.key));
// Each viewBox frames a player in the same transparent 2172 × 724
// banner used by the header. No extra portrait downloads are needed.
const memberViews={
 'poep aura':'1234 302 162 422',dikste:'528 291 160 433',
 'big dog aura':'758 297 159 427',lijpste:'995 293 162 431',lompste:'1478 302 172 422'
};
function memberModel(key){
 return `<svg class="member-model" viewBox="${memberViews[key]}" aria-hidden="true" focusable="false"><image href="img/osrs-theme/united-gimps-cutout-banner.webp" width="2172" height="724"/></svg>`;
}
let pickerSeq=0;
function renderMemberPicker(host,selection,onChange,{title='Members',subtitle='',fallback=ALL_KEYS,availability=null,compact=false}={}){
 if(typeof host==='string')host=$(host);if(!host)return;
 const sel=cleanSelection(selection,fallback);
 const base=(host.id||host.dataset.memberPickerId||(host.dataset.memberPickerId=`v21-members-${++pickerSeq}`)).replace(/[^a-z0-9_-]/gi,'-');
 const helpId=`${base}-help`,statusId=`${base}-status`;
 host.classList.add('v21-member-picker');host.classList.toggle('v21-member-compact',compact);
 if(!$('.v21-member-fieldset',host)){
  host.innerHTML=`<fieldset class="v21-member-fieldset">
   <legend></legend>
   <div class="v21-member-head">
    <span id="${statusId}" class="v21-member-status" aria-live="polite"></span>
    <button class="member-select-all" type="button">Select all</button>
   </div>
   <div class="v21-member-list" role="group">${pickerPlayers.map(p=>
    `<label style="--pc:${p.color}"><input type="checkbox" value="${p.key}"><i aria-hidden="true"></i><span>${p.name}${memberModel(p.key)}</span></label>`
   ).join('')}</div>
   <div id="${helpId}" class="v21-member-help"></div>
  </fieldset>`;
 }
 const status=$('.v21-member-status',host),checks=$$('input[type="checkbox"]',host),all=$('.member-select-all',host);
 const help=$('.v21-member-help',host);
 $('legend',host).textContent=title;
 $('.v21-member-list',host).setAttribute('aria-label',title);
 help.hidden=compact||!subtitle;
 help.textContent=help.hidden?'':subtitle;
 function showSelection(current){
  status.textContent=memberSummary(current);
  all.disabled=current.size===ALL_KEYS.length;
  for(const c of checks)c.checked=current.has(c.value);
 }
 showSelection(sel);
 for(const c of checks){
  if(help.hidden)c.removeAttribute('aria-describedby');else c.setAttribute('aria-describedby',helpId);
  const label=c.closest('label'),known=!availability||availability.has(c.value),note=$('em',label);
  if(known)note?.remove();
  else if(!note){const em=document.createElement('em');em.textContent='no Collection Log data yet';label.append(em)}
  c.onchange=()=>{
   const next=new Set(checks.filter(input=>input.checked).map(input=>input.value));
   if(!next.size){c.checked=true;status.textContent='Keep at least one member selected';return}
   showSelection(next);
   onChange(next);
  };
 }
 all.onclick=()=>{const next=new Set(ALL_KEYS);showSelection(next);onChange(next)};
 window.dispatchEvent(new CustomEvent('ug:display-members',{detail:{keys:[...sel]}}));
}
const TERMS=[
 [/Actual WOM snapshot/g,'Closest WOM snapshot in time'],
 [/Temple snapshot/g,'Collection Log snapshot'],
 [/Temple recent items/g,'Collection Log recent unlocks via Temple'],
 [/Temple recent unlocks/g,'Collection Log recent unlocks via Temple'],
 [/WOM \+ Temple stay saved until you refresh/g,'WOM + Collection Log stay saved until you refresh'],
 [/WOM \+ Temple/g,'WOM + Collection Log'],
 [/Temple refresh finished/g,'Collection Log refresh finished'],
 [/shared saved Temple snapshot restored/g,'shared saved Collection Log snapshot restored'],
 [/Supporting cast/g,'Group members'],
 [/supporting cast/g,'group members']
];
function replaceTextNode(n){if(!n||n.nodeType!==Node.TEXT_NODE)return;let s=n.nodeValue||'',z=s;for(const [a,b] of TERMS)z=z.replace(a,b);if(z!==s)n.nodeValue=z}
function normalizeVisibleTerminology(root=document){const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n;while((n=w.nextNode()))replaceTextNode(n)}
function installObserver(){normalizeVisibleTerminology();let scheduled=false;const flush=()=>{scheduled=false;normalizeVisibleTerminology(document);enhanceAccessibility(document)},o=new MutationObserver(()=>{if(scheduled)return;scheduled=true;if(window.requestAnimationFrame)window.requestAnimationFrame(flush);else setTimeout(flush,0)});o.observe(document.documentElement,{childList:true,subtree:true})}
let modalReturnFocus=null;
function focusables(root){return $$('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])',root).filter(x=>!x.hidden&&x.getAttribute('aria-hidden')!=='true')}
function closeGraphModal(el){const m=el?.closest?.('.modal')||$('.modal:not([hidden])');if(m){m.hidden=true;m.style.display='none';m.setAttribute('aria-hidden','true');if(modalReturnFocus?.isConnected)modalReturnFocus.focus();modalReturnFocus=null}}
function showGraphModal(m){if(!m)return;modalReturnFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;m.hidden=false;m.style.display='flex';m.setAttribute('aria-hidden','false');m.setAttribute('role','dialog');m.setAttribute('aria-modal','true');if($('#v21ModalTitle',m))m.setAttribute('aria-labelledby','v21ModalTitle');requestAnimationFrame(()=>{if(!m.hidden)$('.modal-close',m)?.focus()})}
document.addEventListener('click',e=>{const close=e.target.closest?.('.modal-close,[data-modal-close]');if(close){e.preventDefault();e.stopImmediatePropagation();closeGraphModal(close)}else if(e.target.classList?.contains('modal'))closeGraphModal(e.target)},true);
document.addEventListener('keydown',e=>{const m=$('.modal:not([hidden])');if(!m)return;if(e.key==='Escape'){e.preventDefault();closeGraphModal(m);return}if(e.key==='Tab'){const a=focusables(m);if(!a.length)return;const first=a[0],last=a[a.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}},true);
function enhanceAccessibility(root=document){
 const main=root.matches?.('main')?root:$('main',root)||$('main');if(main&&!main.id)main.id='main-content';
 if(document.body&&!$('.v21-skip-link')){const skip=document.createElement('a');skip.className='v21-skip-link';skip.href=new URL('#main-content',location.href).href;skip.textContent='Skip to main content';document.body.prepend(skip)}
 const nav=root.matches?.('.main-nav')?root:$('.main-nav',root);if(nav&&!nav.hasAttribute('aria-label'))nav.setAttribute('aria-label','Primary');
 $$('.table-scroll',root).forEach((x,i)=>{if(!x.hasAttribute('tabindex'))x.tabIndex=0;if(!x.hasAttribute('role'))x.setAttribute('role','region');if(!x.hasAttribute('aria-label')){const cap=x.closest('.table-card')?.querySelector('.table-caption strong')?.textContent?.trim();x.setAttribute('aria-label',cap?`${cap} table, horizontally scrollable`:`Data table ${i+1}, horizontally scrollable`)}});
 const labels={clogSearch:'Search Collection Log items',clogCategory:'Collection Log category',clogStatus:'Collection Log item status',clogSort:'Sort Collection Log items',clogImportTarget:'Collection Log import member',skillSelect:'Skill to graph',bossSelect:'Boss to graph',timeDate:'Time Machine date'};
 for(const [id,label] of Object.entries(labels)){const el=$(`#${id}`);if(el&&!el.hasAttribute('aria-label')&&!el.labels?.length)el.setAttribute('aria-label',label)}
 const tabs=$$('[data-gim-tab]',root);const subs=$$('.collection-shell>.subnav',root);subs.forEach(bar=>{bar.setAttribute('role','tablist');bar.setAttribute('aria-label','Collection Log views')});tabs.forEach(b=>{b.setAttribute('role','tab');b.removeAttribute('aria-pressed');b.setAttribute('aria-selected',b.classList.contains('active')?'true':'false')});
 $$('[data-gim-panel]',root).forEach(p=>{p.setAttribute('role','tabpanel');if(!p.hasAttribute('tabindex'))p.tabIndex=0});
 $$('.seg button,.modal-periods button',root).forEach(b=>{b.setAttribute('aria-pressed',b.classList.contains('active')?'true':'false')});
 const modal=root.matches?.('.modal')?root:$('.modal',root);if(modal){modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');if($('#v21ModalTitle',modal))modal.setAttribute('aria-labelledby','v21ModalTitle')}
}
document.addEventListener('click',e=>{if(e.target.closest?.('.seg button,.modal-periods button,[data-gim-tab]'))requestAnimationFrame(()=>enhanceAccessibility(document))});
function installDataNotifications(){if(window.__ugDataNotifyInstalled)return;window.__ugDataNotifyInstalled=true;window.addEventListener('storage',async e=>{if(e.key!==WKEY&&e.key!==TKEY)return;let doc=localJSON(e.key);if(!doc){documents.delete(e.key);doc=await(e.key===WKEY?loadWom():loadClog())}window.dispatchEvent(new CustomEvent('ug:data-updated',{detail:{key:e.key,document:doc,source:'storage'}}))})}
function renderSharedMemberPicker(){const page=document.body?.dataset?.page;if(!['home','history','time','goals'].includes(page))return;let host=$('#statsMemberPicker');if(!host){host=document.createElement('div');host.id='statsMemberPicker';host.className='v21-filter-wrap';($('#pageNotice')||$('.data-strip'))?.insertAdjacentElement('afterend',host)}renderMemberPicker(host,loadMemberSelection(),next=>saveMemberSelection(next),{title:page==='time'?'Members in comparison':'Members across this site',subtitle:page==='time'?'Choose the date below.':'Tap a player here or in the banner to change the selection.',fallback:ALL_KEYS})}
function installMemberSelection(){window.addEventListener('storage',e=>{if(e.key===MKEY||e.key===null){unsavedSelection=null;window.dispatchEvent(new CustomEvent('ug:members-changed',{detail:{keys:[...loadMemberSelection()]}}))}});window.addEventListener('ug:members-changed',renderSharedMemberPicker);renderSharedMemberPicker()}
function loadNav(){if(document.querySelector('script[data-v21-nav]'))return;const s=document.createElement('script');s.src='assets/v21-nav.js?v=70';s.dataset.v21Nav='1';document.head.append(s)}
window.UGV21={itemLink,metricLink,summaryMetric,skillIconUrl,skillIcon,escapeHtml,PLAYERS,CORE_KEYS,ALL_KEYS,PERIODS,$,$$,fmt,fmt1,compact,nice,loadWom,loadClog,loadSiteSummary,loadWomLite,loadCurrentWom,loadClogLite,historicalSources,onDataUpdate,snapData,player,WKEY,TKEY,MKEY,cleanSelection,loadMemberSelection,saveMemberSelection,sameSelection,renderMemberPicker,closeGraphModal,showGraphModal,enhanceAccessibility};
function init(){installObserver();installDataNotifications();installMemberSelection();loadNav();enhanceAccessibility(document)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
