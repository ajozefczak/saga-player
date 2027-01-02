'use strict';
let searchFilters={type:'all',genre:'',year:'',sort:'relevance'},searchLimits={},searchSignature='',selectedMix='repeat',journalMonth='';
let searchArtistCache=null;
function searchArtists(){
  if(searchArtistCache?.songs===songs&&searchArtistCache?.albums===albums&&searchArtistCache.songCount===songs.length&&searchArtistCache.albumCount===albums.length)return searchArtistCache.items;
  const items=artistIndex().map(a=>({...a,related:[]})),byId=new Map(),byName=new Map();
  for(const a of items){if(a.Id)byId.set(a.Id,a);if(!byName.has(a.Name))byName.set(a.Name,[]);byName.get(a.Name).push(a)}
  for(const item of [...songs,...albums]){const matches=new Set();for(const a of [...(item.ArtistItems||[]),...(item.AlbumArtists||[])]){if(byId.has(a.Id))matches.add(byId.get(a.Id));for(const artist of byName.get(a.Name)||[])matches.add(artist)}for(const name of [...(item.Artists||[]),item.AlbumArtist])for(const artist of byName.get(name)||[])matches.add(artist);for(const a of matches)a.related.push(item)}
  for(const a of items)a.ProductionYear=Math.max(0,...a.related.map(i=>i.ProductionYear||(i.PremiereDate?new Date(i.PremiereDate).getUTCFullYear():0)).filter(Number.isFinite));
  searchArtistCache={songs,albums,items,songCount:songs.length,albumCount:albums.length};return items;
}
const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function discoveryNav(label,key){$('#crumb').textContent=label;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===key))}
function librarySearch(query,filters=searchFilters){
  const albumMap=new Map(albums.map(a=>[a.Id,a]));
  const info=item=>{const parent=albumMap.get(item.AlbumId);return {genres:item.Genres?.length?item.Genres:parent?.Genres||[],year:item.ProductionYear||parent?.ProductionYear||(item.PremiereDate?new Date(item.PremiereDate).getUTCFullYear():null)}};
  const terms=fold(query).trim().split(/\s+/).filter(Boolean);
  const matchText=item=>{const text=fold([item.Name,item.Album,item.AlbumArtist,...(item.Artists||[]),...(item.Genres||[]),item.Type==='Playlist'?item.Overview:''].join(' '));return terms.every(t=>text.includes(t))};
  const matchFilter=item=>{const m=info(item);return (!filters.genre||m.genres.some(g=>fold(g)===fold(filters.genre)))&&(!filters.year||String(m.year)===filters.year)};
  const candidates=searchArtists();
  const result={songs:songs.filter(i=>matchText(i)&&matchFilter(i)),albums:albums.filter(i=>matchText(i)&&matchFilter(i)),artists:candidates.filter(a=>terms.every(t=>fold(a.Name).includes(t))&&(!filters.genre&&!filters.year||a.related.some(matchFilter))),playlists:playlists.filter(i=>matchText({...i,Type:'Playlist'})&&matchFilter(i))};
  const hits=SagaLyrics.search(query);result.lyrics=songs.filter(i=>hits.has(i.Id)&&matchFilter(i));
  const score=i=>fold(i.Name)===fold(query)?0:fold(i.Name).startsWith(fold(query))?1:2;
  for(const [key,list] of Object.entries(result))list.sort((a,b)=>filters.sort==='year'?((info(b).year||0)-(info(a).year||0)||a.Name.localeCompare(b.Name)):filters.sort==='name'?a.Name.localeCompare(b.Name):(key==='lyrics'?SagaLyrics.rank(a)-SagaLyrics.rank(b):score(a)-score(b))||a.Name.localeCompare(b.Name));
  return result;
}
function renderAdvancedSearch(){
  discoveryNav('Advanced search','search');const query=$('#search').value.trim();
  const signature=JSON.stringify([query,searchFilters]);if(signature!==searchSignature){searchSignature=signature;searchLimits={}}
  const result=librarySearch(query),genres=[...new Set([...songs,...albums,...playlists].flatMap(i=>i.Genres||[]))].sort(),years=[...new Set([...songs,...albums,...playlists].map(i=>i.ProductionYear||(i.PremiereDate?new Date(i.PremiereDate).getUTCFullYear():null)).filter(Boolean))].sort((a,b)=>b-a);
  const option=(value,label,selected)=>`<option value="${esc(value)}" ${String(value)===selected?'selected':''}>${esc(label)}</option>`;
  if(Saga26.grouped())for(const key of ['songs','lyrics'])result[key]=Saga26.collapse(result[key],false);
  const total=Object.entries(result).filter(([k])=>searchFilters.type==='all'||k===searchFilters.type).reduce((n,[,v])=>n+v.length,0);
  const sections=Object.entries(result).filter(([k])=>searchFilters.type==='all'||k===searchFilters.type).map(([key,items])=>{
    if(!items.length)return '';const shown=items.slice(0,searchLimits[key]||20),name=key[0].toUpperCase()+key.slice(1);
    const content=key==='songs'||key==='lyrics'?SagaLyrics.table(key,shown):`<div class="cards search-cards">${shown.map(i=>key==='albums'?card(i):key==='artists'?`<button class="card" data-artist="${esc(i.Id)}" data-artist-name="${esc(i.Name)}">${art(i)}<b>${esc(i.Name)}</b><small>Artist</small></button>`:`<button class="card" data-playlist="${esc(i.Id)}">${art(i)}<b>${esc(i.Name)}</b><small>Playlist</small></button>`).join('')}</div>`;
    return `<section class="search-section"><div class="sectionhead"><h2>${name}</h2><span>${items.length} results</span></div>${content}${shown.length<items.length?`<button class="chip" data-search-more="${key}">Show 20 more ${key}</button>`:''}</section>`;
  }).join('');
  $('#main').innerHTML=pageHero({eyebrow:'EXPLORE',title:'Search your realm',lead:'Search names, artists, albums, genres or a line you remember from the lyrics, using the search box above.',meta:[query?'“'+esc(query)+'”':'',`${total} results`,!auth?'Sample library':'']})+`<div class="release-content page-content"><div class="search-filters"><label>Show<select id="filterType">${['all','artists','albums','songs','playlists','lyrics'].map(k=>option(k,k==='all'?'Everything':k[0].toUpperCase()+k.slice(1),searchFilters.type)).join('')}</select></label><label>Genre<select id="filterGenre">${option('','All genres',searchFilters.genre)}${genres.map(g=>option(g,g,searchFilters.genre)).join('')}</select></label><label>Release year<select id="filterYear">${option('','All years',searchFilters.year)}${years.map(y=>option(y,y,searchFilters.year)).join('')}</select></label><label>Sort<select id="filterSort">${[['relevance','Relevance'],['name','Name'],['year','Newest release']].map(([v,l])=>option(v,l,searchFilters.sort)).join('')}</select></label><button class="chip" id="groupVersions" aria-pressed="${Saga26.grouped()}">Group versions: ${Saga26.grouped()?'on':'off'}</button><button class="chip" id="resetSearch">Reset filters</button></div><p class="subtext" role="status">${total} results${query?' for “'+esc(query)+'”':''}. Genre and year require matching metadata; artist filters use their releases.</p><p class="subtext" id="lyricsSearchStatus" role="status">${esc(SagaLyrics.status())}</p>${searchFilters.type==='all'?SagaLive.search(query):''}${sections||'<div class="empty">No music matches. Try fewer words or reset the filters.</div>'}</div>`;
}

// The detailed journal is local to this browser and separated by server and user.
const journalCache=new Map();let journalLive=null,journalStorageFailed=false,journalPlaybackKey=null;
function journalKey(session=auth){return session?.user? 'saga-journal-v1:'+encodeURIComponent(session.server)+':'+encodeURIComponent(session.user):null}
function readJournal(key=journalKey()){
  if(!key)return [];if(journalCache.has(key))return journalCache.get(key);
  let entries=[];try{const value=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(value))entries=value.filter(e=>typeof e.id==='string'&&typeof e.songId==='string'&&Number.isFinite(e.started)&&Number.isFinite(e.seconds)).slice(-1000)}catch{}
  journalCache.set(key,entries);return entries;
}
function qualifiedListen(seconds,duration){return seconds>=Math.min(30,duration>0?duration/2:30)}
function flushJournal(){
  if(!journalLive)return;const e=journalLive.entry;if(e.seconds<1)return;
  const entries=readJournal(journalLive.key),at=entries.findIndex(x=>x.id===e.id);if(at<0)entries.push({...e});else entries[at]={...e};if(entries.length>1000)entries.splice(0,entries.length-1000);
  try{localStorage.setItem(journalLive.key,JSON.stringify(entries));journalStorageFailed=false}catch{journalStorageFailed=true}
  journalLive.saved=Date.now();
}
function journalTrackChanged(){flushJournal();journalLive=null;journalPlaybackKey=auth&&current?journalKey():null}
function sampleJournal(kind='tick',now=Date.now()){
  if(typeof videoControlsActive==='function'&&videoControlsActive())return;
  if(!auth||!current||current.demo||journalPlaybackKey!==journalKey())return;
  const key=journalKey(),position=Number(audio.currentTime)||0;
  if(!journalLive||journalLive.key!==key||journalLive.session!==playSession){
    flushJournal();journalLive={key,session:playSession,saved:now,last:now,position,entry:{id:playSession,songId:current.Id,name:current.Name,artist:current.Artists?.join(', ')||'',albumId:current.AlbumId||'',album:current.Album||'',started:now,updated:now,seconds:0,position,duration:(current.RunTimeTicks||0)/1e7,qualified:false,completed:false}};
  }
  const state=journalLive,wall=(now-state.last)/1000,delta=position-state.position;
  if(kind!=='seek'&&!audio.seeking&&delta>0&&wall>0&&wall<15&&delta<=wall*2+1)state.entry.seconds+=Math.min(delta,wall);
  state.last=now;state.position=position;state.entry.position=position;state.entry.updated=now;state.entry.qualified=qualifiedListen(state.entry.seconds,state.entry.duration);
  if(kind==='ended')state.entry.completed=true;
  if(now-state.saved>=10000||kind==='pause'||kind==='ended')flushJournal();
}
listenToSongAudio('playing',()=>sampleJournal('seek'));
listenToSongAudio('timeupdate',()=>{if(!audio.paused)sampleJournal()});
listenToSongAudio('seeked',()=>sampleJournal('seek'));
listenToSongAudio('pause',()=>{sampleJournal('pause');flushJournal()});
listenToSongAudio('ended',()=>{sampleJournal('ended');flushJournal()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushJournal()});
globalThis.addEventListener?.('pagehide',flushJournal);
function knownListening(song,entries=readJournal()){
  const local=entries.filter(e=>e.songId===song.Id&&e.qualified),serverCount=Number(song.UserData?.PlayCount)||0;
  const date=Date.parse(song.UserData?.LastPlayedDate||'');
  return {count:Math.max(serverCount,local.length),last:Math.max(Number.isFinite(date)?date:0,...local.map(e=>e.updated)),played:!!song.UserData?.Played||serverCount>0||local.length>0};
}
function buildMixes(items=songs,now=Date.now(),entries=readJournal()){
  const enriched=items.map(song=>({song,...knownListening(song,entries)})),cutoff=now-30*86400000;
  return [
    {id:'repeat',name:'On Repeat',rune:'ᚱ',description:'Up to 50 of your most-played tracks, ranked by the highest known Jellyfin or local count.',items:enriched.filter(x=>x.count>0).sort((a,b)=>b.count-a.count||b.last-a.last||a.song.Name.localeCompare(b.song.Name)).slice(0,50).map(x=>x.song)},
    {id:'forgotten',name:'Forgotten Favorites',rune:'ᛟ',description:'Saved favorites not played for 30 days, or never played. Tracks with unknown last-play dates are excluded when already played.',items:enriched.filter(x=>x.song.UserData?.IsFavorite&&(!x.played||x.last>0&&x.last<cutoff)).sort((a,b)=>a.last-b.last||a.song.Name.localeCompare(b.song.Name)).slice(0,50).map(x=>x.song)},
    {id:'unheard',name:'Unheard Chapters',rune:'ᚠ',description:'Up to 50 tracks without a recorded play. Start a new chapter in your collection.',items:enriched.filter(x=>!x.played).sort((a,b)=>(a.song.Album||'').localeCompare(b.song.Album||'')||a.song.Name.localeCompare(b.song.Name)).slice(0,50).map(x=>x.song)}
  ].map(mix=>({...mix,items:Saga26.collapse(mix.items,true)}));
}
function renderMixes(){
  discoveryNav('Your Sagas','mixes');flushJournal();const mixes=buildMixes(),active=mixes.find(m=>m.id===selectedMix)||mixes[0];
  $('#main').innerHTML=pageHero({eyebrow:'EXPLORE',title:'Your Sagas',lead:'Mixes built from your collection and known listening history. They update when this page or library refreshes.',meta:[`${mixes.length} mixes`,!auth?'Sample library':'']})+`<div class="release-content page-content"><div class="mix-grid">${mixes.map(m=>`<button class="mix-card ${m.id===active.id?'selected':''}" data-mix="${m.id}" aria-pressed="${m.id===active.id}"><span class="mix-rune" aria-hidden="true">${m.rune}</span><b>${m.name}</b><small>${m.items.length} tracks</small></button>`).join('')}</div><div class="sectionhead"><h2>${active.name}</h2><button class="chip" id="refreshDiscovery">Refresh library</button></div><p class="subtext">${active.description}</p><div class="chips"><button class="primary" id="playAll" ${active.items.length?'':'disabled'}>▶ Play mix</button><button class="chip" id="queueMix" ${active.items.length?'':'disabled'}>＋ Queue mix</button><button class="chip" id="saveMix" ${auth&&active.items.length?'':'disabled'}>Save to Jellyfin</button></div>${active.items.length?songTable(active.items,active.name):'<div class="empty">No tracks fit this mix yet. Listen to music or favorite songs to shape your Sagas.</div>'}</div>`;
  if(!active.items.length)currentList=[];
}
function saveMix(){
  if(needConnection())return;const mix=buildMixes().find(m=>m.id===selectedMix);if(!mix?.items.length)return;const ids=mix.items.map(s=>s.Id);
  modal(`<h2>Save ${esc(mix.name)}</h2><p>A snapshot of ${ids.length} tracks. This playlist won’t change automatically with the mix.</p><form id="saveMixForm"><label for="mixName">Playlist name</label><input id="mixName" name="title" required maxlength="150" value="${esc(mix.name)}"><p id="mixSaveError" class="error" role="alert"></p><div class="row"><button class="primary">Save playlist</button></div></form>`);
  $('#saveMixForm').onsubmit=async e=>{e.preventDefault();const name=e.target.elements.title.value.trim();if(!name)return;const button=e.target.querySelector('button');button.disabled=true;try{await api('/Playlists',{method:'POST',body:{Name:name,UserId:auth.user,MediaType:'Audio',IsPublic:false,Ids:ids}});dialog.close();toast('Mix saved as a Jellyfin playlist.');loadLibrary().catch(()=>toast('Saved. Refresh your library to update the sidebar.'))}catch(err){$('#mixSaveError').textContent=err.message;button.disabled=false}};
}
function monthKey(stamp){const d=new Date(stamp);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
function monthlyJournal(entries,month){const sessions=entries.filter(e=>e.qualified&&monthKey(e.started)===month),top=new Map();for(const e of sessions){const row=top.get(e.songId)||{songId:e.songId,name:e.name,count:0};row.count++;top.set(e.songId,row)}return {sessions,seconds:sessions.reduce((n,e)=>n+e.seconds,0),top:[...top.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name))}}
function journalDate(stamp){return new Date(stamp).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}
function renderJournal(){
  discoveryNav('Listening journal','journal');flushJournal();
  if(!auth){$('#main').innerHTML=pageHero({eyebrow:'EXPLORE',title:'Listening journal',lead:'Connect Jellyfin to see recent listening and start your personal journal.'})+pageBody('<div class="release-toolbar"><button class="primary" id="journalConnect">Connect Jellyfin</button></div>');return}
  const entries=readJournal(),month=journalMonth||monthKey(Date.now()),stats=monthlyJournal(entries,month),months=[...new Set([monthKey(Date.now()),month,...entries.filter(e=>e.qualified).map(e=>monthKey(e.started))])].sort().reverse();
  const recents=songs.map(s=>({song:s,...knownListening(s,entries)})).filter(x=>x.last>0).sort((a,b)=>b.last-a.last).slice(0,15);
  const recentAlbums=[];for(const r of recents){const a=albums.find(a=>a.Id===r.song.AlbumId);if(a&&!recentAlbums.some(x=>x.Id===a.Id))recentAlbums.push(a)}
  const latestByAlbum=new Map();for(const e of [...entries].sort((a,b)=>b.updated-a.updated))if(e.albumId&&!latestByAlbum.has(e.albumId))latestByAlbum.set(e.albumId,e);
  const resumes=[...latestByAlbum.values()].filter(e=>!e.completed&&e.position>5&&(!e.duration||e.position<e.duration-5)&&songs.some(s=>s.Id===e.songId)).slice(0,4);
  const history=entries.filter(e=>e.qualified&&monthKey(e.started)===month).sort((a,b)=>b.started-a.started).slice(0,50);
  $('#main').innerHTML=pageHero({eyebrow:'EXPLORE',title:'Listening journal',lead:'Recent plays combine Jellyfin’s last-play dates with this browser’s journal. Detailed sessions start here, separately for each server and account; up to 1,000 are kept.',meta:[`${stats.sessions.length} sessions in ${esc(month)}`,`${Math.floor(stats.seconds/60)} minutes`]})+`<div class="release-content page-content">${journalStorageFailed?'<p class="error" role="status">Browser storage is unavailable. New journal entries may be lost when this tab closes.</p>':''}${SagaLive.journal(month)}<div class="journal-heading"><label>Month<select id="journalMonth">${months.map(m=>`<option ${m===month?'selected':''}>${m}</option>`).join('')}</select></label><button class="chip" id="refreshDiscovery">Refresh library</button></div><div class="journal-stats"><div><b>${stats.sessions.length}</b><span>Qualified sessions</span></div><div><b>${Math.floor(stats.seconds/60)}</b><span>Minutes in those sessions</span></div><div><b>${new Set(stats.sessions.map(e=>e.songId)).size}</b><span>Different songs</span></div></div><p class="subtext">Local sessions started in this month. A session counts after 30 seconds, or half a shorter track. Seeking is excluded.</p>${resumes.length?`<h2>Continue an album</h2><div class="resume-grid">${resumes.map(e=>`<button class="resume-card" data-resume-song="${esc(e.songId)}" data-resume-position="${e.position}"><b>${esc(e.album||e.name)}</b><small>${esc(e.name)} · Resume at ${time(e.position)}</small></button>`).join('')}</div>`:''}<div class="sectionhead"><h2>Recently played albums</h2></div><div class="cards">${recentAlbums.slice(0,5).map(card).join('')||'<p>No dated album listening history yet.</p>'}</div><div class="journal-columns"><section><h2>Most played this month</h2><p class="subtext">Sessions recorded in this browser.</p>${stats.top.slice(0,10).map(e=>`<div class="journal-row"><button data-journal-song="${esc(e.songId)}">${esc(e.name)}</button><small>${e.count} sessions</small></div>`).join('')||'<p>No qualifying sessions recorded this month yet.</p>'}<h2>Recent across your library</h2>${recents.map(r=>`<div class="journal-row"><button data-journal-song="${esc(r.song.Id)}">${esc(r.song.Name)}</button><small>${journalDate(r.last)}</small></div>`).join('')||'<p>Jellyfin has no last-play dates for these songs.</p>'}</section><section><h2>Journal entries</h2><p class="subtext">Latest 50 qualifying sessions in the selected month.</p>${history.map(e=>`<div class="journal-entry"><span>${journalDate(e.started)}</span><button data-journal-song="${esc(e.songId)}">${esc(e.name)}</button><small>${esc(e.artist)} · ${time(e.seconds)} listened</small></div>`).join('')||'<div class="empty">Your next listening session starts a new chapter.</div>'}</section></div></div>`;
}
document.addEventListener('change',e=>{
  const mapping={filterType:'type',filterGenre:'genre',filterYear:'year',filterSort:'sort'};
  if(mapping[e.target.id]){searchFilters[mapping[e.target.id]]=e.target.value;render();$('#'+e.target.id)?.focus()}
  if(e.target.id==='journalMonth'){journalMonth=e.target.value;renderJournal()}
});
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.searchMore){const key=b.dataset.searchMore;searchLimits[key]=(searchLimits[key]||20)+20;renderAdvancedSearch()}
  if(b.id==='resetSearch'){searchFilters={type:'all',genre:'',year:'',sort:'relevance'};renderAdvancedSearch()}
  if(b.dataset.mix){selectedMix=b.dataset.mix;renderMixes()}
  if(b.id==='saveMix')saveMix();
  if(b.id==='queueMix'){if(needConnection())return;const mix=buildMixes().find(m=>m.id===selectedMix);queue.push(...mix.items);toast('Mix added to your queue.')}
  if(b.id==='journalConnect')connectDialog();
  if(b.id==='refreshDiscovery'){if(needConnection())return;b.disabled=true;try{await loadLibrary();toast('Library refreshed.')}catch(err){toast(err.message);b.disabled=false}}
  if(b.dataset.journalSong){const s=songs.find(s=>s.Id===b.dataset.journalSong);if(s)start([s]);else toast('This song is no longer in your loaded library.')}
  if(b.dataset.resumeSong){const s=songs.find(s=>s.Id===b.dataset.resumeSong);if(!s)return toast('This song is no longer in your loaded library.');const list=sortAlbumTracks(songs.filter(x=>x.AlbumId===s.AlbumId));start(list.length?list:[s],list.length?list.findIndex(x=>x.Id===s.Id):0,true,Number(b.dataset.resumePosition)||0)}
});
