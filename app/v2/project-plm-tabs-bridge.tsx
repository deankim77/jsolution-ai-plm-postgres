"use client";

import {useCallback,useEffect,useMemo,useState} from "react";
import {createPortal} from "react-dom";
import {FileText,GitBranch,Image as DrawingIcon} from "lucide-react";
import {useFeatureSettings} from "./feature-settings";
import {drawingTypeLabel} from "./drawing-type-label";
import {ProjectBomTree} from "./project-bom-tree";
import {initialExpansion,type BomRow,type Part,type Expansion} from "./project-bom-model";
import {publishAiSelection,useAiContextSelection} from "./ai-context-selection";
import {V2ListTable,V2ListSelectAll} from "./v2-list-table";
import {useColumnFilters,type ColumnSelection} from "./use-column-filters";
import type {DocumentPreviewTarget} from "./document-preview-session";
import "./project-deliverables-list.css";
import "./project-plm-tabs-bridge.css";

type Project={id:string;code:string;name:string};
type Task={id:string;wbsCode:string;name:string;kind:string;roleCode?:string;deliverables?:Array<{name:string}>};
type Deliverable={id:string;taskId?:string;name:string;type?:string;required?:number|boolean;status:string;source?:string;revisionCount?:number;documentKind?:string;drawingCode?:string;drawingType?:string;internalDrawingNumber?:string;version?:string};
type Version={id?:string;deliverableId:string;fileName:string;revision:number};
export type PlmView="deliverables"|"drawings"|"bom"|null;


const statusLabel=(value:string)=>value==="approved"?"승인":value==="submitted"?"등록":value==="rejected"?"반려":value==="completed"?"완료":"미등록";
const sourceLabel=(item:Deliverable)=>{
  const source=String(item.source||"").toLowerCase(),type=String(item.type||"").toLowerCase(),name=item.name.toLowerCase();
  if(source.includes("ai")||type.includes("ai")||name.startsWith("ai ")||name.includes("ai 문서"))return "AI 문서";
  if(source==="ad_hoc"||source==="additional")return "추가 산출물";
  return Number(item.required)===1||item.required===true?"필수 산출물":"선택 산출물";
};
const registered=(item:Deliverable,versions:Version[])=>Number(item.revisionCount||0)>0||versions.some(version=>version.deliverableId===item.id)||["submitted","approved","completed"].includes(item.status);

function findButton(root:ParentNode|null,label:string){return [...(root?.querySelectorAll<HTMLButtonElement>("button")||[])].find(button=>button.textContent?.trim().includes(label));}

export default function ProjectPlmTabsBridge({onActiveChange,onPreviewDocument,resetKey,onOpenProjectTask,requestedView}:{onActiveChange?:(view:PlmView)=>void;onPreviewDocument?:(target:DocumentPreviewTarget)=>void;resetKey?:number;requestedView?:PlmView;onOpenProjectTask?:(projectId:string,taskId:string)=>void}={}){
  const {features}=useFeatureSettings();
  useEffect(()=>{if(!features.drawings)setActive(value=>value==="drawings"?null:value);if(!features.partBom){setActive(value=>value==="bom"?null:value);}},[features.drawings,features.partBom]);
  const [tabHost,setTabHost]=useState<HTMLElement|null>(null),[canvasHost,setCanvasHost]=useState<HTMLElement|null>(null);
  const [bomExpansion,setBomExpansion]=useState<Record<string,Expansion>>({});
  const [active,setActive]=useState<PlmView>(null),[project,setProject]=useState<Project|null>(null),[tasks,setTasks]=useState<Task[]>([]);
  const [deliverables,setDeliverables]=useState<Deliverable[]>([]),[versions,setVersions]=useState<Version[]>([]),[parts,setParts]=useState<Part[]>([]),[bom,setBom]=useState<BomRow[]>([]);
  // The preview replaces the WBS portal, but this bridge stays mounted.
  const [selections,setSelections]=useState<Record<string,ColumnSelection>>({});
  const projectId=project?.id;
  const rememberFilters=useCallback((selection:ColumnSelection)=>{
    if(!projectId)return;
    setSelections(previous=>{
      if(previous[projectId]===selection)return previous;
      if(Object.values(selection).some(values=>values.length))return {...previous,[projectId]:selection};
      if(!previous[projectId])return previous;
      const next={...previous};
      delete next[projectId];
      return next;
    });
  },[projectId]);
  const [loading,setLoading]=useState(false),[error,setError]=useState("");

  useEffect(()=>{setActive(requestedView??null)},[resetKey,requestedView]);

  useEffect(()=>{onActiveChange?.(tabHost?active:null)},[active,tabHost,onActiveChange]);

  useEffect(()=>{
    const attach=()=>{
      const nav=document.querySelector<HTMLElement>(".wv2-view-tabs"),canvas=document.querySelector<HTMLElement>(".wv2-canvas");
      if(nav){setTabHost(nav.querySelector<HTMLElement>(".project-plm-tab-host"))}else setTabHost(null);
      if(canvas){let host=canvas.querySelector<HTMLElement>(".project-plm-canvas-host");if(!host){host=document.createElement("div");host.className="project-plm-canvas-host";canvas.appendChild(host)}setCanvasHost(host)}else setCanvasHost(null);
    };
    attach();const observer=new MutationObserver(attach);observer.observe(document.body,{childList:true,subtree:true});return()=>observer.disconnect();
  },[]);

  useEffect(()=>{
    const nativeClick=(event:MouseEvent)=>{const button=(event.target as HTMLElement).closest(".wv2-view-tabs > button");if(button&&!button.closest(".project-plm-tab-host")){setActive(null)}};
    document.addEventListener("click",nativeClick,true);return()=>document.removeEventListener("click",nativeClick,true);
  },[]);

  useEffect(()=>{
    const canvas=canvasHost?.parentElement;if(!canvas)return;canvas.classList.toggle("project-plm-active",Boolean(active));return()=>canvas.classList.remove("project-plm-active");
  },[active,canvasHost]);

  useEffect(()=>{
    if(!tabHost)return;
    const code=document.querySelector<HTMLElement>(".wv2-project-code")?.textContent?.trim();if(!code){setProject(null);return}
    let cancelled=false;fetch("/api/projects",{cache:"no-store"}).then(response=>response.ok?response.json():Promise.reject()).then(data=>{if(cancelled)return;setProject((data.projects||[]).find((item:Project)=>item.code===code)||null)}).catch(()=>{if(!cancelled)setProject(null)});return()=>{cancelled=true};
  },[tabHost,document.querySelector<HTMLElement>(".wv2-project-code")?.textContent]);

  useEffect(()=>{
    if(!project?.id||!active)return;let cancelled=false;setLoading(true);setError("");
    Promise.all([
      fetch(`/api/projects/${project.id}/wbs`,{cache:"no-store"}).then(r=>r.ok?r.json():Promise.reject()),
      fetch(`/api/projects/${project.id}/deliverables`,{cache:"no-store"}).then(r=>r.ok?r.json():Promise.reject()),
      active==="bom"?fetch("/api/product-data",{cache:"no-store"}).then(r=>r.ok?r.json():Promise.reject()):Promise.resolve({parts:[],bom:[]}),
    ]).then(([wbsData,docData,productData])=>{if(cancelled)return;setTasks(wbsData.tasks||[]);setDeliverables(docData.deliverables||[]);setVersions(docData.versions||[]);setParts(productData.parts||[]);setBom(productData.bom||[])}).catch(()=>{if(!cancelled)setError("프로젝트 PLM 데이터를 불러오지 못했습니다.")}).finally(()=>{if(!cancelled)setLoading(false)});return()=>{cancelled=true};
  },[project?.id,active]);

  const taskMap=useMemo(()=>new Map(tasks.map(task=>[task.id,task])),[tasks]);
  const documentRows=useMemo(()=>deliverables.filter(item=>item.documentKind!=="drawing"),[deliverables]);
  const drawingRows=useMemo(()=>deliverables.filter(item=>item.documentKind==="drawing"),[deliverables]);
  const projectBom=useMemo(()=>bom.filter(row=>String(row.note||"").includes(project?.name||"__no_project__")),[bom,project?.name]);
  const openTask=(taskId:string,panelLabel="산출물")=>{
    const task=taskMap.get(taskId);if(!task)return;
    setActive(null);
    const nav=document.querySelector<HTMLElement>(".wv2-view-tabs");findButton(nav,"목록")?.click();
    window.setTimeout(()=>{
      const rows=[...document.querySelectorAll<HTMLTableRowElement>(".wv2-table tbody tr")];const row=rows.find(item=>item.textContent?.includes(task.wbsCode));row?.click();
      window.setTimeout(()=>{const panel=document.querySelector<HTMLElement>(".wv2-panel");findButton(panel?.querySelector("nav")||null,panelLabel)?.click()},80);
    },80);
  };
  const openDrawingPreview=(item:Deliverable)=>{if(!project?.id)return;window.dispatchEvent(new CustomEvent("v2-open-document-overlay",{detail:{deliverableId:item.id,projectId:project.id,name:item.name}}))};
  if(!tabHost||!canvasHost)return null;
  return <>
    {createPortal(<><button data-project-plm-tab="deliverables" className={active==="deliverables"?"active":""} onClick={()=>setActive("deliverables")}><FileText size={18}/>산출물</button>{features.drawings&&<button data-project-plm-tab="drawings" className={active==="drawings"?"active":""} onClick={()=>setActive("drawings")}><DrawingIcon size={18}/>도면</button>}{features.partBom&&<button data-project-plm-tab="bom" className={active==="bom"?"active":""} onClick={()=>setActive("bom")}><GitBranch size={18}/>BOM</button>}</>,tabHost)}
    {active&&(active!=="drawings"||features.drawings)&&(active!=="bom"||features.partBom)&&createPortal(<section className={`project-plm-view${active==="deliverables"?" project-deliverables-view":active==="bom"?" project-bom-view":""}`}>{loading?<div className="project-plm-state">데이터를 불러오는 중…</div>:error?<div className="project-plm-state error">{error}</div>:active==="deliverables"?<DeliverableList key={projectId} project={project} initialSelection={projectId?selections[projectId]:undefined} onSelectionChange={rememberFilters} rows={documentRows} versions={versions} taskMap={taskMap} onOpen={item=>{if(project&&item.taskId)onOpenProjectTask?.(project.id,item.taskId)}} onPreview={onPreviewDocument}/>:active==="drawings"?<DrawingList rows={drawingRows} versions={versions} taskMap={taskMap} onOpen={item=>item.taskId&&openTask(item.taskId)} onPreview={openDrawingPreview}/>:projectId&&<ProjectBomTree
      parts={parts} links={projectBom} expansion={bomExpansion[projectId]??initialExpansion}
      onChange={next=>setBomExpansion(previous=>({...previous,[projectId]:next}))}
    />}</section>,canvasHost)}
  </>;
}

function DeliverableList({project,rows,versions,taskMap,onOpen,onPreview,initialSelection,onSelectionChange}:{project:Project|null;initialSelection?:ColumnSelection;onSelectionChange:(selection:ColumnSelection)=>void;rows:Deliverable[];versions:Version[];taskMap:Map<string,Task>;onOpen:(item:Deliverable)=>void;onPreview?: (target:DocumentPreviewTarget)=>void}){
  const source="문서 · 산출물";
  const selection=useAiContextSelection(source);
  const latestById=useMemo(()=>{
    const latest=new Map<string,Version>();
    for(const version of versions){
      const previous=latest.get(version.deliverableId);
      if(!previous||previous.revision<version.revision)latest.set(version.deliverableId,version);
    }
    return latest;
  },[versions]);
  const latestVersion=(item:Deliverable)=>latestById.get(item.id);
  const revisionLabel=(item:Deliverable)=>{const latest=latestVersion(item);return latest?`Rev.${String(latest.revision).padStart(2,"0")}`:item.version||((item.revisionCount||0)>0?`Rev.${String(item.revisionCount).padStart(2,"0")}`:"미등록")};
  const taskLabel=(item:Deliverable)=>{const task=item.taskId?taskMap.get(item.taskId):undefined;return task?`${task.wbsCode} ${task.name}`:"프로젝트 공통"};
  const filters=useColumnFilters(rows,[
    {key:"source",label:"구분",value:sourceLabel},
    {key:"name",label:"산출물명",value:item=>item.name},
    {key:"task",label:"WBS / Task",value:taskLabel},
    {key:"registration",label:"등록",value:item=>registered(item,versions)?"등록":"미등록"},
    {key:"status",label:"상태",value:item=>statusLabel(item.status)},
    {key:"revision",label:"Revision",value:revisionLabel},
  ],undefined,initialSelection);
  useEffect(()=>{onSelectionChange(filters.selected)},[filters.selected,onSelectionChange]);
  const registeredCount=rows.filter(item=>registered(item,versions)).length,requiredMissing=rows.filter(item=>(Number(item.required)===1||item.required===true)&&!registered(item,versions)).length;
  const contextFor=(item:Deliverable)=>{
    const latest=latestVersion(item);
    const task=item.taskId?taskMap.get(item.taskId):undefined;
    return {
      id:item.id,kind:"문서",title:item.name,
      meta:[project?.code||"프로젝트 미지정",task?.wbsCode||"프로젝트 공통",latest?`Rev.${latest.revision}`:revisionLabel(item)].join(" · "),
      fileName:latest?.fileName,revision:latest?.revision,fileAttached:Boolean(latest),
    };
  };
  const selectable=filters.rows.filter(item=>registered(item,versions));
  const selectedIds=new Set(selection.selected.filter(item=>item.kind==="문서").map(item=>item.id));
  const remaining=selectable.filter(item=>!selectedIds.has(item.id));
  const all=selectable.length>0&&!remaining.length;
  const toggleVisible=()=>{
    const visibleIds=new Set(selectable.map(item=>item.id));
    publishAiSelection(source,all
      ?selection.selected.filter(item=>item.kind!=="문서"||!item.id||!visibleIds.has(item.id))
      :[...selection.selected,...remaining.map(contextFor)]);
  };
  const selectColumn={key:"select",label:"선택",width:44,header:<V2ListSelectAll
    label="조회된 등록 산출물 전체 선택" disabled={!selectable.length} checked={all}
    mixed={!all&&remaining.length<selectable.length} onChange={toggleVisible}/>};
  const columns=[{key:"source",label:"구분",width:130},{key:"name",label:"산출물명",width:280,grow:true},{key:"task",label:"WBS / Task",width:300,grow:true},{key:"registration",label:"등록",width:100},{key:"status",label:"상태",width:100},{key:"revision",label:"Revision",width:110},{key:"preview",label:"미리보기",width:100}].map(column=>({...column,header:column.key==="preview"?column.label:filters.heading(column.key)}));
  return <div className="project-deliverables-list">
    <header className="project-deliverables-summary"><b>프로젝트 산출물</b><div><span>전체 <strong>{rows.length}</strong></span><span>등록 <strong>{registeredCount}</strong></span><span>필수 미등록 <strong className="warn">{requiredMissing}</strong></span>{filters.rows.length!==rows.length&&<span>조회 <strong>{filters.rows.length}</strong></span>}</div></header>
    <V2ListTable label="프로젝트 산출물" columns={[selectColumn,...columns]} empty={!filters.rows.length?(rows.length?"조건에 맞는 산출물이 없습니다.":"등록된 프로젝트 산출물이 없습니다."):undefined}>
      {filters.rows.map(item=><tr key={item.id} data-clickable={item.taskId?true:undefined} onClick={()=>{if(item.taskId)onOpen(item)}}>
        <td onClick={event=>event.stopPropagation()}>
          <input type="checkbox" aria-label={item.name+" AI 자료 선택"} disabled={!registered(item,versions)}
            checked={registered(item,versions)&&selectedIds.has(item.id)}
            onChange={()=>selection.toggle(contextFor(item))}/>
        </td>
        <td><span className="v2-list-cell">{sourceLabel(item)}</span></td>
        <td><button className="v2-list-name" onClick={event=>{event.stopPropagation();onOpen(item)}} disabled={!item.taskId} data-v2-tip={item.name} aria-label={item.name}><b>{item.name}</b></button></td>
        <td><span className="v2-list-cell" data-v2-tip={taskLabel(item)}>{taskLabel(item)}</span></td>
        <td>{registered(item,versions)?"등록":"미등록"}</td><td>{statusLabel(item.status)}</td><td>{revisionLabel(item)}</td>
        <td><button className="v2-list-open" disabled={!onPreview||!registered(item,versions)} onClick={event=>{event.stopPropagation();onPreview?.({deliverableId:item.id,versionId:latestVersion(item)?.id,name:item.name})}}>미리보기</button></td>
      </tr>)}
    </V2ListTable>
  </div>;
}
function DrawingList({rows,versions,taskMap,onOpen,onPreview}:{rows:Deliverable[];versions:Version[];taskMap:Map<string,Task>;onOpen:(item:Deliverable)=>void;onPreview:(item:Deliverable)=>void}){return <><header className="project-plm-summary"><div><b>프로젝트 도면</b><span>현재 프로젝트와 연결된 도면 및 연결 Task를 표시합니다.</span></div><div><strong>{rows.length}</strong><span>도면</span><strong>{rows.filter(item=>registered(item,versions)).length}</strong><span>등록</span></div></header><div className="project-plm-table drawings"><div className="head"><span>도면번호</span><span>도면명</span><span>구분</span><span>WBS / Task</span><span>Revision</span><span>상태</span><span>미리보기</span></div>{rows.map(item=>{const task=item.taskId?taskMap.get(item.taskId):undefined,done=registered(item,versions),latest=versions.find(version=>version.deliverableId===item.id);return <button key={item.id} onClick={()=>{if(item.taskId)onOpen(item)}}><span><b>{item.drawingCode||item.internalDrawingNumber||"자동부여"}</b></span><span className="name"><b>{item.name}</b><small>{item.internalDrawingNumber||""}</small></span><span>{drawingTypeLabel(item.drawingType)}</span><span>{task?<><b>{task.wbsCode}</b><small>{task.name}</small></>:"프로젝트 공통"}</span><span className="name"><b>{item.version||((item.revisionCount||0)>0?`Rev.${String(item.revisionCount).padStart(2,"0")}`:"-")}</b><small>{latest?.fileName||"등록 파일 없음"}</small></span><span>{done?statusLabel(item.status):"미등록"}</span><span className={`project-plm-preview-action ${done?"":"disabled"}`} role="button" aria-disabled={!done} tabIndex={done?0:-1} onClick={event=>{event.stopPropagation();if(done)onPreview(item)}} onKeyDown={event=>{if(done&&(event.key==="Enter"||event.key===" ")){event.preventDefault();event.stopPropagation();onPreview(item)}}}>미리보기</span></button>})}{!rows.length&&<div className="empty">프로젝트에 연결된 도면이 없습니다.</div>}</div></>}
