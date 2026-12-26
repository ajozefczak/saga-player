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
