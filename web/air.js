'use strict';
// A day is a reproducible playlist, with absolute times shared by guide and player.
const Air=(()=>{
 const C=SagaCatalog;
 const names=['Rotation','Artist Takeover','Battle of the Bands','Live After Dark','The Countdown','Through the Years','New Arrivals','Unplugged','Festival Weekend','Midnight Cinema','Forgotten Gems'];
 const type=x=>x.segment?2:x.video?1:0;
 const weights=r=>[Number(r.audio??1),Number(r.clips??1),Number(r.concerts??1)];
 function accepts(x,r){
   if(!weights(r)[type(x)])return false;
   const artists=(r.artist||'').split(';').map(C.norm).filter(Boolean);
   return artists.length?artists.some(artist=>C.accepts(x,{...r,artist})):C.accepts(x,r);
 }
 // Filter first so an excluded source cannot hide an eligible fallback.
 function select(pool,rules={}){
   const mode=rules.source||'preferOfficial';
   const eligible=pool.filter(x=>accepts(x,rules));
   if(mode==='official')return eligible.filter(x=>x.video&&!x.segment);
   const key=x=>x.segment?.song||x.song?.Id;
   // A regular video normally occupies its song's slot in the raw pool.
   if(!rules.only&&!rules.live&&Number(rules.audio??1)>0){
     const present=new Set(eligible.map(key));
     for(const {song,video} of pool){
       if(!video||!song||present.has(song.Id)||!accepts(song,rules))continue;
       eligible.push({...song,song});present.add(song.Id);
     }
   }
   if(mode==='mix')return eligible;
   const liveFirst=mode==='preferLive',best=new Map();
   const priority=x=>!x.video?0:!!x.segment===liveFirst?2:1;
   for(const item of eligible){
     const id=key(item);
     if(id)best.set(id,Math.max(best.get(id)||0,priority(item)));
   }
   return eligible.filter(x=>!key(x)||priority(x)===best.get(key(x)));
 }
 const length=x=>Math.max(1,x.segment?x.segment.end-x.segment.start:(x.RunTimeTicks||x.song?.RunTimeTicks||210e7)/1e7);
 const count=x=>x.UserData?.PlayCount||x.song?.UserData?.PlayCount||0;
 function day(station,stamp){
   const date=new Date(stamp);date.setHours(0,0,0,0);
   let t=+date/1000,seed=0;
   const end=date.setDate(date.getDate()+1)/1000;
   for(const c of station.name+t)seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
   const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
   const r=station.rules||{},w=weights(r),pool=station.items.slice().sort((a,b)=>a.Id.localeCompare(b.Id));
   if(!pool.length)return [];
   const blocks=(r.blocks||[]).slice().sort((a,b)=>b.hour-a.hour);
   const schedule=[],recent=new Map();
   let lastBlock,choices,program,cursor,groups;
   while(t<end){
     const now=new Date(t*1000),hour=now.getHours();
     const block=blocks.find(b=>hour>=b.hour);
     if(!choices||block!==lastBlock){
       lastBlock=block;program=block?.program||r.program||names[0];cursor=0;
       choices=pool.slice();
       for(let i=choices.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[choices[i],choices[j]]=[choices[j],choices[i]]}
       const artists=[...new Set(choices.map(C.artist).filter(Boolean))];
       const first=artists[0],second=artists[1];
       switch(names.indexOf(program)){
         case 1: choices=choices.filter(x=>C.artist(x)===first);break;
         case 2:{
           const a=choices.filter(x=>C.artist(x)===first),b=choices.filter(x=>C.artist(x)===second);
           choices=b.length?Array.from({length:Math.max(a.length,b.length)},(_,i)=>[a[i%a.length],b[i%b.length]]).flat():[];break;
         }
         case 3:choices=choices.filter(C.isLive);break;
         case 4:choices=choices.sort((a,b)=>count(b)-count(a)).slice(0,20).reverse();break;
         case 5:choices=choices.filter(x=>C.artist(x)===first).sort((a,b)=>a.ProductionYear-b.ProductionYear);break;
         case 6:choices=choices.sort((a,b)=>String(b.DateCreated||'').localeCompare(String(a.DateCreated||''))).slice(0,30);break;
         case 7:choices=choices.filter(x=>/acoustic|unplugged|akustycz/i.test([x.Name,x.Album,x.Genres].join(' ')));break;
         case 8:choices=[0,6].includes(now.getDay())?choices.filter(x=>x.segment||/festival/i.test(x.Name)):[];break;
         case 9:choices=choices.filter(x=>/cinema|instrumental|score|soundtrack|\bost\b/i.test([x.Name,x.Genres,x.Album].join(' ')));break;
         case 10:choices=choices.sort((a,b)=>count(a)-count(b)).slice(0,Math.ceil(choices.length/3));break;
       }
       if(!choices.length){choices=pool;program=names[0]}
       groups=w.map((weight,k)=>({weight,items:choices.filter(x=>type(x)===k),pos:0})).filter(g=>g.items.length&&g.weight);
     }
     const ident=!!(station.breakItem&&schedule.length%6===5);
     let item;
     if(ident)item=station.breakItem;
     else if([2,4,5,6].includes(names.indexOf(program)))item=choices[cursor++%choices.length];
     else{
       let n=rand()*groups.reduce((a,g)=>a+g.weight,0);
       const group=groups.find(g=>(n-=g.weight)<0)||groups[0];
       const allowed=x=>t-(recent.get(C.artist(x))??-Infinity)>=Number(r.gap||0)*60;
       for(let j=0;j<Math.min(64,group.items.length);j++){
         item=group.items[group.pos++%group.items.length];
         if(allowed(item))break;
       }
       if(!allowed(item))item=choices.find(allowed)||item;
     }
     recent.set(C.artist(item),t);
     const until=Math.min(end,t+length(item));
     schedule.push({item,start:t,end:until,program:ident?'Station break':program});
     t=until;
   }
   return schedule;
 }
 function current(entries,seconds){return entries.findIndex(e=>e.start<=seconds&&seconds<e.end)}
 return {day,current,names,accepts,select,length};
})();
async function sagaPhoto(file,size=900){
 if(!file?.type.startsWith('image/')||file.size>16000000)throw Error('Choose an image under 16 MB.');
 const img=await createImageBitmap(file);
 const scale=Math.min(1,size/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
 canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close();
 return canvas.toDataURL('image/webp',.82);
}

function airRemote(host,send){
  const token=document.querySelector('meta[name="saga-token"]')?.content;
  let id,done=false,timer;
  const call=action=>fetch('/api/tv-remote',{method:'POST',headers:{'X-Saga-Token':token,'Content-Type':'application/json'},body:JSON.stringify({action,id})}).then(r=>r.json());
  function stop(){done=true;clearTimeout(timer);if(id)call('stop').catch(()=>{})}
  async function poll(){
    try{
      const data=await call('poll');
      if(done)return;
      if(data.error)throw Error(data.error);
      if(data.cmd){host.textContent='Phone connected · close Remote to disconnect';send(data.cmd)}
      timer=setTimeout(poll,500);
    }catch{if(!done)host.textContent='Remote disconnected. Close and reopen to pair.';stop()}
  }
  host.innerHTML='<p>Use only on trusted Wi-Fi. Commands travel over local HTTP. Close Remote to disconnect.</p><button class="chip">Enable phone remote</button>';
  host.querySelector('button').onclick=async()=>{
    host.textContent='Connecting…';
    try{
      if(!token)throw Error('Requires the Saga desktop or local server.');
      const data=await call('start');id=data.id;
      if(done)return stop();
      if(!id)throw Error(data.error||'Unavailable');
      host.textContent=data.url+' · Pairing code: '+data.code;
      poll();
    }catch(e){if(!done)host.textContent=e.message}
  };
  return stop;
}
