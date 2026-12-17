/* The shared header, illustrated navigation and original player portraits. */
(()=>{
'use strict';
// Retire the appearance preference without touching member choices or caches.
try{localStorage.removeItem('ug:experimental:osrs-theme:v1')}catch{}
const playerFiles={'dikste':'dikste','big dog aura':'big-dog-aura','lijpste':'lijpste','poep aura':'poep-aura','lompste':'lompste'};
function playerKeyFor(image){return (image.alt||image.closest('[data-goal-player]')?.dataset.goalPlayer||image.closest('.era-player-head')?.querySelector('h3')?.textContent||'').trim().toLowerCase()}
// Body bounds locate the original models without changing their pixels.
const portraitBounds={
 'dikste':{size:[260,407],body:[108,64,223,392],clip:'inset(0 0 0 16%)'},
 'big dog aura':{size:[223,409],body:[74,64,190,401]},
 'lijpste':{size:[359,739],body:[90,21,331,729]},
 'poep aura':{size:[218,386],body:[58,39,171,368]},
 'lompste':{size:[233,380],body:[52,37,166,365]}
},portraitFrames=new WeakMap();
function framePortrait(image,player){
 const crop=portraitBounds[player];if(!crop||!image.parentNode)return;
 let frame=portraitFrames.get(image);
 if(!frame){frame=document.createElement('span');frame.className='osrs-portrait-frame';image.before(frame);frame.append(image);portraitFrames.set(image,frame)}
 if(frame.dataset.osrsPortrait===player)return;
 const [w,h]=crop.size,[left,top,right,bottom]=crop.body;
 frame.dataset.osrsPortrait=player;
 frame.style.setProperty('--osrs-portrait-scale',String(.9*h/(bottom-top)));
 frame.style.setProperty('--osrs-portrait-x',String(-50*(left+right)/w)+'%');
 frame.style.setProperty('--osrs-portrait-y',String(-50*(top+bottom)/h)+'%');
 frame.style.setProperty('--osrs-portrait-clip',crop.clip||'none');
}
let imageObserver=null;
const playerSelector='.player-portrait,.mast-player-avatar,.side-card>img,.goal-head>img,.era-player-head>img,.osrs-portrait-frame>img';
function refreshImage(image){
 if(!image.isConnected||!image.hasAttribute('src'))return;
 const key=playerKeyFor(image);
 if(!Object.hasOwn(playerFiles,key))return;
 const src='img/osrs-theme/players/'+playerFiles[key]+'.png';
 if(image.getAttribute('src')!==src)image.setAttribute('src',src);
 image.removeAttribute('srcset');
 image.dataset.osrsPlayer=key;
 framePortrait(image,key);
}
function refreshImages(){
 document.querySelectorAll(playerSelector).forEach(refreshImage);
}
function watchImages(){
 refreshImages();
 if(!imageObserver&&document.body){
  imageObserver=new MutationObserver(records=>{
   const images=new Set();
   for(const record of records){
    if(record.type==='attributes'){if(record.target.matches(playerSelector))images.add(record.target);continue}
    for(const node of record.addedNodes)if(node.nodeType===1){if(node.matches(playerSelector))images.add(node);node.querySelectorAll(playerSelector).forEach(image=>images.add(image))}
   }
   images.forEach(refreshImage);
  });
  imageObserver.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['src','srcset','alt']});
 }
}
const iconMap={'../':'play.gif','index.html':'play.gif','collection-log.html':'manual.gif','gim.html':'menu-icons/advanced-log.svg','hypothetical.html':'menu-icons/hypothetical-log.svg','rng.html':'menu-icons/rng-index.svg','hiscores.html':'hiscore.gif','cumulative-xp.html':'menu-icons/cumulative-xp.svg','progress.html':'menu-icons/stat-progress.svg','time-machine.html':'worldmap.gif','chronicle.html':'manual.gif','history.html':'menu-icons/timeline.svg','time-records.html':'menu-icons/xp-records.svg','xp-records.html':'menu-icons/xp-records.svg','goals.html':'menu-icons/goals.svg','kc-comparison.html':'menu-icons/kc-comparison.svg','nemesis.html':'create.gif','nemesis-beta.html':'create.gif','faq.html':'support.png','news.html':'comment.gif','experimental.html':'beta.gif'};
function decoratedLink(link){
 const copy=link.cloneNode(true),icon=document.createElement('img');
 copy.className='osrs-menu-link'+(link.classList.contains('active')?' active':'');
 copy.querySelector('.nav-rune')?.remove();icon.src='img/osrs-theme/'+(iconMap[window.UGRoutes?.file(link.getAttribute('href')||'')||(link.getAttribute('href')||'').split('#')[0]]||'settings.png');icon.alt='';const custom=icon.getAttribute('src').includes('/menu-icons/');if(custom)icon.className='osrs-feature-icon';icon.width=custom?24:22;icon.height=custom?24:20;copy.prepend(icon);return copy;
}
function mountNavigation(){
 if(!document.querySelector('[data-osrs-nav]')){
  const source=document.querySelector('.nav-inner'),host=document.querySelector('.main-nav');
  if(source&&host&&source.querySelector('.nav-dropdown')){
   const nav=document.createElement('div');nav.className='wrap osrs-navigation';nav.dataset.osrsNav='';
   const overview=source.querySelector(':scope > .nav-link[href="/"], :scope > .nav-link[href="../"], :scope > .nav-link[href="index.html"]');if(overview){const home=decoratedLink(overview);home.classList.add('osrs-overview');nav.append(home)}
   const groups=document.createElement('div');groups.className='osrs-navigation-groups';
   source.querySelectorAll('.nav-dropdown').forEach(group=>{
    const box=document.createElement('section'),heading=document.createElement('h2'),list=document.createElement('div');
    box.className='osrs-menu-box';heading.textContent=group.querySelector('.nav-trigger>span:nth-child(2)').textContent;list.className='osrs-menu-list';
    group.querySelectorAll('.nav-dropdown-panel a').forEach(link=>list.append(decoratedLink(link)));box.append(heading,list);groups.append(box);
   });nav.append(groups);host.append(nav);
  }
 }
}

function init(){watchImages();mountNavigation()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
window.addEventListener('ug:navigation-ready',mountNavigation);
window.addEventListener('ug:page-rendered',refreshImages);
window.addEventListener('pageshow',refreshImages);
})();
