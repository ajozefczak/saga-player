'use strict';
// Suggested songs for a playlist: scored from what the playlist already contains (artists, albums,
// genres, era) plus Jellyfin's Instant Mix when the server offers one. Everything else stays local.
const suggestState={playlistId:null,instant:new Set(),instantFor:null,seed:0,adding:new Set(),dismissed:new Set(),loading:false};
const SUGGEST_COUNT=10;

function suggestionProfile(items){
  const artists=new Map(),albumsIn=new Map(),genres=new Map(),years=[];
  const bump=(map,key,n=1)=>{if(key)map.set(key,(map.get(key)||0)+n)};
  for(const s of items){
    for(const a of s.ArtistItems?.length?s.ArtistItems.map(x=>x.Name):(s.Artists||[]))bump(artists,a.toLocaleLowerCase());
    bump(albumsIn,s.AlbumId||s.Album);
    for(const g of s.Genres||[])bump(genres,g.toLocaleLowerCase());
    if(s.ProductionYear)years.push(s.ProductionYear);
  }
  years.sort((a,b)=>a-b);
  return {artists,albumsIn,genres,size:Math.max(1,items.length),year:years.length?years[Math.floor(years.length/2)]:null};
}

function scoreSuggestion(song,profile){
  let score=0;const reasons=[];
  const names=song.ArtistItems?.length?song.ArtistItems.map(x=>x.Name):(song.Artists||[]);
  const artistHits=names.reduce((n,a)=>n+(profile.artists.get(a.toLocaleLowerCase())||0),0);
  if(artistHits){score+=2+4*Math.min(1,artistHits/profile.size*3);reasons.push('Same artist')}
  if(profile.albumsIn.get(song.AlbumId||song.Album)){score+=1.5;if(!reasons.length)reasons.push('From an album on this playlist')}
  const genreHits=(song.Genres||[]).filter(g=>profile.genres.has(g.toLocaleLowerCase()));
  if(genreHits.length){score+=1.5+genreHits.length*.75;reasons.push(genreHits[0])}
  if(profile.year&&song.ProductionYear&&Math.abs(song.ProductionYear-profile.year)<=4){score+=.8;if(reasons.length<2)reasons.push(`${Math.floor(song.ProductionYear/10)*10}s`)}
  if(suggestState.instant.has(song.Id)){score+=2.5;reasons.unshift('Instant Mix')}
  if(song.UserData?.IsFavorite)score+=.6;
  score+=Math.min(.6,(song.UserData?.PlayCount||0)/20);
  return {song,score,reasons:[...new Set(reasons)].slice(0,2)};
}

function playlistSuggestions(items){
  const inPlaylist=new Set(items.map(s=>s.Id));
  const profile=suggestionProfile(items);
  const pool=songs.filter(s=>!inPlaylist.has(s.Id)&&!suggestState.dismissed.has(s.Id)&&!s.demo);
  let ranked=pool.map(s=>scoreSuggestion(s,profile)).filter(r=>r.score>0).sort((a,b)=>b.score-a.score);
  if(!items.length)ranked=pool.filter(s=>s.UserData?.IsFavorite||s.UserData?.PlayCount).map(song=>({song,score:1,reasons:['From your listening']}));
  // Rotate through the strongest candidates on "More ideas" and keep any one artist from dominating.
  const top=ranked.slice(0,40),offset=top.length?(suggestState.seed*SUGGEST_COUNT)%top.length:0;
  const rotated=[...top.slice(offset),...top.slice(0,offset)],perArtist=new Map(),picked=[];
  for(const r of rotated){const a=(r.song.Artists?.[0]||'').toLocaleLowerCase(),n=perArtist.get(a)||0;if(n>=3)continue;perArtist.set(a,n+1);picked.push(r);if(picked.length===SUGGEST_COUNT)break}
  return picked;
}

async function loadInstantMix(id){
  if(suggestState.instantFor===id||!auth)return;
  suggestState.instantFor=id;suggestState.instant=new Set();
  try{const r=await api('/Items/'+encodeURIComponent(id)+'/InstantMix',{query:{UserId:auth.user,Limit:60}});suggestState.instant=new Set((r?.Items||[]).map(s=>s.Id));if(view==='playlist'&&activePlaylist?.Id===id)renderPlaylistSuggestions()}
  catch{/* Instant Mix is optional; local scoring still works */}
}

function renderPlaylistSuggestions(){
  const host=document.querySelector('.playlist-content');if(view!=='playlist'||!host||!activePlaylist)return;
  if(suggestState.playlistId!==activePlaylist.Id){suggestState.playlistId=activePlaylist.Id;suggestState.seed=0;suggestState.dismissed.clear()}
  let box=$('#playlistSuggestions');if(!box){box=document.createElement('section');box.id='playlistSuggestions';box.className='suggestions';box.setAttribute('aria-label','Suggested songs');host.appendChild(box)}
  if(!auth){box.innerHTML='';return}
  const list=playlistSuggestions(render.playlistItems||[]);
  box.innerHTML=`<div class="sectionhead"><div><h2>Suggested for this playlist</h2><p class="suggestions-intro">Based on the artists, albums, genres and era already here.</p></div>${list.length?'<button id="suggestMore">More ideas ↻</button>':''}</div>${list.length?`<div class="suggestion-list">${list.map(({song,reasons})=>`<article class="suggestion" data-suggest="${esc(song.Id)}">${art(song)}<div class="suggestion-text"><button class="track-name" data-suggest-play="${esc(song.Id)}" title="Play ${esc(song.Name)}">${esc(song.Name)}</button><small>${esc(song.Artists?.join(', ')||'Unknown artist')}${song.Album?' · '+esc(song.Album):''}</small></div><span class="suggestion-why">${reasons.map(esc).join(' · ')}</span><span class="release-time">${song.RunTimeTicks?time(song.RunTimeTicks/1e7):''}</span><button class="suggestion-hide" data-suggest-hide="${esc(song.Id)}" aria-label="Not for this playlist" title="Not for this playlist">×</button><button class="suggestion-add" data-suggest-add="${esc(song.Id)}" ${suggestState.adding.has(song.Id)?'disabled':''}>${suggestState.adding.has(song.Id)?'Adding…':'＋ Add'}</button></article>`).join('')}</div>`:'<p class="empty">No suggestions yet. Add a few songs and Saga will find more like them.</p>'}`;
  loadInstantMix(activePlaylist.Id);
}

async function addSuggestion(id){
  const song=songs.find(s=>s.Id===id),playlist=activePlaylist,session=auth;
  if(!song||!playlist||needConnection()||suggestState.adding.has(id))return;
  suggestState.adding.add(id);renderPlaylistSuggestions();
  try{
    await api('/Playlists/'+encodeURIComponent(playlist.Id)+'/Items',{method:'POST',query:{Ids:song.Id,UserId:session.user}});
    const items=await allItems({},'/Playlists/'+encodeURIComponent(playlist.Id)+'/Items');
    if(auth!==session||activePlaylist!==playlist)return;
    render.playlistItems=items;toast(`Added “${song.Name}” to ${playlist.Name}.`);
    const y=window.scrollY,scroller=$('#main');const top=scroller.scrollTop;
    if(view==='playlist')render();window.scrollTo(0,y);scroller.scrollTop=top;
  }catch(e){toast(e.message)}
  finally{suggestState.adding.delete(id);renderPlaylistSuggestions()}
}

if(typeof renderPlaylistPage==='function'){
  const baseRenderPlaylistPage=renderPlaylistPage;
  window.renderPlaylistPage=function(){baseRenderPlaylistPage();renderPlaylistSuggestions()};
}
document.addEventListener('click',e=>{
  if(view!=='playlist')return;const b=e.target.closest('button');if(!b)return;
  if(b.dataset.suggestAdd)addSuggestion(b.dataset.suggestAdd);
  else if(b.dataset.suggestHide){suggestState.dismissed.add(b.dataset.suggestHide);renderPlaylistSuggestions()}
  else if(b.dataset.suggestPlay){const song=songs.find(s=>s.Id===b.dataset.suggestPlay);if(song)start([song])}
  else if(b.id==='suggestMore'){suggestState.seed++;renderPlaylistSuggestions()}
});
