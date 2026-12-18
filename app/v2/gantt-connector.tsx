const criticalRed="#ad1428";

// Pack overlapping long dependencies into separate lanes outside the date axis.
export function dependencyGutter(links:{from:number;to:number}[],rowHeight:number,top:number){
  const ends:number[]=[];
  const lanes=new Map<number,number>();
  const spans=links.filter(({from,to})=>Math.abs(from-to)>=4)
    .sort((a,b)=>Math.min(a.from,a.to)-Math.min(b.from,b.to));
  for(const {from,to} of spans){
    const free=ends.findIndex(end=>end<=Math.min(from,to));
    const index=free<0?ends.length:free;
    ends[index]=Math.max(from,to);
    lanes.set(to,index);
  }
  const width=ends.length?Math.min(80,28+7*(ends.length-1)):0;
  return {width,route(from:number,to:number,left:number,offset=0){
    const index=lanes.get(to);
    if(index===undefined)return;
    const down=to>from;
    return {
      x:left+8+(index+0.5)*(width-20)/ends.length,
      exit:top+(from-offset+(down?1:0))*rowHeight,
      entry:top+(to-offset+(down?0:1))*rowHeight
    };
  }};
}

export function GanttConnector({x1,y1,x2,y2,critical,normalColor,route}:{
  x1:number; y1:number; x2:number; y2:number; critical:boolean; normalColor:string; route?:{x:number;exit:number;entry:number};
}){
  const mid=(y1+y2)/2;
  const base=y2-Math.sign(y2-y1)*Math.min(8,Math.abs(mid-y2));
  const bend=route
    ?`V${route.exit}H${route.x}V${route.entry}H${x2}`
    :`V${mid}H${x2}`;
  return <g>
    <path d={`M${x1} ${y1}${bend}V${critical?base:y2}`} fill="none"
      style={{stroke:critical?criticalRed:normalColor,strokeWidth:critical?2.5:1.25,strokeLinejoin:"round"}}/>
    {critical&&<polygon points={`${x2-4.5},${base} ${x2+4.5},${base} ${x2},${y2}`} fill={criticalRed}/>}
  </g>;
}
