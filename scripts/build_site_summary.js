'use strict';
const fs=require('node:fs'),path=require('node:path');

// Only Overview consumes saved period gains. Detailed graphs and records
// read the original history, including ranks, boss gains and efficiency.
function skillGains(periods){
  const result={};
  for(const [period,players] of Object.entries(periods||{})){
    result[period]={};
    for(const [key,row] of Object.entries(players||{})){
      if(!row?.data)continue;
      const skills={};
      for(const [name,skill] of Object.entries(row.data.skills||{})){
        skills[name]={experience:{gained:skill?.experience?.gained},level:{gained:skill?.level?.gained}};
      }
      result[period][key]={startsAt:row.startsAt,endsAt:row.endsAt,data:{skills}};
    }
  }
  return result;
}

// RNG needs the two Chambers counters at the loot rework, not every stat
// on every date. Keep the first observation of each change so the luck
// model remains the sole owner of the cutoff date and its handling of gaps.
function chambersHistory(rows){
  const last={},changes=[];
  for(const row of rows){
    const bosses={};
    for(const name of ['chambers_of_xeric','chambers_of_xeric_challenge_mode']){
      const kills=row.data?.bosses?.[name]?.kills;
      if(!Number.isFinite(kills)||kills<0||kills===last[name])continue;
      last[name]=kills;
      bosses[name]={kills};
    }
    if(Object.keys(bosses).length)changes.push({createdAt:row.createdAt,data:{bosses}});
  }
  return changes;
}

function buildSummary(wom,temple,prices){
  const PLAYERS=[
    {key:'dikste',name:'Dikste',color:'#a99bb8'},
    {key:'big dog aura',name:'Big Dog Aura',color:'#e6ad43'},
    {key:'lijpste',name:'Lijpste',color:'#d94ff0'},
    {key:'poep aura',name:'Poep Aura',color:'#d77878'},
    {key:'lompste',name:'Lompste',color:'#f0eee8'}
  ], KEYS=PLAYERS.map(p=>p.key), DAY=86400000;
  const millis=value=>{const n=Number(value);return Number.isFinite(n)&&n>0?(n<1e12?n*1000:n):(Date.parse(value)||0)};
  const latestSnapshot=profile=>profile?.latestSnapshot||profile?.latest_snapshot||null;
  function snapshots(key){
    const map=new Map();
    for(const row of wom?.snapshots?.[key]||wom?.history?.[key]||[])if(row?.createdAt&&row?.data)map.set(String(row.createdAt),row);
    const latest=latestSnapshot(wom?.profiles?.[key]);if(latest?.createdAt&&latest?.data)map.set(String(latest.createdAt),latest);
    return [...map.values()].sort((a,b)=>millis(a.createdAt)-millis(b.createdAt));
  }
  function nearestBefore(rows,target){let best=null;for(const row of rows){if(millis(row.createdAt)<=target)best=row;else break}return best||rows[0]||null}
  const profiles={},liteSnapshots={},coxHistory={},historicalSources=[];
  for(const key of KEYS)for(const row of wom?.snapshots?.[key]||[])if(row?.provenance?.kind==='historical-screenshot'&&row?.createdAt)historicalSources.push({key,createdAt:row.createdAt,data:{skills:{overall:{level:Number(row.data?.skills?.overall?.level)||0}}},provenance:row.provenance});
  historicalSources.sort((a,b)=>millis(a.createdAt)-millis(b.createdAt));
  for(const key of KEYS){
    const profile=wom?.profiles?.[key]||{},latest=latestSnapshot(profile),rows=snapshots(key),keep=new Map();
    if(rows[0])keep.set(String(rows[0].createdAt),rows[0]);
    coxHistory[key]=chambersHistory(rows);
    const end=rows.at(-1),endMs=millis(end?.createdAt);
    for(const days of [7,30,90,180,365]){const row=nearestBefore(rows,endMs-days*DAY);if(row)keep.set(String(row.createdAt),row)}
    profiles[key]={latestSnapshot:latest};
    // Every consumer adds the latest snapshot from profiles. Other
    // anchors only supply skills for recent gains and level comparisons.
    keep.delete(String(latest?.createdAt));
    liteSnapshots[key]=[...keep.values()].sort((a,b)=>millis(a.createdAt)-millis(b.createdAt))
      .map(({id,createdAt,provenance,data})=>({id,createdAt,...(provenance?{provenance}:{}),data:{skills:data.skills||{}}}));
  }
  function validLog(log){const d=log?.data??log;return !!(log&&!log.error&&!log.errors&&d?.items&&typeof d.items==='object')}
  function logItems(log){
    const found=new Map();if(!validLog(log))return found;const d=log.data??log;
    function walk(node){
      if(Array.isArray(node)){node.forEach(walk);return}
      if(!node||typeof node!=='object')return;
      const id=Number(node.id??node.item_id);
      if(Number.isInteger(id)&&id>0){
        const count=Math.max(0,Number(node.count??node.quantity??0)||0),old=found.get(id);
        if(!old||count>old.count)found.set(id,{id,count,name:String(node.name??node.item_name??old?.name??'').trim()});
        return;
      }
      Object.values(node).forEach(walk);
    }
    walk(d.items);return found;
  }
  const itemMaps={},litePlayers={},synced=[];
  for(const p of PLAYERS){
    const log=temple?.players?.[p.key],d=log?.data??log;
    if(!validLog(log))continue;
    synced.push(p.key);const map=logItems(log);itemMaps[p.key]=map;
    litePlayers[p.key]={data:{
      items:[...map.values()].filter(x=>x.count>0).map(({id,count})=>({id,count})),
      total_collections_available:Number(d?.total_collections_available)||0,
      total_collections_finished:Number(d?.total_collections_finished)||0,
      last_checked:d?.last_checked??null,last_changed:d?.last_changed??null
    }};
  }
  const obtained=new Set();for(const map of Object.values(itemMaps))for(const item of map.values())if(item.count>0)obtained.add(item.id);
  let catalogCount=0;const rawCatalog=temple?.catalog?.items??temple?.catalog??{};
  if(Array.isArray(rawCatalog))catalogCount=new Set(rawCatalog.map(x=>Number(x?.id??x?.item_id??x)).filter(x=>Number.isInteger(x)&&x>0)).size;
  else if(rawCatalog&&typeof rawCatalog==='object')catalogCount=new Set(Object.entries(rawCatalog).map(([k,v])=>Number(v?.id??v?.item_id??k)).filter(x=>Number.isInteger(x)&&x>0)).size;
  const known=Math.max(catalogCount,...Object.values(temple?.players||{}).map(log=>Number((log?.data??log)?.total_collections_available)||0),0);
  const tabs=['bosses','raids','clues','minigames','other'],categories=[],catSource=temple?.categories?.data??temple?.categories??{};
  for(const tab of tabs)for(const [key,values] of Object.entries(catSource?.[tab]??{})){
    if(!Array.isArray(values))continue;
    const ids=[...new Set(values.map(v=>Number(v?.id??v?.item_id??v)).filter(id=>Number.isInteger(id)&&id>0))];
    categories.push({tab,key,ids});
  }
  const completed=categories.filter(c=>c.ids.length&&c.ids.every(id=>obtained.has(id))).length;
  const priceData=prices?.data&&typeof prices.data==='object'?prices.data:{};
  const basePrice=id=>{const p=priceData[String(id)]??priceData[id];if(!p)return 0;const h=Number(p.high),l=Number(p.low);return h>0&&l>0?(h+l)/2:h>0?h:l>0?l:0};
  function price(id){
    id=Number(id);const ge=basePrice;
    if(id===33634)return Math.max(0,ge(33639)-ge(19547));
    if([13274,13275,13276].includes(id))return ge(13263)/3;
    if(id===29799)return Math.max(0,ge(29801)-ge(19553));
    if([29790,29792,29794].includes(id))return ge(29796)/3;
    if([28319,28321,28323,28325].includes(id))return ge(28338)/4;
    if(id===28279)return Math.max(0,ge(28316)-ge(28301)-500*ge(565)-3*ge(28276));
    if(id===28281)return Math.max(0,ge(28313)-ge(28304)-500*ge(565)-3*ge(28276));
    if(id===28283)return Math.max(0,ge(28310)-ge(28298)-500*ge(565)-3*ge(28276));
    if(id===28285)return Math.max(0,ge(28307)-ge(28295)-500*ge(565)-3*ge(28276));
    return ge(id);
  }
  const byPlayer=PLAYERS.map(p=>({key:p.key,value:[...(itemMaps[p.key]?.values?.()||[])].reduce((n,item)=>n+price(item.id)*item.count,0)}));
  const collectionValue={total:byPlayer.reduce((n,x)=>n+x.value,0),byPlayer};
  function latestLevel(){
    const events=[];
    for(const p of PLAYERS){
      const knownSkills=new Map();
      for(const row of snapshots(p.key)){
        for(const [skill,value] of Object.entries(row.data?.skills||{})){
          const after=Number(value?.level);
          if(skill==='overall'||value?.assumed||value?.levelRange&&value.levelRange.min!==value.levelRange.max||!Number.isInteger(after)||after<1||after>126)continue;
          const beforeRow=knownSkills.get(skill);knownSkills.set(skill,row);if(!beforeRow)continue;
          const before=Number(beforeRow.data?.skills?.[skill]?.level);if(!Number.isInteger(before)||after<=before)continue;
          const end=millis(row.createdAt)+(row.provenance?.datePrecision==='day'?DAY-1:0);
          for(let level=before+1;level<=after;level++)events.push({key:p.key,player:p.name,date:end,metric:skill,level});
        }
      }
    }
    events.sort((a,b)=>b.date-a.date||b.level-a.level||a.player.localeCompare(b.player));return events[0]||null;
  }
  const playerKey=name=>PLAYERS.find(p=>p.name.toLowerCase()===String(name||'').trim().toLowerCase())?.key||'';
  const recent=(Array.isArray(temple?.recent)?temple.recent:[]).map(row=>{
    const id=Number(row?.id??row?.item_id),name=String(row?.name??row?.item_name??'').trim(),player=String(row?.player_name_with_capitalization??row?.player??'').trim();
    const date=millis(row?.date_unix??row?.date),previous=Number(row?.previous_count??row?.previousCount),current=Number(row?.current_count??row?.currentCount);
    const repeat=Boolean(row?.repeat_drop??row?.repeatDrop)||(Number.isFinite(previous)&&previous>0),newPlayerUnlock=!repeat,broadcast=price(id)>500000;
    return{id,name,player,key:playerKey(player),date,repeatDrop:repeat,newPlayerUnlock,broadcast,currentCount:Number.isFinite(current)?current:null,value:price(id)};
  }).filter(x=>x.id>0&&x.name&&x.key&&x.date>0&&(x.newPlayerUnlock||x.broadcast)).sort((a,b)=>b.date-a.date||a.key.localeCompare(b.key));
  const latestItem=recent[0]||null;
  const totals=PLAYERS.map(p=>latestSnapshot(wom?.profiles?.[p.key])?.data?.skills?.overall||{});
  const totalXp=totals.reduce((n,x)=>n+(Number(x.experience)||0),0),totalLevel=totals.reduce((n,x)=>n+(Number(x.level)||0),0);
  const weekRows=PLAYERS.map(p=>{const node=wom?.gains?.week?.[p.key],xp=Number(node?.data?.skills?.overall?.experience?.gained);return{key:p.key,xp:Number.isFinite(xp)?xp:null,start:node?.startsAt??node?.start??null,end:node?.endsAt??node?.end??null}}).filter(x=>x.xp!==null&&x.xp>=0);
  const best=weekRows.length?Math.max(...weekRows.map(x=>x.xp)):null,winners=best===null?[]:weekRows.filter(x=>x.xp===best);
  let sourceLatestAt=0;const priceFetched=Number(prices?.fetchedAt)||0;
  for(const item of Object.values(priceData))for(const side of ['high','low']){const t=Number(item?.[side+'Time']);if(Number(item?.[side])>0&&Number.isFinite(t)&&t>0&&t<=priceFetched/1000)sourceLatestAt=Math.max(sourceLatestAt,t*1000)}
  const generatedAt=Math.max(Number(wom?.fetchedAt)||0,Number(temple?.fetchedAt)||0,Number(prices?.fetchedAt)||0);
  return{
    version:2,generatedAt,
    wom:{source:wom?.source||'Wise Old Man',fetchedAt:Number(wom?.fetchedAt)||0,sourceLatestAt:Number(wom?.sourceLatestAt)||0,profiles,gains:skillGains(wom?.gains),snapshots:liteSnapshots,coxHistory,historicalSources},
    temple:{source:temple?.source||'Collection Log via TempleOSRS',fetchedAt:Number(temple?.fetchedAt)||0,catalogSyncedAt:Number(temple?.catalogSyncedAt)||0,players:litePlayers,catalog:temple?.catalog||{},membersWithClog:synced.length,groupSize:5},
    mast:{
      groupLog:{got:obtained.size,known,completed,totalCategories:categories.length,synced:synced.length,unsynced:PLAYERS.filter(p=>!synced.includes(p.key)).map(p=>p.name)},
      totalXp,totalLevel,latestItem,latestLevel:latestLevel(),
      weekly:{best,winners},
      collectionValue,
      ge:{checkedAt:priceFetched,sourceLatestAt}
    }
  };
}
if(require.main===module){
 const root=path.resolve(__dirname,'..'),data=path.join(root,'docs','data'),out=path.join(data,'site-summary.json');
 const read=name=>JSON.parse(fs.readFileSync(path.join(data,name),'utf8'));
 const summary=buildSummary(read('wom-cache.json'),read('temple-clog.json'),read('ge-prices.json')),text=JSON.stringify(summary)+'\n';
 if(process.argv.includes('--check')){if(!fs.existsSync(out)||fs.readFileSync(out,'utf8')!==text){console.error('Run node scripts/build_site_summary.js');process.exit(1)}console.log('Lightweight site summary is current:',Buffer.byteLength(text),'bytes');}
 else{fs.writeFileSync(out,text);console.log('Saved lightweight site summary:',Buffer.byteLength(text),'bytes');}
}
module.exports={buildSummary};
