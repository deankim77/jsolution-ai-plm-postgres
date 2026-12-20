"use client";
import {GanttConnector,dependencyRoutes,type GanttBox} from "./gantt-connector";
import {GanttPdf,type ReportProject} from "./gantt-pdf";
import {GanttFullscreen} from "./gantt-fullscreen";
import {linkedGateSuffix} from "../../lib/wbs-builder";
import {WbsTaskIcon,type GateIconTask} from "./wbs-task-icon";

import {useLayoutEffect,useEffect,useMemo,useRef,useState,type CSSProperties, type PointerEvent as ReactPointerEvent} from "react";
import {CheckCircle2,GitBranch,MoveHorizontal,RotateCcw,Save,X} from "lucide-react";
import {buildScheduleReplan,type ReplanUpdate} from "./schedule-replanning";
import {localCalendarDate} from "../../lib/local-calendar-date";
import {durationFromRange,endFromDuration,isBusinessDay,nextBusinessDate,shiftBusinessDate} from "./business-calendar";
import {filterCollapsedWbs,useSharedWbsCollapse,WbsCollapseChevron,WbsHierarchyControls,WbsScheduleToolbarControls} from "./wbs-collapse-state";

const DAY=86_400_000;
type Zoom="week"|"month"|"fit";
export type ScheduleTask=GateIconTask&{id:string;wbsCode:string;name:string;kind:"summary"|"task";taskType:"normal"|"gate";level:number;durationDays:number;plannedStart?:string;plannedEnd?:string;predecessorCode?:string;assigneeName?:string;progress:number;status:string};
type BaselineTask={taskId:string;plannedStart?:string;plannedEnd?:string};
export type BaselineData={baseline:null|{id:string;version:number;name:string;capturedAt:number};tasks:BaselineTask[];summary:{changed:number;delayed:number;ahead:number;maxDelayDays:number}};
type ScheduleUpdate={id:string;plannedStart:string;plannedEnd:string;durationDays:number};
type DragState={taskId:string;mode:"move"|"start"|"end";clientX:number;start:string;end:string};
type ScheduleProposal={createdAt:number;asOf:string;expectedEnd:string;updates:ReplanUpdate[]};
type TimelineGuide={time:number;left:number;major:boolean;label?:string};

const parse=(value?:string)=>value?Date.parse(`${value}T00:00:00Z`):Number.NaN;
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
const add=(value:string,days:number)=>iso(parse(value)+days*DAY);
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));
const displayTaskName=(task:Pick<ScheduleTask,"wbsCode"|"name">)=>{const code=task.wbsCode.trim(),name=task.name.trim();if(!code||!name)return name;if(!name.toLowerCase().startsWith(code.toLowerCase()))return name;const rest=name.slice(code.length);return /^[\s·.:-]+/.test(rest)?rest.replace(/^[\s·.:-]+/,"").trim()||name:name};
const displayTaskTitle=(task:GateIconTask&Pick<ScheduleTask,"wbsCode"|"name">)=>`${task.wbsCode} ${displayTaskName(task)}${linkedGateSuffix(task)}`.trim();
const weekLabel=(date:Date)=>`${date.getUTCMonth()+1}.${String(date.getUTCDate()).padStart(2,"0")}`;
const businessDistance=(from?:string,to?:string)=>{
  if(!from||!to||!Number.isFinite(parse(from))||!Number.isFinite(parse(to)))return 0;
  if(from===to)return 0;
  const cursor=new Date(`${from}T00:00:00Z`),last=new Date(`${to}T00:00:00Z`),direction=cursor<last?1:-1;
  let distance=0;
  while(direction>0?cursor<last:cursor>last){cursor.setUTCDate(cursor.getUTCDate()+direction);if(isBusinessDay(cursor))distance+=direction;}
  return distance;
};

function analyzeNetwork(tasks:ScheduleTask[]){
  const leaves=tasks.filter(task=>task.kind==="task");
  const byReference=new Map<string,ScheduleTask>();
  leaves.forEach(task=>{byReference.set(task.id,task);byReference.set(task.wbsCode,task)});
  const plannedStarts=leaves.map(task=>task.plannedStart).filter(Boolean) as string[];
  const scheduleOrigin=plannedStarts.sort()[0];
  const duration=(task:ScheduleTask)=>Math.max(1,Number.isFinite(Number(task.durationDays))?Number(task.durationDays):1);
  const rootOffset=(task:ScheduleTask)=>Math.max(0,businessDistance(scheduleOrigin,task.plannedStart));
  const lagByTask=new Map<string,number>();
  const successors=new Map<string,Array<{task:ScheduleTask;lag:number}>>();
  leaves.forEach(task=>{const predecessor=task.predecessorCode?byReference.get(task.predecessorCode):undefined;if(!predecessor)return;const lag=Math.max(0,businessDistance(predecessor.plannedEnd?nextBusinessDate(predecessor.plannedEnd):undefined,task.plannedStart));lagByTask.set(task.id,lag);successors.set(predecessor.id,[...(successors.get(predecessor.id)||[]),{task,lag}])});
  const earliestFinish=new Map<string,number>();
  const earliestStart=new Map<string,number>();
  const visit=(task:ScheduleTask,trail=new Set<string>()):number=>{if(earliestFinish.has(task.id))return earliestFinish.get(task.id)!;if(trail.has(task.id))return 0;const nextTrail=new Set(trail).add(task.id);const predecessor=task.predecessorCode?byReference.get(task.predecessorCode):undefined;const start=predecessor?visit(predecessor,nextTrail)+(lagByTask.get(task.id)||0):rootOffset(task);const finish=start+duration(task);earliestStart.set(task.id,start);earliestFinish.set(task.id,finish);return finish};
  leaves.forEach(task=>visit(task));
  const projectFinish=Math.max(0,...earliestFinish.values());
  const latestFinish=new Map<string,number>();
  const latestStart=new Map<string,number>();
  const back=(task:ScheduleTask,trail=new Set<string>()):number=>{if(latestStart.has(task.id))return latestStart.get(task.id)!;if(trail.has(task.id))return projectFinish;const children=successors.get(task.id)||[];const finish=children.length?Math.min(...children.map(child=>back(child.task,new Set(trail).add(task.id))-child.lag)):projectFinish;const start=finish-duration(task);latestFinish.set(task.id,finish);latestStart.set(task.id,start);return start};
  [...leaves].reverse().forEach(task=>back(task));
  return new Map(leaves.map(task=>{const slack=Math.max(0,(latestStart.get(task.id)??0)-(earliestStart.get(task.id)??0));return [task.id,{slack,critical:slack===0,earliestStart:earliestStart.get(task.id)??0,earliestFinish:earliestFinish.get(task.id)??0}]}));
}

export function AdvancedGanttView({reportProject,projectId,tasks,scheduleTasks=tasks,baseline,canEdit=false,canInitializeBaseline=false,onSelect,onChanged,onBaselineCreated}:{reportProject:ReportProject;projectId:string;tasks:ScheduleTask[];scheduleTasks?:ScheduleTask[];baseline:BaselineData;canEdit:boolean;canInitializeBaseline?:boolean;onSelect:(id:string)=>void;onChanged:(updates:ScheduleUpdate[])=>void;onBaselineCreated?:()=>void}){
  const [zoom,setZoom]=useState<Zoom>("fit");const [showDependencies,setShowDependencies]=useState(false);const [showBaseline,setShowBaseline]=useState(false);const [showCritical,setShowCritical]=useState(false);const [autoShift,setAutoShift]=useState(true);const [saving,setSaving]=useState(false);const [baselineSaving,setBaselineSaving]=useState(false);const [notice,setNotice]=useState("");const [proposal,setProposal]=useState<ScheduleProposal|null>(null);const [chartWidth,setChartWidth]=useState(650);const drag=useRef<DragState|null>(null);const chartRef=useRef<HTMLDivElement|null>(null);
  const {collapsed,toggle,collapseAll,expandAll}=useSharedWbsCollapse(tasks);const displayTasks=useMemo(()=>filterCollapsedWbs(tasks,collapsed),[tasks,collapsed]);
  useEffect(()=>{const chart=chartRef.current;if(!chart)return;const update=()=>setChartWidth(Math.max(1,chart.clientWidth));update();const observer=new ResizeObserver(update);observer.observe(chart);return()=>observer.disconnect()},[]);
  const initializeBaseline=async()=>{setBaselineSaving(true);setNotice("");try{const response=await fetch(`/api/projects/${projectId}/baseline`,{method:"POST"});const result=await response.json();if(!response.ok)throw new Error(result.error||"Baseline을 등록하지 못했습니다.");setNotice("현재 일정으로 초기 Baseline을 등록했습니다.");onBaselineCreated?.()}catch(reason){setNotice(reason instanceof Error?reason.message:"Baseline을 등록하지 못했습니다.")}finally{setBaselineSaving(false)}};
  const savedName=baseline.baseline?.name;
  const baselineLabel=reportProject.code==="DUOTITE-HIFU-DEMO"&&savedName==="[시연] 프로젝트 시작 Baseline v1"
    ?"프로젝트 시작 Baseline v1":savedName;
  const analysis=useMemo(()=>analyzeNetwork(tasks),[tasks]);
  const range=useMemo(()=>{const dates=tasks.flatMap(task=>[parse(task.plannedStart),parse(task.plannedEnd)]).concat(showBaseline?baseline.tasks.flatMap(task=>[parse(task.plannedStart),parse(task.plannedEnd)]):[]).filter(Number.isFinite);const actualStart=dates.length?Math.min(...dates):Date.now(),actualEnd=dates.length?Math.max(...dates):actualStart+28*DAY;const pad=zoom==="week"?3:zoom==="month"?7:1;const start=actualStart-pad*DAY,end=actualEnd+pad*DAY;return {start,end,days:Math.max(1,Math.ceil((end-start)/DAY)+1)}},[tasks,baseline.tasks,showBaseline,zoom]);
  const baselineByTask=useMemo(()=>new Map(baseline.tasks.map(task=>[task.taskId,task])),[baseline.tasks]);
  const xFor=(value?:string)=>Number.isFinite(parse(value))?clamp((parse(value)-range.start)/DAY/range.days*100,0,100):0;
  const widthFor=(start?:string,end?:string)=>Number.isFinite(parse(start))&&Number.isFinite(parse(end))?Math.max(.8,(parse(end)-parse(start)+DAY)/DAY/range.days*100):0;
  const timelineGuides=useMemo<TimelineGuide[]>(()=>{
    const firstDay=Math.floor(range.start/DAY)*DAY,lastDay=Math.ceil(range.end/DAY)*DAY;
    const byTime=new Map<number,TimelineGuide>();
    const put=(time:number,major:boolean,label?:string)=>{if(time<range.start||time>range.end)return;const existing=byTime.get(time);const left=clamp((time-range.start)/DAY/range.days*100,0,100);if(!existing||major&&!existing.major)byTime.set(time,{time,left,major,label:label||existing?.label});else if(label&&!existing.label)byTime.set(time,{...existing,label})};
    if(zoom==="week"){
      for(let time=firstDay;time<=lastDay;time+=DAY){const date=new Date(time),monday=date.getUTCDay()===1;put(time,monday,monday?weekLabel(date):undefined)}
    }else if(zoom==="month"){
      for(let time=firstDay;time<=lastDay;time+=DAY){const date=new Date(time);if(date.getUTCDay()===1)put(time,false);if(date.getUTCDate()===1)put(time,true,date.toLocaleDateString("ko-KR",{month:"short",timeZone:"UTC"}))}
    }else{
      put(range.start,true,new Date(range.start).toLocaleDateString("ko-KR",{month:"short",timeZone:"UTC"}));
      const cursor=new Date(firstDay);cursor.setUTCDate(1);cursor.setUTCHours(0,0,0,0);while(cursor.getTime()<=lastDay){const time=cursor.getTime();put(time,true,cursor.toLocaleDateString("ko-KR",{month:"short",timeZone:"UTC"}));cursor.setUTCMonth(cursor.getUTCMonth()+1)}
    }
    return [...byTime.values()].sort((a,b)=>a.time-b.time);
  },[range,zoom]);
  const timelineLabels=useMemo(()=>{const majors=timelineGuides.filter(guide=>guide.major&&guide.label);return majors.map((guide,index)=>{const next=majors[index+1];const right=next?.left??100;return {...guide,labelLeft:guide.left+(right-guide.left)/2}}).filter(guide=>guide.labelLeft>=0&&guide.labelLeft<=100)},[timelineGuides]);
  const weekendBands=useMemo(()=>{if(zoom!=="week")return[] as Array<{time:number;left:number;width:number}>;const firstDay=Math.floor(range.start/DAY)*DAY,lastDay=Math.ceil(range.end/DAY)*DAY;const result:Array<{time:number;left:number;width:number}>=[];for(let time=firstDay;time<=lastDay;time+=DAY){const day=new Date(time).getUTCDay();if(day!==0&&day!==6)continue;const left=clamp((time-range.start)/DAY/range.days*100,0,100),right=clamp((time+DAY-range.start)/DAY/range.days*100,0,100);result.push({time,left,width:Math.max(0,right-left)})}return result},[range,zoom]);
  const guideColor=(guide:TimelineGuide)=>zoom==="week"?(guide.major?"#cbd5dc":"#eef2f5"):zoom==="month"?(guide.major?"#cbd5dc":"#e7edf1"):"#cfd8df";
  const dependencyLines=useMemo(()=>{
    if(!showDependencies&&!showCritical)return [];
    const index=new Map<string,number>();
    displayTasks.forEach((t,i)=>{index.set(t.id,i);index.set(t.wbsCode,i)});
    return displayTasks.flatMap((task,to)=>{
      const from=task.predecessorCode?index.get(task.predecessorCode):undefined;
      if(from===undefined||from===to)return [];
      const critical=!!(showCritical&&analysis.get(displayTasks[from].id)?.critical&&analysis.get(task.id)?.critical);
      return showDependencies||critical?[{from,to,id:task.id,critical}]:[];
    });
  },[displayTasks,analysis,showDependencies,showCritical]);
  const gutterWidth=dependencyLines.length?30:0;
  const layer=useRef<SVGSVGElement>(null);
  const [routes,setRoutes]=useState<ReturnType<typeof dependencyRoutes>>(()=>new Map());
  useLayoutEffect(()=>{
    const chart=chartRef.current,svg=layer.current;
    if(!chart||!svg||!dependencyLines.length)return;
    const rows=Array.from(chart.querySelectorAll<HTMLButtonElement>(":scope > button"));
    const measure=()=>{
      const origin=svg.getBoundingClientRect();
      if(!origin.width)return;
      const boxes=rows.map((row):GanttBox|null=>{
        const rect=row.querySelector(".task-bar,.gate-marker")?.getBoundingClientRect();
        if(!rect)return null;
        const bounds=row.getBoundingClientRect();
        const extra=Array.from(row.querySelectorAll(".baseline,span[aria-hidden]"),el=>{
          const r=el.getBoundingClientRect();
          return {left:r.left-origin.left,right:r.right-origin.left};
        });
        return {left:rect.left-origin.left,right:rect.right-origin.left,
          top:rect.top-origin.top,bottom:rect.bottom-origin.top,
          rowTop:bounds.top-origin.top,rowBottom:bounds.bottom-origin.top,extra};
      });
      setRoutes(dependencyRoutes(dependencyLines,boxes,2,origin.width-3));
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(chart);
    return ()=>observer.disconnect();
  },[dependencyLines,range,chartWidth,showBaseline,baselineByTask,zoom]);
  const cascade=(taskId:string,start:string,end:string)=>{const updates=new Map<string,ScheduleUpdate>([[taskId,{id:taskId,plannedStart:start,plannedEnd:end,durationDays:durationFromRange(start,end)}]]);if(!autoShift)return [...updates.values()];const byCode=new Map(tasks.map(task=>[task.wbsCode,task]));const queue=[tasks.find(task=>task.id===taskId)?.wbsCode||""];while(queue.length){const predecessorCode=queue.shift()!;const predecessor=byCode.get(predecessorCode);const predecessorUpdate=predecessor?updates.get(predecessor.id):undefined;const predecessorEnd=predecessorUpdate?.plannedEnd||predecessor?.plannedEnd;if(!predecessorEnd)continue;tasks.filter(task=>task.predecessorCode===predecessorCode).forEach(task=>{const nextStart=nextBusinessDate(predecessorEnd),nextEnd=endFromDuration(nextStart,task.durationDays);updates.set(task.id,{id:task.id,plannedStart:nextStart,plannedEnd:nextEnd,durationDays:task.durationDays});queue.push(task.wbsCode)})}return [...updates.values()]};
  const persist=async(updates:ScheduleUpdate[])=>{if(!canEdit||saving||!updates.length)return false;setSaving(true);setNotice("");try{const response=await fetch(`/api/projects/${projectId}/schedule`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({updates,autoShift})});const result=await response.json();if(!response.ok)throw new Error(result.error||"일정을 저장하지 못했습니다.");onChanged(result.updates??updates);setNotice(`${result.updates?.length??updates.length}개 일정이 저장되었습니다.`);return true}catch(reason){setNotice(reason instanceof Error?reason.message:"일정을 저장하지 못했습니다.");return false}finally{setSaving(false)}};
  const proposalSource=JSON.stringify([projectId,scheduleTasks,baseline.tasks]);
  useEffect(()=>{drag.current=null;setProposal(null)},[proposalSource,canEdit]);
  const buildRecoveryProposal=()=>{if(!canEdit||saving)return;try{const result=buildScheduleReplan(scheduleTasks,localCalendarDate());if(!result.updates.length){setProposal(null);setNotice("현재 일정에서 재조정이 필요한 미완료 업무가 없습니다.");return}setNotice("");setProposal({createdAt:Date.now(),...result,updates:result.updates.map(update=>({...update,name:displayTaskName(update)}))})}catch(reason){setProposal(null);setNotice(reason instanceof Error?reason.message:"일정 재조정안을 계산하지 못했습니다.")}};
  const applyProposal=async()=>{if(!proposal||!canEdit||saving)return;if(proposal.asOf!==localCalendarDate()){setProposal(null);setNotice("기준일이 변경되었습니다. 일정 재조정안을 다시 생성해 주세요.");return}if(await persist(proposal.updates.map(({id,plannedStart,plannedEnd,durationDays})=>({id,plannedStart,plannedEnd,durationDays}))))setProposal(null)};
  const begin=(event:ReactPointerEvent,task:ScheduleTask,mode:DragState["mode"])=>{if(!canEdit||saving||task.kind==="summary"||!task.plannedStart||!task.plannedEnd)return;event.stopPropagation();drag.current={taskId:task.id,mode,clientX:event.clientX,start:task.plannedStart,end:task.plannedEnd};event.currentTarget.setPointerCapture(event.pointerId)};
  const finish=(event:ReactPointerEvent)=>{const current=drag.current;drag.current=null;if(!canEdit||saving||!current||!chartRef.current)return;const delta=Math.round((event.clientX-current.clientX)/Math.max(1,chartRef.current.clientWidth)*range.days);if(!delta)return;const task=tasks.find(item=>item.id===current.taskId);if(!task)return;let start=current.start,end=current.end;if(current.mode==="move"){start=shiftBusinessDate(start,delta);end=endFromDuration(start,task.durationDays)}else if(current.mode==="start"){start=shiftBusinessDate(start,delta);if(parse(start)>parse(end))start=end}else{end=shiftBusinessDate(end,delta);if(parse(end)<parse(start))end=start}void persist(cascade(current.taskId,start,end))};
  return <section className={`wv2-advanced-gantt ${zoom==="fit"?"fit":""}`}><header className="wv2-gantt-command"><div style={{display:"flex",alignItems:"center",gap:8,whiteSpace:"nowrap",minWidth:0}}><b>{baselineLabel||"Baseline 없음"}</b><span style={{fontSize:12,color:"#7a8790"}}>({baseline.baseline?`변경 ${baseline.summary.changed}건 · 지연 ${baseline.summary.delayed}건 · 최대 ${baseline.summary.maxDelayDays}일`:"프로젝트 시작 시 기준 일정이 저장됩니다."})</span><span style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:12,color:"#5d6b74",marginLeft:2}}><i className="legend baseline"/>Baseline</span></div><nav>{!baseline.baseline&&canInitializeBaseline&&<button disabled={baselineSaving} onClick={()=>void initializeBaseline()}>{baselineSaving?"등록 중…":"초기 Baseline 등록"}</button>}<WbsHierarchyControls collapseAll={collapseAll} expandAll={expandAll}/><WbsScheduleToolbarControls zoom={zoom} onZoom={setZoom}/><button className={showDependencies?"active":""} onClick={()=>setShowDependencies(value=>!value)}><GitBranch size={18}/>의존선</button><button className={showBaseline?"active":""} onClick={()=>setShowBaseline(value=>!value)}>Baseline</button><button className={showCritical?"active":""} onClick={()=>setShowCritical(value=>!value)}>Critical Path</button><button disabled={!canEdit||saving} className={canEdit&&autoShift?"active":""} onClick={()=>setAutoShift(value=>!value)}><MoveHorizontal size={18}/>후속 자동조정</button><span className="wv2-gantt-end-actions"><button disabled={!canEdit||saving} onClick={buildRecoveryProposal}><RotateCcw size={18}/>일정 재조정안</button><GanttPdf key={"pdf"+projectId} project={reportProject} all={scheduleTasks} visible={displayTasks} baseline={baseline} network={rows=>rows===displayTasks?analysis:analyzeNetwork(rows)} titleFor={displayTaskName} dependencies={showDependencies} critical={showCritical} showBaseline={showBaseline}/><GanttFullscreen key={projectId}/></span></nav></header>{notice&&<p className="wv2-gantt-notice"><Save size={18}/>{saving?"일정 저장 중…":notice}</p>}{canEdit&&proposal&&<section className="wv2-gantt-proposal"><header><div><small>SCHEDULE REPLAN · APPROVAL REQUIRED</small><b>일정 재조정안 {proposal.updates.length}건</b><span>승인 전에는 현재 일정이 변경되지 않습니다. 프로젝트 전체 기준 · 기준일 {proposal.asOf} · 잔여 기간은 진척률 기준 추정이며 담당자·자원 확보 확인이 필요합니다.</span></div><button aria-label="재조정안 닫기" onClick={()=>setProposal(null)}><X size={18}/></button></header><div className="wv2-gantt-proposal-table"><div><b>WBS · Task</b><b>현재 일정</b><b>제안 일정</b><b>근거</b></div>{proposal.updates.map(update=><article key={update.id}><span><b>{update.wbsCode}</b>{update.name}</span><span>{update.currentStart} → {update.currentEnd}</span><span>{update.plannedStart} → {update.plannedEnd}</span><span>{update.reason}</span></article>)}</div><footer><span>예상 완료 {proposal.expectedEnd}{baseline.tasks.some(task=>task.plannedEnd)?` · Baseline 완료 ${baseline.tasks.map(task=>task.plannedEnd||"").sort().at(-1)} · 차이 ${Math.round((parse(proposal.expectedEnd)-parse(baseline.tasks.map(task=>task.plannedEnd||"").sort().at(-1)))/DAY)}일`:""} · 생성 {new Date(proposal.createdAt).toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit"})} · 변경 항목을 확인한 뒤 적용하세요.</span><button onClick={()=>setProposal(null)}>취소</button><button className="primary" disabled={!canEdit||saving} onClick={()=>void applyProposal()}><CheckCircle2 size={18}/>{saving?"적용 중…":"승인 후 적용"}</button></footer></section>}<div className="wv2-advanced-gantt-grid" style={{gridTemplateColumns:"470px minmax(0,1fr)",overflowX:"hidden",overflowY:"auto"}}><div className="wv2-gantt-task-list"><header><span>WBS · Task</span><span>담당</span><span>진행률</span><span data-v2-tip="프로젝트 종료일을 늦추지 않고 해당 업무를 미룰 수 있는 기간">여유 일정</span></header>{displayTasks.map(task=><button key={task.id} onClick={()=>onSelect(task.id)} className={`${task.kind} ${showCritical&&analysis.get(task.id)?.critical?"critical":""}`}><span style={{paddingLeft:(task.level-1)*18}}>{task.kind==="summary"?<span role="button" tabIndex={0} data-v2-tip={collapsed.has(task.id)?"펼치기":"접기"} onClick={event=>{event.stopPropagation();toggle(task.id)}} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();event.stopPropagation();toggle(task.id)}}} style={{display:"inline-flex",width:18,height:18,alignItems:"center",justifyContent:"center",flex:"0 0 18px"}}><WbsCollapseChevron collapsed={collapsed.has(task.id)} size={18}/></span>:<WbsTaskIcon task={task}><span className="wv2-task-dot" aria-hidden="true" style={{flexShrink:0}}/></WbsTaskIcon>}<b>{task.wbsCode}</b><em data-v2-tip={displayTaskTitle(task)}>{displayTaskName(task)}{linkedGateSuffix(task)}</em></span><span>{task.assigneeName||"미배정"}</span><span>{task.progress}%</span><span>{task.kind==="task"?`${analysis.get(task.id)?.slack||0}일`:"—"}</span></button>)}</div><div className="wv2-gantt-time" ref={chartRef} style={{minWidth:0,marginLeft:gutterWidth}}><header style={{background:"#f7f9fa",zIndex:5}}>{timelineLabels.map(guide=><span key={`label-${guide.time}`} style={{left:`${guide.labelLeft}%`,zIndex:2,transform:"translateX(-50%)",fontSize:11,fontWeight:700,color:"#5d6b74"}}>{guide.label}</span>)}{weekendBands.map(band=><i key={`header-weekend-${band.time}`} aria-hidden style={{position:"absolute",zIndex:0,top:0,bottom:0,left:`${band.left}%`,width:`${band.width}%`,background:"rgba(148,163,184,.08)",pointerEvents:"none"}}/>)}{timelineGuides.map(guide=><i key={`header-line-${guide.time}`} aria-hidden style={{position:"absolute",zIndex:1,top:0,bottom:0,left:`${guide.left}%`,borderLeft:`1px solid ${guideColor(guide)}`,pointerEvents:"none"}}/>)}</header>{weekendBands.map(band=><i key={`body-weekend-${band.time}`} aria-hidden style={{position:"absolute",zIndex:0,top:44,bottom:0,left:`${band.left}%`,width:`${band.width}%`,background:"rgba(148,163,184,.055)",pointerEvents:"none"}}/>)}{timelineGuides.map(guide=><i key={`body-line-${guide.time}`} aria-hidden style={{position:"absolute",zIndex:1,top:44,bottom:0,left:`${guide.left}%`,borderLeft:`1px solid ${guideColor(guide)}`,pointerEvents:"none"}}/>)}{(showDependencies||showCritical)&&<svg ref={layer} className="wv2-dependency-layer" style={{zIndex:4,left:-gutterWidth,width:`calc(100% + ${gutterWidth}px)`}}>{dependencyLines.map(line=><GanttConnector key={line.id} route={routes.get(line.to)} critical={line.critical} normalColor="#6f7f8e"/>)}</svg>}{displayTasks.map(task=>{const base=baselineByTask.get(task.id),critical=showCritical&&analysis.get(task.id)?.critical,delayed=task.status!=="completed"&&task.progress<100&&Number.isFinite(parse(task.plannedEnd))&&parse(task.plannedEnd)<parse(new Date().toISOString().slice(0,10)),draggable=canEdit&&!saving&&task.kind!=="summary"&&!!task.plannedStart&&!!task.plannedEnd,barLeft=xFor(task.plannedStart),barWidth=widthFor(task.plannedStart,task.plannedEnd),showProgressInside=barWidth/100*chartWidth>=46,externalProgressLeft=Math.min(96,barLeft+barWidth);return <button key={task.id} data-v2-tip={`${displayTaskTitle(task)} · 계획 ${task.plannedStart||"미정"} ~ ${task.plannedEnd||"미정"}`} className={`${task.kind} ${task.taskType==="gate"?"gate":""} ${critical?"critical":""} ${delayed?"delayed":""}`} onClick={()=>onSelect(task.id)}><span className="row-line" style={{background:"none"}}/>{showBaseline&&base&&<i className="baseline" style={{left:`${xFor(base.plannedStart)}%`,width:`${widthFor(base.plannedStart,base.plannedEnd)}%`}}/>}{task.taskType==="gate"?<b className="gate-marker" style={{cursor:draggable?undefined:"pointer",left:`${barLeft}%`}} onPointerDown={draggable?event=>begin(event,task,"move"):undefined} onPointerUp={draggable?finish:undefined}/>:<><b className="task-bar" data-v2-tip={`계획 ${task.plannedStart||"미정"} ~ ${task.plannedEnd||"미정"} · 실적 ${task.progress}%${delayed?" · 지연":""}`} style={{cursor:draggable?undefined:"pointer",left:`${barLeft}%`,width:`${barWidth}%`,"--progress":`${task.progress}%`} as CSSProperties} onPointerDown={draggable?event=>begin(event,task,"move"):undefined} onPointerUp={draggable?finish:undefined}>{draggable&&<i className="resize start" style={dependencyLines.length?{opacity:0.15}:undefined} onPointerDown={event=>begin(event,task,"start")} onPointerUp={finish}/>}{showProgressInside&&<span>{task.progress}%</span>}{draggable&&<i className="resize end" style={dependencyLines.length?{opacity:0.15}:undefined} onPointerDown={event=>begin(event,task,"end")} onPointerUp={finish}/>}</b>{!showProgressInside&&<span aria-hidden style={{position:"absolute",zIndex:4,left:`${externalProgressLeft}%`,top:"50%",transform:"translate(6px,-50%)",fontSize:11,fontWeight:700,color:delayed?"#c45a00":"#52626d",whiteSpace:"nowrap",pointerEvents:"none"}}>{task.progress}%</span>}</>}</button>})}<div className="today" style={{left:`${xFor(iso(Date.now()))}%`}}><span>오늘</span></div></div></div></section>;
}
