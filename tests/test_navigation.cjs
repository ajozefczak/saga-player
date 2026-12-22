const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const code=require('node:fs').readFileSync(require('node:path').join(__dirname,'../web/navigation.js'),'utf8');
test('back/forward restore search and album state; branching and account changes invalidate history',async()=>{
  const nodes={},$=s=>nodes[s]??={value:'',scrollTop:0};
  const ctx=vm.createContext({$,auth:{user:'A'},view:'home',document:{addEventListener(){}},
    render(){ctx.render.capture()},clearTimeout,artistRequest:0,albumRequest:0,creditRequest:0,playlistRequest:0,
    searchFilters:{type:'all'},searchLimits:{},searchSignature:'',selectedMix:'',journalMonth:'',shelfFilter:'',
    window:{scrollY:0,scrollTo(x,y){this.scrollY=y}}});
  vm.runInContext(code,ctx);
  const back=$('#sagaBack'),next=$('#sagaForward');
  assert(back.disabled);
  $('#search').value='Night';ctx.render();$('#search').value='Nightwish';ctx.searchFilters.type='albums';ctx.render();
  ctx.window.scrollY=380;
  $('#search').value='';ctx.view='album';ctx.albumPage={item:{Id:'one'}};ctx.render();
  ctx.albumPage={item:{Id:'two'}};ctx.render();
  await back.onclick();assert.equal(ctx.albumPage.item.Id,'one');
  await back.onclick();assert.equal($('#search').value,'Nightwish');assert.equal(ctx.window.scrollY,380);
  assert.equal(ctx.searchFilters.type,'albums');await back.onclick();assert(back.disabled);
  await next.onclick();assert.equal($('#search').value,'Nightwish');
  $('#search').value='';ctx.view='favorites';ctx.render();assert(next.disabled);
  ctx.auth={user:'B'};ctx.view='home';ctx.render();assert(back.disabled&&next.disabled);
});
