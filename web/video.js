'use strict';
const musicVideo=$('#musicVideo');
let videoOpen=false,videoMode='song',videoLink=null,videoSong=null,videoSession=null,videoSerial=0,videoSwitch=0,videoPreviousLyrics=false,videoPlayPending=false,videoBlocked=false,videoReported=false,videoPlaySession='',videoObjectUrl=null;
const localVideos=new Map();
function videoControlsActive(){return videoOpen&&videoMode==='video'}
function videoStorageKey(session=auth){return 'saga-videos-v1:'+encodeURIComponent(session?.server||'')+':'+encodeURIComponent(session?.user||'')}
function linkedVideo(song=current,session=auth){if(!song||!session)return null;const key=videoStorageKey(session)+':'+song.Id;if(localVideos.has(key))return localVideos.get(key);try{const link=JSON.parse(localStorage.getItem(videoStorageKey(session))||'{}')[song.Id];return link?.kind==='jellyfin'&&typeof link.id==='string'?{...link,offset:validVideoOffset(link.offset)}:null}catch{return null}}
function validVideoOffset(n){return Math.max(-600,Math.min(600,Number(n)||0))}
function saveVideoLink(song,link,session){if(auth!==session)throw Error('Your connection changed. Reopen the video picker.');const key=videoStorageKey(session),localKey=key+':'+song.Id;const links=JSON.parse(localStorage.getItem(key)||'{}');if(link?.kind==='jellyfin'){links[song.Id]=link;localStorage.setItem(key,JSON.stringify(links));localVideos.delete(localKey)}else{delete links[song.Id];localStorage.setItem(key,JSON.stringify(links));if(link)localVideos.set(localKey,link);else localVideos.delete(localKey)}if(typeof renderNowPanelVideo==='function')renderNowPanelVideo()}
function musicVideoUrl(link,session=auth){return session.server+'/Videos/'+encodeURIComponent(link.id)+'/stream?'+new URLSearchParams({Static:true,UserId:session.user,DeviceId:device,api_key:session.token,PlaySessionId:videoPlaySession})}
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
function syncMusicVideo(force=false){
 if(!videoOpen||videoMode!=='song'||musicVideo.readyState<1||auth!==videoSession||current?.Id!==videoSong?.Id)return;
 const target=(audio.currentTime||0)+(videoLink?.offset||0),duration=musicVideo.duration;
 if(target<0){musicVideo.pause();if(musicVideo.currentTime!==0)musicVideo.currentTime=0;videoStatus('Video starts when the song reaches '+time(-(videoLink?.offset||0))+'.');return}
 if(Number.isFinite(duration)&&target>=duration){musicVideo.pause();videoStatus('Video has ended. The song continues.');return}
 if(force||Math.abs(musicVideo.currentTime-target)>.4){try{musicVideo.currentTime=target}catch{}}
 musicVideo.playbackRate=audio.playbackRate||1;
 if(audio.paused||audio.ended){musicVideo.pause()}else if(musicVideo.paused&&!musicVideo.ended)playMusicVideo();
}
function restoreSongFromVideo(resume){
 const position=Math.max(0,(musicVideo.currentTime||0)-(videoLink?.offset||0));
 try{audio.currentTime=Number.isFinite(audio.duration)?Math.min(position,Math.max(0,audio.duration-.05)):position}catch{}
 if(resume)playSource(playbackAttempt);else audio.pause();
}
async function switchVideoAudio(){
 if(!videoOpen||musicVideo.readyState<1||$('#videoAudioSwitch').disabled)return;const serial=videoSerial,transition=++videoSwitch,own=videoControlsActive(),playing=!(own?musicVideo:audio).paused;
 $('#videoAudioSwitch').disabled=true;
 if(!own){sampleJournal('pause');flushJournal();await report('Stopped');if(serial!==videoSerial||transition!==videoSwitch)return;if(auth!==videoSession||current?.Id!==videoSong?.Id){closeMusicVideo(false);return;}videoMode='video';audio.pause();musicVideo.muted=false;updateVideoMode();videoReported=false;if(playing)playMusicVideo();else musicVideo.pause();videoStatus('Using the video’s own soundtrack. The song is paused.')}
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
function showMusicVideo(){
 if(!current||needConnection()){if(!current)toast('Play a song first.');return}
 const link=linkedVideo();if(!link){chooseMusicVideo();return}
 if(videoOpen)closeMusicVideo(true);setPlayerExpanded(true);
 videoPreviousLyrics=!$('#lyricsPanel').hidden;$('#lyricsPanel').hidden=true;$('#lyricsToggle').setAttribute('aria-expanded','false');player.classList.remove('with-lyrics');player.classList.add('with-video');$('#videoPanel').hidden=false;$('#musicVideoToggle').setAttribute('aria-pressed','true');
 videoOpen=true;videoMode='song';videoLink=link;videoSong=current;videoSession=auth;const serial=++videoSerial;videoPlaySession=crypto.randomUUID().replaceAll('-','');videoReported=false;videoPlayPending=false;videoBlocked=false;
 $('#videoTitle').textContent=link.name||current.Name;$('#videoAudioSwitch').disabled=true;$('#videoResume').hidden=true;updateVideoMode();videoStatus('Loading video…');
 musicVideo.onloadedmetadata=()=>{if(serial!==videoSerial)return;if(auth!==videoSession||current?.Id!==videoSong?.Id){closeMusicVideo(false);return;}$('#videoAudioSwitch').disabled=false;videoStatus('Song audio with synced video. Switch to Video audio to hear its soundtrack.');syncMusicVideo(true)};
 musicVideo.onerror=()=>{if(serial!==videoSerial)return;const own=videoControlsActive(),playing=!musicVideo.paused;if(own){reportMusicVideo('Stopped');videoMode='song';musicVideo.pause();restoreSongFromVideo(playing);updateVideoMode();report('')}$('#videoAudioSwitch').disabled=true;videoStatus('Cannot play this video. Check Jellyfin access and use a browser-compatible video (usually H.264/AAC MP4 or WebM). Choose another video or retry.');$('#videoResume').hidden=false};
 if(link.kind==='local'){videoObjectUrl=URL.createObjectURL(link.file);musicVideo.src=videoObjectUrl}else musicVideo.src=musicVideoUrl(link,auth);musicVideo.load();
}
function chooseMusicVideo(){
 if(!current||needConnection()){if(!current)toast('Play a song first.');return}const song=current,session=auth,existing=linkedVideo(song,session);
 modal(`<h2>Music video</h2><p>Link a video to <b>${esc(song.Name)}</b>. Jellyfin links and timing are remembered in this browser for this account.</p><form id="videoSearchForm"><label for="videoSearch">Search Jellyfin videos</label><div class="video-search-row"><input id="videoSearch" value="${esc(song.Name)}" maxlength="150"><button class="chip">Search</button></div></form><div id="videoResults" class="video-results" role="status"></div><label for="localVideoFile">Or choose a video file</label><input id="localVideoFile" type="file" accept="video/*,.mp4,.webm,.m4v,.ogv"><p>Local files stay on this device and must be selected again after reloading. Use a browser-compatible MP4 or WebM.</p><p id="videoPickerStatus" role="status"></p>${existing?'<button class="chip" id="unlinkVideo">Unlink current video</button>':''}`);
 const results=$('#videoResults'),status=$('#videoPickerStatus');let request=0;
 const link=choice=>{try{saveVideoLink(song,{...choice,offset:0},session);if(auth!==session||current?.Id!==song.Id){status.textContent='Video linked to '+song.Name+'. Play that song to watch it.';return}dialog.close();showMusicVideo()}catch(e){status.textContent='Could not save this link: '+e.message}};
 const search=async()=>{const seq=++request;results.textContent='Searching Jellyfin…';try{const data=await api('/Items',{query:{UserId:session.user,Recursive:true,IncludeItemTypes:'MusicVideo,Video',MediaTypes:'Video',SearchTerm:$('#videoSearch').value.trim(),Limit:50,SortBy:'SortName'}});if(seq!==request||auth!==session||$('#videoResults')!==results)return;const items=data.Items||[];results.innerHTML=items.length?items.map((v,i)=>`<button type="button" data-video-result="${i}"><b>${esc(v.Name)}</b><small>${esc(v.Artists?.join(', ')||v.Type||'Video')}${v.RunTimeTicks?' · '+time(v.RunTimeTicks/1e7):''}</small></button>`).join('')+(data.TotalRecordCount>50?'<p>Showing 50 matches. Refine your search.</p>':''):'<p>No matching videos. Try another title, or choose a local file.</p>';results.onclick=e=>{const button=e.target.closest('[data-video-result]');if(!button)return;const v=items[Number(button.dataset.videoResult)];if(v)link({kind:'jellyfin',id:v.Id,name:v.Name})}}catch{if(seq===request&&$('#videoResults')===results)results.textContent='Could not search videos. Check your connection and library permissions, then retry.'}};
 $('#videoSearchForm').onsubmit=e=>{e.preventDefault();if(auth!==session){status.textContent='Connection changed. Reopen the picker.';return}search()};
 $('#localVideoFile').onchange=e=>{const file=e.target.files[0];if(!file)return;if(!file.size||(!file.type.startsWith('video/')&&!/\.(mp4|m4v|webm|ogv|mkv)$/i.test(file.name))){status.textContent='Choose a nonempty video file.';return}link({kind:'local',file,name:file.name})};
 if(existing)$('#unlinkVideo').onclick=()=>{try{saveVideoLink(song,null,session);if(videoSong?.Id===song.Id)closeMusicVideo(true);dialog.close();toast('Video unlinked.')}catch(e){status.textContent=e.message}};
 search();
}
$('#musicVideoToggle').onclick=()=>videoOpen?closeMusicVideo(true):showMusicVideo();$('#videoChoose').onclick=chooseMusicVideo;$('#videoClose').onclick=()=>closeMusicVideo(true);$('#videoAudioSwitch').onclick=switchVideoAudio;
$('#videoResume').onclick=()=>{if(musicVideo.error){showMusicVideo();return}$('#videoResume').hidden=true;videoBlocked=false;playMusicVideo()};
$('#videoOffset').onchange=e=>{if(!videoOpen)return;videoLink.offset=validVideoOffset(e.target.value);e.target.value=videoLink.offset;try{saveVideoLink(videoSong,videoLink,videoSession);videoStatus('Timing saved. Video time = song time + offset.')}catch{videoStatus('Timing applied for this session, but could not be saved.')}syncMusicVideo(true)};
for(const name of ['play','pause','seeked','ratechange','timeupdate'])listenToSongAudio(name,()=>syncMusicVideo(name==='seeked'));
musicVideo.addEventListener('playing',()=>{if(videoMode==='song')syncMusicVideo();else if(videoOpen){$('#play').textContent='Ⅱ';reportMusicVideo('Progress')}});
musicVideo.addEventListener('pause',()=>{if(videoControlsActive()){$('#play').textContent='▶';reportMusicVideo('Progress')}});
musicVideo.addEventListener('timeupdate',()=>{if(videoOpen&&(auth!==videoSession||current?.Id!==videoSong?.Id)){closeMusicVideo(false);return}if(videoControlsActive())updatePlaybackDisplay()});
musicVideo.addEventListener('ended',()=>{if(videoControlsActive()){reportMusicVideo('Stopped');next()}else if(videoOpen)videoStatus('Video has ended. The song continues.')});
