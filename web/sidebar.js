'use strict';
const sidebarResize=document.querySelector('#sidebarResize');
let sidebarPreferred=window.innerWidth<=700?72:226,sidebarExpanded=226,sidebarPointer=null;
try{const saved=Number(localStorage.getItem('saga-sidebar-width'));if(saved>=72&&saved<=420)sidebarPreferred=saved}catch{}
function sidebarLimit(viewport=window.innerWidth){return Math.max(72,Math.min(420,viewport-320))}
function sidebarSize(value,viewport=window.innerWidth){const size=Math.max(72,Math.min(sidebarLimit(viewport),Number(value)||226));return size<160?72:Math.round(size)}
function applySidebarWidth(value,persist=false){
 const width=sidebarSize(value);document.body.style.setProperty('--sidebar-width',width+'px');document.body.classList.toggle('sidebar-compact',width===72);
 sidebarResize.setAttribute('aria-valuemax',String(sidebarLimit()));sidebarResize.setAttribute('aria-valuenow',String(width));sidebarResize.setAttribute('aria-valuetext',width===72?'Collapsed, icons and playlist covers only':width+' pixels');
 if(width>72)sidebarExpanded=width;
 if(persist){sidebarPreferred=width;try{localStorage.setItem('saga-sidebar-width',String(width))}catch{}}
 if(typeof applyNowPanelLayout==='function')applyNowPanelLayout();
 return width;
}
function toggleSidebar(){applySidebarWidth(document.body.classList.contains('sidebar-compact')?sidebarExpanded:72,true)}
sidebarResize.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();sidebarPointer=e.pointerId;sidebarResize.setPointerCapture(e.pointerId);document.body.classList.add('sidebar-resizing')});
sidebarResize.addEventListener('pointermove',e=>{if(e.pointerId===sidebarPointer)applySidebarWidth(e.clientX)});
function finishSidebarResize(e){if(e.pointerId!==sidebarPointer)return;sidebarPointer=null;document.body.classList.remove('sidebar-resizing');applySidebarWidth(Number(sidebarResize.getAttribute('aria-valuenow')),true);if(sidebarResize.hasPointerCapture(e.pointerId))sidebarResize.releasePointerCapture(e.pointerId)}
sidebarResize.addEventListener('pointerup',finishSidebarResize);sidebarResize.addEventListener('pointercancel',finishSidebarResize);sidebarResize.addEventListener('lostpointercapture',finishSidebarResize);
sidebarResize.addEventListener('dblclick',toggleSidebar);
sidebarResize.addEventListener('keydown',e=>{const width=Number(sidebarResize.getAttribute('aria-valuenow'));let next;if(e.key==='ArrowLeft')next=width-20;else if(e.key==='ArrowRight')next=width===72?160:width+20;else if(e.key==='Home')next=72;else if(e.key==='End')next=sidebarLimit();else if(e.key==='Enter'){e.preventDefault();toggleSidebar();return}else return;e.preventDefault();applySidebarWidth(next,true)});
window.addEventListener('resize',()=>applySidebarWidth(sidebarPreferred));
// If artwork is missing on the server, keep the rune tile usable.
document.addEventListener('error',e=>{if(e.target.matches?.('#playlists .art img'))e.target.hidden=true},true);
applySidebarWidth(sidebarPreferred);
