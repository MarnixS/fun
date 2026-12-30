'use strict';
const {mergeWom,mergeTemple}=require('../docs/assets/wom-store');
const {buildSummary}=require('../scripts/build_site_summary');
const REPO='https://api.github.com/repos/MarnixS/fun';
const FILES={wom:'docs/data/wom-cache.json',temple:'docs/data/temple-clog.json'};
const PRICE_FILE='docs/data/ge-prices.json',SUMMARY_FILE='docs/data/site-summary.json';

function createStore({token,request=fetch}={}) {
  async function github(path,options={}) {
    const response=await request(REPO+path,{
      ...options,cache:'no-store',signal:AbortSignal.timeout(20000),
      headers:{Accept:'application/vnd.github+json','User-Agent':'United-Gimps-Shared-Data',
        ...(token?{Authorization:`Bearer ${token}`} : {}),...options.headers},
    });
    return response;
  }
  function file(source) {
    if(!Object.hasOwn(FILES,source))throw new Error('Unknown data source');
    return FILES[source];
  }
  async function manifest(source) {
    file(source);
    const response=await github('/git/ref/heads/main');
    if(!response.ok)throw new Error('Could not read the shared baseline');
    const result=await response.json(),revision=result.object?.sha;
    if(!/^[a-f0-9]{40}$/.test(revision))throw new Error('Invalid shared revision');
    return {source,revision};
  }
  async function readPath(path,{missing=false}={}) {
    const response=await github('/contents/'+path+'?ref=main',{headers:{Accept:'application/vnd.github.object+json'}});
    if(response.status===404&&missing)return null;
    if(!response.ok)throw new Error('Could not read saved '+path);
    const metadata=await response.json();let doc;
    if(metadata.encoding==='base64'&&metadata.content)doc=JSON.parse(Buffer.from(metadata.content,'base64').toString('utf8'));
    else {
      if(!/^[a-f0-9]{40}$/.test(metadata.sha))throw new Error('Invalid saved file');
      const raw=await github('/git/blobs/'+metadata.sha,{headers:{Accept:'application/vnd.github.raw+json'}});
      if(!raw.ok)throw new Error('Could not read saved data');
      doc=await raw.json();
    }
    return {sha:metadata.sha,doc};
  }
  async function read(source) {
    const result=await readPath(file(source));
    const doc=result.doc;
    if(!(source==='wom'?doc?.profiles:doc?.players))throw new Error('Invalid saved baseline');
    return result;
  }
  async function writePath(path,doc,sha,message) {
    const response=await github('/contents/'+path,{
      method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({branch:'main',...(sha?{sha}:{}),message,content:Buffer.from(JSON.stringify(doc)+'\n').toString('base64')}),
    });
    if(response.status===409||response.status===422)return null;
    if(!response.ok)throw new Error('Could not save '+path);
    const result=await response.json(),revision=result.commit?.sha;
    if(!/^[a-f0-9]{40}$/.test(revision))throw new Error('Could not confirm the shared revision');
    return revision;
  }
  async function refreshSummary() {
    for(let attempt=0;attempt<4;attempt++){
      const [wom,temple,prices,current]=await Promise.all([read('wom'),read('temple'),readPath(PRICE_FILE),readPath(SUMMARY_FILE,{missing:true})]);
      const summary=buildSummary(wom.doc,temple.doc,prices.doc),next=JSON.stringify(summary),old=current?JSON.stringify(current.doc):'';
      if(next===old)return null;
      const revision=await writePath(SUMMARY_FILE,summary,current?.sha,'Refresh lightweight site summary [skip ci]');
      if(revision)return revision;
    }
    throw new Error('Other updates are changing the lightweight summary');
  }
  async function save(source,candidate) {
    if(!token)throw new Error('Shared data publishing is not configured');
    for(let attempt=0;attempt<4;attempt++) {
      const current=await read(source);
      const doc=(source==='wom'?mergeWom:mergeTemple)(current.doc,candidate);
      // Parallel saves carry a full document, including old cursors for
      // other accounts. Keep the furthest verified endpoint per player.
      if(source==='wom'&&(current.doc.historyThrough||candidate.historyThrough)){
        doc.historyThrough={...current.doc.historyThrough};
        for(const [key,date] of Object.entries(candidate.historyThrough||{})){
          if(Date.parse(date)>(Date.parse(doc.historyThrough[key])||0))doc.historyThrough[key]=date;
        }
      }
      const revision=await writePath(file(source),doc,current.sha,`Save manual ${source.toUpperCase()} baseline [skip ci]`);
      if(!revision)continue;
      let finalRevision=revision;
      try{finalRevision=await refreshSummary()||revision}catch(error){console.warn('Lightweight summary refresh failed after saved '+source+' baseline:',error.message||error)}
      return {source,revision:finalRevision,saved:true,diagnostics:candidate.refreshDiagnostics||{}};
    }
    throw new Error('Other updates are being saved. Your previous shared baseline is safe; try again.');
  }
  return {manifest,read,save,refreshSummary};
}
module.exports={createStore,FILES};
