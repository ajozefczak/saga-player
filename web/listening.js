'use strict';
// Album and queue views share Saga's existing audio element and Jellyfin connection.
let albumPage=null,albumRequest=0,dragQueueIndex=null;
function shuffleUpcoming(){for(let i=queue.length-1;i>index+1;i--){const j=index+1+Math.floor(Math.random()*(i-index));[queue[i],queue[j]]=[queue[j],queue[i]]}}
function addToQueue(song,playNext=false){
  if(!song)return;if(needConnection())return;
  queue.splice(playNext?Math.max(0,index+1):queue.length,0,song);
  if(view==='queue')render();toast(playNext?'Playing next.':'Added to the queue.');
}
function moveQueued(from,to){
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<=index||to<=index||from>=queue.length||to>=queue.length||from<0||to<0)return false;
  queue.splice(to,0,queue.splice(from,1)[0]);return true;
}
function removeQueued(at){if(!Number.isInteger(at)||at<=index||at<0||at>=queue.length)return false;queue.splice(at,1);return true}
function renderQueue(){
  $('#crumb').textContent='Play queue';document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view==='queue'));
  const queueLeft=queue.slice(Math.max(0,index+1)).reduce((n,s)=>n+(s.RunTimeTicks||0),0)/1e7;$('#main').innerHTML=pageHero({eyebrow:'NOW LISTENING',title:'Your play queue',lead:'This session’s listening order. Saving creates a playlist in Jellyfin.',meta:[`${queue.length} ${queue.length===1?'song':'songs'}`,`${Math.max(0,queue.length-index-1)} up next`,queueLeft?releaseDuration(queueLeft)+' to go':'']})+`<div class="release-content page-content"><div class="release-toolbar"><button class="release-tool" id="saveQueue" ${queue.length?'':'disabled'}><span aria-hidden="true">＋</span> Save as playlist</button></div><div class="queue-toolbar"><span>${Math.max(0,queue.length-index-1)} songs up next</span><button class="chip" id="clearUpcoming" ${queue.length>index+1?'':'disabled'}>Clear upcoming</button></div>${SagaLive.localLists()}<div id="queueRows">${queue.map((song,i)=>`<div class="queue-row ${i===index?'queue-current':''}" data-queue-row="${i}" ${i>index?'draggable="true"':''}><span class="queue-grip" aria-hidden="true">${i===index?'▶':i<index?'✓':'⠿'}</span>${art(song)}<div class="queue-song"><button data-queue-play="${i}">${esc(song.Name)}</button><small>${esc(song.Artists?.join(', ')||'Unknown artist')} · ${i===index?'Now playing':i<index?'Played':'Up next'}</small></div><span class="queue-time">${time((song.RunTimeTicks||0)/1e7)}</span><div class="queue-tools">${i>index?`<button data-queue-up="${i}" aria-label="Move ${esc(song.Name)} up" ${i===index+1?'disabled':''}>↑</button><button data-queue-down="${i}" aria-label="Move ${esc(song.Name)} down" ${i===queue.length-1?'disabled':''}>↓</button><button data-queue-remove="${i}" aria-label="Remove ${esc(song.Name)}">×</button>`:'<span class="subtext">'+(i===index?'Playing':'History')+'</span>'}</div></div>`).join('')||'<div class="empty">Your queue is empty. Play an album or use a song’s ⋯ menu to add tracks.</div>'}</div><p id="queueNotice" role="status" class="subtext">Drag upcoming tracks to reorder, or use the arrow buttons.</p></div>`;
}
function saveQueue(){
  if(needConnection()||!queue.length)return;const snapshot=queue.map(s=>s.Id);
  modal(`<h2>Save this queue</h2><p>${snapshot.length} songs, in the current order. This creates a new Jellyfin playlist.</p><form id="saveQueueForm"><label for="queueTitle">Playlist name</label><input id="queueTitle" name="title" required maxlength="150" placeholder="Tonight’s saga"><p class="error" id="queueSaveError" role="alert"></p><div class="row"><button class="primary">Save to Jellyfin</button></div></form>`);
  $('#saveQueueForm').onsubmit=async e=>{e.preventDefault();const name=e.target.elements.title.value.trim();if(!name)return;const b=e.target.querySelector('button');b.disabled=true;
    try{await api('/Playlists',{method:'POST',body:{Name:name,UserId:auth.user,MediaType:'Audio',IsPublic:false,Ids:snapshot}});dialog.close();toast('Queue saved as a Jellyfin playlist.');loadLibrary().catch(()=>toast('Playlist saved. Reconnect to refresh the sidebar.'))}catch(err){$('#queueSaveError').textContent=err.message;b.disabled=false}
  };
}
function sortAlbumTracks(items){return [...items].sort((a,b)=>(a.ParentIndexNumber||1)-(b.ParentIndexNumber||1)||(a.IndexNumber??1e9)-(b.IndexNumber??1e9)||a.Name.localeCompare(b.Name))}
async function openAlbum(id){
  const token=++albumRequest,session=auth;view='album';$('#search').value='';
  const seed=albums.find(a=>a.Id===id)||{Id:id,Name:'Album'};
  render.album=seed;albumPage={item:seed,items:sortAlbumTracks(songs.filter(s=>s.AlbumId===id||(s.demo&&s.Album===seed.Name))),loading:!!auth,error:''};render();
  if(!auth||seed.demo)return;
  try{
    const [item,items]=await Promise.all([api('/Users/'+auth.user+'/Items/'+encodeURIComponent(id)),allItems({ParentId:id,IncludeItemTypes:'Audio',SortBy:'ParentIndexNumber,IndexNumber',Fields:'People,Studios,Genres,Overview,MediaStreams'})]);
    if(token!==albumRequest||session!==auth||view!=='album')return;
    albumPage={item,items:sortAlbumTracks(items),loading:false,error:''};render.album=item;render();
  }catch(err){if(token!==albumRequest||session!==auth||view!=='album')return;albumPage.loading=false;albumPage.error='Could not load full album details. '+err.message;render()}
}
function albumCredits(item,items){const map=new Map();for(const entry of [item,...items])for(const person of entry.People||[]){const role=person.Role||person.Type||'Contributor';map.set(person.Name+'|'+role,{Name:person.Name,Role:role,Id:person.Id||''})}return [...map.values()]}
function releaseKind(item){const type=String(item.AlbumReleaseType||'').toLowerCase();if(type.includes('single'))return 'Single';if(type==='ep')return 'EP';return 'Album'}
function releaseDuration(seconds){const minutes=Math.floor(seconds/60);return minutes>=60?`${Math.floor(minutes/60)} hr ${minutes%60} min`:`${minutes} min`}
function renderAlbumPage(){
  $('#crumb').textContent=albumPage?.item.Name||'Album';document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view==='albums'));
  if(!albumPage){$('#main').innerHTML='<p>Select an album to see its liner notes.</p>';return}
  const {item,items,loading,error}=albumPage;currentList=items;
  const total=items.reduce((n,s)=>n+(s.RunTimeTicks||0),0)/1e7,completeDuration=items.length>0&&items.every(s=>s.RunTimeTicks>0),credits=albumCredits(item,items);
  const validDate=Number.isFinite(Date.parse(item.PremiereDate||'')),year=item.ProductionYear||(validDate?new Date(item.PremiereDate).getUTCFullYear():null);
  const date=validDate?new Date(item.PremiereDate).toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'}):year||'Release date unavailable';
  const multipleDiscs=new Set(items.map(s=>s.ParentIndexNumber||1)).size>1;
  let disc=null;const rows=items.map((s,i)=>{const n=s.ParentIndexNumber||1,heading=multipleDiscs&&n!==disc?`<h3 class="disc-label">Disc ${n}</h3>`:'';disc=n;const plays=s.UserData?.PlayCount;return heading+`<div class="album-track"><button class="release-track-number" data-track="${i}" aria-label="Play ${esc(s.Name)}">${esc(s.IndexNumber??i+1)}</button><div class="release-track-title"><button class="track-name" data-track="${i}">${esc(s.Name)}</button><small>${artistLinks(s)||'Unknown artist'} ${Saga26.badge(s)}</small></div><span class="release-plays">${Number.isFinite(plays)?plays.toLocaleString():'—'}</span><span class="release-time">${s.RunTimeTicks?time(s.RunTimeTicks/1e7):'—'}</span><button class="release-favorite ${s.UserData?.IsFavorite?'liked':''}" data-fav="${i}" aria-label="Toggle favorite for ${esc(s.Name)}">${s.UserData?.IsFavorite?'♥':'♡'}</button><button data-menu="${i}" aria-label="Options for ${esc(s.Name)}">⋯</button></div>`}).join('');
  $('#main').innerHTML=`<section class="release-hero"><button class="release-back" data-view="albums">← Albums & singles</button><div class="album-cover-hero">${art(item)}<div class="release-heading"><span class="release-type">${releaseKind(item)}</span><h1>${esc(item.Name)}</h1><div class="release-meta"><span class="release-artist">${artistLinks({...item,ArtistItems:item.AlbumArtists||item.ArtistItems,Artists:[item.AlbumArtist].filter(Boolean)})||'Unknown artist'}</span>${year?`<span>· ${esc(year)}</span>`:''}<span>· ${items.length} ${items.length===1?'song':'songs'}</span>${total?`<span>· ${releaseDuration(total)}${completeDuration?'':' known duration'}</span>`:''}</div></div></div></section><div class="release-content"><div class="release-toolbar"><button class="release-play" id="playAll" aria-label="Play ${esc(item.Name)}" title="Play release" ${items.length?'':'disabled'}>▶</button><button class="release-tool" id="queueAlbum" title="Add release to queue" ${items.length?'':'disabled'}><span aria-hidden="true">＋</span> Add to queue</button><button class="release-tool" id="pinAlbum" title="Add or edit this album on your shelf"><span aria-hidden="true">▤</span> Album shelf</button><a class="release-notes-link" href="#releaseNotes">Liner notes ↓</a></div>${loading?'<p role="status">Loading track list and liner notes…</p>':''}${error?`<p class="error" role="status">${esc(error)}</p><button class="chip" id="retryAlbum">Retry details</button>`:''}<div class="album-body"><section aria-label="Track list"><div class="release-table-head" aria-hidden="true"><span>#</span><span>Title</span><span class="release-plays" title="Your play counts from Jellyfin">Your plays</span><span class="release-time">Time</span><span></span><span></span></div>${rows||'<p class="empty">No tracks available.</p>'}</section><section class="liner-notes" id="releaseNotes"><div class="release-footer"><p>${esc(date)}</p>${item.Studios?.length?`<p>${item.Studios.map(s=>esc(s.Name)).join(' · ')}</p>`:''}<p class="subtext">Your play counts and release details come from Jellyfin.</p></div><div class="release-note-grid"><div><span class="eyebrow">LINER NOTES</span><h2>Behind the record</h2><p class="description">${esc(item.Overview||'No album notes supplied by Jellyfin.')}</p>${item.Genres?.length?`<h3>Genres</h3><p>${item.Genres.map(esc).join(' · ')}</p>`:''}</div><div><h3>Credits</h3>${credits.length?`<dl class="credit-list">${credits.map(p=>`<dt>${creditButton(p,p.Role)}</dt><dd>${esc(p.Role)}</dd>`).join('')}</dl><p class="subtext">Choose a name to find their other recordings in your collection.</p>`:'<p>No contributor credits supplied by Jellyfin. Producer, composer and musician names appear here when your files or Jellyfin metadata include them.</p>'}</div></div></section></div></div>`;
}

function collectionRows(items,note=null){return items.map((s,i)=>`<div class="album-track playlist-track"><button class="release-track-number" data-track="${i}" aria-label="Play ${esc(s.Name)}">${i+1}</button><div class="playlist-track-title">${art(s)}<div class="release-track-title"><button class="track-name" data-track="${i}">${esc(s.Name)}</button><small>${artistLinks(s)||'Unknown artist'}${note?note(s):''} ${Saga26.badge(s)}</small></div></div><span class="playlist-track-album">${s.AlbumId?`<button data-album="${esc(s.AlbumId)}" title="Open ${esc(s.Album||'album')}">${esc(s.Album||'View album')}</button>`:esc(s.Album||'—')}</span><span class="release-time">${s.RunTimeTicks?time(s.RunTimeTicks/1e7):'—'}</span><button class="release-favorite ${s.UserData?.IsFavorite?'liked':''}" data-fav="${i}" aria-label="Toggle favorite for ${esc(s.Name)}">${s.UserData?.IsFavorite?'♥':'♡'}</button><button data-menu="${i}" aria-label="Options for ${esc(s.Name)}">⋯</button></div>`).join('')}
function songTable(items,label,empty='<div class="empty">No songs here yet.</div>',note=null){currentList=items;return `<section class="songs-table" aria-label="${esc(label)}" style="--num-col:${Math.max(28,String(items.length).length*9+6)}px"><div class="release-table-head playlist-table-head" aria-hidden="true"><span>#</span><span>Title</span><span class="playlist-track-album">Album</span><span class="release-time">Time</span><span></span><span></span></div>${collectionRows(items,note)||empty}</section>`}
function songStats(items){const total=items.reduce((n,s)=>n+(s.RunTimeTicks||0),0)/1e7,complete=items.length>0&&items.every(s=>s.RunTimeTicks>0),artists=new Set(items.flatMap(s=>s.Artists||[])).size;return [`${items.length.toLocaleString()} ${items.length===1?'song':'songs'}`,artists?`${artists.toLocaleString()} ${artists===1?'artist':'artists'}`:'',total?`${releaseDuration(total)}${complete?'':' known duration'}`:'',!auth?'Sample library':'']}
function playToolbar(items,extra=''){return `<div class="release-toolbar"><button class="release-play" id="playAll" aria-label="Play all" title="Play all" ${items.length?'':'disabled'}>▶</button><button class="release-tool" id="shuffleAllSongs" ${items.length?'':'disabled'}><span aria-hidden="true">⤨</span> Shuffle all</button>${extra}</div>`}
function renderSongCollection(key,title,lead,items,empty){
 $('#crumb').textContent=title;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===key));
 $('#main').innerHTML=pageHero({title,lead,meta:songStats(items)})+pageBody(playToolbar(items)+songTable(items,title,empty));
}
function renderAllSongs(){renderSongCollection('songs','All songs','Every track in your library, from A to Z.',songs)}
function renderFavorites(){renderSongCollection('favorites','Favorites','The songs you saved with ♡, synced with Jellyfin.',songs.filter(s=>s.UserData?.IsFavorite),'<div class="empty">No favorites yet. Tap ♡ next to any song to keep it here.</div>')}
function renderAlbumsPage(){
 $('#crumb').textContent='Albums';document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view==='albums'));
 const artists=new Set(albums.map(a=>a.AlbumArtist).filter(Boolean)).size;
 $('#main').innerHTML=pageHero({title:'Albums',lead:'Every record in your collection, newest additions first.',meta:[`${albums.length.toLocaleString()} ${albums.length===1?'album':'albums'}`,artists?`${artists.toLocaleString()} ${artists===1?'artist':'artists'}`:'',!auth?'Sample library':'']})+pageBody(tileToolbar('albums',albums.length)+`<div class="cards tile-grid" ${tileGridAttrs('albums')}>${albums.map(card).join('')||'<p class="empty">No albums found.</p>'}</div>`);
}
document.addEventListener('click',e=>{if(!e.target.closest('#shuffleAllSongs')||!currentList.length||needConnection())return;if(!shuffle)$('#shuffle').click();start(currentList,Math.floor(Math.random()*currentList.length))});

function renderPlaylistPage(){
 const item=activePlaylist,items=render.playlistItems||[];currentList=items;
 $('#crumb').textContent=item?.Name||'Playlist';document.querySelectorAll('nav button').forEach(b=>b.classList.remove('active'));
 if(!item){$('#main').innerHTML='<p class="empty">Choose a playlist from your sidebar.</p>';return}
 const total=items.reduce((n,s)=>n+(s.RunTimeTicks||0),0)/1e7,complete=items.length>0&&items.every(s=>s.RunTimeTicks>0);
 const rows=collectionRows(items);
 $('#main').innerHTML=`<section class="release-hero playlist-release-hero"><button class="release-back" data-view="home">← Your library</button><div class="album-cover-hero">${art(item)}<div class="release-heading"><span class="release-type">Playlist</span><h1>${esc(item.Name)}</h1>${item.Overview?`<p class="description playlist-description">${esc(item.Overview)}</p>`:'<p class="playlist-description subtext">Add your story with Edit playlist.</p>'}<div class="release-meta"><span>Jellyfin collection</span><span>· ${items.length} ${items.length===1?'song':'songs'}</span>${total?`<span>· ${releaseDuration(total)}${complete?'':' known duration'}</span>`:''}</div></div></div></section><div class="release-content playlist-content"><div class="release-toolbar"><button class="release-play" id="playAll" aria-label="Play ${esc(item.Name)}" title="Play playlist" ${items.length?'':'disabled'}>▶</button><button class="release-tool" id="addSongs"><span aria-hidden="true">＋</span> Add songs</button><button class="release-tool" id="rename"><span aria-hidden="true">✎</span> Edit playlist</button><button class="release-tool" id="sequencePlaylist" ${items.length?'':'disabled'}><span aria-hidden="true">☷</span> Sequence playlist</button><button class="release-tool" id="coverWorkshop"><span aria-hidden="true">▧</span> Cover workshop</button></div><section aria-label="Playlist tracks"><div class="release-table-head playlist-table-head" aria-hidden="true"><span>#</span><span>Title</span><span class="playlist-track-album">Album</span><span class="release-time">Time</span><span></span><span></span></div>${rows||'<div class="empty"><h2>Your next saga starts here.</h2><p>Choose Add songs, then use a song’s ⋯ menu to add it to this playlist.</p></div>'}</section><p class="playlist-footnote">${items.length?'Your playlist order, synced with Jellyfin. Use a song’s ⋯ menu to add or remove tracks.':'Changes are saved to Jellyfin.'}</p></div>`;
}

// Lyrics are read from the user's server only; loading never blocks playback.
let lyricsState={lines:[],synced:false},lyricsRequest=0,lyricsActive=-2,lyricsFollow=true,lyricsSong=null;
function normalizeLyrics(data){
  const offset=Number(data?.Metadata?.Offset)||0;
  const source=Array.isArray(data?.Lyrics)?data.Lyrics:[];
  const synced=data?.Metadata?.IsSynced!==false&&source.some(l=>Number.isFinite(l.Start));
  const lines=source.map(l=>({text:String(l.Text??''),seconds:Number.isFinite(l.Start)?Math.max(0,(l.Start-offset)/1e7):null}));
  if(synced)lines.sort((a,b)=>(a.seconds??Infinity)-(b.seconds??Infinity));
  return {lines,synced};
}
function lyricIndexAt(lines,seconds){let active=-1;for(let i=0;i<lines.length;i++){if(lines[i].seconds!==null&&lines[i].seconds<=seconds)active=i}return active}
function trackChanged(){if(typeof videoTrackChanged==='function')videoTrackChanged();if(typeof journalTrackChanged==='function')journalTrackChanged();dragQueueIndex=null;++lyricsRequest;lyricsState={lines:[],synced:false};lyricsSong=null;lyricsActive=-2;$('#lyricsLines').innerHTML='';$('#lyricsStatus').textContent=current?'Open Lyrics to load this song’s lyrics.':'Choose a song to see its lyrics.';if(!$('#lyricsPanel').hidden)loadLyrics();if(typeof nowPanelTrackChanged==='function')nowPanelTrackChanged();if(typeof updateArtworkColors==='function')updateArtworkColors();if(typeof playbackInspectorChanged==='function')playbackInspectorChanged();if(typeof listeningRoomTrackChanged==='function')listeningRoomTrackChanged()}
async function loadLyrics(){
  const song=current,session=auth,request=++lyricsRequest;lyricsSong=song?.Id;lyricsState={lines:[],synced:false};lyricsActive=-2;
  $('#lyricsLines').innerHTML='';$('#lyricsRetry').hidden=true;$('#lyricsFollow').hidden=true;
  if(!song||!session){$('#lyricsStatus').textContent='Choose a song from Jellyfin to see its lyrics.';return}
  $('#lyricsStatus').textContent='Loading lyrics…';if(typeof syncNowPanelLyrics==='function')syncNowPanelLyrics();
  try{
    const data=await api('/Audio/'+encodeURIComponent(song.Id)+'/Lyrics');
    if(request!==lyricsRequest||current!==song||auth!==session)return;
    lyricsState=normalizeLyrics(data);
    $('#lyricsStatus').textContent=lyricsState.lines.length?(lyricsState.synced?'Synced lyrics · select a line to seek':'Plain lyrics · no timing available'):'No lyrics available for this song in Jellyfin.';
    $('#lyricsLines').innerHTML=lyricsState.lines.map((l,i)=>lyricsState.synced&&l.seconds!==null?`<button class="lyric-line" dir="auto" data-lyric-line="${i}">${esc(l.text)||'♪'}</button>`:`<p class="lyric-line" dir="auto">${esc(l.text)||'&nbsp;'}</p>`).join('');
    $('#lyricsFollow').hidden=!lyricsState.synced;syncLyrics();
  }catch(err){if(request!==lyricsRequest||current!==song||auth!==session)return;$('#lyricsStatus').textContent=err.status===404?'No lyrics found, or this Jellyfin version does not support lyrics.':err.status===401||err.status===403?'Jellyfin did not allow access to these lyrics. Check your session and permissions.':'Could not load lyrics. Check your connection and try again.';$('#lyricsRetry').hidden=false;$('#lyricsFollow').hidden=true}finally{if(typeof syncNowPanelLyrics==='function')syncNowPanelLyrics()}
}
function syncLyrics(){
  if(!lyricsState.synced||$('#lyricsPanel').hidden||!player.classList.contains('expanded'))return;
  const at=lyricIndexAt(lyricsState.lines,audio.currentTime);if(at===lyricsActive)return;lyricsActive=at;
  document.querySelectorAll('[data-lyric-line]').forEach(el=>{const active=Number(el.dataset.lyricLine)===at;el.classList.toggle('active',active);if(active)el.setAttribute('aria-current','true');else el.removeAttribute('aria-current');if(active&&lyricsFollow){const box=$('#lyricsLines');box.scrollTop=el.offsetTop-box.offsetTop-box.clientHeight/2+el.clientHeight/2}});
}
$('#lyricsToggle').onclick=()=>{const fromVideo=typeof videoOpen!=='undefined'&&videoOpen;if(fromVideo)closeMusicVideo(true);if(!player.classList.contains('expanded'))setPlayerExpanded(true);const open=fromVideo||$('#lyricsPanel').hidden;$('#lyricsPanel').hidden=!open;player.classList.toggle('with-lyrics',open);$('#lyricsToggle').setAttribute('aria-expanded',String(open));if(open&&lyricsSong!==current?.Id)loadLyrics();else if(open){lyricsActive=-2;syncLyrics()}};
$('#lyricsRetry').onclick=loadLyrics;
$('#lyricsFollow').onclick=()=>{lyricsFollow=!lyricsFollow;$('#lyricsFollow').textContent=lyricsFollow?'Auto-scroll on':'Auto-scroll off';$('#lyricsFollow').setAttribute('aria-pressed',String(lyricsFollow));lyricsActive=-2;syncLyrics()};

document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if(d.queuePlay!==undefined)start(queue,Number(d.queuePlay),true);
  if(d.queueUp!==undefined||d.queueDown!==undefined){const from=Number(d.queueUp??d.queueDown);if(moveQueued(from,from+(d.queueUp!==undefined?-1:1))){render();$('#queueNotice').textContent='Queue order updated.';document.querySelector('[data-queue-'+(d.queueUp!==undefined?'up':'down')+'="'+(from+(d.queueUp!==undefined?-1:1))+'"]')?.focus()}}
  if(d.queueRemove!==undefined&&removeQueued(Number(d.queueRemove))){render();$('#queueNotice').textContent='Track removed from upcoming.'}
  if(b.id==='clearUpcoming'){queue.splice(Math.max(0,index+1));render()}
  if(b.id==='saveQueue')saveQueue();
  if(b.id==='queueAlbum'&&albumPage){if(needConnection())return;queue.push(...albumPage.items);toast('Album added to the queue.')}
  if(b.id==='retryAlbum'&&albumPage)openAlbum(albumPage.item.Id);
  if(d.lyricLine!==undefined){const line=lyricsState.lines[Number(d.lyricLine)];if(line&&line.seconds!==null&&Number.isFinite(audio.duration)){audio.currentTime=Math.min(line.seconds,audio.duration);syncLyrics()}}
});
document.addEventListener('dragstart',e=>{const row=e.target.closest('[data-queue-row]');if(!row)return;const at=Number(row.dataset.queueRow);if(at<=index){e.preventDefault();return}dragQueueIndex=at;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(at))});
document.addEventListener('dragover',e=>{const row=e.target.closest('[data-queue-row]');if(row&&dragQueueIndex!==null&&Number(row.dataset.queueRow)>index){e.preventDefault();e.dataTransfer.dropEffect='move'}});
document.addEventListener('drop',e=>{const row=e.target.closest('[data-queue-row]');if(!row||dragQueueIndex===null)return;e.preventDefault();if(moveQueued(dragQueueIndex,Number(row.dataset.queueRow))){render();$('#queueNotice').textContent='Queue order updated.'}dragQueueIndex=null});
document.addEventListener('dragend',()=>{dragQueueIndex=null});
