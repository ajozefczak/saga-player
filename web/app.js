'use strict';
const $=s=>document.querySelector(s),dialog=$('#dialog');
let audio=$('#audio');
const songAudioListeners=[];
function listenToSongAudio(type,listener){songAudioListeners.push({type,listener});audio.addEventListener(type,listener)}
function replaceSongAudio(){const old=audio,fresh=old.cloneNode(false);fresh.removeAttribute('src');fresh.removeAttribute('crossorigin');fresh.volume=old.volume;fresh.muted=old.muted;fresh.playbackRate=old.playbackRate;for(const key of ['onplay','onpause','onended','ontimeupdate']){fresh[key]=old[key];old[key]=null}old.onerror=null;for(const {type,listener} of songAudioListeners){old.removeEventListener(type,listener);fresh.addEventListener(type,listener)}old.pause();old.removeAttribute('src');old.load();old.replaceWith(fresh);audio=fresh;}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sampleAlbums=['Runaljod – Ragnarok','Ofnir','The Northman','Skald','Futha'].map((Name,i)=>({Id:'demo'+i,Name,AlbumArtist:['Wardruna','Heilung','Robin Carolan','Wardruna','Heilung'][i],Type:'MusicAlbum',demo:true}));
const sampleSongs=['Helvegen','Norupo','Völuspá','Lyfjaberg','Alfadhirhaiti'].map((Name,i)=>({Id:'song'+i,Name,Artists:[['Wardruna','Heilung','Wardruna','Wardruna','Heilung'][i]],Album:sampleAlbums[i].Name,RunTimeTicks:[434,257,302,497,407][i]*1e7,demo:true,UserData:{IsFavorite:false}}));
let auth=null;try{auth=JSON.parse(sessionStorage.getItem('saga-auth'))}catch{}
let songs=sampleSongs,albums=sampleAlbums,playlists=[],view='home',currentList=[],queue=[],index=-1,current=null,shuffle=false,repeat=false,activePlaylist=null,playSession='',lastProgress=0;
const device=localStorage.getItem('saga-device')||crypto.randomUUID();localStorage.setItem('saga-device',device);
function toast(s){$('#toast').textContent=s;$('#toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').style.display='none',4200)}
function endpoint(path,query={}){return auth.server+path+(Object.keys(query).length?'?'+new URLSearchParams(query):'')}
async function api(path,{method='GET',body,query={}}={}){const r=await fetch(endpoint(path,query),{method,headers:{Authorization:`MediaBrowser Client="Saga", Device="Browser", DeviceId="${device}", Version="1.0.0"${auth.token?`, Token="${auth.token}"`:''}`,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});if(!r.ok)throw Object.assign(Error(r.status===401?'Your session expired. Please reconnect.':r.status===403?'Jellyfin did not allow this change. Check your account permissions.':`Jellyfin returned ${r.status}. The change was not saved.`),{status:r.status});return r.status===204?null:await r.text().then(t=>t?JSON.parse(t):null)}
// Fetches every page of a Jellyfin listing. After the first page the rest are requested a few at a
// time in parallel (large libraries used to load one page after another) and kept in server order.
const PAGE_SIZE=500,PAGE_PARALLEL=4;
async function allItems(query,path='/Items'){
  const session=auth;
  const page=async(start,limit=PAGE_SIZE)=>{if(auth!==session)throw Error('Connection changed.');const r=await api(path,{query:{UserId:auth.user,Recursive:true,EnableUserData:true,Fields:'PrimaryImageAspectRatio,Overview,Genres',...query,StartIndex:start,Limit:limit}});if(auth!==session)throw Error('Connection changed.');return r||{}};
  const first=await page(0),result=[...(first.Items||[])];
  const total=Number(first.TotalRecordCount);
  if(!Number.isFinite(total)){ // server did not report a total: fall back to sequential paging
    let start=result.length;while(start&&start%PAGE_SIZE===0){const r=await page(start);if(!r.Items?.length)break;result.push(...r.Items);start=result.length}return result}
  const step=result.length,starts=[];for(let s=step;step&&s<total;s+=step)starts.push(s); // step = what the server really returns per page
  const pages=new Array(starts.length);let nextPage=0;
  const worker=async()=>{while(nextPage<starts.length){const i=nextPage++;pages[i]=(await page(starts[i],step)).Items||[]}};
  await Promise.all(Array.from({length:Math.min(PAGE_PARALLEL,starts.length)},worker));
  for(const items of pages)result.push(...items);
  return result;
}
async function loadLibrary(){const session=auth;const [s,a,p]=await Promise.all([allItems({IncludeItemTypes:'Audio',SortBy:'SortName',Fields:'PrimaryImageAspectRatio,Overview,Genres,ProviderIds,DateCreated'}),allItems({IncludeItemTypes:'MusicAlbum',SortBy:'DateCreated',SortOrder:'Descending'}),allItems({IncludeItemTypes:'Playlist'})]);if(auth!==session)throw Error('Connection changed.');songs=s;albums=a;playlists=p;$('#status').textContent=auth.name;$('#sync').textContent='CONNECTED TO JELLYFIN';renderPlaylists();render();if(typeof SagaLyrics!=='undefined')SagaLyrics.sync()}
function renderPlaylists(){$('#playlists').innerHTML=playlists.length?playlists.map(p=>`<button class="sidebar-playlist" data-playlist="${esc(p.Id)}" title="${esc(p.Name)}" aria-label="${esc(p.Name)}">${art(p)}<span class="playlist-name">${esc(p.Name)}</span></button>`).join(''):'<button id="emptyPlaylist" title="Create your first playlist" aria-label="Create your first playlist"><span class="playlist-add-icon" aria-hidden="true">＋</span><span class="playlist-name">Create your first saga</span></button>'}
const colors=['#667359','#4c5041','#667880','#6b5542','#696056'];
function art(item,i=0){const n=Math.abs([...item.Name].reduce((a,c)=>a+c.charCodeAt(0),0))%5;let img='';if(auth&&!item.demo){const id=item.ImageTags?.Primary||item.Type==='MusicArtist'?item.Id:item.AlbumId;if(id)img=`<img loading="lazy" src="${esc(endpoint('/Items/'+encodeURIComponent(id)+'/Images/Primary',{maxWidth:500,quality:90,...(item.ImageTags?.Primary||item.AlbumPrimaryImageTag?{tag:item.ImageTags?.Primary||item.AlbumPrimaryImageTag}:{}),api_key:auth.token}))}" alt="">`}return `<div class="art" style="background:linear-gradient(145deg,${colors[n]},#17211b)"><span class="symbol">${['ᛉ','ᚠ','ᛟ','ᛋ','ᚱ'][n]}</span><span class="artlabel">${esc(item.AlbumArtist||item.Artists?.[0]||'SAGA')}</span>${img}</div>`}
function pageHero({eyebrow='YOUR COLLECTION',title,lead='',meta=[]}){return `<section class="release-hero collection-hero"><span class="release-type">${eyebrow}</span><h1>${esc(title)}</h1>${lead?`<p>${lead}</p>`:''}${meta.filter(Boolean).length?`<div class="release-meta">${meta.filter(Boolean).map((m,i)=>`<span>${i?'· ':''}${m}</span>`).join('')}</div>`:''}</section>`}
function pageBody(html,extra=''){return `<div class="release-content page-content ${extra}">${html}</div>`}
// Tile size for the Albums and Artists grids: five steps, remembered per page in this browser.
const TILE_SIZES=[110,140,175,215,260],TILE_NAMES=['Tiny','Small','Medium','Large','Huge'],TILE_DEFAULT=1;
function tileLevel(page){let v=null;try{v=localStorage.getItem('saga-tile-size-'+page)}catch{}const n=v===null?NaN:Number(v);return Number.isInteger(n)&&n>=0&&n<TILE_SIZES.length?n:TILE_DEFAULT}
function tileGridAttrs(page){return `data-tile-page="${page}" style="--tile:${TILE_SIZES[tileLevel(page)]}px"`}
function tileSizer(page){const l=tileLevel(page);return `<div class="tile-sizer" role="group" aria-label="Tile size" data-tile-page="${page}"><span class="tile-sizer-label">Size</span><button class="tile-step" data-tile-step="-1" aria-label="Smaller tiles" title="Smaller tiles" ${l?'':'disabled'}>−</button><span class="tile-pips">${TILE_SIZES.map((_,i)=>`<button data-tile-set="${i}" class="${i<=l?'on':''}" aria-label="${TILE_NAMES[i]} tiles" aria-pressed="${i===l}" title="${TILE_NAMES[i]}"></button>`).join('')}</span><button class="tile-step" data-tile-step="1" aria-label="Larger tiles" title="Larger tiles" ${l<TILE_SIZES.length-1?'':'disabled'}>+</button><span class="tile-sizer-name" aria-live="polite">${TILE_NAMES[l]}</span></div>`}
function setTileLevel(page,level){level=Math.max(0,Math.min(TILE_SIZES.length-1,level));try{localStorage.setItem('saga-tile-size-'+page,String(level))}catch{}document.querySelectorAll(`.cards[data-tile-page="${page}"]`).forEach(g=>g.style.setProperty('--tile',TILE_SIZES[level]+'px'));document.querySelectorAll(`.tile-sizer[data-tile-page="${page}"]`).forEach(s=>{const focused=s.contains(document.activeElement)?document.activeElement.dataset.tileStep:null;s.outerHTML=tileSizer(page);if(focused){const next=document.querySelector(`.tile-sizer[data-tile-page="${page}"] [data-tile-step="${focused}"]`);(next&&!next.disabled?next:document.querySelector(`.tile-sizer[data-tile-page="${page}"] [aria-pressed="true"]`))?.focus()}})}
document.addEventListener('click',e=>{const b=e.target.closest('.tile-sizer button');if(!b||b.disabled)return;const page=b.closest('.tile-sizer').dataset.tilePage;setTileLevel(page,b.dataset.tileSet!==undefined?Number(b.dataset.tileSet):tileLevel(page)+Number(b.dataset.tileStep))});
function tileToolbar(page,count){return count?`<div class="tile-toolbar">${tileSizer(page)}</div>`:''}
function card(item){return `<button class="card" data-album="${esc(item.Id)}">${art(item)}<b>${esc(item.Name)}</b><small>${esc(item.AlbumArtist||'Album')}</small></button>`}
function time(n){n=Number.isFinite(n)?Math.max(0,n):0;return Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')}
// Long lists render in chunks: thousands of rows (each with artwork) in one innerHTML froze the UI.
const TRACK_CHUNK=300;
function trackRow(s,i,options){
  const play=options?.section?`data-san-play="${options.section}" data-at="${i}"`:`data-track="${i}"`;
  const actionIndex=i+(options?.offset||0);
  return `<div class="track"><button ${play} aria-label="Play ${esc(s.Name)}">${i+1}</button><div class="title">${art(s)}<div><button class="track-name" ${play}>${esc(s.Name)}</button><small>${artistLinks(s)||'Unknown artist'}</small></div></div><span class="albumcol">${esc(s.Album||'—')}</span><span class="durcol">${time((s.RunTimeTicks||0)/1e7)}</span><div class="actions"><button data-fav="${actionIndex}" class="${s.UserData?.IsFavorite?'liked':''}" aria-label="Toggle favorite">${s.UserData?.IsFavorite?'♥':'♡'}</button><button data-menu="${actionIndex}" aria-label="Song options">⋯</button></div></div>`}
function moreTracksButton(from,total){return from<total?`<button class="chip more-tracks" data-more-tracks="${from}">Show more songs (${Math.min(TRACK_CHUNK,total-from)} of ${total-from} remaining)</button>`:''}
function tracks(items){currentList=items;return items.length?`<div class="tablehead"><span>#</span><span>TITLE</span><span class="albumcol">ALBUM</span><span class="durcol">TIME</span><span></span></div>${items.slice(0,TRACK_CHUNK).map((song,i)=>trackRow(song,i)).join('')}${moreTracksButton(TRACK_CHUNK,items.length)}`:'<div class="empty">No songs here yet.</div>'}
document.addEventListener('click',e=>{const b=e.target.closest('[data-more-tracks]');if(!b)return;const from=+b.dataset.moreTracks,to=Math.min(from+TRACK_CHUNK,currentList.length);b.insertAdjacentHTML('beforebegin',currentList.slice(from,to).map((s,k)=>trackRow(s,from+k)).join(''));b.outerHTML=moreTracksButton(to,currentList.length)});
// Sanctuary: store only section IDs, scoped to this server and listener.
function sanctuarySections(){
  return [
    ['daily','Record of the day','albums'],
    ['concerts','Continue watching','concerts'],
    ['recent','Recently played','journal'],
    ['new','Recently added albums','albums'],
    ['lists','Your playlists','playlists'],
    ['favorites','Favorite songs','favorites'],
    ['pins','Album shelf','shelf'],
    ['songs','From your library','songs']
  ];
}
function sanctuaryKey(){
  return 'saga-home-v1:'+JSON.stringify(auth?[auth.server,auth.user]:['sample']);
}
function sanctuaryLayout(reset=false){
  const ids=sanctuarySections().map(row=>row[0]);
  let saved;
  if(!reset)try{saved=JSON.parse(localStorage.getItem(sanctuaryKey()))}catch{}
  const order=Array.isArray(saved?.order)?saved.order.filter(id=>ids.includes(id)):[];
  const hidden=Array.isArray(saved?.hidden)?ids.filter(id=>saved.hidden.includes(id)):['pins'];
  return {order:[...new Set([...order,...ids])],hidden};
}
function customizeSanctuary(){
  const key=sanctuaryKey(),names=new Map(sanctuarySections());
  let draft=sanctuaryLayout();
  modal(`<div class="san-editor"><h2>Customize Sanctuary</h2><p>Choose sections and arrange them from top to bottom. Empty sections stay hidden.</p>
    <div id="sanRows"></div><div class="san-actions"><button id="sanReset">Restore defaults</button>
    <button class="chip" id="sanCancel">Cancel</button><button class="primary" id="sanSave">Save</button></div></div>`);
  const rows=$('#sanRows');
  function draw(){
    rows.innerHTML=draft.order.map((id,i)=>`<div class="san-option">
      <label><input type="checkbox" value="${id}" ${draft.hidden.includes(id)?'':'checked'}>${names.get(id)}</label>
      <button data-step="-1" aria-label="Move ${names.get(id)} up" ${i?'':'disabled'}>↑</button>
      <button data-step="1" aria-label="Move ${names.get(id)} down" ${i===draft.order.length-1?'disabled':''}>↓</button></div>`).join('');
  }
  draw();
  rows.onchange=()=>{draft.hidden=Array.from(rows.querySelectorAll('input:not(:checked)'),box=>box.value)};
  rows.onclick=e=>{
    const button=e.target.closest('[data-step]');if(!button||button.disabled)return;
    const i=Array.from(rows.children).indexOf(button.parentElement),j=i+Number(button.dataset.step);
    [draft.order[i],draft.order[j]]=[draft.order[j],draft.order[i]];
    draw();
    const row=rows.children[j];
    (row.querySelector('[data-step="'+button.dataset.step+'"]:enabled')||row.querySelector('input')).focus();
  };
  $('#sanReset').onclick=()=>{draft=sanctuaryLayout(true);draw()};
  $('#sanCancel').onclick=()=>dialog.close();
  $('#sanSave').onclick=()=>{
    if(key!==sanctuaryKey())return dialog.close();
    try{localStorage.setItem(key,JSON.stringify(draft))}catch{return toast('Could not save your Sanctuary layout.')}
    dialog.close();render();
  };
}
function sanctuaryRecent(){
  const last=new Map();
  if(typeof readJournal==='function'){
    for(const entry of readJournal())if(entry.qualified)last.set(entry.songId,Math.max(last.get(entry.songId)||0,entry.updated||entry.started));
  }
  return songs.map(song=>({song,at:Math.max(last.get(song.Id)||0,Date.parse(song.UserData?.LastPlayedDate)||0)}))
    .filter(x=>x.at).sort((a,b)=>b.at-a.at).slice(0,6).map(x=>x.song);
}
function renderSanctuary(){
  const layout=sanctuaryLayout(),sections=sanctuarySections(),main=$('#main');
  const blocks=new Map();
  currentList=[];
  const now=new Date(),day=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000;
  const rail=items=>items.length?`<div class="san-rail">${items.slice(0,12).map(card).join('')}</div>`:'';
  function block(id){
    if(id==='concerts')return typeof SagaLive==='undefined'?'':SagaLive.home();
    if(id==='daily'&&albums.length){
      const album=albums[day%albums.length];
      return `<button class="san-daily" data-album="${esc(album.Id)}">
        <span class="san-disc">${art(album)}</span>
        <span class="san-note"><span class="san-kicker">RECORD OF THE DAY</span>
        <strong>${esc(album.Name)}</strong><span>${esc(album.AlbumArtist||'Album')}${album.ProductionYear?' · '+esc(album.ProductionYear):''}</span>
        <b>Open album ↗</b></span></button>`;
    }
    if(id==='new')return rail(albums);
    if(id==='pins'&&typeof readShelf==='function'){
      try{const lookup=new Map(albums.map(a=>[a.Id,a]));return rail(readShelf().map(x=>lookup.get(x.id)).filter(Boolean))}catch{return ''}
    }
    if(id==='lists'||id==='recent'){
      const list=id==='lists'?playlists.slice(0,6):sanctuaryRecent();
      if(!list.length)return '';
      blocks.set(id,list);
      return `<div class="san-grid">${list.map((item,i)=>`<button ${id==='lists'?'data-playlist="'+esc(item.Id)+'"':'data-san-play="recent" data-at="'+i+'"'} title="${esc(item.Name)}">
        ${art(item)}<span><b>${esc(item.Name)}</b><small>${id==='lists'?'Playlist':esc(item.Artists?.join(', ')||item.Album||'')}</small></span><i aria-hidden="true">${id==='lists'?'↗':'▶'}</i></button>`).join('')}</div>`;
    }
    if(id==='favorites'||id==='songs'){
      const list=id==='favorites'?songs.filter(s=>s.UserData?.IsFavorite).slice(0,5):songs.slice(0,5);
      if(!list.length)return '';
      blocks.set(id,list);
      const offset=currentList.length;currentList.push(...list);
      return list.map((song,i)=>trackRow(song,i,{section:id,offset})).join('');
    }
    return '';
  }
  const content=layout.order.filter(id=>!layout.hidden.includes(id)).map(id=>{
    const html=block(id);if(!html||id==='daily')return html;
    const [,title,target]=sections.find(row=>row[0]===id);
    const link=id==='lists'?'':`<button data-view="${target}">${id==='recent'?'Listening journal':'View all'} ↗</button>`;
    return `<section class="san-section"><div class="sectionhead"><h2>${title}</h2>${link}</div>${html}</section>`;
  }).join('');
  main.innerHTML=`<div class="sanctuary"><div class="san-top"><div><h1>Sanctuary</h1>
    <small>${auth?albums.length.toLocaleString()+' albums · '+songs.length.toLocaleString()+' songs':'Sample library'}</small></div>
    <button class="chip" id="sanEdit">Customize</button></div>
    ${!auth?'<button id="heroPlay" class="primary">＋ Connect Jellyfin</button>':''}
    ${content||'<p class="empty">No sections to show. Choose Customize to change what appears here.</p>'}</div>`;
  $('#sanEdit').onclick=customizeSanctuary;
  $('.sanctuary').onclick=e=>{
    const button=e.target.closest('[data-san-play]');
    if(button)start(blocks.get(button.dataset.sanPlay),Number(button.dataset.at));
  };
}

function renderBase(){let q=$('#search').value.trim().toLowerCase();document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===view));$('#crumb').textContent=({home:'Sanctuary',songs:'All songs',albums:'Albums',favorites:'Favorites',queue:'Play queue',playlist:activePlaylist?.Name,album:render.album?.Name})[view]||'Library';if(q){$('#main').innerHTML=`<h1>Search your realm</h1><p class="subtext">Results for “${esc($('#search').value)}”</p>${tracks(songs.filter(s=>(s.Name+' '+s.Artists?.join(' ')+' '+s.Album).toLowerCase().includes(q)))}`;return}if(view==='home'){renderSanctuary();}else if(view==='albums'){$('#main').innerHTML=`<h1>Albums</h1><p class="subtext">${albums.length} stories in sound${!auth?' · Sample library':''}</p><div class="cards">${albums.map(card).join('')}</div>`}else{let list=view==='favorites'?songs.filter(s=>s.UserData?.IsFavorite):view==='queue'?queue:view==='playlist'?render.playlistItems||[]:view==='album'?songs.filter(s=>s.AlbumId===render.album.Id||s.demo&&s.Album===render.album.Name):songs;$('#main').innerHTML=`<div class="pageheading"><h1>${esc($('#crumb').textContent)}</h1>${view==='playlist'?'<button class="chip" id="rename">Edit playlist</button>':''}</div><p class="subtext">${list.length} songs${!auth?' · Sample library':''}</p><div class="chips"><button class="primary" id="playAll">▶ &nbsp; Play all</button>${view==='playlist'?'<button class="chip" id="addSongs">＋ Add songs</button>':''}</div>${tracks(list)}`}}
function needConnection(){if(auth)return false;connectDialog();return true}
function mediaForControls(){return typeof videoControlsActive==='function'&&videoControlsActive()?musicVideo:audio}
async function report(event){if(typeof videoControlsActive==='function'&&videoControlsActive())return reportMusicVideo(event);if(!auth||!current)return;try{await api('/Sessions/Playing'+(event?'/'+event:''),{method:'POST',body:{ItemId:current.Id,PositionTicks:Math.floor(audio.currentTime*1e7),IsPaused:audio.paused,CanSeek:true,PlayMethod:streamMode,PlaySessionId:playSession,VolumeLevel:Math.round(audio.volume*100)}})}catch(e){$('#sync').textContent='PLAYBACK SYNC FAILED';}}
let streamSerial=0,playbackAttempt=0,streamMode='DirectPlay',playbackReported=false,diagnosing=false,resumePosition=0;
function streamUrl(item,mode){const common={UserId:auth.user,DeviceId:device,api_key:auth.token,PlaySessionId:playSession};return mode==='DirectPlay'?endpoint('/Audio/'+encodeURIComponent(item.Id)+'/stream',{...common,Static:true}):endpoint('/Audio/'+encodeURIComponent(item.Id)+'/stream.mp3',{...common,Static:false,AudioCodec:'mp3',AudioBitRate:192000,AudioChannels:2,EnableAutoStreamCopy:false,AllowAudioStreamCopy:false});}
function assignStream(){const serial=++streamSerial,attempt=playbackAttempt;audio.onerror=()=>{if(current&&audio.error&&serial===streamSerial&&attempt===playbackAttempt)playbackFailure(attempt)};if(typeof prepareEqualizerStream==='function')prepareEqualizerStream();audio.src=streamUrl(current,streamMode);if(resumePosition>0)audio.addEventListener('loadedmetadata',()=>{if(serial===streamSerial&&Number.isFinite(audio.duration)){audio.currentTime=Math.min(resumePosition,Math.max(0,audio.duration-1));resumePosition=0}},{once:true});audio.load();if(typeof playbackInspectorChanged==='function')playbackInspectorChanged();}
async function playSource(attempt){if(typeof videoControlsActive==='function'&&videoControlsActive())return playMusicVideo();const serial=streamSerial;try{if(typeof resumeEqualizer==='function')await resumeEqualizer();if(attempt!==playbackAttempt||serial!==streamSerial)return;await audio.play();if(attempt!==playbackAttempt||serial!==streamSerial)return;if(!playbackReported){playbackReported=true;await report('');}}catch(e){if(attempt!==playbackAttempt||serial!==streamSerial||e.name==='AbortError')return;if(e.name==='NotAllowedError'){toast('Your browser paused playback. Press Play to start the song.');return;}await playbackFailure(attempt);}}
async function playbackFailure(attempt=playbackAttempt){if(attempt!==playbackAttempt||!current||!auth)return;if(typeof recoverEqualizerPlayback==='function'&&await recoverEqualizerPlayback(attempt))return;if(streamMode==='DirectPlay'){streamMode='Transcode';assignStream();toast('Trying a compatible MP3 stream…');await playSource(attempt);return;}if(diagnosing)return;diagnosing=true;const code=audio.error?.code||0;let detail='The browser could not play the original audio or the MP3 stream.';
try{const r=await fetch(audio.src,{method:'HEAD',signal:AbortSignal.timeout(10000),cache:'no-store'});if(r.status===401)detail='Jellyfin returned HTTP 401: the stream was not authenticated. Disconnect and sign in again.';else if(r.status===403)detail='Jellyfin returned HTTP 403: streaming was denied. Check this user’s media playback and audio transcoding permissions.';else if(r.status===404)detail='Jellyfin returned HTTP 404: the audio item or stream route was not found. Check that the song still exists and the server URL includes any base path.';else if(r.status>=500)detail='Jellyfin returned HTTP '+r.status+': the server could not prepare the audio. Check Jellyfin’s server and FFmpeg logs for this track.';else if(!r.ok)detail='The stream check returned HTTP '+r.status+'. Check the Jellyfin server and reverse proxy logs.';else detail='The stream endpoint responds, but the browser could not decode or continue the audio (media error '+code+'). Try the same track in Jellyfin’s web player and check the FFmpeg log.';}catch{detail='The browser could not inspect the stream. Check server reachability and CORS. If Saga is on HTTPS and Jellyfin is on HTTP, use the downloaded local Saga app. Browser network errors do not distinguish all these causes.';}
if(attempt!==playbackAttempt)return;modal('<h2>Playback could not start</h2><p>'+esc(current.Name)+'</p><p class="error">'+esc(detail)+'</p><p>Attempted original audio and MP3 conversion. Browser media error: '+code+'. If you ask for help, share this message, your browser, and whether this song plays in Jellyfin’s own web player. Do not share a stream URL or access token.</p><div class="row"><button id="playbackSettings">Connection settings</button><button class="primary" id="playbackRetry">Retry</button></div>');$('#playbackSettings').onclick=connectDialog;$('#playbackRetry').onclick=()=>{dialog.close();start(queue,index)};
}
async function start(list,i=0,preserveQueue=false,resumeSeconds=0){if(needConnection())return;if(!list.length||!list[i])return toast('There are no songs to play.');const attempt=++playbackAttempt;if(current)await report('Stopped');if(attempt!==playbackAttempt)return;queue=[...list];index=i;if(shuffle&&!preserveQueue)shuffleUpcoming();current=queue[i];playSession=crypto.randomUUID().replaceAll('-','');streamMode='DirectPlay';playbackReported=false;diagnosing=false;resumePosition=resumeSeconds;assignStream();$('#now').innerHTML=`${art(current)}<div><b>${esc(current.Name)}</b><small>${esc(current.Artists?.join(', ')||'Unknown artist')}</small></div>`;trackChanged();if(view==='queue')render();await playSource(attempt);if(attempt!==playbackAttempt)return;if('mediaSession'in navigator){navigator.mediaSession.metadata=new MediaMetadata({title:current.Name,artist:current.Artists?.join(', '),album:current.Album});}if(view==='queue')render()}

function playbackRange(media){
  return typeof videoControlsActive==='function'&&videoControlsActive()&&videoLink?.segment?videoBounds():{start:0,end:media.duration};
}
function next(step=1){if(!queue.length)return;if(repeat&&step===1&&mediaForControls().ended){mediaForControls().currentTime=playbackRange(mediaForControls()).start;playSource(playbackAttempt);return}const n=index+step;if(n>=0&&n<queue.length)start(queue,n,true)}
function modal(html){dialog.innerHTML=`<button class="close" aria-label="Close dialog">×</button>${html}`;if(!dialog.open)dialog.showModal();dialog.querySelector('.close').onclick=()=>dialog.close()}
function connectDialog(){modal(`<h2>${auth?'Your Jellyfin realm':'Connect your realm'}</h2><p>Bring your music home. Sign in directly to your Jellyfin server.</p><form id="login"><label>Server URL</label><input name="server" type="url" placeholder="http://192.168.1.100:8096" value="${esc(auth?.server||localStorage.getItem('saga-server')||'')}" required><label>Username</label><input name="username" autocomplete="username" required value="${esc(auth?.name||'')}"><label>Password</label><input name="password" type="password" autocomplete="current-password"><p>Use an HTTP or HTTPS server reachable from this browser. For HTTP Jellyfin, run Saga locally; an HTTPS page may block HTTP connections. Your server must allow this app’s origin through CORS. Your session stays in this tab; your password is never stored.</p><div class="error" id="loginError" role="alert"></div><div class="row">${auth?'<button type="button" id="disconnect">Disconnect</button>':''}<button class="primary" type="submit">Connect to Jellyfin →</button></div></form>`);$('#disconnect')?.addEventListener('click',async()=>{await report('Stopped');++playbackAttempt;audio.onerror=null;audio.pause();audio.removeAttribute('src');audio.load();auth=null;sessionStorage.removeItem('saga-auth');songs=sampleSongs;albums=sampleAlbums;playlists=[];queue=[];index=-1;current=null;trackChanged();$('#status').textContent='Connect Jellyfin';$('#sync').textContent='SAMPLE LIBRARY · CONNECT TO LISTEN';$('#now').innerHTML='<div class="miniart"><img src="assets/saga-logo.png" alt=""></div><div><b>Your next saga awaits</b><small>Choose a song to begin</small></div>';view='home';renderPlaylists();render();dialog.close()});$('#login').onsubmit=async e=>{e.preventDefault();const form=e.target,btn=form.querySelector('[type=submit]'),old=auth;btn.disabled=true;$('#loginError').textContent='';try{const url=new URL(form.server.value.trim());if(!['http:','https:'].includes(url.protocol))throw Error('Please use an HTTP or HTTPS Jellyfin URL.');if(url.username||url.password||url.search||url.hash)throw Error('Use the server URL without credentials, query parameters, or fragments.');auth={server:url.href.replace(/\/$/,''),token:''};const result=await api('/Users/AuthenticateByName',{method:'POST',body:{Username:form.username.value,Pw:form.password.value}});auth={server:auth.server,token:result.AccessToken,user:result.User.Id,name:result.User.Name};await loadLibrary();sessionStorage.setItem('saga-auth',JSON.stringify(auth));localStorage.setItem('saga-server',auth.server);form.password.value='';dialog.close();toast('Your realm is connected.');}catch(e){auth=old;$('#loginError').textContent=e instanceof TypeError?'Cannot reach this server. Check the URL, server availability, and CORS settings. If Jellyfin uses HTTP, open the local Saga app instead of the hosted HTTPS page.':e.message}finally{btn.disabled=false}}}
async function mutate(action){$('#sync').textContent='SYNCING WITH JELLYFIN…';try{await action();$('#sync').textContent='SAVED TO JELLYFIN';return true}catch(e){$('#sync').textContent='CHANGE NOT SAVED';toast(e.message);return false}}
const favoritePending=new Set();
async function favoriteSong(song){
 if(needConnection()||!song||favoritePending.has(song.Id))return;
 const session=auth,fav=!song.UserData?.IsFavorite;favoritePending.add(song.Id);
 if(typeof refreshNowPanelFavorite==='function')refreshNowPanelFavorite();
 try{await api('/Users/'+encodeURIComponent(session.user)+'/FavoriteItems/'+encodeURIComponent(song.Id),{method:fav?'POST':'DELETE'});if(auth!==session)return;for(const item of [song,current,...songs,...currentList,...queue])if(item?.Id===song.Id)item.UserData={...item.UserData,IsFavorite:fav};render()}catch(e){toast(e.message)}finally{favoritePending.delete(song.Id);if(typeof refreshNowPanelFavorite==='function')refreshNowPanelFavorite()}
}
async function favorite(i){return favoriteSong(currentList[i])}
function createPlaylist(){if(needConnection())return;modal('<h2>A new saga</h2><p>Create a playlist in your Jellyfin library.</p><form id="newPlaylist"><label>Playlist name</label><input name="title" required maxlength="150" placeholder="Songs for the long road"><div class="row"><button class="primary">Create playlist</button></div></form>');$('#newPlaylist').onsubmit=async e=>{e.preventDefault();const name=e.target.title.value.trim();if(!name)return;const b=e.target.querySelector('button');b.disabled=true;if(await mutate(()=>api('/Playlists',{method:'POST',body:{Name:name,UserId:auth.user,MediaType:'Audio',IsPublic:false,Ids:[]}}))){dialog.close();await loadLibrary();toast('Playlist created in Jellyfin.')}else b.disabled=false}}
let playlistRequest=0;
async function openPlaylist(id){if(needConnection())return;const request=++playlistRequest,session=auth;try{const p=await api('/Users/'+auth.user+'/Items/'+encodeURIComponent(id));const items=await allItems({},'/Playlists/'+encodeURIComponent(id)+'/Items');if(request!==playlistRequest||session!==auth)return;activePlaylist=p;render.playlistItems=items;view='playlist';$('#search').value='';render()}catch(e){toast(e.message)}}
function songMenu(i){if(needConnection())return;const s=currentList[i];modal(`<h2>${esc(s.Name)}</h2><p>${artistLinks(s)}</p><button class="chip" data-versions="${esc(s.Id)}">Other versions</button> <button class="chip" id="playNextSong">Play next</button> <button class="chip" id="enqueue">＋ Add to queue</button><form id="addPlaylist"><label>Add to playlist</label><select name="playlist" required>${playlists.map(p=>`<option value="${esc(p.Id)}">${esc(p.Name)}</option>`).join('')}</select><div class="row"><button class="primary" ${playlists.length?'':'disabled'}>Add to playlist</button></div></form>${view==='playlist'?'<button class="chip" id="removeSong">Remove from this playlist</button>':''}`);$('#playNextSong').onclick=()=>{addToQueue(s,true);dialog.close()};$('#enqueue').onclick=()=>{addToQueue(s);dialog.close();toast('Added to the play queue.');if(view==='queue')render()};$('#addPlaylist').onsubmit=async e=>{e.preventDefault();await addSongWithDuplicateCheck(e.target.playlist.value,s,e.target.querySelector('button'))};$('#removeSong')?.addEventListener('click',async()=>{if(!s.PlaylistItemId)return toast('Jellyfin did not return a playlist entry ID. Refresh and try again.');if(await mutate(()=>api('/Playlists/'+activePlaylist.Id+'/Items',{method:'DELETE',query:{EntryIds:s.PlaylistItemId}}))){dialog.close();openPlaylist(activePlaylist.Id)}})}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-view],[data-track],[data-album],[data-fav],[data-menu],[data-playlist]');if(b){if(b.dataset.view){view=b.dataset.view;if(view==='concerts')SagaLive.route='';if(view==='genres')Saga26.genre='';$('#search').value='';render()}else if(b.dataset.track!==undefined)start(currentList,+b.dataset.track);else if(b.dataset.fav!==undefined)favorite(+b.dataset.fav);else if(b.dataset.menu!==undefined)songMenu(+b.dataset.menu);else if(b.dataset.playlist)openPlaylist(b.dataset.playlist);else if(b.dataset.album){openAlbum(b.dataset.album)}}const id=e.target.closest('[id]')?.id;if(id==='heroPlay'){auth?start(songs):connectDialog()}if(id==='playAll')start(currentList);if(id==='rename')editPlaylist();if(id==='addSongs'){view='songs';render();toast('Use a song’s ⋯ menu to add it to your playlist.')}if(id==='emptyPlaylist')createPlaylist()});
$('#connect').onclick=connectDialog;$('#settings').onclick=()=>openSettings();$('#create').onclick=createPlaylist;$('#search').oninput=()=>{clearTimeout(render.searchTimer);render.searchTimer=setTimeout(render,180)};
$('#play').onclick=()=>{if(needConnection())return;if(!current)return start(queue.length?queue:songs);if(typeof smoothToggle==='function')return smoothToggle();mediaForControls().paused?playSource(playbackAttempt):mediaForControls().pause()};$('#next').onclick=()=>next();$('#prev').onclick=()=>{mediaForControls().currentTime-playbackRange(mediaForControls()).start>3?mediaForControls().currentTime=playbackRange(mediaForControls()).start:next(-1)};$('#shuffle').onclick=e=>{shuffle=!shuffle;e.currentTarget.classList.toggle('on',shuffle);if(shuffle)shuffleUpcoming();if(view==='queue')render()};$('#repeat').onclick=e=>{repeat=!repeat;e.currentTarget.classList.toggle('on',repeat)};
audio.volume=.8;$('#volume').oninput=e=>{audio.volume=e.target.value/100;if(typeof musicVideo!=='undefined')musicVideo.volume=audio.volume};$('#seek').oninput=e=>{const media=mediaForControls();const {start,end}=playbackRange(media);if(Number.isFinite(end))media.currentTime=start+(end-start)*e.target.value/100};
function updatePlaybackDisplay(){const media=mediaForControls(),range=playbackRange(media),elapsed=Math.max(0,media.currentTime-range.start),duration=range.end-range.start;syncLyrics();$('#play').textContent=media.paused?'▶':'Ⅱ';$('#elapsed').textContent=time(elapsed);$('#duration').textContent=time(duration);$('#seek').value=Number.isFinite(duration)&&duration?elapsed/duration*100:0;if(Date.now()-lastProgress>15000&&!media.paused){lastProgress=Date.now();report('Progress')}}
audio.onplay=()=>{if(mediaForControls()!==audio)return;$('#play').textContent='Ⅱ';report('Progress')};audio.onpause=()=>{if(mediaForControls()!==audio)return;$('#play').textContent='▶';report('Progress')};audio.onended=()=>{if(mediaForControls()!==audio)return;report('Stopped');next()};audio.onerror=()=>{if(current&&audio.error)playbackFailure()};audio.ontimeupdate=()=>{if(mediaForControls()===audio)updatePlaybackDisplay()};
document.addEventListener('keydown',e=>{if(e.target?.closest?.('[data-room-drop]'))return;if(['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)||dialog.open)return;if(e.key==='/'){e.preventDefault();$('#search').focus()}if(e.code==='Space'&&document.activeElement.tagName!=='BUTTON'){e.preventDefault();$('#play').click()}});document.addEventListener('error',e=>{if(e.target.tagName==='IMG'&&!e.target.dataset.videoThumb){if(typeof handleArtworkImageError==='function'&&handleArtworkImageError(e.target))return;e.target.remove()}},true);
if('mediaSession'in navigator){navigator.mediaSession.setActionHandler('play',()=>typeof smoothResume==='function'?smoothResume():playSource(playbackAttempt));navigator.mediaSession.setActionHandler('pause',()=>typeof smoothPause==='function'?smoothPause():mediaForControls().pause());navigator.mediaSession.setActionHandler('nexttrack',()=>next());navigator.mediaSession.setActionHandler('previoustrack',()=>next(-1));}
renderPlaylists();if(auth)loadLibrary().catch(e=>{toast(e.message);$('#status').textContent='Reconnect Jellyfin';$('#sync').textContent='CONNECTION FAILED';});document.addEventListener('visibilitychange',()=>{if(!document.hidden&&auth)loadLibrary().catch(()=>{$('#sync').textContent='REFRESH FAILED'})});

// Reuse the persistent player, without restarting audio.
const player=document.querySelector('.player'),expandPlayer=$('#expandPlayer');
function setPlayerExpanded(expanded){
  if(!expanded&&typeof closeMusicVideo==='function')closeMusicVideo(true);
  player.classList.toggle('expanded',expanded);
  document.body.classList.toggle('player-expanded',expanded);
  document.querySelector('aside').inert=expanded;
  document.querySelector('.shell').inert=expanded;
  expandPlayer.setAttribute('aria-expanded',String(expanded));
  expandPlayer.setAttribute('aria-label',expanded?'Collapse Now Playing':'Expand Now Playing');
  expandPlayer.title=expanded?'Collapse Now Playing (Escape)':'Expand Now Playing';
  expandPlayer.innerHTML=expanded
    ? '<svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24" style="position:absolute;inset:0;margin:auto;pointer-events:none" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8.5 12 15.5 19 8.5"/></svg>'
    : '⤢';
  if(expanded){player.setAttribute('role','dialog');player.setAttribute('aria-modal','true');}
  else{player.removeAttribute('role');player.removeAttribute('aria-modal');}
  expandPlayer.focus();
  if(typeof nowPlayingAppearanceChanged==='function')nowPlayingAppearanceChanged();
  if(typeof applyNowPanelLayout==='function')applyNowPanelLayout();
}
expandPlayer.onclick=()=>setPlayerExpanded(!player.classList.contains('expanded'));
$('#now').setAttribute('role','button');
$('#now').tabIndex=0;
$('#now').setAttribute('aria-label','Expand Now Playing');
$('#now').onclick=()=>{if(!player.classList.contains('expanded'))setPlayerExpanded(true)};
$('#now').addEventListener('keydown',e=>{if(e.key==='Enter'||e.code==='Space'){e.preventDefault();e.stopPropagation();if(!player.classList.contains('expanded'))setPlayerExpanded(true)}});
player.addEventListener('keydown',e=>{
  if(!player.classList.contains('expanded')||dialog.open)return;
  if(e.key==='Escape'){e.preventDefault();setPlayerExpanded(false);}
  if(e.key==='Tab'){
    const controls=[...player.querySelectorAll('button,input,[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length);
    const first=controls[0],last=controls[controls.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
  }
});
player.querySelector('[data-view="queue"]').addEventListener('click',()=>setPlayerExpanded(false));

let artistPage=null,artistRequest=0;
function artistIndex(){
  const map=new Map();
  for(const item of [...songs,...albums]){
    const entries=[...(item.ArtistItems||[]),...(item.AlbumArtists||[])];
    if(!entries.length)for(const name of item.Artists||[item.AlbumArtist].filter(Boolean))entries.push({Name:name,Id:''});
    for(const a of entries){const key=a.Id||a.Name;if(!map.has(key))map.set(key,{...a,Type:'MusicArtist',demo:item.demo});}
  }
  return [...map.values()].sort((a,b)=>a.Name.localeCompare(b.Name));
}
function artistLinks(item){return (item.ArtistItems?.length?item.ArtistItems:(item.Artists||[]).map(Name=>({Name,Id:''}))).map(a=>`<button class="artist-link" data-artist="${esc(a.Id||'')}" data-artist-name="${esc(a.Name)}">${esc(a.Name)}</button>`).join(', ')}
function render(){
  if(typeof updateAlbumColors==='function')updateAlbumColors();
  if(typeof Saga26!=='undefined')Saga26.enter();
  if(typeof SagaLive!=='undefined')SagaLive.load();
  render.capture?.();
  $('#main').classList.toggle('listening-room-page',view==='room'&&!$('#search').value.trim());
  $('#main').classList.toggle('artist-page',view==='artist'&&!$('#search').value.trim());
  $('#main').classList.toggle('release-page',!!$('#search').value.trim()||['album','playlist','care','import','songs','person','favorites','albums','artists','queue','shelf','search','mixes','journal','genres','videos','canvas','concerts'].includes(view));
  if($('#search').value.trim()||view==='search'){renderAdvancedSearch();return}
  if(view==='concerts')return SagaLive.draw();
  if(view==='videos')return Saga26.renderVideos();
  if(view==='genres')return Saga26.renderGenres();
  if(view==='canvas'){renderCanvasGallery();return}
  if(view==='room'){renderListeningRoom();return}
  if(view==='shelf'){renderShelf();return}
  if(view==='care'){renderCare();return}
  if(view==='import'){renderImport();return}
  if(view==='mixes'){renderMixes();return}
  if(view==='journal'){renderJournal();return}
  if(view==='queue'){renderQueue();return}
  if(view==='album'){renderAlbumPage();return}
  if(view==='playlist'){renderPlaylistPage();return}
  if(view==='songs'){renderAllSongs();return}
  if(view==='favorites'){renderFavorites();return}
  if(view==='albums'){renderAlbumsPage();return}
  if(view==='person'){renderCreditPage();return}
  if(view==='artists'||view==='artist'){
    document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view==='artists'));
    $('#crumb').textContent=view==='artists'?'Artists':artistPage?.item.Name||'Artist';
    if(view==='artists'){const list=artistIndex();$('#main').innerHTML=pageHero({title:'Artists',lead:'The voices of your library.',meta:[`${list.length.toLocaleString()} ${list.length===1?'artist':'artists'}`,!auth?'Sample library':'']})+pageBody(tileToolbar('artists',list.length)+`<div class="cards artist-grid tile-grid" ${tileGridAttrs('artists')}>${list.map(a=>`<button class="card" data-artist="${esc(a.Id)}" data-artist-name="${esc(a.Name)}">${art(a)}<b>${esc(a.Name)}</b><small>Artist</small></button>`).join('')||'<p>No artists found in your library.</p>'}</div>`);return}
    if(!artistPage){$('#main').innerHTML='<p role="status">Loading artist…</p>';return}
    renderArtistPage();
    return;
  }
  renderBase();

}
async function openArtist(id,name){
  const request=++artistRequest,session=auth;
  dialog.close();setPlayerExpanded(false);view='artist';$('#search').value='';artistPage=null;render();
  const matches=s=>(s.ArtistItems||[]).some(a=>id&&a.Id===id)||(s.AlbumArtists||[]).some(a=>id&&a.Id===id)||(s.Artists||[]).includes(name)||s.AlbumArtist===name;
  let logo=null,item={Name:name,Id:id,demo:!auth},records=albums.filter(matches),items=songs.filter(matches),error='';
  if(auth)try{
    item=await api(id?'/Users/'+auth.user+'/Items/'+encodeURIComponent(id):'/Artists/'+encodeURIComponent(name),{query:{UserId:auth.user}});
    if(request!==artistRequest||auth!==session||view!=='artist')return;
    logo=loadArtistLogo(item);
    [records,items]=await Promise.all([allItems({IncludeItemTypes:'MusicAlbum',ArtistIds:item.Id,SortBy:'ProductionYear,SortName',SortOrder:'Descending'}),allItems({IncludeItemTypes:'Audio',ArtistIds:item.Id,SortBy:'Album,IndexNumber'})]);
  }catch(e){error='Artist details could not be loaded. Showing matching items from your library. '+e.message}
  if(request!==artistRequest||auth!==session||view!=='artist')return;
  // Keep album cards resolvable by the existing album navigation.
  for(const album of records)if(!albums.some(a=>a.Id===album.Id))albums.push(album);
  for(const song of items)if(!songs.some(s=>s.Id===song.Id))songs.push(song);
  artistPage={item,logo,records,tracks:items,error,allSongs:false,newestFirst:false};render();
}
async function savePlaylistDescription(id,description){
  const item=await api('/Users/'+auth.user+'/Items/'+encodeURIComponent(id));
  await api('/Items/'+encodeURIComponent(id),{method:'POST',body:{...item,Overview:description}});
}
async function uploadPlaylistCover(id,file,session=auth){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('Choose a JPG, PNG, or WebP image up to 5 MB.');
  const encoded=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('Could not read this image.'));reader.readAsDataURL(file)});
  if(auth!==session)throw Error('Your connection changed. Reopen the cover editor.');
  const r=await fetch(session.server+'/Items/'+encodeURIComponent(id)+'/Images/Primary',{method:'POST',headers:{Authorization:`MediaBrowser Client="Saga", Device="Browser", DeviceId="${device}", Version="1.0.0", Token="${auth.token}"`,'Content-Type':file.type},body:encoded,signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error(r.status===403?'Jellyfin denied the cover update. Your account needs permission to edit images.':`Cover upload failed (HTTP ${r.status}).`);
}
function editPlaylist(){
  const p=activePlaylist;
  modal(`<h2>Edit playlist</h2><form id="playlistDetails"><label for="playlistName">Name</label><input id="playlistName" name="title" required maxlength="150" value="${esc(p.Name)}"><label for="playlistDescription">Description</label><textarea id="playlistDescription" name="description" rows="4" maxlength="10000">${esc(p.Overview||'')}</textarea><label for="playlistCover">Cover image</label><input id="playlistCover" name="cover" type="file" accept="image/jpeg,image/png,image/webp"><p>JPG, PNG, or WebP, up to 5 MB. Descriptions and covers require Jellyfin metadata editing permission.</p><div id="playlistSaveStatus" role="status"></div><div class="row"><button class="primary" type="submit">Save to Jellyfin</button></div></form>`);
  $('#playlistDetails').onsubmit=async e=>{
    e.preventDefault();const f=e.target,button=f.querySelector('[type=submit]'),status=$('#playlistSaveStatus'),name=f.elements.title.value.trim(),description=f.elements.description.value,file=f.elements.cover.files[0];
    if(!name)return;
    if(file&&(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)){status.textContent='Choose a JPG, PNG, or WebP image up to 5 MB.';return}
    button.disabled=true;let saved=[];
    try{
      if(name!==p.Name){await api('/Playlists/'+encodeURIComponent(p.Id),{method:'POST',body:{Name:name}});p.Name=name;saved.push('name')}
      if(description!==(p.Overview||'')){await savePlaylistDescription(p.Id,description);p.Overview=description;saved.push('description')}
      if(file){await uploadPlaylistCover(p.Id,file);saved.push('cover');f.elements.cover.value=''}
      status.textContent='Saved to Jellyfin.';$('#sync').textContent='SAVED TO JELLYFIN';
      await openPlaylist(p.Id);const pos=playlists.findIndex(x=>x.Id===p.Id);if(pos>=0)playlists[pos]=activePlaylist;renderPlaylists();dialog.close();toast('Playlist updated in Jellyfin.');
    }catch(err){status.textContent=(saved.length?'Saved '+saved.join(', ')+'. Remaining changes failed: ':'Changes not saved: ')+err.message;$('#sync').textContent='PLAYLIST UPDATE INCOMPLETE';render();renderPlaylists()}
    finally{button.disabled=false}
  };
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-artist]');if(b)openArtist(b.dataset.artist,b.dataset.artistName)});
render();

function releaseStamp(item){
  const date=Date.parse(item.PremiereDate||'');
  if(Number.isFinite(date))return date;
  return Number(item.ProductionYear)>0?Date.UTC(Number(item.ProductionYear),0,1):null;
}
function releaseYear(item){const stamp=releaseStamp(item);return stamp===null?'Year unknown':String(new Date(stamp).getUTCFullYear())}
function releaseOrder(records,newest=false){return [...records].sort((a,b)=>{const x=releaseStamp(a),y=releaseStamp(b);return x===null&&y===null?a.Name.localeCompare(b.Name):x===null?1:y===null?-1:(newest?y-x:x-y)||a.Name.localeCompare(b.Name)})}
function artistHighlights(items){
  const played=items.filter(s=>Number(s.UserData?.PlayCount)>0).sort((a,b)=>Number(b.UserData.PlayCount)-Number(a.UserData.PlayCount)||a.Name.localeCompare(b.Name));
  if(played.length)return {title:'Your most played',note:'Your Jellyfin listening history',items:played,counted:true};
  const favorites=items.filter(s=>s.UserData?.IsFavorite);
  if(favorites.length)return {title:'Your favorites',note:'The songs you saved in Jellyfin',items:favorites,counted:false};
  return {title:'Start exploring',note:'No listening history yet. Pick a song to begin.',items:[...items],counted:false};
}
// Matching object-position and transform-origin keeps the focal point stable at any zoom.
function setupArtistCrop(stage,item){
  const image=stage?.querySelector('.artist-banner-image');
  if(!image||!auth||!item.Id||item.demo)return;
  const key='saga-artist-crop-v1:'+JSON.stringify([auth.server,auth.user,item.Id]);
  const defaults={x:50,y:25,zoom:1};
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  let saved=defaults, draft, drag=null;
  try{
    const v=JSON.parse(localStorage.getItem(key));
    if(v&&[v.x,v.y,v.zoom].every(Number.isFinite)){
      saved={x:clamp(v.x,0,100),y:clamp(v.y,0,100),zoom:clamp(v.zoom,1,2)};
    }
  }catch{}
  function paint(crop){
    const focus=crop.x+'% '+crop.y+'%';
    image.style.objectPosition=focus;
    image.style.transformOrigin=focus;
    image.style.transform='scale('+crop.zoom+')';
  }
  paint(saved);
  function ready(){
    if(!stage.isConnected||!image.naturalWidth)return;
    const edit=document.createElement('button');
    edit.className='chip artist-crop-edit';
    edit.textContent='✎ Adjust crop';
    stage.append(edit);
    edit.onclick=()=>{
      draft={...saved};
      edit.hidden=true;
      const surface=document.createElement('div');
      surface.className='artist-crop-surface';
      surface.tabIndex=0;
      surface.setAttribute('role','group');
      surface.setAttribute('aria-label','Drag the photo or use arrow keys to move it. Escape cancels.');
      stage.append(surface);
      const bar=document.createElement('div');
      bar.className='artist-crop-bar';
      bar.innerHTML='<span role="status">Drag photo or use arrow keys</span><label>Zoom <input type="range" min="100" max="200" step="1"><output></output></label><button class="chip" data-reset>Reset</button><button class="chip" data-cancel>Cancel</button><button class="chip" data-save>Save</button>';
      stage.after(bar);
      const slider=bar.querySelector('input'),status=bar.querySelector('span');
      function preview(){
        paint(draft);
        slider.value=Math.round(draft.zoom*100);
        bar.querySelector('output').textContent=slider.value+'%';
      }
      function close(){
        drag=null;
        paint(saved);
        surface.remove();
        bar.remove();
        edit.hidden=false;
        edit.focus({preventScroll:true});
      }
      function save(){
        try{
          if(draft.x===defaults.x&&draft.y===defaults.y&&draft.zoom===1)localStorage.removeItem(key);
          else localStorage.setItem(key,JSON.stringify(draft));
        }catch{status.textContent='Cannot save. Check local storage.';return}
        saved={...draft};
        close();
      }
      function move(origin,dx,dy){
        const w=image.clientWidth,h=image.clientHeight;
        const scale=Math.max(w/image.naturalWidth,h/image.naturalHeight)*draft.zoom;
        const extraX=image.naturalWidth*scale-w,extraY=image.naturalHeight*scale-h;
        if(extraX>0.5)draft.x=clamp(origin.x-100*dx/extraX,0,100);
        if(extraY>0.5)draft.y=clamp(origin.y-100*dy/extraY,0,100);
        preview();
      }
      surface.onpointerdown=e=>{
        if(e.button!==0||drag)return;
        surface.focus({preventScroll:true});
        surface.setPointerCapture(e.pointerId);
        drag={id:e.pointerId,left:e.clientX,top:e.clientY,...draft};
      };
      surface.onpointermove=e=>{
        if(drag?.id===e.pointerId)move(drag,e.clientX-drag.left,e.clientY-drag.top);
      };
      surface.onlostpointercapture=surface.onpointercancel=surface.onpointerup=e=>{
        if(drag?.id===e.pointerId)drag=null;
      };
      surface.onkeydown=e=>{
        const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
        if(dir){
          e.preventDefault();
          const step=e.shiftKey?25:5;
          move(draft,dir[0]*step,dir[1]*step);
        }
        if(e.key==='Enter'){e.preventDefault();save()}
        if(e.key==='Escape'){e.preventDefault();close()}
      };
      bar.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();close()}};
      slider.oninput=()=>{draft.zoom=Number(slider.value)/100;preview()};
      bar.querySelector('[data-reset]').onclick=()=>{draft={...defaults};preview()};
      bar.querySelector('[data-cancel]').onclick=close;
      bar.querySelector('[data-save]').onclick=save;
      preview();
      surface.focus({preventScroll:true});
    };
  }
  if(image.complete)ready();
  else image.addEventListener('load',ready,{once:true});
}
function artistBanner(item){
  if(!auth||item.demo)return '';
  const backdrop=item.BackdropImageTags?.[0],primary=item.ImageTags?.Primary;
  if(!backdrop&&!primary)return '';
  const source=endpoint('/Items/'+encodeURIComponent(item.Id)+'/Images/'+(backdrop?'Backdrop/0':'Primary'),{maxWidth:1920,quality:90,tag:backdrop||primary,api_key:auth.token});
  return `<img class="artist-banner-image ${backdrop?'':'portrait-source'}" src="${esc(source)}" alt="${esc(item.Name)}" fetchpriority="high">`;
}
// Start the logo alongside the discography and reuse it across page redraws.
function loadArtistLogo(item){
  const tag=item.ImageTags?.Logo;
  if(!auth||item.demo||!item.Id||!tag)return null;
  return new Promise(resolve=>{
    const logo=new Image();
    logo.className='artist-logo';
    logo.alt=item.Name;
    const finish=image=>{
      clearTimeout(timer);
      logo.onload=logo.onerror=null;
      resolve(image);
    };
    const timer=setTimeout(()=>finish(null),10000);
    logo.onload=()=>finish(logo.naturalWidth?logo:null);
    logo.onerror=()=>finish(null);
    logo.src=endpoint('/Items/'+encodeURIComponent(item.Id)+'/Images/Logo',{
      maxWidth:1400,tag,api_key:auth.token
    });
  });
}
function showArtistLogo(page,heading){
  if(!page.logo||!heading)return;
  // Reserve the title line without painting a temporary band name.
  heading.setAttribute('aria-label',page.item.Name);
  heading.style.minHeight='1.04em';
  page.logo.then(image=>{
    if(!heading.isConnected||artistPage!==page)return;
    heading.style.minHeight='';
    if(image)heading.replaceChildren(image);
    else heading.textContent=page.item.Name;
  });
}
function discographyCard(record){return `<button class="card" data-album="${esc(record.Id)}">${art(record)}<b>${esc(record.Name)}</b><small>${releaseYear(record)} · Album</small></button>`}
function renderArtistPage(){
  const {item,records,tracks:items,error,allSongs,newestFirst}=artistPage;
  const ordered=releaseOrder(records,newestFirst),highlights=artistHighlights(items);
  const visible=allSongs?items:highlights.items.slice(0,5);
  const latest=releaseOrder(records,true).find(a=>releaseStamp(a)!==null);
  const unplayed=items.filter(s=>!s.UserData?.Played&&!(Number(s.UserData?.PlayCount)>0));
  const discovery=unplayed.find(s=>s.AlbumId!==latest?.Id)||unplayed[0];
  const totalPlays=items.reduce((n,s)=>n+Math.max(0,Number(s.UserData?.PlayCount)||0),0);
  const banner=artistBanner(item);
  // One track list owns currentList; artist-wide actions use artistPage.tracks.
  let list=tracks(visible);
  if(!allSongs&&highlights.counted){list=list.replace('<span class="albumcol">ALBUM</span>','<span class="albumcol">YOUR PLAYS</span>');visible.forEach(s=>{list=list.replace(`<span class="albumcol">${esc(s.Album||'—')}</span>`,`<span class="albumcol">${Number(s.UserData.PlayCount).toLocaleString()} plays</span>`)})}
  $('#main').innerHTML=`<section class="artist-stage ${banner?'has-band-image':'no-band-image'}">${banner}<span class="stage-rune" aria-hidden="true">ᛋ</span><button class="artist-back chip" data-view="artists">← Artists</button><div class="artist-identity"><span class="eyebrow">FROM YOUR JELLYFIN LIBRARY</span><h1>${artistPage.logo?'':esc(item.Name)}</h1><p>${records.length} albums <span>·</span> ${items.length} songs <span>·</span> ${totalPlays.toLocaleString()} plays by you</p></div></section><div class="artist-content"><div class="artist-actions"><button class="artist-play primary" id="playArtist" aria-label="Play all songs by ${esc(item.Name)}" ${items.length?'':'disabled'}>▶</button><button class="chip" id="shuffleArtist" ${items.length?'':'disabled'}>⤨ Shuffle artist</button><a class="chip artist-about-link" href="#artistAbout">About the artist ↓</a></div>${error?`<p role="status" class="error">${esc(error)}</p>`:''}<div class="artist-feature-grid"><section class="artist-list"><div class="sectionhead"><h2>${allSongs?'All songs':highlights.title}</h2></div><p class="subtext">${allSongs?'Every track by this artist in your library':highlights.note}</p>${list}${items.length?`<button class="artist-show-all" id="artistShowAll">${allSongs?'Show highlights':'See all '+items.length+' songs'} ${allSongs?'↑':'↓'}</button>`:''}</section><div class="artist-rail"><section><h2>Latest in your library</h2>${latest?`<button class="latest-record" data-album="${esc(latest.Id)}">${art(latest)}<span><b>${esc(latest.Name)}</b><small>${releaseYear(latest)} · Latest dated album</small></span></button>`:'<p class="subtext">Add release dates in Jellyfin to highlight the latest album.</p>'}</section><section class="discovery-panel"><span class="eyebrow">STILL TO DISCOVER</span>${discovery?`<h2>A new chapter awaits.</h2><p>${unplayed.length} songs without a recorded play.</p><button class="discovery-track" id="artistDiscover">${art(discovery)}<span><b>${esc(discovery.Name)}</b><small>${esc(discovery.Album||'Play something new')} · ▶</small></span></button>`:'<h2>You know this collection.</h2><p>No unplayed tracks remain in your Jellyfin history. Revisit a favorite or shuffle the artist.</p>'}</section></div></div><section class="discography"><div class="sectionhead"><div><h2>Discography</h2><p class="subtext">${newestFirst?'Newest to oldest':'Oldest to newest'} · Undated albums appear last</p></div><button class="chip" id="artistReleaseOrder">${newestFirst?'Oldest first ↑':'Newest first ↓'}</button></div><div class="cards artist-albums">${ordered.map(discographyCard).join('')||'<p>No albums in your library yet.</p>'}</div></section>${SagaLive.artist(item)}<section id="artistVideos"></section><section class="artist-about" id="artistAbout"><span class="eyebrow">BEHIND THE MUSIC</span><h2>About ${esc(item.Name)}</h2><p class="description">${esc(item.Overview||'No biography is available for this artist. Add or refresh the artist metadata in Jellyfin to display it here.')}</p>${item.Genres?.length?`<div class="artist-genres">${item.Genres.map(g=>`<span>${esc(g)}</span>`).join('')}</div>`:''}<p class="subtext">${records.length} albums · ${items.length} songs in your collection</p>${!banner?'<p class="subtext">Add a backdrop image to this artist in Jellyfin to fill the banner.</p>':''}</section></div>`;
  Saga26.artistVideos(item);
  setupArtistCrop($('#main .artist-stage'),item);
  showArtistLogo(artistPage,$('#main .artist-identity h1'));
  artistPage.discovery=discovery;
}
document.addEventListener('click',e=>{
  const id=e.target.closest('button')?.id;
  if(!artistPage||view!=='artist')return;
  if(id==='artistShowAll'){artistPage.allSongs=!artistPage.allSongs;render()}
  if(id==='artistReleaseOrder'){artistPage.newestFirst=!artistPage.newestFirst;render()}
  if(id==='playArtist')start(artistPage.tracks);
  if(id==='shuffleArtist'){const list=[...artistPage.tracks];for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]]}start(list)}
  if(id==='artistDiscover'&&artistPage.discovery)start([artistPage.discovery]);
});
