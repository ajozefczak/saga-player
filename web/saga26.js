'use strict';
const Saga26=(()=>{
  const C=SagaCatalog;
  const scope=()=>JSON.stringify([auth?.server,auth?.user]);
  function read(name,fallback){
    try{return JSON.parse(localStorage.getItem('saga26:'+name+':'+scope()))??fallback}catch{return fallback}
  }
  function save(name,value){
    try{localStorage.setItem('saga26:'+name+':'+scope(),JSON.stringify(value));return true}
    catch{toast('Could not save on this device.');return false}
  }
  let cache;
  function indexOfSongs(){
    if(cache?.items!==songs||cache.session!==auth){
      const settings=read('relations',{});
      cache={session:auth,items:songs,settings,...C.relations(songs,settings)};
    }
    return cache;
  }
  const versions=s=>indexOfSongs().group(s);
  function badge(s){
    const count=versions(s).length+videoChoices(s).length;
    return count>1?`<button class="versions-count" data-versions="${esc(s.Id)}" title="Other versions" aria-label="${count} versions">⇄ ${count}</button>`:'';
  }
  function panel(s){
    const others=versions(s).filter(x=>x.Id!==s.Id),performances=SagaLive.linked(s);
    return `<section class="np-card"><div class="np-card-heading"><h3>Other versions</h3><button data-versions="${esc(s.Id)}">Manage</button></div>
      ${performances.slice(0,3).map(SagaLive.partButton).join('')}${others.slice(0,3).map(x=>`<button class="variant" data-compare="${esc(x.Id)}">${art(x)}<span><b>${esc(C.version(x))}</b><small>${esc(x.Album||x.Name)}</small></span></button>`).join('')||(performances.length?'':'<small>Link another recording or cover.</small>')}</section>`;
  }
  function compare(id){
    const item=indexOfSongs().byId.get(id);if(!item)return;
    const same=current&&versions(current).some(x=>x.Id===id);
    dialog.close();
    if(same&&queue[index]){
      const list=queue.slice();list[index]=item;
      const media=mediaForControls(),fraction=media.duration?media.currentTime/media.duration:0;
      start(list,index,true,Math.max(0,Math.min(.995,fraction))*(item.RunTimeTicks||0)/1e7);
    }else start([item]);
  }
  function manage(s){
    if(!s||needConnection())return;
    const idx=indexOfSongs(),group=idx.group(s),ids=new Set(group.map(x=>x.Id)),data=idx.settings;
    const itemLine=x=>`${art(x)}<span><b>${esc(x.Name)}</b><small>${esc([C.artist(x),x.Album,x.ProductionYear,C.version(x)].filter(Boolean).join(' · '))}</small></span>`;
    const takes=SagaLive.linked(s),choices=videoChoices(s);
    modal(`<div class="relations"><h2>Song Relationships</h2><p>${esc(s.Name)} · ${group.length} recordings</p>
      ${group.map(x=>`<div class="version-row"><button class="variant" data-compare="${esc(x.Id)}">${itemLine(x)}</button>
        <button data-prefer="${esc(x.Id)}" title="Preferred in Your Sagas" aria-label="Prefer ${esc(x.Name)}" aria-pressed="${idx.pick(x)===x.Id}">${idx.pick(x)===x.Id?'★':'☆'}</button>
        ${group.length>1?`<button data-separate="${esc(x.Id)}">Separate</button>`:''}</div>`).join('')}
      ${takes.length?'<button class="chip" data-live-explorer="'+esc(s.Id)+'">Live Performance Explorer</button>':''}
      ${choices.length?'<h3>Videos & live performances</h3><p>★ opens by default. Choose a different star to change it.</p>':''}
      ${choices.map((v,i)=>`<div class="version-row">
        ${v.take?SagaLive.partButton(v.take):`<button class="variant" data-watch-choice="${i}"><span>▷ ${esc(v.name)}<small>${v.kind==='local'?'Local video · this session':v.segment?'Concert part':'Music video'}</small></span></button>`}
        <button data-default-choice="${i}" title="Set default video" aria-label="Default video: ${esc(v.name)}" aria-pressed="${i===0}">${i?'☆':'★'}</button>
        <button data-remove-choice="${i}">Unlink</button></div>`).join('')}
      <p>Click a recording to play or compare at the same relative position. ★ selects the version for Your Sagas.</p>
      <label>Search songs, videos and concert parts<input type="search" id="versionQuery" value="${esc(s.Name)}" placeholder="Title, artist, album or concert"></label>
      <div id="versionResults" class="media-matches" aria-live="polite"></div><p class="media-empty">No matches. Try another title or artist.</p></div>`);
    const host=$('.relations');
    function updateVideo(v,action){
      if(idx.session!==auth)return;
      try{
        saveVideoLink(s,v,idx.session,action);
        render();renderNowPanel();manage(s);
      }catch(e){toast(e.message)}
    }
    host.querySelectorAll('[data-default-choice]').forEach(b=>b.onclick=()=>updateVideo(choices[+b.dataset.defaultChoice],'prefer'));
    host.querySelectorAll('[data-remove-choice]').forEach(b=>b.onclick=()=>updateVideo(choices[+b.dataset.removeChoice],'remove'));
    host.querySelectorAll('[data-watch-choice]').forEach(b=>b.onclick=async()=>{
      if(idx.session!==auth)return;
      dialog.close();
      if(current?.Id!==s.Id)await start([s]);
      if(idx.session===auth&&current?.Id===s.Id)showMusicVideo(choices[+b.dataset.watchChoice]);
    });
    bindMediaSearch($('#versionQuery'),$('#versionResults'),s,v=>updateVideo(v,'add'),{recordings:query=>{

      const words=C.norm(query).split(' ');
      return songs.filter(x=>{
        if(ids.has(x.Id))return false;
        const key=C.norm([x.Name,C.artist(x),x.Album].join(' '));
        return words.every(w=>key.includes(w));
      }).slice(0,20).map(x=>`<button class="variant" data-link-song="${esc(x.Id)}">${itemLine(x)} ＋</button>`).join('');
    }});
    host.onclick=e=>{
      const b=e.target.closest('button');if(!b||idx.session!==auth)return;
      const {prefer,separate,linkSong}=b.dataset;
      const next={links:data.links||[],detached:data.detached||[],preferred:data.preferred||[]};
      if(prefer){
        next.preferred=next.preferred.filter(id=>!ids.has(id));
        if(idx.pick(s)!==prefer)next.preferred.push(prefer);
      }else if(separate){
        next.links=next.links.filter(pair=>!pair.includes(separate));
        next.detached=[...new Set([...next.detached,separate])];
        const rest=group.filter(x=>x.Id!==separate);
        for(const x of rest.slice(1))next.links.push([rest[0].Id,x.Id]);
      }else if(linkSong)next.links=[...next.links,[s.Id,linkSong]];
      else return;
      if(save('relations',next)){
        cache=null;render();renderNowPanel();manage(s);
      }
    };
  }
  function collapse(list,preferred){return indexOfSongs().collapse(list,preferred)}
  let genre='';
  const symbols=[
    [/metal|rock|punk/,'M14 2 4 14h7l-1 8 10-13h-7z'],
    [/jazz|blues|soul/,'M9 17V5l11-3v13M9 17a3 3 0 1 1-3-3h3m11 1a3 3 0 1 1-3-3h3M9 9l11-3'],
    [/film|soundtrack|cinema|score/,'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4'],
    [/folk|country|ambient/,'M12 2 5 12h4l-6 7h18l-6-7h4zM12 19v3'],
    [/pop|dance|disco/,'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z'],
    [/classical|orchestra/,'M2 9l10-6 10 6zM5 10v9M12 10v9M19 10v9M2 21h20'],
    [/./,'M3 10v4M7 6v12M12 2v20M17 7v10M21 10v4']
  ];
  function renderGenres(){
    discoveryNav('Genres','genres');
    const all=C.genres(songs,albums),selected=all.find(g=>g.name===genre);
    const main=$('#main');
    if(selected){
      const records=[...selected.albums.values()];
      main.innerHTML=pageHero({eyebrow:'GENRES',title:genre,meta:[selected.songs.length+' songs',records.length+' albums']})+
        pageBody(`<div class="chips"><button class="chip" data-genre="">← Genres</button>${selected.songs.length?'<button class="primary" id="playAll">▶ Play genre</button>':''}<button class="chip" data-genre-tv>Watch on Saga TV</button></div>
        ${records.length?`<div class="sectionhead"><h2>Albums</h2></div><div class="san-rail">${records.map(card).join('')}</div>`:''}
        <div class="sectionhead"><h2>Songs</h2></div>${songTable(selected.songs,genre)}`);
      return;
    }
    currentList=[];
    main.innerHTML=pageHero({title:'Genres',lead:'Explore your music by sound and style.',meta:[all.length+' genres',!auth?'Sample library':'']})+
      pageBody(tileToolbar('genres',all.length)+`<div class="cards tile-grid genre-grid" ${tileGridAttrs('genres')}>${all.map(g=>{
      const records=[...g.albums.values()],image=records.find(a=>a.ImageTags?.Primary)||g.songs.find(s=>s.ImageTags?.Primary)||records[0]||g.songs[0];
      const hue=[...g.name].reduce((h,ch)=>(h*31+ch.charCodeAt(0))%360,0);
      return `<button class="genre-tile" style="--hue:${hue}" data-genre="${esc(g.name)}">${art(image)}
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${symbols.find(([re])=>re.test(C.norm(g.name)))[1]}"/></svg>
        <strong>${esc(g.name)}</strong><small>${g.songs.length} songs · ${records.length} albums</small></button>`;
    }).join('')}</div>${all.length?'':'<p class="empty">Connect a library with genre tags on songs or albums.</p>'}`);
  }
  async function refreshTV(){
    const session=auth;
    await loadLibrary();
    if(session!==auth)throw Error('Connection changed.');
    collection=null;
    videos();
    const state=collection;
    await state.task;
    if(session!==auth||state!==collection)throw Error('Library changed. Try again.');
    if(state.error)throw Error(state.error);
    return videos().length;
  }
  let collection=null,filter='all',query='',artistFilter='',limit=36;
  function videos(){
    if(!collection||collection.session!==auth){
      const state=collection={session:auth,items:[],loading:!!auth,error:''};
      if(auth)state.task=allItems({IncludeItemTypes:'MusicVideo',Fields:'Genres,DateCreated,ProviderIds',SortBy:'DateCreated',SortOrder:'Descending'})
        .then(async items=>{await SagaLive.load();state.items=items.filter(v=>!SagaLive.find(v.Id))}).catch(e=>state.error=e.message).finally(()=>{
          state.loading=false;
          if(collection!==state||state.session!==auth||$('#search').value.trim())return;
          if(view==='videos')renderVideos();
          if(view==='artist'&&artistPage)artistVideos(artistPage.item);
        });
    }
    const items=new Map(collection.items.map(v=>[v.Id,{...v,video:{kind:'jellyfin',id:v.Id}}]));
    for(const song of songs){
      const clips=videoChoices(song).filter(v=>!v.segment&&!SagaLive.find(v.id));
      for(const [rank,video] of clips.entries()){
        const id=video.id||'local:'+song.Id+':'+video.localId,existing=items.get(id);
        items.set(id,{...song,ImageTags:null,...existing,Id:id,Name:existing?.Name||video.name||song.Name,video,song,rank});
      }
    }
    return [...items.values()];
  }
  function channelPool(items){
    const albumsById=new Map(albums.map(a=>[a.Id,a])),keys=new Map(),explicit=new Map();
    for(const v of items){
      if(v.song&&(!explicit.has(v.song.Id)||v.rank===0))explicit.set(v.song.Id,v);
      const k=C.key(v);if(k&&!keys.has(k))keys.set(k,v);
    }
    const used=new Set();
    const pool=songs.map(s=>{
      const song=C.withAlbum(s,albumsById.get(s.AlbumId));
      const inferred=keys.get(C.key(s));
      const match=explicit.get(s.Id)||(!inferred?.song&&inferred&&C.version(inferred)===C.version(song)?inferred:null);
      if(!match||used.has(match.Id))return {...song,song};
      used.add(match.Id);
      return {...match,Artists:match.Artists?.length?match.Artists:song.Artists,Genres:[...new Set([...song.Genres,...(match.Genres||[])])],ProductionYear:match.ProductionYear||song.ProductionYear,song};
    });
    const tracks=new Map(pool.map(x=>[x.song.Id,x.song]));
    const live=typeof SagaLive==='undefined'?[]:SagaLive.tv().map(take=>{
      const song=tracks.get(take.segment.song);
      if(!song)return take;
      return {...take,Genres:[...new Set([...(song.Genres||[]),...(take.Genres||[])])],
        Artists:[...new Set([...take.Artists,...(song.Artists||[])])],
        ProductionYear:take.ProductionYear||song.ProductionYear};
    });
    return pool.concat(items.filter(v=>!used.has(v.Id)),live);
  }
  function videoCard(item,position=0){
    const {video,Id}=item;
    return `<article class="clip-card"><button data-watch="${esc(Id)}"><span class="clip-thumb">▷${videoThumbnailHtml(video)}${position?`<em>Resume · ${time(position)}</em>`:''}</span>
      <b>${esc(item.Name)}</b><small>${esc(C.artist(item)||'Music video')}${item.ProductionYear?' · '+esc(item.ProductionYear):''}</small></button>
      ${video.kind==='jellyfin'?`<button class="clip-plus" title="Video playlists" aria-label="Video playlists for ${esc(item.Name)}" data-video-list="${esc(Id)}">＋</button>`:''}</article>`;
  }
  function artistVideos(item){
    const host=$('#artistVideos');if(!host||!auth)return;
    const matches=videos().filter(v=>[...(v.Artists||[]),C.artist(v.song||v)].some(a=>C.norm(a)===C.norm(item.Name))||v.ArtistItems?.some(a=>a.Id&&a.Id===item.Id));
    host.innerHTML=matches.length?`<div class="sectionhead"><h2>Music Videos</h2><button data-artist-videos="${esc(item.Name)}">View all ↗</button></div><div class="clip-grid">${matches.slice(0,6).map(v=>videoCard(v)).join('')}</div>`:'';
  }
  function renderVideos(){
    discoveryNav('Music Videos','videos');currentList=[];
    const items=videos(),lists=read('lists',[]),resume=read('resume',{}),main=$('#main');
    const artists=[...new Set(items.flatMap(v=>[...(v.Artists||[]),C.artist(v.song||v)]).filter(Boolean))].sort();
    const option=(id,name)=>`<option value="${esc(id)}" ${id===filter?'selected':''}>${esc(name)}</option>`;
    const pool=channelPool(items),auto=C.stations(Air.select(pool));
    const custom=customChannels().map(r=>({name:r.name,rules:r,breakItem:pool.find(x=>x.Id===r.ident),items:Air.select(pool,r)}));
    const lineup=auto.concat(custom);
    main.innerHTML=pageHero({title:'Music Videos',lead:'Watch your library or tune in to Saga TV.',
      meta:[items.length+' videos',artists.length+' artists',(auto.length+custom.length)+' channels']})+
      pageBody(`<div class="chips"><button class="primary" data-config-tv>＋ Channel Studio</button><button class="chip" id="airGuideOpen">TV Guide</button></div>
      <section id="tvStations"><div class="sectionhead"><h2>Saga TV</h2></div>
      <div class="stations">${stationCards(auto)}</div>
      ${!auto.length&&!collection.loading?'<p class="subtext">Automatic channels appear when a genre has at least three tracks.</p>':''}
      ${custom.length?`<div class="sectionhead"><h2>Your channels</h2></div><div class="stations">${stationCards(custom,true,auto.length)}</div>`:''}</section>
      ${collection.loading?'<p role="status">Loading Jellyfin music videos…</p>':''}
      ${collection.error?`<p role="alert">${esc(collection.error)} Retry in Settings → Jellyfin → Refresh music videos.</p>`:''}
      <div class="sectionhead"><h2>Video library</h2><button data-new-list>＋ Video playlist</button></div>
      <div class="video-filters"><input id="videoFind" placeholder="Find a video" aria-label="Find a video" value="${esc(query)}">
      <select id="videoArtist" aria-label="Artist"><option value="">All artists</option>${artists.map(a=>`<option ${C.norm(a)===C.norm(artistFilter)?'selected':''}>${esc(a)}</option>`).join('')}</select>
      <select id="videoView" aria-label="Video collection">${option('all','Recently added')+option('resume','Continue watching')+option('live','Live & concerts')+lists.map((l,i)=>option('list'+i,l.name)).join('')}</select>
      <button class="chip" id="watchAll">▶ Play all</button></div>${tileToolbar('videos',items.length)}<div class="cards tile-grid clip-grid" id="videoGrid" ${tileGridAttrs('videos')}></div>`);
    $('#airGuideOpen').onclick=()=>guide(lineup);
    $('#tvStations').onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.editTv!==undefined)configure(+b.dataset.editTv);
      else if(b.dataset.tune)tune((b.dataset.tune==='custom'?custom:auto)[+b.dataset.number],lineup);
    };
    const draw=()=>{
      const list=lists.find((l,i)=>filter==='list'+i);
      const lookup=new Map(items.map(v=>[v.Id,v]));
      const subset=list?list.ids.map(id=>lookup.get(id)).filter(Boolean):items;
      const shown=subset.filter(v=>(!artistFilter||[...(v.Artists||[]),C.artist(v.song||v)].some(a=>C.norm(a)===C.norm(artistFilter)))&&
        C.norm(v.Name+' '+C.artist(v)).includes(C.norm(query))&&(filter!=='live'||C.isLive(v))&&(filter!=='resume'||resume[v.Id]>0));
      $('#videoGrid').innerHTML=shown.slice(0,limit).map(v=>videoCard(v,resume[v.Id])).join('')+
        (shown.length>limit?'<button class="chip" id="moreVideo">Show more</button>':'')||
        '<p class="empty">No matching videos. Use Jellyfin Music Videos or link a video to a song.</p>';
      if($('#moreVideo'))$('#moreVideo').onclick=()=>{limit+=36;draw()};
      $('#watchAll').disabled=!shown.length;$('#watchAll').onclick=()=>broadcast(shown,list?.name||'Saga TV',false);
    };
    $('#videoFind').oninput=e=>{query=e.target.value;limit=36;draw()};
    $('#videoArtist').onchange=e=>{artistFilter=e.target.value;limit=36;draw()};
    $('#videoView').onchange=e=>{filter=e.target.value;limit=36;draw()};
    draw();
  }
  function editList(id){
    if(needConnection())return;
    const lists=read('lists',[]);
    modal(`<h2>Video playlists</h2><form id="tvCreate"><label>New playlist<input required maxlength="90" name="title"></label><button class="primary">Create</button></form>
      ${lists.map((l,i)=>`<div class="version-row"><button data-toggle-list="${i}">${esc(l.name)} · ${l.ids.length} ${id?(l.ids.includes(id)?'− Remove':'+ Add'):'↗'}</button><button data-delete-list="${i}">Delete</button></div>`).join('')}`);
    const done=()=>{if(save('lists',lists)){dialog.close();if(view==='videos')renderVideos()}};
    $('#tvCreate').onsubmit=e=>{e.preventDefault();const name=e.target.elements.title.value.trim();if(!name)return;lists.push({name,ids:id?[id]:[]});done()};
    dialog.querySelectorAll('[data-toggle-list]').forEach(b=>b.onclick=()=>{
      const l=lists[b.dataset.toggleList];
      if(!id){filter='list'+b.dataset.toggleList;dialog.close();renderVideos();return}
      l.ids=l.ids.includes(id)?l.ids.filter(x=>x!==id):[...l.ids,id];done();
    });
    dialog.querySelectorAll('[data-delete-list]').forEach(b=>b.onclick=()=>{
      if(b.textContent!=='Confirm'){b.textContent='Confirm';return}
      lists.splice(+b.dataset.deleteList,1);filter='all';done();
    });
  }
  function customChannels(){
    const saved=read('channels',null);
    if(Array.isArray(saved))return saved;
    const old=read('channel',null);
    return old?[{...old,name:'My Channel'}]:[];
  }
  function stationCards(stations,custom=false,base=0){
    return stations.map(({name,items},index)=>{
      const hue=[...name].reduce((h,ch)=>(h*31+ch.charCodeAt(0))%360,0);
      const videos=items.filter(item=>item.video).length;
      return `<article class="station" style="--hue:${hue}">
        <button class="station-play" data-tune="${custom?'custom':'auto'}" data-number="${index}" ${items.length?'':'disabled'}>
        <i>${items.length?'▶':'—'} &nbsp; ${'CH '+String(base+index+1).padStart(2,'0')}</i>
        <b>${esc(name)}</b><small>${items.length?items.length+' tracks · '+videos+' videos':'No matches · edit rules'}</small></button>
        ${custom?`<button class="station-edit" data-edit-tv="${index}" aria-label="Edit ${esc(name)}">Edit</button>`:''}</article>`;
    }).join('');
  }
  function configure(index=-1){
    if(needConnection())return;
    const session=auth,channels=customChannels(),r=channels[index]||{},pool=channelPool(videos());
    modal(`<h2>Channel Studio</h2><form id="tvRules">
      <label>Channel name<input required maxlength="54" name="title" value="${esc(r.name)}" placeholder="Night drive"></label>
      <label>Genre contains<input name="genre" value="${esc(r.genre)}" list="tvTags" placeholder="Any genre"></label>
      <datalist id="tvTags">${[...new Set(pool.flatMap(item=>item.Genres||[]))].sort().map(g=>`<option value="${esc(g)}"></option>`).join('')}</datalist>
      <label>Artists · separate with ;<input name="artist" value="${esc(r.artist)}" placeholder="Any artist"></label>
      <div class="studio-pair"><label>From year<input name="from" type="number" min="1" max="9999" value="${esc(r.from)}"></label>
      <label>Until year<input name="to" type="number" min="1" max="9999" value="${esc(r.to)}"></label></div>
      <label>Video source preference<select name="source">
        ${[['preferOfficial','Prefer official, fallback to live'],['official','Official videos only'],['preferLive','Prefer live performances'],['mix','Mix all versions']]
          .map(([id,label])=>`<option value="${id}" ${r.source===id?'selected':''}>${label}</option>`).join('')}
      </select></label>
      <p>Official means a regular music video. Link concert parts in Song Relationships to use them as alternatives.</p>
      <label class="shelf-check"><input name="only" type="checkbox" ${r.only?'checked':''}> Videos only</label>
      <label class="shelf-check"><input name="live" type="checkbox" ${r.live?'checked':''}> Live performances only</label>
      <h3>Programming</h3>
      <label>Default show<select name="program">${Air.names.map(n=>`<option ${n===r.program?'selected':''}>${n}</option>`).join('')}</select></label>
      <p>Optional daily changes · one per line, hour and show name. Shows start after the current track. Empty shows use Rotation.</p>
      <textarea name="plan" rows="4" placeholder="0 Rotation&#10;18 Artist Takeover&#10;21 Live After Dark">${esc((r.blocks||[]).map(b=>b.hour+' '+b.program).join('\n'))}</textarea>
      <label>Minimum artist gap in minutes (when possible)<input name="gap" type="number" min="0" max="240" value="${r.gap||0}"></label>
      <p>Rotation weights · set zero to exclude a source. Ordered shows use their own sequence.</p>
      <div class="studio-pair">${['audio','clips','concerts'].map((k,i)=>`<label>${['Canvas / audio','Videos','Concerts'][i]}<input required type="number" min="0" max="100" name="${k}" value="${r[k]??1}"></label>`).join('')}</div>
      <label>Station break every sixth slot<select name="ident"><option value="">Off</option>${pool.filter(x=>x.video&&!x.segment).map(x=>`<option value="${esc(x.Id)}" ${r.ident===x.Id?'selected':''}>${esc(x.Name)}</option>`).join('')}</select></label>
      <h3>On-screen graphics</h3>
      <label>Logo image<input id="airLogo" type="file" accept="image/*"></label>
      <label class="shelf-check"><input id="airClear" type="checkbox"> Remove saved logo</label>
      <div class="studio-pair"><label>Accent<input type="color" name="accent" value="${esc(r.accent||'#d3fc83')}"></label>
      ${[['corner','Logo',['Top left','Bottom left','Bottom right']],['effect','Titles',['Slide','Fade','Still']]].map(([k,label,options])=>`<label>${label}<select name="${k}">${options.map(n=>`<option ${r[k]===n?'selected':''}>${n}</option>`).join('')}</select></label>`).join('')}</div>
      ${[['retro','Retro TV · 4:3'],['news','Library news ticker']].map(([k,label])=>`<label class="shelf-check"><input type="checkbox" name="${k}" ${r[k]?'checked':''}>${label}</label>`).join('')}
      <p class="subtext" role="status" id="tvMatches"></p>
      <div class="chips"><button class="primary">Save channel</button>${index<0?'':'<button type="button" class="chip" id="tvDelete">Delete</button>'}</div></form>`);
    const form=$('#tvRules'),status=$('#tvMatches');
    function values(){
      const {title, ...rules}=Object.fromEntries(new FormData(form));
      return {...rules,name:title.trim(),genre:rules.genre.trim(),artist:rules.artist.trim()};
    }
    function commit(){
      if(session!==auth)return dialog.close();
      if(save('channels',channels)){dialog.close();if(view==='videos')renderVideos()}else status.textContent='Could not save channels on this device.';
    }
    form.oninput=()=>{
      const rules=values();
      status.textContent=Air.select(pool,rules).length+' matching tracks';
    };
    form.oninput();
    form.onsubmit=async e=>{
      e.preventDefault();const rules=values();
      rules.blocks=rules.plan.split(/\r?\n/).filter(x=>x.trim()).map(x=>{
        const [h,...words]=x.trim().split(/\s+/);
        return {hour:Number(h),program:words.join(' ')};
      });
      delete rules.plan;
      if(rules.blocks.some(b=>!Number.isInteger(b.hour)||b.hour<0||b.hour>23||!Air.names.includes(b.program))||new Set(rules.blocks.map(b=>b.hour)).size!==rules.blocks.length)
        return status.textContent='Use a unique hour (0–23) and an exact show name on each line.';
      if(!Air.select(pool,rules).length)return status.textContent='No matches. Check filters and weights.';
      const file=$('#airLogo').files[0];
      try{rules.logo=file?await sagaPhoto(file,220):$('#airClear').checked?'':r.logo}
      catch(err){status.textContent=err.message;return}
      if(!form.isConnected||session!==auth)return;
      if(!rules.name)return status.textContent='Enter a channel name.';
      if(channels.some((c,i)=>i!==index&&C.norm(c.name)===C.norm(rules.name)))return status.textContent='This name is already in use.';
      if(rules.from&&rules.to&&+rules.from>+rules.to)return status.textContent='Check the year range.';
      if(index<0)channels.push(rules);else channels[index]=rules;
      commit();
    };
    if(index>=0)$('#tvDelete').onclick=e=>{
      if(e.currentTarget.textContent!=='Confirm delete'){e.currentTarget.textContent='Confirm delete';return}
      channels.splice(index,1);commit();
    };
  }
  const clock=t=>new Date(t*1000).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
  function schedule(station,stamp=Date.now()){
    const key=new Date(stamp).toDateString();
    if(station.date!==key){station.entries=Air.day(station,stamp);station.date=key}
    return station.entries;
  }
  function guide(lineup){
    modal('<h2>TV Guide</h2><div class="chips"><button class="chip" id="airPast">Broadcast history</button><button class="chip" id="airNow">On air & next</button></div><div id="airGuide"></div>');
    const host=$('#airGuide');
    let history=false;
    function show(past){
      history=past;
      const t=Date.now()/1000;
      host.innerHTML='<p>'+(past?'Previous 24 hours · reconstructed from current rules':'Local time · select a channel to watch live')+'</p>'+lineup.map((st,i)=>{
        const today=schedule(st),index=Air.current(today,t);
        if(index<0)return '';
        let slots=past?today.slice(0,index):today.slice(index,index+9);
        if(past)slots=Air.day(st,today[0].start*1000-1).concat(slots).filter(x=>x.end>t-86400).reverse();
        else if(slots.length<9)slots=slots.concat(Air.day(st,today.at(-1).end*1000).slice(0,9-slots.length));
        return '<h3><button data-air="'+i+'">'+(i+1)+' · '+esc(st.name)+' ▶</button></h3><div class="air-rail">'+slots.map((x,j)=>
          '<div><strong>'+clock(x.start)+' – '+clock(x.end)+'</strong><small>'+esc(x.program)+'</small><b>'+esc(x.item.Name)+'</b>'+esc(C.artist(x.item))+'</div>').join('')+'</div>';
      }).join('')||'Create a channel with matching tracks first.';
    }
    const updateGuide=setInterval(()=>{
      if(!host.isConnected||!dialog.open){clearInterval(updateGuide);return}
      if(!history){
        const rails=[...host.querySelectorAll('.air-rail')].map(e=>e.scrollLeft);
        show(false);host.querySelectorAll('.air-rail').forEach((el,i)=>el.scrollLeft=rails[i]||0);
      }
    },30000);
    dialog.addEventListener('close',()=>clearInterval(updateGuide),{once:true});
    host.onclick=e=>{const b=e.target.closest('[data-air]');if(b){dialog.close();tune(lineup[+b.dataset.air],lineup)}};
    $('#airPast').onclick=()=>show(true);$('#airNow').onclick=()=>show(false);show(false);
  }
  function tune(station,lineup=[station]){
    if(needConnection()||!station?.items.length)return;
    broadcast(station.items,station.name,true,{station,lineup});
  }
  async function tuneGenre(name){
    if(needConnection())return;
    videos();const state=collection;
    if(state.loading){toast('Loading channel…');await state.task}
    if(collection!==state||auth!==state.session||view!=='genres'||genre!==name||live)return;
    tune({name,items:Air.select(channelPool(videos()).filter(item=>item.Genres?.some(g=>C.norm(g)===C.norm(name))))});
  }
  let live=null;
  function broadcast(list,station,channel,air=null){
    if(needConnection())return;
    if(!list.length)return toast('Nothing matches this channel. Check genres, years or channel rules.');
    if(live)return;
    const session=auth,screen=document.createElement('dialog'),resume=read('resume',{});
    const previous=mediaForControls(),wasPlaying=!previous.paused&&!previous.ended,previousSong=current;
    if(videoOpen)musicVideo.pause();
    audio.pause();
    screen.className='tv-screen';document.body.append(screen);live=screen;
    screen.innerHTML=`<div class="tv-frame"><div class="tv-stage"></div><div class="tv-brand"><strong>ᛋ</strong> ${esc(station)}</div>
      <div class="tv-tools"><button title="Previous" aria-label="Previous">⏮</button><button title="Next" aria-label="Next">⏭</button>
      <button aria-label="Full screen" title="Full screen">⛶</button><button aria-label="Close" title="Close">×</button></div></div>`;
    const stage=screen.querySelector('.tv-stage'),[prev,nextBtn,full,close]=screen.querySelectorAll('button');
    let position=0,cleanup=()=>{},volume=audio.volume,failures=0;
    function finish(){
      if(live!==screen)return;
      clearTimeout(digitTimer);clearTimeout(boundary);stopRemote();cleanup();live=null;screen.remove();
      if(session===auth&&wasPlaying&&current===previousSong&&previous===mediaForControls()&&previous.paused)previous.play().catch(()=>{});
      if(view==='videos'&&session===auth&&!$('#search').value.trim())renderVideos();
    }
    screen.onclose=()=>{if(!screen.open)finish()};
    const stopTv=()=>{if(screen.open)screen.close()};
    listenForMusic();
    function listenForMusic(){
      document.addEventListener('playing',onOtherMedia,true);
      function onOtherMedia(event){
        if(event.target===audio||event.target===musicVideo)stopTv();
      }
      screen.addEventListener('close',()=>{if(!screen.open)document.removeEventListener('playing',onOtherMedia,true)});
    }
    screen.addEventListener('keydown',e=>e.stopPropagation());
    screen.addEventListener('click',e=>e.stopPropagation());
    close.onclick=()=>screen.close();
    full.onclick=async()=>{
      try{
        if(document.fullscreenElement)await document.exitFullscreen();
        else await stage.parentElement.requestFullscreen();
      }catch{toast('Full screen unavailable.')}
    };
    prev.onclick=()=>switchTo((position+list.length-1)%list.length);
    nextBtn.onclick=()=>switchTo((position+1)%list.length);
    screen.onkeydown=e=>{
      if(e.code==='Space'&&e.target.tagName!=='BUTTON'&&e.target.tagName!=='VIDEO'){
        e.preventDefault();const m=stage.querySelector('.tv-media');if(m)m.paused?m.play().catch(()=>{}):m.pause();
      }
    };
    let airIndex=air?.lineup.indexOf(air.station),slots=[],offset=0,onAir=!!air,digits='',digitTimer,stopRemote=()=>{},boundary;
    const tools=screen.querySelector('.tv-tools');
    function surf(direction){
      for(let j=0;j<air.lineup.length;j++){
        airIndex=(airIndex+direction+air.lineup.length)%air.lineup.length;
        if(air.lineup[airIndex].items.length)return join();
      }
    }
    function join(){
      if(!screen.open||auth!==session)return;
      const st=air.lineup[airIndex],rules=st.rules||{},t=Date.now()/1000;
      if(air.station!==st)air.retro=undefined;
      air.station=st;onAir=true;
      slots=schedule(st);const i=Air.current(slots,t);
      slots=slots.slice(i);if(slots.length<2)slots=slots.concat(Air.day(st,slots.at(-1).end*1000));
      list=slots.map(x=>x.item);offset=t-slots[0].start;
      const brand=screen.querySelector('.tv-brand');
      brand.innerHTML=(rules.logo?'<img alt="" src="'+esc(rules.logo)+'">':'<strong>ᛋ</strong>')+' '+(airIndex+1)+' · '+esc(st.name);
      brand.dataset.corner=rules.corner||'Top left';
      screen.style.setProperty('--air',rules.accent||'#d3fc83');
      screen.dataset.effect=rules.effect||'Slide';
      screen.classList.toggle('retro',air.retro??!!rules.retro);
      screen.querySelector('.air-news').textContent=rules.news?'NEW IN YOUR LIBRARY   •   '+air.news:'';
      failures=0;switchTo(0);
    }
    function command(key){
      if(!screen.open||auth!==session)return;
      const m=stage.querySelector('.tv-media');
      if(key==='next'||key==='prev')surf(key==='next'?1:-1);
      if(key==='live')join();
      if(key==='start'){onAir=false;offset=0;switchTo(position)}
      if(key==='pause'&&m){clearTimeout(boundary);onAir=false;m.paused?m.play().catch(()=>{}):m.pause()}
      if(key==='retro'){air.retro=screen.classList.toggle('retro');}
      if(key==='pip'&&m?.requestPictureInPicture){
        m.requestPictureInPicture().then(()=>{
          if(!screen.open)return;
          screen.close();screen.show();
          screen.classList.add('air-floating');
          screen.oncancel=e=>{if(screen.classList.contains('air-floating'))e.preventDefault()};
          m.addEventListener('leavepictureinpicture',()=>{if(screen.open){screen.classList.remove('air-floating');screen.close();screen.showModal()}},{once:true});
        }).catch(()=>{tools.querySelector('[data-cmd="pip"]').textContent='PiP unavailable'});
      }
    }
    if(air){
      air.news=[...songs].sort((a,b)=>String(b.DateCreated||'').localeCompare(String(a.DateCreated||''))).slice(0,8).map(x=>C.artist(x)+' — '+x.Name).join('   •   ');
      tools.insertAdjacentHTML('beforeend','<button data-cmd="start">From start</button><button data-cmd="live">Live</button><button data-cmd="retro">Retro</button><button data-cmd="pip">PiP</button><button data-cmd="remote">Remote</button><output></output>');
      screen.querySelector('.tv-frame').insertAdjacentHTML('beforeend','<div class="air-news"></div><div class="air-pair" hidden></div>');
      const pair=screen.querySelector('.air-pair');
      tools.onclick=e=>{
        const cmd=e.target.closest('button')?.dataset.cmd;
        if(cmd==='remote'){
          if(pair.hidden){pair.hidden=false;stopRemote=airRemote(pair,command)}
          else{pair.hidden=true;stopRemote()}
        }else if(cmd)command(cmd);
      };
      screen.addEventListener('keydown',e=>{
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();surf(e.key==='ArrowUp'?1:-1)}
        if(/^\d$/.test(e.key)){
          digits=(digits+e.key).slice(-3);tools.querySelector('output').textContent=digits;
          clearTimeout(digitTimer);digitTimer=setTimeout(()=>{
            if(air.lineup[+digits-1]?.items.length){airIndex=+digits-1;join()}
            digits='';tools.querySelector('output').textContent='';
          },750);
        }
      });
      prev.onclick=()=>surf(-1);nextBtn.onclick=()=>surf(1);
    }
    function switchTo(i,audioOnly=false,mp3=false){
      clearTimeout(boundary);cleanup();cleanup=()=>{};
      if(session!==auth||!screen.open){screen.close();return}
      position=i;
      const item=list[i],movie=item.video&&!audioOnly,s=item.song||item;
      const upcoming=list[i+1]||(channel?list[0]:null);
      const artist=C.artist(item)||C.artist(s);
      stage.innerHTML=`<div class="tv-visual">${art(s)}<div class="tv-wave">${Array.from({length:34},(_,n)=>`<i style="animation-delay:-${(n*17)%29/20}s"></i>`).join('')}</div></div>
        <div class="tv-canvas"></div>${movie?'<video class="tv-media" playsinline controls></video>':'<audio class="tv-media" controls></audio>'}
        <div class="tv-info"><span>${movie?'MUSIC VIDEO':'NOW PLAYING'}</span><b>${esc(item.Name)}</b>${esc(artist)}</div>
        <div class="tv-next" hidden>UP NEXT · ${esc(upcoming&&(C.artist(upcoming)||upcoming.Name))}</div>
        <button class="tv-retry" hidden>Play</button>`;
      if(air){
        if(slots[i].program==='Station break'||i===0&&air.ident!==air.station){
          const ident=document.createElement('div');ident.className='air-ident';
          ident.innerHTML=screen.querySelector('.tv-brand').innerHTML;
          stage.append(ident);air.ident=air.station;
        }
        const label=stage.querySelector('.tv-info span');
        label.textContent=(onAir?'LIVE':'REPLAY')+' · '+slots[i].program+' · '+clock(slots[i].start);
        if(upcoming){
          const imageItem=upcoming.segment?SagaLive.find(upcoming.segment.concert):upcoming;
          const thumb=imageItem?.ImageTags?.Primary?imageItem:upcoming.song||imageItem;
          if(thumb)stage.querySelector('.tv-next').insertAdjacentHTML('afterbegin',art(thumb));
        }
        tools.querySelector('[data-cmd="pip"]').hidden=!movie||!document.pictureInPictureEnabled;
      }
      const media=stage.querySelector('.tv-media'),info=stage.querySelector('.tv-info'),nextLabel=stage.querySelector('.tv-next'),retry=stage.querySelector('.tv-retry');
      stage.classList.toggle('tv-audio',!movie);
      const stopCanvas=movie?()=>{}:tvCanvas(stage.querySelector('.tv-canvas'),s,media);
      const canResume=movie&&!channel&&item.video.kind==='jellyfin';
      let disposed=false,timeout,last=0,waiting=false;
      function remember(){
        if(!canResume||session!==auth||!media.duration)return;
        if(media.currentTime>=5&&media.duration-media.currentTime>4)resume[item.Id]=Math.floor(media.currentTime);
        else delete resume[item.Id];
        save('resume',resume);
      }
      cleanup=()=>{
        disposed=true;clearTimeout(timeout);remember();stopCanvas();
        volume=media.volume;media.pause();media.removeAttribute('src');media.load();
      };
      media.volume=volume;
      if(movie)stage.querySelector('.tv-visual').hidden=true;
      media.onloadedmetadata=()=>{
        if(disposed)return;
        if(air){
          const elapsed=onAir?Math.max(0,Date.now()/1000-slots[i].start):offset;
          if(onAir&&elapsed>=slots[i].end-slots[i].start)return join();
          media.currentTime=(item.segment?.start||0)+elapsed;
          play();
        }else if(item.segment)media.currentTime=item.segment.start;
        else if(canResume&&resume[item.Id]&&resume[item.Id]<media.duration-3)media.currentTime=resume[item.Id];
      };
      media.ontimeupdate=()=>{
        if(disposed)return;
        if(auth!==session){screen.close();return}
        if(item.segment&&media.currentTime>=item.segment.end){media.onended();return}
        if(item.segment&&media.currentTime<item.segment.start-.1){media.currentTime=item.segment.start;return}
        const t=media.currentTime-(item.segment?.start||0),left=onAir?slots[i].end-Date.now()/1000:(item.segment?.end||media.duration)-media.currentTime;
        if(air&&!onAir)info.querySelector('span').textContent='REPLAY · '+slots[i].program;
        info.classList.toggle('tv-away',t>7&&left>9);
        nextLabel.hidden=!upcoming||!(left<=9);
        if(t-last>10){last=t;remember()}
      };
      if(air)media.onseeking=()=>{
        if(!disposed&&Math.abs(media.currentTime-(item.segment?.start||0)-(Date.now()/1000-slots[i].start))>2)onAir=false;
      };
      media.onplaying=()=>{
        if(disposed)return;
        if(air&&onAir){
          clearTimeout(boundary);boundary=setTimeout(()=>{if(!disposed&&onAir)join()},Math.max(10,slots[i].end*1000-Date.now()));
        }
        failures=0;retry.hidden=true;stage.classList.add('on-air')};
      media.onpause=()=>{if(air&&!disposed&&!waiting&&!media.ended){onAir=false;clearTimeout(boundary)};stage.classList.remove('on-air')};
      media.onended=()=>{
        if(disposed)return;
        if(air){
          if(waiting)return;
          if(onAir&&Date.now()/1000>=slots[i].end-.75){
            waiting=true;media.pause();
            clearTimeout(boundary);boundary=setTimeout(join,Math.max(5,slots[i].end*1000-Date.now()));return;
          }
          onAir=false;offset=0;if(!list[i+1])return join();
        }
        if(upcoming)switchTo((i+1)%list.length);else screen.close();
      };
      media.onerror=()=>{
        if(disposed)return;
        if(movie&&item.song){switchTo(i,true);return}
        if(!movie&&!mp3){switchTo(i,true,true);return}
        retry.textContent='Unavailable · Retry';retry.hidden=false;
        if(++failures<Math.min(5,list.length)&&upcoming)timeout=setTimeout(()=>{if(air){onAir=false;offset=0}switchTo((i+1)%list.length)},1800);
      };
      const play=()=>media.play().catch(()=>{if(!disposed)retry.hidden=false});
      retry.onclick=()=>media.error?switchTo(i):play();
      media.src=movie?videoFrameUrl(item.video):streamUrl(s,mp3?'Transcode':'DirectPlay');
      if(!air)play();else media.load();
    }
    screen.showModal();if(air)join();else switchTo(0);
  }
  let hover=null;
  function endPreview(){
    if(!hover)return;
    const {video,timer}=hover;clearTimeout(timer);
    video.pause();video.removeAttribute('src');video.load();video.remove();hover=null;
  }
  document.addEventListener('pointerover',e=>{
    const button=e.target.closest?.('[data-watch]');if(!button||button.contains(e.relatedTarget))return;
    endPreview();
    const video=document.createElement('video');video.muted=true;video.playsInline=true;
    const timer=setTimeout(()=>{
      if(!button.isConnected||live)return;
      const item=videos().find(v=>v.Id===button.dataset.watch);if(!item)return;
      video.className='tv-preview';
      button.querySelector('.clip-thumb').append(video);
      video.onloadedmetadata=()=>{video.currentTime=Math.min(15,video.duration*.12)};
      video.src=videoFrameUrl(item.video);video.play().catch(()=>{});
    },420);
    hover={video,timer};
  });
  document.addEventListener('pointerout',e=>{
    const button=e.target.closest?.('[data-watch]');if(button&&!button.contains(e.relatedTarget))endPreview();
  });
  document.addEventListener('click',e=>{
    const button=e.target.closest('button');if(!button)return;
    const d=button.dataset;
    if(d.versions)manage(indexOfSongs().byId.get(d.versions)||currentList.find(s=>s.Id===d.versions)||(current?.Id===d.versions?current:null));
    if(d.compare)compare(d.compare);
    if(d.genre!==undefined){genre=d.genre;render();$('.shell').scrollTop=0}
    if(d.genreTv!==undefined)tuneGenre(genre);
    if(d.artistVideos){artistFilter=d.artistVideos;query='';filter='all';view='videos';render()}
    if(d.watch){endPreview();broadcast(videos().filter(v=>v.Id===d.watch),'Saga TV',false)}
    if(d.configTv!==undefined)configure();
    if(d.videoList||d.newList!==undefined)editList(d.videoList);
    if(button.id==='versionsNow')manage(current);
    if(button.id==='groupVersions'){save('group',!read('group',false));render()}
  });
  function enter(){
    endPreview();
    if(live&&collection?.session!==auth)live.close();
    if(collection&&collection.session!==auth){collection=null;query='';filter='all';artistFilter='';genre=''}
  }
  return {badge,panel,manage,refreshTV,resetVideos(){collection=null},collapse,artistVideos,renderGenres,renderVideos,enter,
    grouped:()=>read('group',false),get genre(){return genre},set genre(value){genre=value||''}};
})();
