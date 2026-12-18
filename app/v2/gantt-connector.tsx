const criticalRed="#ad1428";

export function GanttConnector({x1,y1,x2,y2,critical,normalColor}:{
  x1:number; y1:number; x2:number; y2:number; critical:boolean; normalColor:string;
}){
  const mid=(y1+y2)/2;
  const base=y2-Math.sign(y2-y1)*Math.min(8,Math.abs(mid-y2));
  return <g>
    <path d={`M${x1} ${y1}V${mid}H${x2}V${critical?base:y2}`} fill="none"
      style={{stroke:critical?criticalRed:normalColor,strokeWidth:critical?2.5:1.25,strokeLinejoin:"round"}}/>
    {critical&&<polygon points={`${x2-4.5},${base} ${x2+4.5},${base} ${x2},${y2}`} fill={criticalRed}/>}
  </g>;
}
