const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=name=>fs.readFileSync(path.join(__dirname,'../web',name+'.js'),'utf8');
const listening=src('listening'),discovery=src('discovery');
const normalizeLyrics=listening.slice(listening.indexOf('function normalizeLyrics('),listening.indexOf('function lyricIndexAt('));
const fold=discovery.slice(discovery.indexOf('const fold='),discovery.indexOf('function discoveryNav('));
const reply=lines=>({Metadata:{},Lyrics:lines.map(Text=>({Text}))});
function fixture(lyrics){
  const calls=[];
  const ctx=vm.createContext({auth:{server:'host',user:'one'},document:{addEventListener(){}},$:()=>null,esc:String,
    songs:Object.keys(lyrics).map(Id=>({Id,Name:Id,HasLyrics:true})),
    api:async url=>{const id=url.split('/')[2];calls.push(id);const v=lyrics[id];if(v instanceof Error)throw v;return reply(v)}});
  vm.runInContext(normalizeLyrics+fold+src('lyrics-search')+';globalThis.S=SagaLyrics',ctx);
  return {ctx,calls,S:ctx.S,ids:q=>[...ctx.S.search(q).entries()].sort((a,b)=>a[1].rank-b[1].rank).map(x=>x[0])};
}
test('a remembered line finds the song despite case, punctuation, accents and line breaks',async()=>{
  const f=fixture({river:['The boat sinks','Sink, drown, deeper down','Nobody sings'],exact:['We go down','deeper down, tonight'],polish:['Zażółć gęślą jaźń','Don’t łap mnie'],other:['Sun on the hill']});
  await f.S.sync();
  assert.deepEqual(f.ids('down deeper down.'),['exact','river']);
  assert.deepEqual(f.ids('ZAZOLC gesla'),['polish']);
  assert.deepEqual(f.ids("dont lap"),['polish']);
  assert.deepEqual(f.ids('sun on the hi'),['other']);
  assert.deepEqual(f.ids('su'),[]);assert.deepEqual(f.ids(''),[]);assert.deepEqual(f.ids('?!'),[]);
  assert.equal(f.S.search('down deeper down').get('exact').text,'We go down / deeper down, tonight');
});
test('one wrong word is forgiven only in a longer line and only without better matches',async()=>{
  const f=fixture({a:['walking over frozen fields'],b:['walking over golden fields']});
  await f.S.sync();
  assert.deepEqual(f.ids('walking over frozen fields'),['a']);
  assert.deepEqual(f.ids('walking over silver fields').sort(),['a','b']);
  assert.deepEqual(f.ids('silver fields'),[]);
});
test('only songs with lyrics are read, once, and an upload is read again',async()=>{
  const lyrics={a:['first words'],b:['second words']},f=fixture(lyrics);
  f.ctx.songs.push({Id:'none',Name:'none',HasLyrics:false});
  await f.S.sync();await f.S.sync();
  assert.deepEqual(f.calls.sort(),['a','b']);
  lyrics.a=['replaced text'];await f.S.changed({Id:'a'});
  assert.deepEqual(f.ids('replaced text'),['a']);assert.deepEqual(f.ids('first words'),[]);
});
test('a failed read is retried on the next sync and accounts stay separate',async()=>{
  const lyrics={a:Error('offline')},f=fixture(lyrics);
  await f.S.sync();assert.deepEqual(f.ids('some words'),[]);
  lyrics.a=['some words'];await f.S.sync();assert.deepEqual(f.ids('some words'),['a']);
  f.ctx.auth={server:'host',user:'two'};assert.deepEqual(f.ids('some words'),[]);
});
