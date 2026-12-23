'use strict';
let nowPlayingPrefs={warm:false,idle:false},idleTimer=null,playerPointerDown=false,playerOwnsFullscreen=false,playerFullscreenPending=false;
try{const saved=JSON.parse(localStorage.getItem('saga-now-playing-appearance')||'{}');nowPlayingPrefs={warm:saved.warm===true,idle:saved.idle===true}}catch{}
function saveNowPlayingPrefs(){try{localStorage.setItem('saga-now-playing-appearance',JSON.stringify(nowPlayingPrefs))}catch{toast('Appearance changed for this session; browser storage is unavailable.')}}
function applyNowPlayingPrefs(){player.classList.toggle('warm-theme',nowPlayingPrefs.warm);$('#warmTheme').setAttribute('aria-pressed',String(nowPlayingPrefs.warm));$('#idleControls').setAttribute('aria-pressed',String(nowPlayingPrefs.idle));wakePlayerControls()}
function canHidePlayerControls(){const focused=document.activeElement;return nowPlayingPrefs.idle&&player.classList.contains('expanded')&&!mediaForControls().paused&&!dialog.open&&!playerPointerDown&&!(focused&&player.contains(focused)&&focused.matches?.(':focus-visible'))}
function hidePlayerControls(){idleTimer=null;if(canHidePlayerControls())player.classList.add('controls-idle');else if(nowPlayingPrefs.idle&&player.classList.contains('expanded'))idleTimer=setTimeout(hidePlayerControls,3500)}
function wakePlayerControls(){clearTimeout(idleTimer);idleTimer=null;player.classList.remove('controls-idle');if(nowPlayingPrefs.idle&&player.classList.contains('expanded'))idleTimer=setTimeout(hidePlayerControls,3500)}
function nowPlayingAppearanceChanged(){wakePlayerControls();if(!player.classList.contains('expanded')&&playerOwnsFullscreen){playerOwnsFullscreen=false;if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>toast('Use your browser’s fullscreen shortcut to exit.'))}updatePlayerFullscreenButton()}
function updatePlayerFullscreenButton(){const b=$('#playerFullscreen');b.hidden=!document.documentElement?.requestFullscreen;b.textContent=document.fullscreenElement?'⤡ Windowed':'⤢ Full screen';b.setAttribute('aria-label',document.fullscreenElement?'Exit browser full screen':'Enter browser full screen')}
async function togglePlayerFullscreen(){
 if(playerFullscreenPending)return;wakePlayerControls();
 if(document.fullscreenElement){try{await document.exitFullscreen();playerOwnsFullscreen=false}catch{toast('Use your browser’s fullscreen shortcut to exit.')}updatePlayerFullscreenButton();return}
 if(!document.documentElement?.requestFullscreen)return;
 playerFullscreenPending=true;
 try{await document.documentElement.requestFullscreen();playerOwnsFullscreen=true;if(!player.classList.contains('expanded')){playerOwnsFullscreen=false;await document.exitFullscreen()}}catch{toast('Browser full screen is unavailable. Now Playing still fills this window.')}
 finally{playerFullscreenPending=false;updatePlayerFullscreenButton()}
}
function togglePlayerAppearance(key){
 nowPlayingPrefs[key]=!nowPlayingPrefs[key];
 saveNowPlayingPrefs();
 applyNowPlayingPrefs();
 return nowPlayingPrefs[key];
}
$('#warmTheme').onclick=()=>togglePlayerAppearance('warm');
$('#idleControls').onclick=()=>togglePlayerAppearance('idle');
$('#playerFullscreen').onclick=togglePlayerFullscreen;
for(const name of ['pointermove','keydown','focusin','wheel'])player.addEventListener(name,wakePlayerControls,{passive:true});
player.addEventListener('pointerdown',()=>{playerPointerDown=true;wakePlayerControls()},{passive:true});
for(const name of ['pointerup','pointercancel'])document.addEventListener(name,()=>{if(playerPointerDown){playerPointerDown=false;wakePlayerControls()}},{passive:true});
for(const media of [audio,$('#musicVideo')])for(const name of ['play','pause','ended','waiting'])media.addEventListener(name,wakePlayerControls);
dialog.addEventListener('close',wakePlayerControls);
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)playerOwnsFullscreen=false;updatePlayerFullscreenButton();wakePlayerControls()});
applyNowPlayingPrefs();updatePlayerFullscreenButton();
