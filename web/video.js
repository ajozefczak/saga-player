'use strict';
const musicVideo=$('#musicVideo');
let videoOpen=false,videoMode='song',videoLink=null,videoSong=null,videoSession=null,videoSerial=0,videoSwitch=0,videoPreviousLyrics=false,videoPlayPending=false,videoBlocked=false,videoReported=false,videoPlaySession='',videoObjectUrl=null;
const localVideos=new Map();
function videoControlsActive(){return videoOpen&&videoMode==='video'}
function videoStorageKey(session=auth){return 'saga-videos-v1:'+encodeURIComponent(session?.server||'')+':'+encodeURIComponent(session?.user||'')}
// Store video choices per account. Concert rows remain the source of truth
// for live takes; only their preference and timing need video storage.
let videoLibrary=null;
function videoRecords(session=auth){
 const key=videoStorageKey(session)+':relationships';
 if(videoLibrary?.key===key)return videoLibrary.records;
 const saved=localStorage.getItem(key);
 const records=saved?JSON.parse(saved):{};
 if(!saved){
  const legacy=JSON.parse(localStorage.getItem(videoStorageKey(session))||'{}');
  for(const [id,v] of Object.entries(legacy))if(v?.kind==='jellyfin'&&v.id)
   records[id]={videos:[v],preferred:videoId(v)};
 }
 videoLibrary={key,records};
 return records;
}
function videoId(v){
 return v.kind==='local'?v.localId:v.id+':'+(v.segment?.start??'full');
}
function performanceVideo(r){
 return {kind:'jellyfin',id:r.concert,name:r.name+' · '+SagaLive.find(r.concert).Name,
  segment:{start:r.start,end:r.end},take:r};
}
function videoChoices(song=current,session=auth){
 if(!song||!session||session!==auth)return [];
 let record;
 try{record=videoRecords(session)[song.Id]}catch{}
 const links=new Map();
 for(const v of record?.videos||[]){
  if(v.segment&&SagaLive.find(v.id)){
   const part=SagaLive.partAt(v.id,v.segment.start);
   if(part?.song&&part.song!==song.Id)continue;
  }
  links.set(videoId(v),v);
 }
 for(const r of SagaLive.linked(song)){
  const v=performanceVideo(r),key=videoId(v);
  links.set(key,{...links.get(key),...v});
 }
 const local=localVideos.get(videoStorageKey(session)+':'+song.Id);
 for(const v of local?.files||[])links.set(videoId(v),v);
 const preferred=local?.preferred||record?.preferred;
 return [...links].sort(([a],[b])=>Number(b===preferred)-Number(a===preferred))
  .map(([key,v])=>({...v,offset:validVideoOffset(record?.offsets?.[key]??v.offset)}));
}
function linkedVideo(song=current,session=auth){return videoChoices(song,session)[0]||null}
function validVideoOffset(n){return Math.max(-600,Math.min(600,Number(n)||0))}
function saveVideoLink(song,link,session,action='prefer'){
 if(auth!==session)throw Error('Your connection changed. Reopen the video picker.');
 const records=videoRecords(session),id=song.Id,record=records[id]||{},key=videoId(link);
 const localKey=videoStorageKey(session)+':'+id,local=localVideos.get(localKey)||{};
 const entry={videos:[...(record.videos||[])],offsets:{...record.offsets},preferred:record.preferred};
 const memory={files:[...(local.files||[])],preferred:local.preferred};
 const first=videoChoices(song,session)[0];
 if(action==='remove'){
  if(link.take&&!SagaLive.linkPart(link.take,null))throw Error('Could not unlink this concert part.');
  entry.videos=entry.videos.filter(v=>videoId(v)!==key);
  memory.files=memory.files.filter(v=>videoId(v)!==key);
  if(entry.preferred===key)delete entry.preferred;
  if(memory.preferred===key)delete memory.preferred;
  delete entry.offsets[key];
 }else{
  if(link.kind==='local'){
   memory.files=memory.files.filter(v=>videoId(v)!==key).concat(link);
  }else if(!link.segment&&!entry.videos.some(v=>videoId(v)===key)){
   entry.videos.push(link);
  }
  if(action==='timing'&&link.kind!=='local')entry.offsets[key]=validVideoOffset(link.offset);
  if(action==='prefer'||!first){
   if(link.kind==='local')memory.preferred=key;
   else{
    entry.preferred=key;delete memory.preferred;
    // Keep the last preferred full video first for TV when a live take is starred.
    if(!link.segment)entry.videos.sort((a,b)=>Number(videoId(b)===key)-Number(videoId(a)===key));
   }
  }else if(!entry.preferred&&first.kind!=='local')entry.preferred=videoId(first);
 }
 const next={...records,[id]:entry};
 localStorage.setItem(videoLibrary.key,JSON.stringify(next));
 videoLibrary.records=next;
 localVideos.set(localKey,memory);
 if(videoOpen&&videoSong?.Id===id){
  if(action==='remove'&&videoId(videoLink)===key)closeMusicVideo(true);
  else refreshVideoChoices();
 }
 if(typeof renderNowPanelVideo==='function')renderNowPanelVideo();
}
function refreshVideoChoices(){
 const select=$('#videoTakes'),star=$('#videoDefault'),choices=videoChoices(videoSong);
 select.hidden=star.hidden=choices.length<2;
 $('#videoTitle').hidden=!select.hidden;
 select.replaceChildren();
 choices.forEach((v,i)=>{
  const option=document.createElement('option');
  option.textContent=(i?'':'★ ')+v.name+(v.segment?' · '+LiveModel.clock(v.segment.start):'');
  option.value=i;option.selected=videoId(v)===videoId(videoLink);
  select.append(option);
 });
 star.disabled=select.value==='0';
 star.textContent=star.disabled?'★':'☆';
 select.onchange=()=>showMusicVideo(choices[+select.value]);
 star.onclick=()=>{
  try{saveVideoLink(videoSong,videoLink,videoSession);videoStatus('Default video saved.')}
  catch(e){videoStatus(e.message)}
 };
}
function musicVideoUrl(link,session=auth){return session.server+'/Videos/'+encodeURIComponent(link.id)+'/stream?'+new URLSearchParams({Static:true,UserId:session.user,DeviceId:device,api_key:session.token,PlaySessionId:videoPlaySession})}
// Thumbnails: Jellyfin artwork first (Primary, Thumb, Backdrop), then a frame taken from the video itself.
const videoFileUrls=new WeakMap();
function videoFileUrl(file){if(!videoFileUrls.has(file))videoFileUrls.set(file,URL.createObjectURL(file));return videoFileUrls.get(file)}
function videoImageUrl(id,type,session=auth){return endpoint('/Items/'+encodeURIComponent(id)+'/Images/'+type,{maxWidth:640,quality:85,api_key:session.token})}
function videoFrameUrl(link,session=auth){return link.kind==='local'?videoFileUrl(link.file):session.server+'/Videos/'+encodeURIComponent(link.id)+'/stream?'+new URLSearchParams({Static:true,UserId:session.user,DeviceId:device,api_key:session.token})}
function videoFrameHtml(link){return `<video data-video-frame muted playsinline preload="metadata" disablepictureinpicture tabindex="-1" aria-hidden="true" src="${esc(videoFrameUrl(link))}"></video>`}
function videoThumbnailHtml(link){if(!link||!auth)return '';if(link.kind!=='jellyfin')return link.file?videoFrameHtml(link):'';return `<img data-video-thumb="Primary" data-video-id="${esc(link.id)}" loading="lazy" src="${esc(videoImageUrl(link.id,'Primary'))}" alt="">`}
const videoThumbOrder=['Primary','Thumb','Backdrop'];
document.addEventListener('error',e=>{
 const img=e.target;if(img?.tagName!=='IMG'||!img.dataset.videoThumb||!auth)return;
 const next=videoThumbOrder[videoThumbOrder.indexOf(img.dataset.videoThumb)+1],id=img.dataset.videoId;
 if(next){img.dataset.videoThumb=next;img.src=videoImageUrl(id,next);return}
 if(img.dataset.videoNoFrame!==undefined){img.remove();return}
 img.insertAdjacentHTML('afterend',videoFrameHtml({kind:'jellyfin',id}));img.remove();
},true);
document.addEventListener('loadedmetadata',e=>{const v=e.target;if(v?.tagName!=='VIDEO'||!v.hasAttribute('data-video-frame'))return;const d=v.duration;try{v.currentTime=Number.isFinite(d)&&d>0?Math.min(d*.15,20):5}catch{}},true);
document.addEventListener('error',e=>{if(e.target?.tagName==='VIDEO'&&e.target.hasAttribute('data-video-frame'))e.target.remove()},true);
function videoStatus(message){$('#videoStatus').textContent=message}
function updateVideoMode(){const own=videoControlsActive();$('#videoAudioSwitch').textContent=own?'Video audio':'Song audio + synced video';$('#videoAudioSwitch').setAttribute('aria-pressed',String(own));musicVideo.muted=!own;musicVideo.volume=audio.volume;$('#videoOffset').disabled=own;$('#videoOffset').value=videoLink?.offset||0;if(typeof playbackInspectorChanged==='function')playbackInspectorChanged()}
async function reportMusicVideo(event='Progress'){
 if(!videoOpen||videoMode!=='video'||!videoSession||videoLink?.kind!=='jellyfin'||auth!==videoSession)return;
 const body={ItemId:videoLink.id,PositionTicks:Math.floor((musicVideo.currentTime||0)*1e7),IsPaused:musicVideo.paused,CanSeek:true,PlayMethod:'DirectPlay',PlaySessionId:videoPlaySession,VolumeLevel:Math.round(musicVideo.volume*100)};
 try{await api('/Sessions/Playing'+(event?'/'+event:''),{method:'POST',body})}catch{videoStatus('Video playback sync with Jellyfin failed. Playback can continue.')}
}
async function playMusicVideo(){
 const serial=videoSerial;if(videoPlayPending||videoBlocked)return;videoPlayPending=true;
 try{await musicVideo.play();if(serial!==videoSerial)return;if(videoControlsActive()&&!videoReported){videoReported=true;reportMusicVideo('')}}catch(e){if(serial!==videoSerial||e.name==='AbortError')return;videoBlocked=true;videoStatus(e.name==='NotAllowedError'?'Press Resume video to allow playback.':'The video could not play. Choose a browser-compatible MP4 or WebM.');$('#videoResume').hidden=false}
 finally{if(serial===videoSerial)videoPlayPending=false}
}
function videoBounds(){
 const start=videoLink?.segment?.start??0;
 const end=Math.min(videoLink?.segment?.end??Infinity,Number.isFinite(musicVideo.duration)?musicVideo.duration:Infinity);
 return {start,end};
}
function syncMusicVideo(force=false){
 if(!videoOpen||videoMode!=='song'||musicVideo.readyState<1||auth!==videoSession||current?.Id!==videoSong?.Id)return;
 const {start,end}=videoBounds(),target=start+(audio.currentTime||0)+(videoLink?.offset||0);
 if(videoLink.segment&&end<=start){musicVideo.pause();videoStatus('Concert part unavailable. Choose a different part.');return}
 if(target<start){musicVideo.pause();if(musicVideo.currentTime!==start)musicVideo.currentTime=start;videoStatus('Video starts when the song reaches '+time(-(videoLink?.offset||0))+'.');return}
 if(target>=end){musicVideo.pause();if(videoLink.segment&&(musicVideo.currentTime>=end||Math.abs(musicVideo.currentTime-end)>.1))musicVideo.currentTime=Math.max(start,end-.05);videoStatus('Video has ended. The song continues.');return}
 if(force||Math.abs(musicVideo.currentTime-target)>.4){try{musicVideo.currentTime=target}catch{}}
 musicVideo.playbackRate=audio.playbackRate||1;
 if(audio.paused||audio.ended){musicVideo.pause()}else if(musicVideo.paused&&!musicVideo.ended)playMusicVideo();
}
function restoreSongFromVideo(resume){
 const position=Math.max(0,(musicVideo.currentTime||0)-videoBounds().start-(videoLink?.offset||0));
 try{audio.currentTime=Number.isFinite(audio.duration)?Math.min(position,Math.max(0,audio.duration-.05)):position}catch{}
 if(resume)playSource(playbackAttempt);else audio.pause();
}
async function switchVideoAudio(){
 if(!videoOpen||musicVideo.readyState<1||$('#videoAudioSwitch').disabled)return;const serial=videoSerial,transition=++videoSwitch,own=videoControlsActive(),playing=!(own?musicVideo:audio).paused;
 $('#videoAudioSwitch').disabled=true;
 if(!own){sampleJournal('pause');flushJournal();await report('Stopped');if(serial!==videoSerial||transition!==videoSwitch)return;if(auth!==videoSession||current?.Id!==videoSong?.Id){closeMusicVideo(false);return;}videoMode='video';audio.pause();if(videoLink.segment&&musicVideo.currentTime>=videoBounds().end-.06)musicVideo.currentTime=videoBounds().start;musicVideo.muted=false;updateVideoMode();videoReported=false;if(playing)playMusicVideo();else musicVideo.pause();videoStatus('Using the video’s own soundtrack. The song is paused.')}
 else{await reportMusicVideo('Stopped');if(serial!==videoSerial||transition!==videoSwitch)return;if(auth!==videoSession||current?.Id!==videoSong?.Id){closeMusicVideo(false);return;}musicVideo.pause();videoMode='song';videoReported=false;updateVideoMode();restoreSongFromVideo(playing);sampleJournal('seek');report('');syncMusicVideo(true);videoStatus('Song audio with synced video. Adjust the offset if the video has an intro.')}
 $('#videoAudioSwitch').disabled=false;updatePlaybackDisplay();
}
function closeMusicVideo(resumeSong=true){
 if(!videoOpen)return;const own=videoControlsActive(),playing=!musicVideo.paused;reportMusicVideo('Stopped');++videoSerial;++videoSwitch;
 videoMode='song';musicVideo.pause();if(own&&resumeSong)restoreSongFromVideo(playing);
 videoOpen=false;videoPlayPending=false;videoBlocked=false;videoReported=false;musicVideo.onloadedmetadata=null;musicVideo.onerror=null;musicVideo.removeAttribute('src');musicVideo.load();if(videoObjectUrl){URL.revokeObjectURL(videoObjectUrl);videoObjectUrl=null}
 $('#videoPanel').hidden=true;player.classList.remove('with-video');player.classList.toggle('with-lyrics',videoPreviousLyrics);$('#lyricsPanel').hidden=!videoPreviousLyrics;$('#lyricsToggle').setAttribute('aria-expanded',String(videoPreviousLyrics));$('#musicVideoToggle').setAttribute('aria-pressed','false');
 videoLink=null;videoSong=null;videoSession=null;updatePlaybackDisplay();if(typeof renderNowPanelVideo==='function')renderNowPanelVideo();if(typeof playbackInspectorChanged==='function')playbackInspectorChanged();
}
function videoTrackChanged(){closeMusicVideo(false);$('#musicVideoToggle').setAttribute('aria-pressed','false')}
function showMusicVideo(choice){
 if(!current||needConnection()){if(!current)toast('Play a song first.');return}
 const link=choice||linkedVideo();if(!link){chooseMusicVideo();return}
 const own=videoControlsActive(),playing=own&&!musicVideo.paused;
 if(own&&musicVideo.readyState>=1)restoreSongFromVideo(false);
 if(videoOpen)closeMusicVideo(!own);
 setPlayerExpanded(true);
 videoPreviousLyrics=!$('#lyricsPanel').hidden;$('#lyricsPanel').hidden=true;$('#lyricsToggle').setAttribute('aria-expanded','false');player.classList.remove('with-lyrics');player.classList.add('with-video');$('#videoPanel').hidden=false;$('#musicVideoToggle').setAttribute('aria-pressed','true');
 videoOpen=true;videoMode=own?'video':'song';videoLink=link;videoSong=current;videoSession=auth;const serial=++videoSerial;videoPlaySession=crypto.randomUUID().replaceAll('-','');videoReported=false;videoPlayPending=false;videoBlocked=false;
 refreshVideoChoices();
 $('#videoTitle').textContent=link.name||current.Name;$('#videoAudioSwitch').disabled=true;$('#videoResume').hidden=true;updateVideoMode();videoStatus('Loading video…');
 musicVideo.onloadedmetadata=()=>{if(serial!==videoSerial)return;if(auth!==videoSession||current?.Id!==videoSong?.Id){closeMusicVideo(false);return;}$('#videoAudioSwitch').disabled=false;
 if(own){
  videoMode='video';updateVideoMode();
  const {start,end}=videoBounds(),target=start+audio.currentTime+link.offset;
  musicVideo.currentTime=target>=start&&target<end?target:start;
  if(playing)playMusicVideo();
  videoStatus('Using the video’s own soundtrack.');return;
 }
 videoStatus('Song audio with synced video. Switch to Video audio to hear its soundtrack.');syncMusicVideo(true)};
 musicVideo.onerror=()=>{if(serial!==videoSerial)return;const active=videoControlsActive(),resume=!musicVideo.paused;if(active){reportMusicVideo('Stopped');videoMode='song';musicVideo.pause();if(own&&musicVideo.readyState<1){if(playing)playSource(playbackAttempt)}else restoreSongFromVideo(resume);updateVideoMode();report('')}$('#videoAudioSwitch').disabled=true;videoStatus('Cannot play this video. Check Jellyfin access and use a browser-compatible video (usually H.264/AAC MP4 or WebM). Choose another video or retry.');$('#videoResume').hidden=false};
 if(link.kind==='local'){videoObjectUrl=URL.createObjectURL(link.file);musicVideo.src=videoObjectUrl}else musicVideo.src=musicVideoUrl(link,auth);musicVideo.load();
}
// Each query owns its result nodes. Late replies cannot replace a newer search.
function bindMediaSearch(input,host,song,link,{recordings,canvas=false}={}){
 const session=auth;
 let timer;
 function search(delay=0){
  clearTimeout(timer);
  host.replaceChildren();host.scrollTop=0;
  const query=input.value.trim();
  if(!query&&!canvas)return;
  function group(title,cls){
   const section=document.createElement('section'),out=document.createElement('div');
   const heading=document.createElement('h3');heading.textContent=title;out.className=cls;
   section.append(heading,out);host.append(section);return out;
  }
  if(recordings)group('Songs','song-matches').innerHTML=recordings(query);
  const videos=group(recordings?'Music videos · link to song':'Music videos','video-results');
  videos.textContent='Searching Jellyfin…';
  if(!canvas)SagaLive.pickPart(group('Concert parts','part-results'),song,recordings?null:link,query);
  timer=setTimeout(async()=>{
   if(!videos.isConnected||session!==auth)return;
   try{
    const data=await api('/Items',{query:{UserId:session.user,Recursive:true,IncludeItemTypes:'MusicVideo,Video',
     MediaTypes:'Video',SearchTerm:query,Limit:50,SortBy:'SortName',Fields:'ImageTags',EnableImageTypes:'Primary,Thumb,Backdrop'}});
    if(!videos.isConnected||session!==auth)return;
    await SagaLive.load();
    if(!videos.isConnected||session!==auth)return;
    const items=(data.Items||[]).filter(v=>!SagaLive.find(v.Id));
    videos.innerHTML=items.length?items.map((v,i)=>`<button type="button" data-video-result="${i}"><span class="video-result-thumb" aria-hidden="true">${v.ImageTags?.Primary||v.ImageTags?.Thumb?`<img data-video-thumb="${v.ImageTags?.Primary?'Primary':'Thumb'}" data-video-no-frame data-video-id="${esc(v.Id)}" loading="lazy" src="${esc(videoImageUrl(v.Id,v.ImageTags?.Primary?'Primary':'Thumb',session))}" alt="">`:''}<span>▷</span></span><span class="video-result-text"><b>${esc(v.Name)}</b><small>${esc(v.Artists?.join(', ')||v.Type||'Video')}${v.RunTimeTicks?' · '+time(v.RunTimeTicks/1e7):''}</small></span></button>`).join('')+(data.TotalRecordCount>50?'<p>Showing 50 matches. Refine your search.</p>':''):'';
    videos.onclick=e=>{
     const b=e.target.closest('[data-video-result]');
     if(!b||session!==auth)return;
     const v=items[Number(b.dataset.videoResult)];
     if(v)link({kind:'jellyfin',id:v.Id,name:v.Name});
    };
   }catch{videos.textContent='Could not search Jellyfin videos. Check your connection and retry.'}
  },delay);
 }
 input.oninput=()=>search(300);
 search();
 return search;
}
function chooseMusicVideo(onPick,target=current){
 const forCanvas=typeof onPick==='function';
 if(!target||needConnection()){if(!target)toast('Play a song first.');return}const song=target,session=auth,existing=videoSong?.Id===song.Id&&videoOpen?videoLink:linkedVideo(song,session);
 modal(`<h2>${forCanvas?'Choose Canvas video':'Music video'}</h2><p>${forCanvas?'Select a clip source for':'Link a video to'} <b>${esc(song.Name)}</b>. ${forCanvas?'This does not replace the linked music video.':'Jellyfin links and timing are remembered in this browser for this account.'}</p><form id="videoSearchForm"><label for="videoSearch">${forCanvas?'Search Jellyfin videos':'Search videos and concert parts'}</label><div class="video-search-row"><input id="videoSearch" value="${esc(song.Name)}" maxlength="150"><button class="chip">Search</button></div></form><div id="videoResults" class="media-matches" aria-live="polite"></div><p class="media-empty">No matches. Try another title or artist.</p><label for="localVideoFile">Or choose a video file</label><input id="localVideoFile" type="file" accept="video/*,.mp4,.webm,.m4v,.ogv"><p>Local files stay on this device and must be selected again after reloading. Use a browser-compatible MP4 or WebM.</p><p id="videoPickerStatus" role="status"></p>${existing&&!forCanvas?'<button class="chip" id="unlinkVideo">Unlink current video</button>':''}`);
 const results=$('#videoResults'),status=$('#videoPickerStatus');
 const link=choice=>{if(forCanvas){if(auth!==session||target!==song){status.textContent="Track changed. Reopen Canvas.";return}onPick(choice);return}try{saveVideoLink(song,choice,session);if(auth!==session||current?.Id!==song.Id){status.textContent='Video linked to '+song.Name+'. Play that song to watch it.';return}dialog.close();showMusicVideo()}catch(e){status.textContent='Could not save this link: '+e.message}};
 const search=bindMediaSearch($('#videoSearch'),results,song,link,{canvas:forCanvas});
 $('#videoSearchForm').onsubmit=e=>{e.preventDefault();if(auth!==session){status.textContent='Connection changed. Reopen the picker.';return}search()};
 $('#localVideoFile').onchange=e=>{const file=e.target.files[0];if(!file)return;if(!file.size||(!file.type.startsWith('video/')&&!/\.(mp4|m4v|webm|ogv|mkv)$/i.test(file.name))){status.textContent='Choose a nonempty video file.';return}link({kind:'local',file,name:file.name,localId:crypto.randomUUID()})};
 if(existing&&!forCanvas)$('#unlinkVideo').onclick=()=>{try{saveVideoLink(song,existing,session,'remove');dialog.close();toast('Video unlinked.')}catch(e){status.textContent=e.message}};
}
$('#musicVideoToggle').onclick=()=>videoOpen?closeMusicVideo(true):showMusicVideo();$('#videoChoose').onclick=chooseMusicVideo;$('#videoClose').onclick=()=>closeMusicVideo(true);$('#videoAudioSwitch').onclick=switchVideoAudio;
$('#videoResume').onclick=()=>{if(musicVideo.error){showMusicVideo(videoLink);return}$('#videoResume').hidden=true;videoBlocked=false;playMusicVideo()};
$('#videoOffset').onchange=e=>{if(!videoOpen)return;videoLink.offset=validVideoOffset(e.target.value);e.target.value=videoLink.offset;try{saveVideoLink(videoSong,videoLink,videoSession,'timing');videoStatus('Timing saved. Video time = song time + offset.')}catch{videoStatus('Timing applied for this session, but could not be saved.')}syncMusicVideo(true)};
for(const name of ['play','pause','seeked','ratechange','timeupdate'])listenToSongAudio(name,()=>syncMusicVideo(name==='seeked'));
musicVideo.addEventListener('playing',()=>{if(videoMode==='song')syncMusicVideo();else if(videoOpen){$('#play').textContent='Ⅱ';reportMusicVideo('Progress')}});
musicVideo.addEventListener('pause',()=>{if(videoControlsActive()){$('#play').textContent='▶';reportMusicVideo('Progress')}});
function checkPartBounds(){
 if(!videoOpen||!videoLink?.segment||musicVideo.readyState<1)return;
 const {start,end}=videoBounds();
 if(end<=start){musicVideo.pause();videoStatus('Concert part unavailable. Choose a different part.');return}
 if(musicVideo.currentTime<start){musicVideo.currentTime=start;return}
 if(musicVideo.currentTime<end||musicVideo.ended)return;
 musicVideo.pause();
 if(videoControlsActive()){
  musicVideo.currentTime=start;
  if(repeat)playMusicVideo();
  else{reportMusicVideo('Stopped');next()}
 }else{
  musicVideo.currentTime=Math.max(start,end-.05);
  videoStatus('Concert part ended. The song continues.');
 }
}
musicVideo.addEventListener('seeking',checkPartBounds);
musicVideo.addEventListener('timeupdate',()=>{if(videoOpen&&(auth!==videoSession||current?.Id!==videoSong?.Id)){closeMusicVideo(false);return}checkPartBounds();if(videoControlsActive())updatePlaybackDisplay()});
musicVideo.addEventListener('dblclick',()=>{if(videoOpen&&typeof togglePlayerFullscreen==='function')togglePlayerFullscreen()});
musicVideo.addEventListener('ended',()=>{if(videoControlsActive()){reportMusicVideo('Stopped');next()}else if(videoOpen)videoStatus('Video has ended. The song continues.')});
