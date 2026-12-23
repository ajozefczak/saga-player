'use strict';
// Capture routes at render time, not clicks: this also covers keyboard navigation.
(()=>{
  const back=$('#sagaBack'),next=$('#sagaForward'),main=$('#main');
  let session=auth,entries=[],at=-1,restoring=false;
  function update(){
    back.disabled=at<=0;next.disabled=at>=entries.length-1;
  }
  function capture(){
    if(session!==auth){session=auth;entries=[];at=-1}
    const query=$('#search').value;
    if(view==='artist'&&!artistPage&&!query)return;
    const item=view==='album'?albumPage:view==='artist'?artistPage:view==='person'?creditPage:view==='playlist'?activePlaylist:null;
    const id=view==='concerts'?SagaLive.route:view==='genres'?Saga26.genre:item?.item?.Id||item?.item?.Name||item?.Id||item?.id||item?.name;
    const key=query.trim()?'query':JSON.stringify([view,id]);
    const old=entries[at];
    const page={key,view,item,query,genre:id,filters:{...searchFilters},limits:{...searchLimits},signature:searchSignature,
      playlist:view==='playlist'?render.playlistItems:null,mix:selectedMix,month:journalMonth,shelf:shelfFilter};
    if(old?.key===key){Object.assign(old,page);return}
    if(restoring)return;
    if(old){old.y=window.scrollY;old.top=main.scrollTop}
    entries.splice(++at,Infinity,page);
    if(entries.length>60){entries.shift();at--}
    update();
  }
  async function go(delta){
    const target=entries[at+delta];if(!target||auth!==session)return;
    clearTimeout(render.searchTimer);
    const old=entries[at];old.y=window.scrollY;old.top=main.scrollTop;
    at+=delta;update();
    ++artistRequest;++creditRequest;++albumRequest;++playlistRequest;
    const p=target.item;
    view=target.view;if(view==='concerts')SagaLive.route=target.genre;if(view==='genres')Saga26.genre=target.genre;$('#search').value=target.query;
    searchFilters={...target.filters};searchLimits={...target.limits};searchSignature=target.signature;
    selectedMix=target.mix;journalMonth=target.month;shelfFilter=target.shelf;
    if(view==='album'){albumPage=p;render.album=p?.item}
    if(view==='artist')artistPage=p;
    if(view==='person')creditPage=p;
    if(view==='playlist'){activePlaylist=p;render.playlistItems=target.playlist}
    restoring=true;
    try{render()}finally{restoring=false}
    if(!target.query&&p?.loading){
      if(view==='album')await openAlbum(p.item.Id);
      else if(view==='person')await openCredit(p);
    }
    if(entries[at]===target){window.scrollTo(0,target.y||0);main.scrollTop=target.top||0}
  }
  back.onclick=()=>go(-1);next.onclick=()=>go(1);
  document.addEventListener('keydown',e=>{
    if(dialog.open||player.classList.contains('expanded')||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();go(e.key==='ArrowLeft'?-1:1)}
  });
  render.capture=capture;capture();
})();
