const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../web/app.js'),'utf8');
function fixture(){
  const nodes={},store=new Map();
  const ctx=vm.createContext({
    auth:{server:'host',user:'one'},albums:[],playlists:[],
    songs:[{Id:'1',Name:'First',UserData:{LastPlayedDate:'2026-01-02'}},
           {Id:'2',Name:'Second',UserData:{IsFavorite:true}}],
    readJournal:()=>[{songId:'2',qualified:true,updated:Date.parse('2026-01-03')}],
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
    $:s=>nodes[s]??={},art:()=>'',esc:String,time:String,artistLinks:()=>'',currentList:[],
    start:(list,i)=>{ctx.played=list[i];ctx.list=list}
  });
  vm.runInContext(source.slice(source.indexOf('function trackRow('),source.indexOf('function moreTracksButton('))+
    source.slice(source.indexOf('function sanctuarySections('),source.indexOf('function renderBase(')),ctx);
  return ctx;
}
test('saved order and visibility are isolated, unknown and duplicate IDs ignored',()=>{
  const c=fixture();
  c.localStorage.setItem(c.sanctuaryKey(),JSON.stringify({order:['songs','bad','songs'],hidden:['daily']}));
  const layout=c.sanctuaryLayout();
  assert.equal(layout.order[0],'songs');assert.equal(layout.order.length,c.sanctuarySections().length);
  assert(!layout.order.includes('bad'));assert(layout.hidden.includes('daily'));
  c.auth.user='two';assert(!c.sanctuaryLayout().hidden.includes('daily'));
  c.localStorage.setItem(c.sanctuaryKey(),'{');assert.equal(c.sanctuaryLayout().order[0],'daily');
});
test('reordered home blocks keep independent queues and global menu indices',()=>{
  const c=fixture();
  c.localStorage.setItem(c.sanctuaryKey(),JSON.stringify({order:['songs','favorites'],hidden:['new']}));
  c.renderSanctuary();
  const html=c.$('#main').innerHTML;
  assert(html.indexOf('From your library')<html.indexOf('Favorite songs'));
  assert(html.includes('data-menu="2"')&&html.includes('data-fav="2"'));
  assert.equal(c.currentList[2].Id,'2');
  const play=s=>c.$('.sanctuary').onclick({target:{closest:()=>({dataset:{sanPlay:s,at:'0'}})}});
  play('favorites');assert.equal(c.list.length,1);assert.equal(c.played.Id,'2');
  play('songs');assert.equal(c.played.Id,'1');
  play('recent');assert.equal(c.played.Id,'2');assert.equal(c.list.length,2);
});
