'use strict';
let listeningRoom=null,roomAction=0,roomDrag=null;
function roomKey(session=auth){return 'saga-listening-room-v1:'+encodeURIComponent(session?.server||'demo')+':'+encodeURIComponent(session?.user||'demo')}
function roomContext(){
 if(!listeningRoom||listeningRoom.session!==auth){
  let saved={};try{saved=JSON.parse(localStorage.getItem(roomKey())||'{}')||{}}catch{}
  listeningRoom={session:auth,order:Array.isArray(saved.order)?[...new Set(saved.order.filter(id=>typeof id==='string'))]:[],selected:typeof saved.selected==='string'?saved.selected:null,filter:'all',query:'',page:0,flipped:false,cache:new Map(),pending:new Map(),busy:false,message:'Pull out a sleeve. Place it on the turntable, or add it to the crate.',stamp:'',groups:[]};++roomAction;roomDrag=null;
 }
 return listeningRoom;
}
function saveRoomLayout(){const state=roomContext();try{localStorage.setItem(roomKey(state.session),JSON.stringify({order:state.order,selected:state.selected}))}catch{state.message='Layout changed for this session, but browser storage is unavailable.'}}
function roomOrderedAlbums(){const state=roomContext(),lookup=new Map(albums.map(a=>[a.Id,a])),result=[];for(const id of state.order){const item=lookup.get(id);if(item){result.push(item);lookup.delete(id)}}return result.concat([...lookup.values()].sort((a,b)=>a.Name.localeCompare(b.Name)))}
function roomReorderAlbum(from,to){const state=roomContext(),ids=roomOrderedAlbums().map(a=>a.Id);if(from===to||!ids.includes(from)||!ids.includes(to))return false;ids.splice(ids.indexOf(from),1);ids.splice(ids.indexOf(to),0,from);state.order=ids;saveRoomLayout();return true}
function roomAlbumKey(song){return song?.AlbumId||song?.Album||song?.Id||''}
function roomQueueStart(){let at=Math.max(0,index+1);if(current&&queue[index]===current){const key=roomAlbumKey(current);while(at<queue.length&&roomAlbumKey(queue[at])===key)at++}return at}
function roomQueueGroups(){const groups=[];for(let i=roomQueueStart();i<queue.length;i++){const song=queue[i],key=roomAlbumKey(song),last=groups[groups.length-1];if(last?.key===key){last.items.push(song);last.end=i+1}else groups.push({key,start:i,end:i+1,items:[song]})}return groups}
function roomQueueStamp(){return JSON.stringify([index,queue.map(s=>[s.Id,s.AlbumId||s.Album])])}
function changeRoomQueue(groupIndex,action){
 const state=roomContext();if(state.stamp!==roomQueueStamp()){state.message='The queue changed. Choose the record again.';renderRoomCrate();return false}
 const groups=roomQueueGroups(),group=groups[groupIndex];if(!group||group.start<=index)return false;
 if(action==='remove')queue.splice(group.start,group.end-group.start);
 else{const target=groups[groupIndex+(action==='up'?-1:1)];if(!target)return false;const block=queue.splice(group.start,group.end-group.start);const destination=action==='up'?target.start:target.end-block.length;queue.splice(destination,0,...block)}
 state.message=action==='remove'?'Record removed from the upcoming queue.':'Crate order updated.';renderRoomCrate();updateRoomStatus();return true;
}
async function roomAlbumTracks(id){
 const state=roomContext(),album=albums.find(a=>a.Id===id);if(!album)throw Error('This album is no longer in the loaded library.');
 if(state.cache.has(id))return state.cache.get(id);if(state.pending.has(id))return state.pending.get(id);
 const session=auth;
 const task=(async()=>{const items=!session||album.demo?songs.filter(s=>s.AlbumId===id||(s.demo&&s.Album===album.Name)):await allItems({ParentId:id,IncludeItemTypes:'Audio',SortBy:'ParentIndexNumber,IndexNumber'});if(auth!==session||listeningRoom!==state)throw Error('Connection changed. Choose the album again.');const ordered=sortAlbumTracks(items);state.cache.set(id,ordered);return ordered})();
 state.pending.set(id,task);try{return await task}finally{state.pending.delete(id)}
}
async function pickRoomAlbum(id){
 const state=roomContext();if(!albums.some(a=>a.Id===id))return;
 state.selected=id;state.flipped=false;saveRoomLayout();renderRoomSleeve();renderRoomShelf();
 try{await roomAlbumTracks(id);if(listeningRoom===state&&state.selected===id&&view==='room')renderRoomSleeve()}catch(e){if(listeningRoom===state){state.message=e.message;updateRoomStatus()}}
}
async function roomPlaceAlbum(id,destination){
 if(needConnection())return;const state=roomContext();if(state.busy)return;
 const session=auth,attempt=playbackAttempt,action=++roomAction;state.busy=true;state.message='Taking the record out of its sleeve…';updateRoomStatus();renderRoomSleeve();
 try{
  const items=await roomAlbumTracks(id);if(auth!==session||listeningRoom!==state||action!==roomAction)return;
  if(!items.length)throw Error('This album has no playable tracks.');
  const copies=items.map(s=>({...s}));
  if(destination==='crate'){queue.push(...copies);state.message='Album added to the end of the play queue.'}
  else{if(playbackAttempt!==attempt)throw Error('Playback changed while the album loaded. Place the record again.');const upcoming=queue.slice(roomQueueStart());shuffle=false;$('#shuffle').classList.remove('on');await start([...copies,...upcoming],0,true);if(auth!==session||action!==roomAction||current!==copies[0])return;state.message='Album placed on the turntable. Upcoming records stay in the crate.'}
 }catch(e){if(auth===session&&listeningRoom===state)state.message=e.message}
 finally{if(listeningRoom===state&&action===roomAction){state.busy=false;if(view==='room'){renderRoomSleeve();renderRoomCrate();renderRoomDeck();updateRoomStatus()}}}
}
function updateRoomStatus(){if(view==='room'&&$('#roomStatus'))$('#roomStatus').textContent=roomContext().message}
function roomVisibleAlbums(){const state=roomContext();let items=roomOrderedAlbums();if(state.filter==='pinned'){let pins=[];try{pins=readShelf().map(x=>x.id)}catch{}items=items.filter(a=>pins.includes(a.Id))}const q=state.query.trim().toLocaleLowerCase();if(q)items=items.filter(a=>(a.Name+' '+(a.AlbumArtist||'')).toLocaleLowerCase().includes(q));return items}

// ---- View: an immersive room — ambient light from the record, a big turntable, a sliding shelf ----
function roomImage(item,size=600){
 if(!item||item.demo||!auth)return '';
 const id=item.ImageTags?.Primary?item.Id:item.AlbumId;if(!id)return '';
 return endpoint('/Items/'+encodeURIComponent(id)+'/Images/Primary',{maxWidth:size,quality:85,api_key:auth.token});
}
function updateRoomAmbient(){
 const el=$('#roomAmbient');if(view!=='room'||!el)return;
 const state=roomContext(),source=current||albums.find(a=>a.Id===state.selected),url=roomImage(source,400);
 el.style.backgroundImage=url?`url("${url.replace(/"/g,'%22')}")`:'';el.classList.toggle('has-art',!!url);
}
function renderRoomShelf(){
 if(view!=='room'||!$('#roomRecords'))return;const state=roomContext(),items=roomVisibleAlbums(),shown=items.slice(0,240);
 $('#roomRecords').innerHTML=shown.map(a=>`<button class="lr-record ${state.selected===a.Id?'selected':''}" draggable="true" data-room-record="${esc(a.Id)}" aria-pressed="${state.selected===a.Id}" title="${esc(a.Name)} — ${esc(a.AlbumArtist||'Album')}"><span class="lr-record-cover">${art(a)}</span><span class="lr-record-text"><b>${esc(a.Name)}</b><small>${esc(a.AlbumArtist||'Album')}</small></span></button>`).join('')||'<p class="lr-empty">No records match. Try another search or show all albums.</p>';
 $('#roomShelfCount').textContent=items.length+(items.length===1?' record':' records')+(items.length>shown.length?` · showing ${shown.length}, search to narrow`:'');
 const sel=$('#roomRecords .selected');if(sel)centerRoomRecord(sel);
 updateRoomShelfArrows();
}
// Center a record inside the shelf only. scrollIntoView also scrolled the clipped room and the page,
// which left an empty strip beside the sidebar after choosing the last record.
function centerRoomRecord(el){const r=$('#roomRecords');if(!r||!el)return;const target=el.offsetLeft-r.offsetLeft-(r.clientWidth-el.offsetWidth)/2;r.scrollLeft=Math.max(0,Math.min(target,r.scrollWidth-r.clientWidth))}
function updateRoomShelfArrows(){const r=$('#roomRecords');if(!r)return;$('#roomShelfPrev').disabled=r.scrollLeft<=4;$('#roomShelfNext').disabled=r.scrollLeft+r.clientWidth>=r.scrollWidth-4}
function renderRoomSleeve(){
 if(view!=='room'||!$('#roomSleeve'))return;const state=roomContext(),album=albums.find(a=>a.Id===state.selected),items=state.cache.get(state.selected);
 if(!album){$('#roomSleeve').innerHTML='<div class="lr-empty">Pick a sleeve from the shelf below.</div>';return}
 const total=items?items.reduce((n,s)=>n+(s.RunTimeTicks||0),0)/1e7:0,onDeck=current&&(current.AlbumId===album.Id||current.Album===album.Name);
 $('#roomSleeve').innerHTML=`<span class="lr-label">${onDeck?'ON THE TURNTABLE':'IN YOUR HANDS'}</span><div class="lr-sleeve-art ${state.flipped?'flipped':''} ${onDeck?'on-deck':''}" draggable="true" data-room-drag="${esc(album.Id)}" title="Drag onto the turntable or into the crate"><button type="button" class="lr-disc" data-room-vinyl="${esc(album.Id)}" aria-label="Pull the vinyl out of ${esc(album.Name)}" title="Grab the edge and pull the record onto the platter" ${state.busy?'disabled':''}><span class="lr-vinyl-label">${art(album)}</span><i class="lr-spindle"></i></button><div class="lr-sleeve-face">${state.flipped?`<div class="lr-sleeve-back"><b>${esc(album.Name)}</b>${items?`<ol>${items.map(s=>`<li><span>${esc(s.Name)}</span><small>${time((s.RunTimeTicks||0)/1e7)}</small></li>`).join('')}</ol>`:'<p>Loading the track list…</p>'}</div>`:art(album)}</div></div><h2 class="lr-title">${esc(album.Name)}</h2><p class="lr-artist">${esc(album.AlbumArtist||'Unknown artist')}${album.ProductionYear?' · '+album.ProductionYear:''}${items?` · ${items.length} ${items.length===1?'track':'tracks'}${total?' · '+releaseDuration(total):''}`:''}</p><div class="lr-actions"><button class="chip" data-room-pull="${esc(album.Id)}" ${state.busy?'disabled':''}>◎ Pull out record</button><button class="primary" data-room-play="${esc(album.Id)}" ${state.busy?'disabled':''}>▶ Place on turntable</button><button class="chip" data-room-crate="${esc(album.Id)}" ${state.busy?'disabled':''}>＋ Add to crate</button><button class="chip" id="roomFlip">${state.flipped?'↶ Front cover':'↷ Track list'}</button><button class="lr-link" data-album="${esc(album.Id)}">Liner notes ↗</button></div><div class="lr-arrange"><button class="lr-link" id="roomShelfLeft" aria-label="Move this record left on the shelf">← Move left</button><button class="lr-link" id="roomShelfRight" aria-label="Move this record right on the shelf">Move right →</button></div>`;
 updateRoomAmbient();
}
function renderRoomDeck(){
 if(view!=='room'||!$('#roomDeck'))return;
 $('#roomDeck').innerHTML=`<div class="lr-plinth"><div class="lr-turntable room-turntable" data-room-drop="play" tabindex="0" role="button" aria-label="Place the selected album on the turntable"><div class="lr-platter"><div class="lr-vinyl"><div class="lr-vinyl-label">${current?art(current):'<span>SAGA<br>ᛋ</span>'}</div><i class="lr-spindle"></i></div></div><div class="lr-tonearm" aria-hidden="true"><i class="lr-arm-base"></i><i class="lr-arm"></i></div><span class="lr-drop-hint">Place the vinyl here</span></div><div class="lr-plinth-row"><span class="lr-led"></span><span>33⅓ RPM</span><span class="lr-brand">SAGA · HI-FI</span></div></div><div class="lr-now"><span class="lr-label">${current?'NOW SPINNING':'READY WHEN YOU ARE'}</span><h3>${esc(current?.Name||'An empty side. A new story.')}</h3><p>${esc(current?(current.Artists?.join(', ')||'')+(current.Album?' · '+current.Album:''):'Drag a sleeve onto the platter, or press Place on turntable.')}</p><div class="lr-progress"><span id="roomElapsed">0:00</span><div class="lr-progress-bar"><i id="roomProgress"></i></div><span id="roomDuration">0:00</span></div><div class="lr-controls"><button class="lr-round" id="roomPrevious" ${current?'':'disabled'} aria-label="Previous track">⏮</button><button class="lr-round lr-main" id="roomTransport" ${current||queue.length?'':'disabled'} aria-label="Play or pause">▶</button><button class="lr-round" id="roomNext" ${current?'':'disabled'} aria-label="Next track">⏭</button><button class="lr-link" data-playback-inspector>Audio info</button><button class="lr-link" id="roomSleep">☾ Sleep timer</button></div></div>`;
 syncRoomPlayback();updateRoomAmbient();
}
function renderRoomCrate(){
 if(view!=='room'||!$('#roomCrateRecords'))return;const state=roomContext(),groups=roomQueueGroups();state.groups=groups;state.stamp=roomQueueStamp();
 $('#roomCrateCount').textContent=groups.length?groups.length+' '+(groups.length===1?'record':'records')+' waiting':'empty';
 $('#roomCrateRecords').innerHTML=groups.slice(0,10).map((g,i)=>{const first=g.items[0];return `<article class="lr-crate-record">${art(first)}<div class="lr-crate-text"><b>${esc(first.Album||first.Name)}</b><small>${g.items.length} ${g.items.length===1?'track':'tracks'} · ${esc(first.Artists?.[0]||'')}</small></div><div class="lr-crate-actions"><button data-room-cue="${i}" aria-label="Play this record now" title="Play now">▶</button><button data-room-group="${i}" data-room-action="up" aria-label="Move record up" ${i?'':'disabled'}>↑</button><button data-room-group="${i}" data-room-action="down" aria-label="Move record down" ${i<groups.length-1?'':'disabled'}>↓</button><button data-room-group="${i}" data-room-action="remove" aria-label="Remove record from upcoming queue">×</button></div></article>`}).join('')||'<div class="lr-crate-empty"><span>＋</span><p>Drop a sleeve here to play it next.</p></div>';
 $('#roomCrateMore').textContent=groups.length>10?`Showing 10 of ${groups.length}. The full queue has the rest.`:'';
}
function syncRoomPlayback(){
 if(view!=='room')return;
 const media=mediaForControls(),playing=!!current&&!media.paused&&!media.ended;
 $('#roomDeck')?.classList.toggle('room-playing',playing);$('#lrRoot')?.classList.toggle('room-playing',playing);
 const button=$('#roomTransport');if(button)button.textContent=playing?'Ⅱ':'▶';
 const d=Number.isFinite(media.duration)?media.duration:0;
 if($('#roomProgress')){$('#roomProgress').style.width=(d?media.currentTime/d*100:0)+'%';$('#roomElapsed').textContent=time(media.currentTime);$('#roomDuration').textContent=time(d)}
 if(roomContext().stamp!==roomQueueStamp())renderRoomCrate();
}
function renderListeningRoom(){
 const state=roomContext(),ordered=roomOrderedAlbums();if(!albums.some(a=>a.Id===state.selected))state.selected=ordered[0]?.Id||null;
 $('#crumb').textContent='Listening Room';document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view==='room'));
 $('#main').innerHTML=`<div class="lr" id="lrRoot"><div class="lr-ambient" id="roomAmbient" aria-hidden="true"></div><div class="lr-lamp" aria-hidden="true"></div><div class="lr-head"><div><div class="pageheading"><h1>The Listening Room</h1></div><p class="subtext">Pull out a record. Take your time.${!auth?' Sample sleeves are on display — connect Jellyfin to listen.':''}</p></div><div class="lr-tools"><label class="visually-hidden" for="roomSearch">Find a record</label><input id="roomSearch" type="search" placeholder="Find an album or artist…" value="${esc(state.query)}"><label class="visually-hidden" for="roomFilter">Shelf</label><select id="roomFilter"><option value="all" ${state.filter==='all'?'selected':''}>All albums</option><option value="pinned" ${state.filter==='pinned'?'selected':''}>Pinned albums</option></select></div></div><section class="lr-stage"><section id="roomSleeve" class="lr-sleeve" aria-label="Selected record"></section><section id="roomDeck" class="lr-deck" aria-label="Turntable"></section></section><p id="roomStatus" class="lr-status" role="status"></p><section class="lr-shelf" aria-label="Record shelf"><div class="lr-shelf-head"><h2>The shelf</h2><span id="roomShelfCount"></span><button class="lr-round" id="roomShelfPrev" aria-label="Scroll shelf left">←</button><button class="lr-round" id="roomShelfNext" aria-label="Scroll shelf right">→</button></div><div id="roomRecords" class="lr-records"></div></section><section class="lr-crate room-crate" data-room-drop="crate" tabindex="0" role="group" aria-label="Play next crate"><div class="lr-shelf-head"><h2>The crate · play next</h2><span id="roomCrateCount"></span><button class="lr-link" id="roomAddSelected">＋ Add selected record</button><button class="lr-link" data-view="queue">Full queue ↗</button></div><div id="roomCrateRecords" class="lr-crate-records"></div><p id="roomCrateMore" class="lr-footnote"></p></section><p class="lr-footnote">Grab the exposed vinyl edge and pull it onto the platter. Release elsewhere to return it to the sleeve. Drag sleeves to rearrange the shelf or add them to the crate. Every action also has a button. Shelf order is remembered for this account.</p></div>`;
 $('#roomSearch').oninput=e=>{state.query=e.target.value;renderRoomShelf()};$('#roomFilter').onchange=e=>{state.filter=e.target.value;renderRoomShelf()};
 $('#roomRecords').addEventListener('scroll',updateRoomShelfArrows,{passive:true});
 $('#roomRecords').addEventListener('wheel',e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX)){e.currentTarget.scrollLeft+=e.deltaY;e.preventDefault()}},{passive:false});
 renderRoomShelf();renderRoomSleeve();renderRoomDeck();renderRoomCrate();updateRoomStatus();
 if(state.selected&&!state.cache.has(state.selected))roomAlbumTracks(state.selected).then(()=>{if(listeningRoom===state&&view==='room')renderRoomSleeve()}).catch(e=>{if(listeningRoom===state){state.message=e.message;updateRoomStatus()}});
}
document.addEventListener('click',e=>{
 if(view!=='room')return;
 if(e.target.closest('[data-room-vinyl],[data-room-pull]'))return;
 if(e.target.closest('.room-turntable')){const selected=roomContext().selected;if(selected)roomPlaceAlbum(selected,'play');return}
 const b=e.target.closest('button');if(!b)return;const d=b.dataset,state=roomContext();
 if(d.roomRecord)pickRoomAlbum(d.roomRecord);
 if(d.roomPlay)roomPlaceAlbum(d.roomPlay,'play');if(d.roomCrate)roomPlaceAlbum(d.roomCrate,'crate');
 if(d.roomGroup!==undefined)changeRoomQueue(Number(d.roomGroup),d.roomAction);
 if(d.roomCue!==undefined){if(state.stamp!==roomQueueStamp()){renderRoomCrate();return}const group=roomQueueGroups()[Number(d.roomCue)];if(group)start(queue,group.start,true)}
 if(b.id==='roomFlip'){state.flipped=!state.flipped;renderRoomSleeve()}
 if(b.id==='roomShelfPrev'||b.id==='roomShelfNext'){const r=$('#roomRecords');r.scrollBy({left:(b.id==='roomShelfPrev'?-1:1)*r.clientWidth*.8,behavior:'smooth'})}
 if(b.id==='roomShelfLeft'||b.id==='roomShelfRight'){const items=roomOrderedAlbums(),at=items.findIndex(a=>a.Id===state.selected),other=items[at+(b.id==='roomShelfLeft'?-1:1)];if(other){b.id==='roomShelfLeft'?roomReorderAlbum(state.selected,other.Id):roomReorderAlbum(other.Id,state.selected);renderRoomShelf()}}
 if(b.id==='roomAddSelected'&&state.selected)roomPlaceAlbum(state.selected,'crate');
 if(b.id==='roomTransport')$('#play').click();if(b.id==='roomNext')$('#next').click();if(b.id==='roomPrevious')$('#prev').click();
 if(b.id==='roomSleep'&&typeof openSleepTimer==='function')openSleepTimer();
});
document.addEventListener('dragstart',e=>{if(view!=='room')return;if(e.target.closest('[data-room-vinyl]')){e.preventDefault();return}const sleeve=e.target.closest('[data-room-record],[data-room-drag]');if(!sleeve)return;roomDrag={id:sleeve.dataset.roomRecord||sleeve.dataset.roomDrag,session:auth};e.dataTransfer.setData('text/plain',roomDrag.id);e.dataTransfer.effectAllowed='copyMove';document.body.classList.add('room-dragging')});
document.addEventListener('dragover',e=>{if(view==='room'&&roomDrag&&e.target.closest('[data-room-drop],[data-room-record]')){e.preventDefault();e.dataTransfer.dropEffect=e.target.closest('[data-room-drop]')?'copy':'move'}});
document.addEventListener('drop',e=>{const target=e.target.closest('[data-room-drop],[data-room-record]'),drag=roomDrag;roomDrag=null;document.body.classList.remove('room-dragging');if(view!=='room'||!target||!drag||drag.session!==auth)return;e.preventDefault();if(target.dataset.roomDrop)roomPlaceAlbum(drag.id,target.dataset.roomDrop);else if(roomReorderAlbum(drag.id,target.dataset.roomRecord))renderRoomShelf()});
document.addEventListener('dragend',()=>{roomDrag=null;document.body.classList.remove('room-dragging')});
document.addEventListener('keydown',e=>{
 if(view!=='room')return;
 if(e.target.matches('[data-room-drop]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();const id=roomContext().selected;if(id)roomPlaceAlbum(id,e.target.dataset.roomDrop);return}
 // Arrow keys browse the shelf when a record has focus.
 const rec=e.target.closest?.('[data-room-record]');if(rec&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();const next=e.key==='ArrowLeft'?rec.previousElementSibling:rec.nextElementSibling;if(next?.dataset.roomRecord){pickRoomAlbum(next.dataset.roomRecord);requestAnimationFrame(()=>$(`[data-room-record="${CSS.escape(next.dataset.roomRecord)}"]`)?.focus())}}
});
for(const name of ['play','pause','playing','ended','timeupdate'])listenToSongAudio(name,syncRoomPlayback);
function listeningRoomTrackChanged(){if(view==='room'){renderRoomDeck();renderRoomCrate();renderRoomSleeve()}}
