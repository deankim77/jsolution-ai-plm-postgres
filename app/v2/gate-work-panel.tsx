"use client";
import "./panel-subtabs.css";
import {gateProcesses,type GateOrigin} from "../../lib/project-gate-process";
import {invalidateProjectDashboard} from "./project-dashboard-data-store";

import {useEffect,useState} from "react";
import {Check,ChevronRight,Clock3,ShieldCheck} from "lucide-react";
import "./gate-work-panel.css";

type Project={id:string;name:string};
type Task={id:string;wbsCode:string;name:string;taskType:string;assigneeName?:string;roleCode?:string;refs?:{source:string}[]};
type GateDecision="PASS"|"CONDITIONAL_PASS"|"REJECT"|"DEFER"|null;
type Gate={origin?:GateOrigin;taskId:string;gateCode:string;name:string;plannedDate?:string;status:string;progress:number;decision?:GateDecision;note?:string;decidedAt?:number;decidedBy?:string;activityCount:number;completedActivityCount:number;missingRequiredDeliverables:number;openGateIssues:number};
type GateWarnings={message?:string;incompleteTasks?:unknown[];missingDeliverables?:unknown[]}|null;

const gateCompleted=(decision?:GateDecision)=>decision==="PASS"||decision==="CONDITIONAL_PASS";
const decisionLabel=(decision?:GateDecision,status?:string)=>decision==="PASS"?"승인 완료":decision==="CONDITIONAL_PASS"?"조건부 승인":decision==="REJECT"?"반려":decision==="DEFER"?"보류":status==="review"?"검토 중":"예정";
const decisionClass=(decision?:GateDecision,status?:string)=>decision==="PASS"?"passed":decision==="CONDITIONAL_PASS"?"conditional":decision==="REJECT"?"rejected":decision==="DEFER"?"deferred":status==="review"?"current":"planned";


export function GateWorkPanel({project,tasks,selectedTaskId,onOpenTask}:{selectedTaskId?:string;project:Project|null;tasks:Task[];onOpenTask:(taskId:string)=>void}){
  const [gates,setGates]=useState<Gate[]>([]),[expanded,setExpanded]=useState<number|null>(null),[notes,setNotes]=useState<Record<string,string>>({}),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
  const load=async()=>{if(!project){setGates([]);return}try{const response=await fetch(`/api/projects/${project.id}/gates`,{cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error||"Gate 정보를 불러오지 못했습니다.");const next=(data.gates??[]) as Gate[];setGates(next);setExpanded(null)}catch(reason){setNotice(reason instanceof Error?reason.message:"Gate 정보를 불러오지 못했습니다.")}};
  const [chosen,setChosen]=useState("");
  useEffect(()=>{void load()},[project?.id]);
  const processes=gateProcesses(gates);
  const selected=tasks.find(t=>t.id===selectedTaskId);
  const related=processes.find(p=>p.items.some(g=>g.taskId===selectedTaskId))
    ?? processes.find(p=>selected?.refs?.some(r=>p.id==="template:"+r.source));
  const active=processes.find(p=>p.id===chosen)??related??processes[0];
  const items=active?.items??[];
  const pending=active?.current;
  const currentCode=pending?.origin?.code||pending?.gateCode;
  const note=pending?notes[pending.taskId]??"":"";
  const decide=async(gate:Gate,decision:Exclude<GateDecision,null>)=>{if(!project||saving)return;if(decision!=="PASS"&&!note.trim()){setNotice("PASS 이외 결정에는 검토 의견을 입력해 주세요.");return}setSaving(true);setNotice("");try{const response=await fetch(`/api/projects/${project.id}/gates`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({taskId:gate.taskId,decision,note:note.trim()})});const result=await response.json() as {error?:string;warnings?:GateWarnings};if(!response.ok)throw new Error(result.error||"Gate 결정을 저장하지 못했습니다.");invalidateProjectDashboard(project.id);setNotes(prev=>({...prev,[gate.taskId]:""}));setExpanded(null);setNotice(decision==="PASS"?(result.warnings?.message?`${gate.origin?.code||gate.gateCode} 승인 완료 · ${result.warnings.message}`:`${gate.origin?.code||gate.gateCode} 승인 완료`):decision==="CONDITIONAL_PASS"?`${gate.origin?.code||gate.gateCode} 조건부 승인 완료`:`${gate.origin?.code||gate.gateCode} 결정을 저장했습니다.`);await load();window.dispatchEvent(new CustomEvent("v2-project-data-updated",{detail:{projectId:project.id}}))}catch(reason){setNotice(reason instanceof Error?reason.message:"Gate 결정을 저장하지 못했습니다.")}finally{setSaving(false)}};
  if(!project)return <div className="wv2-gate-panel-empty"><ShieldCheck size={26}/><b>프로젝트를 선택해 주세요.</b></div>;
  return <div className="wv2-gate-panel">
    {processes.length>1&&<nav className="wv2-panel-subtabs" aria-label="Gate 프로세스">
      {processes.map(p=><button type="button" key={p.id} disabled={saving} aria-pressed={active===p}
        className={active===p?"active":""} onClick={()=>{setChosen(p.id);setExpanded(null);setNotice("")}}>
        {p.name} {p.passed}/{p.items.length}
      </button>)}
    </nav>}
    <header><div><small>STAGE · GATE</small><h3>Gate 진행·승인</h3></div><span>{!items.length?"미등록":!pending?"전체 승인 완료":`현재 ${currentCode}`}</span></header><div className="wv2-gate-steps">{items.map((gate,index)=>{const current=gate===pending,open=expanded===null?current:expanded===index,completed=gateCompleted(gate.decision),task=tasks.find(item=>item.id===gate.taskId),approvalOwner=task?.assigneeName||task?.roleCode||gate.decidedBy||"미지정";return <article className={`${decisionClass(gate.decision,gate.status)} ${current?"is-current":""}`} key={JSON.stringify([active.id,gate.taskId,index])}><div className="wv2-gate-step-line"><i>{completed?<Check size={18}/>:current?<Clock3 size={18}/>:index+1}</i><button onClick={()=>setExpanded(open?-1:index)}><span><b>{gate.name||gate.gateCode}</b><em>{decisionLabel(gate.decision,gate.status)}</em></span><small>승인 담당 {approvalOwner}{gate.plannedDate?` · 계획 ${gate.plannedDate}`:""}</small></button><button className="detail" data-v2-tip="Gate Task 상세" aria-label="Gate Task 상세" onClick={()=>onOpenTask(gate.taskId)}><ChevronRight size={18}/></button></div>{open&&<section className="wv2-gate-step-detail"><dl><div><dt>활동</dt><dd>{gate.completedActivityCount}/{gate.activityCount}</dd></div><div><dt>필수 산출물 미충족</dt><dd>{gate.missingRequiredDeliverables}</dd></div><div><dt>열린 이슈</dt><dd>{gate.openGateIssues}</dd></div><div><dt>최근 승인자</dt><dd>{gate.decidedBy||"—"}</dd></div></dl>{gate.note&&<p className="wv2-gate-last-note">최근 의견 · {gate.note}</p>}{current&&!completed&&<><textarea rows={3} value={note} disabled={saving} onChange={event=>setNotes({...notes,[gate.taskId]:event.target.value})} placeholder="조건부 승인·반려·보류 시 검토 의견을 입력하세요."/><div className="wv2-gate-actions"><button disabled={saving} onClick={()=>decide(gate,"DEFER")}>보류</button><button disabled={saving} onClick={()=>decide(gate,"REJECT")}>반려</button><button disabled={saving} onClick={()=>decide(gate,"CONDITIONAL_PASS")}>조건부</button><button className="primary" disabled={saving} onClick={()=>decide(gate,"PASS")}>PASS</button></div></>}</section>}</article>})}</div>{!items.length&&<div className="wv2-gate-panel-empty"><ShieldCheck size={26}/><b>등록된 Gate Task가 없습니다.</b></div>}{notice&&<p className="wv2-gate-panel-notice">{notice}</p>}</div>;
}
