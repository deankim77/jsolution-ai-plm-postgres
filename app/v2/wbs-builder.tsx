"use client";
import {WbsTaskIcon} from "./wbs-task-icon";
import {useEffect,useMemo,useState,type DragEvent} from "react";
import {ArrowDown,ArrowUp,Check,ChevronDown,ChevronRight,FolderPlus,GripVertical,Link2,Plus,Search,Trash2,Undo2,Unlink} from "lucide-react";
import {linkedGateSuffix,applySource,arrange,blockEnd,moveBlock,place,sourceTree,type Placement,type Source,type SourceRow,type SourceRef,type Task} from "../../lib/wbs-builder";
import {templateTypeOf} from "../../lib/template-type";
import {filterCollapsedWbs,useSharedWbsCollapse,WbsCollapseChevron} from "./wbs-collapse-state";
import "./wbs-builder.css";

type Project={id:string;name:string;startDate:string;code:string};
type Template={id:string;versionId:string;version:string;status:string;name:string;code:string;definition:{templateType?:string;wbs?:SourceRow[]}};
type Props={templateMode?:boolean;project:Project;projects:Project[];tasks:Task[];roles:string[];saving:boolean;notice:string;dirty:boolean;
 onSave:()=>void;onChange:(rows:Task[])=>void;confirm:(title:string,message:string,danger?:boolean)=>Promise<boolean>};
const mime="application/x-jsolution-wbs";
const empty:Source={id:"",name:"",gate:false,rows:[]};
const toggle=(set:Set<string>,key:string)=>{const next=new Set(set);if(!next.delete(key))next.add(key);return next};
async function read(url:string,signal:AbortSignal){
 const response=await fetch(url,{signal,cache:"no-store"});
 const data=await response.json();
 if(!response.ok)throw Error(data.error||"불러오지 못했습니다.");
 return data;
}
export function WbsBuilder({templateMode=false,project,projects,tasks,roles,saving,notice,dirty,onSave,onChange,confirm}:Props){
 const [templates,setTemplates]=useState<Template[]>([]),[kind,setKind]=useState("gate"),[choice,setChoice]=useState("");
 const [other,setOther]=useState<Source>(empty),[error,setError]=useState(""),[loading,setLoading]=useState(false);
 const [selected,select]=useState(""),[checked,check]=useState(new Set<string>()),[folded,fold]=useState(new Set<string>());
 const [query,search]=useState(""),[message,say]=useState(""),[over,mark]=useState("");
 const {collapsed,toggle:flip,collapseAll,expandAll}=useSharedWbsCollapse(tasks,templateMode);
 const current=tasks.find(t=>t.id===selected);
 const options=kind==="existing"?projects.filter(p=>p.id!==project.id):templates.filter(t=>templateTypeOf(t.definition)===kind);
 const picked=options.find(t=>t.id===choice)??options[0];
 const existing=kind==="existing"?picked?.id:undefined;
 const template=picked&&"definition" in picked?picked:undefined;
 useEffect(()=>{
   const ctrl=new AbortController();
   setError("");setLoading(true);
   if(kind==="existing"&&!existing){setLoading(false);return}
   read(existing?"/api/projects/"+existing+"/wbs":"/api/templates",ctrl.signal).then(data=>{
     if(ctrl.signal.aborted)return;
     if(existing)setOther({id:existing,name:data.project.name,gate:false,rows:data.tasks});
     else setTemplates((data.templates as Template[]).filter(t=>t.status==="active"));
   }).catch(e=>{if(!ctrl.signal.aborted)setError(e.message)}).finally(()=>{if(!ctrl.signal.aborted)setLoading(false)});
   return ()=>ctrl.abort();
 },[existing,kind]);
 const source=useMemo<Source>(()=>template?{id:template.versionId,name:template.name,gate:kind==="gate",rows:template.definition.wbs??[]}:existing&&other.id===existing?other:empty,[template,kind,existing,other]);
 const tree=useMemo(()=>sourceTree(source),[source]);
 const assigned=new Map<string,Task>();
 for(const row of tasks)for(const r of row.refs??[])if(r.source===source.id)assigned.set(r.item,row);
 const reset=(id:string)=>{setChoice(id);check(new Set());fold(new Set());search("");say("");setOther(empty)};
 const block=(i:number)=>tree.slice(i,blockEnd(tree,i)).map(t=>t.id);
 const choose=(i:number,enabled:boolean)=>{
   const next=new Set(checked);
   for(const id of block(i))if(enabled)next.add(id);else next.delete(id);
   check(next);
 };
 function update(fn:()=>Task[],msg:string){
   if(saving)return;
   try{const rows=fn();onChange(rows);say(msg);return true}catch(e){say((e as Error).message);return false}
 }
 function unlinkButton(task:Task,ref:SourceRef){
   const label=task.wbsCode+" "+task.name+" ↔ "+ref.title+" 연결 해제";
   return <button type="button" className="builder-unlink" key={ref.source+":"+ref.item} data-v2-tip={label} aria-label={label}
     onClick={e=>{
       e.stopPropagation();
       update(()=>tasks.map(row=>row.id===task.id?{...row,refs:row.refs?.filter(r=>r!==ref)}:row),"연결을 해제했습니다. 변경 저장을 눌러 반영하세요.");
     }}><Unlink size={18}/>연결 해제</button>;
 }
 async function undoInsertion(task:Task,ref:SourceRef){
   if(saving||task.kind!=="task"||ref.mode!=="insert")return;
   if(task.refs?.some(r=>r.mode==="link")){
     say("이 업무에 연결된 다른 Gate를 먼저 연결 해제해 주세요.");return;
   }
   if(task.progress>0||task.status==="completed"||task.deliverables.some(d=>d.status&&d.status!=="planned")){
     say("실적이나 산출물 이력이 있는 업무는 삽입 해제할 수 없습니다.");return;
   }
   const count=tasks.filter(t=>t.predecessorCode===task.wbsCode).length;
   const warning=count?" 후속 업무 "+count+"건의 선행 관계도 해제됩니다.":"";
   if(!await confirm("삽입 해제","‘"+task.wbsCode+" "+task.name+"’ 업무를 현재 WBS에서 삭제할까요? 원본 템플릿은 유지됩니다."+warning,true))return;
   if(update(()=>arrange(tasks.filter(t=>t.id!==task.id)),"삽입을 해제했습니다. 변경 저장을 눌러 반영하세요.")&&selected===task.id)select("");
 }
 function insert(keys:Set<string>,id:string,where:Placement|"link"){
   if(update(()=>applySource(tasks,source,keys,id,where,project.startDate,roles,templateMode),where==="link"?"기존 업무를 연결했습니다.":"선택한 업무를 삽입했습니다.")){
     check(new Set());if(where==="inside"&&collapsed.has(id))flip(id);
   }
 }
 async function replaceDraft(){
   if(!source.rows.length||loading||error)return;
   if(tasks.length&&!await confirm("표준 WBS 교체",source.name+" 전체로 편집 중인 WBS를 교체할까요? 원본과 템플릿 기본 정보는 유지됩니다.",true))return;
   if(update(()=>applySource([],source,new Set(tree.map(t=>t.id)),"","end","",roles,true),"복사했습니다. 상세 편집에서 확인 후 저장하세요.")){
     select("");setMarked(new Set());check(new Set());expandAll();
   }
 }
 const position:Placement=!current?"end":current.kind==="summary"?"inside":"after";
 function add(group:boolean){
   const make=(name:string,level:number,summary:boolean):Task=>({id:crypto.randomUUID(),draft:true,name,level,kind:summary?"summary":"task",wbsCode:"",sortOrder:0,taskType:"normal",durationDays:summary?0:1,plannedStart:summary?undefined:project.startDate,progress:0,status:"planned",deliverables:[],completionCriteria:summary?"CHILD_COMPLETE":"PROGRESS"});
   const items=group?[make("새 그룹",1,true),make("새 업무",2,false)]:[make("새 업무",1,false)];
   if(update(()=>place(tasks,items,selected,position),"추가한 이름을 더블클릭해 수정하세요.")){
     if(collapsed.has(selected))flip(selected);select(items[0].id);
   }
 }
 // Keep deletion independent of the active insertion target and reference selection.
 const [marked,setMarked]=useState(new Set<string>());
 const deleting=new Set<string>(),partial=new Set<string>();
 if(templateMode){
   for(let i=tasks.length-1;i>=0;i--){
     const t=tasks[i];
     if(t.kind==="task"){
       if(marked.has(t.id))deleting.add(t.id);
       continue;
     }
     const children=tasks.slice(i+1,blockEnd(tasks,i)).filter(child=>child.level===t.level+1);
     if(children.length&&children.every(child=>deleting.has(child.id)))deleting.add(t.id);
     else if(children.some(child=>deleting.has(child.id)||partial.has(child.id)))partial.add(t.id);
   }
 }
 function markBranch(t:Task,enabled:boolean){
   const i=tasks.indexOf(t),next=new Set(marked);
   for(const row of tasks.slice(i,blockEnd(tasks,i))){
     if(row.kind==="task")enabled?next.add(row.id):next.delete(row.id);
   }
   setMarked(next);
 }
 const allMarked=tasks.length>0&&deleting.size===tasks.length;
 async function remove(){
   if(templateMode&&deleting.size){
     const groups=tasks.filter(t=>deleting.has(t.id)&&t.kind==="summary").length;
     const warning="업무 "+(deleting.size-groups)+"개와 그룹 "+groups+"개를 템플릿 초안에서 삭제할까요? 비게 되는 그룹도 포함됩니다.";
     if(!await confirm("선택 삭제",warning,true))return;
     if(update(()=>arrange(tasks.filter(t=>!deleting.has(t.id))),deleting.size+"개 항목을 삭제했습니다.")){
       setMarked(new Set());
       if(deleting.has(selected))select("");
     }
     return;
   }
   if(!current)return;
   const i=tasks.indexOf(current),end=blockEnd(tasks,i);
   if(!await confirm("WBS 삭제",current.name+" 포함 "+(end-i)+"개 항목을 삭제할까요?",true))return;
   if(update(()=>arrange([...tasks.slice(0,i),...tasks.slice(end)]),"선택한 항목을 삭제했습니다."))select("");
 }
 function shift(dir:number){
   if(!current)return;
   const siblings=tasks.filter(t=>(t.parentId||"")===(current.parentId||""));
   const target=siblings[siblings.indexOf(current)+dir];
   if(target)update(()=>moveBlock(tasks,selected,target.id,dir<0?"before":"after"),"순서를 변경했습니다.");
 }
 function zone(e:DragEvent,t:Task){
   const box=e.currentTarget.getBoundingClientRect(),y=(e.clientY-box.top)/box.height;
   if(y<.25)return "before";
   if(y>.75)return "after";
   if(t.kind==="summary")return "inside";
   return source.gate&&e.dataTransfer.types.includes(mime+"-source")?"link":"after";
 }
 function drop(e:DragEvent,id:string,where:Placement|"link"){
   e.preventDefault();mark("");
   const move=e.dataTransfer.getData(mime);
   if(move&&where!=="link")update(()=>moveBlock(tasks,move,id,where),"위치를 변경했습니다.");
   else{
     const key=e.dataTransfer.getData(mime+"-source"),index=tree.findIndex(t=>t.id===key);
     if(index>=0)insert(checked.has(key)?checked:new Set(block(index)),id,where);
   }
 }
 const [editing,edit]=useState("");
 const needle=query.trim().toLowerCase();
 const visible=new Set<string>();
 for(let i=tree.length-1;i>=0;i--){
   const t=tree[i];
   if(needle&&(t.name+" "+(t.wbsCode||t.id)).toLowerCase().includes(needle))visible.add(t.id);
   if(visible.has(t.id)&&t.parent)visible.add(t.parent);
 }
 const hidden=new Set<string>();
 return <div className="wv2-builder" inert={saving}>
  <section aria-label="현재 WBS">
   <header><div><small>{templateMode?"TEMPLATE WBS":"CURRENT WBS"}</small><strong>{project.name}</strong></div>
    <button className="primary" onClick={onSave} disabled={saving}><Check size={18}/>{saving?"저장 중":templateMode?"상세 편집으로":"변경 저장"}</button></header>
   <div className={templateMode?"builder-tools template-actions":"builder-tools"}>
    {templateMode&&<button disabled={loading||!!error||!tree.length} onClick={replaceDraft}>오른쪽 WBS 전체 복사</button>}
    <button onClick={()=>add(false)}><Plus size={18}/>업무</button><button onClick={()=>add(true)}><FolderPlus size={18}/>그룹</button>
    <button disabled={!current} data-v2-tip="선택 업무 위로 이동" aria-label="위로" onClick={()=>shift(-1)}><ArrowUp size={18}/></button>
    <button disabled={!current} data-v2-tip="선택 업무 아래로 이동" aria-label="아래로" onClick={()=>shift(1)}><ArrowDown size={18}/></button>
    <button disabled={!current&&!deleting.size} data-v2-tip="선택 삭제" onClick={remove}><Trash2 size={18}/>{templateMode&&(deleting.size?"삭제 ("+deleting.size+")":"삭제")}</button>
    <button onClick={collapseAll}>모두 접기</button><button onClick={expandAll}>모두 펼치기</button>
    {templateMode&&<button disabled={!tasks.length} onClick={()=>setMarked(allMarked?new Set():new Set(tasks.map(t=>t.id)))}>{allMarked?"전체 해제":"전체 선택"}</button>}
   </div>
   <div className="builder-scroll">
    {filterCollapsedWbs(tasks,collapsed).map(t=><div key={t.id} className="builder-row" data-active={t.id===selected} data-drop={over.startsWith(t.id+"/")?over.split("/")[1]:""}
     style={{paddingInlineStart:8+18*(t.level-1)}} onClick={()=>select(t.id===selected?"":t.id)}
     draggable={!saving&&editing!==t.id} onDragStart={e=>{e.dataTransfer.setData(mime,t.id);e.dataTransfer.effectAllowed="move"}} onDragEnd={()=>mark("")}
     onDragOver={e=>{e.preventDefault();mark(t.id+"/"+zone(e,t))}} onDragLeave={()=>mark("")} onDrop={e=>drop(e,t.id,zone(e,t))}>
     {templateMode&&<input type="checkbox" aria-label={t.wbsCode+" "+t.name+" 삭제 선택"} checked={deleting.has(t.id)} ref={node=>{if(node)node.indeterminate=partial.has(t.id)}} onClick={e=>e.stopPropagation()} onChange={e=>markBranch(t,e.target.checked)}/>}
     <GripVertical size={18}/>
     {t.kind==="summary"?<button data-v2-tip="그룹 접기 또는 펼치기" aria-label="그룹 접기 또는 펼치기" onClick={e=>{e.stopPropagation();flip(t.id)}}><WbsCollapseChevron collapsed={collapsed.has(t.id)} size={18}/></button>:<WbsTaskIcon task={t}><span className="builder-dot"/></WbsTaskIcon>}
     <b>{t.wbsCode}</b>
     {editing===t.id?<input autoFocus aria-label="업무명" defaultValue={t.name} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing)e.currentTarget.blur();if(e.key==="Escape"){e.currentTarget.value=t.name;edit("")}}} onBlur={e=>{const name=e.target.value.trim();if(name&&name!==t.name)onChange(tasks.map(v=>v.id===t.id?{...v,name}:v));edit("")}}/>:
       <span className="builder-name" data-v2-tip={t.name+linkedGateSuffix(t)} onDoubleClick={()=>edit(t.id)}>{t.name}{linkedGateSuffix(t)}</span>}
     {t.refs?.map(r=>r.mode==="link"?unlinkButton(t,r):<button type="button" className="builder-unlink" key={r.source+":"+r.item}
       data-v2-tip={r.title+" 삽입 해제"} aria-label={t.wbsCode+" "+t.name+" 삽입 해제"}
       onClick={e=>{e.stopPropagation();void undoInsertion(t,r)}}><Undo2 size={18}/>삽입 해제</button>)}
     <small>{t.kind==="summary"?"그룹":t.taskType==="gate"?"Gate":templateMode?t.roleCode:t.assigneeName}</small>
    </div>)}
    <div className="builder-end" data-drop={over==="end"?"inside":""} onClick={()=>select("")} onDragOver={e=>{e.preventDefault();mark("end")}} onDragLeave={()=>mark("")} onDrop={e=>drop(e,"","end")}>{tasks.length?"맨 끝에 추가":"오른쪽에서 업무를 끌어오거나 새 그룹을 추가하세요."}</div>
   </div>
   <footer role="status">{notice||(templateMode?message.replace("변경 저장","상세 편집에서 저장"):message)||(current?current.name+" · "+(position==="inside"?"그룹 안에 삽입":"아래에 삽입"):"행 사이에 삽입 · 그룹에 놓으면 하위 추가")}<b>{dirty?"저장 전":tasks.length+"개 항목"}</b></footer>
  </section>
  <section aria-label="참조 WBS">
   <header><div><small>REFERENCE WBS · READ ONLY</small><strong>다른 WBS에서 가져오기</strong></div></header>
   <div className="builder-tools">
    <select aria-label="가져올 유형" value={kind} onChange={e=>{setKind(e.target.value);reset("")}}>
     <option value="gate">Gate 프로세스</option><option value="project">일반 프로젝트 템플릿</option><option value="existing">기존 프로젝트</option>
    </select>
    <select aria-label="참조 선택" value={picked?.id??""} onChange={e=>reset(e.target.value)}>
     {!picked&&<option value="">항목 없음</option>}
     {options.map(o=><option key={o.id} value={o.id}>{o.name} · {"version" in o?o.version:o.code}</option>)}
    </select>
    <label><Search size={18}/><input placeholder="업무명 · 코드 검색" value={query} onChange={e=>search(e.target.value)}/></label>
    <button onClick={()=>check(checked.size?new Set():new Set(tree.map(t=>t.id)))}>{checked.size?"선택 해제":"전체 선택"}</button>
   </div>
   <div className="builder-scroll">
    {loading||error||!tree.length?<p>{error||(loading?"불러오는 중…":"가져올 업무가 없습니다.")}</p>:tree.map((t,i)=>{
      if(needle?!visible.has(t.id):t.parent&&(hidden.has(t.parent)||folded.has(t.parent))){hidden.add(t.id);return null}
      const target=assigned.get(t.id);
      const ref=target?.refs?.find(r=>r.source===source.id&&r.item===t.id);
      return <div className="builder-row" key={t.id} style={{paddingInlineStart:10+16*(t.level-1)}} draggable={!saving}
       onDragStart={e=>{e.dataTransfer.setData(mime+"-source",t.id);e.dataTransfer.effectAllowed="copy"}} onDragEnd={()=>mark("")}>
       <input type="checkbox" aria-label={t.name} checked={checked.has(t.id)} onChange={e=>choose(i,e.target.checked)}/>
       {t.summary?<button data-v2-tip="그룹 접기 또는 펼치기" onClick={()=>fold(toggle(folded,t.id))}>{folded.has(t.id)?<ChevronRight size={18}/>:<ChevronDown size={18}/>}</button>:<WbsTaskIcon task={target&&ref?{taskType:t.taskType,refs:[ref]}:t}><span className="builder-dot"/></WbsTaskIcon>}
       <b>{t.wbsCode||t.id}</b><span className="builder-name" data-v2-tip={t.name}>{t.name}</span>
       {target&&ref&&(ref.mode==="link"?<><small data-v2-tip={target.name}>{target.wbsCode}</small>{unlinkButton(target,ref)}</>:<small>삽입 · {target.wbsCode}</small>)}
      </div>
    })}
    {needle&&!visible.size&&<p>검색 결과가 없습니다.</p>}
   </div>
   <footer><span>{checked.size}개 선택</span>
    {source.gate&&<button disabled={saving||checked.size!==1||current?.kind!=="task"} data-v2-tip="기존 업무에 통합합니다. 원래 업무의 유형과 승인 방식을 유지합니다." onClick={()=>insert(checked,selected,"link")}><Link2 size={18}/>기존 업무 연결</button>}
    <button className="primary" data-v2-tip="별도 업무로 추가합니다." disabled={saving||!checked.size} onClick={()=>insert(checked,selected,position)}><Plus size={18}/>선택 삽입</button>
   </footer>
  </section>
 </div>
}
