'use strict';
const eqFrequencies=[31,63,125,250,500,1000,2000,4000,8000,16000];
const eqPresets={Flat:[0,0,0,0,0,0,0,0,0,0],'Bass boost':[5,5,4,2,0,0,0,0,0,0],'Treble boost':[0,0,0,0,0,1,2,3,4,4],Vocal:[-3,-2,-1,0,2,3,3,2,0,-1],Rock:[4,3,1,-1,-2,0,2,3,3,2],Acoustic:[2,2,1,1,2,2,1,2,2,1]};
const eqKey='saga-equalizer-v1';
function eqNumber(value,min,max,fallback=0){return typeof value==='number'&&Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback}
function normalizeEqualizer(value){return {enabled:value?.enabled===true,bands:eqFrequencies.map((_,i)=>eqNumber(value?.bands?.[i],-12,12)),preamp:eqNumber(value?.preamp,-12,0),headroom:value?.headroom!==false}}
let eqPrefs;try{eqPrefs=normalizeEqualizer(JSON.parse(localStorage.getItem(eqKey)))}catch{eqPrefs=normalizeEqualizer(null)}
const equalizer={context:null,source:null,filters:[],preamp:null,responseFilter:null,headroom:0,cors:false,message:'',storageOK:true};
function equalizerSupported(){return typeof (globalThis.AudioContext||globalThis.webkitAudioContext)==='function'}
function saveEqualizer(){try{localStorage.setItem(eqKey,JSON.stringify(eqPrefs));equalizer.storageOK=true}catch{equalizer.storageOK=false}}
function eqDb(value){return (value>0?'+':'')+Number(value.toFixed(1))+' dB'}
function eqPresetName(){return Object.keys(eqPresets).find(name=>eqPresets[name].every((gain,i)=>gain===eqPrefs.bands[i]))||'Custom'}
function setEqParam(param,value){param.cancelScheduledValues(equalizer.context.currentTime);param.setTargetAtTime(value,equalizer.context.currentTime,.025)}
function equalizerHeadroom(){
 if(!eqPrefs.enabled||!eqPrefs.headroom||!eqPrefs.bands.some(gain=>gain>0))return 0;
 const context=equalizer.context,node=equalizer.responseFilter||(equalizer.responseFilter=context.createBiquadFilter());
 const hz=new Float32Array(1024),magnitude=new Float32Array(1024),phase=new Float32Array(1024),total=new Float32Array(1024);
 const upper=Math.min(22000,context.sampleRate*.49);
 for(let i=0;i<hz.length;i++)hz[i]=10*Math.pow(upper/10,i/(hz.length-1));
 node.type='peaking';node.Q.value=1.4;
 eqFrequencies.forEach((frequency,i)=>{node.frequency.value=Math.min(frequency,context.sampleRate*.45);node.gain.value=eqPrefs.bands[i];node.getFrequencyResponse(hz,magnitude,phase);for(let j=0;j<hz.length;j++)total[j]+=20*Math.log10(Math.max(1e-8,magnitude[j]))});
 return Math.max(0,...total)+1;
}
function applyEqualizer(){
 if(!equalizer.context)return;
 equalizer.filters.forEach((filter,i)=>setEqParam(filter.gain,eqPrefs.enabled?eqPrefs.bands[i]:0));
 // Measure the combined curve, with an extra decibel of margin for boosted bands.
 equalizer.headroom=equalizerHeadroom();
 const db=eqPrefs.enabled?eqPrefs.preamp-equalizer.headroom:0;
 setEqParam(equalizer.preamp.gain,Math.pow(10,db/20));
}
function createEqualizerGraph(){
 if(equalizer.source)return;
 const AudioContextClass=globalThis.AudioContext||globalThis.webkitAudioContext;
 if(!AudioContextClass)throw Error('This browser does not support the equalizer.');
 const context=equalizer.context||new AudioContextClass();equalizer.context=context;
 if(!equalizer.preamp){
  equalizer.preamp=context.createGain();
  equalizer.filters=eqFrequencies.map(hz=>{const node=context.createBiquadFilter();node.type='peaking';node.frequency.value=Math.min(hz,context.sampleRate*.45);node.Q.value=1.4;node.gain.value=0;return node});
  let previous=equalizer.preamp;for(const filter of equalizer.filters){previous.connect(filter);previous=filter}previous.connect(context.destination);
 }
 const source=context.createMediaElementSource(audio);equalizer.source=source;source.connect(equalizer.preamp);applyEqualizer();
}
function prepareEqualizerStream(){
 equalizer.cors=eqPrefs.enabled||!!equalizer.source;
 if(equalizer.cors)audio.crossOrigin='anonymous';else audio.removeAttribute('crossorigin');
}
async function resumeEqualizer(){
 if(!eqPrefs.enabled&&!equalizer.source)return;
 createEqualizerGraph();
 if(equalizer.context.state!=='running')await equalizer.context.resume();
 if(equalizer.context.state!=='running')throw Error('Audio processing is paused by the browser.');
}
function refreshEqualizerStatus(){
 if(typeof playbackInspectorChanged==='function')playbackInspectorChanged();
 const toolbar=$('#playerEqualizer');if(toolbar)toolbar.setAttribute('aria-pressed',String(eqPrefs.enabled));
 const status=$('#eqStatus');if(!status)return;
 const enabled=eqPrefs.enabled;
 let message=!equalizerSupported()?'Equalizer unavailable in this browser.':equalizer.message||(enabled?'Equalizer on. Changes apply as you listen.':'Equalizer off. Your curve is kept for next time.');
 if(typeof videoControlsActive==='function'&&videoControlsActive())message+=' Video audio is unprocessed; switch to Song audio to hear EQ.';
 if(!equalizer.storageOK)message+=' Settings could not be saved; they apply for this session.';
 status.textContent=message;
 $('#eqHeadroomNote').textContent=eqPrefs.headroom?(enabled&&equalizer.context?'Automatic headroom: '+eqDb(-equalizer.headroom)+' to leave room for boosted bands.':'Automatic headroom adjusts the output to leave room for boosted bands when EQ is enabled.'):'Automatic headroom is off. Reduce the preamp if boosted bands sound distorted.';
 $('#eqEnabled').checked=enabled;
 $('#eqPreset').value=eqPresetName();
}
async function setEqualizerEnabled(enabled){
 if(enabled&&!equalizerSupported()){equalizer.message='This browser does not support the equalizer.';refreshEqualizerStatus();return}
 const needsReload=enabled&&!equalizer.cors&&!!audio.getAttribute('src');
 const playing=!audio.paused,position=audio.currentTime||0,attempt=playbackAttempt,session=auth;
 eqPrefs.enabled=enabled;equalizer.message='';saveEqualizer();
 try{
  if(enabled){
   // Resume inside this user gesture, before a stream reload or any awaited work.
   createEqualizerGraph();const ready=resumeEqualizer();
   if(needsReload&&current&&auth){resumePosition=position;assignStream()}
   const serial=streamSerial;await ready;
   if(attempt!==playbackAttempt||session!==auth||serial!==streamSerial)return;
   if(needsReload&&playing&&current&&auth)await playSource(attempt);
  }else applyEqualizer();
 }catch{if(attempt===playbackAttempt&&session===auth)await recoverEqualizerPlayback(attempt,playing)}
 refreshEqualizerStatus();
}
async function recoverEqualizerPlayback(attempt,resume=true){
 if(!equalizer.cors&&!equalizer.source&&!eqPrefs.enabled)return false;
 if(attempt!==playbackAttempt)return false;
 const position=resumePosition||audio.currentTime||0;
 eqPrefs.enabled=false;saveEqualizer();
 equalizer.message='EQ could not process this stream. Switched back to normal audio. Jellyfin’s audio stream must allow cross-origin access (CORS) for EQ.';
 if(equalizer.source){equalizer.source.disconnect();equalizer.source=null;replaceSongAudio()}
 equalizer.cors=false;audio.removeAttribute('crossorigin');applyEqualizer();
 refreshEqualizerStatus();toast('Equalizer turned off. Retrying normal audio.');
 if(current&&auth){resumePosition=position;assignStream();if(resume)await playSource(attempt)}
 return true;
}
function openEqualizer(){
 const supported=equalizerSupported();
 modal(`<div id="equalizerSettings"><h2>Equalizer</h2><p>Shape your song audio. Settings are saved in this browser and do not change your Jellyfin files.</p><label class="eq-switch"><input type="checkbox" id="eqEnabled" ${eqPrefs.enabled?'checked':''} ${supported?'':'disabled'}> Enable equalizer</label><label for="eqPreset">Preset</label><select id="eqPreset">${Object.keys(eqPresets).map(name=>`<option>${name}</option>`).join('')}<option value="Custom" disabled>Custom</option></select><div class="eq-bands">${eqFrequencies.map((hz,i)=>`<div class="eq-band"><label for="eqBand${i}">${hz<1000?hz+' Hz':hz/1000+' kHz'}</label><output id="eqValue${i}" for="eqBand${i}">${eqDb(eqPrefs.bands[i])}</output><input id="eqBand${i}" data-eq-band="${i}" type="range" min="-12" max="12" step="0.5" value="${eqPrefs.bands[i]}" aria-valuetext="${eqDb(eqPrefs.bands[i])}"></div>`).join('')}</div><div class="eq-band eq-preamp"><label for="eqPreamp">Preamp</label><output id="eqPreampValue" for="eqPreamp">${eqDb(eqPrefs.preamp)}</output><input id="eqPreamp" type="range" min="-12" max="0" step="0.5" value="${eqPrefs.preamp}" aria-valuetext="${eqDb(eqPrefs.preamp)}"></div><label class="eq-switch"><input id="eqHeadroom" type="checkbox" ${eqPrefs.headroom?'checked':''}> Automatic headroom</label><p id="eqHeadroomNote"></p><p id="eqStatus" role="status"></p><div class="eq-footer"><button class="chip" id="eqReset">Reset to flat</button><button class="chip" id="eqSettings">Back to settings</button><button class="primary" id="eqDone">Done</button></div></div>`);
 const update=()=>{equalizer.message='';applyEqualizer();saveEqualizer();refreshEqualizerStatus()};
 $('#eqEnabled').onchange=e=>{setEqualizerEnabled(e.target.checked)};
 $('#eqPreset').onchange=e=>{if(!eqPresets[e.target.value])return;eqPrefs.bands=[...eqPresets[e.target.value]];update();openEqualizer()};
 $('#equalizerSettings').oninput=e=>{const i=e.target.dataset.eqBand;if(i===undefined)return;eqPrefs.bands[Number(i)]=eqNumber(Number(e.target.value),-12,12);const value=eqDb(eqPrefs.bands[Number(i)]);$('#eqValue'+i).textContent=value;e.target.setAttribute('aria-valuetext',value);update()};
 $('#eqPreamp').oninput=e=>{eqPrefs.preamp=eqNumber(Number(e.target.value),-12,0);$('#eqPreampValue').textContent=eqDb(eqPrefs.preamp);e.target.setAttribute('aria-valuetext',eqDb(eqPrefs.preamp));update()};
 $('#eqHeadroom').onchange=e=>{eqPrefs.headroom=e.target.checked;update()};
 $('#eqReset').onclick=()=>{eqPrefs.bands=[...eqPresets.Flat];eqPrefs.preamp=0;eqPrefs.headroom=true;update();openEqualizer()};
 $('#eqSettings').onclick=()=>openSettings('playback');$('#eqDone').onclick=()=>dialog.close();refreshEqualizerStatus();
}
document.addEventListener('click',e=>{if(e.target.closest('#settingsEqualizer, #playerEqualizer'))openEqualizer()});
refreshEqualizerStatus();
