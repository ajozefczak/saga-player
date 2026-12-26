'use strict';
const artworkColors={enabled:true,request:0,controller:null,session:null,cache:new Map(),rgb:null,status:'Waiting for artwork.'};
try{artworkColors.enabled=localStorage.getItem('saga-artwork-colors-v1')!=='off'}catch{}
function artworkCandidates(item){
 if(!item||item.demo)return [];
 const candidates=[];
 if(item.ImageTags?.Primary&&item.Id)candidates.push({id:item.Id,tag:item.ImageTags.Primary});
 if(item.AlbumId&&item.AlbumId!==candidates[0]?.id)candidates.push({id:item.AlbumId,tag:item.AlbumPrimaryImageTag});
 return candidates;
}
function artworkImageUrl(candidate,session,width=64){return session.server+'/Items/'+encodeURIComponent(candidate.id)+'/Images/Primary?'+new URLSearchParams({maxWidth:width,quality:85,...(candidate.tag?{tag:candidate.tag}:{})})}
function colorFromPixels(pixels){
 const buckets=new Map();
 for(let i=0;i+3<pixels.length;i+=4){
  const r=pixels[i],g=pixels[i+1],b=pixels[i+2],high=Math.max(r,g,b),low=Math.min(r,g,b);
  if(pixels[i+3]<180||high<35||low>225)continue;
  const key=(r>>5)+','+(g>>5)+','+(b>>5),weight=1+(high-low)/128;
  const bucket=buckets.get(key)||{weight:0,count:0,r:0,g:0,b:0};bucket.weight+=weight;bucket.count++;bucket.r+=r;bucket.g+=g;bucket.b+=b;buckets.set(key,bucket);
 }
 const best=[...buckets.values()].sort((a,b)=>b.weight-a.weight)[0];
 return best?[best.r,best.g,best.b].map(v=>Math.round(v/best.count)):null;
}
async function sampleArtwork(blob){
 let bitmap,url;
 try{
  if(typeof createImageBitmap==='function')bitmap=await createImageBitmap(blob);
  else{url=URL.createObjectURL(blob);bitmap=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Image could not be decoded'));img.src=url})}
  const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
  const context=canvas.getContext('2d',{willReadFrequently:true});if(!context)return null;
  context.drawImage(bitmap,0,0,32,32);return colorFromPixels(context.getImageData(0,0,32,32).data);
 }finally{bitmap?.close?.();if(url)URL.revokeObjectURL(url)}
}
function applyArtworkPalette(rgb){
 artworkColors.rgb=rgb;
 for(const element of [player,$('#nowPlayingPanel')]){if(!element)continue;element.classList.toggle('artwork-tinted',artworkColors.enabled&&!!rgb);if(rgb)element.style.setProperty('--cover-rgb',rgb.join(', '));else element.style.removeProperty('--cover-rgb')}
 refreshArtworkColorControls();
}
function refreshArtworkColorControls(){
 for(const id of ['#artworkColorsToggle','#settingsArtworkColors']){const button=$(id);if(button){button.setAttribute('aria-pressed',String(artworkColors.enabled));button.textContent='Artwork colors: '+(artworkColors.enabled?'on':'off')}}
 const status=$('#artworkColorStatus');if(status)status.textContent=artworkColors.enabled?artworkColors.status:'Using your selected theme.';
}
async function readCoverColor(candidate,session,signal){
 if(artworkColors.session!==session){artworkColors.cache.clear();artworkColors.session=session}
 const key=candidate.id+':'+(candidate.tag||''),cache=artworkColors.cache;
 if(cache.has(key))return cache.get(key);
 try{
  const response=await fetch(artworkImageUrl(candidate,session),{headers:collectionHeaders(session),signal});
  if(!response.ok)return null;
  const rgb=await sampleArtwork(await response.blob());
  if(!rgb||signal.aborted||session!==auth)return null;
  cache.set(key,rgb);
  if(cache.size>40)cache.delete(cache.keys().next().value);
  return rgb;
 }catch{return null}
}
let albumTint=null;
async function updateAlbumColors(){
 const main=$('#main'),session=auth;
 const item=view==='album'&&!$('#search').value.trim()?albumPage?.item:null;
 const cover=artworkColors.enabled&&session&&artworkCandidates(item)[0];
 const key=cover&&cover.id+':'+(cover.tag||'');
 if(cover&&albumTint?.session===session&&albumTint.key===key)return;
 albumTint?.controller.abort();
 albumTint=null;
 main.classList.remove('album-tinted');
 main.style.removeProperty('--album-rgb');
 if(!cover)return;
 const controller=new AbortController();
 albumTint={session,key,controller};
 const timer=setTimeout(()=>controller.abort(),12000);
 try{
  const rgb=await readCoverColor(cover,session,controller.signal);
  if(!rgb||controller.signal.aborted||session!==auth||view!=='album')return;
  main.style.setProperty('--album-rgb',rgb.join(', '));
  main.classList.add('album-tinted');
 }finally{clearTimeout(timer)}
}
async function updateArtworkColors(){
 const request=++artworkColors.request,song=current,session=auth;
 artworkColors.controller?.abort();artworkColors.controller=null;
 artworkColors.status=artworkColors.enabled?'Using your selected theme until a cover is available.':'Using your selected theme.';applyArtworkPalette(null);
 if(!artworkColors.enabled||!song||!session)return;
 const candidates=artworkCandidates(song);if(!candidates.length)return;
 const controller=new AbortController();artworkColors.controller=controller;
 const timer=setTimeout(()=>controller.abort(),12000);
 const valid=()=>request===artworkColors.request&&artworkColors.enabled&&current===song&&auth===session;
 try{for(const candidate of candidates){
  if(!valid())return;
  const rgb=await readCoverColor(candidate,session,controller.signal);
  if(!valid())return;
  if(rgb){artworkColors.status='Colors from the current cover. Your theme remains the fallback.';applyArtworkPalette(rgb);return}
 }}finally{clearTimeout(timer);if(request===artworkColors.request)artworkColors.controller=null}
 if(valid()){artworkColors.status='Cover colors unavailable; using your selected theme.';applyArtworkPalette(null)}
}
function toggleArtworkColors(){
 artworkColors.enabled=!artworkColors.enabled;
 try{localStorage.setItem('saga-artwork-colors-v1',artworkColors.enabled?'on':'off')}catch{toast('Artwork colors changed for this session only.')}
 updateArtworkColors();
 updateAlbumColors();
}
function panelArtistBanner(item){
 if(!auth||!item?.Id||item.demo)return '';
 const url=(type,tag)=>endpoint('/Items/'+encodeURIComponent(item.Id)+'/Images/'+type,{maxWidth:720,quality:90,...(tag?{tag}:{}),api_key:auth.token});
 const primary=url('Primary',item.ImageTags?.Primary),backdrop=item.BackdropImageTags?.[0];
 return `<img class="np-artist-image" src="${esc(backdrop?url('Backdrop/0',backdrop):primary)}" ${backdrop?`data-artist-fallback="${esc(primary)}"`:''} alt="${esc(item.Name||'Artist')}">`;
}
function handleArtworkImageError(image){
 if(!image.classList?.contains('np-artist-image'))return false;
 const fallback=image.dataset.artistFallback;
 if(fallback){delete image.dataset.artistFallback;image.src=fallback;return true}
 image.closest('.np-artist-art')?.classList.add('np-artwork-missing');return false;
}
document.addEventListener('click',e=>{if(e.target.closest('#artworkColorsToggle, #settingsArtworkColors'))toggleArtworkColors()});
refreshArtworkColorControls();
