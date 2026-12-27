'use strict';
// Remote control surface used by the tray icon and the mini player (via the desktop shell).
function sagaRemoteState(){
  const media=mediaForControls(),theme=typeof resolveSagaTheme==='function'?resolveSagaTheme(selectedSagaTheme):{bg:'#111513',panel:'#273025',accent:'#c0d8a1'};
  let artUrl='';
  if(current&&auth&&!current.demo){const id=current.AlbumId||current.Id;artUrl=endpoint('/Items/'+encodeURIComponent(id)+'/Images/Primary',{maxWidth:300,quality:90,api_key:auth.token})}
  return {hasTrack:!!current,title:current?.Name||'Nothing playing',artist:current?.Artists?.join(', ')||'Choose a song in Saga',album:current?.Album||'',
    playing:!!current&&!media.paused&&!media.ended,position:media.currentTime||0,duration:Number.isFinite(media.duration)?media.duration:0,
    volume:Math.round(audio.volume*100),shuffle,repeat,art:artUrl,sleep:typeof sleepLabel==='function'?sleepLabel():'',
    theme:{bg:theme.bg,panel:theme.panel,accent:theme.accent}};
}
function sagaRemote(command,value){
  switch(command){
    case 'toggle':$('#play').click();break;
    case 'next':$('#next').click();break;
    case 'prev':$('#prev').click();break;
    case 'volume':{const v=Math.max(0,Math.min(100,Number(value)||0));$('#volume').value=v;$('#volume').dispatchEvent(new Event('input'));break}
    case 'seek':{const m=mediaForControls(),f=Number(value);if(Number.isFinite(m.duration)&&f>=0&&f<=1)m.currentTime=m.duration*f;break}
    case 'sleep':if(typeof setSleepTimer==='function')Number(value)>0?setSleepTimer('minutes',Number(value)):setSleepTimer('off');break;
  }
  return sagaRemoteState();
}
window.sagaRemote=sagaRemote;window.sagaRemoteState=sagaRemoteState;
document.addEventListener('click',e=>{if(e.target.closest('#miniPlayerOpen'))window.pywebview?.api?.show_mini?.()});
if(document.querySelector('meta[name="saga-desktop"]')?.content!=='1'){const b=document.getElementById('miniPlayerOpen');if(b)b.hidden=true}

let mobilePair=null;
function desktopPair(){
 modal('<h2>Mobile remote</h2><p>Use trusted Wi-Fi only. Playback controls, titles and the code use local HTTP. In SAGA Mobile tap Remote.</p><p id="pairAddress"></p><button id="pairStart" class="primary"></button>');
 const button=$('#pairStart'),label=$('#pairAddress');
 const call=async body=>{
   const token=document.querySelector('meta[name="saga-token"]')?.content;
   const r=await fetch('/api/tv-remote',{method:'POST',headers:{'Content-Type':'application/json','X-Saga-Token':token},body:JSON.stringify(body)});
   const data=await r.json();if(!r.ok||data.error)throw Error(data.error||'Remote unavailable');return data;
 };
 function paint(){
   label.textContent=mobilePair?mobilePair.url+' · '+mobilePair.code:'Remote off';
   button.textContent=mobilePair?'Stop remote':'Enable for 2 hours';
 }
 async function stop(){
   const old=mobilePair;mobilePair=null;paint();
   if(old)await call({action:'stop',id:old.id}).catch(()=>{});
 }
 async function poll(pair){
   if(mobilePair!==pair)return;
   if(Date.now()>pair.end)return stop();
   try{
     const s=sagaRemoteState(),range=playbackRange(mediaForControls());
     const progress=Math.round(100*(s.position-range.start)/(range.end-range.start))||0;
     const {cmd}=await call({action:'poll',id:pair.id,state:{title:String(s.title).slice(0,160),artist:String(s.artist).slice(0,160),volume:s.volume,playing:s.playing,progress}});
     if(mobilePair!==pair)return;
     if(cmd){
       const [key,v]=cmd.split(':');
       if(key==='seek')mediaForControls().currentTime=range.start+(range.end-range.start)*Number(v)/100;
       else if(key==='shuffle'||key==='repeat')$('#'+key).click();
       else sagaRemote(key==='pause'?'toggle':key,v);
     }
     setTimeout(()=>poll(pair),450);
   }catch{if(mobilePair===pair){mobilePair=null;paint();toast('Mobile remote disconnected')}}
 }
 button.onclick=async()=>{
   if(mobilePair)return stop();
   button.disabled=true;
   try{mobilePair={...await call({action:'start',mode:'music'}),end:Date.now()+7200000};paint();poll(mobilePair)}
   catch(e){label.textContent=e.message}
   finally{button.disabled=false}
 };
 paint();
}
