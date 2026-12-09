'use strict';
let playbackInspector=null,inspectorRequest=0;
function inspectorTarget(){
 const video=typeof videoControlsActive==='function'&&videoControlsActive();
 return {session:auth,item:video?(videoLink?.kind==='local'?{Name:videoLink.name,local:true}:{Id:videoLink?.id,Name:videoLink?.name}):current,video,mode:video?'DirectPlay':streamMode,serial:video?videoSerial:streamSerial};
}
function sameInspectorTarget(a,b){return a?.session===b?.session&&a?.item?.Id===b?.item?.Id&&a?.item?.Name===b?.item?.Name&&a?.item?.local===b?.item?.local&&a?.video===b?.video&&a?.mode===b?.mode&&a?.serial===b?.serial}
function positiveNumber(n){return typeof n==='number'&&Number.isFinite(n)&&n>0}
function inspectorBitrate(n){return positiveNumber(n)?Math.round(n/1000).toLocaleString()+' kbps':'Not reported'}
function inspectorRate(n){return positiveNumber(n)?Number((n/1000).toFixed(3))+' kHz':'Not reported'}
function inspectorSource(sources,session){
 if(!Array.isArray(sources))return null;
 const id=session?.PlayState?.MediaSourceId;
 return id?sources.find(source=>source.Id===id)||null:sources.length===1?sources[0]:null;
}
function inspectorAudio(source,session){
 const streams=(source?.MediaStreams||[]).filter(s=>s.Type==='Audio');
 const index=session?.PlayState?.AudioStreamIndex??source?.DefaultAudioStreamIndex;
 return Number.isInteger(index)&&index>=0?streams.find(s=>s.Index===index)||null:streams.find(s=>s.IsDefault)||streams[0]||null;
}
function matchingInspectorSession(sessions,target){
 const matches=(Array.isArray(sessions)?sessions:[]).filter(s=>s.DeviceId===device&&s.UserId===target.session?.user&&s.NowPlayingItem?.Id===target.item?.Id);
 return matches.length===1?matches[0]:null;
}
function inspectorEqState(target){
 if(target.video)return 'Bypassed — video soundtrack';
 if(typeof eqPrefs==='undefined'||!eqPrefs.enabled)return 'Off';
 if(typeof equalizer==='undefined'||!equalizer.source)return 'Enabled — waiting for playback';
 if(equalizer.context?.state!=='running')return 'Enabled — audio processing suspended';
 return 'Active · '+eqPresetName();
}
function inspectorSummary(target,sources,session){
 const source=inspectorSource(sources,session),stream=inspectorAudio(source,session),transcode=session?.TranscodingInfo;
 const reported=session?.PlayState?.PlayMethod;
 let mode=target.item?.local?'Local video — no Jellyfin transcoding':target.mode==='Transcode'?'MP3 transcoding requested':'Original stream requested — no transcoding requested';
 if(transcode&&target.mode==='Transcode')mode=transcode.IsAudioDirect===true?'Audio copied by Jellyfin (no audio re-encoding)':'Jellyfin reports transcoding';
 else if(reported===target.mode)mode=reported==='DirectPlay'?'Direct play · Jellyfin session report':reported==='Transcode'?'Transcoding · Jellyfin session report':reported;
 const codec=stream?.Codec?String(stream.Codec).toUpperCase():'Not reported';
 const container=source?.Container?String(source.Container).toUpperCase():'Not reported';
 return {source,stream,mode,rows:[['Source format',codec],['Container',container],['Source audio bitrate',inspectorBitrate(stream?.BitRate)],['Source sample rate',inspectorRate(stream?.SampleRate)],['Bit depth',positiveNumber(stream?.BitDepth)?stream.BitDepth+' bit':'Not reported'],['Channels',stream?.ChannelLayout||(positiveNumber(stream?.Channels)?String(stream.Channels):'Not reported')]],outputCodec:target.mode==='Transcode'?(transcode?.AudioCodec?String(transcode.AudioCodec).toUpperCase():'MP3 (requested)'):codec,outputBitrate:target.mode==='Transcode'?(positiveNumber(transcode?.Bitrate)?inspectorBitrate(transcode.Bitrate)+' (server stream report)':'192 kbps target — not measured'):inspectorBitrate(stream?.BitRate),outputRate:target.mode==='Transcode'?'Not reported by the server':inspectorRate(stream?.SampleRate)};
}
function openPlaybackInspector(){
 modal('<div id="playbackInspector"><h2>Playback inspector</h2><p id="inspectorTitle"></p><div id="inspectorDetails"></div><p id="inspectorStatus" role="status"></p><div class="row"><button class="chip" id="inspectorRefresh">Refresh</button><button class="chip" id="inspectorEq">Equalizer</button><button class="primary" id="inspectorDone">Done</button></div></div>');
 playbackInspector={root:$('#playbackInspector'),target:inspectorTarget(),sources:[],session:null,loading:false,error:'',request:0};
 $('#inspectorRefresh').onclick=loadPlaybackInspector;$('#inspectorEq').onclick=openEqualizer;$('#inspectorDone').onclick=()=>dialog.close();
 renderPlaybackInspector();loadPlaybackInspector();
}
function inspectorVisible(){return !!playbackInspector&&dialog.open&&$('#playbackInspector')===playbackInspector.root}
async function loadPlaybackInspector(){
 if(!inspectorVisible())return;
 const state=playbackInspector,target=inspectorTarget(),request=++inspectorRequest;
 state.target=target;state.request=request;state.sources=[];state.session=null;state.error='';state.loading=true;renderPlaybackInspector();
 if(!target.item||target.item.local||!target.session){state.loading=false;renderPlaybackInspector();return}
 const results=await Promise.allSettled([api('/Items/'+encodeURIComponent(target.item.Id)+'/PlaybackInfo',{query:{UserId:target.session.user}}),api('/Sessions',{query:{DeviceId:device}})]);
 if(state!==playbackInspector||request!==state.request||!sameInspectorTarget(target,inspectorTarget())||!inspectorVisible())return;
 if(results[0].status==='fulfilled'){state.sources=results[0].value?.MediaSources||[];if(!state.sources.length)state.error='Jellyfin did not return source metadata.'}else state.error='Source metadata could not be loaded. Playback can continue.';
 if(results[1].status==='fulfilled')state.session=matchingInspectorSession(results[1].value,target);
 if(!state.session)state.error+=(state.error?' ':'')+'Live session details are unavailable; the playback route is shown as requested by Saga.';
 state.loading=false;renderPlaybackInspector();
}
function renderPlaybackInspector(){
 if(!inspectorVisible())return;
 const state=playbackInspector,target=state.target,item=target.item;
 $('#inspectorRefresh').disabled=state.loading;
 $('#inspectorTitle').textContent=item?.Name||'Play a song to inspect its audio.';
 if(!item){$('#inspectorDetails').innerHTML='';$('#inspectorStatus').textContent='No active track.';return}
 const summary=inspectorSummary(target,state.sources,state.session),eq=inspectorEqState(target);
 const rows=entries=>entries.map(([name,value])=>`<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('');
 const browserRate=!target.video&&typeof equalizer!=='undefined'&&equalizer.source?inspectorRate(equalizer.context?.sampleRate):'Not exposed by this browser';
 $('#inspectorDetails').innerHTML=`<div class="inspector-route">${esc(summary.mode)}</div><h3>Source file</h3>${item.local?'<p>The browser does not expose codec, bitrate, or sample rate for this local video.</p>':state.sources.length>1&&!summary.source?'<p>Multiple source versions exist; Jellyfin has not identified the active version.</p>':''}<dl class="inspector-grid">${rows(summary.rows)}</dl><h3>Playback output</h3><dl class="inspector-grid">${rows([['Audio format',summary.outputCodec],['Stream bitrate',summary.outputBitrate],['Stream sample rate',summary.outputRate],['Equalizer',eq],['Browser processing rate',browserRate]])}</dl><p class="inspector-note">Source values describe the file. Transcoding targets are not measured output. Browser processing rate is separate from the source sample rate; your audio device’s final output format is not exposed.</p>`;
 $('#inspectorStatus').textContent=state.loading?'Reading source metadata and this device’s Jellyfin session…':state.error||'Details loaded. Use Refresh for a fresh server report.';
 $('#inspectorRefresh').disabled=state.loading;
}
function playbackInspectorChanged(){
 if(!inspectorVisible())return;
 if(!sameInspectorTarget(playbackInspector.target,inspectorTarget()))loadPlaybackInspector();else renderPlaybackInspector();
}
document.addEventListener('click',e=>{if(e.target.closest('[data-playback-inspector]'))openPlaybackInspector()});
listenToSongAudio('playing',playbackInspectorChanged);
listenToSongAudio('pause',playbackInspectorChanged);
dialog.addEventListener('close',()=>{playbackInspector=null;++inspectorRequest});
