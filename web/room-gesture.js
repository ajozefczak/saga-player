'use strict';
// A real pointer gesture, shared by mouse, pen and touch. Playback only changes on a valid drop.
let roomVinylGesture=null,roomVinylSuppressClick=0,roomVinylSettling=false;
function roomVinylTarget(x,y){
 const deck=document.querySelector('.lr-turntable');
 if(!deck)return null;
 const r=deck.getBoundingClientRect();
 return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom?deck:null;
}
function roomVinylCleanup(g){
 g.ghost.remove();g.source.classList.remove('vinyl-lifted');
 document.body.classList.remove('vinyl-in-hand');
 document.querySelector('.vinyl-drop-ready')?.classList.remove('vinyl-drop-ready');
}
async function finishRoomVinyl(commit=false){
 const g=roomVinylGesture;if(!g)return;roomVinylGesture=null;roomVinylSettling=true;
 roomVinylSuppressClick=Date.now()+500;
 try{g.source.releasePointerCapture(g.pointer)}catch{}
 const valid=commit&&view==='room'&&auth===g.session&&listeningRoom===g.state&&g.state.selected===g.id&&!g.state.busy;
 const target=valid?document.querySelector('.lr-platter'):g.source;
 const rect=target?.isConnected?target.getBoundingClientRect():g.origin;
 document.querySelector('.vinyl-drop-ready')?.classList.remove('vinyl-drop-ready');
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const a=g.ghost.animate([{left:g.ghost.style.left,top:g.ghost.style.top,width:g.ghost.style.width,height:g.ghost.style.height,opacity:1},{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',opacity:valid?1:.4}],{duration:valid?220:280,easing:'ease-out',fill:'forwards'});
  try{await a.finished}catch{}
 }
 roomVinylCleanup(g);roomVinylSettling=false;
 if(valid&&view==='room'&&auth===g.session&&listeningRoom===g.state&&g.state.selected===g.id&&playbackAttempt===g.attempt)roomPlaceAlbum(g.id,'play');
}
document.addEventListener('pointerdown',e=>{
 const source=e.target.closest('[data-room-vinyl]');
 if(!source||view!=='room'||e.button!==0||roomVinylGesture||roomVinylSettling||roomContext().busy)return;
 e.preventDefault();e.stopPropagation();
 const origin=source.getBoundingClientRect(),ghost=source.cloneNode(true);
 ghost.removeAttribute('data-room-vinyl');ghost.removeAttribute('aria-label');ghost.tabIndex=-1;ghost.setAttribute('aria-hidden','true');ghost.className='lr-disc lr-held-vinyl';
 Object.assign(ghost.style,{left:origin.left+'px',top:origin.top+'px',width:origin.width+'px',height:origin.height+'px'});
 document.body.appendChild(ghost);source.classList.add('vinyl-lifted');document.body.classList.add('vinyl-in-hand');
 roomVinylGesture={source,ghost,origin,id:source.dataset.roomVinyl,session:auth,state:roomContext(),attempt:playbackAttempt,pointer:e.pointerId,x:e.clientX,y:e.clientY};
 source.setPointerCapture(e.pointerId);
},true);
document.addEventListener('pointermove',e=>{
 const g=roomVinylGesture;if(!g||g.pointer!==e.pointerId)return;
 if(view!=='room'||auth!==g.session||!g.source.isConnected){finishRoomVinyl();return}
 e.preventDefault();
 g.ghost.style.left=g.origin.left+e.clientX-g.x+'px';g.ghost.style.top=g.origin.top+e.clientY-g.y+'px';
 const deck=document.querySelector('.lr-turntable');deck?.classList.toggle('vinyl-drop-ready',!!roomVinylTarget(e.clientX,e.clientY));
},{passive:false});
document.addEventListener('pointerup',e=>{if(roomVinylGesture?.pointer===e.pointerId){e.preventDefault();finishRoomVinyl(!!roomVinylTarget(e.clientX,e.clientY))}},true);
document.addEventListener('pointercancel',e=>{if(roomVinylGesture?.pointer===e.pointerId)finishRoomVinyl()});
document.addEventListener('lostpointercapture',e=>{if(roomVinylGesture?.pointer===e.pointerId)finishRoomVinyl()});
window.addEventListener('blur',()=>finishRoomVinyl());
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&roomVinylGesture){e.preventDefault();finishRoomVinyl()}},true);
document.addEventListener('click',e=>{
 if(Date.now()<roomVinylSuppressClick){e.preventDefault();e.stopImmediatePropagation();return}
 const b=e.target.closest('[data-room-pull],[data-room-vinyl]');if(!b||view!=='room')return;
 e.preventDefault();e.stopImmediatePropagation();
 const sleeve=document.querySelector('.lr-sleeve-art');if(!sleeve)return;
 const pulled=sleeve.classList.toggle('vinyl-pulled');
 const state=roomContext();state.message=pulled?'Record out. Drag it onto the platter, or choose Place on turntable.':'Record returned to its sleeve.';updateRoomStatus();
},true);
