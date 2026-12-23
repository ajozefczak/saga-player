'use strict';
// Loaded before styles so a remembered theme is applied before the first paint.
const sagaThemes=[
 {id:'forest',name:'Forest',description:'Saga’s original moss and sage',bg:'#111513',panel:'#273025',accent:'#c0d8a1'},
 {id:'ember',name:'Ember',description:'Warm copper and candlelight',bg:'#18130f',panel:'#443024',accent:'#e2bf9d'},
 {id:'frost',name:'Frost',description:'Cool blue and winter skies',bg:'#10151a',panel:'#263c4b',accent:'#a8c8e0'},
 {id:'amethyst',name:'Amethyst',description:'Violet dusk and soft lavender',bg:'#151019',panel:'#3b2b49',accent:'#c9b1de'},
 {id:'midnight',name:'Midnight',description:'Quiet navy and silver accents',bg:'#111317',panel:'#292e39',accent:'#bec5d3'}
];
let selectedSagaTheme='forest';
function resolveSagaTheme(id){return sagaThemes.find(t=>t.id===id)||sagaThemes[0]}
function applySagaTheme(id,persist=false){
 const theme=resolveSagaTheme(id);selectedSagaTheme=theme.id;document.documentElement.setAttribute('data-theme',theme.id);document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme.bg);
 let saved=true;if(persist){try{localStorage.setItem('saga-theme-v1',theme.id)}catch{saved=false}
  if(typeof nowPlayingPrefs!=='undefined'&&nowPlayingPrefs.warm){nowPlayingPrefs.warm=false;saveNowPlayingPrefs();applyNowPlayingPrefs()}
 }
 if(typeof refreshArtworkColorControls==='function')refreshArtworkColorControls();
 return saved;
}
try{applySagaTheme(localStorage.getItem('saga-theme-v1'))}catch{applySagaTheme('forest')}
function openThemeSettings(){
 modal(`<h2>Settings & themes</h2><p class="theme-intro">Choose the atmosphere of your library. Applies throughout Saga, including Now Playing.</p><div class="theme-grid" role="group" aria-label="Application theme">${sagaThemes.map(t=>`<button type="button" class="theme-option" data-theme-choice="${t.id}" aria-pressed="${selectedSagaTheme===t.id}" style="--preview-bg:${t.bg};--preview-panel:${t.panel};--preview-accent:${t.accent}"><div class="theme-preview" aria-hidden="true"><span></span><span></span></div><b>${t.name}<span class="theme-check" aria-hidden="true">${selectedSagaTheme===t.id?'✓':''}</span></b><small>${t.description}</small></button>`).join('')}</div><p id="themeStatus" role="status">${resolveSagaTheme(selectedSagaTheme).name} is active.</p><div class="artwork-settings"><button id="settingsArtworkColors" class="chip" aria-pressed="true">Artwork colors: on</button><p id="artworkColorStatus">Use cover colors in the player and side panel, with your theme as the fallback.</p></div><div class="artwork-settings smooth-settings"><button id="settingsSmoothPause" class="chip" aria-pressed="false">Smooth pause: off</button><label>Fade length<select id="settingsSmoothLength"><option value="250">Short</option><option value="500">Medium</option><option value="900">Long</option></select></label><p id="smoothPauseStatus">Fade out briefly when you pause and ease back in when you resume. Especially pleasant on headphones.</p></div><div class="theme-settings-footer"><button class="chip" data-live-config>Concert library</button>${window.pywebview?.api?.saga_update?'<button class="chip" id="sagaUpdates">Saga updates</button>':''}<button class="chip" data-playback-inspector>Playback inspector</button><button id="settingsEqualizer" class="chip">Equalizer</button><button id="themeConnection" class="chip">Jellyfin connection</button><button id="themeDone" class="primary">Done</button></div>`);
 const grid=document.querySelector('.theme-grid');grid.onclick=e=>{const button=e.target.closest('[data-theme-choice]');if(!button)return;const saved=applySagaTheme(button.dataset.themeChoice,true);grid.querySelectorAll('[data-theme-choice]').forEach(b=>{const active=b.dataset.themeChoice===selectedSagaTheme;b.setAttribute('aria-pressed',String(active));b.querySelector('.theme-check').textContent=active?'✓':''});document.querySelector('#themeStatus').textContent=resolveSagaTheme(selectedSagaTheme).name+(saved?' applied and saved.':' applied for this session. Browser storage is unavailable.')};
 document.querySelector('#themeConnection').onclick=connectDialog;document.querySelector('#themeDone').onclick=()=>dialog.close();if(typeof refreshArtworkColorControls==='function')refreshArtworkColorControls();if(typeof refreshSmoothPauseControls==='function')refreshSmoothPauseControls();
}
document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#themePicker').onclick=openThemeSettings});
