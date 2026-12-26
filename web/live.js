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
    state={session:auth,key,data:{library:'',edits:{},positions:{},pins:[],favorites:[],queue:[],lists:[],history:[],notes:{},marks:{},spins:{},...saved},items:[],byId:new Map(),error:'',ready:false};
    return state;
  }
  function save(changes){
    const st=context(),next={...st.data,...changes};
    try{localStorage.setItem(st.key,JSON.stringify(next));st.data=next;if(changes.edits||changes.marks)st.links=null;return true}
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
        if(typeof videoOpen!=='undefined'&&videoOpen)refreshVideoChoices();
      });
    return st.pending;
  }
  async function refresh(){
    const st=context();
    if(!st.data.library)throw Error('Choose a concert library first.');
    st.ready=false;st.error='';
    await load();
    if(st!==state||st.session!==auth)throw Error('Concert library changed.');
    if(st.error)throw Error(st.error);
    Saga26.resetVideos();
    render();
    return st.items.length;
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
    if(!auth||!st.data.library||!st.ready||!items.length){
      main.innerHTML=head+pageBody(`<p class="empty">${!auth||!st.data.library?'Choose a concert library in Settings → Jellyfin.':esc(st.error)||(st.ready?'No recordings found.':'Loading concerts…')}</p>`);
      if(!st.error)load();return;
    }
    const featured=items[Math.floor(Date.now()/86400000)%items.length];
    main.innerHTML=head+pageBody(
      `<button class="gig-feature" data-gig="${esc(featured.Id)}">${artistBanner(featured)}<span>FEATURED CONCERT</span><strong>${esc(featured.Name)}</strong></button>
      ${rail(continuing(),'Continue watching')}${rail(items.slice(0,6),'Recently added')}
      ${essentials()}${localLists()}
      <div class="sectionhead"><h2>Your collection</h2>${tileSizer('concerts')}</div>
      <div class="video-filters"><input placeholder="Find a concert" aria-label="Find a concert" id="gigFind" value="${esc(filter)}">
      ${options('Artists',items.map(artistOf),artist)}${options('Years',items.map(x=>x.ProductionYear),year)}
      ${options('Genres',items.flatMap(x=>x.Genres||[]),genre)}${options('Resolutions',items.map(kind),quality)}
      ${options('States',['Watched','In progress','Unwatched'],watched)}
      <select aria-label="Order" id="gigSort"><option value="new">Recently added</option><option value="name">Name</option><option value="year">Newest release</option></select></div>
      <div class="cards tile-grid" id="gigGrid" ${tileGridAttrs('concerts')}></div>`);
    photos(main);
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
  const meta=x=>context().data.notes[x.Id]||{};
  const dateOf=x=>meta(x).date||x.PremiereDate?.slice(0,10)||String(x.ProductionYear||'');
  const venue=x=>[dateOf(x),meta(x).tour,meta(x).place,meta(x).address,meta(x).city,meta(x).capacity&&Number(meta(x).capacity).toLocaleString()+' attended',meta(x).singer].filter(Boolean).join(' · ');
  function photoStore(key,data){
    return new Promise((ok,fail)=>{
      const req=indexedDB.open('saga-live-art',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('pictures');
      req.onerror=()=>fail(req.error);
      req.onsuccess=()=>{
        const db=req.result,tx=db.transaction('pictures',data!==undefined?'readwrite':'readonly'),store=tx.objectStore('pictures');
        const op=data===null?store.delete(key):data?store.put(data,key):store.get(key);
        tx.oncomplete=()=>{db.close();ok(op.result)};
        tx.onabort=()=>{db.close();fail(tx.error)};
      };
    });
  }
  function photos(root=document){
    const st=context();
    root.querySelectorAll('img[data-gig-photo]').forEach(img=>{
      photoStore(st.key+':'+img.dataset.gigPhoto).then(data=>{
        if(img.isConnected&&st===state&&data)img.src=data;
      }).catch(()=>{img.alt='Photo unavailable'});
    });
  }
  const picture=(key,title)=>`<img loading="lazy" alt="${esc(title)}" data-gig-photo="${esc(key)}">`;
  const fields={tour:'Tour / season',date:'Concert date',place:'Venue / festival',city:'City, country',capacity:'Attendance',singer:'Lead vocals',rating:'Rating (1–5)'};
  function locationPicker(form,notes,source){
    const {lat,lon,place,city,address}=form.elements;
    const search=form.querySelector('#gigFind'),results=form.querySelector('#gigMatches');
    const status=form.querySelector('#gigPin'),manual=form.querySelector('details');
    function showPin(){
      form.dataset.pinSource=source||'';
      const pin=M.point(lat.value,lon.value);
      status.textContent=pin?(source==='city'?'City center: ':source==='view'?'Map view center: ':'Map pin: ')+pin.lat+', '+pin.lon:'No map pin';
    }
    function suggest(input){
      results.replaceChildren();
      const query=input.value.trim();
      if(query.length<2)return;
      const matches=M.locations(query,notes);
      if(!matches.length&&input===search)results.textContent='No offline match. Try a city, coordinates or a full map link with coordinates.';
      for(const match of matches){
        const b=document.createElement('button');
        b.type='button';
        const label=[match.place,match.address,match.city].filter(Boolean).join(' · ');
        const kind=match.center?'City center':match.viewport?'Map view center':label?'Saved location':'Coordinates';
        b.textContent=kind+' · '+(label?label+' · ':'')+match.lat+', '+match.lon;
        b.onclick=()=>{
          source=match.center?'city':match.viewport?'view':'';
          lat.value=match.lat;lon.value=match.lon;
          if(match.city)city.value=match.city;
          if(match.place)place.value=match.place;
          if(match.address)address.value=match.address;
          search.value='';results.replaceChildren();showPin();
        };
        results.append(b);
      }
    }
    for(const input of [search,place,city,address])input.oninput=()=>suggest(input);
    search.onkeydown=e=>{
      if(e.key==='Enter'){e.preventDefault();results.querySelector('button')?.focus()}
    };
    lat.oninput=lon.oninput=()=>{source='';showPin()};
    for(const input of [lat,lon])input.oninvalid=()=>manual.open=true;
    form.querySelector('#gigClearPin').onclick=()=>{
      source='';lat.value=lon.value=search.value='';results.replaceChildren();showPin();
    };
    showPin();
  }
  function memories(x){
    const st=context(),m=meta(x);
    modal(`<h2>Concert memories</h2><p>${esc(x.Name)} · saved on this device</p>
      <form id="gigMemory"><div class="gig-fields">${Object.entries(fields).map(([k,label])=>
        `<label>${label}<input name="${k}" value="${esc(m[k])}" ${k==='date'?'type="date"':k==='rating'?'type="number" min="1" max="5"':k==='capacity'?'type="number" min="0"':''}></label>`).join('')}</div>
      <label>Street address (optional)<input name="address" value="${esc(m.address)}"></label>
      <section class="gig-location">
        <label>Find on map · offline<input type="search" id="gigFind" autocomplete="off" placeholder="Saved venue, city, coordinates or map link"></label>
        <div id="gigMatches" aria-live="polite"></div>
        <div><span id="gigPin" role="status"></span> <button type="button" id="gigClearPin">Clear pin</button></div>
        <details><summary>Manual coordinates</summary><div class="gig-fields">
          <label>Latitude<input name="lat" type="number" step="any" min="-90" max="90" value="${esc(m.lat)}"></label>
          <label>Longitude<input name="lon" type="number" step="any" min="-180" max="180" value="${esc(m.lon)}"></label>
        </div></details>
      </section>
      <label><input style="display:inline;width:auto" type="checkbox" name="attended" ${m.attended?'checked':''}> I was there</label>
      <label>Memories<textarea name="story" rows="4">${esc(m.story)}</textarea></label>
      <h3>Posters, tickets & photos</h3>
      <div class="gig-fields">${(m.images||[]).map((a,i)=>`<label>${picture(a.id,a.type)}<input type="checkbox" name="remove" value="${i}">Remove ${esc(a.type)}</label>`).join('')}</div>
      ${['Poster','Ticket','Photo'].map(k=>`<label>${k}<input type="file" accept="image/*" multiple name="${k}"></label>`).join('')}
      <p role="status"></p><button class="primary">Save memories</button></form>`);
    const form=$('#gigMemory');photos(form);
    locationPicker(form,Object.values(st.data.notes),m.pinSource);
    form.onsubmit=async e=>{
      e.preventDefault();const fd=new FormData(form),next={};
      for(const k of [...Object.keys(fields),'address','lat','lon','story','attended'])next[k]=fd.get(k)||'';
      next.pinSource=form.dataset.pinSource;
      if((next.lat||next.lon)&&!M.point(next.lat,next.lon)){
        form.querySelector('details').open=true;
        form.querySelector('p').textContent='Enter both coordinates or clear the pin.';return;
      }
      next.images=(m.images||[]).filter((_,i)=>!fd.getAll('remove').includes(String(i)));
      const btn=form.querySelector('button.primary');btn.disabled=true;
      try{
        for(const type of ['Poster','Ticket','Photo'])for(const file of fd.getAll(type)){
          if(!file.size)continue;
          const id=crypto.randomUUID();
          await photoStore(st.key+':'+id,await sagaPhoto(file,1500));next.images.push({type,id});
        }
        if(st!==context()||!form.isConnected)return;
        if(save({notes:{...st.data.notes,[x.Id]:next}})){
          for(const a of m.images||[])if(!next.images.includes(a))photoStore(st.key+':'+a.id,null).catch(()=>{});
          dialog.close();draw();
        }
      }catch(err){form.querySelector('p').textContent=err.message}finally{btn.disabled=false}
    };
  }
  function memoryCard(x){
    const m=meta(x),p=m.images||[],marks=context().data.marks[x.Id]||[];
    return `<p>${esc(venue(x))} ${m.attended?' · I was there':''} ${'★'.repeat(+m.rating||0)}</p><p style="white-space:pre-wrap">${esc(m.story)}</p>
      ${p.length?'<div class="gig-photos">'+p.map(a=>picture(a.id,a.type)).join('')+'</div>':''}
      ${marks.length?'<h3>Bookmarks</h3>'+marks.map((m,i)=>`<div class="version-row"><button data-seek-mark="${i}">${M.clock(m.t)} · ${esc(m.label)}</button><button data-drop-mark="${i}">Remove</button></div>`).join(''):''}`;
  }
  function compareGigs(x){
    const items=context().items.filter(y=>y!==x);
    modal(`<h2>Setlist comparison</h2><p>${esc(x.Name)}</p><select id="gigAgainst">${items.map((y,i)=>`<option value="${i}">${esc(y.Name)}</option>`).join('')}</select><div id="gigDelta"></div>`);
    const select=$('#gigAgainst');
    select.onchange=()=>{
      const y=items[+select.value];
      if(!y){$('#gigDelta').textContent='Add a second concert first.';return}
      const a=rowsFor(x),b=rowsFor(y);
      const side=(list,other)=>list.map((r,i)=>{
        const j=other.findIndex(t=>r.song&&t.song?r.song===t.song:C.norm(r.name)===C.norm(t.name));
        return `<p class="${j<0?'gig-unique':''}">${i+1}. ${esc(r.name)} · ${j<0?'Exclusive':'#'+(j+1)}</p>`;
      }).join('');
      $('#gigDelta').innerHTML='<p>Highlighted songs appear in one show only. # indicates the position in the other set.</p><div class="gig-fields"><div>'+side(a,b)+'</div><div>'+side(b,a)+'</div></div>';
    };select.onchange();
  }
  function archive(){
    const st=context(),all=st.items.slice().sort((a,b)=>dateOf(a).localeCompare(dateOf(b)));
    const options=values=>[...new Set(values.filter(Boolean))].sort().map(v=>`<option>${esc(v)}</option>`).join('');
    modal(`<h2>Concert archive</h2><div class="gig-fields"><select id="gigBand"><option value="">All artists</option>${options(all.map(artistOf))}</select><select id="gigTour"><option value="">All seasons</option>${options(all.map(x=>meta(x).tour))}</select></div>
      <div class="chips"><button class="chip" data-scope="all">Timeline</button><button class="chip" data-scope="venue">Venues</button><button class="chip" data-scope="seen">I was there</button><button class="chip" data-scope="posters">Posters</button></div><div id="gigAtlas"></div>`);
    const host=$('#gigAtlas');let scope='all';
    function update(){
      const items=all.filter(x=>(!$('#gigBand').value||artistOf(x)===$('#gigBand').value)&&(!$('#gigTour').value||meta(x).tour===$('#gigTour').value)&&(scope!=='seen'||meta(x).attended));
      if(scope==='venue')items.sort((a,b)=>(meta(a).place||'').localeCompare(meta(b).place||''));
      const pins=items.filter(x=>M.point(meta(x).lat,meta(x).lon));
      host.innerHTML=`<div class="gig-map"><svg viewBox="0 0 360 180" preserveAspectRatio="none" aria-hidden="true">
        <path d="M12 24L60 16 81 20 97 14 120 30 134 40 104 48 94 60 83 63 101 81 91 81 67 62 57 42 39 30 15 36Z M108 8L155 9 166 19 135 32Z M100 78L121 85 146 99 128 115 110 147 105 122 100 109 92 92Z M170 52L183 41 190 25 210 20 235 24 263 15 310 23 350 22 330 38 310 43 300 60 282 68 285 83 268 71 259 83 248 65 235 61 227 74 214 61 202 55 193 48 182 54Z M163 62L184 54 210 60 222 78 232 79 219 95 212 117 197 125 188 101 187 95 167 94 162 82Z M293 82L316 92 332 94 321 100 302 96Z M292 111L311 102 322 107 327 100 334 117 329 129 313 122 294 126Z M346 125L354 130 347 137Z"/></svg>
        ${pins.map(x=>`<button data-gig="${esc(x.Id)}" title="${esc(x.Name+' · '+venue(x))}" style="left:${(180+Number(meta(x).lon))/3.6}%;top:${(90-Number(meta(x).lat))/1.8}%"></button>`).join('')}</div>
        <p>Concert map · ${pins.length} locations. Choose a location in Concert memories.</p>
        ${items.map(x=>scope==='posters'?(meta(x).images||[]).filter(a=>a.type==='Poster').map(a=>`<button class="gig-print" data-gig="${esc(x.Id)}">${picture(a.id,x.Name)}${esc(x.Name)}</button>`).join(''):
        `<button class="gig-date" data-gig="${esc(x.Id)}"><b>${esc(x.Name)}</b><small>${esc(venue(x)||artistOf(x))}</small></button>`).join('')||'<p>No matching entries.</p>'}`;
      photos(host);
    }
    $('#gigBand').onchange=$('#gigTour').onchange=update;
    dialog.querySelectorAll('[data-scope]').forEach(b=>b.onclick=()=>{scope=b.dataset.scope;update()});update();
  }
  function explorer(sample){
    const st=context(),source=find(sample.concert),song=songs.find(s=>s.Id===sample.song);
    if(!source)return;
    const matches=st.items.flatMap(x=>searchableParts(x).filter(r=>r.song&&sample.song?r.song===sample.song:
      C.norm(artistOf(x))===C.norm(artistOf(source))&&C.norm(r.name)===C.norm(sample.name)));
    modal(`<h2>Live Performance Explorer</h2><p>${esc(sample.name)}</p>${song?'<button class="chip" id="studioTake">▶ Studio · '+esc(song.Album||song.Name)+'</button>':''}
      ${matches.map((r,i)=>`<div class="version-row">${partButton(r)}<small>${esc(venue(find(r.concert)))} · ${r.end?time(r.end-r.start):''}</small><button data-like-take="${i}">${st.data.favorites.some(f=>same(f,r))?'♥':'♡'}</button></div>`).join('')}`);
    if(song)$('#studioTake').onclick=()=>{dialog.close();start([song],0)};
    dialog.querySelectorAll('[data-like-take]').forEach(b=>b.onclick=()=>{
      const r=matches[+b.dataset.likeTake],old=st.data.favorites,liked=old.some(f=>same(f,r));
      if(save({favorites:liked?old.filter(f=>!same(f,r)):[...old,ref(r)]})){b.textContent=liked?'♡':'♥';if(view==='concerts')draw()}
    });
  }
  function dream(index=-1){
    const st=context();if(!st.items.length)return toast('Load your concert library first.');
    const data=st.data,old=data.lists[index]||{},refs=[...(old.refs||data.queue)];
    modal(`<h2>Dream Concert</h2><form id="gigDream"><input required maxlength="90" name="title" placeholder="Concert title" value="${esc(old.name)}">
      <label>Poster<input type="file" accept="image/*" name="poster"></label>
      <label>Transition<select name="transition"><option>Cut</option><option ${old.transition==='Fade'?'selected':''}>Fade</option></select></label>
      <label><input style="display:inline;width:auto" name="applause" type="checkbox" ${old.applause?'checked':''}> Keep following Audience segments</label>
      <label>Add from<select id="gigSource">${st.items.map(x=>`<option value="${esc(x.Id)}">${esc(x.Name)}</option>`).join('')}</select></label>
      <div class="chips"><select id="gigSong"></select><button type="button" class="chip" id="gigAdd">＋ Add</button></div>
      <div id="gigOrder"></div><p role="status"></p><button class="primary">Save concert</button></form>`);
    const form=$('#gigDream'),host=$('#gigOrder'),src=$('#gigSource'),song=$('#gigSong');
    function paint(){
      host.innerHTML=refs.map((f,i)=>`<div class="version-row"><span>${i+1}. ${esc(resolve(f)?.name||'Unavailable')}<small>${esc(find(f.concert)?.Name)}</small></span>
        <button type="button" data-move="-1" ${!i?'disabled':''}>↑</button><button type="button" data-move="1" ${i===refs.length-1?'disabled':''}>↓</button><button type="button" data-move="0">×</button></div>`).join('');
    }
    src.onchange=()=>{song.innerHTML=rowsFor(find(src.value)).map(r=>`<option value="${r.start}">${esc(r.name)}</option>`).join('')};
    $('#gigAdd').onclick=()=>{if(song.value!==''){refs.push({concert:src.value,start:+song.value});paint()}};
    host.onclick=e=>{
      const b=e.target.closest('[data-move]');if(!b)return;
      const i=[...host.children].indexOf(b.parentElement),j=i+Number(b.dataset.move);
      if(i===j)refs.splice(i,1);else [refs[i],refs[j]]=[refs[j],refs[i]];paint();
    };
    src.onchange();paint();
    form.onsubmit=async e=>{
      e.preventDefault();const fd=new FormData(form),file=fd.get('poster'),name=fd.get('title').trim();
      const status=form.querySelector('p');if(!refs.length||!name)return status.textContent='Name your show and add a performance.';
      let poster=old.poster;
      if(file.size){
        try{poster=crypto.randomUUID();await photoStore(st.key+':'+poster,await sagaPhoto(file,1000))}
        catch(err){status.textContent=err.message;return}
      }
      if(!form.isConnected||st!==context())return;
      const lists=data.lists.slice();
      lists[index<0?lists.length:index]={name,refs,poster,transition:fd.get('transition'),applause:fd.has('applause')};
      if(save({lists})){
        if(old.poster&&poster!==old.poster)photoStore(st.key+':'+old.poster,null).catch(()=>{});
        dialog.close();render();
      }
    };
  }
  function essentials(){
    const d=context().data;
    const top=Object.values(d.spins).sort((a,b)=>b.count-a.count).map(resolve).filter(Boolean).slice(0,8);
    return '<div class="chips"><button class="chip" data-archive>Timeline & map</button><button class="chip" data-dream="-1">＋ Dream Concert</button></div>'+
      (top.length?'<h3>Live Essentials</h3>'+top.map(partButton).join(''):'');
  }
  function localLists(){
    const d=context().data;
    return [{name:'Concert queue',refs:d.queue},{name:'Favorite performances',refs:d.favorites},...d.lists].map(({name,refs},i)=>{
      const design=d.lists[i-2];
      const list=refs.map(resolve).filter(Boolean);
      return refs.length?`<details class="gig-list"><summary>${esc(name)} · ${list.length}</summary>
        ${design?.poster?picture(design.poster,name):''}<div class="chips">${design?`<button class="chip" data-dream="${i-2}">Edit show</button>`:''}<button class="chip" data-live-list="${i}" ${list.length?'':'disabled'}>▶ Play</button>
        ${i===0?'<button class="chip" data-save-live>Save playlist</button><button class="chip" data-dream="-1">Dream Concert</button>':''}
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
      pageBody(`<div class="chips gig-actions">
        <button class="primary" data-concert-play="watch">▶ ${sec(item)?'Resume '+M.clock(sec(item)):'Watch concert'}</button>
        ${sec(item)?'<button class="chip" data-concert-play="restart">From start</button>':''}
        <button class="chip" data-pin-gig>${pinned?'Unpin':'Pin to shelf'}</button>
        <button class="chip" data-live-studio>Setlist Studio</button>
        <button class="chip" data-compare-gigs>Compare setlists</button>
        <button class="chip" data-memory>Concert memories</button></div>${memoryCard(item)}
        <div class="sectionhead"><h2>Setlist · ${rows.length}</h2><button data-queue-set>＋ Queue songs</button></div>
        <p class="subtext">${data.edits[item.Id]?'Your setlist':'Jellyfin chapters · check names and timing before using as songs'}. Select a title to continue from there, or queue just that performance.</p>
        ${rows.map((r,i)=>`<div class="gig-row">
          <button data-jump-gig="${i}">${r.image!=null?`<img loading="lazy" src="${image(item,'Chapter',r.image)}" alt="">`:i+1}
          <span>${esc(r.name)}<small>${esc(r.type)} · ${M.clock(r.start)} · ${r.end?time(r.end-r.start):''}</small></span></button>
          <button data-explore-take="${i}">Versions</button><button title="Favorite performance" data-fav-gig="${i}">${data.favorites.some(f=>same(f,r))?'♥':'♡'}</button>
          <button data-queue-gig="${i}">＋ Queue</button><button data-gig-link="${i}">${r.song?'Linked':'Link song'}</button>
          ${r.song?'<button data-gig-canvas="'+i+'">Canvas</button>':''}</div>`).join('')||'<p class="empty">Import timestamps or add markers in Setlist Studio.</p>'}
        <div class="sectionhead"><h2>About</h2></div><p class="description">${esc(item.Overview||'No description available.')}</p>
        <h3>Performers</h3><p>${esc([...(item.Artists||[]),...(item.People||[]).map(p=>p.Name)].filter(Boolean).join(' · ')||artistOf(item))}</p>
        <h3>Gallery</h3><div class="gig-photos">${(item.BackdropImageTags||[]).map((_,i)=>`<img loading="lazy" src="${image(item,'Backdrop',i)}" alt="">`).join('')||'<small>No backdrops available.</small>'}</div>
        <div id="gigExtras"></div>${localLists()}`);
    photos($('#main'));
    const host=$('#gigExtras');
    api('/Items/'+enc(item.Id)+'/SpecialFeatures',{query:{UserId:auth.user}}).then(extras=>{
      if(!host.isConnected||st!==context()||!extras?.length)return;
      host.innerHTML='<h3>Behind the scenes & extras</h3>'+extras.map((x,i)=>`<button class="chip" data-extra="${i}">${esc(x.Name)}</button>`).join('');
      host.onclick=e=>{const x=extras[e.target.dataset.extra];if(x)play(x,0,[],true)};
    }).catch(()=>{});
  }
  function persist(item,rows,redraw=true){
    const d=context().data;
    const edits={...d.edits,[item.Id]:rows.map(({end,concert,origin,stamp,...rest})=>rest)};
    const changes={edits};
    if(rows.some(r=>r.origin!=null)){
      const moved=new Map(rows.filter(r=>r.origin!=null).map(r=>[r.origin,r.start]));
      const remap=refs=>refs.filter(r=>r.concert!==item.Id||moved.has(r.start))
        .map(r=>r.concert===item.Id?{...r,start:moved.get(r.start)}:r);
      changes.spins={...d.spins};
      const currentSpins=Object.values(d.spins).filter(x=>x.concert===item.Id);
      for(const row of currentSpins)delete changes.spins[item.Id+':'+row.start];
      for(const row of remap(currentSpins))changes.spins[item.Id+':'+row.start]=row;
      changes.queue=remap(d.queue);
      changes.favorites=remap(d.favorites);
      changes.lists=d.lists.map(l=>({...l,refs:remap(l.refs)}));
    }
    if(!save(changes))return false;
    if(redraw){dialog.close();render();if(current)renderNowPanel()}
    return true;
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
  function play(first,position=0,playlist=[],extra=false,transition='Cut'){
    if(!first||playerDialog||needConnection())return;
    dialog.close();
    const st=context(),previous=mediaForControls(),playing=!previous.paused,old=current;
    if(videoOpen)musicVideo.pause();audio.pause();
    const screen=playerDialog=document.createElement('dialog');
    screen.className='gig-screen';
    screen.innerHTML=`<div class="gig-player"><div class="gig-stage"></div>
      <div class="gig-bar"><button data-prev title="Previous">⏮</button><button data-next title="Next">⏭</button>
      <details class="gig-options"><summary>Playback</summary>
        <div class="gig-pop">
          <label>Output<select data-output><option value="video">Video + audio</option><option value="audio">Audio only</option></select></label>
          <label>Concert<select data-mix><option value="full">Full concert</option><option value="music">Music only</option></select></label>
          <select aria-label="Audio track" id="gigAudio" hidden></select>
          <label class="gig-focus"><input type="checkbox" data-focus> Immersive view · auto-hide controls</label>
        </div>
      </details><button data-lyrics>Lyrics</button>
      <button data-mark>＋ Bookmark</button><button data-set>Setlist</button><button data-full>Full screen</button><button data-close aria-label="Close">×</button></div>
      <div class="gig-drawer"></div></div>`;
    document.body.append(screen);
    const get=s=>screen.querySelector(s),stage=get('.gig-stage'),drawer=get('.gig-drawer'),frame=get('.gig-player');
    let active=0,idx=-1,release=()=>{},volume=audio.volume,only=false,musicOnly=false,lyrics=false,go,media;
    const queueMode=playlist.length>0,mix=get('[data-mix]');
    const options=get('.gig-options'),output=get('[data-output]'),focus=get('[data-focus]');
    mix.parentElement.hidden=queueMode||extra||!M.canFilter(rowsFor(first));
    drawer.hidden=extra;
    output.onchange=()=>{
      only=output.value==='audio';
      openAt(active,media.currentTime,!media.paused);
      appearance();
    };
    focus.onchange=()=>{drawer.hidden=focus.checked||extra;wake()};
    options.ontoggle=wake;
    function openAt(n,start,autoplay=true){
      release();
      if(st!==context()||queueMode&&!playlist[n]){screen.close();return}
      active=n;idx=-1;output.disabled=true;
      const segment=playlist[n],item=segment?find(segment.concert):first;
      if(!item){screen.close();return}
      get('[data-mark]').textContent='＋ Bookmark';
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
      let counted=-1,run=0;
      function tick(){
        if(dead||ended||!started)return;
        if(st.session!==auth){screen.close();return}
        const t=v.currentTime;
        if(segment&&t<segment.start-.1){v.currentTime=segment.start;return}
        if(segment?.end&&t>=segment.end){finish();return}
        const delta=t-previousTime;previousTime=t;
        if(delta>0&&delta<2&&!v.seeking)played+=delta;
        const i=M.at(rows,t),row=rows[i];
        if(musicOnly&&(!row||!M.musical(row))){
          const next=M.musicIndex(rows,i+1);
          if(next<0){finish();return}
          v.currentTime=rows[next].start;return;
        }
        if(transition==='Fade'&&segment){
          const gain=Math.max(0,Math.min(1,(t-initial)/1.2,segment.end?(segment.end-t)/1.2:1));
          v.volume=volume*gain;v.style.opacity=String(gain);
        }
        if(i!==idx){show(i);run=0}
        if(row&&M.musical(row)&&delta>0&&delta<2&&!v.seeking&&counted!==i){
          run+=delta;
          if(run>=Math.min(10,(row.end-row.start)/2||10)){
            counted=i;const spins=st.data.spins,key=item.Id+':'+row.start;
            save({spins:{...spins,[key]:{...ref(row),count:(spins[key]?.count||0)+1}}});
          }
        }
        if(lyrics&&row)line.textContent=lyricLines[lyricIndexAt(lyricLines,t-row.start+(row.offset||0))]?.text||'';
        if(Date.now()-last>10000){last=Date.now();remember()}
      }
      drawer.innerHTML='<h3>'+esc(queueMode?'Concert queue':item.Name)+'</h3>'+list.map((r,j)=>`<button data-gig-step="${j}" class="${M.musical(r)?'':'gig-spoken'}"><small>${M.clock(r.start)}</small> ${esc(r.name)}</button>`).join('');
      mix.onchange=()=>{
        musicOnly=mix.value==='music';
        frame.classList.toggle('gig-music-only',musicOnly);
        wake();tick();
      };
      go=(j,direction=1)=>{
        if(musicOnly)j=M.musicIndex(rows,j,direction);
        if(!list[j])return;
        if(queueMode)openAt(j);else{v.currentTime=list[j].start;v.play().catch(()=>{})}
      };
      const ticks=get('.gig-ticks');
      const tracks=get('#gigAudio');tracks.hidden=true;
      const available=(sourceInfo?.MediaStreams||item.MediaStreams||[]).filter(a=>a.Type==='Audio');
      let restart=initial,alternate=false;
      if(available.length>1){
        tracks.hidden=false;
        tracks.innerHTML='<option value="">Original audio</option>'+available.map(a=>'<option value="'+Number(a.Index)+'">'+esc(a.DisplayTitle||a.Language||'Track '+a.Index)+'</option>').join('');
        tracks.onchange=()=>{
          autoplay=!v.paused;restart=v.currentTime;started=false;alternate=tracks.value!=='';audioStream=false;
          error.textContent='';
          if(!alternate){v.src=source(item);return}
          const url=new URL(only?streamUrl(item,'Transcode'):endpoint('/Videos/'+enc(item.Id)+'/stream.mp4',{
            Static:false,VideoCodec:'h264',AudioCodec:'aac',EnableAutoStreamCopy:true,api_key:auth.token,DeviceId:device
          }));
          if(sourceInfo?.Id)url.searchParams.set('MediaSourceId',sourceInfo.Id);
          url.searchParams.set('AudioStreamIndex',tracks.value);
          v.src=url.href;
        };
      }
      v.onloadedmetadata=()=>{
        if(!alternate&&v.audioTracks?.length>1){
          const options=Array.from(v.audioTracks);
          tracks.innerHTML=options.map((a,i)=>'<option value="'+i+'" '+(a.enabled?'selected':'')+'>'+esc(a.label||a.language||'Audio '+(i+1))+'</option>').join('');
          tracks.hidden=false;tracks.onchange=()=>options.forEach((a,i)=>a.enabled=i===+tracks.value);
        }
        if(dead)return;
        if(audioStream&&(!Number.isFinite(v.duration)||!v.seekable.length||Math.abs(v.duration-M.duration(item))>4)){fallback();return}
        if(alternate&&restart>0&&!v.seekable.length){fallback();return}
        if(restart>=v.duration&&segment){error.textContent='This segment is outside the recording.';return}
        v.currentTime=restart<v.duration?restart:0;
        if(!queueMode&&Number.isFinite(v.duration))ticks.innerHTML=rows.map((r,j)=>`<button data-gig-step="${j}" class="${M.musical(r)?'':'gig-spoken'}" title="${esc(r.name)}" style="left:${r.start/v.duration*100}%"></button>`).join('');
        started=true;output.disabled=false;show(M.at(rows,v.currentTime));if(musicOnly)tick();if(!ended&&autoplay)v.play().catch(()=>{});
      };
      v.ontimeupdate=tick;v.onseeked=tick;v.onended=finish;
      let audioStream=only;
      function fallback(){
        if(alternate){error.textContent='Selected audio unavailable. Using original stream.';tracks.value='';alternate=false}
        audioStream=false;started=false;v.src=source(item);
      }
      v.onerror=()=>{if(audioStream||alternate){fallback();return}output.disabled=false;error.textContent='Cannot play this recording. Check the Jellyfin server and video codec.'};
      v.volume=transition==='Fade'?0:volume;
      v.src=audioStream?streamUrl(item,'Transcode'):source(item);
      const poll=setInterval(tick,120);
      release=()=>{
        dead=true;clearTimeout(timer);clearInterval(poll);
        if(!ended)remember();if(transition!=='Fade')volume=v.volume;
        v.ontimeupdate=v.onended=v.onseeked=v.onloadedmetadata=v.onerror=null;v.pause();v.removeAttribute('src');v.load();
      };
    }
    let idle;
    function wake(){
      frame.classList.remove('gig-idle');clearTimeout(idle);
      if(focus.checked&&!options.open)idle=setTimeout(()=>{if(media&&!media.paused&&!options.open)frame.classList.add('gig-idle')},3200);
    }
    screen.onpointermove=wake;
    screen.onpointerdown=e=>{if(!options.contains(e.target))options.open=false;wake()};
    screen.onfocusin=e=>{if(!options.contains(e.target))options.open=false;wake()};
    screen.addEventListener('playing',wake,true);
    screen.addEventListener('pause',wake,true);
    function appearance(){
      stage.classList.toggle('gig-audio',only);
      get('[data-mark]').hidden=extra;get('[data-lyrics]').hidden=extra;
    }
    screen.onclick=e=>{
      e.stopPropagation();const d=e.target.closest('button')?.dataset;if(!d)return;
      if('close' in d)screen.close();
      if('mark' in d){
        const x=queueMode?find(playlist[active].concert):first,t=media.currentTime,marks=st.data.marks;
        const label=rowsFor(x).filter(r=>r.start<=t).at(-1)?.name||x.Name;
        if(save({marks:{...marks,[x.Id]:[...(marks[x.Id]||[]),{t,label}]}}))get('[data-mark]').textContent='Saved · '+M.clock(t);
      }
      if('set' in d)drawer.hidden=!drawer.hidden;
      if('lyrics' in d){lyrics=!lyrics;get('[data-lyrics]').textContent=lyrics?'Lyrics: on':'Lyrics';idx=-2}
      if('full' in d)(document.fullscreenElement?document.exitFullscreen():frame.requestFullscreen()).catch(()=>{});
      if('next' in d)go((queueMode?active:idx)+1);
      if('prev' in d)go(Math.max(0,(queueMode?active:idx)-1),-1);
      if('gigStep' in d)go(+d.gigStep);
    };
    screen.onkeydown=e=>{
      if(e.key==='Escape'&&options.open){e.preventDefault();options.open=false;get('.gig-options summary').focus()}
      wake();e.stopPropagation();
    };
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
    if(d.liveExplorer){
      const take=linked({Id:d.liveExplorer})[0];if(take)explorer(take);return;
    }
    if('archive' in d)return archive();
    if('dream' in d)return dream(+d.dream);
    if('liveConfig' in d)return configure();
    if(d.gig){dialog.close();setPlayerExpanded(false);route=d.gig;view='concerts';$('#search').value='';render();$('.shell').scrollTop=0;return}
    if(d.livePart){
      const item=find(d.livePart),r=item&&searchableParts(item).find(x=>x.start===+d.from);
      if(r)play(find(r.concert),0,[r]);return;
    }
    const lists=[data.queue,data.favorites,...data.lists.map(l=>l.refs)];
    if('liveList' in d){
      const design=data.lists[+d.liveList-2];
      const list=lists[+d.liveList].map(resolve).filter(Boolean).map(r=>{
        if(!design?.applause)return r;
        const rows=rowsFor(find(r.concert));let j=rows.findIndex(x=>same(x,r))+1;
        while(rows[j]?.type==='Audience')r.end=rows[j++].end;
        return r;
      });
      if(list.length)play(find(list[0].concert),0,list,false,design?.transition);return;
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
      if(save({lists:data.lists.filter((_,i)=>i!==+d.deleteLive)})){
        const poster=data.lists[+d.deleteLive]?.poster;
        if(poster)photoStore(st.key+':'+poster,null).catch(()=>{});
        render();
      }return;
    }
    if(view!=='concerts'||!route)return;
    const x=find(route);if(!x)return;
    const rows=rowsFor(x);
    if('memory' in d)return memories(x);
    if('compareGigs' in d)return compareGigs(x);
    if('exploreTake' in d)return explorer(rows[+d.exploreTake]);
    if('seekMark' in d)return play(x,data.marks[x.Id][+d.seekMark].t);
    if('dropMark' in d){
      if(save({marks:{...data.marks,[x.Id]:data.marks[x.Id].filter((_,i)=>i!==+d.dropMark)}}))draw();return;
    }
    if('concertPlay' in d)return play(x,d.concertPlay==='restart'?0:sec(x));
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
    const {items,data}=context();
    return items.flatMap(x=>{
      const saved=data.edits[x.Id];
      if(!saved&&!data.marks[x.Id]?.some(m=>m.song))return [];
      return searchableParts(x).filter(r=>M.musical(r)&&r.end>r.start&&
        (r.bookmark?r.song:saved)).map(r=>({
        Id:x.Id+':'+r.start,Genres:x.Genres||[],Name:r.name,Artists:[artistOf(x)],
        Album:x.Name+' · Live',ProductionYear:x.ProductionYear,video:link(x),segment:r
      }));
    });
  }
  // A bookmark inside a part points to the whole performance. In unchaptered
  // recordings the next bookmark (or the recording end) is its boundary.
  function searchableParts(item){
    const rows=rowsFor(item),marks=(context().data.marks[item.Id]||[]).slice().sort((a,b)=>a.t-b.t);
    const parts=rows.slice();
    for(const mark of marks){
      if(!Number.isFinite(mark.t)||mark.t<0||M.duration(item)&&mark.t>=M.duration(item))continue;
      const row=rows[M.at(rows,mark.t)];
      if(row){(row.aliases??=[]).push(mark.label);continue}
      if(parts.some(r=>r.start===mark.t))continue;
      const end=Math.min(rows[0]?.start??Infinity,marks.find(m=>m.t>mark.t)?.t??Infinity,M.duration(item)||Infinity);
      parts.push({concert:item.Id,name:mark.label||item.Name,start:mark.t,end:Number.isFinite(end)?end:null,
        type:'Song',bookmark:true,song:mark.song});
    }
    return parts.sort((a,b)=>a.start-b.start);
  }
  function linkPart(r,songId){
    const item=find(r.concert);
    if(!item)return false;
    const d=context().data;
    if(r.bookmark){
      const marks=d.marks[item.Id].slice(),i=marks.findIndex(m=>m.t===r.start);
      if(i<0||marks[i].song!==r.song)return false;
      marks[i]={...marks[i],song:songId};
      return save({marks:{...d.marks,[item.Id]:marks}});
    }
    const rows=rowsFor(item),row=rows.find(x=>same(x,r));
    if(!row||row.song!==r.song)return false;
    row.song=songId;delete row.offset;
    return persist(item,rows,false);
  }
  async function pickPart(out,song,onPick,query){
    const st=context();
    out.textContent='Loading concerts…';
    await load();
    if(st!==context()||!out.isConnected)return;
    if(!st.data.library){out.replaceChildren();return}
    if(st.error){out.textContent=st.error;return}
    const choices=st.items.flatMap(item=>searchableParts(item).map(r=>({
      item,r,key:C.norm([r.name,item.Name,artistOf(item),M.clock(r.start),...(r.aliases||[])].join(' '))
    })));
    function search(){
      const words=C.norm(query).split(' ');
      const hits=choices.filter(c=>words.every(w=>c.key.includes(w)));
      let count=0;
      out.replaceChildren();
      function more(){
        out.querySelector('.more-parts')?.remove();
        for(const {item,r} of hits.slice(count,count+30)){
          const b=document.createElement('button');
          b.type='button';b.className='variant';
          const old=r.song&&r.song!==song.Id?r.song:null;
          b.disabled=!onPick&&r.song===song.Id;
          const action=b.disabled?'Linked':old?'Replace link':'＋ Link';
          b.innerHTML=`${art(item)}<span><b>${esc(r.name)}</b><small>${esc(item.Name)} · ${M.clock(r.start)}${r.bookmark?' · Bookmark':''}</small></span>${action}`;
          b.onclick=()=>{
            if(st!==context()||!out.isConnected)return;
            if(old&&b.dataset.confirm!=='yes'){
              b.dataset.confirm='yes';b.textContent='Replace the existing link for '+r.name+'? Click to confirm';return;
            }
            const previous=onPick?null:linkedVideo(song);
            if(r.song!==song.Id&&!linkPart(r,song.Id))return;
            if(onPick)return onPick(performanceVideo({...r,song:song.Id}));
            try{saveVideoLink(song,previous||performanceVideo({...r,song:song.Id}),st.session)}
            catch(e){toast(e.message)}
            render();renderNowPanel();Saga26.manage(song);
          };
          out.append(b);count++;
        }
        if(count<hits.length){
          const b=document.createElement('button');b.type='button';b.className='chip more-parts';
          b.textContent='Show more';b.onclick=more;out.append(b);
        }
      }
      more();
    }
    search();
  }
  function linked(s){
    const st=context();
    if(!st.links){
      st.links=new Map();
      for(const id of new Set([...Object.keys(st.data.edits),...Object.keys(st.data.marks)])){
        const item=find(id);if(!item)continue;
        for(const r of searchableParts(item))if(r.song){
          if(!st.links.has(r.song))st.links.set(r.song,[]);
          st.links.get(r.song).push({...r,concert:id});
        }
      }
    }
    return st.links.get(s.Id)||[];
  }
  return {draw,load,refresh,find,search,tv,journal,linked,partButton,pickPart,linkPart,localLists,
    partAt:(id,start)=>searchableParts(find(id)).find(r=>r.start===start),
    get route(){return route},set route(value){route=value||''},
    pins:()=>rail(context().data.pins.map(find).filter(Boolean),'Pinned concerts'),
    home:()=>continuing().length?'<div class="san-rail">'+continuing().slice(0,8).map(cardLive).join('')+'</div>':'',
    artist:a=>rail(context().items.filter(x=>x.ArtistItems?.some(v=>v.Id&&v.Id===a.Id)||
      [artistOf(x),...(x.Artists||[])].some(n=>C.norm(n)===C.norm(a.Name))),'Concerts')};
})();
