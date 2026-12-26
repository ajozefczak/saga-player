'use strict';
const LiveModel=(()=>{
  const types=['Song','Intro','Outro','Encore','Audience','Speech','Instrumental'];
  const duration=item=>(item.RunTimeTicks||0)/1e7;
  function clock(t){
    const sec=Math.max(0,Math.round(t*1000)/1000);
    return [Math.floor(sec/3600),Math.floor(sec/60)%60,Math.floor(sec)%60].map(x=>String(x).padStart(2,'0')).join(':')+
      (sec%1?String((sec%1).toFixed(3)).slice(1).replace(/0+$/,''):'');
  }
  function parseTime(value){
    const m=/^(?:(\d+):)?(\d+):([0-5]\d(?:[.,]\d{1,3})?)$/.exec(value.trim());
    if(!m||(m[1]&&+m[2]>=60))return NaN;
    return Number(m[1]||0)*3600+Number(m[2])*60+Number(m[3].replace(',','.'));
  }
  function checked(rows,limit){
    let last=-1;
    return rows.map((r,i)=>{
      if(!Number.isFinite(r.start)||r.start<0||r.start<=last||limit>0&&r.start>=limit)
        throw Error('Row '+(i+1)+': use increasing times inside the concert (mm:ss or hh:mm:ss).');
      if(!r.name?.trim())throw Error('Row '+(i+1)+': enter a title.');
      last=r.start;
      return {...r,name:r.name.trim(),type:types.includes(r.type)?r.type:'Song'};
    });
  }
  function parse(text,limit){
    const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    if(!lines.length)throw Error('No timestamps found.');
    return checked(lines.map(line=>{
      const [,stamp='',name='']=/^(\S+)\s+(.+)$/.exec(line)||[];
      return {start:parseTime(stamp),name,type:'Song'};
    }),limit);
  }
  function chapters(item){
    return (item.Chapters||[]).map((ch,i)=>({name:ch.Name||'Chapter '+(i+1),start:ch.StartPositionTicks/1e7,type:'Song',image:ch.ImageTag?i:null}))
      .filter((r,i,list)=>Number.isFinite(r.start)&&r.start>=0&&(!duration(item)||r.start<duration(item))&&(!i||r.start>list[i-1].start));
  }
  function clips(item,rows){
    return rows.map((r,i)=>({...r,end:rows[i+1]?.start||duration(item)||null,concert:item.Id}));
  }
  const at=(rows,t)=>rows.findLastIndex(r=>r.start<=t);
  const musical=r=>['Song','Encore','Instrumental'].includes(r.type);
  const canFilter=rows=>rows.some(musical)&&rows.some(r=>!musical(r));
  function musicIndex(rows,index,direction=1){
    for(let i=index;i>=0&&i<rows.length;i+=direction)if(musical(rows[i]))return i;
    return -1;
  }
  // Approximate city centers for the schematic map, never venue-level matches.
  const centers=[
    ['Warszawa',52.23,21.01,'Warsaw'],['Kraków',50.06,19.94,'Cracow'],['Łódź',51.76,19.46],
    ['Wrocław',51.11,17.04],['Poznań',52.41,16.93],['Gdańsk',54.35,18.65],
    ['Gdynia',54.52,18.53],['Sopot',54.44,18.56],['Szczecin',53.43,14.55],
    ['Katowice',50.26,19.02],['Chorzów',50.30,18.95],['Gliwice',50.29,18.67],
    ['Zabrze',50.32,18.79],['Bielsko-Biała',49.82,19.04],['Bydgoszcz',53.12,18.01],
    ['Toruń',53.01,18.61],['Lublin',51.25,22.57],['Białystok',53.13,23.16],
    ['Rzeszów',50.04,22],['Kielce',50.87,20.63],['Olsztyn',53.78,20.48],
    ['Opole',50.67,17.92],['Częstochowa',50.81,19.12],['Zielona Góra',51.94,15.51],
    ['Płock',52.55,19.71],['Kostrzyn nad Odrą',52.59,14.65],['Czaplinek',53.56,16.23],
    ['Berlin, Germany',52.52,13.41],['Wacken, Germany',54.02,9.38],['Hamburg, Germany',53.55,9.99],
    ['Praha, Czechia',50.08,14.43,'Prague Praga'],['Ostrava, Czechia',49.82,18.26],
    ['Wien, Austria',48.21,16.37,'Vienna Wiedeń'],['Budapest, Hungary',47.50,19.04],
    ['London, UK',51.51,-0.13,'Londyn'],['Paris, France',48.86,2.35,'Paryż'],
    ['Amsterdam, Netherlands',52.37,4.90],['Helsinki, Finland',60.17,24.94],
    ['Tampere, Finland',61.50,23.76],['Stockholm, Sweden',59.33,18.07,'Sztokholm'],
    ['Oslo, Norway',59.91,10.75],['Copenhagen, Denmark',55.68,12.57,'Kopenhaga']
  ].map(([city,lat,lon,alias])=>({city:city.includes(',')?city:city+', Poland',lat,lon,alias,center:true}));
  function point(lat,lon){
    if([lat,lon].some(v=>v==null||String(v).trim()===''||!Number.isFinite(+v)))return null;
    return Math.abs(lat)<=90&&Math.abs(lon)<=180?{lat:+lat,lon:+lon}:null;
  }
  function parsePin(value){
    let s=value.trim();
    try{s=decodeURIComponent(s)}catch{return null}
    // Prefer a Google place marker over the viewport, which can be kilometers away.
    const pair=s.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/i)
      ||s.match(/[?&]mlat=(-?[\d.]+)&mlon=(-?[\d.]+)/i)
      ||s.match(/(?:^|^geo:|[?&](?:q|query|ll|destination)=)\s*(-?\d+(?:\.\d+)?)[,\s;]+\s*(-?\d+(?:\.\d+)?)\s*(?:$|[&#?])/i);
    if(pair)return point(pair[1],pair[2]);
    const view=s.match(/(?:#map=\d+(?:\.\d+)?\/|@)(-?[\d.]+)[,/](-?[\d.]+)(?=$|[,&#/])/);
    const pin=view&&point(view[1],view[2]);
    return pin?{...pin,viewport:true}:null;
  }
  function locations(query,notes){
    const norm=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/ł/g,'l').replace(/polska/g,'poland');
    const words=norm(query).split(/[,\s]+/).filter(Boolean);
    const pin=parsePin(query);
    if(pin)return [pin];
    if(!words.length)return [];
    const seen=new Set(),matches=[];
    for(const entry of [...notes,...centers]){
      const {place,city,address,alias,center}=entry,coords=point(entry.lat,entry.lon);
      const label=norm([place,address,city,alias].filter(Boolean).join(' '));
      if(!coords||!words.every(w=>label.includes(w)))continue;
      const key=[label,coords.lat,coords.lon].join('|');
      if(seen.has(key))continue;
      seen.add(key);matches.push({...coords,place,city,address,center:center||entry.pinSource==='city',viewport:entry.pinSource==='view'});
      if(matches.length===6)break;
    }
    return matches;
  }
  return {point,locations,canFilter,musicIndex,types,duration,clock,parseTime,checked,parse,chapters,clips,at,musical};
})();
