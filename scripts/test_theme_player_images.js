'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),{JSDOM}=require('jsdom');
(async()=>{
 const dom=new JSDOM(fs.readFileSync('docs/index.html','utf8'),{url:'https://example.com/index.html',runScripts:'outside-only'}),w=dom.window,d=w.document;
 const keys=['Dikste','Big Dog Aura','Lijpste','Poep Aura','Lompste'];
 for(const [i,name] of keys.entries()){const image=d.createElement('img');image.className='player-portrait';image.src=`original-${i}.png`;image.alt=name;image.setAttribute('srcset',`original-${i}-2x.png 2x`);d.querySelector('main').append(image)}
 d.querySelector('main').insertAdjacentHTML('beforeend','<article data-goal-player="dikste"><div class="goal-head"><img src="original-goal.png" alt=""></div></article><img class="skill-icon" src="skill.png" alt="Dikste">');
 const banner=d.querySelector('.group-banner').outerHTML;
 Object.defineProperty(d,'readyState',{value:'interactive'});w.eval(fs.readFileSync('docs/assets/experimental-theme.js','utf8'));
 assert(!d.querySelector('#modernThemeStyles'),'original Old School portraits need no Modern palette');
 assert.equal(d.querySelectorAll('[data-osrs-player]').length,6);assert.equal(d.querySelectorAll('.osrs-portrait-frame').length,6);w.dispatchEvent(new w.Event('ug:page-rendered'));assert.equal(d.querySelectorAll('.osrs-portrait-frame').length,6,'repeated activation never nests frames');assert.equal(d.querySelector('.skill-icon').getAttribute('src'),'skill.png');
 for(const image of d.querySelectorAll('[data-osrs-player]')){assert(image.src.includes('/img/osrs-theme/players/'));assert.equal(image.getAttribute('srcset'),null)}
 assert.equal(d.querySelectorAll('.osrs-banner-pet').length,5);
 assert.equal(d.querySelector('.group-banner').outerHTML,banner);
 const fresh=d.createElement('img');fresh.className='mast-player-avatar';fresh.src='refreshed-player.png';fresh.alt='Lijpste';d.body.append(fresh);
 await new Promise(resolve=>w.setTimeout(resolve,0));assert(fresh.src.endsWith('/players/lijpste.png'),'late rendering uses original player appearance');
 fresh.src='new-snapshot-player.png';fresh.alt='Dikste';await new Promise(resolve=>w.setTimeout(resolve,0));assert(fresh.src.endsWith('/players/dikste.png'),'updated player uses correct original screenshot');assert.equal(fresh.parentElement.dataset.osrsPortrait,'dikste','changed player updates crop geometry');fresh.hidden=true;assert(fresh.parentElement.querySelector('img[hidden]'));fresh.hidden=false;
 fresh.setAttribute('srcset','new-snapshot-player-2x.png 2x');await new Promise(resolve=>w.setTimeout(resolve,0));assert.equal(fresh.getAttribute('srcset'),null,'a late srcset cannot override an already correct Old School src');
 const restored=new w.Event('pageshow');Object.defineProperty(restored,'persisted',{value:true});
 w.localStorage.setItem('ug:experimental:osrs-theme:v1','off');
 fresh.src='stale.png';
 w.dispatchEvent(restored);
 assert.equal(fresh.getAttribute('src'),'img/osrs-theme/players/dikste.png');
 assert.equal(fresh.parentElement.dataset.osrsPortrait,'dikste');
 assert.equal(fresh.alt,'Dikste');
 assert.equal(d.querySelectorAll('.osrs-portrait-frame .osrs-portrait-frame').length,0);
 for(const image of JSON.parse(fs.readFileSync('docs/img/osrs-theme/players/sources.json')).images){const data=fs.readFileSync('docs/img/osrs-theme/players/'+image.file);assert.equal(crypto.createHash('sha256').update(data).digest('hex'),image.sha256,'original upload is byte-identical')}
 const pets=JSON.parse(fs.readFileSync('docs/img/osrs-theme/banner-pets.json'));for(const [file,hash] of [[pets.asset,pets.sha256],[pets.base_banner,pets.base_banner_sha256]])assert.equal(crypto.createHash('sha256').update(fs.readFileSync('docs/img/osrs-theme/'+file)).digest('hex'),hash,'pet layer and untouched base banner match recorded assets');
 dom.window.close();console.log('Theme portraits: original uploads at startup, dynamic renders, late srcset cleanup, browser back/forward restoration, goal/avatar matching, untouched skill icons and original upload hashes passed.');
})().catch(e=>{console.error(e);process.exit(1)});
