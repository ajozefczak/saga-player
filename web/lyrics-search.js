'use strict';
// Search by a remembered line. Jellyfin has no lyrics search, so Saga keeps its own copy of the
// lyrics that Jellyfin already holds. Nothing here talks to any server other than the user's Jellyfin.
const SagaLyrics=(()=>{
  const PARALLEL=3,BATCH=50,MAX_AGE=30*86400000,MAX_FAILURES=5;
  let state=null,hits=new Map(),lists={};
  const normalize=s=>fold(s).replace(/ł/g,'l').replace(/['’‘ʼ`´]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const accountKey=()=>auth?.user?auth.server+'|'+auth.user:null;

  function prepare(lines){
    const kept=[];let text=' ';
    for(const line of lines){const norm=normalize(line);if(norm){kept.push({text:line,norm,at:text.length});text+=norm+' '}}
    return {lines:kept,text};
  }
  // rank 0: the phrase itself, also across line breaks. 1: every word in one line. 2: every word in
  // two neighbouring lines. 3: all words but one, for a longer line that was remembered a little wrong.
  function match(entry,phrase,words){
    const {lines,text}=entry;if(!lines.length)return null;
    const show=(from,to,rank)=>({rank,text:lines.slice(from,to+1).map(l=>l.text.trim()).join(' / ')});
    const at=text.indexOf(phrase);
    if(at>=0){
      const start=at+(phrase[0]===' '?1:0),end=at+phrase.length-1;let from=0,to=0;
      lines.forEach((l,i)=>{if(l.at<=start)from=i;if(l.at<=end)to=i});
      return show(from,to,0);
    }
    if(words.length<2)return null;
    const allowed=words.length>=4?1:0;
    if(words.filter(w=>!text.includes(w)).length>allowed)return null;
    let best=null;
    for(let i=0;i<lines.length;i++){
      const one=' '+lines[i].norm,two=i+1<lines.length?one+' '+lines[i+1].norm:one;
      const missing=words.filter(w=>!two.includes(w)).length;
      if(missing>allowed)continue;
      const single=words.filter(w=>!one.includes(w)).length===missing,rank=missing?3:single?1:2;
      if(!best||rank<best.rank)best=show(i,single?i:i+1,rank);
      if(rank===1)break;
    }
    return best;
  }
  function find(query){
    const found=new Map(),q=normalize(query);
    if(!state||state.account!==accountKey()||q.length<3&&!/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(q))return found;
    // Words match from their beginning, so results appear while the last word is still being typed.
    // Chinese and Japanese do not separate words with spaces.
    const edge=/[\u3040-\u30ff\u3400-\u9fff]/.test(q)?'':' ',words=[...new Set(q.split(' '))].map(w=>edge+w);
    for(const song of songs){const entry=state.entries.get(song.Id),hit=entry&&match(entry,edge+q,words);if(hit)found.set(song.Id,hit)}
    if([...found.values()].some(h=>h.rank<3))for(const [id,h] of found)if(h.rank===3)found.delete(id);
    return found;
  }
  function search(query){return hits=find(query)}
  const rank=song=>hits.get(song.Id)?.rank??9;

  function note(song){
    const hit=hits.get(song.Id);if(!hit)return '';
    return `<span class="lyric-hit" dir="auto">“${esc(hit.text)}”</span>`;
  }
  // Search can show two song tables at once, while track buttons are positions in currentList.
  function table(key,items){lists[key]=items;return `<div data-search-list="${key}">${songTable(items,key==='lyrics'?'Lyrics':'Songs',undefined,key==='lyrics'?note:null)}</div>`}
  document.addEventListener('click',e=>{const list=lists[e.target.closest('[data-search-list]')?.dataset.searchList];if(list)currentList=list},true);

  function database(work){
    return new Promise((ok,fail)=>{
      const req=indexedDB.open('saga-lyrics',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('songs');
      req.onerror=()=>fail(req.error);
      req.onsuccess=()=>{
        const db=req.result,tx=db.transaction('songs','readwrite'),op=work(tx.objectStore('songs'));
        tx.oncomplete=()=>{db.close();ok(op?.result)};
        tx.onabort=()=>{db.close();fail(tx.error)};
      };
    });
  }
  // Storage only saves reading everything again after a restart; search works without it.
  const readStored=account=>database(store=>store.getAll(IDBKeyRange.bound([account],[account,[]]))).catch(()=>[]);
  const writeStored=(account,rows,removed=[])=>database(store=>{for(const r of rows)store.put(r,[account,r.id]);for(const id of removed)store.delete([account,id])}).catch(()=>{});

  function status(){
    if(!auth)return 'Connect Jellyfin to search by lyrics.';
    const withLyrics=songs.filter(s=>s.HasLyrics===true).length;
    if(!withLyrics)return 'Lyrics search: Jellyfin has no lyrics for your songs yet.';
    const ready=state?.account===accountKey()?songs.filter(s=>s.HasLyrics===true&&state.entries.has(s.Id)).length:0;
    return ready<withLyrics?`Lyrics search: ${ready.toLocaleString()} of ${withLyrics.toLocaleString()} songs with lyrics ${state?.running?'read so far…':'read. Refresh the library to try the rest again.'}`:
      `Lyrics search covers the ${withLyrics.toLocaleString()} of ${songs.length.toLocaleString()} songs that have lyrics in Jellyfin.`;
  }
  function refresh(s){
    const line=$('#lyricsSearchStatus');if(s!==state||!line)return;
    line.textContent=status();
    const query=$('#search').value.trim(),next=query?find(query):new Map();
    if(next.size!==hits.size||[...next.keys()].some(id=>!hits.has(id)))render();
  }

  // Runs after every library load: reads only lyrics that are new, changed through Saga or a month old.
  async function sync(){
    const account=accountKey();if(!account)return;
    if(state?.account!==account)state={account,entries:new Map(),loaded:null,running:false};
    const s=state,session=auth,here=()=>state===s&&auth===session;
    if(s.running){s.again=true;return}
    s.running=true;s.again=false;
    let rows=[],failures=0;
    try{
      s.loaded??=readStored(account).then(stored=>{for(const r of stored)if(!s.entries.has(r.id))s.entries.set(r.id,{...prepare(r.lines),read:r.read})});
      await s.loaded;if(!here())return;
      const wanted=new Set(songs.filter(x=>x.HasLyrics===true).map(x=>x.Id)),now=Date.now();
      const removed=songs.length?[...s.entries.keys()].filter(id=>!wanted.has(id)):[];
      for(const id of removed)s.entries.delete(id);
      if(removed.length)await writeStored(account,[],removed);
      const todo=[...wanted].filter(id=>!(now-s.entries.get(id)?.read<MAX_AGE)).sort((a,b)=>s.entries.has(a)-s.entries.has(b));
      refresh(s);
      let next=0;
      await Promise.all(Array.from({length:PARALLEL},async()=>{
        while(next<todo.length&&here()&&failures<MAX_FAILURES){
          const id=todo[next++];let lines=[];
          try{lines=normalizeLyrics(await api('/Audio/'+encodeURIComponent(id)+'/Lyrics')).lines.map(l=>l.text);failures=0}
          catch(err){if(err.status!==404){failures++;continue}}
          if(!here())return;
          const row={id,read:Date.now(),lines};
          s.entries.set(id,{...prepare(lines),read:row.read});rows.push(row);
          if(rows.length>=BATCH){const full=rows;rows=[];await writeStored(account,full);refresh(s)}
        }
      }));
    }finally{
      if(rows.length)await writeStored(account,rows);
      s.running=false;refresh(s);
      if(s.again&&here())sync();
    }
  }
  function changed(song){
    const known=songs.find(s=>s.Id===song.Id);if(known)known.HasLyrics=true;
    const entry=state?.account===accountKey()&&state?.entries.get(song.Id);if(entry)entry.read=0;
    return sync();
  }
  return {sync,changed,search,rank,table,status,normalize};
})();
