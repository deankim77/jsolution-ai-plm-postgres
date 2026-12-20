"use client";
import {GanttConnector,dependencyRoutes} from "./gantt-connector";

import {useEffect, useMemo, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {FileDown, X} from "lucide-react";
import {localCalendarDate} from "../../lib/local-calendar-date";
import {gateTaskKind} from "./wbs-task-icon";
import type {ScheduleTask, BaselineData} from "./advanced-gantt-view";
import "./gantt-pdf.css";

export type ReportProject = {name:string; code:string; startDate:string; endDate:string; progress:number};
type Props = {
  project: ReportProject;
  all: ScheduleTask[];
  visible: ScheduleTask[];
  baseline: BaselineData;
  network: (rows:ScheduleTask[]) => Map<string,{critical:boolean}>;
  titleFor: (task:ScheduleTask) => string;
  dependencies:boolean;
  critical:boolean;
  showBaseline:boolean;
};
const day = (date?:string) => date ? Date.parse(date+"T00:00:00Z") / 86400000 : NaN;
const dateOf = (n:number) => new Date(n*86400000).toISOString().slice(0,10);
const scopes = {visible:"현재 보기", all:"전체 업무", groups:"그룹만", gates:"Gate 업무만"};
const fields = {owner:"담당자", progress:"진행률", dependencies:"의존선", baseline:"Baseline", critical:"Critical Path"};
const ink="#183448", teal="#078b83", line="#d5e1e5", pink="#df557f", orange="#da8310";

function labels(first:number, last:number, width:number) {
  const span=last-first+1;
  const result:{start:number;end:number;name:string}[]=[];
  const months=span/30.44;
  const step=[1,2,3,6,12,24,60,120].find(n=>months*58/n<=width)??Math.ceil(months*58/width);
  for(let start=first;start<=last;){
    const iso=dateOf(start);
    const d=new Date(start*86400000);
    if(span<=55)d.setUTCDate(d.getUTCDate()+Math.ceil(span*42/width));
    else {d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+step)}
    const end=Math.min(last+1,d.getTime()/86400000);
    const name=span<=55?iso.slice(5).replace("-","/"):iso.slice(2,7).replace("-",".");
    result.push({start,end,name});
    start=end;
  }
  return result;
}

export function GanttPdf(props:Props) {
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" onClick={()=>setOpen(true)}><FileDown size={18}/>PDF 저장</button>
    {open&&<Report {...props} close={()=>setOpen(false)}/>}
  </>;
}

function Report(p:Props & {close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [frame,setFrame]=useState<HTMLIFrameElement|null>(null); const doc=frame?.contentDocument;
  const [paper,setPaper]=useState("A4");
  const [scope,setScope]=useState<keyof typeof scopes>("visible");
  const [custom,setCustom]=useState(false);
  const [start,setStart]=useState(p.project.startDate);
  const [end,setEnd]=useState(p.project.endDate);
  const [options,set]=useState({owner:true,progress:true,dependencies:p.dependencies,baseline:p.showBaseline,critical:p.critical});
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close()},[]);
  const network=useMemo(()=>options.critical?p.network(scope==="visible"?p.visible:p.all):null,[options.critical,scope,p.network,p.visible,p.all]);
  const baseline=new Map(p.baseline.tasks.map(b=>[b.taskId,b]));
  const source=scope==="visible"?p.visible:p.all.filter(t=>scope==="all"||(scope==="groups"?t.kind==="summary":t.kind==="task"&&!!gateTaskKind(t)));
  const dates=[p.project.startDate,p.project.endDate,...p.all.flatMap(t=>[t.plannedStart,t.plannedEnd]),
    ...(options.baseline?p.baseline.tasks.flatMap(t=>[t.plannedStart,t.plannedEnd]):[])].map(day).filter(Number.isFinite);
  const first=custom?day(start):dates.reduce((a,b)=>Math.min(a,b),Infinity);
  const last=custom?day(end):dates.reduce((a,b)=>Math.max(a,b),-Infinity);
  const valid=Number.isFinite(first)&&Number.isFinite(last)&&first<=last;
  const intersects=(t?:{plannedStart?:string;plannedEnd?:string})=>!!t&&day(t.plannedStart)<=last&&day(t.plannedEnd??t.plannedStart)>=first;
  const rows=valid?source.filter(t=>!custom||intersects(t)||(options.baseline&&intersects(baseline.get(t.id)))):[];
  // The network contains leaves only. Keep each critical interval distinct on summary rows.
  const criticalChildren=new Map<string,ScheduleTask[]>();
  if(network&&valid){
    const parents:ScheduleTask[]=[];
    for(const task of p.all){
      while(parents.length&&parents[parents.length-1].level>=task.level)parents.pop();
      if(task.kind==="summary"){
        parents.push(task);
      }else if(network.get(task.id)?.critical&&intersects(task)){
        for(const parent of parents){
          const children=criticalChildren.get(parent.id)??[];
          children.push(task);
          criticalChildren.set(parent.id,children);
        }
      }
    }
  }
  const single=paper==="single";
  const width=paper==="A4"?1120:1580;
  const height=single?164+32*rows.length:paper==="A4"?790:1116;
  const perPage=single?Math.max(1,rows.length):Math.floor((height-164)/32);
  const count=Math.ceil(rows.length/perPage);
  // Preserve A3 width and row spacing, scaling both axes for very long schedules.
  const mmPerUnit=Math.min(420/width,5000/height);
  const pageSize=single?`${width*mmPerUnit}mm ${height*mmPerUnit}mm`:`${paper} landscape`;
  const printHeight=single?height*mmPerUnit-1:paper==="A4"?209:296;
  const left=26, right=width-26, top=108, bottom=height-40;
  const split=(paper==="A4"?325:435)+(options.owner?90:0)+(options.progress?52:0);
  const byCode=new Map<string,number>();
  rows.forEach((t,i)=>{byCode.set(t.id,i);byCode.set(t.wbsCode,i)});
  const links=rows.map(t=>{
    const from=t.predecessorCode?byCode.get(t.predecessorCode):undefined;
    if(from===undefined||!intersects(t)||!intersects(rows[from]))return;
    const critical=!!(network?.get(t.id)?.critical&&network.get(rows[from].id)?.critical);
    if(options.dependencies||critical)return {from,critical};
  });
  const samePage=(a:number,b:number)=>Math.floor(a/perPage)===Math.floor(b/perPage);
  const inset=links.some((l,i)=>l&&samePage(l.from,i)&&Math.abs(l.from-i)>1)?10:0;
  const timeline=right-split-16-inset;
  const x=(d:number)=>split+inset+8+timeline*(Math.max(first,Math.min(last+1,d))-first)/(last-first+1);
  const starts=rows.map(t=>x(day(t.plannedStart)));
  const ends=rows.map((t,i)=>t.taskType==="gate"?starts[i]:x(day(t.plannedEnd??t.plannedStart)+1));
  const routes=dependencyRoutes(links.flatMap((l,to)=>l&&samePage(l.from,to)?
    [{from:l.from,to,x1:ends[l.from],x2:starts[to]}]:[]),rows.map((t,i)=>{
      const bars=intersects(t)?(t.taskType==="gate"?[{left:starts[i]-7,right:starts[i]+7}]:
        [{left:starts[i],right:Math.max(starts[i]+3,ends[i])}]):[];
      const base=baseline.get(t.id);
      if(options.baseline&&base&&intersects(base))bars.push({left:x(day(base.plannedStart)),right:x(day(base.plannedEnd??base.plannedStart)+1)});
      return bars;
    }),32,top,split+4,right-2);
  const ticks=valid?labels(first,last,timeline):[];
  const today=localCalendarDate();
  const legend:[string,string][]=[["계획","#bbddd9"],["정상 실적",teal],["지연 실적",orange],["Gate","#e7a420"]];
  if(options.baseline)legend.push(["Baseline","#83929d"]);
  if(options.critical)legend.push([criticalChildren.size&&scope!=="gates"?"Critical Path · CP는 그룹 내 임계 경로 업무 수":"Critical Path",pink]);
  const title=p.project.code+" 간트 "+today;
  useEffect(()=>{if(doc)doc.title=title},[doc,title]);
  const context=useMemo(()=>typeof OffscreenCanvas==="undefined"?null:new OffscreenCanvas(1,1).getContext("2d"),[]);
  function wrap(text:string,max:number){
    if(!context)return [text];
    context.font='600 12px "Malgun Gothic", "Noto Sans CJK KR", sans-serif';
    const lines=[""];
    for(const char of text){
      const i=lines.length-1;
      if(context.measureText(lines[i]+char).width<=max)lines[i]+=char;
      else if(i===0)lines.push(char);
      else {lines[i]=lines[i].slice(0,-2)+"…";break}
    }
    return lines;
  }
  return <dialog onKeyDown={e=>{if(e.key==="Escape")e.stopPropagation()}} ref={dialog} className="gantt-pdf" aria-label="간트 PDF 저장" onCancel={e=>{e.preventDefault();p.close()}}>
    <header><strong>간트 PDF 저장</strong><button type="button" aria-label="닫기" onClick={p.close}><X size={18}/></button></header>
    <div className="gantt-pdf-settings">
      <select aria-label="용지" value={paper} onChange={e=>setPaper(e.target.value)}><option value="A4">A4 가로</option><option value="A3">A3 가로</option><option value="single">전체 차트 1페이지</option></select>
      <select aria-label="출력 범위" value={scope} onChange={e=>setScope(e.target.value as keyof typeof scopes)}>
        {Object.entries(scopes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
      <label><input type="checkbox" checked={custom} onChange={e=>setCustom(e.target.checked)}/>기간 지정</label>
      {custom&&<><input aria-label="시작일" type="date" value={start} onChange={e=>setStart(e.target.value)}/>—<input aria-label="종료일" type="date" value={end} onChange={e=>setEnd(e.target.value)}/></>}
      {(Object.keys(fields) as (keyof typeof options)[]).map(k=><label key={k}><input type="checkbox" checked={options[k]} disabled={k==="baseline"&&!p.baseline.tasks.length} onChange={e=>set({...options,[k]:e.target.checked})}/>{fields[k]}</label>)}
    </div>
    <iframe title="간트 출력 미리보기" ref={setFrame}/>
    <footer><span aria-live="polite">{!valid?"출력 기간을 확인해 주세요.":!count?"해당 조건의 업무가 없습니다.":rows.length+"행 · "+count+"페이지"}</span>
      <span>인쇄 대상에서 ‘PDF로 저장’을 선택하세요.</span>
      <button type="button" disabled={!count||!doc} onClick={()=>doc?.defaultView?.print()}>인쇄 · PDF 저장</button>
    </footer>
    {doc&&createPortal(<>

      <style>{`
        @page {size: ${pageSize}; margin: 0}
        body {margin:0; background:#e9eff2; padding:12px; font:12px "Malgun Gothic","Noto Sans CJK KR",sans-serif}
        svg {display:block; width:100%; background:white; margin:0 auto 12px; break-inside:avoid}
        @media print {
          body {padding:0; background:white; print-color-adjust:exact; -webkit-print-color-adjust:exact}
          svg {margin:0; height:${printHeight}mm; break-after:page}
          svg:last-of-type {break-after:auto}
        }
      `}</style>
      {Array.from({length:count},(_,page)=>{
        const offset=page*perPage;
        const slice=rows.slice(offset,offset+perPage);
        const floor=top+slice.length*32;
        return <svg key={page} viewBox={`0 0 ${width} ${height}`} fill={ink} xmlns="http://www.w3.org/2000/svg">
          <rect x={left} y="22" width="38" height="38" rx="9" fill={teal}/>
          <text x="45" y="49" fontSize="23" textAnchor="middle" fill="white" fontWeight="bold">J</text>
          <clipPath id={"title"+page}><rect x="74" y="12" width={width-270} height="34"/></clipPath>
          <text x="76" y="37" fontSize="19" fontWeight="700" clipPath={"url(#title"+page+")"}>{p.project.name}</text>
          <text x="76" y="57" fill="#496778">{p.project.code}　·　{scopes[scope]}　·　{dateOf(first)} — {dateOf(last)}</text>
          <text x={right} y="37" textAnchor="end" fontWeight="700" fontSize="17" fill={teal}>전체 진행률 {p.project.progress}%</text>
          <text x={right} y="57" textAnchor="end">출력일 {today}</text>
          <rect x={left} y="76" width={right-left} height="32" fill="#e7f0f2"/>
          <g fontWeight="700"><text x={left+8} y="96">WBS · 업무</text>
          {options.owner&&<text x={split-(options.progress?134:82)} y="96">담당자</text>}
          {options.progress&&<text x={split-12} y="96" textAnchor="end">진행률</text>}</g>
          {ticks.map(({start,end,name})=><g key={start}>
            <path d={`M${x(start)} 76V${floor}`} stroke={line}/>
            {x(end)-x(start)>32&&<text x={(x(start)+x(end))/2} y="96" textAnchor="middle">{name}</text>}
          </g>)}
          <path d={`M${split} 76V${floor}`} stroke="#b1c7ce"/>
          {slice.map((t,i)=>{
            const y=top+i*32+16;
            const from=day(t.plannedStart),to=day(t.plannedEnd??t.plannedStart);
            const gate=t.taskType==="gate",group=t.kind==="summary";
            const late=t.status!=="completed"&&t.progress<100&&to<day(today);
            const critical=network?.get(t.id)?.critical;
            const intervals=criticalChildren.get(t.id);
            const color=critical?pink:late?orange:group?"#096d68":teal;
            const base=baseline.get(t.id);
            const labelX=left+8+Math.min(4,Math.max(0,t.level-1))*10;
            const nameEnd=split-(options.owner?90:0)-(options.progress?52:0);
            const lines=wrap((intervals?"[CP "+intervals.length+"] ":"")+t.wbsCode+"  "+p.titleFor(t),nameEnd-labelX-12);
            const pct=Math.max(0,Math.min(100,t.progress||0));
            const bar=Math.max(3,x(to+1)-x(from));
            return <g key={t.id}>
              {group&&<rect x={left} y={y-16} width={right-left} height="32" fill="#e0efee" opacity=".55"/>}
              <path d={`M${left} ${y+16}H${right}`} stroke={line}/>
              <text x={labelX} fill={intervals?"#b42e59":critical?pink:ink} fontWeight={group||gate?700:400}>
                {lines.map((l,j)=><tspan key={j} x={labelX} y={y+(lines.length===1?4:-3+j*14)}>{l}</tspan>)}
              </text>
              {options.owner&&<text x={nameEnd+8} y={y+4}>{wrap(t.assigneeName||"—",76)[0]}</text>}
              {options.progress&&<text x={split-12} y={y+4} textAnchor="end">{pct}%</text>}
              {base&&options.baseline&&intersects(base)&&<rect x={x(day(base.plannedStart))} y={y+9} height="3" width={Math.max(2,x(day(base.plannedEnd??base.plannedStart)+1)-x(day(base.plannedStart)))} fill="#83929d"/>}
              {intervals?.map(child=>{
                const start=x(day(child.plannedStart));
                const finish=x(day(child.plannedEnd??child.plannedStart)+1);
                return <rect key={child.id} x={start} y={y-13} height="5" width={Math.max(3,finish-start)} fill={pink}/>;
              })}
              {intersects(t)&&(gate?<path d={`M${x(from)} ${y-7}l7 7 -7 7 -7 -7Z`} fill={critical?pink:"#f4bc49"} stroke={critical?"#b42e59":"#9c700e"}/>:
                <><rect x={x(from)} y={y-6} height="12" width={bar} fill={critical?"#f8ced9":"#bbddd9"}/>
                  {pct>0&&<rect x={x(from)} y={y-6} height="12" width={Math.min(bar,Math.max(0,x(from+(to+1-from)*pct/100)-x(from)))} fill={color}/>}</>)}
            </g>;
          })}
          {(options.dependencies||options.critical)&&slice.map((t,i)=>{
            const link=links[offset+i];
            if(!link)return null;
            const {from:n,critical}=link;
            const a=ends[n], b=starts[offset+i], y=top+i*32+16;
            const route=routes.get(offset+i);
            if(n<offset||n>=offset+slice.length)return <text key={i} x={b>right-65?b-9:b+9} y={y-7} textAnchor={b>right-65?"end":"start"} fill={critical?pink:"#536e7b"} fontSize="10">↳ p.{Math.floor(n/perPage)+1}</text>;
            const py=top+(n-offset)*32+16;
            const direction=y>py?1:-1;
            return <GanttConnector key={i} x1={a} y1={py+direction*6} x2={b} y2={y-direction*7}
              route={route&&{x:route.x,exit:route.exit-offset*32,entry:route.entry-offset*32}} critical={critical} normalColor="#768996"/>;
          })}
          {day(today)>=first&&day(today)<=last&&<path d={`M${x(day(today))} ${top}V${floor}`} stroke="#d05252" strokeDasharray="4 3"/>}
          <path d={`M${left} ${bottom}H${right}`} stroke={line}/>
          {legend.map(([name,color],i)=><g key={name} transform={`translate(${left+i*110},${bottom+20})`}>
            <rect y="-7" width="15" height="6" rx="2" fill={color}/><text x="21">{name}</text>
          </g>)}
          <text x={right} y={bottom+20} textAnchor="end">{page+1} / {count}</text>
        </svg>;
      })}
    </>,doc.body)}
  </dialog>;
}
