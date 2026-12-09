'use strict';
// Import from YouTube: analyse a link, review or auto-fill tags, download into the Jellyfin
// library folder, then ask Jellyfin to scan. The heavy lifting happens in the local Saga server.
const SAGA_TOKEN=document.querySelector('meta[name="saga-token"]')?.content||'';
const SAGA_DESKTOP=document.querySelector('meta[name="saga-desktop"]')?.content==='1';
const importState={status:null,statusError:'',url:'',analysis:null,items:[],busy:'',message:'',jobs:[],seen:new Map(),scanPending:new Set(),scanMessage:'',timer:0,settingsOpen:false};
const importFields=[['title','Title'],['artist','Artist'],['album','Album'],['albumArtist','Album artist'],['year','Year'],['genre','Genre'],['track','Track #']];
const importActive=job=>['queued','downloading','converting','tagging'].includes(job.status);

async function sagaApi(path,body){
  if(!SAGA_TOKEN)throw Error('The importer needs the Saga desktop app (or start.py).');
  const response=await fetch(path,{method:body===undefined?'GET':'POST',headers:{'X-Saga-Token':SAGA_TOKEN,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(120000)});
  let data=null;try{data=await response.json()}catch{}
  if(!response.ok)throw Error(data?.error||`Saga returned ${response.status}.`);
  return data;
}

async function loadImportStatus(){
  try{importState.status=await sagaApi('/api/status');importState.statusError=''}
  catch(e){importState.status={};importState.statusError=e.message}
  if(view==='import')renderImport();
}

function renderImport(){
  $('#crumb').textContent='Import from YouTube';
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view==='import'));
  if(importState.status===null){if(SAGA_TOKEN)loadImportStatus();else{importState.status={};importState.statusError='The importer needs the Saga desktop app (or start.py).'}}
  const status=importState.status||{},config=status.config||{},ready=!importState.statusError&&status.ytdlp;
  $('#main').innerHTML=`<section class="release-hero collection-hero"><span class="release-type">YOUR COLLECTION</span><h1>Import from YouTube</h1><p>Turn a video or playlist into properly tagged songs in your Jellyfin library.</p><div class="release-meta">${config.music_dir?`<span>Library folder: ${esc(config.music_dir)}</span>`:''}${status.ytdlp?`<span>· yt-dlp ${esc(status.ytdlp)}</span>`:''}${status.ytdlp&&!status.ffmpeg?'<span>· ffmpeg missing</span>':''}</div></section><div class="release-content import-content">${importState.statusError?`<p class="error" role="alert">${esc(importState.statusError)}</p>`:''}${ready?importForm():(importState.statusError?'':'<p role="status">Checking the importer…</p>')}<div id="importSettings">${importSettings(config,status)}</div><div id="importResults">${importResults()}</div><div id="importJobs">${importJobs()}</div></div>`;
  ensureImportPolling();
}

function importForm(){
  return `<form id="importForm" class="import-form"><label class="visually-hidden" for="importUrl">YouTube link</label><input id="importUrl" type="url" required placeholder="Paste a YouTube video or playlist link" value="${esc(importState.url)}" autocomplete="off"><button class="primary" ${importState.busy==='analyze'?'disabled':''}>${importState.busy==='analyze'?'Analyzing…':'Analyze'}</button></form><p id="importMessage" class="import-message" role="status">${esc(importState.message||'Paste a link, review the details, then download. Metadata is filled in automatically and stays editable.')}</p>`;
}

function importSettings(config,status){
  if(!config.audio_format)return '';
  const option=(value,label,current)=>`<option value="${value}" ${String(current)===value?'selected':''}>${label}</option>`;
  return `<details class="import-settings" ${importState.settingsOpen?'open':''}><summary>Download settings</summary><div class="import-settings-grid"><label class="wide">Library folder<span class="import-folder"><input id="impFolder" value="${esc(config.music_dir)}" spellcheck="false"><button type="button" class="chip" id="impBrowse" ${SAGA_DESKTOP?'':'hidden'}>Browse…</button><button type="button" class="chip" id="impSaveFolder">Save</button><button type="button" class="chip" id="impOpenFolder">Open</button></span></label><label>Format<select id="impFormat">${option('mp3','MP3',config.audio_format)}${option('m4a','M4A (AAC)',config.audio_format)}${option('opus','Opus',config.audio_format)}${option('flac','FLAC (lossless)',config.audio_format)}</select></label><label>Quality<select id="impQuality" ${config.audio_format==='flac'?'disabled':''}>${['128','192','256','320'].map(q=>option(q,q+' kbps',config.audio_quality)).join('')}</select></label><label class="check"><input type="checkbox" id="impLookup" ${config.auto_lookup?'checked':''}> Fill missing album, year and genre from the online catalogue</label><label class="check"><input type="checkbox" id="impCover" ${config.embed_cover?'checked':''}> Embed cover art</label></div><p class="import-help">Point this folder at the music library that Jellyfin scans. If Jellyfin runs on another computer, choose a shared or mapped folder it can read. After downloads finish Saga asks Jellyfin to rescan; this needs an administrator account, otherwise Jellyfin picks the files up on its next scheduled scan.</p><div class="import-settings-actions"><button type="button" class="chip" id="impUpdate">Update yt-dlp</button><span id="impUpdateStatus" role="status"></span></div></details>`;
}

function importResults(){
  const a=importState.analysis;if(!a)return '';
  const selected=importState.items.filter(i=>i.selected).length;
  return `<div class="sectionhead"><h2>${esc(a.title||'Results')}${a.isPlaylist?' · playlist':''}</h2><span class="import-count">${importState.items.length} found</span></div><div class="import-bulk"><label>Artist for all<input id="bulkArtist" placeholder="Keep as detected"></label><label>Album for all<input id="bulkAlbum" placeholder="Keep as detected"></label><button class="chip" id="bulkApply">Apply</button>${a.isPlaylist?'<button class="chip" id="bulkNumber">Number tracks</button>':''}<button class="chip" id="bulkToggle">${selected===importState.items.length?'Select none':'Select all'}</button></div><div class="import-list">${importState.items.map(importItem).join('')}</div><div class="import-actions"><button class="primary" id="importStart" ${selected&&!importState.busy?'':'disabled'}>↧ &nbsp; Download ${selected} song${selected===1?'':'s'}</button></div>`;
}

function importItem(item,i){
  const m=item.meta;
  return `<article class="import-item ${item.selected?'':'off'}"><label class="import-pick" title="Include this song"><input type="checkbox" data-imp-check="${i}" ${item.selected?'checked':''} aria-label="Include ${esc(item.title)}"></label><div class="import-thumb">${item.thumbnail?`<img loading="lazy" src="${esc(item.thumbnail)}" alt="">`:''}</div><div class="import-body"><div class="import-source"><b>${esc(item.title)}</b><small>${esc(item.uploader||'')}${item.duration?' · '+time(item.duration):''}</small></div><div class="import-grid">${importFields.map(([key,label])=>`<label class="${key==='title'?'wide':''}">${label}<input data-imp="${i}:${key}" value="${esc(m[key]||'')}" ${key==='year'||key==='track'?'inputmode="numeric"':''}></label>`).join('')}</div><div class="import-item-actions"><button class="chip" data-imp-find="${i}">Find online…</button><small>${item.coverUrl?'Cover: online match':'Cover: video thumbnail unless an online match is used'}</small></div></div></article>`;
}

function importJobs(){
  const jobs=importState.jobs;
  if(!jobs.length&&!importState.scanMessage)return '';
  const label={queued:'Waiting',downloading:'Downloading',converting:'Converting',tagging:'Tagging',done:'Added',error:'Failed',cancelled:'Cancelled'};
  return `<div class="sectionhead"><h2>Downloads</h2>${jobs.some(j=>!importActive(j))?'<button id="jobsClear">Clear finished ↗</button>':''}</div>${importState.scanMessage?`<p class="import-message" role="status">${esc(importState.scanMessage)}</p>`:''}<div class="import-jobs">${jobs.slice().reverse().map(j=>`<article class="import-job ${j.status}"><div><b>${esc(j.title)}</b><small>${esc(j.artist||'')}${j.error?' · '+esc(j.error):''}</small><div class="import-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(j.progress*100)}"><span style="width:${Math.round(j.progress*100)}%"></span></div></div><span class="import-badge ${j.status}">${label[j.status]||j.status}</span>${importActive(j)?`<button class="chip" data-job-cancel="${esc(j.id)}">Cancel</button>`:''}</article>`).join('')}</div>`;
}

const refreshImportPart=(id,html)=>{if(view==='import'){const el=$('#'+id);if(el)el.innerHTML=html}};
function setImportMessage(text){importState.message=text;const el=$('#importMessage');if(el)el.textContent=text}

async function analyzeImport(){
  const url=importState.url.trim();if(!url||importState.busy)return;
  importState.busy='analyze';importState.analysis=null;importState.items=[];setImportMessage('Reading the link…');renderImport();
  try{
    const result=await sagaApi('/api/yt/info',{url});
    importState.analysis=result;importState.items=result.items.map(item=>({...item,meta:{...item.meta},selected:true,coverUrl:''}));
    importState.message=result.items.length?`Found ${result.items.length} item${result.items.length===1?'':'s'}. Review the details, then download.`:'No songs found at this link.';
  }catch(e){importState.message=e.message}
  importState.busy='';if(view==='import')renderImport();
}

async function startImportDownload(){
  const items=importState.items.filter(i=>i.selected);if(!items.length||importState.busy)return;
  importState.busy='download';refreshImportPart('importResults',importResults());
  try{
    const result=await sagaApi('/api/yt/download',{items:items.map(i=>({url:i.url,title:i.title,meta:i.meta,coverUrl:i.coverUrl,lookup:true}))});
    importState.jobs=[...importState.jobs,...result.jobs];importState.message=`Started ${result.jobs.length} download${result.jobs.length===1?'':'s'}.`;
    importState.analysis=null;importState.items=[];
  }catch(e){importState.message=e.message;toast(e.message)}
  importState.busy='';if(view==='import')renderImport();pollImportJobs();
}

function ensureImportPolling(){if(!importState.timer)importState.timer=setInterval(pollImportJobs,1200);pollImportJobs()}
async function pollImportJobs(){
  if(!SAGA_TOKEN)return;
  try{
    const {jobs}=await sagaApi('/api/jobs');
    for(const job of jobs){if(job.status==='done'&&importState.seen.get(job.id)!=='done')importState.scanPending.add(job.id);importState.seen.set(job.id,job.status)}
    importState.jobs=jobs;refreshImportPart('importJobs',importJobs());
    if(!jobs.some(importActive)){
      if(view!=='import'){clearInterval(importState.timer);importState.timer=0}
      if(importState.scanPending.size&&!importState.scanning)scanAfterImport();
    }
  }catch{/* the server is busy or restarting; the next tick retries */}
}

async function scanAfterImport(){
  const count=importState.scanPending.size;importState.scanPending.clear();importState.scanning=true;
  const noun=`${count} song${count===1?'':'s'}`;
  try{
    if(!auth){importState.scanMessage=`${noun} saved to your library folder. Connect Jellyfin to scan it.`;return}
    importState.scanMessage=`${noun} saved. Asking Jellyfin to scan…`;refreshImportPart('importJobs',importJobs());
    try{await api('/Library/Refresh',{method:'POST'})}
    catch(e){importState.scanMessage=e.status===401||e.status===403?`${noun} saved. This Jellyfin account cannot start a scan (administrator needed); Jellyfin will find the files on its next scheduled scan.`:`${noun} saved, but the scan request failed: ${e.message}`;return}
    importState.scanMessage=`${noun} saved. Jellyfin is scanning; your library refreshes shortly.`;refreshImportPart('importJobs',importJobs());
    await new Promise(r=>setTimeout(r,9000));
    await loadLibrary();importState.scanMessage=`${noun} added. Jellyfin has refreshed your library.`;toast('Imported songs are in your library.');
  }catch(e){importState.scanMessage=`${noun} saved. Library refresh failed: ${e.message}`}
  finally{importState.scanning=false;refreshImportPart('importJobs',importJobs())}
}

async function saveImportConfig(changes,quiet){
  try{const config=await sagaApi('/api/config',changes);importState.status={...importState.status,config};if(!quiet)toast('Settings saved.');refreshImportPart('importSettings',importSettings(config,importState.status))}
  catch(e){toast(e.message)}
}

async function findOnline(index){
  const item=importState.items[index];if(!item)return;
  const query=`${item.meta.artist} ${item.meta.title}`.trim();
  modal(`<h2>Find online</h2><p>Pick the matching release to fill album, year, genre and cover.</p><form id="findForm" class="import-find"><input name="q" value="${esc(query)}" aria-label="Search the catalogue"><button class="primary">Search</button></form><div id="findResults" role="status">Searching…</div>`);
  const run=async text=>{
    const box=$('#findResults');box.textContent='Searching…';
    try{
      const {results}=await sagaApi('/api/meta/search',{query:text});
      box.innerHTML=results.length?results.map((r,n)=>`<button type="button" class="import-match" data-find-pick="${n}">${r.cover?`<img src="${esc(r.cover)}" alt="" width="46" height="46">`:'<span class="import-match-blank"></span>'}<span><b>${esc(r.title)}</b><small>${esc(r.artist)} · ${esc(r.album)}${r.year?' · '+esc(r.year):''}${r.genre?' · '+esc(r.genre):''}</small></span></button>`).join(''):'No matches. Try fewer words.';
      box.onclick=e=>{const b=e.target.closest('[data-find-pick]');if(!b)return;const r=results[+b.dataset.findPick];Object.assign(item.meta,{title:r.title||item.meta.title,artist:r.artist||item.meta.artist,album:r.album,albumArtist:r.albumArtist,year:r.year,genre:r.genre,track:r.track});item.coverUrl=r.cover||'';dialog.close();refreshImportPart('importResults',importResults())};
    }catch(e){box.textContent=e.message}
  };
  $('#findForm').onsubmit=e=>{e.preventDefault();run(e.target.q.value)};run(query);
}

document.addEventListener('submit',e=>{if(e.target.id==='importForm'){e.preventDefault();analyzeImport()}});
document.addEventListener('input',e=>{
  const t=e.target;if(view!=='import')return;
  if(t.id==='importUrl')importState.url=t.value;
  if(t.dataset?.imp){const [i,key]=t.dataset.imp.split(':'),item=importState.items[+i];if(item)item.meta[key]=t.value}
});
document.addEventListener('change',e=>{
  const t=e.target;if(view!=='import')return;
  if(t.dataset?.impCheck!==undefined){importState.items[+t.dataset.impCheck].selected=t.checked;refreshImportPart('importResults',importResults())}
  if(t.id==='impFormat')saveImportConfig({audio_format:t.value},true);
  if(t.id==='impQuality')saveImportConfig({audio_quality:t.value},true);
  if(t.id==='impLookup')saveImportConfig({auto_lookup:t.checked},true);
  if(t.id==='impCover')saveImportConfig({embed_cover:t.checked},true);
});
document.addEventListener('toggle',e=>{if(e.target.classList?.contains('import-settings'))importState.settingsOpen=e.target.open},true);
document.addEventListener('click',async e=>{
  if(view!=='import')return;
  const t=e.target.closest('button');if(!t)return;
  if(t.id==='importStart')startImportDownload();
  else if(t.dataset.impFind!==undefined)findOnline(+t.dataset.impFind);
  else if(t.id==='bulkApply'){const artist=$('#bulkArtist').value.trim(),album=$('#bulkAlbum').value.trim();for(const item of importState.items)if(item.selected){if(artist)item.meta.artist=artist;if(album)item.meta.album=album}refreshImportPart('importResults',importResults())}
  else if(t.id==='bulkNumber'){importState.items.forEach((item,i)=>{if(item.selected)item.meta.track=String(i+1)});refreshImportPart('importResults',importResults())}
  else if(t.id==='bulkToggle'){const all=importState.items.every(i=>i.selected);importState.items.forEach(i=>i.selected=!all);refreshImportPart('importResults',importResults())}
  else if(t.id==='impSaveFolder')saveImportConfig({music_dir:$('#impFolder').value});
  else if(t.id==='impBrowse'){try{const folder=await window.pywebview?.api?.pick_folder?.();if(folder)saveImportConfig({music_dir:folder})}catch(err){toast('Could not open the folder picker.')}}
  else if(t.id==='impOpenFolder'){try{await sagaApi('/api/system/open-folder',{})}catch(err){toast(err.message)}}
  else if(t.id==='impUpdate'){t.disabled=true;$('#impUpdateStatus').textContent='Downloading the latest yt-dlp…';try{const r=await sagaApi('/api/ytdlp/update',{});$('#impUpdateStatus').textContent=r.message}catch(err){$('#impUpdateStatus').textContent=err.message}t.disabled=false}
  else if(t.id==='jobsClear'){try{await sagaApi('/api/jobs/clear',{});importState.jobs=importState.jobs.filter(importActive);importState.scanMessage='';refreshImportPart('importJobs',importJobs())}catch(err){toast(err.message)}}
  else if(t.dataset.jobCancel){try{await sagaApi('/api/jobs/cancel',{id:t.dataset.jobCancel});pollImportJobs()}catch(err){toast(err.message)}}
});
