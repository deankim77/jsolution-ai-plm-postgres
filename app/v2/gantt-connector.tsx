const criticalRed="#ad1428";

type Span={left:number;right:number};
type Link={from:number;to:number;x1:number;x2:number};
type Route={x:number;exit:number;entry:number};

// Use the closest clear vertical corridor between row boundaries.
export function dependencyRoutes(links:Link[],bars:Span[][],rowHeight:number,top:number,left:number,right:number){
  const routes=new Map<number,Route>();
  const active:{end:number;x:number}[]=[];
  const start=(l:Link)=>Math.min(l.from,l.to);
  const ordered=links.filter(l=>Math.abs(l.to-l.from)>1).sort((a,b)=>start(a)-start(b));
  for(const link of ordered){
    const {from,to,x1,x2}=link;
    const first=start(link),last=Math.max(from,to);
    const blocked:Span[]=[];
    for(let i=first+1;i<last;i++){
      for(const bar of bars[i])blocked.push({left:bar.left-6,right:bar.right+6});
    }
    for(let i=active.length-1;i>=0;i--){
      const lane=active[i];
      if(lane.end<=first)active.splice(i,1);
      else blocked.push({left:lane.x-5,right:lane.x+5});
    }
    blocked.sort((a,b)=>a.left-b.left);
    let cursor=left,best=Infinity,x=left;
    const consider=(end:number)=>{
      if(end<cursor)return;
      const candidate=Math.min(end,Math.max(cursor,x1));
      const cost=1.25*Math.abs(candidate-x1)+Math.abs(candidate-x2);
      if(cost<best||(cost===best&&Math.abs(candidate-x1)<Math.abs(x-x1))){
        best=cost;
        x=candidate;
      }
    };
    for(const span of blocked){
      consider(Math.min(right,span.left));
      cursor=Math.max(cursor,span.right);
      if(cursor>right)break;
    }
    consider(right);
    active.push({end:last,x});
    routes.set(to,{x,exit:top+(from+(to>from?1:0))*rowHeight,
      entry:top+(to+(to>from?0:1))*rowHeight});
  }
  return routes;
}

export function GanttConnector({x1,y1,x2,y2,critical,normalColor,route}:{
  x1:number; y1:number; x2:number; y2:number; critical:boolean; normalColor:string; route?:Route;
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
