"use client";

import {gateProcesses,type GateOrigin} from "../../lib/project-gate-process";
import {projectPlanProgress} from "../../lib/project-plan-progress";

import {useState} from "react";
import {filterPortfolioProjects,portfolioTypeOptions,unassignedProjectType} from "../../lib/portfolio-project-filter";
import {AlertTriangle,Blocks,CheckCircle2,Circle,ListChecks,CirclePause,CircleX,Clock3,ChevronRight,ClipboardCheck,Cog,Construction,FileStack,GanttChartSquare,LayoutDashboard,MessageSquareText,Pencil,RotateCw,Sparkles,Table2,Truck} from "lucide-react";
import {useSharedDashboard} from "./dashboard-data-store";
import {useSharedProjectDashboard} from "./project-dashboard-data-store";
import {productionStages,productionProgress} from "./production-dashboard-data";
import {isTaskDelayed} from "../../lib/task-delay";
import "./wbs-delay-navigation.css";
import "./gate-dashboard-patch.css";
import "./production-dashboard.css";
import "./project-gate-process.css";
import "./portfolio-gate-process.css";
import {portfolioProcesses} from "../../lib/portfolio-gate-process";

const productionIcons=[ClipboardCheck,Blocks,RotateCw,Construction,Cog,Truck];

type Project={id:string;code:string;name:string;customerName?:string;partnerId?:string;projectTypeId?:string;projectTypeName?:string;startDate:string;endDate:string;status:string};
type Task={id:string;wbsCode:string;name:string;kind:string;status:string;progress:number;parentId?:string|null;parentCode?:string|null;durationDays?:number;plannedStart?:string;plannedEnd?:string;assigneeName?:string};
type Gate={origin?:GateOrigin;taskId:string;gateCode:string;name:string;plannedDate?:string;status:string;progress:number;decision?:string|null;activityCount:number;completedActivityCount:number;missingRequiredDeliverables:number;openGateIssues:number;delayRate?:number;healthScore?:number};
type ProjectMetric={id:string;progress:number;taskCount:number;completedCount:number;reviewCount:number;delayedCount:number;missingDeliverables:number;openIssues:number;issueCount?:number;riskCount?:number;collaborationCount?:number;gateSummary?:{currentGate:string;decision?:string|null;passedCount:number;nextReviewDate?:string|null};gates?:Gate[]};
type GateHealthItem={gateCode:string;projectCount:number;healthScore:number;averageDelayRate:number;distribution:{normal:number;under5:number;under10:number;under20:number;under30:number;over30:number};normalCount?:number;delayedCount?:number;activityProgress:number;missingDeliverables:number;openIssues:number;conditional:number;rejected:number;deferred:number};
type GatePortfolio={customers:Array<{customerName:string;total:number;stages:Array<{gateCode:string;count:number}>;healthy?:number;delayed:number}>;gateHealth:GateHealthItem[]};
type ContextItem={id:string;kind:"프로젝트"|"WBS";title:string;meta:string};
type AiRequest={source:string;prompt:string;contextItems:ContextItem[]};
export type PortfolioProjectPreset={projectIds?:string[];statuses?:string[];partnerIds?:string[];projectTypeIds?:string[];passedGates?:string[];attention?:""|"healthy"|"delayed"|"issues"};

const decisionLabel=(value?:string|null)=>value==="PASS"?"승인 완료":value==="CONDITIONAL_PASS"?"조건부 승인":value==="REJECT"?"반려":value==="DEFER"?"보류":value==="review"||value==="REVIEW"?"검토 중":value==="COMPLETE"?"G6 승인 완료":"예정";
const decisionClass=(value?:string|null)=>value==="PASS"?"passed":value==="CONDITIONAL_PASS"?"conditional":value==="REJECT"?"rejected":value==="DEFER"?"deferred":value==="review"||value==="REVIEW"?"review":"planned";
const severityLabel=(value?:string)=>value==="critical"?"심각":value==="high"?"높음":value==="medium"?"보통":"낮음";


const gateCode=(gate:Gate)=>gate.origin?.code||gate.gateCode;
const gateTitle=(gate:Gate)=>gate.name.startsWith(gateCode(gate)+" ")?gate.name:gateCode(gate)+" "+gate.name;
function GateFlow({gates,onOpen}:{gates:Gate[];onOpen:(taskId:string)=>void}){
  return <div className="wv2-gate-flow wv2-dashboard-gate-flow project-process-flow"
    style={{gridTemplateColumns:"repeat("+gates.length+",minmax(192px,1fr))"}}>
    {gates.map(gate=>{
      return <div className="wv2-gate-node-wrap" key={gate.taskId}>
        <button type="button" className={decisionClass(gate.decision||gate.status)} title={gate.name} onClick={()=>onOpen(gate.taskId)}>
          <b>{gateTitle(gate)}</b>
          <span className="wv2-gate-detail-status">{decisionLabel(gate.decision||gate.status)}</span>
          <small>진행 {gate.progress}% · 활동 완료 {gate.completedActivityCount}/{gate.activityCount}</small>
          <small>필수 산출물 미충족 {gate.missingRequiredDeliverables}건</small>
          <small>검토 예정일 {gate.plannedDate||"미정"}{gate.delayRate===undefined?"":" · 지연율 "+gate.delayRate+"%"}</small>
        </button>
      </div>
    })}
  </div>;
}

export function GatePortfolioDashboard({projects,onOpenProject,onOpenProjectList}:{projects:Project[];onOpenProject:(project:Project)=>void;onOpenProjectList:(preset:PortfolioProjectPreset)=>void}){
  const dashboard=useSharedDashboard<{projects?:ProjectMetric[];gatePortfolio?:GatePortfolio}>();
  const metrics=dashboard?.projects??[],[selection,select]=useState(""),[customer,setCustomer]=useState(""),[projectType,setProjectType]=useState("");
  const customerOptions=Array.from(new Set(projects.map(item=>item.customerName||"거래처 미지정"))).sort(),typeOptions=portfolioTypeOptions(projects),visible=filterPortfolioProjects(projects,customer,projectType),metricFor=(id:string)=>metrics.find(item=>item.id===id);
  const active=visible.filter(item=>item.status==="active"),completed=visible.filter(item=>item.status==="completed"),preparing=visible.filter(item=>item.status==="preparing"),delayed=visible.filter(item=>(metricFor(item.id)?.delayedCount||0)>0),healthy=active.filter(item=>(metricFor(item.id)?.delayedCount||0)===0),openIssues=visible.reduce((sum,item)=>sum+(metricFor(item.id)?.openIssues||0),0),issueRiskProjects=[...visible].sort((a,b)=>((metricFor(b.id)?.issueCount||0)+(metricFor(b.id)?.riskCount||0)+(metricFor(b.id)?.collaborationCount||0))-((metricFor(a.id)?.issueCount||0)+(metricFor(a.id)?.riskCount||0)+(metricFor(a.id)?.collaborationCount||0))||(metricFor(b.id)?.openIssues||0)-(metricFor(a.id)?.openIssues||0)).slice(0,10);
  const issueRiskMax=Math.max(1,...issueRiskProjects.flatMap(item=>{const metric=metricFor(item.id);return [metric?.issueCount||0,metric?.riskCount||0,metric?.collaborationCount||0]}));
  const visibleIds=new Set(visible.map(p=>p.id));
  const scopedMetrics=metrics.filter(item=>visibleIds.has(item.id));
  const processes=portfolioProcesses(scopedMetrics);
  const selected=processes.length===1?processes[0]:processes.find(item=>item.id===selection);
  const cumulative=selected?.stages??[],visibleGateHealth=cumulative,distribution=selected?.distribution??[],gateCodes=selected?.codes??[];
  const maxGate=Math.max(1,...cumulative.map(item=>item.count)),maxDistribution=Math.max(1,...distribution.map(item=>item.count));
  const approved=scopedMetrics.filter(m=>m.gates?.length&&m.gates.every(g=>g.decision==="PASS")).map(m=>m.id);
  const label=(process:typeof processes[number])=>process.name+(process.version&&processes.some(other=>other.id!==process.id&&other.name===process.name)?" · "+process.version:"");
  const matrixStyle={gridTemplateColumns:`minmax(180px,1.45fr) repeat(${gateCodes.length},minmax(118px,1fr)) minmax(110px,.9fr)`,minWidth:290+118*gateCodes.length};
  const gateRows=[...new Set(visible.filter(p=>selected?.current.has(p.id)).map(p=>p.customerName||"거래처 미지정"))];
  const presetBase:PortfolioProjectPreset={...(customer?{partnerIds:Array.from(new Set(visible.map(item=>item.partnerId).filter((id):id is string=>Boolean(id))))}:{}),...(projectType?{projectTypeIds:[projectType===unassignedProjectType?"":projectType]}:{})};
  return <section className="wv2-portfolio-dashboard"><header><div className="wv2-module-head-main"><small>EXECUTIVE PROJECT PORTFOLIO</small><div className="wv2-module-title-row"><h1>전사 프로젝트 대시보드</h1><p>Gate 승인·현재 단계·고객사별 지연과 이슈를 실제 저장 데이터로 확인합니다.</p></div></div><div className="wv2-dashboard-filters"><label className="wv2-gate-customer-filter"><span>프로젝트 유형</span><select value={projectType} onChange={event=>{select("");setProjectType(event.target.value)}}><option value="">전체 프로젝트 유형</option>{typeOptions.map(item=><option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label className="wv2-gate-customer-filter"><span>거래처</span><select value={customer} onChange={event=>{select("");setCustomer(event.target.value)}}><option value="">전체 거래처</option>{customerOptions.map(name=><option value={name} key={name}>{name}</option>)}</select></label></div></header>
    <div className="summary"><button type="button" onClick={()=>onOpenProjectList(presetBase)}><span>전체 프로젝트</span><b>{visible.length}</b><small>진행 {active.length} · 준비 {preparing.length}</small></button><button type="button" className="healthy" onClick={()=>onOpenProjectList({...presetBase,statuses:["active"],attention:"healthy"})}><span>정상 프로젝트</span><b>{healthy.length}</b><small>진행 프로젝트 중 지연 없음</small></button><button type="button" className={delayed.length?"risk":""} onClick={()=>onOpenProjectList({...presetBase,attention:"delayed"})}><span>지연 프로젝트</span><b>{delayed.length}</b><small>즉시 확인 필요</small></button><button type="button" onClick={()=>onOpenProjectList({projectIds:processes.length?approved:completed.map(p=>p.id)})}><span>{processes.length?"Gate 전체 통과":"완료 프로젝트"}</span><b>{processes.length?approved.length:completed.length}</b><small>{processes.length?"적용 Gate 모두 PASS":"프로젝트 완료 기준"}</small></button><button type="button" className={openIssues?"warn":""} onClick={()=>onOpenProjectList({...presetBase,attention:"issues"})}><span>열린 이슈·리스크</span><b>{openIssues}</b><small>{visible.filter(item=>(metricFor(item.id)?.openIssues||0)>0).length}개 프로젝트</small></button></div>
    {processes.length>1&&<nav className="project-process-tabs" aria-label="Gate 프로세스">
      <button type="button" aria-pressed={!selected} onClick={()=>select("")}>전체 보기</button>
      {processes.map(item=><button key={item.id} type="button" aria-pressed={selected===item} onClick={()=>select(item.id)}>{label(item)} <b>{item.passed}/{item.total}</b></button>)}
    </nav>}
    {!selected&&processes.length>1&&<section className="portfolio-processes" aria-label="프로세스별 Gate 실적">
      {processes.map(item=><button type="button" key={item.id} onClick={()=>select(item.id)}>
        <b>{label(item)}</b><span>프로젝트 {item.current.size}개</span>
        <strong>통과 {item.passed}/{item.total} · {Math.round(100*item.passed/item.total)}%</strong>
        <span>정상 {item.current.size-item.delayed} · 지연 {item.delayed}</span>
        <span>승인 대기 {item.waiting} · 조건부 {item.conditional}</span>
        <ChevronRight size={18} aria-hidden="true"/>
      </button>)}
    </section>}
    {selected&&<div className="wv2-gate-portfolio"><section><header><b>Gate별 누적 통과</b><span>{label(selected)} · PASS 기준</span></header><div className="wv2-gate-bars">{cumulative.map(item=><div key={item.gateCode}><b>{item.gateCode}</b><i><span style={{width:(item.count/maxGate*100)+"%"}}/></i><strong>{item.count}건</strong></div>)}</div></section><section><header><b>현재 Gate 분포</b><span>프로젝트당 1개 단계</span></header><div className="wv2-gate-distribution" style={{gridTemplateColumns:`repeat(${distribution.length},minmax(42px,1fr))`}} aria-label="현재 Gate별 프로젝트 분포">{distribution.map(item=>{const height=item.count?Math.max(4,item.count/maxDistribution*100):0;return <article key={item.gateCode} aria-label={(item.gateCode==="COMPLETE"?"완료":item.gateCode)+" "+item.count+"개 프로젝트"}><strong>{item.count}</strong><i><span style={{height:height+"%"}}/></i><b>{item.gateCode==="COMPLETE"?"완료":item.gateCode}</b></article>})}</div></section></div>
    }
    <div className="charts" style={selected?undefined:{gridTemplateColumns:"minmax(0,1fr)"}}>{selected&&<section className="wv2-gate-operations"><header><b>Gate별 지연 건강도</b><span className="wv2-gate-health-guide" title="건강도는 각 Gate를 실제 PASS한 프로젝트의 지연율 점수를 평균합니다. 지연율 = 지연일수 ÷ 계획기간."><b>건강도 기준 :</b> 지연 없음 100 · 5%미만 90 · 10%미만 80 · 20%미만 60 · 30%미만 40 · 30%이상 20</span></header><div className="wv2-gate-health">{visibleGateHealth.map(item=><div key={item.gateCode} role="button" tabIndex={0} title={`${item.gateCode} 통과 프로젝트 ${item.projectCount}개 보기`} style={{cursor:"pointer"}} onClick={()=>onOpenProjectList({projectIds:item.projectIds})} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();onOpenProjectList({projectIds:item.projectIds})}}}><div className="health-score"><b>{item.gateCode}</b><strong>{item.count?item.healthScore+"점":"—"}</strong></div><div className="health-meter"><span style={{width:`${Math.max(0,Math.min(100,item.healthScore))}%`}}/></div><small>통과 {item.projectCount}개 · 정상 {item.normalCount} · 지연 {item.delayedCount}</small></div>)}</div></section>}<section className="wv2-issue-risk-chart-section"><header><b>프로젝트 이슈·리스크·협조 현황</b><span>Worst TOP 10 · 열린 항목 합계 순</span></header><div className="wv2-issue-risk-histogram" role="img" aria-label="프로젝트별 이슈 리스크 협조 건수 Worst Top 10">{issueRiskProjects.map(project=>{const metric=metricFor(project.id),issueCount=metric?.issueCount||0,riskCount=metric?.riskCount||0,collaborationCount=metric?.collaborationCount||0,totalCount=issueCount+riskCount+collaborationCount;const bars=[{key:"issue",label:"이슈",value:issueCount},{key:"risk",label:"리스크",value:riskCount},{key:"collaboration",label:"협조",value:collaborationCount}];return <button type="button" className="wv2-issue-risk-histogram-item" data-total={totalCount} key={project.id} onClick={()=>onOpenProject(project)} title={`${project.name} · 총 ${totalCount} · 이슈 ${issueCount} · 리스크 ${riskCount} · 협조 ${collaborationCount}`}><div className="wv2-issue-risk-bar-group">{bars.map(bar=><div className={`wv2-issue-risk-bar ${bar.key}`} key={bar.key}><strong>{bar.value}</strong><i><span style={{height:bar.value?`${Math.max(7,bar.value/issueRiskMax*100)}%`:"0%"}}/></i><small>{bar.label}</small></div>)}</div><b>{project.name}</b></button>})}</div></section></div>
    {selected&&<section className="wv2-gate-customer-matrix"><header><b>거래처별 프로젝트 Gate 현황</b><span>각 Gate 안에 정상/지연 프로젝트를 함께 표시</span></header><div className="wv2-gate-matrix-table"><header style={matrixStyle}><span>거래처</span>{gateCodes.map(code=><span key={code}>{code}</span>)}<span>전체 통과</span></header>{gateRows.map(customerName=>{const customerProjects=visible.filter(project=>(project.customerName||"거래처 미지정")===customerName);return <div className="row" style={matrixStyle} key={customerName}><b>{customerName}</b>{gateCodes.map(code=>{const gateProjects=customerProjects.filter(project=>selected.current.get(project.id)===code),normal=gateProjects.filter(project=>(metricFor(project.id)?.delayedCount||0)===0).length,late=gateProjects.length-normal;return <span className="wv2-gate-status-cell" key={code}>{gateProjects.length?<><b>{gateProjects.length}</b><small><em>{normal} 정상</em><em className={late?"risk":""}>{late} 지연</em></small></>:"-"}</span>})}<span>{customerProjects.filter(p=>selected.current.get(p.id)==="COMPLETE").length||"-"}</span></div>})}</div></section>}
  </section>;
}

type Process=ReturnType<typeof gateProcesses<Gate>>[number];

function GateProcessPanel({processes,storageKey,onOpen}:{processes:Process[];storageKey?:string;onOpen:(id:string)=>void}){
  const [selected,setSelected]=useState(()=>{
    try{return storageKey?localStorage.getItem(storageKey):null}catch{return null}
  });
  const choose=(id:string)=>{
    setSelected(id);
    try{if(storageKey)localStorage.setItem(storageKey,id)}catch{/* Keep the in-memory selection. */}
  };
  const active=processes.length===1?processes[0]:processes.find(p=>p.id===selected);
  const label=(p:Process)=>p.name+(p.version&&processes.some(other=>other.id!==p.id&&other.name===p.name)?" "+p.version:"");
  const summary=(p:Process)=>"통과 "+p.passed+"/"+p.items.length+
    (p.total&&p.total>p.items.length?" · 전체 "+p.total+"단계 중 "+p.items.length+"단계 적용":"")+
    (p.conditional?" · 조건부 승인 "+p.conditional+"건":"");
  const status=(p:Process)=>p.current?"현재 "+gateCode(p.current)+" · "+(p.current.plannedDate||"검토일 미정"):p.conditional?"검토 종료":"전체 통과";
  return <section className="wv2-project-gate-panel project-process">
    {processes.length>1&&<div className="project-process-tabs" role="group" aria-label="Gate 프로세스 선택">
      <button type="button" aria-pressed={!active} onClick={()=>choose("all")}>전체 보기</button>
      {processes.map(p=><button type="button" key={p.id} aria-pressed={active?.id===p.id} onClick={()=>choose(p.id)}>
        {label(p)} <b>{p.passed}/{p.items.length}</b>
      </button>)}
    </div>}
    {active?<><header><div><b>{label(active)} 진행 현황</b><span>{summary(active)}</span></div><em>{status(active)}</em></header>
      <GateFlow key={active.id} gates={active.items} onOpen={onOpen}/>
    </>:processes.map(p=><div className="gate-overview-row" key={p.id}>
      <div className="gate-overview-label"><b>{label(p)}</b><span>{summary(p)}</span><span>{status(p)}</span></div>
      <div className="gate-overview-steps" role="group" aria-label={label(p)}>
        {p.items.map(g=>{
          const current=g.taskId===p.current?.taskId;
          const state=decisionClass(g.decision||g.status);
          const title=gateTitle(g)+" · "+decisionLabel(g.decision||g.status)+" · "+(g.plannedDate||"검토일 미정");
          const Icon=state==="passed"?CheckCircle2:state==="conditional"?ListChecks:state==="rejected"?CircleX:state==="deferred"?CirclePause:state==="review"||current?Clock3:Circle;
          return <button type="button" key={g.taskId} className={state} aria-current={current?"step":undefined}
            title={title} aria-label={title} onClick={()=>onOpen(g.taskId)}>
            <Icon size={18} aria-hidden="true"/>{gateCode(g)}
          </button>;
        })}
      </div>
    </div>)}
  </section>;
}

export function GateProjectDashboard({userId,project,tasks,onOpenTask,onNavigate,onEdit,onAi}:{userId?:string;project:Project|null;tasks:Task[];onOpenTask:(taskId:string,tab?:"detail"|"deliverable"|"issue")=>void;onNavigate:(destination:"gantt"|"wbs"|"delayed"|"documents"|"issues"|"reports")=>void;onEdit:()=>void;onAi:(request:AiRequest)=>void}){
  type ProjectDashboardData={issues:Array<{id:string;taskId?:string;issueType?:string;title:string;status:string;severity?:string;ownerName?:string;dueDate?:string}>;deliverables:Array<{id:string;taskId?:string;taskCode?:string;taskName?:string;name:string;status:string;required?:boolean|number;revisionCount?:number|string}>;gates:Gate[]};
  const dashboard=useSharedProjectDashboard<ProjectDashboardData>(project?.id),issues=dashboard?.issues??[],deliverables=dashboard?.deliverables??[],gates=dashboard?.gates??[];
  if(!project)return <div className="wv2-project-empty"><LayoutDashboard size={34}/><h2>프로젝트를 선택해 주세요.</h2></div>;
  const leaf=tasks.filter(task=>task.kind==="task"),stages=productionStages(tasks),production=/생산|production/i.test(project.projectTypeName||"")||tasks.some(task=>task.kind==="summary"&&(/^P[1-6](?:\s|$)/i.test(task.name)||/^P[1-6]$/i.test(task.wbsCode))),overall=productionProgress(tasks),completed=leaf.filter(task=>task.status==="completed").length,progress=production?overall.progress:Math.round(leaf.reduce((sum,task)=>sum+task.progress,0)/Math.max(1,leaf.length)),plannedProgress=production?overall.plannedProgress:projectPlanProgress(leaf),overallDelay=production?overall.delay:plannedProgress===null?null:Math.max(0,plannedProgress-progress),finishedStages=stages.filter(stage=>stage.status==="completed").length,activeStages=stages.filter(stage=>stage.status==="active").map(stage=>stage.code).join(", "),delayed=leaf.filter(task=>isTaskDelayed(task)),openIssues=issues.filter(issue=>!["resolved","closed","completed"].includes(issue.status)),registered=deliverables.filter(item=>Number(item.revisionCount||0)>0),missingRequired=deliverables.filter(item=>Boolean(item.required)&&Number(item.revisionCount||0)===0),approvalPending=registered.filter(item=>!["approved","completed"].includes(String(item.status||"").toLowerCase())),upcoming=leaf.filter(task=>task.status!=="completed"&&task.plannedEnd).sort((a,b)=>(a.plannedEnd||"").localeCompare(b.plannedEnd||"")).slice(0,6);
  const processes=gateProcesses(gates);
  const active=processes[0];
  const preferenceKey=userId?"v2-gate-view:"+JSON.stringify([userId,project.id]):undefined;
  const currentGate=active?.current;
  const passedCount=processes.reduce((sum,p)=>sum+p.passed,0);
  const gateBrief=processes.map(p=>p.name+" 통과 "+p.passed+"/"+p.items.length+" · 조건부 "+p.conditional+" · "+(p.current?"현재 "+gateTitle(p.current):"검토 종료")).join(" / ");
  const priorityTasks=(delayed.length?delayed:upcoming).slice(0,5),severityRank:Record<string,number>={critical:0,high:1,medium:2,low:3},priorityIssues=[...openIssues].filter(issue=>issue.issueType!=="collaboration").sort((a,b)=>(severityRank[a.severity||"low"]??4)-(severityRank[b.severity||"low"]??4)||(a.dueDate||"9999-12-31").localeCompare(b.dueDate||"9999-12-31")).slice(0,5),priorityDeliverables=[...missingRequired].sort((a,b)=>(a.taskCode||"").localeCompare(b.taskCode||"",undefined,{numeric:true})).slice(0,5);
  const contextItems:ContextItem[]=[{id:project.id,kind:"프로젝트",title:project.name,meta:"진척률 "+progress+"%"+(gateBrief?" · "+gateBrief:"")+" · 지연 "+delayed.length+" · 열린 이슈 "+openIssues.length+" · 필수 미등록 "+missingRequired.length}];
  return <section className="wv2-project-dashboard"><header><div className="wv2-module-head-main"><small>PROJECT DASHBOARD</small><div className="wv2-module-title-row"><h1>{project.name}</h1><p>{project.code} · {project.customerName||"거래처 미지정"} · {project.startDate} — {project.endDate}</p></div></div><div className="wv2-dashboard-actions"><button onClick={onEdit}><Pencil size={18}/>프로젝트 정보 수정</button><button onClick={()=>onAi({source:"프로젝트 대시보드",prompt:"현재 프로젝트의 Gate 통과 현황, 지연 Task, 시험 이슈와 필수 산출물을 기준으로 경영진 브리핑을 작성해줘.",contextItems})}><Sparkles size={18}/>AI 프로젝트 브리핑</button></div></header>
    <div className={production?"summary wv2-production-summary":"summary"}>{production?<><article className="wv2-production-overall"><span>전체 진척률</span><span>전체 진행률 : <strong>{overall.progress}%</strong> (전체 계획 : {overall.plannedProgress===null?"—":overall.plannedProgress+"%"})</span><span>전체 지연율 : <strong>{overall.delay===null?"—":overall.delay+"%p"}</strong></span></article><article><span>완료 단계</span><b>{finishedStages}/6</b></article><article className={activeStages?"active":""}><span>진행 중 단계</span><b>{activeStages||"—"}</b><small>{finishedStages===6?"전체 완료":activeStages?"진행 중":"예정"}</small></article></>:<><article className="wv2-production-overall"><span>전체 진척률</span><span>전체 진행률 : <strong>{progress}%</strong> (전체 계획 : <strong>{plannedProgress===null?"—":plannedProgress+"%"}</strong>)</span><span>전체 지연율 : <strong>{overallDelay===null?"—":overallDelay+"%p"}</strong></span></article>{active?<><article><span>Gate 통과</span><b>{passedCount}/{gates.length}</b><small>PASS 기준</small></article>
      {processes.length>1?<article><span>Gate 프로세스</span><b>{processes.length}개</b></article>:
      <article className={currentGate?"warn":""}><span>현재 Gate</span><b>{currentGate?gateCode(currentGate):active.conditional?"검토 종료":"전체 통과"}</b>
        <small>{currentGate?decisionLabel(currentGate.decision||currentGate.status):active.conditional?"조건부 승인 "+active.conditional+"건":"승인 완료"}</small></article>}</>:
      <><article><span>완료 업무</span><b>{completed}/{leaf.length}</b></article><article><span>미완료 업무</span><b>{leaf.length-completed}건</b></article></>}</>}<article className={delayed.length?"risk":""}><button type="button" className="wv2-delayed-task-link" onClick={()=>onNavigate("delayed")} aria-label={`지연 Task ${delayed.length}건 보기`}><span>지연 Task</span><b>{delayed.length}</b></button></article><article className={missingRequired.length?"warn":""}><span>등록 산출물</span><b>{registered.length}/{deliverables.length}</b><small>필수 미등록 {missingRequired.length} · 승인 대기 {approvalPending.length}</small></article><article><span>열린 이슈</span><b>{openIssues.length}</b></article></div>
    {production?<section className="wv2-project-gate-panel"><header><div><b>P1~P6 생산 진행 현황</b><span>WBS 하위 Task 실적 기준</span></div></header><div className="wv2-gate-flow wv2-production-flow">{stages.map((stage,index)=>{const Icon=productionIcons[index];return <div className="wv2-gate-node-wrap" key={stage.code}><button className={stage.status==="completed"?"passed":stage.status==="active"?"review":"planned"} disabled={!stage.taskId} onClick={()=>stage.taskId&&onOpenTask(stage.taskId,"detail")} title={stage.code+" "+stage.name}><Icon size={32} aria-hidden="true"/><b className="wv2-production-title">{stage.code} {stage.name||"미등록"}</b><span>진행 : {stage.progress}% (계획 : {stage.plannedProgress===null?"—":stage.plannedProgress+"%"})</span><span className={stage.delay!==null&&stage.delay>0?"wv2-production-delay":""} title="오늘까지의 계획 진척률 − 실제 진척률. 계획은 달력일 기준 균등 배분합니다.">지연 : {stage.delay===null?"—":stage.delay+"%p"}</span><small>Task 완료 {stage.completed}/{stage.total}</small></button></div>})}</div></section>:null}
    {active&&<GateProcessPanel key={preferenceKey??project.id} storageKey={preferenceKey} processes={processes}
      onOpen={taskId=>onOpenTask(taskId,"detail")}/>}
    <nav className="wv2-project-shortcuts" aria-label="프로젝트 바로가기"><button onClick={()=>onNavigate("gantt")}><GanttChartSquare size={18}/><span><b>프로젝트 간트</b><small>일정 흐름 확인</small></span></button><button onClick={()=>onNavigate("wbs")}><Table2 size={18}/><span><b>WBS·실적</b><small>지연 {delayed.length}</small></span></button><button onClick={()=>onNavigate("documents")}><FileStack size={18}/><span><b>문서·산출물</b><small>필수 미등록 {missingRequired.length}</small></span></button><button onClick={()=>onNavigate("issues")}><AlertTriangle size={18}/><span><b>이슈·리스크</b><small>열린 항목 {openIssues.length}</small></span></button><button onClick={()=>onNavigate("reports")}><MessageSquareText size={18}/><span><b>보고·회의</b><small>보고자료 확인</small></span></button></nav>
    <div className="body dashboard-action-grid"><section><header><b>확인 필요한 일정</b><span>{delayed.length?delayed.length+"건 지연":"다가오는 일정 "+upcoming.length+"건"}</span></header>{priorityTasks.map(task=><button key={task.id} onClick={()=>onOpenTask(task.id,"detail")}><span><b>{task.wbsCode} {task.name}</b><small>{task.assigneeName||"미배정"} · 종료 {task.plannedEnd||"미정"}</small></span><em>{task.progress}%</em></button>)}{!priorityTasks.length&&<p className="wv2-dashboard-empty">확인 필요한 일정이 없습니다.</p>}<footer><button onClick={()=>onNavigate("wbs")}>전체 일정 보기 <ChevronRight size={18}/></button></footer></section>
      <section><header><b>열린 이슈·리스크</b><span>{openIssues.length}건</span></header>{priorityIssues.map(issue=><button key={issue.id} onClick={()=>issue.taskId?onOpenTask(issue.taskId,"issue"):onNavigate("issues")}><span><b>{issue.title}</b><small>{issue.ownerName||"담당자 미지정"}{issue.dueDate?" · 기한 "+issue.dueDate:""}</small></span><em className={issue.severity==="critical"||issue.severity==="high"?"risk":""}>{severityLabel(issue.severity)}</em></button>)}{!priorityIssues.length&&<p className="wv2-dashboard-empty">열린 이슈·리스크가 없습니다.</p>}<footer><button onClick={()=>onNavigate("issues")}>전체 이슈 보기 <ChevronRight size={18}/></button></footer></section>
      <section><header><b>미등록 필수 산출물</b><span>{missingRequired.length}건</span></header>{priorityDeliverables.map(item=><button key={item.id} onClick={()=>item.taskId?onOpenTask(item.taskId,"deliverable"):onNavigate("documents")}><span><b>{item.name}</b><small>{item.taskCode||"Task 미연결"}{item.taskName?" · "+item.taskName:""}</small></span><em className="warn">미등록</em></button>)}{!priorityDeliverables.length&&<p className="wv2-dashboard-empty">미등록 필수 산출물이 없습니다.</p>}<footer><button onClick={()=>onNavigate("documents")}>전체 산출물 보기 <ChevronRight size={18}/></button></footer></section></div>
  </section>;
}
