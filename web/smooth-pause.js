'use strict';
// Smooth pause and resume: an optional short fade-out before pausing and a gentle fade-in after resuming.
const smoothPrefs={enabled:false,ms:250};
try{const saved=JSON.parse(localStorage.getItem('saga-smooth-pause-v1')||'null');if(saved){smoothPrefs.enabled=!!saved.enabled;smoothPrefs.ms=[250,500,900].includes(saved.ms)?saved.ms:250}}catch{}
let smoothFade=null; // {media,song,level,direction,timer,done}
function saveSmoothPrefs(){try{localStorage.setItem('saga-smooth-pause-v1',JSON.stringify(smoothPrefs));return true}catch{return false}}
function smoothSetVolume(media,v){media.volume=Math.max(0,Math.min(1,v));if(media===audio&&typeof musicVideo!=='undefined'&&musicVideo.muted)musicVideo.volume=media.volume}
// Ends a running fade. Returns the volume the listener chose, so it can be restored.
function stopSmoothFade(restore=false){
 const fade=smoothFade;if(!fade)return null;smoothFade=null;clearInterval(fade.timer);
 if(restore)smoothSetVolume(fade.media,fade.level);fade.done(false);return fade.level;
}
function smoothRamp(media,to,ms,direction,level){
 return new Promise(done=>{
  const from=media.volume,start=performance.now(),song=current;
  const fade={media,song,level,direction,timer:0,done};smoothFade=fade;
  const step=()=>{
   if(smoothFade!==fade)return;
   // The track or the playing element changed underneath us: give the listener their volume back.
   if(current!==song||mediaForControls()!==media){smoothFade=null;clearInterval(fade.timer);smoothSetVolume(media,level);if(mediaForControls()!==media)smoothSetVolume(mediaForControls(),level);done(false);return}
   const t=Math.min(1,(performance.now()-start)/ms),eased=t*t*(3-2*t);
   smoothSetVolume(media,from+(to-from)*eased);
   if(t>=1){smoothFade=null;clearInterval(fade.timer);done(true)}
  };
  fade.timer=setInterval(step,16);step();
 });
}
function smoothFadingOut(){return smoothFade?.direction==='out'}
async function smoothPause(){
 const media=mediaForControls();
 if(media.paused)return;
 const level=stopSmoothFade()??media.volume;
 if(!smoothPrefs.enabled||level<=0){smoothSetVolume(media,level);media.pause();return}
 const finished=await smoothRamp(media,0,smoothPrefs.ms,'out',level);
 if(!finished)return;
 media.pause();smoothSetVolume(media,level);
}
async function smoothResume(){
 const media=mediaForControls(),level=stopSmoothFade()??media.volume;
 if(!smoothPrefs.enabled||level<=0){smoothSetVolume(media,level);if(media.paused)await playSource(playbackAttempt);return}
 if(media.paused){
  smoothSetVolume(media,0);
  await playSource(playbackAttempt);
  if(media.paused||mediaForControls()!==media){smoothSetVolume(media,level);return}
 }
 await smoothRamp(media,level,Math.round(smoothPrefs.ms*1.6),'in',level);
}
function smoothToggle(){
 const media=mediaForControls();
 if(smoothFadingOut()||media.paused)return smoothResume();
 return smoothPause();
}
// Moving the volume slider during a fade wins: a fade-out finishes at once, a fade-in stops where the slider is.
$('#volume').addEventListener('input',()=>{
 const fade=smoothFade;if(!fade)return;smoothFade=null;clearInterval(fade.timer);fade.done(false);
 smoothSetVolume(fade.media,$('#volume').value/100);
 if(fade.direction==='out')fade.media.pause();
});
function refreshSmoothPauseControls(){
 const button=$('#settingsSmoothPause'),length=$('#settingsSmoothLength');if(!button)return;
 button.setAttribute('aria-pressed',String(smoothPrefs.enabled));button.textContent='Smooth pause: '+(smoothPrefs.enabled?'on':'off');
 if(length){length.value=String(smoothPrefs.ms);length.disabled=!smoothPrefs.enabled}
}
document.addEventListener('click',e=>{
 if(!e.target.closest('#settingsSmoothPause'))return;
 smoothPrefs.enabled=!smoothPrefs.enabled;if(!smoothPrefs.enabled)stopSmoothFade(true);
 const saved=saveSmoothPrefs();refreshSmoothPauseControls();
 const status=$('#smoothPauseStatus');if(status)status.textContent=(smoothPrefs.enabled?'Pause and resume now fade smoothly.':'Pause and resume are instant again.')+(saved?'':' Browser storage is unavailable, so this applies to this session only.');
});
document.addEventListener('change',e=>{if(e.target.id!=='settingsSmoothLength')return;smoothPrefs.ms=Number(e.target.value)||250;saveSmoothPrefs()});
