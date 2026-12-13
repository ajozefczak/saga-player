// Run with node --test tests/test_canvas.cjs
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const code=require('node:fs').readFileSync(require('node:path').join(__dirname,'../web/canvas.js'),'utf8');
function fixture(){
  const nodes={},events={},storage=new Map(),frames=new Map();
  let next=0,refresh;
  function element(){
    const children={},classes=new Set();
    return {isConnected:true,paused:true,duration:120,currentTime:0,
      classList:classes,querySelector:s=>children[s]??=element(),
      append(v){this.last=v},addEventListener(){},setAttribute(){},removeAttribute(){},load(){},
      play(){this.paused=false;return Promise.resolve()},pause(){this.paused=true},remove(){this.isConnected=false}};
  }
  const $=s=>nodes[s]??=element(),dialog=element(),player=element();
  player.classList.contains=()=>true;
  dialog.close=()=>dialog.open=false;
  const ctx=vm.createContext({$,dialog,player,auth:{server:'host',user:'one',token:'SECRET'},
    current:{Id:'song',Name:'Title'},audio:{paused:false,currentTime:23},videoOpen:false,
    musicVideo:{currentTime:84.4},videoLink:{kind:'jellyfin',id:'movie',offset:17},
    document:{createElement:element,addEventListener(){}},
    MutationObserver:class{constructor(fn){refresh=fn}observe(){}},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    modal:()=>{dialog.open=true;nodes['.canvas-editor']=element()},
    requestAnimationFrame:fn=>{frames.set(++next,fn);return next},cancelAnimationFrame:id=>frames.delete(id),
    listenToSongAudio:(name,fn)=>events[name]=fn,videoFrameUrl:()=>'/video?api_key=SECRET',
    linkedVideo:()=>ctx.videoLink,closeMusicVideo:()=>ctx.videoOpen=false,toast(){},esc:String,time:String});
  vm.runInContext(code,ctx);
  const control=s=>$('.canvas-editor').querySelector(s);
  function open(){
    $('#canvasFromVideo').onclick();
    const preview=control('video');
    preview.onloadedmetadata();
    return preview;
  }
  return {ctx,$,control,open,refresh,storage,frames,events};
}
test('preview, save, loop, pause, resume and remove without seeking song audio',()=>{
  const {ctx,$,control,open,storage,events,frames}=fixture();
  const preview=open();
  assert.equal(preview.currentTime,84.4);
  control('[data-back]').onclick();
  control('[data-duration]').value=3;
  control('[data-duration]').oninput();
  assert.equal(preview.currentTime,84.3);
  assert.equal(preview.muted,true);
  control('[data-save-clip]').onclick();
  assert.equal(preview.isConnected,false);
  assert.equal(storage.size,1);
  assert(![...storage.values()][0].includes('SECRET'));
  const v=$('#now > .art').last;
  v.onloadedmetadata();
  assert.equal(v.muted,true);
  v.currentTime=87.31;v.ontimeupdate();
  assert.equal(v.currentTime,84.3);
  ctx.audio.paused=true;events.pause();assert(v.paused);assert.equal(frames.size,0);
  ctx.audio.paused=false;events.playing();assert(!v.paused);
  $('#canvasEdit').onclick();control('[data-remove]').onclick();
  assert.equal(storage.size,0);assert(!v.isConnected);assert.equal(ctx.audio.currentTime,23);
});
test('account changes and full video release the cover, stale edits cannot be saved',()=>{
  const {ctx,$,control,open,refresh,storage}=fixture();
  open();control('[data-save-clip]').onclick();
  const cover=$('#now > .art'),v=cover.last;
  ctx.videoOpen=true;refresh();assert(!v.isConnected);
  ctx.videoOpen=false;refresh();assert.notEqual(cover.last,v);
  ctx.auth={server:'host',user:'another'};refresh();assert(!cover.last.isConnected);
  open();ctx.current={Id:'other'};control('[data-save-clip]').onclick();refresh();
  assert.equal(storage.size,1);assert(!ctx.dialog.open);
});
test('short sources clamp selection and local files never enter persistent storage',()=>{
  const {ctx,control,$,storage}=fixture();
  ctx.videoLink={kind:'local',file:{},name:'test.webm'};
  $('#canvasFromVideo').onclick();
  const v=control('video');v.duration=2.45;v.onloadedmetadata();
  assert.equal(v.currentTime,1.4);
  control('[data-save-clip]').onclick();assert.equal(storage.size,0);
  const cover=$('#now > .art').last;
  cover.onerror();assert(cover.hidden);
});

test('sidebar follows playback and reuses the loop across redraws and expansion',()=>{
  const {ctx,$,control,open,refresh,frames}=fixture();
  const panel=$('#nowPlayingPanel');
  ctx.player.classList.contains=()=>false;
  panel.hidden=true;
  open();control('[data-save-clip]').onclick();
  assert.equal($('#npExpand').last,undefined);
  panel.hidden=false;refresh();
  const v=$('#npExpand').last;
  v.onloadedmetadata();
  assert(!v.classList.has('canvas-ready'));
  v.onseeked();assert(v.classList.has('canvas-ready')&&v.muted);
  v.currentTime+=.3;
  const position=v.currentTime;
  const replacement=$('new artwork');
  ctx.$=s=>s==='#npExpand'?replacement:$(s);
  refresh();assert.equal(replacement.last,v);
  ctx.player.classList.contains=()=>true;panel.hidden=true;refresh();
  assert.equal($('#now > .art').last,v);
  assert.equal(v.currentTime,position);assert.equal(frames.size,1);
  ctx.player.classList.contains=()=>false;panel.hidden=false;refresh();
  panel.hidden=true;refresh();assert(!v.isConnected);assert.equal(frames.size,0);
  panel.hidden=false;refresh();
  const retry=replacement.last;
  retry.onloadedmetadata();retry.onplaying();retry.onerror();
  assert(retry.hidden);assert.equal(frames.size,0);
  ctx.current={Id:'no-canvas'};refresh();
  assert(!retry.isConnected);assert.equal(replacement.last,retry);
});
