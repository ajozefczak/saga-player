'use strict';
const SagaLive=(()=>{
  const M=LiveModel,C=SagaCatalog,enc=encodeURIComponent;
  let state,route='',filter='',sort='new',genre='',artist='',year='',quality='',watched='',playerDialog;
  function context(){
    if(state?.session===auth)return state;
    playerDialog?.close();
    route=filter=genre=artist=year=quality=watched='';
    const key='saga-live-v1:'+JSON.stringify([auth?.server,auth?.user]);
    let saved={};
    try{saved=JSON.parse(localStorage.getItem(key))||{}}catch{}
    state={session:auth,key,data:{library:'',edits:{},positions:{},pins:[],favorites:[],queue:[],lists:[],history:[],...saved},items:[],byId:new Map(),error:'',ready:false};
    return state;
  }
  function save(changes){
    const st=context(),next={...st.data,...changes};
    try{localStorage.setItem(st.key,JSON.stringify(next));st.data=next;if(changes.edits)st.links=null;return true}
    catch{toast('Unable to save Saga Live on this device.');return false}
  }
  const find=id=>context().byId.get(id);
  const artistOf=item=>C.artist(item)||item.AlbumArtists?.[0]?.Name||item.Name.split(/\s[-–—]\s/)[0];
  const rowsFor=item=>M.clips(item,context().data.edits[item.Id]??M.chapters(item));
  const ref=r=>({concert:r.concert,start:r.start});
  const same=(a,b)=>a.concert===b.concert&&a.start===b.start;
  const resolve=r=>{const x=find(r.concert);return x&&rowsFor(x).find(y=>same(r,y))};
  const image=(item,type,index)=>esc(endpoint('/Items/'+enc(item.Id)+'/Images/'+type+(index==null?'':'/'+index),{api_key:auth.token,maxWidth:type==='Backdrop'?1600:450}));
  const link=item=>({kind:'jellyfin',id:item.Id,name:item.Name});
  const source=item=>videoFrameUrl(link(item));
  const sec=item=>context().data.positions[item.Id]||0;
  const kind=item=>{const h=item.Height||item.MediaStreams?.find(t=>t.Type==='Video')?.Height;return h>=2000?'4K':h>=1000?'1080p':h>=700?'720p':h?'SD':''};
  function load(){
    const st=context();
    if(!auth||!st.data.library||st.ready||st.error)return Promise.resolve(st.items);
    if(st.pending)return st.pending;
    st.pending=allItems({ParentId:st.data.library,IncludeItemTypes:'MusicVideo,Movie,Video',Fields:'Chapters,Genres,Overview,DateCreated,MediaStreams,MediaSources,People',SortBy:'DateCreated',SortOrder:'Descending'})
      .then(items=>{
        if(st!==state||st.session!==auth)return [];
        st.ready=true;st.items=items;st.byId=new Map(items.map(x=>[x.Id,x]));st.links=null;return items;
      }).catch(e=>{st.error=e.message;return []}).finally(()=>{
        st.pending=null;
        if(st!==state||st.session!==auth)return;
        if(['home','artist','shelf','search','journal','queue'].includes(view)&&!dialog.open)render();
        if(view==='concerts'&&!$('#search').value.trim())draw();
        if(current&&typeof renderNowPanel==='function')renderNowPanel();
      });
    return st.pending;
  }
  async function configure(){
    if(needConnection())return;
    const st=context();
    modal('<h2>Concert library</h2><p id="liveConfig">Loading Jellyfin libraries…</p>');
    const host=$('#liveConfig');
    try{
      const data=await api('/UserViews',{query:{UserId:auth.user}}).catch(()=>api('/Users/'+enc(st.session.user)+'/Views'));
      if(!host.isConnected||st!==context())return;
      const views=data.Items.filter(v=>!['music','books','photos','playlists','boxsets'].includes(C.norm(v.CollectionType)));
      host.innerHTML=`Choose a dedicated Jellyfin video library. Its full recordings will be excluded from Music Videos.
        <select id="liveLibrary"><option value="">Not configured</option>${views.map(v=>`<option value="${esc(v.Id)}" ${v.Id===st.data.library?'selected':''}>${esc(v.Name)}</option>`).join('')}</select>
        <button class="primary" id="liveSet">Save library</button>`;
      $('#liveSet').onclick=()=>{
        if(st!==context()||!save({library:$('#liveLibrary').value}))return;
        dialog.close();state=null;Saga26.resetVideos();view='concerts';$('#search').value='';render();
      };
    }catch(e){if(host.isConnected)host.textContent=e.message}
  }
  function cardLive(item){
    return `<button class="card gig" data-gig="${esc(item.Id)}"><div class="art"><span class="symbol">♫</span><img loading="lazy" src="${image(item,'Primary')}" alt="">
      ${sec(item)&&M.duration(item)?`<progress value="${sec(item)}" max="${M.duration(item)}"></progress>`:''}</div>
      <b>${esc(item.Name)}</b><small>${esc([artistOf(item),item.ProductionYear,kind(item)].filter(Boolean).join(' · '))}</small></button>`;
  }
  function rail(items,title){
    return items.length?`<div class="sectionhead"><h2>${esc(title)}</h2><button data-view="concerts">Concerts ↗</button></div><div class="san-rail">${items.map(cardLive).join('')}</div>`:'';
  }
  const continuing=()=>context().items.filter(item=>sec(item)>0);
  function options(label,values,value){
    return `<select aria-label="${label}" id="gig${label}"><option value="">All ${label.toLowerCase()}</option>${[...new Set(values.filter(Boolean))].sort().map(v=>`<option ${String(v)===value?'selected':''}>${esc(v)}</option>`).join('')}</select>`;
  }
  function draw(){
    const st=context(),main=$('#main'),items=st.items;
    discoveryNav('Concerts','concerts');currentList=[];
    if(route&&find(route))return detail(find(route));
    const head=pageHero({title:'Concerts',lead:'Live performances, one set at a time.',meta:[items.length+' recordings',st.data.lists.length+' local playlists']});
    const tools=`<div class="chips"><button class="chip" data-live-config>Concert library</button>
      ${st.data.library?'<button class="chip" data-live-reload>Refresh</button>':''}</div>`;
    if(!auth||!st.data.library||!st.ready||!items.length){
      main.innerHTML=head+pageBody(tools+`<p class="empty">${!auth||!st.data.library?'Select your Jellyfin concert library to get started.':esc(st.error)||(st.ready?'No recordings found.':'Loading concerts…')}</p>`);
      if(!st.error)load();return;
    }
    const featured=items[Math.floor(Date.now()/86400000)%items.length];
    main.innerHTML=head+pageBody(tools+
      `<button class="gig-feature" data-gig="${esc(featured.Id)}">${artistBanner(featured)}<span>FEATURED CONCERT</span><strong>${esc(featured.Name)}</strong></button>
      ${rail(continuing(),'Continue watching')}${rail(items.slice(0,6),'Recently added')}
      ${localLists()}
      <div class="sectionhead"><h2>Your collection</h2>${tileSizer('concerts')}</div>
      <div class="video-filters"><input placeholder="Find a concert" aria-label="Find a concert" id="gigFind" value="${esc(filter)}">
      ${options('Artists',items.map(artistOf),artist)}${options('Years',items.map(x=>x.ProductionYear),year)}
      ${options('Genres',items.flatMap(x=>x.Genres||[]),genre)}${options('Resolutions',items.map(kind),quality)}
      ${options('States',['Watched','In progress','Unwatched'],watched)}
      <select aria-label="Order" id="gigSort"><option value="new">Recently added</option><option value="name">Name</option><option value="year">Newest release</option></select></div>
      <div class="cards tile-grid" id="gigGrid" ${tileGridAttrs('concerts')}></div>`);
    $('#gigSort').value=sort;
    const update=()=>{
      [filter,artist,year,genre,quality,watched,sort]=['Find','Artists','Years','Genres','Resolutions','States','Sort'].map(id=>$('#gig'+id).value);
      const shown=items.filter(x=>(!artist||artistOf(x)===artist)&&(!year||String(x.ProductionYear)===year)&&(!genre||x.Genres?.includes(genre))&&
        (!quality||kind(x)===quality)&&(!watched||watched===(sec(x)?'In progress':st.data.positions[x.Id]===0||x.UserData?.Played?'Watched':'Unwatched'))&&
        C.norm(x.Name+' '+artistOf(x)).includes(C.norm(filter)));
      if(sort==='name')shown.sort((a,b)=>a.Name.localeCompare(b.Name));
      if(sort==='year')shown.sort((a,b)=>(b.ProductionYear||0)-(a.ProductionYear||0));
      $('#gigGrid').innerHTML=shown.map(cardLive).join('')||'<p>No matching concerts.</p>';
    };
    main.querySelector('.video-filters').oninput=update;update();
  }
  function partButton(r){
    const x=find(r.concert);
    return `<button class="variant" data-live-part="${esc(r.concert)}" data-from="${r.start}">${art(x)}<span><b>${esc(r.name)}</b><small>${esc(x.Name)} · ${M.clock(r.start)}</small></span></button>`;
  }
  function localLists(){
    const d=context().data;
    return [{name:'Concert queue',refs:d.queue},{name:'Favorite performances',refs:d.favorites},...d.lists].map(({name,refs},i)=>{
      const list=refs.map(resolve).filter(Boolean);
      return refs.length?`<details class="gig-list"><summary>${esc(name)} · ${list.length}</summary>
        <div class="chips"><button class="chip" data-live-list="${i}" ${list.length?'':'disabled'}>▶ Play</button>
        ${i===0?'<button class="chip" data-save-live>Save playlist</button>':''}
        ${i>=2?`<button class="chip" data-delete-live="${i-2}">Delete playlist</button>`:''}</div>
        ${refs.map((ref,n)=>`<div class="version-row">${resolve(ref)?partButton(resolve(ref)):'Unavailable segment'}
          <button data-unqueue="${i}" data-slot="${n}">Remove</button></div>`).join('')}</details>`:'';
    }).join('');
  }
  function detail(item){
    const st=context(),rows=rowsFor(item),data=st.data,pinned=data.pins.includes(item.Id);
    $('#crumb').textContent=item.Name;
    $('#main').innerHTML=`<section class="gig-feature gig-detail">${artistBanner(item)}
      <img class="gig-poster" src="${image(item,'Primary')}" alt="">
      <div><button class="chip" data-view="concerts">← Concerts</button>
      ${item.ImageTags?.Logo?`<img class="gig-logo" src="${image(item,'Logo')}" alt="">`:''}
      <h1>${esc(item.Name)}</h1><p>${esc([artistOf(item),item.ProductionYear,kind(item),M.clock(M.duration(item))].filter(Boolean).join(' · '))}</p></div></section>`+
      pageBody(`<div class="chips">
        <button class="primary" data-concert-play="watch">▶ ${sec(item)?'Resume '+M.clock(sec(item)):'Watch concert'}</button>
        ${sec(item)?'<button class="chip" data-concert-play="restart">From start</button>':''}
        <button class="chip" data-concert-play="audio">♫ Audio only</button>
        <button class="chip" data-concert-play="show">Concert experience</button>
        <button class="chip" data-pin-gig>${pinned?'Unpin':'Pin to shelf'}</button>
        <button class="chip" data-live-studio>Setlist Studio</button></div>
        <div class="sectionhead"><h2>Setlist · ${rows.length}</h2><button data-queue-set>＋ Queue songs</button></div>
        <p class="subtext">${data.edits[item.Id]?'Your setlist':'Jellyfin chapters · check names and timing before using as songs'}. Select a title to continue from there, or queue just that performance.</p>
        ${rows.map((r,i)=>`<div class="gig-row">
          <button data-jump-gig="${i}">${r.image!=null?`<img loading="lazy" src="${image(item,'Chapter',r.image)}" alt="">`:i+1}
          <span>${esc(r.name)}<small>${esc(r.type)} · ${M.clock(r.start)} · ${r.end?time(r.end-r.start):''}</small></span></button>
          <button title="Favorite performance" data-fav-gig="${i}">${data.favorites.some(f=>same(f,r))?'♥':'♡'}</button>
          <button data-queue-gig="${i}">＋ Queue</button><button data-gig-link="${i}">${r.song?'Linked':'Link song'}</button>
          ${r.song?'<button data-gig-canvas="'+i+'">Canvas</button>':''}</div>`).join('')||'<p class="empty">Import timestamps or add markers in Setlist Studio.</p>'}
        <div class="sectionhead"><h2>About</h2></div><p class="description">${esc(item.Overview||'No description available.')}</p>
        <h3>Performers</h3><p>${esc([...(item.Artists||[]),...(item.People||[]).map(p=>p.Name)].filter(Boolean).join(' · ')||artistOf(item))}</p>
        <h3>Gallery</h3><div class="gig-photos">${(item.BackdropImageTags||[]).map((_,i)=>`<img loading="lazy" src="${image(item,'Backdrop',i)}" alt="">`).join('')||'<small>No backdrops available.</small>'}</div>
        <div id="gigExtras"></div>${localLists()}`);
    const host=$('#gigExtras');
    api('/Items/'+enc(item.Id)+'/SpecialFeatures',{query:{UserId:auth.user}}).then(extras=>{
      if(!host.isConnected||st!==context()||!extras?.length)return;
      host.innerHTML='<h3>Extras</h3>'+extras.map((x,i)=>`<button class="chip" data-extra="${i}">${esc(x.Name)}</button>`).join('');
      host.onclick=e=>{const x=extras[e.target.dataset.extra];if(x)play(x,0,'watch',[],true)};
    }).catch(()=>{});
  }
  function persist(item,rows){
    const d=context().data;
    const edits={...d.edits,[item.Id]:rows.map(({end,concert,origin,stamp,...rest})=>rest)};
    const changes={edits};
    if(rows.some(r=>r.origin!=null)){
      const moved=new Map(rows.filter(r=>r.origin!=null).map(r=>[r.origin,r.start]));
      const remap=refs=>refs.filter(r=>r.concert!==item.Id||moved.has(r.start))
        .map(r=>r.concert===item.Id?{...r,start:moved.get(r.start)}:r);
      changes.queue=remap(d.queue);
      changes.favorites=remap(d.favorites);
      changes.lists=d.lists.map(l=>({...l,refs:remap(l.refs)}));
    }
    if(save(changes)){dialog.close();render();if(current)renderNowPanel()}
  }
  function linkSong(item,rows,i){
    const r=rows[i];
    modal(`<h2>Link studio recording</h2><p>${esc(r.name)}</p><input aria-label="Search tracks" id="gigQuery" value="${esc(r.name)}">
      <label>Lyrics offset (seconds)<input id="gigOffset" type="number" step=".1" value="${Number(r.offset)||0}"></label>
      <button class="chip" id="gigUnlink">Unlink</button><div id="gigChoices"></div>`);
    const input=$('#gigQuery'),out=$('#gigChoices');
    input.oninput=()=>{
      const matches=songs.filter(s=>C.norm(s.Name+' '+C.artist(s)).includes(C.norm(input.value))).slice(0,40);
      out.innerHTML=matches.map((s,n)=>`<button class="variant" data-pick="${n}">${art(s)} <span>${esc(s.Name)}<small>${esc(C.artist(s)+' · '+s.Album)}</small></span></button>`).join('');
      out.onclick=e=>{const b=e.target.closest('button');if(!b)return;
        r.song=matches[b.dataset.pick].Id;r.offset=Number($('#gigOffset').value)||0;persist(item,rows)};
    };
    $('#gigUnlink').onclick=()=>{delete r.song;persist(item,rows)};input.oninput();
  }
  function studio(item){
    const st=context(),rows=rowsFor(item);
    modal(`<section class="gig-editor"><h2>Setlist Studio</h2>
      <video muted playsinline controls src="${esc(source(item))}"></video>
      <div class="chips"><button class="chip" data-mark>＋ Marker (M)</button><button class="chip" data-undo-live>Undo</button><button class="chip" data-redo-live>Redo</button>
      <button class="chip" data-reset-live>Use chapters</button><button class="chip" data-export-live>Export TXT</button></div>
      <label>Import TXT · one line per song, e.g. 01:23 Title<input type="file" accept=".txt,text/plain"></label>
      <div id="gigMarkers"></div><p role="status"></p><button class="primary" data-submit-live>Save setlist</button></section>`);
    const root=$('.gig-editor'),v=root.querySelector('video'),host=$('#gigMarkers'),undo=[],redo=[],status=root.querySelector('p');
    let draft=rows.map(r=>({...r,origin:r.start,stamp:M.clock(r.start)}));
    function paint(){
      host.innerHTML=draft.map((r,i)=>`<div data-line="${i}"><button data-preview-live>▶</button>
        <input aria-label="Time" data-k="stamp" value="${esc(r.stamp)}"><input aria-label="Title" data-k="name" value="${esc(r.name)}">
        <select aria-label="Type" data-k="type">${M.types.map(t=>`<option ${t===r.type?'selected':''}>${t}</option>`).join('')}</select>
        <button data-cut-live aria-label="Remove marker">×</button></div>`).join('');
      root.querySelector('[data-undo-live]').disabled=!undo.length;root.querySelector('[data-redo-live]').disabled=!redo.length;
    }
    function snapshot(){undo.push(structuredClone(draft));if(undo.length>60)undo.shift();redo.length=0}
    function restore(from,to){if(!from.length)return;to.push(draft);draft=from.pop();paint()}
    function mark(){
      snapshot();const stamp=M.clock(v.currentTime);
      draft.push({name:'Track '+(draft.length+1),type:'Song',stamp});
      draft.sort((a,b)=>M.parseTime(a.stamp)-M.parseTime(b.stamp));paint();
      host.children[draft.findIndex(r=>r.stamp===stamp)]?.scrollIntoView({block:'nearest'});
    }
    function validate(){
      if(!draft.length)throw Error('Add at least one marker.');
      return M.checked(draft.map(r=>({...r,start:M.parseTime(r.stamp)})),v.duration||M.duration(item));
    }
    host.onchange=e=>{const k=e.target.dataset.k;if(!k)return;snapshot();const row=draft[e.target.parentElement.dataset.line];row[k]=e.target.value;
      if(k==='stamp')delete row.image;root.querySelector('[data-undo-live]').disabled=false;root.querySelector('[data-redo-live]').disabled=true};
    root.onkeydown=e=>{if(e.key.toLowerCase()==='m'&&!e.target.matches('input,select')){e.preventDefault();mark()}};
    root.querySelector('input[type=file]').onchange=async e=>{
      try{const file=e.target.files[0];if(!file)return;if(file.size>1000000)throw Error('Choose a smaller TXT file.');
        const parsed=M.parse(await file.text(),M.duration(item));snapshot();draft=parsed.map(r=>({...r,stamp:M.clock(r.start)}));paint();status.textContent='Review before saving.';
      }catch(err){status.textContent=err.message}finally{e.target.value=''}
    };
    root.onclick=e=>{
      const b=e.target.closest('button');if(!b||st!==context())return;
      const d=b.dataset,i=Number(b.parentElement.dataset.line);
      try{
        status.textContent='';
        if('mark' in d)mark();
        if('undoLive' in d)restore(undo,redo);
        if('redoLive' in d)restore(redo,undo);
        if('previewLive' in d){v.currentTime=M.parseTime(draft[i].stamp);v.play().catch(()=>{})}
        if('cutLive' in d){snapshot();draft.splice(i,1);paint()}
        if('resetLive' in d){snapshot();draft=M.chapters(item).map(r=>({...r,stamp:M.clock(r.start)}));paint()}
        if('submitLive' in d)persist(item,validate());
        if('exportLive' in d){
          const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([validate().map(r=>M.clock(r.start)+' '+r.name).join('\n')],{type:'text/plain'}));
          a.download='setlist.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
        }
      }catch(err){status.textContent=err.message}
    };
    dialog.addEventListener('close',()=>{v.pause();v.removeAttribute('src');v.load()},{once:true});paint();
  }
  function play(first,position=0,mode='watch',playlist=[],extra=false){
    if(!first||playerDialog||needConnection())return;
    dialog.close();
    const st=context(),previous=mediaForControls(),playing=!previous.paused,old=current;
    if(videoOpen)musicVideo.pause();audio.pause();
    const screen=playerDialog=document.createElement('dialog');
    screen.className='gig-screen';
    screen.innerHTML=`<div class="gig-player"><div class="gig-stage"></div>
      <div class="gig-bar"><button data-prev title="Previous">⏮</button><button data-next title="Next">⏭</button>
      <button data-audio>Audio only</button><button data-skip>Skip speech: off</button><button data-lyrics>Lyrics</button>
      <button data-set>Setlist</button><button data-full>Full screen</button><button data-close aria-label="Close">×</button></div>
      <div class="gig-drawer"></div></div>`;
    document.body.append(screen);
    const get=s=>screen.querySelector(s),stage=get('.gig-stage'),drawer=get('.gig-drawer'),frame=get('.gig-player');
    let active=0,idx=-1,release=()=>{},volume=audio.volume,only=mode==='audio',skip=false,lyrics=false,go,media;
    const queueMode=playlist.length>0;
    drawer.hidden=mode==='show'||extra;
    function openAt(n,start){
      release();
      if(st!==context()||queueMode&&!playlist[n]){screen.close();return}
      active=n;idx=-1;
      const segment=playlist[n],item=segment?find(segment.concert):first;
      if(!item){screen.close();return}
      const rows=extra?[]:rowsFor(item),list=queueMode?playlist:rows;
      const initial=start??segment?.start??0;
      stage.innerHTML=`<div class="gig-cover">${art(item)}</div>
        <video controls playsinline></video><div class="gig-caption"></div><div class="gig-line"></div>
        <div class="gig-ticks"></div><p role="status"></p>`;
      const v=media=get('video'),caption=get('.gig-caption'),line=get('.gig-line'),error=get('p');
      let ended=false,dead=false,last=0,played=0,previousTime=initial,timer,lyricLines=[],started=false;
      const sourceInfo=item.MediaSources?.[0];
      for(const sub of sourceInfo?.MediaStreams||item.MediaStreams||[]){
        if(sub.Type!=='Subtitle'||!sub.IsTextSubtitleStream||!sourceInfo?.Id)continue;
        v.crossOrigin='anonymous';
        const t=document.createElement('track');t.kind='subtitles';t.label=sub.DisplayTitle||sub.Language||'Subtitles';
        t.src=endpoint('/Videos/'+enc(item.Id)+'/'+enc(sourceInfo.Id)+'/Subtitles/'+sub.Index+'/Stream.vtt',{api_key:auth.token});v.append(t);
      }
      function remember(done=false){
        if(!started||st!==state||auth!==st.session||extra)return;
        const changes={};
        if(!queueMode)changes.positions={...st.data.positions,[item.Id]:done?0:v.currentTime};
        if(played>=1){
          const history=st.data.history.slice(),latest=history[0];
          if(latest?.id===item.Id&&Date.now()-latest.date<60000)history.shift();
          changes.history=[{id:item.Id,name:item.Name,date:Date.now(),seconds:played+(history.length<st.data.history.length?latest.seconds:0)},...history].slice(0,200);
          played=0;
        }
        if(Object.keys(changes).length)save(changes);
      }
      function finish(){
        if(dead||ended)return;ended=true;remember(true);
        if(queueMode&&playlist[n+1])openAt(n+1);else screen.close();
      }
      function show(i){
        idx=i;
        const r=rows[i];caption.textContent=r?r.name+' · '+artistOf(item):item.Name;
        caption.hidden=false;clearTimeout(timer);timer=setTimeout(()=>caption.hidden=true,5500);
        drawer.querySelectorAll('button').forEach((b,j)=>b.classList.toggle('on',j===(queueMode?n:i)));
        lyricLines=[];line.textContent='';
        if(lyrics&&r?.song)api('/Audio/'+enc(r.song)+'/Lyrics').then(data=>{
          if(!dead&&idx===i)lyricLines=normalizeLyrics(data).lines;
        }).catch(()=>{});
      }
      function tick(){
        if(dead||ended||!started)return;
        if(st.session!==auth){screen.close();return}
        const t=v.currentTime;
        if(segment&&t<segment.start-.1){v.currentTime=segment.start;return}
        if(segment?.end&&t>=segment.end){finish();return}
        const delta=t-previousTime;previousTime=t;
        if(delta>0&&delta<2&&!v.seeking)played+=delta;
        const i=M.at(rows,t),row=rows[i];
        if(!queueMode&&skip&&row&&!M.musical(row)){
          const next=rows.slice(i+1).find(M.musical);
          if(next)v.currentTime=next.start;else finish();return;
        }
        if(i!==idx)show(i);
        if(lyrics&&row)line.textContent=lyricLines[lyricIndexAt(lyricLines,t-row.start+(row.offset||0))]?.text||'';
        if(Date.now()-last>10000){last=Date.now();remember()}
      }
      drawer.innerHTML='<h3>'+esc(queueMode?'Concert queue':item.Name)+'</h3>'+list.map((r,j)=>`<button data-gig-step="${j}"><small>${M.clock(r.start)}</small> ${esc(r.name)}</button>`).join('');
      go=j=>{
        if(!list[j])return;
        if(queueMode)openAt(j);else{v.currentTime=list[j].start;v.play().catch(()=>{})}
      };
      const ticks=get('.gig-ticks');
      v.onloadedmetadata=()=>{
        if(dead)return;
        if(audioStream&&(!Number.isFinite(v.duration)||!v.seekable.length||Math.abs(v.duration-M.duration(item))>4)){fallback();return}
        if(initial>=v.duration&&segment){error.textContent='This segment is outside the recording.';return}
        v.currentTime=initial<v.duration?initial:0;
        if(!queueMode&&Number.isFinite(v.duration))ticks.innerHTML=rows.map((r,j)=>`<button data-gig-step="${j}" title="${esc(r.name)}" style="left:${r.start/v.duration*100}%"></button>`).join('');
        started=true;show(M.at(rows,v.currentTime));v.play().catch(()=>{});
      };
      v.ontimeupdate=tick;v.onseeked=tick;v.onended=finish;
      let audioStream=only;
      function fallback(){
        audioStream=false;started=false;v.src=source(item);
      }
      v.onerror=()=>{if(audioStream){fallback();return}error.textContent='Cannot play this recording. Check the Jellyfin server and video codec.'};
      v.volume=volume;
      v.src=audioStream?streamUrl(item,'Transcode'):source(item);
      const poll=setInterval(tick,120);
      release=()=>{
        dead=true;clearTimeout(timer);clearInterval(poll);
        if(!ended)remember();volume=v.volume;
        v.ontimeupdate=v.onended=v.onseeked=v.onloadedmetadata=v.onerror=null;v.pause();v.removeAttribute('src');v.load();
      };
    }
    let idle;
    function wake(){
      frame.classList.remove('gig-idle');clearTimeout(idle);
      if(mode==='show')idle=setTimeout(()=>{if(!media.paused)frame.classList.add('gig-idle')},3200);
    }
    screen.onpointermove=wake;screen.onfocusin=wake;wake();
    function appearance(){
      stage.classList.toggle('gig-audio',only);get('[data-audio]').textContent=only?'Show video':'Audio only';
      get('[data-skip]').hidden=queueMode||extra;get('[data-lyrics]').hidden=extra;
    }
    screen.onclick=e=>{
      e.stopPropagation();const d=e.target.closest('button')?.dataset;if(!d)return;
      if('close' in d)screen.close();
      if('audio' in d){only=!only;openAt(active,media.currentTime);appearance()}
      if('set' in d)drawer.hidden=!drawer.hidden;
      if('skip' in d){skip=!skip;get('[data-skip]').textContent='Skip speech: '+(skip?'on':'off')}
      if('lyrics' in d){lyrics=!lyrics;get('[data-lyrics]').textContent=lyrics?'Lyrics: on':'Lyrics';idx=-2}
      if('full' in d)(document.fullscreenElement?document.exitFullscreen():frame.requestFullscreen()).catch(()=>{});
      if('next' in d)go((queueMode?active:idx)+1);
      if('prev' in d)go(Math.max(0,(queueMode?active:idx)-1));
      if('gigStep' in d)go(+d.gigStep);
    };
    screen.onkeydown=e=>e.stopPropagation();
    const other=e=>{if(e.target===audio||e.target===musicVideo)screen.close()};
    document.addEventListener('playing',other,true);
    screen.onclose=()=>{
      clearTimeout(idle);document.removeEventListener('playing',other,true);release();screen.remove();playerDialog=null;
      if(auth===st.session&&current===old&&playing&&previous===mediaForControls()&&previous.paused)previous.play().catch(()=>{});
      if(view==='concerts'&&!$('#search').value.trim())draw();
    };
    screen.showModal();appearance();openAt(0,queueMode?undefined:position);
  }
  function action(e){
    const b=e.target.closest('button');if(!b)return;
    const d=b.dataset,st=context(),data=st.data;
    if('liveConfig' in d)return configure();
    if('liveReload' in d){state=null;Saga26.resetVideos();render();return}
    if(d.gig){dialog.close();setPlayerExpanded(false);route=d.gig;view='concerts';$('#search').value='';render();$('.shell').scrollTop=0;return}
    if(d.livePart){
      const r=resolve({concert:d.livePart,start:+d.from});
      if(r)play(find(r.concert),0,'watch',[r]);return;
    }
    const lists=[data.queue,data.favorites,...data.lists.map(l=>l.refs)];
    if('liveList' in d){
      const list=lists[+d.liveList].map(resolve).filter(Boolean);
      if(list.length)play(find(list[0].concert),0,'watch',list);return;
    }
    if('unqueue' in d){
      const i=+d.unqueue,refs=lists[i].filter((_,j)=>j!==+d.slot);
      if(save(i===0?{queue:refs}:i===1?{favorites:refs}:{lists:data.lists.map((x,n)=>n===i-2?{...x,refs}:x)}))render();return;
    }
    if('saveLive' in d){
      modal('<h2>Save concert playlist</h2><form id="gigPlaylist"><label>Name<input name="title" maxlength="80" required></label><button class="primary">Save on this device</button></form>');
      $('#gigPlaylist').onsubmit=event=>{
        event.preventDefault();const name=event.target.elements.title.value.trim();
        if(name&&st===context()&&save({lists:[...data.lists,{name,refs:data.queue.slice()}]})){dialog.close();render()}
      };return;
    }
    if('deleteLive' in d){
      if(b.textContent!=='Confirm'){b.textContent='Confirm';return}
      if(save({lists:data.lists.filter((_,i)=>i!==+d.deleteLive)}))render();return;
    }
    if(view!=='concerts'||!route)return;
    const x=find(route);if(!x)return;
    const rows=rowsFor(x);
    if('concertPlay' in d)play(x,d.concertPlay==='restart'?0:sec(x),d.concertPlay);
    if('jumpGig' in d)play(x,rows[d.jumpGig].start);
    if('liveStudio' in d)studio(x);
    if('gigLink' in d)linkSong(x,rows,+d.gigLink);
    if('gigCanvas' in d){
      const r=rows[d.gigCanvas],song=songs.find(s=>s.Id===r.song);
      if(song)openConcertCanvas(song,link(x),r.start);else toast('Link an available studio song first.');
    }
    if('queueGig' in d||'queueSet' in d){
      const parts='queueSet' in d?rows.filter(M.musical):[rows[d.queueGig]];
      if(!parts.length)return toast('Add song markers in Setlist Studio first.');
      if(save({queue:[...data.queue,...parts.map(ref)]})){render();toast('Added to your concert queue.')}
    }
    if('favGig' in d){
      const r=rows[d.favGig],favorites=data.favorites.some(f=>same(f,r))?data.favorites.filter(f=>!same(f,r)):[...data.favorites,ref(r)];
      if(save({favorites}))render();
    }
    if('pinGig' in d&&save({pins:data.pins.includes(route)?data.pins.filter(id=>id!==route):[...data.pins,route]}))render();
  }
  document.addEventListener('click',action);
  function search(query){
    const q=C.norm(query);if(!q)return '';
    const matches=[],items=[];
    for(const x of context().items){
      if(C.norm(x.Name+' '+artistOf(x)).includes(q))items.push(x);
      for(const row of rowsFor(x))if(matches.length<20&&C.norm(row.name).includes(q))matches.push(row);
    }
    return rail(items.slice(0,12),'Concerts')+(matches.length?'<h2>Concert performances</h2>'+matches.map(partButton).join(''):'');
  }
  function journal(month){
    const sessions=context().data.history.filter(x=>monthKey(x.date)===month);
    return sessions.length?`<h2>Concerts · ${time(sessions.reduce((sum,x)=>sum+x.seconds,0))}</h2>`+
      sessions.slice(0,30).map(s=>`<div class="journal-entry"><span>${journalDate(s.date)}</span><button data-gig="${esc(s.id)}">${esc(s.name)}</button><small>${time(s.seconds)}</small></div>`).join(''):'';
  }
  function tv(){
    return context().items.flatMap(x=>context().data.edits[x.Id]?rowsFor(x).filter(r=>M.musical(r)&&r.end).map(r=>({
      Id:x.Id+':'+r.start,Genres:x.Genres||[],Name:r.name,Artists:[artistOf(x)],Album:x.Name+' · Live',ProductionYear:x.ProductionYear,video:link(x),segment:r
    })):[]);
  }
  function linked(s){
    const st=context();
    if(!st.links){
      st.links=new Map();
      for(const [id,rows] of Object.entries(st.data.edits)){
        if(!find(id))continue;
        for(const r of rows)if(r.song){
          if(!st.links.has(r.song))st.links.set(r.song,[]);
          st.links.get(r.song).push({...r,concert:id});
        }
      }
    }
    return st.links.get(s.Id)||[];
  }
  return {draw,load,find,search,tv,journal,linked,partButton,localLists,
    get route(){return route},set route(value){route=value||''},
    pins:()=>rail(context().data.pins.map(find).filter(Boolean),'Pinned concerts'),
    home:()=>continuing().length?'<div class="san-rail">'+continuing().slice(0,8).map(cardLive).join('')+'</div>':'',
    artist:a=>rail(context().items.filter(x=>x.ArtistItems?.some(v=>v.Id&&v.Id===a.Id)||
      [artistOf(x),...(x.Artists||[])].some(n=>C.norm(n)===C.norm(a.Name))),'Concerts')};
})();
