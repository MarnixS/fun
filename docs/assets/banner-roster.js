/* Apply and edit the saved member filter from the five-person header. Artwork stays unchanged. */
(()=>{
'use strict';
const key='ug-v25-member-selection',names=['poep aura','dikste','big dog aura','lijpste','lompste'],labels={'poep aura':'Poep Aura',dikste:'Dikste','big dog aura':'Big Dog Aura',lijpste:'Lijpste',lompste:'Lompste'},root=document.documentElement;
let displayed;
function clean(value){const keys=Array.isArray(value)?value:Array.isArray(value?.keys)?value.keys:[],chosen=names.filter(name=>keys.includes(name));return chosen.length?new Set(chosen):new Set(names)}
function saved(){try{return clean(JSON.parse(localStorage.getItem(key)||'null'))}catch{return new Set(names)}}
function apply(selection){
 displayed=selection;
 for(const name of names)root.style.setProperty('--banner-'+name.replace(/ /g,'-')+'-opacity',selection.has(name)?'1':'.22');
 root.dataset.bannerMembers=String(selection.size);
 document.querySelectorAll('[data-banner-player]').forEach(pair=>pair.dataset.bannerSelected=String(selection.has(pair.dataset.bannerPlayer)));
 document.querySelectorAll('[data-banner-member-toggle]').forEach(button=>{const selected=selection.has(button.dataset.bannerMemberToggle);button.setAttribute('aria-pressed',String(selected));button.dataset.selected=String(selected);button.title=(selected?'Exclude ':'Include ')+labels[button.dataset.bannerMemberToggle]});
}
function commit(selection){
 const keys=names.filter(name=>selection.has(name));
 if(window.UGV21?.saveMemberSelection){window.UGV21.saveMemberSelection(selection);return}
 try{localStorage.setItem(key,JSON.stringify(keys))}catch{}
 apply(selection);window.dispatchEvent(new CustomEvent('ug:members-changed',{detail:{keys}}));
}
function mount(){
 const frame=document.querySelector('.osrs-banner-composition');if(!frame||frame.querySelector('.banner-member-toggles'))return;
 const controls=document.createElement('div');controls.className='banner-member-toggles';controls.setAttribute('role','group');controls.setAttribute('aria-label','Members included across the site');
 controls.innerHTML=names.map(name=>`<button type="button" class="banner-member-toggle" data-banner-member-toggle="${name}" aria-pressed="true"><span>${labels[name]}</span></button>`).join('')+'<span class="banner-member-filter-status" aria-live="polite"></span>';
 // A model and its pet belong to the same native button, including the
 // parts of their clipped silhouettes that extend outside its touch area.
 for(const pair of frame.querySelectorAll('[data-banner-player]')){
  const name=pair.dataset.bannerPlayer;
  const button=controls.querySelector(`[data-banner-member-toggle="${name}"]`);
  if(!button)continue;
  button.setAttribute('aria-label',labels[name]);
  const player=window.UGV21?.player(name);
  if(player)button.style.setProperty('--pc',player.color);
  button.append(pair);
 }
 frame.append(controls);
 controls.querySelectorAll('[data-banner-member-toggle]').forEach(button=>button.addEventListener('click',event=>{
  event.preventDefault();event.stopPropagation();const name=button.dataset.bannerMemberToggle,next=new Set(displayed||saved()),status=controls.querySelector('.banner-member-filter-status');
  if(next.has(name)){if(next.size===1){status.textContent='At least one member must stay included';button.firstElementChild.animate?.([{opacity:1},{opacity:.4},{opacity:1}],{duration:180});return}next.delete(name)}else next.add(name);
  status.textContent=(next.has(name)?'Included ':'Excluded ')+labels[name];commit(next);
 }));
 apply(displayed||saved());
}
apply(saved());
window.addEventListener('ug:members-changed',e=>apply(clean(e.detail?.keys)));
window.addEventListener('ug:display-members',e=>apply(clean(e.detail?.keys)));
window.addEventListener('storage',e=>{if(e.key===key)apply(e.newValue===null?new Set(names):(()=>{try{return clean(JSON.parse(e.newValue))}catch{return saved()}})());else if(e.key===null)apply(new Set(names))});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{mount();apply(displayed)},{once:true});else{mount();apply(displayed)}
})();
