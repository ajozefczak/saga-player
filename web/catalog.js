'use strict';
const SagaCatalog=(()=>{
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  const artist=s=>s.Artists?.[0]||s.ArtistItems?.[0]?.Name||s.AlbumArtist||'';
  const suffix=/\s*(?:\(|\[|\s[-–—]\s+)(?:\d{4}\s+)?(?:live|remaster(?:ed)?|acoustic|instrumental|radio edit|demo|alternate take|studio version|official (?:music )?video|unplugged|remix|karaoke)\b[^()[\]]*[\])]?$/i;
  function title(s){
    let t=norm(s.Name),last;
    do{last=t;t=t.replace(suffix,'').trim()}while(last!==t);
    return t;
  }
  const key=s=>artist(s)&&title(s)?JSON.stringify([norm(artist(s)),title(s)]):'';
  function version(s){
    const t=norm(s.Name+' '+(s.Album||''));
    return [/\blive\b|\bin concert\b/.test(t)&&'Live',/remaster/.test(t)&&'Remastered',/acoustic|unplugged/.test(t)&&'Acoustic',/instrumental/.test(t)&&'Instrumental',/remix/.test(t)&&'Remix',/\bdemo\b/.test(t)&&'Demo'].filter(Boolean).join(' · ')||'Recording';
  }
  function relations(items,settings){
    const byId=new Map(items.map(s=>[s.Id,s])),parent=new Map(),automatic=new Map();
    function root(id){
      let node=id;
      while(parent.has(node))node=parent.get(node);
      if(node!==id)parent.set(id,node);
      return node;
    }
    function join(a,b){const x=root(a),y=root(b);if(x!==y)parent.set(y,x)}
    const detached=new Set(settings.detached);
    for(const s of items){
      if(detached.has(s.Id))continue;
      const mb=s.ProviderIds?.MusicBrainzTrack;
      for(const token of [key(s),mb&&'mb:'+mb]){
        if(!token)continue;
        if(automatic.has(token))join(s.Id,automatic.get(token));else automatic.set(token,s.Id);
      }
    }
    for(const pair of settings.links||[])if(Array.isArray(pair)&&pair.every(id=>byId.has(id))&&pair.length===2)join(...pair);
    const groups=new Map();
    for(const s of items){
      const id=root(s.Id);
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(s);
    }
    const picks=new Map();
    for(const id of settings.preferred||[])if(byId.has(id))picks.set(root(id),id);
    function collapse(list,usePreferred=false){
      const seen=new Set(),out=[];
      for(const s of list){
        const id=root(s.Id);if(seen.has(id))continue;
        seen.add(id);out.push(usePreferred&&picks.has(id)?byId.get(picks.get(id)):s);
      }
      return out;
    }
    return {group:s=>groups.get(root(s.Id))||[s],pick:s=>picks.get(root(s.Id)),collapse,byId};
  }
  const channels=['Saga Rock','Saga Metal','Saga Cinema','Saga Classics','Saga Live','My Channel'];
  function accepts(item,channel,rules={}){
    const tags=norm(item.Genres?.join(' ')),year=Number(item.ProductionYear);
    switch(channel){
      case 0:return /rock|alternative|grunge|punk/.test(tags);
      case 1:return /metal/.test(tags);
      case 2:return /soundtrack|film score|cinema|movie score|film music|\bost\b/.test(tags);
      case 3:return year>0&&year<2000;
      case 4:return /\b(live|concert|unplugged|festival)\b/i.test([item.Name,item.Album,tags].join(' '));
      case 5:return (!rules.genre||tags.includes(norm(rules.genre)))&&
        (!rules.artist||norm((item.Artists||[]).join(' ')+' '+artist(item)).includes(norm(rules.artist)))&&
        (!rules.from||year>=Number(rules.from))&&(!rules.to||year<=Number(rules.to))&&(!rules.only||!!item.video);
      default:return false;
    }
  }
  function withAlbum(s,album){
    return {...s,Genres:s.Genres?.length?s.Genres:album?.Genres||[],ProductionYear:s.ProductionYear||album?.ProductionYear};
  }
  function genres(songs,albums){
    const map=new Map(),lookup=new Map(albums.map(a=>[a.Id,a]));
    function add(item,tags,type){
      for(const name of new Set((tags||[]).map(norm).filter(Boolean))){
        if(!map.has(name))map.set(name,{name:tags.find(t=>norm(t)===name).trim(),songs:[],albums:new Map()});
        const entry=map.get(name);
        if(type==='album')entry.albums.set(item.Id,item);
        else{entry.songs.push(item);if(lookup.has(item.AlbumId))entry.albums.set(item.AlbumId,lookup.get(item.AlbumId))}
      }
    }
    for(const a of albums)add(a,a.Genres,'album');
    for(const s of songs)add(s,withAlbum(s,lookup.get(s.AlbumId)).Genres,'song');
    return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name));
  }
  return {norm,artist,key,title,version,relations,genres,channels,accepts,withAlbum};
})();
