"use client";
/* eslint-disable react-hooks/exhaustive-deps,@typescript-eslint/no-explicit-any */
import {lazy,Suspense,useEffect,useMemo,useRef,useState} from "react";
import {AlertTriangle,ArrowDown,ArrowUp,Check,ChevronRight,Clock3,FileText,Filter,GitPullRequestArrow,Plus,RefreshCw,Search,ShieldCheck,Trash2,Upload,Users,Workflow,X} from "lucide-react";
import {WorkflowDetailPanel as WorkflowDetail,WorkflowStageList as WorkflowList} from "./workflow-detail-panel";
import {SourceStageList} from "./source-stage-list";
import {CommonProjectSelector} from "./common-project-selector";
import {FilterMultiSuggest,FilterSection,FilterSelect,type WorkspaceFilterConfig} from "./workspace-filter-panel";
import "./workflow-document.css";
import {ExpandWorkflow} from "./workflow-fullscreen";
import "./workflow-design.css";

type Project={id:string;code:string;name:string};
type Step={name:string;actionType:string;roleCode?:string;assignmentRule?:string;dueDays?:number;commentRequired?:boolean;attachmentRequired?:boolean;documentAction?:string;documentRequired?:boolean};
type Template={id:string;code:string;name:string;application_type?:string;applicationType?:string;status:string;current_version?:number;currentVersion?:number;definition:{description?:string;applicationType?:string;taskLinkMode?:string;registerCommonDocument?:boolean;documentCategory?:string;steps:Step[]}};
type WorkflowRow={id:string;workflowNumber:string;title:string;sourceType:string;priority:string;dueDate?:string;status:string;currentStepOrder:number;projectId:string;projectCode:string;projectName:string;templateName:string;templateVersion?:number;requesterName:string;currentStepName?:string;currentActionType?:string;currentAssigneeName?:string;currentDocumentAction?:string;currentDocumentRequired?:boolean|number;hasMainDocument?:boolean|number;documentCount?:number;stepCount:number;stepFlow?:string;commentCount:number};
type WorkflowFilters={template:string;applicationType:string;priority:string;step:string;action:string;requester:string[];assignee:string[];due:string;document:string;project:string};
type Member={userId:string;name:string;email?:string;projectRole:string};
type DirectoryUser={userId:string;name:string;email?:string;organizationPath?:string;roleNames?:string};
type OptionTask={roleCode?:string;assigneeUserId?:string;id:string;wbsCode:string;name:string};
type Deliverable={id:string;name:string;type?:string;taskId?:string;status:string;version?:string;documentKind?:"document"|"drawing";drawingCode?:string;revisionCount?:number};
type DrawingOption={id:string;projectId:string;name:string;drawingCode?:string;drawingType?:string;taskId?:string;taskCode?:string;taskName?:string};
type ProjectRoleOption={code:string;name:string;groupName?:string;enabled?:boolean|number};
type DocumentCategoryOption={code:string;label:string;groupCode:string;enabled?:boolean|number};
type CommonCodeOption={code:string;label:string;groupCode:string;enabled?:boolean|number};

const actionLabels:Record<string,string>={WRITE:"작성",PROCESS:"처리",REVIEW:"검토",AGREEMENT:"합의",APPROVAL:"승인",REFERENCE:"참조"};
const statusLabels:Record<string,string>={draft:"임시저장",in_progress:"결재 진행 중",supplement:"보완",approved:"승인 완료",rejected:"반려",recalled:"회수"};
const applicationLabels:Record<string,string>={GENERAL:"일반 Workflow",ECR:"설계변경",QUALITY:"품질관리",GATE:"Gate"};
const priorityLabels:Record<string,string>={normal:"보통",high:"높음",urgent:"긴급"};
const emptyWorkflowFilters:WorkflowFilters={template:"",applicationType:"",priority:"",step:"",action:"",requester:[],assignee:[],due:"",document:"",project:""};
const workflowFilterCount=(filters:WorkflowFilters)=>Object.values(filters).reduce((sum,value)=>sum+(Array.isArray(value)?value.length:Number(Boolean(value))),0);
const uniqueFilterOptions=(values:Array<string|undefined>)=>Array.from(new Set(values.filter((value):value is string=>Boolean(value)))).sort((a,b)=>a.localeCompare(b,"ko")).map(value=>({value,label:value}));
const filterWorkflowRows=(rows:WorkflowRow[],filters:WorkflowFilters)=>{
  const today=new Date().toISOString().slice(0,10),soon=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
  return rows.filter(row=>{
    if(filters.project&&row.projectId!==filters.project)return false;
    if(filters.template&&row.templateName!==filters.template)return false;
    if(filters.applicationType&&row.sourceType!==filters.applicationType)return false;
    if(filters.priority&&row.priority!==filters.priority)return false;
    if(filters.step&&(row.currentStepName||"")!==filters.step)return false;
    if(filters.action&&(row.currentActionType||"")!==filters.action)return false;
    if(filters.requester.length&&!filters.requester.includes(row.requesterName))return false;
    if(filters.assignee.length&&!filters.assignee.includes(row.currentAssigneeName||"미배정"))return false;
    if(filters.due==="today"&&row.dueDate!==today)return false;
    if(filters.due==="delayed"&&(!row.dueDate||row.dueDate>=today||["approved","rejected"].includes(row.status)))return false;
    if(filters.due==="soon"&&(!row.dueDate||row.dueDate<today||row.dueDate>soon||["approved","rejected"].includes(row.status)))return false;
    if(filters.due==="unset"&&row.dueDate)return false;
    const registered=Boolean(row.hasMainDocument)||Number(row.documentCount||0)>0,required=Boolean(row.currentDocumentRequired),documentAction=row.currentDocumentAction||"NONE";
    if(filters.document==="registered"&&!registered)return false;
    if(filters.document==="missing"&&(!required||registered))return false;
    if(filters.document==="required"&&!required)return false;
    if(filters.document.startsWith("action:")&&documentAction!==filters.document.slice(7))return false;
    return true;
  });
};
const emptyStep=():Step=>({name:"새 단계",actionType:"REVIEW",assignmentRule:"manual",dueDays:1});
const json=async(response:Response)=>{const data=await response.json();if(!response.ok)throw new Error(data.error||"요청을 처리하지 못했습니다.");return data};
const automaticAssignees=(steps:Step[],members:Member[])=>{const result:Record<string,string>={};steps.forEach((step,index)=>{if(step.assignmentRule==="requester")return;const wanted=step.assignmentRule==="project_pm"?"PM":step.assignmentRule==="project_pl"?"PL":step.roleCode;const match=members.find(member=>wanted&&member.projectRole.toUpperCase()===wanted.toUpperCase());if(match)result[String(index)]=match.userId});return result};
function OrganizationAssigneeSelect({users,value,onChange,required=true}:{users:DirectoryUser[];value:string;onChange:(value:string)=>void;required?:boolean}){const groups=users.reduce<Record<string,DirectoryUser[]>>((result,user)=>{const key=user.organizationPath||"소속 미지정";(result[key]??=[]).push(user);return result},{});return <select aria-label="전체 조직 담당자" className={!value&&required?"required":""} value={value} onChange={event=>onChange(event.target.value)}><option value="">{required?"담당자 지정 필요":"담당자 선택(선택)"}</option>{Object.entries(groups).map(([organization,items])=><optgroup key={organization} label={organization}>{items.map(user=><option key={user.userId} value={user.userId}>{user.name}{user.email?` · ${user.email}`:""}{user.roleNames?` · ${user.roleNames}`:""}</option>)}</optgroup>)}</select>}
const rules:Record<string,string>={requester:"요청자",project_pm:"프로젝트 PM",project_pl:"프로젝트 PL",task_role:"Task 담당·Role",project_role:"프로젝트 Role",manual:"직접 지정"};
const ruleName=(s:Step)=>rules[s.assignmentRule||"manual"]||s.assignmentRule;
const Preview=lazy(()=>import("./document-preview-session"));

function RouteCards({steps,active,choose,people}:{steps:Step[];active:number;choose:(i:number)=>void;people?:string[]}){
  const strip=useRef<HTMLDivElement>(null);
  useEffect(()=>{const el=strip.current?.children[active] as HTMLElement|undefined;
    if(el&&strip.current)strip.current.scrollLeft=el.offsetLeft-(strip.current.clientWidth-el.offsetWidth)/2;
  },[active]);
  return <div className="flow-route">
    <div className="flow-caption"><strong>결재선</strong> {steps.length}단계 · 예상 {steps.reduce((n,s)=>n+Number(s.dueDays||0),0)}일 (단계 기한 합계)</div>
    <div className="flow-strip" ref={strip}>{steps.map((s,i)=>{
      const missing=people&&!people[i]&&i>0&&s.actionType!=="REFERENCE";
      return <button key={i} data-action={s.actionType} className={missing?"needs-owner":""} aria-pressed={active===i} onClick={()=>choose(i)}>
        <span>{i+1} · {actionLabels[s.actionType]||s.actionType}　{s.dueDays||0}일</span>
        <strong>{s.name||"단계명 입력"}</strong>
        <small>{people?people[i]||(missing?"담당자 지정 필요":"참조자 선택"):[ruleName(s),s.roleCode].filter(Boolean).join(" · ")}</small>
        {i<steps.length-1&&<ChevronRight size={18}/>}
      </button>
    })}</div>
  </div>
}

function WorkflowDocuments({documents,ids,change,tasks,query,search}:{documents:Deliverable[];ids:string[];change:(ids:string[])=>void;tasks:OptionTask[];query:string;search:(q:string)=>void}){
  const [category,filter]=useState(""),[task,link]=useState(""),[files,registered]=useState(false);
  const [checked,check]=useState<string[]>([]),[preview,open]=useState<Deliverable>();
  const selected=new Set(ids),byId=new Map(documents.map(d=>[d.id,d]));
  const type=(d:Deliverable)=>d.type||"일반 산출물";
  const available=documents.filter(d=>!selected.has(d.id)&&(!category||type(d)===category)&&(!task||task===d.taskId)&&(!files||hasFile(d))&&
    [d.name,d.type,d.drawingCode].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const chosen=available.filter(d=>checked.includes(d.id)).map(d=>d.id);
  const insert=(values:string[])=>{change([...new Set([...ids,...values.filter(id=>byId.has(id))])]);check(checked.filter(id=>!values.includes(id)))};
  const info=(d:Deliverable)=><span><b data-v2-tip={d.name}>{d.name}</b><small>{d.documentKind==="drawing"?(d.drawingCode||"도면")+" · 도면":type(d)} · {d.version||(hasFile(d)?"등록 완료":"파일 미등록")}</small></span>;
  const show=(d:Deliverable)=>hasFile(d)&&<button onClick={()=>open(d)}>미리보기</button>;
  const mime="application/x-workflow-document";
  return <div className="flow-docs">
    <section data-empty={!ids.length} tabIndex={-1} aria-label="결재 대상 문서" onDragOver={e=>{if(e.dataTransfer.types.includes(mime))e.preventDefault()}} onDrop={e=>{e.preventDefault();const id=e.dataTransfer.getData(mime);if(id)insert(chosen.includes(id)?chosen:[id])}}>
      <h3>결재 대상 문서 · {ids.length}건</h3>
      {!!ids.length&&<p>결재 요청 후 목록이 고정되며 모든 단계에 동일하게 표시됩니다.</p>}
      {!ids.length&&<p>라이브러리에서 문서를 추가하거나 여기로 끌어오세요.</p>}
      <div className="flow-files">{ids.map(id=>{const d=byId.get(id);return <div key={id}>
        {d?info(d):<span>문서 정보 확인 필요</span>}{d&&show(d)}
        <button aria-label="연결 해제" data-v2-tip="결재 대상에서 제외" onClick={()=>change(ids.filter(v=>v!==id))}><X size={18}/></button>
      </div>})}</div>
    </section>
    <section><h3>프로젝트 문서 라이브러리 · {available.length}건</h3>
      <div className="flow-controls">
        <input type="search" placeholder="문서명·도번·카테고리 검색" value={query} onChange={e=>search(e.target.value)}/>
        <select aria-label="카테고리" value={category} onChange={e=>filter(e.target.value)}><option value="">전체 카테고리</option>{Array.from(new Set(documents.map(type)),c=><option key={c}>{c}</option>)}</select>
        <select aria-label="WBS 필터" value={task} onChange={e=>link(e.target.value)}><option value="">전체 WBS</option>{tasks.map(t=><option key={t.id} value={t.id}>{t.wbsCode} · {t.name}</option>)}</select>
        <label><input type="checkbox" checked={files} onChange={e=>registered(e.target.checked)}/>등록 완료만</label>
        <button disabled={!available.length} onClick={()=>check(chosen.length===available.length?[]:available.map(d=>d.id))}>{chosen.length&&chosen.length===available.length?"전체 해제":"전체 선택"}</button>
        <button disabled={!chosen.length} onClick={()=>insert(chosen)}>선택 삽입 ({chosen.length})</button>
      </div>
      <div className="flow-files">{available.map(d=><div key={d.id} draggable onDragStart={e=>e.dataTransfer.setData(mime,d.id)}>
        <label><input type="checkbox" checked={checked.includes(d.id)} onChange={e=>check(e.target.checked?[...checked,d.id]:checked.filter(id=>id!==d.id))}/>{info(d)}</label>
        {show(d)}<button aria-label={d.name+" 추가"} data-v2-tip="결재 대상에 추가" onClick={()=>insert([d.id])}><Plus size={18}/></button>
      </div>)}</div>
      {!available.length&&<p>조건에 맞는 문서·산출물이 없습니다.</p>}
    </section>
    {preview&&<div className="flow-preview" role="dialog" aria-label="문서 미리보기"><Suspense fallback="불러오는 중…"><Preview target={{deliverableId:preview.id,name:preview.name}} onClose={()=>open(undefined)}/></Suspense></div>}
  </div>
}
function hasFile(d:Deliverable){return d.revisionCount!=null?Number(d.revisionCount)>0:Boolean(d.version)}

export function WorkflowTemplateWorkspace(){
  const [templates,setTemplates]=useState<Template[]>([]),[loading,setLoading]=useState(true),[query,setQuery]=useState(""),[type,setType]=useState("all"),[editor,setEditor]=useState<Template|null|"new">(null),[notice,setNotice]=useState(""),[saving,setSaving]=useState(false);
  const load=()=>{setLoading(true);fetch("/api/workflows/templates",{cache:"no-store"}).then(json).then(data=>setTemplates(data.templates??[])).catch(reason=>setNotice(reason.message)).finally(()=>setLoading(false))};useEffect(load,[]);
  const visible=useMemo(()=>templates.filter(item=>(type==="all"||(item.application_type||item.applicationType||item.definition.applicationType)===type)&&(!query.trim()||`${item.name} ${item.code} ${item.definition.description||""}`.toLowerCase().includes(query.trim().toLowerCase()))),[templates,type,query]);
  const initial=editor==="new"?{id:"",code:"",name:"",status:"active",definition:{description:"",applicationType:"GENERAL",taskLinkMode:"optional",registerCommonDocument:false,documentCategory:"",steps:[{name:"요청서 작성",actionType:"WRITE",assignmentRule:"requester",dueDays:0},{name:"최종 승인",actionType:"APPROVAL",assignmentRule:"project_pm",roleCode:"PM",dueDays:1}]}}:editor;
  if(editor)return <TemplateEditor notice={notice} value={initial as Template} saving={saving} onClose={()=>setEditor(null)} onSave={async value=>{setSaving(true);setNotice("");try{const definition={...value.definition,steps:value.definition.steps.map(step=>{const clean={...step};delete clean.documentAction;delete clean.documentRequired;return clean})};await fetch("/api/workflows/templates",{method:value.id?"PATCH":"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...value,definition,...definition})}).then(json);setEditor(null);setNotice("Workflow 템플릿을 새 버전으로 저장했습니다.");load()}catch(reason){setNotice(reason instanceof Error?reason.message:"저장하지 못했습니다.")}finally{setSaving(false)}}}/>;
  return <section className="wv2-module wv2-workflow-module"><header className="wv2-module-head"><div className="wv2-module-head-main"><small>WORKFLOW TEMPLATE</small><div className="wv2-module-title-row"><h1>워크플로우 템플릿</h1><p>전사 공통 단계·Role·필수조건을 버전으로 관리합니다.</p></div></div><button className="primary" onClick={()=>setEditor("new")}><Plus size={18}/>새 템플릿</button></header><div className="wv2-module-toolbar"><label><Search size={18}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="템플릿명·코드·설명 검색"/></label><select value={type} onChange={event=>setType(event.target.value)}><option value="all">전체 유형</option>{Object.entries(applicationLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><span>{visible.length}개 템플릿</span></div>{notice&&<p className="wv2-workflow-notice">{notice}</p>}{loading?<Empty title="템플릿을 불러오는 중…" icon={RefreshCw}/>:visible.length?<div className="wv2-workflow-template-grid">{visible.map(item=><button key={item.id} onClick={()=>setEditor(item)}><header><span>{applicationLabels[item.application_type||item.applicationType||item.definition.applicationType||"GENERAL"]}</span><em className={item.status}>{item.status==="active"?"사용 중":"사용 중지"}</em></header><h2>{item.name}</h2><p>{item.definition.description||"설명이 없습니다."}</p><footer><span>v{item.current_version||item.currentVersion||1}</span><span>{item.definition.steps?.length||0}단계</span><span>{item.definition.registerCommonDocument?"공식문서 등록":"일반 처리"}</span><ChevronRight size={18}/></footer></button>)}</div>:<Empty title="조건에 맞는 템플릿이 없습니다." icon={Workflow}/>}</section>;
}

function TemplateEditor({notice,value,saving,onClose,onSave}:{notice:string;value:Template;saving:boolean;onClose:()=>void;onSave:(value:Template)=>void}){
  const [history,update]=useState(()=>({past:[] as Template[],present:structuredClone(value),future:[] as Template[]}));
  const form=history.present;
  const setForm=(change:Template|((t:Template)=>Template))=>update(h=>({
    past:[...h.past.slice(-49),h.present],present:typeof change==="function"?change(h.present):change,future:[]
  }));
  const [active,pick]=useState(0);
  const travel=(undo:boolean)=>update(h=>undo?
    {past:h.past.slice(0,-1),present:h.past[h.past.length-1],future:[h.present,...h.future]}:
    {past:[...h.past,h.present],present:h.future[0],future:h.future.slice(1)});
  const [projectRoles,setProjectRoles]=useState<ProjectRoleOption[]>([]);
  const [documentCategories,setDocumentCategories]=useState<DocumentCategoryOption[]>([]);
  const [masterNotice,setMasterNotice]=useState("");
  const steps=form.definition.steps||[];

  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/deliverable-standards",{cache:"no-store",signal:controller.signal}).then(json).then(data=>setDocumentCategories(data.standards??[])).catch(()=>{if(!controller.signal.aborted)setMasterNotice("표준 산출물을 불러오지 못했습니다.")});
    fetch("/api/system/master-data",{cache:"no-store",signal:controller.signal}).then(json).then(data=>{
      setProjectRoles((data.projectRoles??[]).filter((item:ProjectRoleOption)=>item.enabled!==false&&item.enabled!==0));

    }).catch(reason=>{if(!(reason instanceof DOMException&&reason.name==="AbortError"))setMasterNotice("프로젝트 Role과 문서 카테고리를 불러오지 못했습니다.")});
    return()=>controller.abort();
  },[]);

  const patchStep=(index:number,patch:Partial<Step>)=>setForm(current=>({...current,definition:{...current.definition,steps:current.definition.steps.map((step,cursor)=>cursor===index?{...step,...patch}:step)}}));
  const index=Math.max(0,Math.min(active,steps.length-1)),step=steps[index];
  const roleExists=projectRoles.some(item=>item.code===step?.roleCode);
  const commit=(list:Step[],next:number)=>{setForm({...form,definition:{...form.definition,steps:list}});pick(next)};
  function moveTo(from:number,to:number){
    if(!steps[from]||!steps[to]||from===to)return;
    const list=[...steps];list.splice(to,0,...list.splice(from,1));commit(list,to);
  }
  const categoryValue=form.definition.documentCategory||"";
  const categoryExists=documentCategories.some(item=>item.code===categoryValue);

  return <section className="wv2-workflow-editor flow-design">
    <header>
      <div><small>{form.id?"EDIT WORKFLOW TEMPLATE":"NEW WORKFLOW TEMPLATE"}</small><h1>{form.id?form.name:"새 워크플로우 템플릿"}</h1><p>단계를 자유롭게 추가·삭제하고 같은 처리구분을 여러 번 사용할 수 있습니다.</p></div>
      <div className="wv2-workflow-editor-actions"><ExpandWorkflow/><button onClick={onClose}>취소</button><button className="primary" disabled={saving||!steps.length||steps.some(s=>!s.name.trim()||Number(s.dueDays)<0)||!form.name.trim()||!form.code.trim()} onClick={()=>onSave(form)}><Check size={18}/>{saving?"저장 중…":"새 버전 저장"}</button></div>
    </header>
    <main>
      {masterNotice&&<p className="wv2-workflow-error">{masterNotice}</p>}
      {notice&&<p role="alert">{notice}</p>}
      {steps.some(s=>!s.name.trim()||Number(s.dueDays)<0)&&<p role="alert">각 단계의 이름과 0일 이상의 처리 기한을 확인하세요.</p>}
      <details open={!form.id}><summary>기본 정보 · {form.code||"신규"} {form.id?" · v"+(form.current_version||form.currentVersion||1):""}</summary>
      <section className="wv2-workflow-form">
        <div className="two"><label><span>템플릿명 *</span><input value={form.name} onChange={event=>setForm({...form,name:event.target.value})}/></label><label><span>템플릿 코드 *</span><input disabled={Boolean(form.id)} value={form.code} onChange={event=>setForm({...form,code:event.target.value.toUpperCase()})}/></label></div>
        <div className="three"><label><span>적용 유형</span><select value={form.definition.applicationType||"GENERAL"} onChange={event=>setForm({...form,definition:{...form.definition,applicationType:event.target.value}})}>{Object.entries(applicationLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label><span>Task 연결</span><select value={form.definition.taskLinkMode||"optional"} onChange={event=>setForm({...form,definition:{...form.definition,taskLinkMode:event.target.value}})}><option value="optional">선택</option><option value="required">필수</option><option value="disabled">사용 안 함</option></select></label><label><span>사용 여부</span><select value={form.status} onChange={event=>setForm({...form,status:event.target.value})}><option value="active">사용</option><option value="inactive">사용 중지</option></select></label></div>
        <label><span>설명</span><textarea rows={2} value={form.definition.description||""} onChange={event=>setForm({...form,definition:{...form.definition,description:event.target.value}})}/></label>
        <div className="wv2-workflow-document-rule"><label><input type="checkbox" checked={Boolean(form.definition.registerCommonDocument)} onChange={event=>setForm({...form,definition:{...form.definition,registerCommonDocument:event.target.checked}})}/>최종 승인 후 프로젝트 공통문서 등록</label>{form.definition.registerCommonDocument&&<select aria-label="최종 문서 카테고리" value={categoryValue} onChange={event=>setForm({...form,definition:{...form.definition,documentCategory:event.target.value}})}><option value="">문서 카테고리 선택</option>{categoryValue&&!categoryExists&&<option value={categoryValue}>{categoryValue} · 기존 설정</option>}{documentCategories.map(item=><option key={item.code} value={item.code}>{item.label}</option>)}</select>}</div>
      </section></details>
      <RouteCards steps={steps} active={index} choose={pick}/>
      <div className="flow-controls">
        <button onClick={()=>commit([...steps,emptyStep()],steps.length)}><Plus size={18}/>단계 추가</button>
        <button disabled={!index} onClick={()=>moveTo(index,index-1)}><ArrowUp size={18}/>위로</button>
        <button disabled={index>=steps.length-1} onClick={()=>moveTo(index,index+1)}><ArrowDown size={18}/>아래로</button>
        <button disabled={!step} onClick={()=>commit([...steps.slice(0,index+1),{...step,name:step.name+" 복사"},...steps.slice(index+1)],index+1)}>복제</button>
        <button disabled={steps.length<=1} onClick={()=>commit(steps.filter((_,i)=>i!==index),Math.min(index,steps.length-2))}><Trash2 size={18}/>삭제</button>
        <button disabled={!history.past.length} onClick={()=>travel(true)}>실행 취소</button>
        <button disabled={!history.future.length} onClick={()=>travel(false)}>다시 실행</button>
      </div>
      <div className="flow-split">
        <div className="flow-rows">
          <div><b>순서</b><b>단계명</b><b>처리</b><b>담당자 규칙 · Role</b><b>기한</b><b>필수 조건</b></div>
          {steps.map((s,i)=><button key={i} draggable onDragStart={e=>e.dataTransfer.setData("application/x-flow-step",String(i))}
            onDragOver={e=>{if(e.dataTransfer.types.includes("application/x-flow-step"))e.preventDefault()}}
            onDrop={e=>{e.preventDefault();const id=e.dataTransfer.getData("application/x-flow-step");if(id)moveTo(Number(id),i)}}
            aria-pressed={index===i} onClick={()=>pick(i)} data-action={s.actionType}>
            <b>⠿ {i+1}</b><strong>{s.name}</strong><span>{actionLabels[s.actionType]}</span>
            <span>{ruleName(s)} {s.roleCode}</span><span>{s.dueDays||0}일</span><span>{[s.commentRequired&&"의견",s.attachmentRequired&&"첨부"].filter(Boolean).join(" · ")||"—"}</span>
          </button>)}
        </div>
        {step&&<section className="wv2-workflow-form flow-detail"><strong>{index+1}단계 상세</strong>
          <label>단계명<input value={step.name} onChange={event=>patchStep(index,{name:event.target.value})}/></label>
<label>처리 구분<select value={step.actionType} onChange={event=>patchStep(index,{actionType:event.target.value})}>{Object.entries(actionLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
<label>기본 Role<select value={step.roleCode||""} disabled={step.actionType==="WRITE"} onChange={event=>patchStep(index,{roleCode:event.target.value})}><option value="">Role 선택</option>{step.roleCode&&!roleExists&&<option value={step.roleCode}>{step.roleCode} · 기존 설정</option>}{projectRoles.map(item=><option key={item.code} value={item.code}>{item.name} · {item.code}</option>)}</select></label>
<label>담당자 규칙<select value={step.assignmentRule||"manual"} onChange={event=>patchStep(index,{assignmentRule:event.target.value})}><option value="requester">요청자</option><option value="project_pm">프로젝트 PM</option><option value="project_pl">프로젝트 PL</option><option value="task_role">Task 담당·Role</option><option value="project_role">프로젝트 Role</option><option value="manual">직접 지정</option></select></label>
<label className="days">처리 기한 (일)<input type="number" min="0" value={step.dueDays||0} onChange={event=>patchStep(index,{dueDays:Number(event.target.value)})}/></label><span className="flow-controls">필수 조건<label><input type="checkbox" checked={Boolean(step.commentRequired)} onChange={event=>patchStep(index,{commentRequired:event.target.checked})}/>의견</label><label><input type="checkbox" checked={Boolean(step.attachmentRequired)} onChange={event=>patchStep(index,{attachmentRequired:event.target.checked})}/>첨부</label></span>
        </section>}
      </div>





      <p className="wv2-workflow-version-note">진행 중 Workflow는 기존 버전을 유지합니다.</p>
    </main>
  </section>
}

export function ProjectWorkflowWorkspace({projects,onCreate,onEdit,initialDetailId,onInitialDetailOpened,onOpenDocuments,onOpenFilter}:{projects:Project[];onCreate:(projectId:string)=>void;onEdit:(id:string)=>void;initialDetailId?:string;onInitialDetailOpened?:()=>void;onOpenDocuments:(deliverableId:string)=>void;onOpenFilter:(config:WorkspaceFilterConfig)=>void}){
  const [filteredCount,setFilteredCount]=useState(0);
  const [rows,setRows]=useState<WorkflowRow[]>([]),[filterTemplates,setFilterTemplates]=useState<Array<{id:string;name:string;applicationType:string}>>([]),[loading,setLoading]=useState(true),[query,setQuery]=useState(""),[status,setStatus]=useState(""),[selectedProject,setSelectedProject]=useState(""),[detailId,setDetailId]=useState(""),[notice,setNotice]=useState(""),[filterOpen,setFilterOpen]=useState(false),[filters,setFilters]=useState<WorkflowFilters>(emptyWorkflowFilters),[draftFilters,setDraftFilters]=useState<WorkflowFilters>(emptyWorkflowFilters);
  const load=()=>{setLoading(true);const p=new URLSearchParams();if(selectedProject)p.set("projectId",selectedProject);if(status)p.set("status",status);if(query.trim())p.set("q",query.trim());fetch("/api/workflows?"+p,{cache:"no-store"}).then(json).then(data=>{setRows(data.workflows??[]);setFilterTemplates(data.templates??[])}).catch(reason=>setNotice(reason.message)).finally(()=>setLoading(false))};
  useEffect(load,[selectedProject,status]);useEffect(()=>{const timer=setTimeout(load,240);return()=>clearTimeout(timer)},[query]);
  useEffect(()=>{if(!initialDetailId)return;setDetailId(initialDetailId);onInitialDetailOpened?.()},[initialDetailId]);
  const visible=useMemo(()=>filterWorkflowRows(rows,filters),[rows,filters]),draftVisible=useMemo(()=>filterWorkflowRows(rows,draftFilters),[rows,draftFilters]);
  const templateOptions=useMemo(()=>uniqueFilterOptions(filterTemplates.filter(item=>!draftFilters.applicationType||item.applicationType===draftFilters.applicationType).map(item=>item.name)),[filterTemplates,draftFilters.applicationType]),typeOptions=useMemo(()=>Array.from(new Set(filterTemplates.map(item=>item.applicationType))).map(value=>({value,label:applicationLabels[value]||value})),[filterTemplates]),stepOptions=useMemo(()=>uniqueFilterOptions(rows.map(item=>item.currentStepName)),[rows]),requesterOptions=useMemo(()=>uniqueFilterOptions(rows.map(item=>item.requesterName)),[rows]),assigneeOptions=useMemo(()=>uniqueFilterOptions(rows.map(item=>item.currentAssigneeName||"미배정")),[rows]);
  useEffect(()=>{if(!filterOpen)return;onOpenFilter({eyebrow:"WORKFLOW FILTER",title:"워크플로우 상세 필터",description:"템플릿·단계·담당자·기한·문서 조건을 조합합니다.",resultCount:draftVisible.length,resultLoading:loading,activeCount:workflowFilterCount(draftFilters),onCancel:()=>setFilterOpen(false),onApply:()=>{setFilters({...draftFilters});setFilterOpen(false)},onReset:()=>setDraftFilters({...emptyWorkflowFilters}),content:<><FilterSection title="템플릿"><div className="two"><FilterSelect label="템플릿 그룹" value={draftFilters.applicationType} allLabel="전체 그룹" options={typeOptions} onChange={value=>setDraftFilters(current=>({...current,applicationType:value,template:""}))}/><FilterSelect label="템플릿 유형" value={draftFilters.template} allLabel="전체 템플릿 유형" options={templateOptions} onChange={value=>setDraftFilters(current=>({...current,template:value}))}/></div></FilterSection><FilterSection title="진행 조건"><div className="two"><FilterSelect label="우선순위" value={draftFilters.priority} allLabel="전체 우선순위" options={Object.entries(priorityLabels).map(([value,label])=>({value,label}))} onChange={value=>setDraftFilters(current=>({...current,priority:value}))}/><FilterSelect label="현재 단계" value={draftFilters.step} allLabel="전체 단계" options={stepOptions} onChange={value=>setDraftFilters(current=>({...current,step:value}))}/></div></FilterSection><FilterSection title="요청·처리 담당"><div className="two"><FilterMultiSuggest label="요청자" selected={draftFilters.requester} placeholder="이름 검색 · 여러 명 선택" options={requesterOptions} onChange={values=>setDraftFilters(current=>({...current,requester:values}))}/><FilterMultiSuggest label="현재 처리자" selected={draftFilters.assignee} placeholder="이름 검색 · 여러 명 선택" options={assigneeOptions} onChange={values=>setDraftFilters(current=>({...current,assignee:values}))}/></div></FilterSection><FilterSection title="기한"><FilterSelect label="기한 상태" value={draftFilters.due} allLabel="전체 기한" options={[{value:"today",label:"오늘 마감"},{value:"soon",label:"3일 이내 임박"},{value:"delayed",label:"지연"},{value:"unset",label:"기한 미정"}]} onChange={value=>setDraftFilters(current=>({...current,due:value}))}/></FilterSection></>})},[filterOpen,draftFilters,draftVisible.length,loading,templateOptions,typeOptions,stepOptions,requesterOptions,assigneeOptions,onOpenFilter]);
  const activeFilterCount=workflowFilterCount(filters);
  return <section className="wv2-module wv2-workflow-module"><header className="wv2-module-head"><div className="wv2-module-head-main"><small>PROJECT WORKFLOW</small><div className="wv2-module-title-row"><h1>워크플로우</h1><p>프로젝트 요청·검토·합의·승인을 한 곳에서 관리합니다.</p></div></div><button className="primary" onClick={()=>onCreate(selectedProject)}><Plus size={18}/>Workflow 생성</button></header><div className="wv2-module-toolbar"><label><Search size={18}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="번호·제목·프로젝트 검색"/></label><button className={activeFilterCount?"active":""} onClick={()=>{setDraftFilters({...filters});setFilterOpen(true)}}><Filter size={18}/>상세 필터{activeFilterCount>0&&<em>{activeFilterCount}</em>}</button><CommonProjectSelector compact projects={projects} value={selectedProject} onChange={setSelectedProject}/><select value={status} onChange={event=>setStatus(event.target.value)}><option value="">전체 상태</option>{Object.entries(statusLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><span>{filteredCount}개 Workflow</span></div>{notice&&<p className="wv2-workflow-notice">{notice}</p>}<WorkflowList rows={visible} onOpen={setDetailId} onFilteredCount={setFilteredCount}/> {detailId&&<WorkflowDetail id={detailId} onClose={()=>setDetailId("")} onChanged={load} onOpenDocuments={onOpenDocuments} onEdit={onEdit} onDeleted={()=>{setDetailId("");load()}}/>}</section>
}
function LegacyWorkflowList({rows,onOpen}:{rows:WorkflowRow[];onOpen:(id:string)=>void}){return <div className="wv2-workflow-table"><header><span>Workflow</span><span>프로젝트·제목</span><span>원본</span><span>단계 진행</span><span>현재 단계·처리자</span><span>기한</span><span>상태</span><span/></header>{rows.map(row=><button key={row.id} onClick={()=>onOpen(row.id)}><span><b>{row.workflowNumber}</b><small>{row.templateName}</small></span><span><b>{row.projectCode} · {row.projectName}</b><small>{row.title}</small></span><em>{applicationLabels[row.sourceType]||row.sourceType}</em><span className="progress"><i><b style={{width:`${Math.round(((row.currentStepOrder+1)/Math.max(1,row.stepCount))*100)}%`}}/></i><small>{row.currentStepOrder+1}/{row.stepCount}</small></span><span><b>{row.currentStepName||"작성"}</b><small>{row.currentAssigneeName||"미배정"}</small></span><span><b>{row.dueDate||"미정"}</b><small>{row.dueDate&&row.dueDate<new Date().toISOString().slice(0,10)&&row.status==="in_progress"?"지연":""}</small></span><em className={`status ${row.status}`}>{statusLabels[row.status]||row.status}</em><ChevronRight size={18}/></button>)}</div>}

export function WorkflowCreateWorkspace({projects,initialProjectId,editId,onCancel,onCreated}:{projects:Project[];initialProjectId:string;editId?:string;onCancel:()=>void;onCreated:(id:string)=>void}){
  const [templates,setTemplates]=useState<any[]>([]),[form,setForm]=useState({projectId:initialProjectId,templateId:"",taskId:"",title:"",requestContent:"",priority:"normal",dueDate:""}),[tasks,setTasks]=useState<OptionTask[]>([]),[members,setMembers]=useState<Member[]>([]),[users,setUsers]=useState<DirectoryUser[]>([]),[deliverables,setDeliverables]=useState<Deliverable[]>([]),[deliverableIds,setDeliverableIds]=useState<string[]>([]),[documentQuery,setDocumentQuery]=useState(""),[steps,setSteps]=useState<Step[]>([]),[assignees,setAssignees]=useState<Record<string,string>>({}),[saving,setSaving]=useState(false),[loadingEdit,setLoadingEdit]=useState(Boolean(editId)),[error,setError]=useState("");
  useEffect(()=>{fetch("/api/workflows",{cache:"no-store"}).then(json).then(data=>setTemplates(data.templates??[])).catch(reason=>setError(reason.message))},[]);
  useEffect(()=>{if(!editId&&!form.templateId&&templates[0]?.id)setForm(current=>({...current,templateId:templates[0].id}))},[templates,form.templateId,editId]);
  useEffect(()=>{if(!editId)return;setLoadingEdit(true);fetch(`/api/workflows/${editId}`,{cache:"no-store"}).then(json).then(data=>{const w=data.workflow;if(w.status!=="draft")throw new Error("임시저장 상태에서만 수정할 수 있습니다.");setForm({projectId:w.project_id||"",templateId:w.template_id||"",taskId:w.task_id||"",title:w.title||"",requestContent:w.request_content||"",priority:w.priority||"normal",dueDate:w.due_date||""});setSteps((data.steps??[]).map((step:any)=>({name:step.name||step.step_name,actionType:step.action_type,roleCode:step.role_code,assignmentRule:step.assignment_rule,dueDays:step.due_days,commentRequired:Boolean(step.comment_required),attachmentRequired:Boolean(step.attachment_required)})));setAssignees(Object.fromEntries((data.steps??[]).filter((step:any)=>step.assignee_user_id).map((step:any)=>[String(step.step_order),step.assignee_user_id])));setDeliverableIds((data.linkedDocuments??[]).map((item:any)=>item.deliverableId||item.id))}).catch(reason=>setError(reason instanceof Error?reason.message:"임시저장 정보를 불러오지 못했습니다.")).finally(()=>setLoadingEdit(false))},[editId]);
  const [active,pick]=useState(0),[search,setSearch]=useState(""),[ready,setReady]=useState(false);
  useEffect(()=>{if(!form.projectId||!form.templateId){setTasks([]);setMembers([]);setUsers([]);setDeliverables([]);setSteps([]);setAssignees({});return}const controller=new AbortController();setReady(false);setError("");pick(0);setSearch("");fetch(`/api/workflows/options?projectId=${form.projectId}&templateId=${form.templateId}`,{cache:"no-store",signal:controller.signal}).then(json).then(data=>{if(controller.signal.aborted)return;setReady(true);setTasks(data.tasks??[]);setMembers(data.members??[]);setUsers(data.users??[]);setDeliverables(data.deliverables??[]);setSteps(current=>editId&&current.length?current:data.steps??[]);setAssignees(current=>editId&&Object.keys(current).length?current:automaticAssignees(data.steps??[],data.members??[]))}).catch(reason=>{if(!controller.signal.aborted)setError(reason.message)});return()=>controller.abort()},[form.projectId,form.templateId,editId]);
  const projectField=useRef<HTMLSelectElement>(null),templateField=useRef<HTMLSelectElement>(null),taskField=useRef<HTMLSelectElement>(null);
  const titleField=useRef<HTMLInputElement>(null),dueField=useRef<HTMLInputElement>(null);
  const owners=useRef<HTMLDivElement>(null),docs=useRef<HTMLDivElement>(null);
  const taskMode=templates.find(t=>t.id===form.templateId)?.taskLinkMode;
  const people=steps.map((s,i)=>i===0?"요청자 자동":users.find(u=>u.userId===assignees[i])?.name||members.find(m=>m.userId===assignees[i])?.name||(s.assignmentRule==="requester"?"요청자 자동":""));
  const missing=steps.map((s,i)=>!people[i]&&s.actionType!=="REFERENCE"?i:-1).filter(i=>i>=0);
  const [ratio,setRatio]=useState(60);
  const panes=useRef<HTMLDivElement>(null);
  const resize=(n:number)=>setRatio(Math.min(70,Math.max(35,Math.round(n))));
  const loaded=ready&&!!form.projectId&&!!form.templateId;
  const choose=(i:number)=>{
    pick(i);
    setSearch("");
    owners.current?.children[i]?.scrollIntoView({block:"nearest"});
  };
  const options=new Set(users.filter(u=>[u.name,u.email,u.organizationPath,u.roleNames].join(" ").toLowerCase().includes(search.trim().toLowerCase())));
  const incomplete=!!(!form.projectId||!form.templateId||(!form.title.trim()&&!form.requestContent.trim())||(taskMode==="required"&&!form.taskId));
  const attached=deliverableIds.filter(id=>deliverables.some(d=>d.id===id&&hasFile(d))).length;
  const blocked=incomplete||!!missing.length||!ready||!steps.length;
  function selectTask(taskId:string){
    const task=tasks.find(t=>t.id===taskId);
    setForm({...form,taskId});
    const next={...assignees};
    steps.forEach((step,i)=>{
      if(i&&step.assignmentRule==="task_role"){
        const code=task?.roleCode||step.roleCode;
        next[i]=task?.assigneeUserId||members.find(m=>code&&m.projectRole.toUpperCase()===code.toUpperCase())?.userId||"";
      }
    });
    setAssignees(next);
  }
  const focusMissing=()=>{if(loaded&&steps.length)choose(missing[0]??0)};


  const save=async(submit:boolean)=>{if(submit&&blocked)return;const resolvedTitle=form.title.trim()||form.requestContent.trim().split(/\r?\n/)[0]?.slice(0,120)||"";if(submit&&!resolvedTitle){setError("Workflow 제목 또는 요청내용을 입력해 주세요.");return}setSaving(true);setError("");try{const payload={...form,title:resolvedTitle,deliverableIds,submit,assignees};const data=await fetch(editId?`/api/workflows/${editId}`:"/api/workflows",{method:editId?"PATCH":"POST",headers:{"content-type":"application/json"},body:JSON.stringify(editId?{action:"EDIT",...payload}:payload)}).then(json);onCreated(editId||data.id)}catch(reason){setError(reason instanceof Error?reason.message:"Workflow를 저장하지 못했습니다.")}finally{setSaving(false)}};
  return <section className="wv2-workflow-create wv2-central-create-workspace flow-design flow-compose"><header><div><small>{editId?"EDIT DRAFT WORKFLOW":"NEW PROJECT WORKFLOW"}</small><h1>{editId?"워크플로우 수정":"새 워크플로우"}</h1><p>{editId?"임시저장된 내용과 담당자·연결 문서를 수정합니다.":"프로젝트·결재선·처리할 문서와 산출물을 한 번에 확정합니다."}</p></div><div className="wv2-central-create-actions"><ExpandWorkflow/><button onClick={onCancel}>취소</button><button disabled={saving||loadingEdit||!ready} onClick={()=>void save(false)}>{editId?"변경사항 저장":"임시저장"}</button>{!editId&&<button className="primary" disabled={saving||blocked} onClick={()=>void save(true)}><GitPullRequestArrow size={18}/>{saving?"처리 중…":"결재 요청"}</button>}<button aria-label="작성 탭 닫기" onClick={onCancel}><X size={18}/></button></div></header>
    <main>
      {loaded?<RouteCards steps={steps} active={active} choose={choose} people={people}/>:
        <div className="flow-route">{!form.projectId?"프로젝트를 선택하면 결재선과 문서를 확인할 수 있습니다.":!form.templateId?"템플릿을 선택하세요.":error?"결재선 확인 필요":"결재선을 불러오는 중…"}</div>}
      <div className="flow-panes" ref={panes} style={{gridTemplateColumns:`minmax(0,${ratio}fr) 12px minmax(0,${100-ratio}fr)`}}>
        <div className="flow-request">
          <strong>기본정보</strong>
          <div className="wv2-workflow-form"><div className="two"><label><span>프로젝트 *</span><select ref={projectField} disabled={Boolean(editId)} value={form.projectId} onChange={event=>{setReady(false);setForm({...form,projectId:event.target.value,taskId:""});setDeliverableIds([]);setDocumentQuery("")}}><option value="">선택</option>{projects.map(item=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label><label><span>Workflow 템플릿 *</span><select ref={templateField} disabled={Boolean(editId)} value={form.templateId} onChange={event=>{setReady(false);setForm({...form,templateId:event.target.value})}}><option value="">선택</option>{templates.map(item=><option key={item.id} value={item.id}>{item.name} · v{item.currentVersion}</option>)}</select></label></div><div className="two"><label><span>관련 Task{taskMode==="required"?" *":""}</span><select ref={taskField} value={form.taskId} onChange={event=>selectTask(event.target.value)}><option value="">연결하지 않음</option>{tasks.map(item=><option key={item.id} value={item.id}>{item.wbsCode} · {item.name}</option>)}</select></label><label><span>Workflow 제목</span><input ref={titleField} value={form.title} placeholder="비워두면 요청내용 첫 줄을 제목으로 사용" onChange={event=>setForm({...form,title:event.target.value})}/></label></div><label><span>요청내용</span><textarea rows={4} value={form.requestContent} onChange={event=>setForm({...form,requestContent:event.target.value})}/></label><div className="two"><label><span>우선순위</span><select value={form.priority} onChange={event=>setForm({...form,priority:event.target.value})}><option value="normal">보통</option><option value="high">높음</option><option value="urgent">긴급</option></select></label><label><span>처리기한</span><input ref={dueField} type="date" value={form.dueDate} onChange={event=>setForm({...form,dueDate:event.target.value})}/></label></div></div>

          {loaded&&<>
            <div className="flow-controls flow-directory">
              <strong>단계별 담당자</strong>
              <input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="담당자·조직·이메일 검색"/>
            </div>
            <div ref={owners}>
              {steps.map((step,i)=><div key={i} className="flow-assignment" role="group" aria-label={step.name}
                data-active={active===i} onFocus={()=>pick(i)} onClick={()=>pick(i)}>
                <div><strong>{i+1}. {step.name}</strong>
                  <small>{actionLabels[step.actionType]||step.actionType} · {step.dueDays||0}일 · {ruleName(step)} {step.roleCode}
                    {step.commentRequired&&" · 의견 필수"}{step.attachmentRequired&&" · 첨부 필수"}</small>
                </div>
                {i===0?"요청자 자동":<OrganizationAssigneeSelect
                  users={search?users.filter(u=>u.userId===assignees[i]||options.has(u)):users}
                  value={assignees[i]||""} required={step.actionType!=="REFERENCE"&&step.assignmentRule!=="requester"}
                  onChange={v=>{pick(i);setAssignees({...assignees,[i]:v});setSearch("")}}/>}
              </div>)}
            </div>
          </>}
        </div>
        <div role="separator" aria-label="기본정보와 문서 영역 너비 조절" aria-orientation="vertical"
          aria-valuemin={35} aria-valuemax={70} aria-valuenow={ratio} tabIndex={0}
          onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={e=>{
            if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
            const box=panes.current?.getBoundingClientRect();
            if(box)resize(100*(e.clientX-box.left)/box.width);
          }}
          onDoubleClick={()=>setRatio(60)}
          onKeyDown={e=>{
            if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
              e.preventDefault();
              resize(ratio+(e.key==="ArrowLeft"?-2:2));
            }
          }}/>
        {loaded&&(<div ref={docs}><WorkflowDocuments key={form.projectId} documents={deliverables} ids={deliverableIds} change={setDeliverableIds} tasks={tasks} query={documentQuery} search={setDocumentQuery}/></div>)}
      </div>
    </main>
    <div>
      {error&&<p role="alert" className="wv2-workflow-error">{error}</p>}
    <div className="flow-controls flow-checks">
      <button data-warn={incomplete} onClick={()=>(!form.projectId?projectField:!form.templateId?templateField:taskMode==="required"&&!form.taskId?taskField:titleField).current?.focus()}>기본정보 · {incomplete?"입력 필요":"완료"}</button>
      <button data-warn={!!missing.length} onClick={focusMissing}>담당자 · {!form.projectId||!form.templateId?"선택 대기":!ready?"확인 중":!loaded||!steps.length?"결재선 없음":missing.length?missing.length+"명 미지정":"배정 완료"}</button>
      <button data-warn={attached<deliverableIds.length} onClick={()=>docs.current?.querySelector<HTMLElement>("section[tabindex]")?.focus()}>문서 {deliverableIds.length}건 · 파일 미등록 {deliverableIds.length-attached}건</button>
      <button onClick={()=>dueField.current?.focus()}>처리기한 · {form.dueDate||"미지정"}</button>
      {steps.some(s=>s.attachmentRequired)&&<button onClick={()=>{choose(steps.findIndex(s=>s.attachmentRequired))}}>처리 시 첨부 필수 · {steps.filter(s=>s.attachmentRequired).length}단계</button>}
    </div>
    </div>
  </section>
}

function LegacyWorkflowDetail({id,onClose,onChanged,onOpenDocuments}:{id:string;onClose:()=>void;onChanged:()=>void;onOpenDocuments:(deliverableId:string)=>void}){const [data,setData]=useState<any>(null),[loading,setLoading]=useState(true),[comment,setComment]=useState(""),[saving,setSaving]=useState(false),[error,setError]=useState("");const load=()=>{setLoading(true);fetch(`/api/workflows/${id}`,{cache:"no-store"}).then(json).then(setData).catch(reason=>setError(reason.message)).finally(()=>setLoading(false))};useEffect(load,[id]);const act=async(action:string)=>{setSaving(true);setError("");try{await fetch(`/api/workflows/${id}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action,comment})}).then(json);setComment("");load();onChanged()}catch(reason){setError(reason instanceof Error?reason.message:"처리하지 못했습니다.")}finally{setSaving(false)}};if(loading)return <aside className="wv2-workflow-detail"><Empty title="Workflow 상세를 불러오는 중…" icon={RefreshCw}/></aside>;if(!data)return null;const w=data.workflow,steps=data.steps??[],current=steps.find((step:any)=>step.step_order===w.current_step_order);return <aside className="wv2-workflow-detail"><header><div><small>{w.workflow_number}</small><h2>{w.title}</h2><p>{w.projectCode} · {w.projectName}</p></div><button onClick={onClose}><X size={18}/></button></header><main><section className="summary"><span className={`status ${w.status}`}>{statusLabels[w.status]||w.status}</span><dl><div><dt>요청자</dt><dd>{w.requesterName}</dd></div><div><dt>처리기한</dt><dd>{w.due_date||"미정"}</dd></div><div><dt>관련 Task</dt><dd>{w.taskCode?`${w.taskCode} ${w.taskName}`:"연결 없음"}</dd></div><div><dt>현재 처리자</dt><dd>{current?.assigneeName||"미배정"}</dd></div></dl>{w.request_content&&<p>{w.request_content}</p>}</section><section className="line"><h3>전체 결재선</h3>{steps.map((step:any)=><article key={step.id} className={step.status}><i>{step.status==="completed"?<Check size={18}/>:<Clock3 size={18}/>}</i><span><b>{step.step_order+1}. {step.name}</b><small>{actionLabels[step.action_type]} · {step.assigneeName||step.role_code||"미배정"}</small></span><em>{step.status==="completed"?"완료":step.status==="active"?"처리 중":step.status==="rejected"?"반려":"대기"}</em></article>)}</section><section className="history"><h3>전체 처리 이력</h3>{(data.history??[]).map((item:any)=><article key={item.id}><span/><div><b>{item.actorName} · {item.action}</b><small>{item.stepName||"Workflow"} · {new Date(Number(item.created_at)*1000).toLocaleString("ko-KR")}</small>{item.comment&&<p>{item.comment}</p>}</div></article>)}</section>{w.official_document_id&&<button className="wv2-approved-document" onClick={() => onOpenDocuments(w.main_deliverable_id)}><ShieldCheck size={20}/><span><b>승인문서 보기</b><small>{w.officialDocumentTitle||w.mainDocumentName} · 중앙 탭 Viewer</small></span><ChevronRight size={18}/></button>} {!["approved","rejected"].includes(w.status)&&<section className="action"><h3>처리내용</h3><textarea rows={3} value={comment} onChange={event=>setComment(event.target.value)} placeholder="처리 의견을 입력하세요."/><div>{["draft","supplement","recalled"].includes(w.status)?<button className="primary" onClick={()=>act(w.status==="supplement"?"RESUBMIT":"SUBMIT")}>결재 요청</button>:<><button className="primary" onClick={()=>act(current?.action_type||"COMPLETE")}>{actionLabels[current?.action_type]||"처리"}</button><button onClick={()=>act("SUPPLEMENT")}>보완 요청</button><button className="danger" onClick={()=>act("REJECT")}>반려</button>{w.requester_user_id&&<button onClick={()=>act("RECALL")}>회수</button>}</>}</div></section>} {error&&<p className="wv2-workflow-error">{error}</p>}</main></aside>}

export function MyWorkWorkflowWorkspace({onBack,onOpenFilter}:{onBack:()=>void;onOpenFilter:(config:WorkspaceFilterConfig)=>void}){
  const [filteredCount,setFilteredCount]=useState(0);
  const [scope,setScope]=useState("pending"),[query,setQuery]=useState(""),[rows,setRows]=useState<WorkflowRow[]>([]),[counts,setCounts]=useState<any>({}),[loading,setLoading]=useState(true),[detailId,setDetailId]=useState(""),[filterOpen,setFilterOpen]=useState(false),[projectFilter,setProjectFilter]=useState(""),[filters,setFilters]=useState<WorkflowFilters>(emptyWorkflowFilters),[draftFilters,setDraftFilters]=useState<WorkflowFilters>(emptyWorkflowFilters);
  const load=()=>{setLoading(true);const p=new URLSearchParams({scope,q:query});fetch("/api/workflows/my-work?"+p,{cache:"no-store"}).then(json).then(data=>{setRows(data.workflows??[]);setCounts(data.counts??{})}).finally(()=>setLoading(false))};
  useEffect(load,[scope]);useEffect(()=>{const timer=setTimeout(load,240);return()=>clearTimeout(timer)},[query]);
  const applyProject=(items:WorkflowRow[],draft:WorkflowFilters)=>filterWorkflowRows(items,{...draft,project:projectFilter});
  const visible=useMemo(()=>applyProject(rows,filters),[rows,filters,projectFilter]),draftVisible=useMemo(()=>applyProject(rows,draftFilters),[rows,draftFilters,projectFilter]);
  const projectOptions=useMemo(()=>Array.from(new Map(rows.map(item=>[item.projectId,{value:item.projectId,label:item.projectCode+" · "+item.projectName}])).values()),[rows]),templateOptions=useMemo(()=>Array.from(new Map(rows.map(item=>[item.templateName,{value:item.templateName,label:item.templateName+" · v"+Number(item.templateVersion||1)}])).values()),[rows]),requesterOptions=useMemo(()=>uniqueFilterOptions(rows.map(item=>item.requesterName)),[rows]);
  useEffect(()=>{if(!filterOpen)return;onOpenFilter({eyebrow:"MY WORK FILTER",title:"MY WORK 워크플로우 상세 필터",description:"현재 선택한 업무 범위에서 템플릿·요청자·우선순위·기한을 검색합니다.",resultCount:draftVisible.length,resultLoading:loading,activeCount:workflowFilterCount(draftFilters),onCancel:()=>setFilterOpen(false),onApply:()=>{setFilters({...draftFilters});setFilterOpen(false)},onReset:()=>setDraftFilters({...emptyWorkflowFilters}),content:<><FilterSection title="템플릿"><FilterSelect label="Workflow 템플릿" value={draftFilters.template} allLabel="전체 템플릿" options={templateOptions} onChange={value=>setDraftFilters(current=>({...current,template:value}))}/></FilterSection><FilterSection title="요청자"><FilterMultiSuggest label="요청자" selected={draftFilters.requester} placeholder="이름 검색 · 여러 명 선택" options={requesterOptions} onChange={values=>setDraftFilters(current=>({...current,requester:values}))}/></FilterSection><FilterSection title="우선순위·기한"><div className="two"><FilterSelect label="우선순위" value={draftFilters.priority} allLabel="전체 우선순위" options={Object.entries(priorityLabels).map(([value,label])=>({value,label}))} onChange={value=>setDraftFilters(current=>({...current,priority:value}))}/><FilterSelect label="기한 상태" value={draftFilters.due} allLabel="전체 기한" options={[{value:"today",label:"오늘 마감"},{value:"soon",label:"3일 이내 임박"},{value:"delayed",label:"지연"},{value:"unset",label:"기한 미정"}]} onChange={value=>setDraftFilters(current=>({...current,due:value}))}/></div></FilterSection></>})},[filterOpen,draftFilters,draftVisible.length,loading,templateOptions,requesterOptions,onOpenFilter]);
  useEffect(()=>{setProjectFilter("");setFilters({...emptyWorkflowFilters});setDraftFilters({...emptyWorkflowFilters})},[scope]);
  const activeFilterCount=workflowFilterCount(filters);
  return <section className="wv2-module wv2-workflow-module"><header className="wv2-module-head"><div><small>MY WORK · WORKFLOW</small><h1>워크플로우</h1><p>지금 내 차례인 처리·검토·합의·승인만 집계합니다.</p></div><button onClick={onBack}>기존 업무 보기</button></header><div className="wv2-workflow-scope">{[["pending","내 처리 대기",counts.pending],["requested","내가 요청한 건",counts.requested],["participated","내가 참여한 건",null],["completed","완료",counts.completed]].map(([key,label,count])=><button key={String(key)} className={scope===key?"active":""} onClick={()=>setScope(String(key))}><span>{label}</span>{count!==null&&<b>{Number(count||0)}</b>}</button>)}</div><div className="wv2-module-toolbar"><label><Search size={18}/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Workflow·프로젝트·제목 검색"/></label><button className={activeFilterCount?"active":""} onClick={()=>{setDraftFilters({...filters});setFilterOpen(true)}}><Filter size={18}/>상세 필터{activeFilterCount>0&&<em>{activeFilterCount}</em>}</button><select value={projectFilter} onChange={event=>setProjectFilter(event.target.value)}><option value="">전체 프로젝트</option>{projectOptions.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select><span>{filteredCount}개 Workflow</span></div><WorkflowList key={scope} rows={visible} onOpen={setDetailId} onFilteredCount={setFilteredCount}/> {detailId&&<WorkflowDetail id={detailId} onClose={()=>setDetailId("")} onChanged={load} onOpenDocuments={()=>{}}/>}</section>
}

type SourceWorkspaceProps={projects:Project[];onCreate:(projectId:string)=>void;onEdit:(id:string)=>void;initialDetailId?:string;onInitialDetailOpened?:()=>void;onOpenDocuments:(deliverableId:string)=>void};
export function EcrWorkspace(props:SourceWorkspaceProps){return <SourceWorkspace kind="ECR" {...props}/>}
export function QualityWorkspace(props:SourceWorkspaceProps){return <SourceWorkspace kind="QUALITY" {...props}/>}
function SourceWorkspace({kind,projects,onCreate,onEdit,initialDetailId,onInitialDetailOpened,onOpenDocuments}:SourceWorkspaceProps&{kind:"ECR"|"QUALITY"}){
  const ecr=kind==="ECR",endpoint=ecr?"/api/ecr":"/api/quality";
  const [items,setItems]=useState<any[]>([]),[projectId,setProjectId]=useState(""),[detailId,setDetailId]=useState(""),[loading,setLoading]=useState(true),[notice,setNotice]=useState("");
  const load=()=>{setLoading(true);fetch(`${endpoint}?projectId=${projectId}`,{cache:"no-store"}).then(json).then(data=>setItems(data.items??[])).catch(reason=>setNotice(reason.message)).finally(()=>setLoading(false))};
  useEffect(load,[projectId]);
  useEffect(()=>{if(!initialDetailId)return;setDetailId(initialDetailId);onInitialDetailOpened?.()},[initialDetailId]);
  return <section className="wv2-module wv2-workflow-module"><header className="wv2-module-head"><div><small>{ecr?"ENGINEERING CHANGE REQUEST":"QUALITY ACTION"}</small><h1>{ecr?"설계변경":"품질관리"}</h1><p>{ecr?"변경 요청부터 설계·품질 검토와 최종 승인까지 연결합니다.":"문제 등록부터 원인분석·개선조치·효과검증·종결 승인을 연결합니다."}</p></div><button className="primary" onClick={()=>onCreate(projectId)}><Plus size={18}/>{ecr?"설계변경 등록":"품질문제 등록"}</button></header><div className="wv2-module-toolbar"><label><Search size={18}/><input placeholder={ecr?"설계변경 번호·변경 제목 검색":"품질번호·문제 제목 검색"}/></label><button><Filter size={18}/>상세 필터</button><CommonProjectSelector compact projects={projects} value={projectId} onChange={setProjectId}/><span>{items.length}개</span></div>{notice&&<p className="wv2-workflow-notice">{notice}</p>}{loading?<Empty title="목록을 불러오는 중…" icon={RefreshCw}/>:items.length?<SourceStageList kind={kind} rows={items} onOpen={setDetailId}/>:<Empty title={ecr?"등록된 설계변경이 없습니다.":"등록된 품질문제가 없습니다."} icon={ecr?GitPullRequestArrow:ShieldCheck}/>} {detailId&&<WorkflowDetail id={detailId} onClose={()=>setDetailId("")} onChanged={load} onOpenDocuments={onOpenDocuments} onEdit={onEdit} onDeleted={()=>{setDetailId("");load()}}/>}</section>
}

export function SourceCreateWorkspace({kind,projects,initialProjectId,editId,onCancel,onCreated}:{kind:"ECR"|"QUALITY";projects:Project[];initialProjectId:string;editId?:string;onCancel:()=>void;onCreated:(workflowId?:string)=>void}){
  const ecr=kind==="ECR",endpoint=ecr?"/api/ecr":"/api/quality",fileInput=useRef<HTMLInputElement>(null);
  const [form,setForm]=useState<any>({projectId:initialProjectId,drawingId:"",title:"",changeType:"",priority:"normal",severity:"medium",occurredOn:new Date().toISOString().slice(0,10),dueDate:"",beforeContent:"",afterContent:"",reason:"",impactContent:"",issueType:"",description:"",rootCause:"",correctiveAction:"",effectivenessCheck:""});
  const [drawings,setDrawings]=useState<DrawingOption[]>([]),[drawingSearch,setDrawingSearch]=useState(""),[drawingLoading,setDrawingLoading]=useState(false),[steps,setSteps]=useState<Step[]>([]),[members,setMembers]=useState<Member[]>([]),[users,setUsers]=useState<DirectoryUser[]>([]),[assignees,setAssignees]=useState<Record<string,string>>({}),[attachments,setAttachments]=useState<any[]>([]),[removeAttachmentIds,setRemoveAttachmentIds]=useState<string[]>([]),[files,setFiles]=useState<File[]>([]),[dragging,setDragging]=useState(false),[optionsLoading,setOptionsLoading]=useState(false),[loadingEdit,setLoadingEdit]=useState(Boolean(editId)),[saving,setSaving]=useState(false),[error,setError]=useState(""),[qualityIssueTypes,setQualityIssueTypes]=useState<CommonCodeOption[]>([]),[designChangeTypes,setDesignChangeTypes]=useState<CommonCodeOption[]>([]);
  useEffect(()=>{const controller=new AbortController();fetch("/api/system/master-data",{cache:"no-store",signal:controller.signal}).then(json).then(data=>{const codes=(data.codes??[]) as CommonCodeOption[];setQualityIssueTypes(codes.filter(item=>item.groupCode==="QUALITY_ISSUE_TYPE"&&item.enabled!==false&&item.enabled!==0));setDesignChangeTypes(codes.filter(item=>item.groupCode==="DESIGN_CHANGE_TYPE"&&item.enabled!==false&&item.enabled!==0))}).catch(()=>{});return()=>controller.abort()},[]);
  useEffect(()=>{if(!editId)return;setLoadingEdit(true);fetch(`${endpoint}?id=${editId}`,{cache:"no-store"}).then(json).then(async data=>{const item=data.item;setForm((current:any)=>({...current,...item}));setAttachments(data.attachments??[]);if(ecr&&item.drawingId)setDrawingSearch(item.drawingId);if(item.workflowId){const detail=await fetch(`/api/workflows/${item.workflowId}`,{cache:"no-store"}).then(json);if(detail.workflow.status!=="draft")throw new Error("임시저장 상태에서만 수정할 수 있습니다.");setSteps((detail.steps??[]).map((step:any)=>({name:step.name||step.step_name,actionType:step.action_type,roleCode:step.role_code,assignmentRule:step.assignment_rule,dueDays:step.due_days,commentRequired:Boolean(step.comment_required),attachmentRequired:Boolean(step.attachment_required)})));setAssignees(Object.fromEntries((detail.steps??[]).filter((step:any)=>step.assignee_user_id).map((step:any)=>[String(step.step_order),step.assignee_user_id])))}}).catch(reason=>setError(reason instanceof Error?reason.message:"임시저장 정보를 불러오지 못했습니다.")).finally(()=>setLoadingEdit(false))},[editId,endpoint,ecr]);
  useEffect(()=>{if(!editId)setDrawingSearch("");if(!ecr||!form.projectId){setDrawings([]);if(!editId)setForm((current:any)=>({...current,drawingId:""}));return}setDrawingLoading(true);fetch(`/api/deliverables?projectId=${encodeURIComponent(form.projectId)}`,{cache:"no-store"}).then(json).then(data=>{const list=(data.deliverables??[]).filter((item:DrawingOption&{documentKind?:string})=>item.documentKind==="drawing");setDrawings(list);if(editId&&form.drawingId){const selected=list.find((item:DrawingOption)=>item.id===form.drawingId);if(selected)setDrawingSearch(`${selected.drawingCode||"도면코드 없음"} · ${selected.name}${selected.taskCode?` · ${selected.taskCode} ${selected.taskName||""}`:""}`)}}).catch(reason=>setError(reason instanceof Error?reason.message:"도면을 불러오지 못했습니다.")).finally(()=>setDrawingLoading(false))},[ecr,form.projectId,editId,form.drawingId]);
  useEffect(()=>{if(!form.projectId){setSteps([]);setMembers([]);setUsers([]);setAssignees({});return}setOptionsLoading(true);const templateCode=ecr?"EC_ACTION":"QUALITY_ACTION";fetch(`/api/workflows/options?projectId=${encodeURIComponent(form.projectId)}&templateCode=${templateCode}`,{cache:"no-store"}).then(json).then(data=>{setSteps(current=>editId&&current.length?current:data.steps??[]);setMembers(data.members??[]);setUsers(data.users??[]);setAssignees(current=>editId&&Object.keys(current).length?current:automaticAssignees(data.steps??[],data.members??[]))}).catch(reason=>setError(reason instanceof Error?reason.message:"담당자 정보를 불러오지 못했습니다.")).finally(()=>setOptionsLoading(false))},[ecr,form.projectId,editId]);
  const selectedDrawing=drawings.find(item=>item.id===form.drawingId);
  const drawingLabel=(item:DrawingOption)=>`${item.drawingCode||"도면코드 없음"} · ${item.name}${item.taskCode?` · ${item.taskCode} ${item.taskName||""}`:""}`;
  const chooseDrawing=(value:string)=>{setDrawingSearch(value);const selected=drawings.find(item=>drawingLabel(item)===value||item.id===value);setForm((current:any)=>({...current,drawingId:selected?.id||""}))};
  const missingAssignee=steps.some((step,index)=>index>0&&step.actionType!=="REFERENCE"&&!assignees[String(index)]);
  const addFiles=(incoming:FileList|File[])=>setFiles(current=>[...current,...Array.from(incoming).filter(file=>!current.some(item=>item.name===file.name&&item.size===file.size))]);
  const save=async()=>{setSaving(true);setError("");try{const body=new FormData();body.set("payload",JSON.stringify({...form,id:editId,assignees,removeAttachmentIds}));files.forEach(file=>body.append("files",file));const data=await fetch(endpoint,{method:editId?"PATCH":"POST",body}).then(json);onCreated(data.workflowId||data.workflow?.id)}catch(reason){setError(reason instanceof Error?reason.message:"저장하지 못했습니다.")}finally{setSaving(false)}};
  return <section className="wv2-workflow-create source wv2-central-create-workspace"><header><div><small>{editId?(ecr?"EDIT DRAFT ENGINEERING CHANGE":"EDIT DRAFT QUALITY CASE"):(ecr?"NEW ENGINEERING CHANGE":"NEW QUALITY CASE")}</small><h1>{editId?(ecr?"설계변경 수정":"품질문제 수정"):(ecr?"새 설계변경":"새 품질문제")}</h1><p>{editId?"임시저장된 정보와 첨부 문서를 수정합니다.":ecr?"변경 정보와 대상 도면을 등록하면 설계변경 Workflow가 자동 연결됩니다.":"품질문제를 등록하면 품질관리 Workflow가 자동 연결됩니다."}</p></div><div className="wv2-central-create-actions"><button onClick={onCancel}>취소</button><button className="primary" disabled={saving||loadingEdit||optionsLoading||!form.projectId||!form.title.trim()||(ecr&&!form.drawingId)||!steps.length||missingAssignee} onClick={save}><Check size={18}/>{saving?"저장 중…":editId?"변경사항 저장":"등록"}</button><button aria-label="작성 탭 닫기" onClick={onCancel}><X size={18}/></button></div></header><main><div className="wv2-source-create-layout"><div className="wv2-workflow-form">{ecr?<><div className="two"><label><span>프로젝트 *</span><select disabled={Boolean(editId)} value={form.projectId} onChange={event=>setForm({...form,projectId:event.target.value,drawingId:""})}><option value="">선택</option>{projects.map(item=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label><label><span>변경 대상 도면 *</span><input list="ecr-drawing-options" value={drawingSearch} disabled={!form.projectId||drawingLoading} placeholder={drawingLoading?"도면을 불러오는 중…":"도면코드·도면명 검색"} onChange={event=>chooseDrawing(event.target.value)}/><datalist id="ecr-drawing-options">{drawings.map(item=><option key={item.id} value={drawingLabel(item)}/>)}</datalist></label></div>{form.projectId&&!drawingLoading&&!drawings.length&&<p className="wv2-workflow-hint">선택한 프로젝트에 등록된 도면이 없습니다. 문서·산출물에서 도면을 먼저 등록해 주세요.</p>}{selectedDrawing&&<div className="wv2-ecr-drawing-link"><FileText size={18}/><span><b>{selectedDrawing.drawingCode} · {selectedDrawing.name}</b><small>연결 Task · {selectedDrawing.taskCode||"—"} {selectedDrawing.taskName||"Task 정보 없음"}</small></span></div>}<div className="two"><label><span>변경 제목 *</span><input value={form.title} onChange={event=>setForm({...form,title:event.target.value})}/></label><label><span>설계변경 유형</span><select value={form.changeType||""} onChange={event=>setForm({...form,changeType:event.target.value})}><option value="">선택</option>{designChangeTypes.map(item=><option key={item.code} value={item.code}>{item.label}</option>)}</select></label></div><div className="two"><label><span>우선순위</span><select value={form.priority} onChange={event=>setForm({...form,priority:event.target.value})}><option value="normal">보통</option><option value="high">높음</option><option value="urgent">긴급</option></select></label><label><span>처리기한</span><input type="date" value={form.dueDate||""} onChange={event=>setForm({...form,dueDate:event.target.value})}/></label></div><label><span>변경 전 내용</span><textarea rows={3} value={form.beforeContent} onChange={event=>setForm({...form,beforeContent:event.target.value})}/></label><label><span>변경 후 내용</span><textarea rows={3} value={form.afterContent} onChange={event=>setForm({...form,afterContent:event.target.value})}/></label><label><span>변경 사유·영향</span><textarea rows={4} value={form.reason} onChange={event=>setForm({...form,reason:event.target.value})}/></label></>:<><div className="two"><label><span>프로젝트 *</span><select disabled={Boolean(editId)} value={form.projectId} onChange={event=>setForm({...form,projectId:event.target.value})}><option value="">선택</option>{projects.map(item=><option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label><label><span>문제 제목 *</span><input value={form.title} onChange={event=>setForm({...form,title:event.target.value})}/></label></div><div className="three"><label><span>발생일</span><input type="date" value={form.occurredOn} onChange={event=>setForm({...form,occurredOn:event.target.value})}/></label><label><span>문제 유형</span><select value={form.issueType||""} onChange={event=>setForm({...form,issueType:event.target.value})}><option value="">선택</option>{qualityIssueTypes.map(item=><option key={item.code} value={item.code}>{item.label}</option>)}</select></label><label><span>심각도</span><select value={form.severity} onChange={event=>setForm({...form,severity:event.target.value})}><option value="low">낮음</option><option value="medium">보통</option><option value="high">높음</option><option value="critical">심각</option></select></label></div><label><span>처리기한</span><input type="date" value={form.dueDate||""} onChange={event=>setForm({...form,dueDate:event.target.value})}/></label><label><span>문제 내용</span><textarea rows={4} value={form.description} onChange={event=>setForm({...form,description:event.target.value})}/></label><div className="two"><label><span>원인분석</span><textarea rows={4} value={form.rootCause} onChange={event=>setForm({...form,rootCause:event.target.value})}/></label><label><span>개선조치</span><textarea rows={4} value={form.correctiveAction} onChange={event=>setForm({...form,correctiveAction:event.target.value})}/></label></div></>}</div><aside className="wv2-create-workflow-summary assignees-only"><section className="wv2-workflow-line wv2-source-assignee-line"><header><h2>단계별 처리 담당자</h2><span>{optionsLoading?"조직 사용자를 불러오는 중…":"전체 조직의 활성 사용자 중에서 지정하세요."}</span></header>{steps.map((step,index)=><article key={`${index}-${step.name}`}><b>{index+1}</b><span><strong>{step.name}</strong><small>{actionLabels[step.actionType]} · {step.roleCode||step.assignmentRule}</small></span>{index===0?<em>요청자 자동</em>:<OrganizationAssigneeSelect users={users} value={assignees[String(index)]||""} onChange={value=>setAssignees({...assignees,[String(index)]:value})} required={step.actionType!=="REFERENCE"}/>}</article>)}{form.projectId&&!optionsLoading&&!steps.length&&<p className="wv2-workflow-hint">사용 가능한 Workflow 단계를 찾지 못했습니다.</p>}</section></aside></div><section className="wv2-source-attachment-picker"><header><div><h2>관련 문서 첨부</h2></div><em>{attachments.filter(item=>!removeAttachmentIds.includes(item.id)).length+files.length}개</em></header>{attachments.some(item=>!removeAttachmentIds.includes(item.id))&&<div className="wv2-source-attachment-list">{attachments.filter(item=>!removeAttachmentIds.includes(item.id)).map(item=><article key={item.id}><FileText size={18}/><span><b>{item.fileName}</b><small>{Math.max(1,Math.round(Number(item.fileSize||0)/1024))} KB · 기존 문서</small></span><button aria-label="첨부 삭제 예약" onClick={()=>setRemoveAttachmentIds(current=>[...current,item.id])}><Trash2 size={18}/></button></article>)}</div>}{files.length>0&&<div className="wv2-source-attachment-list">{files.map((file,index)=><article key={`${file.name}-${file.size}-${index}`}><FileText size={18}/><span><b>{file.name}</b><small>{Math.max(1,Math.round(file.size/1024))} KB · 새 문서</small></span><button aria-label="첨부 취소" onClick={()=>setFiles(current=>current.filter((_,cursor)=>cursor!==index))}><X size={18}/></button></article>)}</div>}<button type="button" className={`wv2-source-attachment-drop${dragging?" dragging":""}`} onClick={()=>fileInput.current?.click()} onDragOver={event=>{event.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={event=>{event.preventDefault();setDragging(false);addFiles(event.dataTransfer.files)}}><Upload size={22}/><span><b>문서를 끌어 놓거나 선택하세요</b><small>여러 파일을 한 번에 첨부할 수 있습니다.</small></span></button><input ref={fileInput} hidden type="file" multiple onChange={event=>event.target.files&&addFiles(event.target.files)}/></section>{error&&<p className="wv2-workflow-error">{error}</p>}</main></section>
}

function Empty({title,icon:Icon}:{title:string;icon:any}){return <div className="wv2-module-empty"><Icon size={30}/><b>{title}</b></div>}
