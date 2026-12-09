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
