const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const code=fs.readFileSync(require('node:path').join(__dirname,'../web/room-gesture.js'),'utf8');
function fixture(){
 const rect={left:300,top:100,right:500,bottom:300,width:200,height:200};
 const classes=()=>({add(){},remove(){},toggle(){}});
 const source={isConnected:true,classList:classes(),releasePointerCapture(){},getBoundingClientRect:()=>rect};
 const deck={isConnected:true,classList:classes(),getBoundingClientRect:()=>rect};
 const ghost={style:{},remove(){this.removed=true}};
 const state={selected:'a',busy:false};const calls=[];
 const ctx=vm.createContext({document:{querySelector:()=>deck,body:{classList:classes()},addEventListener(){}},window:{addEventListener(){}},matchMedia:()=>({matches:true}),auth:{},view:'room',listeningRoom:state,playbackAttempt:4,roomPlaceAlbum:(...x)=>calls.push(x),Date});
 vm.runInContext(code,ctx);
 ctx.g={source,ghost,origin:rect,id:'a',session:ctx.auth,state,attempt:4,pointer:1};
 vm.runInContext('roomVinylGesture=g',ctx);
 return {ctx,calls,ghost,state};
}
test('valid drop plays once and cleans floating record',async()=>{const f=fixture();await vm.runInContext('finishRoomVinyl(true)',f.ctx);await vm.runInContext('finishRoomVinyl(true)',f.ctx);assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0],['a','play']);assert.ok(f.ghost.removed)});
for(const [name,change] of [['cancel',()=>{}],['different account',f=>f.ctx.auth={}],['left room',f=>f.ctx.view='albums'],['new playback',f=>f.ctx.playbackAttempt++],['different sleeve',f=>f.state.selected='b'],['busy',f=>f.state.busy=true]])test(name+' does not start playback',async()=>{const f=fixture();change(f);await vm.runInContext(`finishRoomVinyl(${name!=='cancel'})`,f.ctx);assert.equal(f.calls.length,0);assert.ok(f.ghost.removed)});
test('only points inside turntable qualify',()=>{const f=fixture();assert.ok(vm.runInContext('roomVinylTarget(400,200)',f.ctx));assert.equal(vm.runInContext('roomVinylTarget(299,200)',f.ctx),null)});
