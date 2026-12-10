'use strict';
// Clickable credits: open a producer, composer or musician and see their other recordings in this library.
let creditPage=null,creditRequest=0;
function creditButton(person,role=''){
 const name=person?.Name||person?.name||'';if(!name)return '';
 return `<button class="credit-link" data-credit-name="${esc(name)}" data-credit-id="${esc(person.Id||person.id||'')}" data-credit-role="${esc(role||person.Role||person.role||'')}" title="Other recordings with ${esc(name)}">${esc(name)}</button>`;
}
function creditKey(name){return String(name||'').trim().toLocaleLowerCase()}
// Roles a person holds on one item: People entries (with Jellyfin's person types) plus performer and album-artist credits.
function creditRoles(item,name,id=''){
 const key=creditKey(name),roles=new Set();
 for(const p of item?.People||[])if((id&&p.Id===id)||creditKey(p.Name)===key)roles.add(p.Role||p.Type||'Contributor');
 if([...(item?.Artists||[]),...(item?.ArtistItems||[]).map(a=>a.Name)].some(n=>creditKey(n)===key))roles.add('Performer');
 if([item?.AlbumArtist,...(item?.AlbumArtists||[]).map(a=>a.Name)].some(n=>creditKey(n)===key))roles.add('Album artist');
 return [...roles];
}
function creditLocalMatches(name,id){return songs.filter(s=>creditRoles(s,name,id).length)}
async function openCredit(person){
 const name=String(person.name||'').trim();if(!name)return;
 const id=person.id||'',token=++creditRequest,session=auth,from=view==='album'&&albumPage?.item?{album:albumPage.item.Id,name:albumPage.item.Name}:null;
 view='person';$('#search').value='';
 creditPage={name,id,role:person.role||'',from,items:creditLocalMatches(name,id),albums:[],loading:!!auth,error:'',image:false};render();window.scrollTo?.(0,0);$('#main').scrollTop=0;
 if(!auth||songs.some(s=>s.demo)){creditPage.loading=false;render();return}
 const filter=id?{PersonIds:id}:{Person:name};
 try{
  const [tracks,records]=await Promise.all([
   allItems({IncludeItemTypes:'Audio',SortBy:'Album,ParentIndexNumber,IndexNumber,SortName',Fields:'People,Genres',...filter}),
   allItems({IncludeItemTypes:'MusicAlbum',SortBy:'ProductionYear,SortName',SortOrder:'Descending',Fields:'People',...filter})
  ]);
  if(token!==creditRequest||session!==auth||view!=='person')return;
  const merged=new Map();for(const s of [...tracks,...creditPage.items])if(!merged.has(s.Id))merged.set(s.Id,s);
  // Album-level credits (e.g. an album producer) count for every track on that album.
  const albumIds=new Set(records.map(a=>a.Id));for(const s of songs)if(albumIds.has(s.AlbumId)&&!merged.has(s.Id))merged.set(s.Id,s);
  creditPage.items=[...merged.values()];creditPage.albums=records;creditPage.image=!!id;
 }catch(e){if(token!==creditRequest||session!==auth||view!=='person')return;creditPage.error='Jellyfin could not search its credits, so only performer and album-artist matches from your loaded library are shown. '+e.message}
 creditPage.loading=false;if(view==='person')render();
}
function renderCreditPage(){
 document.querySelectorAll('nav button').forEach(b=>b.classList.remove('active'));
 if(!creditPage){$('#crumb').textContent='Credits';$('#main').innerHTML='<p class="empty">Choose a name in an album’s credits.</p>';return}
 const {name,id,from,loading,error}=creditPage;$('#crumb').textContent=name;
 const items=sortAlbumTracks(creditPage.items).sort((a,b)=>String(a.Album||'').localeCompare(String(b.Album||''))||0);currentList=items;
 const albumIds=new Set([...items.map(s=>s.AlbumId),...creditPage.albums.map(a=>a.Id)].filter(Boolean));
 const records=[...albumIds].map(aid=>albums.find(a=>a.Id===aid)||creditPage.albums.find(a=>a.Id===aid)).filter(Boolean);
 const roles=new Map();for(const item of [...items,...creditPage.albums])for(const r of creditRoles(item,name,id))roles.set(r,(roles.get(r)||0)+1);
 if(!roles.size&&creditPage.role)roles.set(creditPage.role,0);
 const total=items.reduce((n,s)=>n+(s.RunTimeTicks||0),0)/1e7;
 const portrait=id&&auth&&creditPage.image?`<img class="credit-portrait" src="${esc(endpoint('/Items/'+encodeURIComponent(id)+'/Images/Primary',{maxWidth:400,api_key:auth.token}))}" alt="">`:'';
 const rows=collectionRows(items,s=>{const r=creditRoles(s,name,id).join(' · ');return r?` <span class="credit-role-tag">${esc(r)}</span>`:''});
 $('#main').innerHTML=`<section class="release-hero collection-hero credit-hero">${from?`<button class="release-back" data-album="${esc(from.album)}">← ${esc(from.name)}</button>`:'<button class="release-back" data-view="albums">← Albums & singles</button>'}<div class="credit-identity">${portrait}<div><span class="release-type">IN YOUR COLLECTION</span><h1>${esc(name)}</h1><p>${roles.size?[...roles.keys()].map(esc).join(' · '):'Credited contributor'}</p><div class="release-meta"><span>${items.length} ${items.length===1?'recording':'recordings'}</span><span>· ${records.length} ${records.length===1?'release':'releases'}</span>${total?`<span>· ${releaseDuration(total)}</span>`:''}</div></div></div></section><div class="release-content playlist-content"><div class="release-toolbar"><button class="release-play" id="playAll" aria-label="Play recordings with ${esc(name)}" ${items.length?'':'disabled'}>▶</button><button class="release-tool" id="shuffleAllSongs" ${items.length?'':'disabled'}><span aria-hidden="true">⤨</span> Shuffle</button></div>${loading?'<p role="status">Searching your library for credits…</p>':''}${error?`<p class="error" role="status">${esc(error)}</p>`:''}${records.length?`<div class="sectionhead"><h2>Releases</h2></div><div class="cards credit-albums">${records.map(card).join('')}</div>`:''}<div class="sectionhead"><h2>Recordings</h2></div><section class="songs-table" aria-label="Recordings with ${esc(name)}" style="--num-col:${Math.max(28,String(items.length).length*9+6)}px"><div class="release-table-head playlist-table-head" aria-hidden="true"><span>#</span><span>Title</span><span class="playlist-track-album">Album</span><span class="release-time">Time</span><span></span><span></span></div>${rows||(loading?'':'<div class="empty">No other recordings with this name were found. Credits appear only when your files or Jellyfin metadata include them.</div>')}</section></div>`;
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-credit-name]');if(!b)return;e.preventDefault();
 if(document.body.classList.contains('now-panel-overlay')&&b.closest('#nowPlayingPanel')){nowPanel.open=false;applyNowPanelLayout()}
 if(player.classList.contains('expanded'))setPlayerExpanded(false);
 openCredit({name:b.dataset.creditName,id:b.dataset.creditId,role:b.dataset.creditRole});
});
