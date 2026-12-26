const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const src=name=>require('node:fs').readFileSync(require('node:path').join(__dirname,'../web/'+name+'.js'),'utf8');
const A=vm.runInNewContext(src('catalog')+src('air')+';Air');
const day=new Date(2026,11,26,0).getTime();
const songs=['A','B','C','D'].map((a,i)=>({Name:'Song '+i,Id:a,Artists:[a],RunTimeTicks:180e7,UserData:{PlayCount:i}}));
const live={Name:'Live',Id:'gig',Artists:['A'],video:{id:'g'},segment:{start:89,end:189}};
test('retuning uses the same item and offset regardless of collection order',()=>{
 const one=A.day({name:'Test',items:songs},day);
 const two=A.day({name:'Test',items:songs.slice().reverse()},day+3600000);
 assert.deepEqual(one,two);
 const t=day/1000+120;
 assert.equal(t-one[A.current(one,t)].start,120);
 assert.equal(A.current(two,day/1000+180),1);
 assert.equal(two.at(-1).end,new Date(2026,11,27,0).getTime()/1000);
});
test('hour rules, segment durations, excluded sources and fallback',()=>{
 const rules={blocks:[{hour:0,program:'Unplugged'},{hour:1,program:'Live After Dark'}]};
 const items=songs.concat(live);
 const entries=A.day({name:'Test',items,rules},day);
 assert.equal(entries[0].program,'Rotation');
 const first=entries.find(x=>x.program==='Live After Dark');
 assert.equal(first.item,live);assert.equal(first.end-first.start,100);
 assert(!A.accepts(live,{concerts:'0'}));assert(A.accepts(live,{only:'on',live:'on'}));
 assert(!A.accepts(songs[0],{audio:'0'}));
});
test('countdown orders by plays, artist gaps and station breaks are respected',()=>{
 const station={name:'Test',items:songs,rules:{program:'The Countdown'}};
 const first=A.day(station,day);
 assert.equal(first[0].item.Id,'A');assert.equal(first[3].item.Id,'D');
 const entries=A.day({...station,breakItem:live,rules:{gap:6}},day);
 assert.equal(entries[5].item,live);
 for(let i=1;i<5;i++)assert.notEqual(entries[i].item.Id,entries[i-1].item.Id);
});
test('all programme formats yield continuous non-empty schedules',()=>{
 for(const program of A.names){
   const list=A.day({name:'Test',items:[...songs,live],rules:{program}},day);
   assert(list.length);
   list.forEach((s,i)=>{assert(s.item&&s.end>s.start);if(i)assert.equal(s.start,list[i-1].end)});
 }
});

test('live player joins mid-performance, restarts and returns to the clock',()=>{
 let tools,media,stage,screen;
 const node=()=>({dataset:{},style:{setProperty(){}},classList:{add(){},remove(){},toggle(){}},insertAdjacentHTML(){},append(){},addEventListener(){},removeAttribute(){},load(){},pause(){},play(){return Promise.resolve()}});
 const document={addEventListener(){},removeEventListener(){},body:{append(){}},createElement(tag){
   if(tag!=='dialog')return node();
   const buttons=[node(),node(),node(),node()];
   tools={...node(),querySelector:node};
   stage={...node(),set innerHTML(value){media=node()},querySelector:q=>q==='.tv-media'?media:node()};
   screen={...node(),querySelector:q=>q==='.tv-stage'?stage:q==='.tv-tools'?tools:node(),querySelectorAll:()=>buttons,showModal(){this.open=true},close(){this.open=false;this.onclose()},remove(){}};
   return screen;
 }};
 const audio={...node(),paused:true,volume:.5};
 const ctx=vm.createContext({document,auth:{},songs:[],current:null,audio,mediaForControls:()=>audio,videoOpen:false,
   view:'songs',needConnection:()=>false,art:()=>'',esc:String,clearTimeout,videoFrameUrl:()=>'/video',SagaLive:{find:()=>live}});
 vm.runInContext(src('catalog')+src('air')+src('saga26').replace('return {badge,panel','return {tune,badge,panel'),ctx);
 vm.runInContext('Date.now=()=>'+(day+42000),ctx);
 vm.runInContext('Saga26.tune',ctx)({name:'Show',items:[live]});
 media.onloadedmetadata();assert.equal(media.currentTime,131);
 const cmd=cmd=>tools.onclick({target:{closest:()=>({dataset:{cmd}})}});
 cmd('start');media.onloadedmetadata();assert.equal(media.currentTime,89);
 cmd('live');media.onloadedmetadata();assert.equal(media.currentTime,131);screen.close();
});
