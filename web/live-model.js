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
  return {canFilter,musicIndex,types,duration,clock,parseTime,checked,parse,chapters,clips,at,musical};
})();
