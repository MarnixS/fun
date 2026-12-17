'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const source=fs.readFileSync('docs/assets/experimental-theme.js','utf8'),nav=fs.readFileSync('docs/assets/v21-nav.js','utf8'),key='ug:experimental:osrs-theme:v1';
function open(saved=null,denied=false){
 const dom=new JSDOM(fs.readFileSync('docs/experimental.html','utf8'),{url:'https://example.com/experimental.html',runScripts:'outside-only'}),w=dom.window;
 w.localStorage.setItem('ug-v25-member-selection','["dikste"]');
 if(saved!==null)w.localStorage.setItem(key,saved?'on':'off');
 if(denied)Object.defineProperty(w,'localStorage',{get(){throw new Error('Blocked storage')}});
 const requests=[];w.fetch=async url=>{requests.push(url)};
 Object.defineProperty(w.document,'readyState',{value:'interactive'});w.matchMedia=()=>({matches:true,addEventListener(){}});w.eval(nav);w.eval(source);
 return {dom,w,d:w.document,requests};
}
(async()=>{
 const fresh=open(),{w,d}=fresh;
 assert.equal(w.UGExperimentalTheme,undefined);assert.equal(d.documentElement.dataset.theme,'osrs');
 assert(d.querySelector('#osrsThemeStyles'));assert(!d.querySelector('#modernThemeStyles'));assert.equal(fresh.requests.length,0,'Old School never requests the Modern portrait source');
 assert.equal(d.querySelector('.group-banner').getAttribute('src'),'img/osrs-theme/united-gimps-cutout-banner.webp');
 assert.equal(d.querySelector('.group-banner').width,2172);assert.equal(d.querySelector('.group-banner').height,724);
 assert(!d.querySelector('[data-theme-choice],.theme-toolbar,[data-osrs-theme-switch],[data-osrs-theme-status]'));
 assert.equal(d.querySelectorAll('.osrs-menu-box').length,4);assert.equal(d.querySelectorAll('[data-osrs-banner]').length,0);assert.equal(d.querySelectorAll('.group-banner[data-osrs-header="cohesive"]').length,1);assert.equal(d.querySelectorAll('[data-osrs-pets]').length,0);assert.equal(d.querySelectorAll('[data-osrs-nav]').length,1);
 assert.equal(d.querySelectorAll('.osrs-menu-link').length,d.querySelectorAll('.nav-inner .nav-link').length);
 assert.deepEqual([...d.querySelectorAll('.osrs-menu-box h2')].map(h=>h.textContent),['Collection Log','Stats','Records','Other']);
 for(const link of d.querySelectorAll('.osrs-menu-link')){
  const icon=link.querySelector('img')?.getAttribute('src');
  assert(icon&&fs.existsSync('docs/'+icon),'Old School icon for '+link.textContent);
 }
 assert(d.querySelector('[data-osrs-nav] a[href="cumulative-xp.html"]'));assert(!d.querySelector('[data-osrs-nav] a[href="nemesis.html"]'));assert(d.querySelector('.experimental-card a[href="nemesis.html"]'));
 assert(!d.querySelector('[data-osrs-nav] a[href="history.html"]'));assert(d.querySelector('.experimental-card a[href="history.html"]'));
 const featurePages=['gim.html','hypothetical.html','rng.html','goals.html','cumulative-xp.html','kc-comparison.html'],featureSources=[];
 for(const page of featurePages){const image=d.querySelector('[data-osrs-nav] a[href="'+page+'"] img');assert(image.classList.contains('osrs-feature-icon'));assert.equal(image.width,24);assert.equal(image.height,24);assert(fs.existsSync('docs/'+image.getAttribute('src')));featureSources.push(image.src)}
 assert.equal(new Set(featureSources).size,6,'distinct feature icons stay intact');
 for(const type of ['ug:navigation-ready','pageshow','ug:page-rendered'])w.dispatchEvent(new w.Event(type));
 assert.equal(d.querySelectorAll('[data-osrs-nav]').length,1);
 fresh.dom.window.close();
 for(const [saved,denied] of [[false,false],[true,false],[false,true]]){
  const page=open(saved,denied);
  if(!denied){
   assert.equal(page.w.localStorage.getItem(key),null);
   assert.equal(page.w.localStorage.getItem('ug-v25-member-selection'),'["dikste"]');
  }
  page.w.dispatchEvent(new page.w.StorageEvent('storage',{key,newValue:'off'}));
  page.w.dispatchEvent(new page.w.Event('pageshow'));
  assert.equal(page.d.documentElement.dataset.theme,'osrs');
  assert.equal(page.d.querySelectorAll('.osrs-menu-box').length,4);
  assert(!page.d.querySelector('#modernThemeStyles,#osrsThemeSwitch'));
  assert.deepEqual(page.requests,[]);
  page.dom.window.close();
 }
 for(const file of ['../index.html',...fs.readdirSync('docs').filter(f=>f.endsWith('.html'))]){
  const text=fs.readFileSync('docs/'+file,'utf8');if(!text.includes('assets/v21-nav.js'))continue;
  const page=new JSDOM(text).window.document;assert.equal(page.documentElement.dataset.theme,'osrs',file+': Old School before scripts');
  const tile=page.querySelector('.osrs-page-frame pattern#stone-tile');
  assert(tile&&tile.querySelector('image'),file+': shared stone pattern');
  const textures=new Set([...tile.querySelectorAll('image')].map(image=>image.getAttribute('href')));
  assert.deepEqual([...textures],['img/osrs-theme/stone-backdrop-hires.webp'],file+': reuse one stone asset');
  const style=page.querySelector('head #osrsThemeStyles');assert(style&&style.rel==='stylesheet'&&!style.media&&!style.disabled,file+': parser-discovered render-blocking theme CSS');
  assert(text.indexOf('id="osrsThemeStyles"')<text.indexOf('src="assets/experimental-theme.js'),file+': CSS precedes theme bootstrap');assert(!page.querySelector('[href*="modern-theme.css"]'),file+': no Modern stylesheet');
  assert(!page.querySelector('#osrsThemeSwitch,.theme-toolbar,[data-modern-src],[data-theme-choice],[href*="theme-toggle.css"]'),file+': only Old School');assert.equal(page.querySelectorAll('.osrs-page-frame[aria-hidden="true"]').length,1,file+': one decorative page frame');assert.equal(page.querySelector('.group-banner').getAttribute('src'),'img/osrs-theme/united-gimps-cutout-banner.webp',file+': transparent banner before scripts');assert.equal(page.querySelectorAll('.banner-member-toggles').length,0);assert(!page.querySelector('a [data-banner-player]'),file+': the logo link is separate from the member buttons');page.defaultView.close();
 }
 const css=fs.readFileSync('docs/assets/osrs-theme.css','utf8'),assets=JSON.parse(fs.readFileSync('docs/img/osrs-theme/sources.json'));
 for(const asset of assets.assets)assert(fs.existsSync('docs/img/osrs-theme/'+asset.file),asset.file);
 for(const match of css.matchAll(/url\('([^']+)'\)/g))assert(fs.existsSync('docs/assets/'+match[1]),match[1]);
 console.log('Old School first paint, retired preferences, original navigation, stone frame and banner assets passed.');
})().catch(error=>{console.error(error);process.exit(1)});
