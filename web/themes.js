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
// Stroke icons inherit the active theme and the current navigation state.
const sagaIcons={
  home:'M3 10 12 3l9 7v10H3z M9 20v-7h6v7',
  room:'M3 5h18v14H3z M15 9h3v5l-2 2 M13 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M9 12h.01',
  queue:'M3 5h18 M3 11h10 M3 17h8 M16 11l6 4-6 4z',
  albums:'M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1 M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 12h.01',
  genres:'M3 3h7v7H3z M17 2l5 5-5 5-5-5z M10 17a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M14 14h7v7h-7z',
  concerts:'M12 5a4.95 4.95 0 1 1 7 7 4.95 4.95 0 0 1-7-7z M11 9 2.5 19 5 21.5 15 13 M13 5l6 6 M6 16l2 2',
  videos:'M5 4h14q3 0 3 3v10q0 3-3 3H5q-3 0-3-3V7q0-3 3-3z M10 8l6 4-6 4z',
  artists:'M14 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M2 20a8 7 0 0 1 16 0 M17 4a4 4 0 0 1 0 7 M19 14q3 2 3 6',
  songs:'M8 17V6l12-3v12 M8 10l12-3 M8 17a3 2.6 0 1 1-6 0 3 2.6 0 1 1 6 0 M20 15a3 2.6 0 1 1-6 0 3 2.6 0 1 1 6 0',
  favorites:'M12 21 4 13C-2 6 7 0 12 7c5-7 14-1 8 6z',
  shelf:'M3 5h4v14H3z M11 3v16 M15 5l4-1 3 14-4 1z M2 22h20',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0 M16 16l5 5',
  mixes:'M2 11v2 M6 7v10 M10 3v18 M14 9v6 M18 5v14 M22 11v2',
  journal:'M6 3h14v18H6q-2 0-2-2V5q0-2 2-2 M4 19q0-2 2-2h14 M8 3v14 M11 8h6 M11 12h4',
  canvas:'M6 3h12q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2 M4 17l5-5 3 3 3-3 5 5 M15 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  care:'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9z M19 2v6 M16 5h6 M19 17v4 M17 19h4',
  import:'M12 3v12 M7 10l5 5 5-5 M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  settings:'M10 2h4l.5 2.5 2.5 1.4 2.4-.8 2 3.5-1.9 1.7v3.4l1.9 1.7-2 3.5-2.4-.8-2.5 1.4L14 22h-4l-.5-2.5L7 18.1l-2.4.8-2-3.5 1.9-1.7v-3.4L2.6 8.6l2-3.5 2.4.8 2.5-1.4z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  appearance:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 3v18 M12 9l4-4 M12 14l7-7 M12 19l9-9 M16 20l4-4',
  library:'M3 4h18v16H3z M9 4v16 M3 9h6',
  server:'M3 4h18v6H3z M3 14h18v6H3z M7 7h.1 M7 17h.1',
  updates:'M20 5v5h-5 M4 19v-5h5 M4 10a8 8 0 0 1 15.5-1 M20 14a8 8 0 0 1-15.5 1',
  add:'M5 12h14 M12 5v14',
  next:'M9 5l7 7-7 7'
};
function sagaIcon(key){
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${sagaIcons[key]}"/></svg>`;
}
const settingsSections=[
  ['appearance','Appearance','appearance'],
  ['playback','Playback','mixes'],
  ['library','Layout','library'],
  ['server','Jellyfin','server'],
  ['updates','Updates','updates']
];
function openSettings(section='appearance'){
  modal(`<div id="preferences">
    <div class="pref-nav"><h2>Settings</h2>
      <div role="group" aria-label="Settings categories">${settingsSections.map(([id,name,icon])=>
        `<button data-section="${id}" aria-controls="prefPanel">${sagaIcon(icon)}${name}</button>`).join('')}</div>
    </div>
    <div class="pref-body">
      <h3 id="prefTitle"></h3>
      <section id="prefPanel" aria-labelledby="prefTitle"></section>
    </div>
  </div>`);
  const root=$('#preferences'),panel=$('#prefPanel');
  const row=(title,desc,control)=>`<div class="pref-row"><div><b>${title}</b><p>${desc}</p></div>${control}</div>`;
  const link=(title,desc,attrs)=>`<button class="pref-row" ${attrs}><span><b>${title}</b><small>${desc}</small></span>${sagaIcon('next')}</button>`;
  const toggle=(id,title,active=false)=>`<button id="${id}" aria-label="${title}" class="pref-switch" aria-pressed="${active}"></button>`;
  function show(id){
    const selected=root.querySelector('[data-section="'+id+'"]');
    root.querySelectorAll('[data-section]').forEach(b=>b.setAttribute('aria-current',String(b===selected)));
    $('#prefTitle').textContent=selected.textContent;
    panel.scrollTop=0;
    if(id==='appearance'){
      panel.innerHTML=`<h4>Color theme</h4>
        <div class="theme-grid" role="group" aria-label="Color theme">${sagaThemes.map(t=>
          `<button class="theme-option" data-theme-choice="${t.id}" aria-pressed="${selectedSagaTheme===t.id}" title="${t.description}" style="--preview-bg:${t.bg};--preview-panel:${t.panel};--preview-accent:${t.accent}">
            <div class="theme-preview" aria-hidden="true"><span></span><span></span></div>
            <b>${t.name}<span class="theme-check" aria-hidden="true">✓</span></b></button>`).join('')}</div>
        <p id="themeStatus" role="status">${resolveSagaTheme(selectedSagaTheme).description}</p>
        ${row('Artwork colors','Use cover colors on album pages, the player and the side panel.',toggle('settingsArtworkColors','Artwork colors'))}
        ${row('Warm Now Playing','Use warmer tones in the expanded player. Choosing a theme resets this option.',toggle('prefWarm','Warm Now Playing',nowPlayingPrefs.warm))}`;
      refreshArtworkColorControls();
      $('#prefWarm').onclick=()=>{
        $('#prefWarm').setAttribute('aria-pressed',String(togglePlayerAppearance('warm')));
      };
      panel.querySelector('.theme-grid').onclick=e=>{
        const choice=e.target.closest('[data-theme-choice]');if(!choice)return;
        const saved=applySagaTheme(choice.dataset.themeChoice,true);
        panel.querySelectorAll('[data-theme-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b===choice)));
        $('#prefWarm').setAttribute('aria-pressed',String(nowPlayingPrefs.warm));
        $('#themeStatus').textContent=resolveSagaTheme(selectedSagaTheme).name+(saved?' saved.':' applied for this session only.');
      };
    }
    if(id==='playback'){
      panel.innerHTML=`<h4>Audio</h4>
        ${row('Smooth pause','<span id="smoothPauseStatus">Fade out on pause and ease back in on resume.</span>',toggle('settingsSmoothPause','Smooth pause'))}
        ${row('Fade length','Time to fade out when pausing.','<select id="settingsSmoothLength" aria-label="Fade length"><option value="250">250 ms</option><option value="500">500 ms</option><option value="900">900 ms</option></select>')}
        ${link('Equalizer',eqPrefs.enabled?'On · '+esc(eqPresetName()):'Off · Adjust bands and presets','id="settingsEqualizer"')}
        <h4>Now Playing</h4>
        ${row('Hide idle controls','Hide controls during playback in the expanded player.',toggle('prefIdle','Hide idle controls',nowPlayingPrefs.idle))}
        ${link('Playback inspector','Format, bitrate, sample rate and transcoding.','data-playback-inspector')}`;
      refreshSmoothPauseControls();
      $('#prefIdle').onclick=()=>{
        $('#prefIdle').setAttribute('aria-pressed',String(togglePlayerAppearance('idle')));
      };
    }
    if(id==='library'){
      panel.innerHTML=`<h4>Your library</h4>
        ${link('Customize Sanctuary','Choose and reorder sections on the home page.','id="prefSanctuary"')}
        <h4>Left sidebar</h4>
        ${row('Icons only','Keep playlist covers and hide labels.',toggle('prefCompact','Icons only'))}
        ${row('Sidebar width','Drag the sidebar edge or choose a width here.','<div class="pref-width"><output for="prefWidth"></output><input type="range" min="160" id="prefWidth" aria-label="Sidebar width"></div>')}
        <button id="prefDefault" class="chip">Restore default width</button>`;
      $('#prefSanctuary').onclick=customizeSanctuary;
      const compact=$('#prefCompact'),width=$('#prefWidth');
      const sync=()=>{
        const collapsed=document.body.classList.contains('sidebar-compact');
        compact.setAttribute('aria-pressed',String(collapsed));
        compact.disabled=sidebarLimit()<160;
        width.max=Math.max(160,sidebarLimit());
        width.value=sidebarExpanded;
        width.disabled=collapsed;
        panel.querySelector('output').textContent=collapsed?'Icons only':width.value+' px';
      };
      compact.onclick=()=>{toggleSidebar();sync()};
      width.oninput=()=>{applySidebarWidth(+width.value,true);sync()};
      $('#prefDefault').onclick=()=>{applySidebarWidth(window.innerWidth<=700?72:226,true);sync()};
      sync();
    }
    if(id==='server'){
      panel.innerHTML=`<h4>Music server</h4>
        ${link('Jellyfin connection',auth?'Connected · '+esc(auth.name||'Jellyfin'):'Connect to your server.','id="themeConnection"')}
        ${link('Concert library',auth?'Choose the video library used by Saga Live.':'Connect to Jellyfin to select a library.','data-live-config')}
        ${link('Refresh concerts','Reload recordings from the selected concert library.','data-refresh="concerts"')}
        ${link('Refresh music videos','Reload music videos and update Saga TV channels.','data-refresh="videos"')}
        ${link('Mobile remote','Pair SAGA Mobile on trusted Wi-Fi.','id="mobilePair"')}
        <p id="refreshStatus" role="status"></p>`;
      $('#themeConnection').onclick=connectDialog;
      $('#mobilePair').onclick=desktopPair;
      const buttons=panel.querySelectorAll('[data-refresh]'),status=$('#refreshStatus');
      for(const button of buttons)button.onclick=async()=>{
        if(needConnection())return;
        const session=auth,concerts=button.dataset.refresh==='concerts';
        buttons.forEach(b=>b.disabled=true);
        status.textContent=concerts?'Refreshing concerts…':'Refreshing music videos…';
        try{
          const count=await (concerts?SagaLive.refresh():Saga26.refreshTV());
          if(session===auth)status.textContent=(concerts?'Concerts: ':'Music videos: ')+count;
        }catch(e){if(session===auth)status.textContent=e.message}
        finally{buttons.forEach(b=>b.disabled=false)}
      };
    }
    if(id==='updates'){
      panel.innerHTML=`<h4>Saga for Windows</h4>
        ${window.pywebview?.api?.saga_update?
          '<div class="pref-row"><div><b>Saga updates</b><p id="updateStatus" role="status">Windows · main branch</p></div><button id="updateCheck" class="chip">Check for updates</button></div>':
          '<p>Open the Windows app to check for updates and install them here.</p>'}
        <p>Windows builds come from public GitHub releases. No GitHub sign-in is required.</p>`;
    }
  }
  root.querySelectorAll('[data-section]').forEach(b=>b.onclick=()=>show(b.dataset.section));
  show(section);
  root.querySelector('[aria-current=true]').focus();
}
document.addEventListener('DOMContentLoaded',()=>{
  document.querySelectorAll('#sidebar nav [data-view]').forEach(b=>{
    b.querySelector('.nav-icon').innerHTML=sagaIcon(b.dataset.view);
  });
  document.querySelector('#create').innerHTML=sagaIcon('add');
  document.querySelector('#settings').insertAdjacentHTML('afterbegin',sagaIcon('settings'));
  const shortcut=document.querySelector('#themePicker');
  shortcut.innerHTML=sagaIcon('settings');
  shortcut.onclick=()=>openSettings();
});
