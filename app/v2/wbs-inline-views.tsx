"use client";
import {linkedGateSuffix} from "../../lib/wbs-builder";
import {gateTaskKind,WbsTaskIcon,type GateIconTask} from "./wbs-task-icon";

import {isTaskDelayed,wbsDisplayStatus} from "../../lib/task-delay";
import "./work-calendar.css";
import {shiftBusinessDate,toBusinessDate,endFromDuration} from "./business-calendar";
import {localCalendarDate} from "../../lib/local-calendar-date";

import {useMemo,useState,type ComponentType,type CSSProperties,type ReactNode} from "react";
import {AlertTriangle,ChevronLeft,ChevronRight,FileText,Plus,X} from "lucide-react";
import {useAiContextSelection} from "./ai-context-selection";
import {filterCollapsedWbs,useSharedWbsCollapse,WbsCollapseChevron,WbsHierarchyControls,WbsScheduleToolbarControls} from "./wbs-collapse-state";

type Deliverable={id?:string;name:string;type?:string;required?:boolean;status?:string;documentKind?:"document"|"drawing"};
export type WbsInlineTask=GateIconTask&{id:string;wbsCode:string;parentId?:string|null;parentCode?:string|null;level:number;sortOrder:number;kind:"summary"|"task";name:string;taskType:"normal"|"gate";durationDays:number;plannedStart?:string;plannedEnd?:string;predecessorCode?:string;roleCode?:string;assigneeUserId?:string;assigneeName?:string;completionActor?:string;completionCriteria?:string;progress:number;status:string;deliverables:Deliverable[];issueCount?:number;draft?:boolean};
type Task=WbsInlineTask;
export type WbsInlineColumnKey="type"|"start"|"end"|"assignee"|"deliverables"|"issues"|"progress"|"status"|"actual";
type ColumnKey=WbsInlineColumnKey;
const statusLabel=(status:string)=>status==="completed"?"완료":status==="review"?"완료 검토":status==="active"?"진행 중":status==="hold"?"보류":status==="stopped"?"중단":status==="preparing"?"준비 중":"예정";
const isoShort=(value?:string)=>value?value.slice(5).replace("-","."):"미정";
const DAY=86_400_000;
const parseDay=(value?:string)=>value?Date.parse(`${value}T00:00:00Z`):Number.NaN;
const formatDay=(value:number)=>new Date(value).toISOString().slice(0,10);
const addDays=(value:number,days:number)=>value+days*DAY;
const taskRange=(tasks:Array<{plannedStart?:string;plannedEnd?:string}>)=>{const values=tasks.flatMap(task=>[parseDay(task.plannedStart),parseDay(task.plannedEnd)]).filter(Number.isFinite);const start=values.length?Math.min(...values):Date.now();const end=values.length?Math.max(...values):addDays(start,28);return {start,end:Math.max(end,addDays(start,1)),days:Math.max(1,Math.ceil((Math.max(end,addDays(start,1))-start)/DAY)+1)}};
const issueCountFor=(task:Task,tasks:Task[])=>task.kind==="summary"?tasks.filter(candidate=>candidate.kind==="task"&&candidate.wbsCode.startsWith(`${task.wbsCode}.`)).reduce((sum,candidate)=>sum+Number(candidate.issueCount||0),0):Number(task.issueCount||0);
const displayTaskName=(task:Pick<Task,"wbsCode"|"name">)=>{const code=task.wbsCode.trim(),name=task.name.trim();if(!code||!name)return name;if(!name.toLowerCase().startsWith(code.toLowerCase()))return name;const rest=name.slice(code.length);return /^[\s·.:-]+/.test(rest)?rest.replace(/^[\s·.:-]+/,"").trim()||name:name};
const displayTaskTitle=(task:GateIconTask&Pick<Task,"wbsCode"|"name">)=>`${task.wbsCode} ${displayTaskName(task)}${linkedGateSuffix(task)}`.trim();
const weekLabel=(date:Date)=>`${date.getUTCMonth()+1}.${String(date.getUTCDate()).padStart(2,"0")}`;

type ListProps={canEditPlan:boolean;headerFilter?:(key:string,title?:ReactNode)=>ReactNode;tasks:Task[];columns:Set<ColumnKey>;selectedId:string;collapsed:Set<string>;onCollapse:(id:string)=>void;onSelect:(id:string)=>void;onActual:(id:string)=>void;patchTask:(id:string,patch:Partial<Task>)=>void};
export function ListView({canEditPlan,headerFilter,tasks,columns,selectedId,onSelect,onActual,patchTask}:ListProps){
  const selection=useAiContextSelection("WBS 목록");const {collapsed,toggle,collapseAll,expandAll}=useSharedWbsCollapse(tasks);const displayRows=filterCollapsedWbs(tasks,collapsed);const leaves=tasks.filter(task=>task.kind==="task");const itemFor=(task:Task)=>({id:task.id,kind:"WBS",title:displayTaskTitle(task),meta:`상태 ${statusLabel(task.status)} · 진척률 ${task.progress}% · ${task.assigneeName||task.roleCode||"미배정"}`});const allSelected=Boolean(leaves.length)&&leaves.every(task=>selection.has(itemFor(task)));
  return <div className="wv2-table-wrap"><WbsScheduleToolbarControls showPeriod={false}/><table className="wv2-table"><thead><tr><th className="check"><input type="checkbox" checked={allSelected} onChange={()=>leaves.forEach(task=>{const context=itemFor(task);if(allSelected?selection.has(context):!selection.has(context))selection.toggle(context)})}/></th><th className="task"><span style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}><span>WBS / 업무</span><WbsHierarchyControls collapseAll={collapseAll} expandAll={expandAll}/></span></th>{columns.has("type")&&<th>{headerFilter?.("type")??"구분"}</th>}{columns.has("start")&&<th>{headerFilter?.("start")??"계획 시작"}</th>}{columns.has("end")&&<th>{headerFilter?.("end")??"계획 종료"}</th>}{columns.has("assignee")&&<th>{headerFilter?.("assignee")??"담당"}</th>}{columns.has("deliverables")&&<th>{headerFilter?.("deliverables")??"산출물"}</th>}{columns.has("issues")&&<th>{headerFilter?.("issues")??"이슈"}</th>}{columns.has("progress")&&<th className="progress">{headerFilter?.("progress")??"진척률"}</th>}{columns.has("status")&&<th>{headerFilter?.("status")??"상태"}</th>}{columns.has("actual")&&<th>실적</th>}</tr></thead><tbody>{displayRows.map(task=><tr key={task.id} className={`${selectedId===task.id?"selected":""} ${task.kind==="summary"?"summary":""} ${isTaskDelayed(task)?"delayed":""}`} onClick={()=>onSelect(task.id)}><td className="check"><input type="checkbox" disabled={task.kind==="summary"} checked={task.kind==="task"&&selection.has(itemFor(task))} onChange={()=>task.kind==="task"&&selection.toggle(itemFor(task))} onClick={event=>event.stopPropagation()}/></td><td className="task"><div data-v2-tip={displayTaskTitle(task)} style={{"--indent":task.level-1} as CSSProperties}>{task.kind==="summary"?<button data-v2-tip={collapsed.has(task.id)?"펼치기":"접기"} aria-label={collapsed.has(task.id)?"펼치기":"접기"} onClick={event=>{event.stopPropagation();toggle(task.id)}}><WbsCollapseChevron collapsed={collapsed.has(task.id)} size={18}/></button>:<WbsTaskIcon task={task}><span className="wv2-task-dot"/></WbsTaskIcon>}<b>{task.wbsCode}</b><span key={canEditPlan?"edit":"read"} contentEditable={canEditPlan} suppressContentEditableWarning onBlur={canEditPlan?event=>{
    const name=event.currentTarget.textContent?.trim();
    if(name&&name!==displayTaskName(task))patchTask(task.id,{name});
  }:undefined}>{displayTaskName(task)}</span>{linkedGateSuffix(task)&&<span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",color:"var(--teal-dark)"}}>{linkedGateSuffix(task)}</span>}{task.draft&&<em>초안</em>}</div></td>{columns.has("type")&&<td><span className={`wv2-kind ${task.taskType}`}>{task.kind==="summary"?`${task.level}레벨 그룹`:task.taskType==="gate"?"Gate Task":"일반 Task"}</span></td>}{columns.has("start")&&<td>{isoShort(task.plannedStart)}</td>}{columns.has("end")&&<td>{isoShort(task.plannedEnd)}</td>}{columns.has("assignee")&&<td>{task.assigneeName||task.roleCode||"미배정"}</td>}{columns.has("deliverables")&&<td><button className="wv2-count" onClick={event=>{event.stopPropagation();onSelect(task.id)}}><FileText size={18}/>{task.deliverables.length}</button></td>}{columns.has("issues")&&<td><span className="wv2-count"><AlertTriangle size={18}/>{issueCountFor(task,tasks)}</span></td>}{columns.has("progress")&&<td className="progress"><div><i style={{width:`${task.progress}%`}}/><span>{task.progress}%</span></div></td>}{columns.has("status")&&<td><select value={wbsDisplayStatus(task)} disabled={task.status==="review"||isTaskDelayed(task)} onClick={event=>event.stopPropagation()} onChange={event=>patchTask(task.id,{status:event.target.value})}><option value="delayed" disabled>지연</option><option value="planned">예정</option><option value="active">진행 중</option><option value="hold">보류</option><option value="review">완료 검토</option><option value="completed">완료</option></select></td>}{columns.has("actual")&&<td>{task.kind==="task"&&<button className="wv2-inline-action" onClick={event=>{event.stopPropagation();onActual(task.id)}}>{task.status==="review"?"검토":"입력"}</button>}</td>}</tr>)}{!displayRows.length&&<tr><td colSpan={columns.size+2}>조건에 맞는 업무가 없습니다.</td></tr>}</tbody></table></div>;
}

export function TimelineView({tasks,onSelect}:{tasks:Task[];onSelect:(id:string)=>void}){
  const [zoom,setZoom]=useState<"week"|"month"|"fit">("fit");const {collapsed,toggle,collapseAll,expandAll}=useSharedWbsCollapse(tasks);const displayRows=filterCollapsedWbs(tasks,collapsed);
  const actual=taskRange(tasks),pad=zoom==="week"?3:zoom==="month"?7:1,start=actual.start-pad*DAY,end=actual.end+pad*DAY,days=Math.max(1,Math.ceil((end-start)/DAY)+1),range={start,end,days};
  const x=(time:number)=>Math.max(0,Math.min(100,(time-range.start)/DAY/range.days*100));
  const guides:Array<{time:number;major:boolean;label?:string}>=[];
  const put=(time:number,major:boolean,label?:string)=>{if(time<range.start||time>range.end)return;const existing=guides.find(guide=>guide.time===time);if(!existing){guides.push({time,major,label});return}if(major&&!existing.major)existing.major=true;if(label&&!existing.label)existing.label=label};
  const firstDay=Math.floor(range.start/DAY)*DAY,lastDay=Math.ceil(range.end/DAY)*DAY;
  if(zoom==="week"){
    for(let time=firstDay;time<=lastDay;time+=DAY){const date=new Date(time),monday=date.getUTCDay()===1;put(time,monday,monday?weekLabel(date):undefined)}
  }else if(zoom==="month"){
    for(let time=firstDay;time<=lastDay;time+=DAY){const date=new Date(time);if(date.getUTCDay()===1)put(time,false);if(date.getUTCDate()===1)put(time,true,date.toLocaleDateString("ko-KR",{month:"short",timeZone:"UTC"}))}
  }else{
    put(range.start,true,new Date(range.start).toLocaleDateString("ko-KR",{month:"short",timeZone:"UTC"}));
    const cursor=new Date(firstDay);cursor.setUTCDate(1);cursor.setUTCHours(0,0,0,0);while(cursor.getTime()<=lastDay){const time=cursor.getTime();put(time,true,cursor.toLocaleDateString("ko-KR",{month:"short",timeZone:"UTC"}));cursor.setUTCMonth(cursor.getUTCMonth()+1)}
  }
  const uniqueGuides=[...guides].sort((a,b)=>a.time-b.time);
  const majors=uniqueGuides.filter(guide=>guide.major&&guide.label);
  const labels=majors.map((guide,index)=>{const next=majors[index+1],left=x(guide.time),right=next?x(next.time):100;return {key:`label-${guide.time}`,left:left+(right-left)/2,label:guide.label!}}).filter(label=>label.left>=0&&label.left<=100);
  const weekendBands=zoom==="week"?Array.from({length:Math.max(0,Math.ceil((lastDay-firstDay)/DAY)+1)},(_,index)=>firstDay+index*DAY).filter(time=>{const day=new Date(time).getUTCDay();return day===0||day===6}).map(time=>({time,left:x(time),width:Math.max(0,x(time+DAY)-x(time))})):[];
  const lineColor=(major:boolean)=>major?"#cbd5dc":zoom==="week"?"#eef2f5":"#e7edf1";
  return <div className="wv2-timeline-shell"><WbsHierarchyControls collapseAll={collapseAll} expandAll={expandAll}/><WbsScheduleToolbarControls zoom={zoom} onZoom={setZoom}/><div className="wv2-timeline-scroll" style={{overflowX:"hidden",overflowY:"auto"}}><div className="wv2-timeline" style={{width:"100%",minWidth:0,boxSizing:"border-box","--timeline-label-width":"470px"} as CSSProperties}><div className="wv2-months" style={{position:"relative",display:"block",backgroundImage:"none"}}>{labels.map(label=><span key={label.key} style={{position:"absolute",left:`${label.left}%`,transform:"translateX(-50%)",whiteSpace:"nowrap",zIndex:2,fontSize:11,fontWeight:700,color:"#5d6b74"}}>{label.label}</span>)}{weekendBands.map(band=><i key={`header-weekend-${band.time}`} aria-hidden style={{position:"absolute",zIndex:0,top:0,bottom:0,left:`${band.left}%`,width:`${band.width}%`,background:"rgba(148,163,184,.08)",pointerEvents:"none"}}/>)}{uniqueGuides.map(guide=><i key={`header-guide-${guide.time}`} aria-hidden style={{position:"absolute",zIndex:1,top:0,bottom:0,left:`${x(guide.time)}%`,borderLeft:`1px solid ${lineColor(guide.major)}`,pointerEvents:"none"}}/>)}</div>{displayRows.map(task=>{const taskStart=Number.isFinite(parseDay(task.plannedStart))?parseDay(task.plannedStart):range.start;const taskEnd=Number.isFinite(parseDay(task.plannedEnd))?parseDay(task.plannedEnd):taskStart;return <button key={task.id} data-v2-tip={`${displayTaskTitle(task)} · 계획 ${task.plannedStart||"미정"} ~ ${task.plannedEnd||"미정"}`} className={`${task.kind==="summary"?"summary":""} ${isTaskDelayed(task)?"delayed":""}`} onClick={()=>onSelect(task.id)} style={{"--start":`${Math.max(.5,x(taskStart))}%`,"--width":`${Math.max(3,x(Math.max(taskStart,taskEnd)+DAY)-x(taskStart))}%`,"--level":task.level,backgroundImage:"none"} as CSSProperties}>{weekendBands.map(band=><i key={`row-weekend-${band.time}`} aria-hidden style={{position:"absolute",zIndex:0,top:0,bottom:0,left:`${band.left}%`,width:`${band.width}%`,background:"rgba(148,163,184,.06)",pointerEvents:"none"}}/>)}{uniqueGuides.map(guide=><i key={`row-guide-${guide.time}`} aria-hidden style={{position:"absolute",zIndex:0,top:0,bottom:0,left:`${x(guide.time)}%`,borderLeft:`1px solid ${lineColor(guide.major)}`,pointerEvents:"none"}}/>)}<b data-v2-tip={displayTaskTitle(task)} style={{display:"flex",alignItems:"center",gap:5}}>{task.kind==="summary"?<span role="button" tabIndex={0} data-v2-tip={collapsed.has(task.id)?"펼치기":"접기"} onClick={event=>{event.stopPropagation();toggle(task.id)}} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();event.stopPropagation();toggle(task.id)}}} style={{display:"inline-flex",width:18,height:18,alignItems:"center",justifyContent:"center",flex:"0 0 18px"}}><WbsCollapseChevron collapsed={collapsed.has(task.id)} size={18}/></span>:<WbsTaskIcon task={task}><span className="wv2-task-dot" aria-hidden="true" style={{flexShrink:0}}/></WbsTaskIcon>}<span>{displayTaskTitle(task)}</span></b><span style={{zIndex:2}}><i style={{width:`${task.progress}%`}}/></span></button>})}</div></div></div>
}

export function KanbanView({tasks,onSelect,onAdd,patchTask,canAdd}:{tasks:Task[];onSelect:(id:string)=>void;onAdd:(status:string)=>void;patchTask:(id:string,patch:Partial<Task>)=>void;canAdd:boolean}){const cols=["planned","active","hold","completed"],today=localCalendarDate();
  return <div className="wv2-kanban">{cols.map(status=><section key={status} onDragOver={event=>event.preventDefault()} onDrop={event=>patchTask(event.dataTransfer.getData("task"),{status})}><header><span className={status}/><b>{statusLabel(status)}</b><em>{tasks.filter(task=>task.kind==="task"&&task.status===status).length}</em><button disabled={!canAdd} data-v2-tip={canAdd?"업무 추가":"준비 상태에서만 추가할 수 있습니다."} aria-label={canAdd?"업무 추가":"준비 상태에서만 추가할 수 있습니다."} onClick={()=>canAdd&&onAdd(status)}><Plus size={18}/></button></header>{tasks.filter(task=>task.kind==="task"&&task.status===status).map(task=>{const delayed=isTaskDelayed(task,today),suffix=linkedGateSuffix(task);
  const days=(parseDay(task.plannedEnd)-parseDay(today))/DAY;
  const deadline=task.status==="completed"||task.progress>=100||!Number.isFinite(days)?"":days===0?"D-Day":days<0?"D+"+Math.abs(days):"D-"+days;
  return <article key={task.id} className={delayed?"delayed":""} draggable onDragStart={event=>event.dataTransfer.setData("task",task.id)} onClick={()=>onSelect(task.id)}><small><span><WbsTaskIcon task={task}/>{task.wbsCode}</span><span className="board-counts"><span data-v2-tip="산출물"><FileText size={18}/>{task.deliverables.length}</span><span data-v2-tip="이슈"><AlertTriangle size={18}/>{task.issueCount||0}</span></span></small><b data-v2-tip={displayTaskName(task)+suffix}>{displayTaskName(task)}{suffix&&<span className="wv2-kanban-links">{suffix}</span>}</b><div className="board-person"><span><i aria-hidden="true">{task.assigneeName?.trim().slice(0,1)||"–"}</i>{task.assigneeName||"미배정"}</span><time dateTime={task.plannedEnd}>{deadline&&<strong>{deadline}</strong>} {isoShort(task.plannedEnd)}</time></div><footer><i style={{width:`${task.progress}%`}}/><em>{task.progress}%</em></footer></article>})}<button className="wv2-kanban-add" disabled={!canAdd} onClick={()=>canAdd&&onAdd(status)}><Plus size={18}/> 업무 추가</button></section>)}</div>}

type CalendarUpdate={id:string;plannedStart:string;plannedEnd:string;durationDays:number};
export function CalendarView({tasks,onSelect,onAdd,canAdd,projectId,onChanged,confirm}:{
  tasks:Task[];onSelect:(id:string)=>void;onAdd:(date:string)=>void;canAdd:boolean;projectId:string;
  onChanged:(updates:CalendarUpdate[])=>void;confirm:(title:string,message:string)=>Promise<boolean>;
}){
  const today=localCalendarDate();
  const [anchor,setAnchor]=useState(()=>parseDay(today));
  const [period,setPeriod]=useState(1);
  const [selected,selectDate]=useState("");
  const week=period===0, multi=period>1;
  const periods:Record<number,string>={0:"주간",1:"월간",3:"3개월",6:"6개월",12:"연간"};
  const weekdays=["월","화","수","목","금","토","일"];
  const [mode,setMode]=useState("end");
  const [expanded,setExpanded]=useState("");
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState("");
  const date=new Date(anchor),year=date.getUTCFullYear(),month=date.getUTCMonth();
  const first=week?anchor:Date.UTC(year,month,1);
  const start=addDays(first,-((new Date(first).getUTCDay()+6)%7));
  const weeks=week?1:Math.ceil((Date.UTC(year,month+1,1)-start)/(7*DAY));
  const days=Array.from({length:weeks*7},(_,i)=>formatDay(addDays(start,i)));
  const origin=period===12?0:month;
  const monthStart=(offset:number)=>Date.UTC(year,origin+offset,1);
  const monthTitle=(offset:number)=>{
    const d=new Date(monthStart(offset));
    return d.getUTCFullYear()+"년 "+(d.getUTCMonth()+1)+"월";
  };
  const heading=week?days[0]+" ~ "+days[6]:period===12?year+"년":monthTitle(0)+(multi?" ~ "+monthTitle(period-1):"");
  const unit=week?"주":period===1?"달":period===12?"해":period+"개월";
  const from=multi?monthStart(0):start, until=multi?monthStart(period):addDays(start,days.length);
  const byDay=useMemo(()=>{
    const index=new Map<string,Task[]>();
    for(const task of tasks){
      const a=mode==="range"?task.plannedStart||task.plannedEnd:mode==="start"?task.plannedStart:task.plannedEnd;
      const b=mode==="range"?task.plannedEnd||a:a;
      const end=Math.min(parseDay(b),until-DAY);
      for(let d=Math.max(from,parseDay(a));d<=end;d+=DAY){
        const key=formatDay(d);
        if(!index.has(key))index.set(key,[]);
        index.get(key)!.push(task);
      }
    }
    return index;
  },[tasks,mode,from,until]);
  const toneOf=(task:Task)=>{
    const left=(parseDay(task.plannedEnd)-parseDay(today))/DAY;
    return task.status==="completed"||task.progress>=100?"done":isTaskDelayed(task,today)?"late":left>=0&&left<=3?"due":task.status==="active"?"active":"planned";
  };
  const jump=(next:number)=>{setAnchor(next);setExpanded("");selectDate("")};
  const move=(step:number)=>jump(week?addDays(anchor,step*7):monthStart(step*period));
  const drop=async(id:string,target:string,source:string)=>{
    const task=tasks.find(t=>t.id===id);
    if(!canAdd||saving||!task||task.draft||!task.plannedStart||!task.plannedEnd||source===target)return;
    const durationDays=task.durationDays;
    const plannedStart=mode==="end"?shiftBusinessDate(toBusinessDate(target),1-Math.max(1,durationDays)):
      toBusinessDate(formatDay(addDays(parseDay(task.plannedStart),(parseDay(target)-parseDay(source))/DAY)));
    const plannedEnd=endFromDuration(plannedStart,durationDays);
    if(plannedStart===task.plannedStart&&plannedEnd===task.plannedEnd)return;
    if(!await confirm("계획 일정 이동",displayTaskTitle(task)+" · "+plannedStart+" ~ "+plannedEnd+" (근무일 기준)으로 변경할까요?"))return;
    setSaving(true);
    try{
      const updates=[{id,plannedStart,plannedEnd,durationDays}];
      const response=await fetch(`/api/projects/${projectId}/schedule`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({updates,autoShift:false})});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"일정을 저장하지 못했습니다.");
      onChanged(result.updates??updates);
      setNotice("일정을 저장했습니다.");
    }catch(error){setNotice(error instanceof Error?error.message:"일정을 저장하지 못했습니다.")}
    finally{setSaving(false)}
  };
  return <div className="work-calendar">
    <header>
      <button aria-label={"이전 "+unit} onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
      <button onClick={()=>jump(parseDay(today))}>오늘</button>
      <button aria-label={"다음 "+unit} onClick={()=>move(1)}><ChevronRight size={18}/></button>
      <b aria-live="polite">{heading}</b>
      {[0,1,3,6,12].map(n=><button key={n} aria-pressed={period===n} onClick={()=>{setPeriod(n);jump(selected?parseDay(selected):anchor)}}>{periods[n]}</button>)}
      <select aria-label="일정 표시 기준" value={mode} onChange={e=>{setMode(e.target.value);setExpanded("")}}>
        <option value="end">마감일</option><option value="start">시작일</option><option value="range">업무 기간</option>
      </select>
      {notice&&<button role="status" onClick={()=>setNotice("")}>{notice} ×</button>}
      <aside>{[["planned","예정"],["active","진행 중"],["due","마감 3일 이내"],["late","지연"],["done","완료"]].map(([key,label])=><span className={key} key={key}>{label}</span>)}</aside>
    </header>
    <div className="wc-body">
    {multi?<div className="wc-scroll" key={heading}>
      <div className={"wc-months wc-period-"+period}>
        {Array.from({length:period},(_,offset)=>{
          const base=monthStart(offset), pad=(new Date(base).getUTCDay()+6)%7;
          const count=(monthStart(offset+1)-base)/DAY;
          return <section className="wc-month" key={base}>
            <button className="wc-heading" data-v2-tip="월간 보기" onClick={()=>{setPeriod(1);jump(base)}}>{monthTitle(offset)}</button>
            <div className="wc-dates">
              {weekdays.map(label=><b key={label}>{label}</b>)}
              {Array.from({length:count},(_,i)=>{
                const day=formatDay(addDays(base,i)), items=byDay.get(day)??[];
                const gate=items.find(t=>gateTaskKind(t)==="gate");
                const preview=gate||items[0];
                const second=period===3?items.find(t=>t!==preview):undefined;
                const tones=Array.from(new Set(items.map(toneOf)));
                const cell=pad+i;
                const edges=(cell%7===6?" wc-sunday":"")+(i===0&&pad?" wc-first":"")+
                  (i+7>=count&&cell<35?" wc-bottom":"");
                return <button key={day} className={"wc-date"+edges} style={i===0?{gridColumnStart:pad+1}:undefined}
                  aria-pressed={selected===day} aria-current={day===today?"date":undefined}
                  aria-label={day+" 업무 "+items.length+"건"+(gate?" · Gate":"")}
                  data-v2-tip={preview?displayTaskTitle(preview)+(items.length>1?" 외 "+(items.length-1)+"건":""):undefined}
                  onClick={()=>selectDate(day)}>
                  <time>{i+1}</time>
                  {gate&&<i className="wc-gate" aria-hidden="true"/>}
                  {preview&&<span className="wc-count">{items.length}</span>}
                  {period===3&&preview?<><span className={"wc-preview "+toneOf(preview)}>{displayTaskName(preview)}</span>
                    {second&&<span className={"wc-preview wc-second "+toneOf(second)}>{displayTaskName(second)}</span>}</>:
                    <span className="wc-dots">{tones.map(t=><i key={t} className={t}/>)}</span>}
                </button>
              })}
            </div>
          </section>
        })}
      </div>
    </div>:<div className="wc-scroll" key={heading}><div className="wc-grid" style={{gridTemplateRows:"32px repeat("+weeks+", minmax(132px, auto))"}}>
      {weekdays.map(label=><b key={label}>{label}</b>)}
      {days.map(day=>{
        const matches=byDay.get(day)??[];
        const items=!week&&matches.length>3?[...matches].sort((a,b)=>Number(b.taskType==="gate")-Number(a.taskType==="gate")):matches;
        const limit=week||expanded===day?items.length:3;
        return <section key={day} className={day===today?"today":!week&&day.slice(0,7)!==formatDay(first).slice(0,7)?"outside":""}
          onDragOver={e=>{if(canAdd&&e.dataTransfer.types.includes("application/x-wbs-calendar"))e.preventDefault()}}
          onDrop={e=>{e.preventDefault();const [source,id]=e.dataTransfer.getData("application/x-wbs-calendar").split("|");if(days.includes(source))void drop(id,day,source)}}
          onDoubleClick={e=>{if(canAdd&&e.target===e.currentTarget)onAdd(day)}}>
          <div>{canAdd&&<button aria-label={day+" 업무 추가"} onClick={()=>onAdd(day)}><Plus size={18}/></button>}
            <button aria-label={day+" 업무 보기"} onClick={()=>selectDate(day)}><time aria-current={day===today?"date":undefined}>{week?day.slice(5).replace("-","/"):Number(day.slice(-2))}</time></button>
          </div>
          {items.slice(0,limit).map(task=>{
            const tone=toneOf(task);
            const person=task.assigneeName||"미배정";
            return <button key={task.id} className={"wc-item "+tone} onClick={()=>onSelect(task.id)}
              draggable={canAdd&&!saving&&!task.draft&&!!task.plannedStart&&!!task.plannedEnd}
              onDragStart={e=>e.dataTransfer.setData("application/x-wbs-calendar",day+"|"+task.id)}
              data-v2-tip={displayTaskTitle(task)+" · "+person+" · "+task.progress+"% · "+task.plannedStart+" ~ "+task.plannedEnd} aria-label={displayTaskTitle(task)+" · "+person+" · "+task.progress+"% · "+task.plannedStart+" ~ "+task.plannedEnd}>
              <WbsTaskIcon task={task}/><span>{displayTaskName(task)}{linkedGateSuffix(task)}</span>
              <small>{person} · {task.progress}%</small>
            </button>
          })}
          {!week&&items.length>3&&<button className="wc-more" onClick={()=>setExpanded(expanded===day?"":day)}>{expanded===day?"접기":"+"+(items.length-3)+"건 더보기"}</button>}
        </section>
      })}
    </div></div>}
    {selected&&<section className="wc-agenda" aria-label="날짜별 업무">
      <header><strong>{selected} · {byDay.get(selected)?.length??0}건</strong>
        {canAdd&&<button aria-label={selected+" 새 업무"} onClick={()=>onAdd(selected)}><Plus size={18}/></button>}
        <button aria-label="날짜별 업무 닫기" onClick={()=>selectDate("")}><X size={18}/></button>
      </header>
      {!byDay.has(selected)&&<p>표시할 업무가 없습니다.</p>}
      {byDay.get(selected)?.map(task=><button key={task.id} className={toneOf(task)} onClick={()=>{selectDate("");onSelect(task.id)}}>
        <strong><WbsTaskIcon task={task}/>{displayTaskTitle(task)}</strong>
        <span>{task.assigneeName||"미배정"} · {task.progress}%</span>
        <small>{task.plannedStart||"미정"} ~ {task.plannedEnd||"미정"}</small>
      </button>)}
    </section>}
    </div>
  </div>
}

function Empty({icon:Icon,title}:{icon:ComponentType<{size?:number}>;title:string}){return <div className="wv2-empty"><Icon size={28}/><b>{title}</b></div>}
