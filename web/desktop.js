'use strict';
// Desktop shell integration: keeps the native window frame (title bar + border) in step with the theme.
(function(){
  const bridge=()=>window.pywebview&&window.pywebview.api;
  const channel=hex=>parseInt(hex,16);
  const mix=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(channel(a.slice(i,i+2))*(1-t)+channel(b.slice(i,i+2))*t).toString(16).padStart(2,'0')).join('');
  function syncFrame(){
    const api=bridge();if(!api||!api.set_frame_theme||typeof resolveSagaTheme!=='function')return;
    const theme=resolveSagaTheme(selectedSagaTheme);
    api.set_frame_theme(theme.bg,mix(theme.bg,theme.accent,.45),mix(theme.bg,theme.accent,.9)).catch(()=>{});
  }
  if(typeof applySagaTheme==='function'){
    const original=applySagaTheme;
    window.applySagaTheme=function(){const saved=original.apply(this,arguments);syncFrame();return saved};
  }
  window.addEventListener('pywebviewready',syncFrame);
  // The bridge can appear before or after this script runs: poll briefly instead of relying on the event alone.
  let tries=0;const wait=setInterval(()=>{if(bridge()&&bridge().set_frame_theme){clearInterval(wait);syncFrame()}else if(++tries>50)clearInterval(wait)},200);
  syncFrame();
  if(document.querySelector('meta[name="saga-desktop"]')?.content==='1')document.documentElement.classList.add('desktop-app');
})();
