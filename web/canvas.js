'use strict';
// A Canvas stores a time range, never a stream URL, token or copy of the movie.
(()=>{
  const local=new Map();
  const button=$('#canvasEdit');
  let active=null, editor=null;
  const keyOf=(song,session)=>'saga-canvas-v1:'+JSON.stringify([session.server,session.user,song.Id]);
  function read(key){
    if(local.has(key))return local.get(key);
    try{
      const clip=JSON.parse(localStorage.getItem(key));
      if(clip?.link?.kind==='jellyfin'&&typeof clip.link.id==='string'&&clip.link.id&&
         Number.isFinite(clip.start)&&clip.start>=0&&Number.isFinite(clip.length)&&clip.length>=1&&clip.length<=8)return clip;
    }catch{}
    return null;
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
      video.play().catch(e=>{if(running&&e.name!=='AbortError')fail()});
      frame=requestAnimationFrame(tick);
    }
    function tick(){
      if(!running||disposed)return;
      if(!video.seeking&&(video.currentTime>=range.start+range.length||video.currentTime+0.05<range.start))video.currentTime=range.start;
      frame=requestAnimationFrame(tick);
    }
    video.onended=()=>{
      if(!running||disposed)return;
      stop();video.currentTime=range.start;play();
    };
    video.onerror=fail;
    video.ontimeupdate=()=>{if(running&&!video.seeking&&video.currentTime>=range.start+range.length)video.currentTime=range.start};
    video.onloadedmetadata=()=>{
      if(disposed)return;
      if(!Number.isFinite(video.duration)||video.duration<1){fail();return}
      loaded=true;
      ready(video.duration);
    };
    video.src=videoFrameUrl(link);
    return {play,stop,restart(){if(loaded&&!disposed){video.currentTime=range.start;play()}},
      destroy(){disposed=true;video.ontimeupdate=video.onended=video.onerror=video.onloadedmetadata=video.onseeked=video.onplaying=null;stop();release(video)}};
  }
  function clear(){
    active?.control.destroy();
    active=null;
  }
  function sync(){
    if(editor&&(!editor.root.isConnected||!dialog.open||editor.song!==current||editor.session!==auth)){
      if(editor.root.isConnected&&dialog.open)dialog.close();
      editor.control.destroy();editor=null;
    }
    const key=current&&auth&&!current.demo?keyOf(current,auth):null;
    const expanded=player.classList.contains('expanded');
    const cover=expanded?$('#now > .art'):panel.hidden?null:$('#npExpand');
    if(active&&(active.key!==key||active.session!==auth))clear();
    const clip=active?.clip||(key&&read(key));
    button.textContent=active?.failed?'Canvas · Retry':clip?'Canvas · Edit':'Canvas';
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
    if(!active.loaded)return;
    if(audio.paused||audio.ended||document.hidden||editor)active.control.stop();
    else active.control.play();
  }
  function open(useVideo=false){
    if(!current||!auth||current.demo){toast('Play a song first.');return}
    const song=current,session=auth,key=keyOf(song,session),saved=read(key);
    const pick=()=>chooseMusicVideo(link=>edit(link,0,null));
    function edit(link,initial,length){
      if(current!==song||auth!==session)return;
      if(!link){pick();return}
      const range={start:initial,length:length||5};
      modal(`<section class="canvas-editor">
        <h2>Canvas</h2><p class="canvas-song">${esc(song.Name)} · ${esc(link.name||'Music video')}</p>
        <div class="canvas-screen"><video muted playsinline preload="auto" aria-label="Silent loop preview"></video>
          <button type="button" class="chip" data-preview disabled>Pause preview</button></div>
        <p data-status role="status">Loading video…</p>
        <fieldset disabled>
          <label>Start <output data-start></output><input type="range" min="0" step="0.1" value="0" data-position></label>
          <label>Length <output data-length></output><input type="range" min="1" max="8" step="0.1" value="5" data-duration></label>
          <div class="canvas-step"><button class="chip" data-back>−0.1 s</button><button class="chip" data-forward>+0.1 s</button><span data-end></span></div>
        </fieldset>
        <p>${link.kind==='local'?'Local video · this session only.':'Saved for this song on this device.'} Music stays unchanged.</p>
        <div class="canvas-actions"><button class="chip" data-source>Choose video</button>
        ${saved?'<button class="chip" data-remove>Remove</button>':''}<button class="primary" data-save-clip disabled>Save Canvas</button></div>
      </section>`);
      const root=$('.canvas-editor'),get=s=>root.querySelector(s),video=get('video');
      const start=get('[data-position]'),duration=get('[data-duration]'),save=get('[data-save-clip]'),preview=get('[data-preview]');
      const valid=()=>root.isConnected&&dialog.open&&song===current&&session===auth;
      const stamp=n=>time(Math.floor(Math.round(n*10)/10))+'.'+Math.round(n*10)%10;
      let limit=0;
      function update(){
        range.length=Math.max(1,Math.min(limit,8,Math.round(range.length*10)/10));
        start.max=(limit-range.length).toFixed(1);
        range.start=Math.max(0,Math.min(+start.max,Math.round(range.start*10)/10));
        start.value=range.start;duration.value=range.length;
        get('[data-start]').textContent=stamp(range.start);
        get('[data-length]').textContent=range.length.toFixed(1)+' s';
        get('[data-end]').textContent='End '+stamp(range.start+range.length);
        preview.textContent='Pause preview';
        control.restart();
      }
      const control=loop(video,link,range,seconds=>{
        if(!valid())return;
        limit=Math.floor(seconds*10)/10;
        duration.max=Math.min(8,limit);
        if(!length)range.length=Math.min(5,Math.max(1,limit-initial));
        get('fieldset').disabled=save.disabled=preview.disabled=false;
        get('[data-status]').textContent='Silent preview · '+stamp(limit)+' total';
        update();
      },()=>{
        if(!valid())return;
        get('fieldset').disabled=save.disabled=preview.disabled=true;
        get('[data-status]').textContent='Cannot preview this video. Choose a playable MP4 or WebM at least one second long.';
      });
      editor={root,song,session,control};
      sync();
      start.oninput=()=>{range.start=+start.value;update()};
      duration.oninput=()=>{range.length=+duration.value;update()};
      get('[data-back]').onclick=()=>{range.start-=.1;update()};
      get('[data-forward]').onclick=()=>{range.start+=.1;update()};
      preview.onclick=()=>{
        if(video.paused){control.play();preview.textContent='Pause preview'}
        else{control.stop();preview.textContent='Resume preview'}
      };
      get('[data-source]').onclick=pick;
      function commit(clip){
        if(!valid())return;
        try{
          if(!clip||clip.link.kind==='local')localStorage.removeItem(key);
          else localStorage.setItem(key,JSON.stringify(clip));
          if(clip?.link.kind==='local')local.set(key,clip);
          else local.delete(key);
        }catch{get('[data-status]').textContent='Storage unavailable. Changes were not saved.';return}
        dialog.close();
        clear();
        if(clip&&videoOpen)closeMusicVideo(true);
        sync();
        toast(clip?'Canvas saved.':'Canvas removed.');
      }
      save.onclick=()=>commit({link:link.kind==='local'?link:{kind:'jellyfin',id:link.id,name:link.name},...range});
      if(saved)get('[data-remove]').onclick=()=>commit(null);
    }
    if(useVideo&&videoLink)edit(videoLink,musicVideo.currentTime||0,null);
    else edit(saved?.link||linkedVideo(),saved?.start||0,saved?.length);
  }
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
