'use strict';
let nowPanelPreference=null;
try{const value=localStorage.getItem('saga-now-panel-v1');if(value!==null)nowPanelPreference=value==='open'}catch{}
const nowPanel={open:false,song:null,session:null,request:0,details:null,artist:null,loaded:false,error:'',lyricKey:'',nextKey:''};
function nowPanelCurrent(){return !!current&&nowPanel.song===current&&nowPanel.session===auth}
function applyNowPanelLayout(){
 const panel=$('#nowPlayingPanel'),toggle=$('#nowPanelToggle');
 const visible=nowPanel.open&&!!current&&!player.classList.contains('expanded');
 const width=Math.min(352,Math.max(296,window.innerWidth*.26));
 const left=Number($('#sidebarResize')?.getAttribute('aria-valuenow'))||226;
 const docked=visible&&window.innerWidth-left-width-6>=560;
 document.body.style.setProperty('--now-panel-width',width+'px');
 document.body.classList.toggle('now-panel-docked',docked);
 document.body.classList.toggle('now-panel-overlay',visible&&!docked);
 panel.hidden=!visible;panel.inert=!visible;
 toggle.disabled=!current;toggle.setAttribute('aria-expanded',String(visible));
 toggle.title=visible?'Hide Now Playing panel':'Show Now Playing panel';
}
function setNowPanelOpen(open,persist=true){
 nowPanel.open=!!open&&!!current;
 if(persist){nowPanelPreference=!!open;try{localStorage.setItem('saga-now-panel-v1',open?'open':'closed')}catch{toast('Panel preference applies for this session.')}}
 if(nowPanel.open){if(player.classList.contains('expanded'))setPlayerExpanded(false);renderNowPanel();loadNowPanelDetails();if(lyricsSong!==current?.Id)loadLyrics()}
 applyNowPanelLayout();
 if(persist)(nowPanel.open?$('#nowPanelClose'):$('#nowPanelToggle')).focus();
}
function nowPanelTrackChanged(){
 ++nowPanel.request;nowPanel.song=current;nowPanel.session=auth;nowPanel.details=null;nowPanel.artist=null;nowPanel.loaded=false;nowPanel.error='';nowPanel.lyricKey='';nowPanel.nextKey='';
 nowPanel.open=!!current&&(nowPanelPreference===null?window.innerWidth>=1100:nowPanelPreference);
 $('#nowPanelBody').innerHTML='';$('#nowPanelBody').scrollTop=0;
 applyNowPanelLayout();
 if(nowPanel.open){renderNowPanel();loadNowPanelDetails();if(lyricsSong!==current?.Id)loadLyrics()}
}
function panelArtistReference(song){return song?.ArtistItems?.[0]||song?.AlbumArtists?.[0]||(song?.Artists?.[0]?{Name:song.Artists[0]}:song?.AlbumArtist?{Name:song.AlbumArtist}:null)}
function panelCredits(song){
 const credits=[];
 for(const person of song?.People||[]){if(person.Name)credits.push({name:person.Name,role:person.Role||person.Type||'Contributor',id:person.Id||''})}
 for(const name of song?.Artists||[]){if(!credits.some(p=>p.name===name))credits.unshift({name,role:'Performer'})}
 return credits.filter((p,i)=>credits.findIndex(c=>c.name===p.name&&c.role===p.role)===i);
}
async function loadNowPanelDetails(){
 if(!nowPanel.open||!nowPanelCurrent()||nowPanel.loaded)return;
 nowPanel.loaded=true;const song=current,session=auth,request=++nowPanel.request;
 if(!session)return;
 const valid=()=>request===nowPanel.request&&current===song&&auth===session;
 try{
  const details=await api('/Users/'+encodeURIComponent(session.user)+'/Items/'+encodeURIComponent(song.Id));
  if(!valid())return;nowPanel.details=details;
 }catch{if(!valid())return;nowPanel.error='Extra track details could not be loaded.'}
 const artist=panelArtistReference(nowPanel.details||song);
 if(artist?.Name||artist?.Id){try{
  const item=await api(artist.Id?'/Users/'+encodeURIComponent(session.user)+'/Items/'+encodeURIComponent(artist.Id):'/Artists/'+encodeURIComponent(artist.Name),{query:{UserId:session.user}});
  if(!valid())return;nowPanel.artist=item;
 }catch{if(!valid())return;nowPanel.error+=(nowPanel.error?' ':'')+'Artist details are unavailable.'}}
 if(valid()&&nowPanel.open)renderNowPanel();
}
function renderNowPanel(){
 if(!nowPanel.open||!nowPanelCurrent())return;
 const song={...current,...nowPanel.details,UserData:current.UserData},artist=nowPanel.artist,reference=panelArtistReference(song),credits=panelCredits(song);
 const title=song.Album||'Now playing';
 $('#nowPanelAlbum').innerHTML=song.AlbumId?`<button data-album="${esc(song.AlbumId)}" title="${esc(title)}">${esc(title)}</button>`:`<span>${esc(title)}</span>`;
 const bio=artist?.Overview||'',banner=artist?(typeof panelArtistBanner==='function'?panelArtistBanner(artist):artistBanner(artist)):'';
 $('#nowPanelBody').innerHTML=`<div class="np-hero"><button class="np-artwork" id="npExpand" aria-label="Expand Now Playing">${art(song)}</button><div class="np-track-heading"><div><h2>${esc(song.Name)}</h2><div class="np-artists">${artistLinks(song)||'Unknown artist'}</div></div><button id="npFavorite" class="np-icon" aria-label="Save to favorites"></button></div></div><section class="np-card np-lyrics"><div class="np-card-heading"><h3>Lyrics preview</h3><button id="npFullLyrics">Show all ↗</button></div><div id="npLyricPreview"></div><button class="np-text-button" id="npImportLyrics">Import lyrics</button></section><section class="np-card"><div class="np-card-heading"><h3>Music video</h3></div><div id="npVideoLink"></div></section>${Saga26.panel(song)}${reference?`<section class="np-card np-artist-card">${banner?`<div class="np-artist-art">${banner}<h3>About the artist</h3><span class="np-art-missing-message">Artist artwork unavailable</span></div>`:'<div class="np-card-heading"><h3>About the artist</h3></div>'}<div class="np-artist-copy"><h4>${esc(artist?.Name||reference.Name||'Artist')}</h4><p class="np-biography">${esc(bio||(!nowPanel.loaded?'Loading artist information…':'No biography available in Jellyfin.'))}</p><button class="chip" data-artist="${esc(artist?.Id||reference.Id||'')}" data-artist-name="${esc(artist?.Name||reference.Name||'')}">View artist</button></div></section>`:''}${credits.length?`<section class="np-card"><div class="np-card-heading"><h3>Credits</h3>${song.AlbumId?`<button data-album="${esc(song.AlbumId)}">Album notes ↗</button>`:''}</div><div class="np-credits">${credits.map(p=>`<div><b>${typeof creditButton==='function'?creditButton({Name:p.name,Id:p.id},p.role):esc(p.name)}</b><small>${esc(p.role)}</small></div>`).join('')}</div></section>`:''}<section class="np-card"><div class="np-card-heading"><h3>Up next</h3><button data-view="queue">Open queue ↗</button></div><div id="npNext"></div></section>${nowPanel.error?`<p class="np-error" role="status">${esc(nowPanel.error)}</p><button id="npRetry" class="np-text-button">Retry details</button>`:''}`;
 nowPanel.lyricKey='';nowPanel.nextKey='';refreshNowPanelFavorite();syncNowPanelLyrics();syncNowPanelNext();renderNowPanelVideo();
}
function refreshNowPanelFavorite(){
 const button=$('#npFavorite');if(!button||!nowPanelCurrent())return;
 const saved=!!current.UserData?.IsFavorite;button.textContent=saved?'♥':'♡';button.classList.toggle('liked',saved);button.setAttribute('aria-pressed',String(saved));button.setAttribute('aria-label',saved?'Remove song from favorites':'Save song to favorites');button.disabled=typeof favoritePending!=='undefined'&&favoritePending.has(current.Id);
}
function syncNowPanelLyrics(){
 if(!nowPanel.open||!nowPanelCurrent()||!$('#npLyricPreview'))return;
 const lines=lyricsSong===current.Id?lyricsState.lines:[],synced=lyricsState.synced;
 const at=synced?lyricIndexAt(lines,audio.currentTime):-1,start=Math.max(0,at);
 const visible=lines.slice(start,start+3),message=$('#lyricsStatus').textContent;
 const key=JSON.stringify([lyricsSong,synced,at,visible,message]);if(nowPanel.lyricKey===key)return;nowPanel.lyricKey=key;
 $('#npLyricPreview').innerHTML=visible.length?visible.map((line,i)=>synced&&line.seconds!==null?`<button class="np-lyric ${start+i===at?'active':''}" dir="auto" data-np-lyric="${start+i}" ${start+i===at?'aria-current="true"':''}>${esc(line.text)||'♪'}</button>`:`<p class="np-lyric" dir="auto">${esc(line.text)||'♪'}</p>`).join(''):`<p class="np-muted">${esc(message||'No lyrics available.')}</p>`;
}
function syncNowPanelNext(){
 if(!nowPanel.open||!nowPanelCurrent()||!$('#npNext'))return;
 const nextSong=queue[index+1],key=JSON.stringify([index,nextSong?.Id,nextSong?.Name]);if(nowPanel.nextKey===key)return;nowPanel.nextKey=key;
 $('#npNext').innerHTML=nextSong?`<button class="np-next" id="npPlayNext">${art(nextSong)}<span><b>${esc(nextSong.Name)}</b><small>${esc(nextSong.Artists?.join(', ')||'Unknown artist')}</small></span><span aria-hidden="true">▶</span></button>`:'<p class="np-muted">You’ve reached the end of the queue.</p>';
}
function renderNowPanelVideo(){
 if(!nowPanel.open||!nowPanelCurrent()||!$('#npVideoLink'))return;
 const choices=typeof videoChoices==='function'?videoChoices():[],link=choices[0];
 $('#npVideoLink').innerHTML=link?`<button id="npWatchVideo" class="np-video"><span class="np-video-preview" aria-hidden="true">${typeof videoThumbnailHtml==='function'?videoThumbnailHtml(link):''}<span>▷</span></span><b>${esc(link.name||current.Name)}</b><small>${link.segment?'Concert performance':link.kind==='local'?'Linked local video':'Linked Jellyfin video'}</small></button><button class="np-text-button" id="npChooseVideo">Link another video</button>`:'<p class="np-muted">Link a Jellyfin or local music video to this song.</p><button class="chip" id="npChooseVideo">Choose video</button>';
 if(choices.length>1){
  const picker=document.createElement('select');
  picker.id='npVideoChoices';picker.setAttribute('aria-label','Watch video');
  picker.add(new Option('Watch video · '+choices.length+' versions',''));
  choices.forEach((v,i)=>picker.add(new Option((i?'':'★ ')+v.name+(v.segment?' · '+LiveModel.clock(v.segment.start):''),String(i))));
  picker.onchange=()=>{if(picker.value!==''){const choice=choices[+picker.value];picker.value='';showMusicVideo(choice)}};
  $('#npWatchVideo').after(picker);
 }
}
$('#nowPanelToggle').onclick=()=>setNowPanelOpen(!nowPanel.open);
$('#nowPanelClose').onclick=()=>setNowPanelOpen(false);
$('#nowPlayingPanel').addEventListener('click',e=>{
 const button=e.target.closest('button');if(!button||!current)return;const id=button.id;
 if(id==='npExpand')setPlayerExpanded(true);
 if(id==='npFavorite')favoriteSong(current);
 if(id==='npFullLyrics'){if($('#lyricsPanel').hidden)$('#lyricsToggle').click();else setPlayerExpanded(true)}
 if(id==='npImportLyrics')importLyrics(current);
 if(id==='npChooseVideo')chooseMusicVideo();
 if(id==='npWatchVideo')showMusicVideo();
 if(id==='npPlayNext'&&queue[index+1])start(queue,index+1,true);
 if(id==='npRetry'){nowPanel.loaded=false;nowPanel.error='';loadNowPanelDetails()}
 if(button.dataset.npLyric!==undefined&&lyricsSong===current.Id){const line=lyricsState.lines[Number(button.dataset.npLyric)];if(line?.seconds!==null&&Number.isFinite(line?.seconds)&&Number.isFinite(audio.duration)){audio.currentTime=Math.min(line.seconds,audio.duration);syncLyrics();syncNowPanelLyrics()}}
 if(document.body.classList.contains('now-panel-overlay')&&(button.hasAttribute('data-album')||button.hasAttribute('data-artist')||button.hasAttribute('data-view'))){nowPanel.open=false;applyNowPanelLayout()}
});
$('#nowPlayingPanel').addEventListener('keydown',e=>{if(e.key==='Escape'&&!dialog.open){e.preventDefault();setNowPanelOpen(false)}});
listenToSongAudio('timeupdate',()=>{syncNowPanelLyrics();syncNowPanelNext()});
listenToSongAudio('seeked',syncNowPanelLyrics);
window.addEventListener('resize',applyNowPanelLayout);
applyNowPanelLayout();
