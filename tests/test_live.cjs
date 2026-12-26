const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=name=>fs.readFileSync(path.join(__dirname,'../web',name+'.js'),'utf8');
const M=vm.runInNewContext(src('live-model')+';LiveModel');
test('TXT setlists work past one hour and retain subsecond boundaries',()=>{
 const rows=M.parse('0:00 Intro\r\n5:30.250 First song\n01:12:34 Finale',4800);
 const parts=M.clips({Id:'a',RunTimeTicks:4800e7},rows);
 assert.equal(parts[0].end,330.25);assert.equal(parts[2].start,4354);assert.equal(parts[2].end,4800);
 assert.equal(M.at(parts,330.249),0);assert.equal(M.at(parts,330.25),1);
 assert.equal(M.parseTime(M.clock(4354.25)),4354.25);
});
test('invalid, unordered and overlapping times never replace a setlist',()=>{
 for(const bad of ['','0:60 invalid','0:05 first\n0:04 second','0:01 a\n0:01 b','00:01','0:30 past'])assert.throws(()=>M.parse(bad,30));
});
test('Jellyfin chapter ticks and optional thumbnails',()=>{
 const rows=M.chapters({Chapters:[{StartPositionTicks:0,Name:'Intro'},{StartPositionTicks:87e7,Name:'Live',ImageTag:'img'}]});
 assert.equal(rows[1].image,1);assert.equal(rows[1].start,87);assert(!M.musical({type:'Speech'}));
});
test('only saved musical clips enter TV and linked recordings stay with their account',async()=>{
 const store=new Map(),session={server:'host',user:'one'};
 store.set('saga-live-v1:'+JSON.stringify(['host','one']),JSON.stringify({library:'dedicated',edits:{v:[{type:'Speech',name:'Intro',start:0},{type:'Song',name:'A',start:13,song:'a'}]}}));
 const ctx=vm.createContext({document:{addEventListener(){}},auth:session,localStorage:{getItem:k=>store.get(k)},view:'albums',dialog:{},current:null,
 allItems:async q=>{assert.equal(q.ParentId,'dedicated');return [{Id:'v',Name:'Show',Artists:['Band'],RunTimeTicks:150e7}]}});
 const live=vm.runInContext(src('catalog')+src('live-model')+src('live')+';SagaLive',ctx);
 await live.load();assert.equal(live.tv().length,1);assert.equal(live.tv()[0].segment.end,150);
 assert.equal(live.linked({Id:'a'}).length,1);
 ctx.auth={...session,user:'two'};await live.load();assert.equal(live.tv().length,0);assert.equal(live.linked({Id:'a'}).length,0);
});

test('music-only filters mixed sets, seeks past speech and steps back over crowd breaks',()=>{
 const rows=['Intro','Song','Speech','Audience','Instrumental','Encore','Outro'].map((type,start)=>({type,start}));
 assert.equal(M.canFilter(rows),true);
 assert.equal(M.canFilter([]),false);
 assert.equal(M.canFilter(rows.filter(M.musical)),false);
 assert.equal(M.canFilter([{type:'Speech'}]),false);
 assert.equal(M.musicIndex(rows,0),1);
 assert.equal(M.musicIndex(rows,M.at(rows,2.4)+1),4);
 assert.equal(M.musicIndex(rows,3,-1),1);
 assert.equal(M.musicIndex(rows,0,-1),-1);
 assert.equal(M.musicIndex(rows,5),5);
 assert.equal(M.musicIndex(rows,6),-1);
});

test('offline pins prefer explicit markers over the viewport and preserve zero',()=>{
 const find=q=>M.locations(q,[])[0];
 const marker=find('https://maps.google.com/maps/place/X/@51.4,1.3,15z/data=!3d52.2!4d-0.8');
 assert.equal(marker.lat,52.2);assert.equal(marker.lon,-0.8);
 assert.equal(find('https://www.openstreetmap.org/#map=14/51.5/-0.1').viewport,true);
 assert.equal(find('https://maps.google.com/?q=0%2C-1').lat,0);
 assert.equal(find('https://maps.app.goo.gl/example'),undefined);
 assert.equal(find('91, 1'),undefined);
 assert.equal(M.point('',0),null);
});
test('offline locations match Polish spelling, reuse pins and exclude private notes',()=>{
 const saved={place:'Łąka',address:'Długa 12',city:'Łódź',lat:'51.8',lon:'19.4',story:'private'};
 const matches=M.locations('dluga 12',[saved,saved]);
 assert.equal(matches.length,1);assert.equal(matches[0].place,'Łąka');
 assert.equal(matches[0].story,undefined);
 assert.equal(M.locations('Laka',[{...saved,pinSource:'city'}])[0].center,true);
 assert.equal(M.locations('Lodz',[])[0].center,true);
 assert.equal(M.locations('dluga 12',[]).length,0);
});

test('pick concert chapters or bookmark intervals by label without changing other parts',async()=>{
 const data={library:'shows',marks:{a:[{label:'Guitar solo',t:52}],b:[{label:'Opening',t:5},{label:'Encore',t:100}]}};
 const ctx=vm.createContext({document:{addEventListener(){}},auth:{server:'host',user:'one'},localStorage:{getItem:()=>JSON.stringify(data),setItem:(_,s)=>Object.assign(data,JSON.parse(s))},view:'albums',dialog:{},current:null,
 allItems:async()=>[{Id:'a',Name:'Show',RunTimeTicks:120e7,Chapters:[{Name:'Intro',StartPositionTicks:0},{Name:'Song',StartPositionTicks:20e7}]},{Id:'b',Name:'Live',RunTimeTicks:110e7}]});
 const live=vm.runInContext(src('catalog')+src('live-model')+src('live').replace('return {draw,load','return {searchableParts,draw,load')+';SagaLive',ctx);
 await live.load();
 const chapter=live.searchableParts(live.find('a'))[1],mark=live.searchableParts(live.find('b'))[0];
 assert.equal(chapter.aliases[0],'Guitar solo');assert.equal(chapter.start,20);
 assert.equal(mark.end,100);
 assert.ok(live.linkPart(chapter,'song'));assert.ok(live.linkPart(mark,'song'));
 assert.equal(live.linked({Id:'song'}).length,2);
 assert.equal(data.edits.a[0].name,'Intro');assert.equal(data.marks.b[1].song,undefined);
 assert.ok(live.linkPart(live.linked({Id:'song'})[0],null));
 assert.equal(live.linked({Id:'song'}).length,1);
});

test('linked concert video keeps absolute start separate from the sync offset and stops at the part boundary',()=>{
 const video={duration:7200,currentTime:0,readyState:2,paused:false,pause(){this.paused=true},addEventListener(){}};
 const audio={duration:220,currentTime:15,paused:false,pause(){}};
 const ctx=vm.createContext({document:{addEventListener(){}},listenToSongAudio(){},$:id=>id==='#musicVideo'?video:{},audio,auth:{},current:{Id:'s'},repeat:false,next(){ctx.advanced=true}});
 vm.runInContext(src('video')+`;videoOpen=true;videoSession=auth;videoSong=current;videoLink={segment:{start:4100,end:4300},offset:2};syncMusicVideo(true)`,ctx);
 assert.equal(video.currentTime,4117);
 video.currentTime=4125;ctx.restoreSongFromVideo(false);
 assert.equal(audio.currentTime,23);
 audio.currentTime=201;ctx.syncMusicVideo(true);
 assert.ok(video.paused&&video.currentTime<4300);
 video.currentTime=4300;vm.runInContext("videoMode='video';checkPartBounds()",ctx);
 assert.equal(video.currentTime,4100);assert.ok(ctx.advanced);
});

test('unified search keeps local matches when video results are empty or out of order',async()=>{
 const pending=[],tasks=[];
 function node(){
  return {children:[],dataset:{},isConnected:true,append(...children){this.children.push(...children)},
   replaceChildren(){for(const child of this.children){child.isConnected=false;child.replaceChildren()}this.children=[]}};
 }
 const ctx=vm.createContext({document:{addEventListener(){},createElement:node},listenToSongAudio(){},
  $:()=>({addEventListener(){}}),auth:{user:'one'},setTimeout:fn=>tasks.push(fn),clearTimeout(){},
  api:()=>new Promise(resolve=>pending.push(resolve)),esc:String,
  SagaLive:{load:async()=>{},find:()=>null,pickPart:(out,song,link,q)=>{out.textContent='Concert '+q}}});
 vm.runInContext(src('video'),ctx);
 const input={value:'first'},host=node();
 ctx.bindMediaSearch(input,host,{},()=>{},{recordings:q=>'Song '+q});
 const first=tasks.shift()(),old=host.children[1].children[1];
 input.value='second';input.oninput();
 const second=tasks.shift()();
 pending[1]({Items:[]});await second;
 pending[0]({Items:[{Id:'v',Name:'first'}]});await first;
 assert.equal(old.innerHTML,undefined);
 assert.equal(host.children[0].children[1].innerHTML,'Song second');
 assert.equal(host.children[1].children[1].innerHTML,'');
 assert.equal(host.children[2].children[1].textContent,'Concert second');
});

test('shared video choices preserve legacy defaults, per-take timing and account boundaries',async()=>{
 const auth={server:'host',user:'one'},song={Id:'track'},store=new Map();
 const key='saga-videos-v1:host:one';
 store.set(key,JSON.stringify({track:{kind:'jellyfin',id:'official',name:'Official',offset:3}}));
 store.set('saga-live-v1:'+JSON.stringify(['host','one']),JSON.stringify({library:'concerts'}));
 const ctx=vm.createContext({document:{addEventListener(){}},listenToSongAudio(){},$:()=>({addEventListener(){}}),
  auth,view:'albums',dialog:{},current:null,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
  allItems:async()=>[{Id:'show',Name:'Tour',RunTimeTicks:120e7,Chapters:[{Name:'Song',StartPositionTicks:0},{Name:'Encore',StartPositionTicks:60e7}]}]});
 const live=vm.runInContext(src('catalog')+src('live-model')+src('live')+src('video')+';SagaLive',ctx);
 await live.load();
 const choices=()=>ctx.videoChoices(song);
 assert.equal(choices()[0].offset,3);
 for(const t of [0,60])assert.ok(live.linkPart(live.partAt('show',t),song.Id));
 assert.equal(choices().length,3);assert.equal(choices()[0].id,'official');
 ctx.saveVideoLink(song,choices()[2],auth);
 assert.equal(choices()[0].segment.start,60);
 ctx.saveVideoLink(song,{...choices()[1],offset:-2},auth,'timing');
 ctx.saveVideoLink(song,{kind:'jellyfin',id:'official'},auth,'add');
 vm.runInContext('videoLibrary=null',ctx);
 assert.equal(choices().length,3);assert.equal(choices()[0].segment.start,60);
 assert.equal(choices()[1].offset,-2);
 ctx.saveVideoLink(song,choices()[0],auth,'remove');
 assert.equal(live.linked(song).length,1);assert.equal(choices()[0].id,'official');
 ctx.auth={...auth,user:'two'};assert.equal(choices().length,0);
 ctx.auth=auth;await live.load();assert.equal(choices().length,2);
});

test('Saga TV separates concert defaults from videos and retains alternate takes and audio fallback',async()=>{
 const auth={server:'host',user:'one'},store=new Map(),songs=['s','audio'].map(Id=>({Id,Name:Id,Artists:['Band'],RunTimeTicks:180e7}));
 const library=[{Id:'gig',Name:'Tour',Artists:['Band'],RunTimeTicks:500e7},{Id:'show',Name:'Festival',RunTimeTicks:300e7}];
 store.set('saga-live-v1:'+JSON.stringify(['host','one']),JSON.stringify({library:'concerts',
  edits:{show:[{start:0,name:'Intro',type:'Speech'},{start:20,name:'Live',type:'Song',song:'s'}]},
  marks:{gig:[{label:'Live song',t:100,song:'s'},{label:'Next',t:190}]}}));
 const ctx=vm.createContext({document:{addEventListener(){}},listenToSongAudio(){},$:()=>({addEventListener(){},value:''}),
   auth,songs,albums:[],view:'albums',dialog:{},current:null,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
   allItems:async q=>q.ParentId?library:[library[0],{Id:'official',Name:'Video',RunTimeTicks:200e7}]});
 const {live,tv,air}=vm.runInContext(src('catalog')+src('live-model')+src('live')+src('video')+src('air')+
   src('saga26').replace('return {badge,panel','return {videos,channelPool,badge,panel')+';({live:SagaLive,tv:Saga26,air:Air})',ctx);
 await live.load();
 for(const id of ['alternate','official','bonus','official'])ctx.saveVideoLink(songs[0],{kind:'jellyfin',id,name:id},auth);
 ctx.saveVideoLink(songs[0],ctx.videoChoices(songs[0]).find(v=>v.id==='gig'),auth);
 tv.videos();await new Promise(setImmediate);
 const pool=tv.channelPool(tv.videos());
 assert.deepEqual(Array.from(pool,x=>x.Id).sort(),['alternate','audio','bonus','gig:100','official','show:20']);
 assert.equal(pool[0].Id,'official');
 assert.equal(ctx.linkedVideo(songs[0]).id,'gig');
 assert.equal(pool.find(x=>x.Id==='audio').video,undefined);
 const onlyLive=pool.filter(x=>air.accepts(x,{audio:0,clips:0,concerts:1}));
 assert.equal(onlyLive.length,2);
 const slots=air.day({name:'Concert',items:onlyLive.filter(x=>x.Id==='gig:100')},Date.now());
 assert.equal(slots[0].end-slots[0].start,90);
});

test('TV source modes select eligible performances before scheduling and preserve song fallback',()=>{
 const air=vm.runInNewContext(src('catalog')+src('air')+';Air');
 const song={Id:'studio',Name:'Title',RunTimeTicks:240e7};
 const clip={Id:'video',Name:'Title',song,video:{id:'video'},RunTimeTicks:200e7};
 const live={Id:'show:900',Name:'Title',Album:'Show · Live',video:{id:'show'},segment:{song:song.Id,start:900,end:1020}};
 const audio={...song,song},other={Id:'other',Name:'Other',song:{Id:'other'}};
 const ids=(items,r)=>Array.from(air.select(items,r),x=>x.Id);
 const pool=[other,live,clip];
 assert.deepEqual(ids(pool),['other','video']);
 assert.deepEqual(ids(pool,{source:'official'}),['video']);
 assert.deepEqual(ids(pool,{source:'preferLive'}),['other','show:900']);
 assert.deepEqual(ids(pool,{source:'mix'}),['other','show:900','video']);
 assert.deepEqual(ids(pool,{source:'preferLive',concerts:0}),['other','video']);
 assert.deepEqual(ids(pool,{clips:0,only:'on'}),['show:900']);
 assert.deepEqual(ids(pool,{clips:0,concerts:0}),['other','studio']);
 assert.deepEqual(ids(pool,{clips:0,concerts:0,only:'on'}),[]);
 assert.deepEqual(ids(pool,{clips:0,concerts:0,audio:0}),[]);
 assert.deepEqual(ids([audio,live],{concerts:0}),['studio']);
 assert.deepEqual(ids([audio,live],{source:'official'}),[]);
 assert.deepEqual(ids([audio,live],{source:'mix'}),['studio','show:900']);
 const slots=air.day({name:'Fallback',items:air.select([audio,live])},Date.now());
 assert.equal(slots[0].item.Id,'show:900');
 assert.equal(slots[0].end-slots[0].start,120);
});
