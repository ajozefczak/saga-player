'use strict';
// Optional sleep timer: pause after N minutes or at the end of the current track, fading out gently.
const sleepTimer={mode:'off',endsAt:0,track:null,tick:0,fading:false,baseVolume:null};
const SLEEP_FADE=20; // seconds of fade before pausing

function sleepRemaining(){
  if(sleepTimer.mode==='minutes')return Math.max(0,(sleepTimer.endsAt-Date.now())/1000);
  if(sleepTimer.mode==='track'){const m=mediaForControls();return Number.isFinite(m.duration)?Math.max(0,m.duration-m.currentTime):0}
  return 0;
}
function sleepLabel(){
  if(sleepTimer.mode==='off')return '';
  if(sleepTimer.mode==='track')return 'end of track';
  const s=Math.ceil(sleepRemaining());return s>=3600?`${Math.floor(s/3600)}:${String(Math.floor(s%3600/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`:time(s);
}
function setSleepTimer(mode,minutes=0){
  restoreSleepVolume();clearInterval(sleepTimer.tick);
  Object.assign(sleepTimer,{mode,endsAt:mode==='minutes'?Date.now()+minutes*60000:0,track:mode==='track'?current:null,tick:0,fading:false});
  if(mode!=='off')sleepTimer.tick=setInterval(sleepStep,500);
  updateSleepUi();
  toast(mode==='off'?'Sleep timer off.':mode==='track'?'Saga will pause after this track.':`Saga will pause in ${minutes} minutes.`);
}
function restoreSleepVolume(){if(sleepTimer.baseVolume!==null){const v=sleepTimer.baseVolume;sleepTimer.baseVolume=null;audio.volume=v;if(typeof musicVideo!=='undefined')musicVideo.volume=v}}
function sleepStep(){
  if(sleepTimer.mode==='off')return;
  const media=mediaForControls(),left=sleepRemaining();
  if(sleepTimer.mode==='track'&&sleepTimer.track&&current!==sleepTimer.track){finishSleep();return}
  const fadeWindow=sleepTimer.mode==='track'?Math.min(SLEEP_FADE/2,(media.duration||0)/4):SLEEP_FADE;
  if(!media.paused&&left<=fadeWindow&&left>0){
    if(sleepTimer.baseVolume===null)sleepTimer.baseVolume=audio.volume;
    const v=sleepTimer.baseVolume*Math.max(0,left/fadeWindow);audio.volume=v;if(typeof musicVideo!=='undefined')musicVideo.volume=v;
  }
  if(left<=(sleepTimer.mode==='track'?.6:0))finishSleep();
  updateSleepUi();
}
function finishSleep(){
  clearInterval(sleepTimer.tick);mediaForControls().pause();
  setTimeout(restoreSleepVolume,300);
  Object.assign(sleepTimer,{mode:'off',endsAt:0,track:null,tick:0});updateSleepUi();toast('Sleep timer: playback paused. Good night.');
}
function updateSleepUi(){
  const active=sleepTimer.mode!=='off',label=sleepLabel();
  for(const b of document.querySelectorAll('#sleepTimer,#playerSleep')){b.classList.toggle('on',active);b.setAttribute('aria-pressed',String(active));b.title=active?`Sleep timer: ${label}`:'Sleep timer'}
  const left=$('#sleepTimerLeft');if(left)left.textContent=active?(sleepTimer.mode==='track'?'⏹':label):'';
  const ps=$('#playerSleep');if(ps)ps.textContent=active?`☾ Sleep · ${label}`:'☾ Sleep timer';
  const status=$('#sleepStatus');if(status)status.textContent=active?`Pausing ${sleepTimer.mode==='track'?'at the end of this track':'in '+label}.`:'The sleep timer is off.';
}
function openSleepTimer(){
  const presets=[15,30,45,60,90];
  modal(`<h2>Sleep timer</h2><p>Saga fades out and pauses. Playback position and queue stay as they are.</p><div class="sleep-grid">${presets.map(m=>`<button class="chip" data-sleep-min="${m}">${m} min</button>`).join('')}<button class="chip" data-sleep-track ${current?'':'disabled'}>End of this track</button></div><form id="sleepCustom" class="sleep-custom"><label for="sleepMinutes">Custom (minutes)</label><input id="sleepMinutes" type="number" min="1" max="600" step="1" placeholder="e.g. 20"><button class="chip">Set</button></form><p id="sleepStatus" role="status"></p><div class="row"><button class="chip" id="sleepOff" ${sleepTimer.mode==='off'?'disabled':''}>Turn off</button></div>`);
  updateSleepUi();
  dialog.querySelectorAll('[data-sleep-min]').forEach(b=>b.onclick=()=>{setSleepTimer('minutes',+b.dataset.sleepMin);dialog.close()});
  dialog.querySelector('[data-sleep-track]').onclick=()=>{setSleepTimer('track');dialog.close()};
  $('#sleepCustom').onsubmit=e=>{e.preventDefault();const m=Math.round(+$('#sleepMinutes').value);if(m>=1&&m<=600){setSleepTimer('minutes',m);dialog.close()}else toast('Choose between 1 and 600 minutes.')};
  $('#sleepOff').onclick=()=>{setSleepTimer('off');dialog.close()};
}
document.addEventListener('click',e=>{if(e.target.closest('#sleepTimer,#playerSleep'))openSleepTimer()});
// Manual volume changes during a fade become the new volume to restore.
$('#volume').addEventListener('input',()=>{if(sleepTimer.baseVolume!==null)sleepTimer.baseVolume=audio.volume});
updateSleepUi();
