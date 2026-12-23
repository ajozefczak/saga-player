const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=name=>fs.readFileSync(path.join(__dirname,'../web',name+'.js'),'utf8');
const C=vm.runInNewContext(src('catalog')+';SagaCatalog');
const song=(Id,Name,artist='Band')=>({Id,Name,Artists:[artist]});
const items=[song('1','Echo'),song('2','Echo (Live at Wembley)'),song('3','Echo - 2020 Remaster'),song('4','Echo','Someone'),song('5','Echoes'),song('6','Echo (Part II)')];
test('matching requires artist and base title; distinct works and covers stay separate',()=>{
  const idx=C.relations(items,{});
  assert.equal(idx.group(items[0]).length,3);
  assert.equal(idx.group(items[3]).length,1);
  assert.equal(idx.group(items[5]).length,1);
  assert.equal(C.relations([song('x','Song',''),song('y','Song','')],{}).group({Id:'x'}).length,1);
});
test('manual links, separation and preference apply without changing source records',()=>{
  const idx=C.relations(items,{links:[['1','4']],detached:['2'],preferred:['4']});
  assert.equal(idx.group(items[0]).length,3);
  assert.equal(idx.group(items[1]).length,1);
  assert.equal(idx.collapse(items,true)[0].Id,'4');
  assert.equal(idx.collapse(items,false)[0].Id,'1');
  assert.equal(items[0].Name,'Echo');
});
test('genre tiles deduplicate metadata and include album-only tags',()=>{
  const album={Id:'album',Genres:['Metal','metal','Rock'],ProductionYear:1997};
  const s={...items[0],AlbumId:album.Id};
  const genres=C.genres([s],[album]);assert.equal(genres.length,2);
  assert.equal(genres[0].songs.length,1);assert.equal(genres[0].albums.size,1);
  const x=C.withAlbum(s,album);
  assert(C.isLive(items[1]));assert(!C.isLive(x));
  assert(C.accepts(x,{genre:'METAL',artist:'band',from:'1990',to:'1999'}));
  assert(!C.accepts(x,{only:'on'}));assert(!C.accepts(s,{to:'1999'}));
  assert(!C.accepts(x,{live:'on'}));assert(C.accepts({...items[1],video:{}},{live:'on',only:'on'}));
});
test('channels follow the collection, combine subgenres and count each recording once',()=>{
  const pool=['Metal','symphonic metal','Power Metal','metal'].map((tag,i)=>({Id:i,Genres:[tag,'METAL','Folk']}));
  pool.push({Genres:['Folk']},{Genres:['Shoegaze']},{Genres:['shoegaze']},{Genres:['Pop']});
  assert.equal(C.stations(pool.slice(0,2)).length,0);
  const result=C.stations(pool);
  assert.equal(result.length,2);
  assert.equal(result[0].name,'Saga Folk');assert.equal(result[0].items.length,5);
  assert.equal(result[1].name,'Saga Metal');assert.equal(result[1].items.length,4);
  pool.push({Genres:['Shoegaze']});
  assert.equal(C.stations(pool)[2].name,'Saga Shoegaze');
  assert.equal(C.stations([]).length,0);
});
test('only the eight largest genres appear and a custom channel survives migration and reload',()=>{
  const pool=Array.from({length:12},(_,i)=>({Genres:Array.from({length:i},(_,j)=>'Style '+j)}));
  const top=C.stations(pool);assert.equal(top.length,8);assert.equal(top[0].items.length,11);
  const storage=new Map(),ctx=vm.createContext({auth:{server:'host',user:'one'},document:{addEventListener(){}},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
  vm.runInContext(src('catalog')+src('saga26').replace('return {badge,panel','return {customChannels,save,badge,panel'),ctx);
  const api=vm.runInContext('Saga26',ctx);
  assert.equal(api.customChannels().length,0);
  api.save('channel',{genre:'Jazz'});const old=api.customChannels();
  assert.equal(old[0].genre,'Jazz');
  api.save('channels',[...old,{name:'Live',live:'on'}]);assert.equal(api.customChannels().length,2);
  ctx.auth.user='two';assert.equal(api.customChannels().length,0);
  ctx.auth.user='one';api.save('channels',[]);assert.equal(api.customChannels().length,0);
});
test('channel uses linked video once, keeps alternate takes and standalone videos',()=>{
  const ctx=vm.createContext({songs:items.slice(0,2),albums:[],document:{addEventListener(){}}});
  vm.runInContext(src('catalog')+src('saga26').replace('return {badge,panel','return {channelPool,badge,panel'),ctx);
  const pool=vm.runInContext('Saga26.channelPool',ctx)([
    {...items[0],Id:'v1',video:{id:'v1'},song:items[0]},
    {...items[3],Id:'v2',video:{id:'v2'}}]);
  assert.equal(pool.length,3);assert.equal(pool[0].video.id,'v1');
  assert(!pool[1].video);assert.equal(pool[2].video.id,'v2');
});

test('TV releases old media, announces next artist, uses Canvas and restores interrupted audio',()=>{
  let screen,stage,media,restored=false,disposed=0;
  const node=()=>({classList:{add(){},remove(){},toggle(){}},addEventListener(){},removeAttribute(){},load(){},pause(){this.paused=true},play(){this.paused=false;return Promise.resolve()}});
  const audio={...node(),paused:false,volume:.7,play(){restored=true;return Promise.resolve()}};
  const document={addEventListener(){},removeEventListener(){},body:{append(){}},createElement(){
    const controls=[node(),node(),node(),node()];
    stage={...node(),set innerHTML(html){this.html=html;media=node()},querySelector(q){return q==='.tv-media'?media:node()}};
    screen={...node(),querySelector:()=>stage,querySelectorAll:()=>controls,showModal(){this.open=true},close(){this.open=false;this.onclose()},remove(){}};
    return screen;
  }};
  const ctx=vm.createContext({document,auth:{},current:{},audio,mediaForControls:()=>audio,videoOpen:false,
    view:'videos',needConnection:()=>false,art:()=>'',esc:String,clearTimeout,videoFrameUrl:()=>'/video',
    streamUrl:()=>'/audio',tvCanvas:()=>()=>disposed++,$:()=>({value:'skip redraw'})});
  vm.runInContext(src('catalog')+src('saga26').replace('return {badge,panel','return {broadcast,badge,panel'),ctx);
  vm.runInContext('Saga26.broadcast',ctx)([{...items[0],video:{kind:'jellyfin'}},items[3]],'Test TV',true);
  assert(audio.paused);assert.equal(media.src,'/video');assert.match(stage.html,/UP NEXT · Someone/);
  const old=media;media.onended();assert(old.paused);assert.equal(media.src,'/audio');
  screen.close();assert(restored);assert.equal(disposed,1);
});
