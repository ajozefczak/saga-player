'use strict';
// A Canvas stores a time range, never a stream URL, token or copy of the movie.
(()=>{
  const local=new Map();
  const button=$('#canvasEdit');
  let active=null, editor=null;
  const keyOf=(song,session)=>'saga-canvas-v1:'+JSON.stringify([session.server,session.user,song.Id]);
  const defaults={squareX:50,squareY:50,panelX:50,panelY:50,brightness:100,contrast:100,saturation:100,mode:'loop'};
  function readAll(key){
    let raw;
    try{raw=JSON.parse(localStorage.getItem(key))}catch{}
    const clips=(Array.isArray(raw)?raw:[raw]).filter(c=>c?.link?.kind==='jellyfin'&&typeof c.link.id==='string'&&c.link.id&&
      Number.isFinite(c.start)&&c.start>=0&&Number.isFinite(c.length)&&c.length>=1&&c.length<=8);
    return clips.concat(local.get(key)||[]);
  }
  function frameStyle(el,clip,portrait){
    if(!el.style)return;
    const c={...defaults,...clip},prefix=portrait?'panel':'square';
    el.style.objectPosition=c[prefix+'X']+'% '+c[prefix+'Y']+'%';
    el.style.filter='brightness('+c.brightness+'%) contrast('+c.contrast+'%) saturate('+c.saturation+'%)';
  }
  // Sample a separate, silent decoder so scrubbing never seeks the preview or song.
  function filmstrip(root,link,limit){
    const strip=root.querySelector('[data-strip]');
    if(!strip.appendChild)return ()=>{};
    const source=document.createElement('video');
    source.muted=true;source.playsInline=true;source.preload='auto';
    let index=0,dead=false;
    const stop=()=>{if(dead)return;dead=true;source.onloadeddata=source.onseeked=source.onerror=null;release(source)};
    const seek=()=>{source.currentTime=(index+.5)*limit/10};
    source.onloadeddata=()=>{source.onloadeddata=null;seek()};
    source.onseeked=()=>{
      if(dead)return;
      const frame=document.createElement('canvas');frame.width=128;frame.height=78;
      const scale=Math.max(frame.width/source.videoWidth,frame.height/source.videoHeight);
      const w=source.videoWidth*scale,h=source.videoHeight*scale;
      frame.getContext('2d').drawImage(source,(128-w)/2,(78-h)/2,w,h);
      strip.appendChild(frame);
      if(++index<10)seek();else stop();
    };
    source.onerror=stop;source.src=videoFrameUrl(link);
    return stop;
  }
  function release(video){
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
  }
  // The preview and cover use the same clock, independent of the song's position.
  function loop(video,link,range,ready,failed){
    let frame=0,disposed=false,running=false,loaded=false;
    video.defaultMuted=video.muted=true;
    video.volume=0;
    video.playsInline=true;
    video.disablePictureInPicture=true;
    video.disableRemotePlayback=true;
    function fail(){
      if(disposed)return;
      stop();
      failed();
    }
    function stop(){
      running=false;
      cancelAnimationFrame(frame);
      video.pause();
    }
    function play(){
      if(disposed||!loaded||running)return;
      running=true;
      if(!reverse)video.play().catch(e=>{if(running&&e.name!=='AbortError')fail()});
      frame=requestAnimationFrame(tick);
    }
    let reverse=false,lastTick=0,still=null;
    function reset(){
      reverse=false;
      if(still){still.remove();still=null}
    }
    function tick(now){
      if(!running||disposed)return;
      const end=range.start+range.length;
      if(!video.seeking){
        if(reverse){
          if(now-lastTick>=40){
            video.currentTime=Math.max(range.start,video.currentTime-Math.min(.15,(now-lastTick)/1000));
            lastTick=now;
            if(video.currentTime<=range.start+.001){reverse=false;video.play().catch(fail)}
          }
        }else if(video.currentTime>=end-.015||video.currentTime+.05<range.start){
          if(range.mode==='bounce'&&video.currentTime>=end-.015){
            video.pause();reverse=true;lastTick=now;
          }else video.currentTime=range.start;
        }
        if(range.mode==='fade'&&video.readyState>=2){
          if(!still&&video.currentTime>=range.start&&video.currentTime<range.start+.3){
            still=document.createElement('canvas');still.className='canvas-blend';
            still.width=Math.min(1080,video.videoWidth);still.height=Math.round(still.width*video.videoHeight/video.videoWidth);
            still.getContext('2d').drawImage(video,0,0,still.width,still.height);
          }
          if(still){
            if(still.parentNode!==video.parentNode)video.after(still);
            still.style.filter=video.style.filter;still.style.objectPosition=video.style.objectPosition;
            still.style.opacity=Math.max(0,Math.min(1,1-(end-video.currentTime)/Math.min(.4,range.length/3)));
          }
        }
      }
      frame=requestAnimationFrame(tick);
    }
    video.onended=()=>{
      if(!running||disposed)return;
      if(range.mode==='bounce'){reverse=true;lastTick=performance.now();return}
      stop();video.currentTime=range.start;play();
    };
    video.onerror=fail;
    video.ontimeupdate=()=>{if(range.mode!=='bounce'&&running&&!video.seeking&&video.currentTime>=range.start+range.length)video.currentTime=range.start};
    video.onloadedmetadata=()=>{
      if(disposed)return;
      if(!Number.isFinite(video.duration)||video.duration<1){fail();return}
      loaded=true;
      ready(video.duration);
    };
    video.src=videoFrameUrl(link);
    return {play,stop,restart(){if(loaded&&!disposed){stop();reset();video.currentTime=range.start;play()}},
      destroy(){reset();disposed=true;video.ontimeupdate=video.onended=video.onerror=video.onloadedmetadata=video.onseeked=video.onplaying=null;stop();release(video)}};
  }
  function clear(){
    active?.control.destroy();
    active=null;
  }
  const playId=()=>typeof playSession==='undefined'?'':playSession;
  let selection=null;
  function atTime(clips,seconds){
    return clips.findLast(c=>(c.cue||0)<=seconds);
  }
  // TV supplies its own clock. Never change the audio player's selected Canvas.
  globalThis.tvCanvas=(host,song,media)=>{
    const clips=readAll(keyOf(song,auth)).sort((a,b)=>(a.cue||0)-(b.cue||0));
    const random=clips[0]?.schedule==='random'?clips[Math.floor(Math.random()*clips.length)]:null;
    let clip,control,loaded=false;
    function syncLoop(){
      const next=random||atTime(clips,media.currentTime);
      if(next!==clip){
        control?.destroy();control=null;loaded=false;clip=next;host.classList.remove('tv-ready');
        if(!clip)return;
        const video=document.createElement('video');host.append(video);
        frameStyle(video,clip,false);
        const fail=()=>{host.classList.remove('tv-ready');loaded=false;control?.stop()};
        video.onplaying=()=>{if(loaded)host.classList.add('tv-ready')};
        control=loop(video,clip.link,clip,duration=>{
          if(clip.start+clip.length>duration+.001)return fail();
          video.currentTime=clip.start;loaded=true;syncLoop();
        },fail);
      }
      if(loaded){if(media.paused||media.ended)control.stop();else control.play()}
    }
    const events=['playing','pause','timeupdate','seeked'];
    events.forEach(name=>media.addEventListener(name,syncLoop));syncLoop();
    return ()=>{events.forEach(name=>media.removeEventListener(name,syncLoop));control?.destroy()};
  };
  function clock(){
    if(selection?.timeline&&atTime(selection.clips,audio.currentTime)!==selection.clip)sync();
  }
  listenToSongAudio('timeupdate',clock);
  listenToSongAudio('seeked',clock);
  function sync(){
    if(editor&&(!editor.root.isConnected||!dialog.open||(!editor.gallery&&editor.song!==current)||editor.session!==auth)){
      if(editor.root.isConnected&&dialog.open)dialog.close();
      editor.control.destroy();editor=null;
    }
    const key=current&&auth&&!current.demo?keyOf(current,auth):null;
    const expanded=player.classList.contains('expanded');
    const cover=expanded?$('#now > .art'):panel.hidden?null:$('#npExpand');
    if(active&&(active.key!==key||active.session!==auth))clear();
    if(!selection||selection.song!==current||selection.key!==key||selection.play!==playId()){
      const clips=key?readAll(key):[];
      clips.sort((a,b)=>(a.cue||0)-(b.cue||0));
      selection={song:current,key,clips,play:playId(),timeline:clips[0]?.schedule!=='random',clip:clips[Math.floor(Math.random()*clips.length)]};
    }
    if(selection.timeline)selection.clip=atTime(selection.clips,audio.currentTime);
    const clip=selection.clip;
    if(active&&active.clip!==clip)clear();
    button.textContent=active?.failed?'Canvas · Retry':selection.clips.length?'Canvas · Edit':'Canvas';
    if(!cover||!clip||videoOpen){clear();return}
    // Keep the decoder and playback position across panel renders and expansion.
    if(active&&active.cover!==cover){
      active.control.stop();
      active.cover=cover;
      cover.append(active.video);
    }
    if(!active){
      const video=document.createElement('video');
      video.className='canvas-cover';
      video.setAttribute('aria-hidden','true');
      cover.append(video);
      const state=active={key,clip,cover,session:auth,video,loaded:false};
      const fail=()=>{
        if(active!==state)return;
        state.loaded=false;state.failed=true;
        video.hidden=true;
        state.control.stop();
        video.parentElement?.querySelector('.canvas-blend')?.remove();
        button.textContent='Canvas · Retry';
      };
      video.onseeked=video.onplaying=()=>{
        if(active===state&&state.loaded&&video.currentTime>=clip.start&&video.currentTime<clip.start+clip.length)
          video.classList.add('canvas-ready');
      };
      state.control=loop(video,clip.link,clip,duration=>{
        if(active!==state)return;
        if(clip.start+clip.length>duration+.001){fail();return}
        state.loaded=true;
        video.currentTime=clip.start;
        sync();
      },fail);
    }
    frameStyle(active.video,clip,!expanded);
    if(!active.loaded)return;
    if(audio.paused||audio.ended||document.hidden||editor)active.control.stop();
    else active.control.play();
  }
  function open(useVideo=false,target=null,requested,source=null){
    const song=target||current,session=auth,gallery=!!target;
    if(!song||!session||song.demo){toast('Play a song first.');return}
    const key=keyOf(song,session),clips=readAll(key).sort((a,b)=>(a.cue||0)-(b.cue||0));
    const selected=requested??(useVideo?-1:Math.max(0,clips.findIndex(c=>c.cue===selection?.clip?.cue&&c.start===selection?.clip?.start)));
    const saved=clips[selected];
    const validSong=()=>session===auth&&(gallery||current===song);
    const pick=()=>chooseMusicVideo(link=>edit(link,0,null),song);
    function edit(link,initial,length){
      if(!validSong())return;
      if(!link){pick();return}
      if(editor){editor.control.destroy();editor=null}
      const cue=saved?(saved.cue||0):(clips.length?Math.max(Math.floor(song===current?audio.currentTime:0),(clips.at(-1).cue||0)+1):0);
      const range={...defaults,...saved,start:initial,length:length||5,cue,schedule:clips[0]?.schedule||'timeline'};
      delete range.link;
      modal(`<section class="canvas-editor">
        <div class="studio-head"><button class="chip" data-undo title="Undo (Ctrl+Z)" aria-label="Undo" disabled>↶</button>
        <button class="chip" data-redo title="Redo (Ctrl+Y)" aria-label="Redo" disabled>↷</button><h2>Canvas Studio 2.0</h2></div>
        <p class="canvas-song">${esc(song.Name)} · ${esc(link.name||'Music video')}</p>
        <div class="studio-clips">${clips.map((c,i)=>`<button class="chip" data-clip="${i}" aria-pressed="${i===selected}">${i+1} · ${time(c.cue||0)}</button>`).join('')}
        ${saved?'<button class="chip" data-add>＋ Add Canvas</button>':'<b>New Canvas</b>'}</div>
        <div class="studio-grid"><div>
          <div class="canvas-screen"><video muted playsinline preload="auto" aria-label="Silent loop preview"></video>
          <button type="button" class="chip" data-preview disabled>Pause preview</button></div>
          <div class="studio-tabs"><button class="chip" data-square aria-pressed="true">Square</button><button class="chip" data-panel aria-pressed="false">Side panel</button></div>
        </div><div>
          <div class="studio-pair"><label>Song playback<select data-schedule><option value="timeline">Timeline</option><option value="random">Random per play</option></select></label>
          <label>Starts in song<input data-cue placeholder="1:15" aria-label="Starts in song, minutes:seconds"></label></div>
          <p>Each Canvas loops until the next cue. Before the first cue the album cover is shown.</p>
          <label>Loop style<select data-mode><option value="loop">Repeat</option><option value="bounce">Forward & reverse</option><option value="fade">Crossfade to first frame</option></select></label>
          ${['X','Y','Brightness','Contrast','Saturation'].map((name,i)=>`<label>${i===0?'Horizontal crop':i===1?'Vertical crop':name} <output data-value="${name}"></output><input type="range" min="0" max="${i<2?100:200}" data-adjust="${name}"></label>`).join('')}
        </div></div>
        <fieldset disabled>
          <div class="studio-strip"><div data-strip></div><div data-region><button data-left aria-label="Drag clip start">┃</button><button data-right aria-label="Drag clip end">┃</button></div></div>
          <label>Video start <output data-start></output><input type="range" min="0" step="0.1" value="0" data-position></label>
          <label>Length <output data-length></output><input type="range" min="1" max="8" step="0.1" value="5" data-duration></label>
          <div class="canvas-step"><button class="chip" data-back>−0.1 s</button><button class="chip" data-forward>+0.1 s</button><span data-end></span></div>
        </fieldset>
        <p data-status role="status">Loading video…</p>
        <p>${link.kind==='local'?'Local video · this session only.':'Saved for this song on this device.'} Save before switching clips.</p>
        <div class="canvas-actions"><button class="chip" data-source>Choose video</button>
        ${saved?'<button class="chip" data-remove>Remove</button>':''}<button class="primary" data-save-clip disabled>Save Canvas</button></div>
      </section>`);
      const root=$('.canvas-editor'),get=s=>root.querySelector(s),video=get('video');
      const start=get('[data-position]'),duration=get('[data-duration]'),save=get('[data-save-clip]'),preview=get('[data-preview]');
      const valid=()=>root.isConnected&&dialog.open&&validSong();
      const stamp=n=>time(Math.floor(Math.round(n*10)/10))+'.'+Math.round(n*10)%10;
      let limit=0,portrait=false,stopStrip=()=>{};
      const undo=[],redo=[],snapshot=()=>({...range});
      const cueInput=get('[data-cue]'),schedule=get('[data-schedule]'),mode=get('[data-mode]');
      const sliders=['X','Y','Brightness','Contrast','Saturation'];
      const field=name=>name.length===1?(portrait?'panel':'square')+name:name.toLowerCase();
      function paint(){
        frameStyle(video,range,portrait);
        get('.canvas-screen').classList.toggle?.('portrait',portrait);
        get('[data-square]').setAttribute('aria-pressed',String(!portrait));
        get('[data-panel]').setAttribute('aria-pressed',String(portrait));
        for(const name of sliders){
          const value=range[field(name)];
          get('[data-adjust="'+name+'"]').value=value;
          get('[data-value="'+name+'"]').textContent=value+'%';
        }
        mode.value=range.mode;schedule.value=range.schedule;
        cueInput.value=time(range.cue);cueInput.disabled=range.schedule==='random';
        get('[data-undo]').disabled=!undo.length;get('[data-redo]').disabled=!redo.length;
      }
      function update(restart=true){
        if(!limit){paint();return}
        range.length=Math.max(1,Math.min(limit,8,Math.round(range.length*10)/10));
        start.max=(limit-range.length).toFixed(1);
        range.start=Math.max(0,Math.min(+start.max,Math.round(range.start*10)/10));
        start.value=range.start;duration.value=range.length;
        get('[data-start]').textContent=stamp(range.start);
        get('[data-length]').textContent=range.length.toFixed(1)+' s';
        get('[data-end]').textContent='End '+stamp(range.start+range.length);
        const region=get('[data-region]');
        if(region.style){region.style.left=100*range.start/limit+'%';region.style.width=100*range.length/limit+'%'}
        paint();
        if(restart){preview.textContent='Pause preview';control.restart()}
      }
      function change(patch,restart=true,remember=true){
        if(remember){undo.push(snapshot());if(undo.length>80)undo.shift();redo.length=0}
        Object.assign(range,patch);update(restart);
      }
      function restore(from,to){
        if(!from.length)return;
        to.push(snapshot());Object.assign(range,from.pop());update();
      }
      get('[data-undo]').onclick=()=>restore(undo,redo);
      get('[data-redo]').onclick=()=>restore(redo,undo);
      root.onkeydown=e=>{
        if(!(e.ctrlKey||e.metaKey)||e.target===cueInput)return;
        const k=e.key.toLowerCase();if(k!=='z'&&k!=='y')return;
        e.preventDefault();get(k==='y'||e.shiftKey?'[data-redo]':'[data-undo]').onclick();
      };
      function slider(input,prop,restart){
        let moving=false;
        input.oninput=()=>{change({[prop()]:+input.value},restart,!moving);moving=true};
        input.onchange=input.onblur=()=>{moving=false};
      }
      for(const name of sliders)slider(get('[data-adjust="'+name+'"]'),()=>field(name),false);
      slider(start,()=> 'start',true);slider(duration,()=> 'length',true);
      get('[data-square]').onclick=()=>{portrait=false;paint()};
      get('[data-panel]').onclick=()=>{portrait=true;paint()};
      schedule.onchange=()=>change({schedule:schedule.value},false);
      mode.onchange=()=>change({mode:mode.value});
      function parseCue(){
        if(range.schedule==='random')return true;
        const match=/^(\d+):([0-5]\d)$/.exec(cueInput.value.trim());
        const value=match?Number(match[1])*60+Number(match[2]):NaN;
        if(!Number.isSafeInteger(value)||(song.RunTimeTicks>0&&value>=song.RunTimeTicks/1e7)){
          get('[data-status]').textContent='Enter a time within the song, e.g. 1:15.';return false;
        }
        if(value!==range.cue)change({cue:value},false);
        return true;
      }
      cueInput.onchange=parseCue;
      const strip=get('.studio-strip');
      strip.onpointerdown=e=>{
        if(!limit)return;
        const box=strip.getBoundingClientRect(),at=x=>Math.round((x-box.left)/box.width*limit*10)/10;
        const end=range.start+range.length,left=e.target===get('[data-left]'),right=e.target===get('[data-right]');
        const origin=range.start,down=at(e.clientX);
        let first=true;
        function drag(event){
          const t=at(event.clientX);
          if(left){
            const pos=Math.max(0,end-8,Math.min(end-1,t));
            change({start:pos,length:end-pos},true,first);
          }else if(right)change({length:Math.min(limit-origin,t-origin)},true,first);
          else change({start:e.target===get('[data-region]')?origin+t-down:t},true,first);
          first=false;
        }
        strip.setPointerCapture(e.pointerId);
        strip.onpointermove=drag;
        strip.onlostpointercapture=()=>{strip.onpointermove=null};
        if(!left&&!right)drag(e);
      };
      const control=loop(video,link,range,seconds=>{
        if(!valid())return;
        limit=Math.floor(seconds*10)/10;
        duration.max=Math.min(8,limit);
        if(!length)range.length=Math.min(5,Math.max(1,limit-initial));
        get('fieldset').disabled=save.disabled=preview.disabled=false;
        get('[data-status]').textContent='Silent preview · '+stamp(limit)+' total';
        stopStrip=filmstrip(root,link,limit);update();
      },()=>{
        if(!valid())return;
        get('fieldset').disabled=save.disabled=preview.disabled=true;
        get('[data-status]').textContent='Cannot preview this video. Choose a playable MP4 or WebM at least one second long.';
      });
      editor={root,song,session,gallery,control:{destroy(){stopStrip();control.destroy()}}};
      paint();sync();
      get('[data-back]').onclick=()=>change({start:range.start-.1});
      get('[data-forward]').onclick=()=>change({start:range.start+.1});
      preview.onclick=()=>{
        if(preview.textContent==='Resume preview'){control.play();preview.textContent='Pause preview'}
        else{control.stop();preview.textContent='Resume preview'}
      };
      get('[data-source]').onclick=pick;
      clips.forEach((c,i)=>get('[data-clip="'+i+'"]').onclick=()=>open(false,target,i));
      if(saved)get('[data-add]').onclick=()=>open(false,target,-1);
      function commit(clip){
        if(!valid())return;
        const next=clips.filter((_,i)=>i!==selected);
        if(clip){
          if(!parseCue())return;
          if(next.some(c=>(c.cue||0)===range.cue)){
            get('[data-status]').textContent='Another Canvas starts here. Choose a different time.';return;
          }
          next.push({...clip,cue:range.cue});
        }
        const all=next.map(c=>({...c,schedule:clip?range.schedule:c.schedule}));
        const stored=all.filter(c=>c.link.kind==='jellyfin'),temporary=all.filter(c=>c.link.kind==='local');
        try{
          if(stored.length)localStorage.setItem(key,JSON.stringify(stored));
          else localStorage.removeItem(key);
          if(temporary.length)local.set(key,temporary);else local.delete(key);
        }catch{get('[data-status]').textContent='Storage unavailable. Changes were not saved.';return}
        dialog.close();
        if(selection?.key===key){selection=null;clear()}
        if(clip&&videoOpen&&song===current)closeMusicVideo(true);
        sync();
        if(gallery&&view==='canvas')renderCanvasGallery();
        toast(clip?'Canvas saved.':'Canvas removed.');
      }
      save.onclick=()=>commit({link:link.kind==='local'?link:{kind:'jellyfin',id:link.id,name:link.name},...range});
      if(saved)get('[data-remove]').onclick=()=>commit(null);
    }
    if(source)edit(source.link,source.start,null);
    else if(useVideo&&videoLink)edit(videoLink,musicVideo.currentTime||0,null);
    else edit(saved?.link||clips.at(-1)?.link||linkedVideo(song,session),saved?.start||0,saved?.length);
  }
  globalThis.renderCanvasGallery=()=>{
    $('#crumb').textContent='Canvas Gallery';
    document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.view==='canvas'));
    const entries=[];
    if(auth){
      const ids=new Map(songs.map(song=>[keyOf(song,auth),song]));
      const keys=new Set(local.keys());
      try{for(let i=0;i<localStorage.length;i++)keys.add(localStorage.key(i))}catch{}
      for(const key of keys){
        const song=ids.get(key);if(!song)continue;
        const clips=readAll(key);if(clips.length)entries.push({song,clips});
      }
    }
    const main=$('#main');
    main.innerHTML=pageHero({eyebrow:'TOOLS',title:'Canvas Gallery',lead:'Select a track to edit its loops and timing.',
      meta:[entries.length+' tracks',entries.reduce((n,e)=>n+e.clips.length,0)+' loops']})+
      pageBody(tileToolbar('canvas',entries.length)+`<div class="cards tile-grid studio-library" ${tileGridAttrs('canvas')} >${entries.map(({song,clips},i)=>`<button class="card" data-studio="${i}">${art(song)}<b>${esc(song.Name)}</b>
        <small>${esc(song.Artists?.join(', '))} · ${clips.length} × Canvas · ${clips[0].schedule==='random'?'Random':'Timeline'}</small></button>`).join('')}</div>
      ${entries.length?'':'<p class="empty">Open Now Playing → Canvas to create your first loop.</p>'}`);
    main.querySelector('.studio-library').onclick=e=>{
      const b=e.target.closest('[data-studio]');if(b)open(false,entries[+b.dataset.studio].song,0);
    };
  };
  globalThis.openConcertCanvas=(song,link,start)=>open(false,song,-1,{link,start});
  button.onclick=()=>open();
  $('#canvasFromVideo').onclick=()=>open(true);
  for(const name of ['playing','pause','ended'])listenToSongAudio(name,sync);
  document.addEventListener('visibilitychange',sync);
  dialog.addEventListener('close',sync);
  const panel=$('#nowPlayingPanel');
  const observer=new MutationObserver(sync);
  observer.observe(panel,{attributes:true,attributeFilter:['hidden']});
  observer.observe($('#nowPanelBody'),{childList:true});
  observer.observe(player,{attributes:true,attributeFilter:['class']});
  observer.observe($('#now'),{childList:true});
  observer.observe(dialog,{childList:true});
  sync();
})();
