const criticalRed="#ad1428";

type Span={left:number;right:number};
export type GanttBox=Span&{top:number;bottom:number;rowTop:number;rowBottom:number;extra:Span[]};
type Link={from:number;to:number};
type Route={x1:number;y1:number;x2:number;y2:number;exit:number;entry:number;x:number;approach:number};

// Both screen and print use the actual outline of the bar or diamond.
export function dependencyRoutes(links:Link[],boxes:(GanttBox|null)[],left:number,right:number){
  const routes=new Map<number,Route>();
  const active:{end:number;x:number}[]=[];
  const start=(l:Link)=>Math.min(l.from,l.to);
  for(const {from,to} of [...links].sort((a,b)=>start(a)-start(b))){
    const source=boxes[from],target=boxes[to];
    if(!source||!target||from===to)continue;
    const x1=(source.left+source.right)/2,y1=source.bottom;
    const x2=target.left,y2=(target.top+target.bottom)/2;
    const approach=x2-14;
    const first=Math.min(from,to),last=Math.max(from,to);
    const blocked:Span[]=[];
    // An upward dependency must first leave below its own row.
    for(let i=first+1;i<=last;i++){
      if(i===to)continue;
      const box=boxes[i];
      if(box)for(const span of [box,...box.extra])blocked.push({left:span.left-6,right:span.right+6});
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
      const near=Math.min(end,Math.max(cursor,x1));
      const candidate=near!==x1&&near>approach&&near-approach<14&&cursor<=approach?approach:near;
      const cost=1.25*Math.abs(candidate-x1)+Math.abs(candidate-approach);
      if(cost<best){best=cost;x=candidate}
    };
    for(const span of blocked){
      consider(Math.min(right,span.left));
      cursor=Math.max(cursor,span.right);
      if(cursor>right)break;
    }
    consider(right);
    if(last-first>1||from>to)active.push({end:last,x});
    routes.set(to,{x1,y1,x2,y2,x,approach,exit:source.rowBottom,
      entry:from<to?target.rowTop:target.rowBottom});
  }
  return routes;
}

export function GanttConnector({route,critical,normalColor,offset=0}:{
  route?:Route; critical:boolean; normalColor:string; offset?:number;
}){
  if(!route)return null;
  const {x1,y1,x2,y2,x,exit,entry,approach}=route;
  const bend=exit===entry
    ?(x1<=approach?"":`V${exit}H${approach}`)
    :`V${exit}H${x}V${entry}H${Math.min(x,approach)}`;
  const color=critical?criticalRed:normalColor;
  const base=x2-(critical?9:7),half=critical?4.5:3.5;
  return <g transform={`translate(0 ${-offset})`}>
    <path d={`M${x1} ${y1}${bend}V${y2}H${base}`} fill="none"
      style={{stroke:color,strokeWidth:critical?2.5:1.25,strokeLinejoin:"round"}}/>
    <polygon points={`${base},${y2-half} ${base},${y2+half} ${x2},${y2}`} fill={color}/>
  </g>;
}
