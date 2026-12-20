"use client";
import {SplitPlan,Predecessor} from "./split-plan";
import {arrange,blockEnd,moveBlock,type Task as FullTask,linkedGateSuffix} from "../../lib/wbs-builder";
import {WbsTaskIcon,type GateIconTask} from "./wbs-task-icon";

/* eslint-disable @typescript-eslint/no-explicit-any */

import {useEffect,useRef,useState,type KeyboardEvent} from "react";
import {ArrowDown,ArrowUp,Check,Copy,FilePlus2,IndentDecrease,IndentIncrease,Plus,Save,Trash2,Workflow,X} from "lucide-react";
import {filterCollapsedWbs,useSharedWbsCollapse,WbsCollapseChevron,WbsHierarchyControls} from "./wbs-collapse-state";

type Deliverable={id?:string;name:string;type?:string;required?:boolean;status?:string;documentKind?:"document"|"drawing"};
type Task=GateIconTask&{id:string;wbsCode:string;level:number;kind:"summary"|"task";name:string;taskType:"normal"|"gate";durationDays:number;plannedStart?:string;plannedEnd?:string;predecessorCode?:string;roleCode?:string;assigneeUserId?:string;completionActor?:string;completionCriteria?:string;deliverables:Deliverable[]};
type Role={code:string;name:string};type Member={userId:string;name:string;projectRole:string};
type Props={projectName:string;allRows:FullTask[];replaceRows:(rows:FullTask[],restore?:boolean)=>void;tasks:Task[];roles:Role[];members:Member[];patchTask:(id:string,patch:Partial<Task>)=>void;onAdd:(preset?:Partial<Task>)=>void;onAddRelated:(id:string,child:boolean)=>void;onMove:(id:string,direction:-1|1)=>void;onIndent:(id:string,delta:-1|1)=>void;onDuplicate:(ids:string[],includeChildren:boolean)=>void;onRemove:(id:string)=>void;onSave:()=>void;saving:boolean;notice:string};
const FALLBACK_CONDITIONS=[{code:"PROGRESS",label:"진행률 100%"},{code:"REQUIRED_UPLOAD",label:"필수 산출물 등록"},{code:"CHILD_COMPLETE",label:"하위 Task 전체 완료"},{code:"REVIEW_COMPLETE",label:"산출물 검토 완료"},{code:"REQUIRED_APPROVAL",label:"산출물 승인 완료"},{code:"OWNER_CONFIRM",label:"담당자 완료 처리"}];
const defaultCriteria=(item:Pick<Task,"kind"|"deliverables">)=>item.kind==="summary"?"CHILD_COMPLETE":item.deliverables.some(output=>output.required!==false)?"PROGRESS,REQUIRED_UPLOAD":"PROGRESS";

export function AdvancedWbsEditor({projectName,allRows,replaceRows,tasks,roles,members,patchTask,onAdd,onAddRelated,onMove,onIndent,onDuplicate,onRemove,onSave,saving,notice}:Props){
  const [categories,setCategories]=useState<Array<{code:string;label:string}>>([]);const [conditions,setConditions]=useState(FALLBACK_CONDITIONS);const [selectedIds,setSelectedIds]=useState<Set<string>>(new Set());const nameRefs=useRef<Array<HTMLInputElement|null>>([]);const durationRefs=useRef<Array<HTMLInputElement|null>>([]);const pendingDurationFocus=useRef(false);const pendingNameFocus=useRef(false);
  const {collapsed,toggle,collapseAll,expandAll}=useSharedWbsCollapse(tasks);const displayRows=filterCollapsedWbs(tasks,collapsed);
  useEffect(()=>{fetch("/api/deliverable-standards",{cache:"no-store"}).then(r=>r.json()).then(data=>setCategories(data.standards??[])).catch(()=>setCategories([]))},[]);
  useEffect(()=>{fetch("/api/system/master-data",{cache:"no-store"}).then(response=>response.json()).then(data=>{const codes=data.codes??[];const next=codes.filter((item:any)=>item.groupCode==="COMPLETION_CONDITION"&&Boolean(item.enabled)).map((item:any)=>({code:String(item.code),label:String(item.label)}));if(next.length)setConditions(next)}).catch(()=>setConditions(FALLBACK_CONDITIONS))},[]);
  useEffect(()=>{if(!pendingDurationFocus.current)return;const index=tasks.findLastIndex(item=>item.kind==="task");if(index<0)return;pendingDurationFocus.current=false;requestAnimationFrame(()=>durationRefs.current[index]?.focus())},[tasks.length]);
  useEffect(()=>{if(!pendingNameFocus.current)return;pendingNameFocus.current=false;requestAnimationFrame(()=>{const index=tasks.length-1;nameRefs.current[index]?.focus();nameRefs.current[index]?.select()})},[tasks.length]);
  const onNameKey=(event:KeyboardEvent<HTMLInputElement>,index:number)=>{if(event.nativeEvent.isComposing)return;const direction=event.key==="ArrowUp"?-1:event.key==="Enter"||event.key==="ArrowDown"?1:0;if(!direction)return;event.preventDefault();const target=index+direction;if(target>=0&&target<tasks.length){nameRefs.current[target]?.focus();nameRefs.current[target]?.select();return}if(event.key==="Enter"&&direction>0){pendingNameFocus.current=true;onAdd({level:tasks[index].level,kind:"task",taskType:"normal",durationDays:1,plannedStart:tasks[index].plannedStart,plannedEnd:tasks[index].plannedStart,completionCriteria:"PROGRESS"})}};
  const onDurationKey=(event:KeyboardEvent<HTMLInputElement>,index:number)=>{const direction=event.key==="ArrowUp"?-1:event.key==="Enter"||event.key==="ArrowDown"?1:0;if(!direction)return;event.preventDefault();for(let row=index+direction;row>=0&&row<tasks.length;row+=direction){if(tasks[row].kind==="task"){durationRefs.current[row]?.focus();durationRefs.current[row]?.select();return}}if(event.key==="Enter"&&direction>0){pendingDurationFocus.current=true;onAdd({level:tasks[index].level,kind:"task",taskType:"normal",durationDays:1,plannedStart:tasks[index].plannedStart,plannedEnd:tasks[index].plannedStart})}};
  const selectedCriteria=(item:Task)=>{const allowed=new Set(conditions.map(option=>option.code)),parsed=(item.completionCriteria||"").split(",").map(value=>value.trim()).filter(value=>allowed.has(value));return parsed.length?parsed:defaultCriteria(item).split(",")};
  const toggleCriteria=(item:Task,code:string)=>{const current=selectedCriteria(item),next=current.includes(code)?current.filter(value=>value!==code):[...current,code];patchTask(item.id,{completionCriteria:(next.length?next:defaultCriteria(item).split(",")).join(",")})};
  const toggleSelected=(id:string)=>setSelectedIds(current=>{const next=new Set(current);if(next.has(id))next.delete(id);else next.add(id);return next});
  const allSelected=tasks.length>0&&tasks.every(item=>selectedIds.has(item.id));
  const chosen=allRows.filter(t=>selectedIds.has(t.id)&&tasks.some(r=>r.id===t.id)&&t.kind==="task");
  function removeSelected(){
    const ids=new Set<string>();
    allRows.forEach((r,i)=>{
      if(selectedIds.has(r.id))allRows.slice(i,blockEnd(allRows,i)).forEach(t=>ids.add(t.id));
    });
    if(!ids.size)return;
    try{
      const next=arrange(allRows.filter(t=>!ids.has(t.id)));
      if(!next.length){window.alert("프로젝트에 업무를 하나 이상 남겨 주세요.");return}
      if(!window.confirm("하위 항목을 포함해 "+ids.size+"개를 삭제할까요?"))return;
      replaceRows(next);setSelectedIds(new Set());
    }catch(error){window.alert((error as Error).message)}
  }
  const bulk=(patch:Partial<Task>)=>chosen.forEach(t=>patchTask(t.id,patch));
  return <><WbsHierarchyControls collapseAll={collapseAll} expandAll={expandAll}/>
  <SplitPlan title={projectName+" · WBS 계획 편집"} data={allRows} restore={rows=>replaceRows(rows,true)} saving={saving} notice={notice}
    onDropRow={(from,to,where)=>replaceRows(moveBlock(allRows,from,to,where))}
    save={<button onClick={onSave} disabled={saving}><Save size={18}/>{saving?"저장 중…":"변경 저장"}</button>}
    tools={<><button onClick={()=>onAdd()}><Plus size={18}/>최상위 업무 추가</button>
      <button onClick={collapseAll}>모두 접기</button><button onClick={expandAll}>모두 펼치기</button>{selectedIds.size>0&&<div className="wv2-wbs-bulk"><b>{selectedIds.size}개 선택</b><button onClick={()=>onDuplicate([...selectedIds],false)}><Copy size={18}/>선택 복제</button><button onClick={()=>onDuplicate([...selectedIds],true)}><Workflow size={18}/>하위 포함</button><button onClick={removeSelected}>선택 삭제</button><button onClick={()=>setSelectedIds(new Set())}>선택 해제</button></div>}</>}
    columns={["","WBS","업무명","계획 시작","소요일","계획 종료","Role","담당자","산출물"]}
    extra={<input type="checkbox" aria-label="전체 Task 선택" checked={allSelected} onChange={()=>setSelectedIds(allSelected?new Set():new Set(tasks.map(item=>item.id)))}/>}
    rows={displayRows.map(item=>{
      const index=tasks.indexOf(item),isSummary=Boolean(item.kind==="summary");
      const prior=allRows.slice(0,allRows.findIndex(t=>t.id===item.id)).filter(t=>t.kind==="task");
      return {id:item.id,group:item.kind==="summary",actions:<div className="actions"><button data-v2-tip="선택 업무 위로 이동" aria-label="위로" onClick={()=>onMove(item.id,-1)}><ArrowUp size={18}/></button><button data-v2-tip="선택 업무 아래로 이동" aria-label="아래로" onClick={()=>onMove(item.id,1)}><ArrowDown size={18}/></button><button data-v2-tip="내어쓰기" aria-label="내어쓰기" onClick={()=>onIndent(item.id,-1)}><IndentDecrease size={18}/></button><button data-v2-tip="들여쓰기" aria-label="들여쓰기" onClick={()=>onIndent(item.id,1)}><IndentIncrease size={18}/></button><button data-v2-tip="같은 레벨 추가" aria-label="같은 레벨 추가" onClick={()=>onAddRelated(item.id,false)}><Plus size={18}/></button><button data-v2-tip="하위 업무 추가" aria-label="하위 업무 추가" onClick={()=>onAddRelated(item.id,true)}><Workflow size={18}/></button><button data-v2-tip="선택 업무 복제" aria-label="복제" onClick={()=>onDuplicate([item.id],item.kind==="summary")}><Copy size={18}/></button><button className="danger" data-v2-tip="선택 업무 삭제" aria-label="삭제" onClick={()=>onRemove(item.id)}><Trash2 size={18}/></button></div>,cells:<>
        <td><input type="checkbox" aria-label={`${item.name} 선택`} checked={selectedIds.has(item.id)} onChange={()=>toggleSelected(item.id)}/></td><td style={{paddingLeft:8+(item.level-1)*14}}><span className="wv2-wbs-code">{item.kind==="summary"?<button type="button" data-v2-tip={collapsed.has(item.id)?"펼치기":"접기"} aria-label={collapsed.has(item.id)?"펼치기":"접기"} onClick={()=>toggle(item.id)} className="wv2-wbs-collapse-control"><WbsCollapseChevron collapsed={collapsed.has(item.id)} size={18}/></button>:<WbsTaskIcon task={item}><span className="wv2-wbs-collapse-spacer" aria-hidden="true"/></WbsTaskIcon>}<span className="wv2-wbs-code-value" data-v2-tip={item.wbsCode}>{item.wbsCode}</span></span></td>
        <td><input ref={element=>{nameRefs.current[index]=element}} data-v2-tip={item.name+linkedGateSuffix(item)} aria-label={item.name+linkedGateSuffix(item)} value={item.name} onKeyDown={event=>onNameKey(event,index)} onChange={event=>patchTask(item.id,{name:event.target.value})}/></td><td><input type="date" value={item.plannedStart||""} disabled={item.kind==="summary"||Boolean(item.predecessorCode)} onChange={event=>patchTask(item.id,{plannedStart:event.target.value})}/></td><td><input ref={element=>{durationRefs.current[index]=element}} type="number" min="1" value={item.durationDays} disabled={item.kind==="summary"} onKeyDown={event=>onDurationKey(event,index)} onChange={event=>patchTask(item.id,{durationDays:Math.max(1,Number(event.target.value)||1)})}/></td><td><input type="date" value={item.plannedEnd||""} disabled={item.kind==="summary"} onChange={event=>patchTask(item.id,{plannedEnd:event.target.value})}/></td><td>{item.roleCode||"—"}</td><td>{members.find(m=>m.userId===item.assigneeUserId)?.name||"—"}</td><td>{item.kind==="task"?item.deliverables.length:"—"}</td>
      </>,details:()=><>
        {chosen.length>1&&<fieldset><legend>선택 업무 {chosen.length}개 일괄 편집</legend>
        <label>Role<select value="" onChange={e=>bulk({roleCode:e.target.value})}><option value="" disabled>일괄 지정</option>{roles.map(r=><option key={r.code} value={r.code}>{r.name}</option>)}</select></label>
        <label>담당자<select value="" onChange={e=>bulk({assigneeUserId:e.target.value})}><option value="" disabled>일괄 지정</option>{members.map(m=><option key={m.userId} value={m.userId}>{m.name}</option>)}</select></label>
        <button onClick={()=>chosen.slice(1).forEach((t,i)=>patchTask(t.id,{predecessorCode:chosen[i].wbsCode}))}>WBS 순서대로 연결</button></fieldset>}
        <strong>{item.wbsCode} · {item.level}레벨 · {item.kind==="summary"?"그룹":"업무 상세"}</strong>
        <label>업무명<input value={item.name} onChange={e=>patchTask(item.id,{name:e.target.value})}/></label>
        {isSummary?<p>하위 전체 완료 · {item.plannedStart} ~ {item.plannedEnd}</p>:<>
        <div className="plan-pair">
          <label>Task Type{item.kind==="summary"?<span>그룹</span>:<select value={item.taskType} onChange={event=>{const taskType=event.target.value as Task["taskType"];patchTask(item.id,{taskType,completionActor:taskType==="gate"&&!["PL","PM"].includes(item.completionActor||"")?"PL":item.completionActor||"assignee",completionCriteria:defaultCriteria(item)})}}><option value="normal">일반 Task</option><option value="gate">Gate</option></select>}</label>
          <label>소요일<input type="number" min="1" value={item.durationDays} disabled={item.kind==="summary"} onChange={event=>patchTask(item.id,{durationDays:Math.max(1,Number(event.target.value)||1)})}/></label>
        </div>
        <div className="plan-pair"><label>계획 시작<input type="date" value={item.plannedStart||""} disabled={item.kind==="summary"||Boolean(item.predecessorCode)} onChange={event=>patchTask(item.id,{plannedStart:event.target.value})}/></label><label>계획 종료<input type="date" value={item.plannedEnd||""} disabled={item.kind==="summary"} onChange={event=>patchTask(item.id,{plannedEnd:event.target.value})}/></label></div>
        <b>선행 Task</b><Predecessor options={prior.map(t=>({code:t.wbsCode,name:t.name}))} value={item.predecessorCode} change={code=>patchTask(item.id,{predecessorCode:code||undefined})}/>
        <div className="plan-pair">
          <label>Role{item.kind==="summary"?"—":<select value={item.roleCode||""} onChange={event=>patchTask(item.id,{roleCode:event.target.value||undefined})}><option value="">Role 미지정</option>{roles.map(role=><option key={role.code} value={role.code}>{role.name}</option>)}</select>}</label>
          <label>담당자{item.kind==="summary"?"—":<select value={item.assigneeUserId||""} onChange={event=>patchTask(item.id,{assigneeUserId:event.target.value||undefined})}><option value="">담당자 미배정</option>{members.map(member=><option key={member.userId} value={member.userId}>{member.name} · {member.projectRole}</option>)}</select>}</label>
          <label>완료 승인{item.kind==="summary"?<span>—</span>:<select value={item.completionActor||"assignee"} onChange={event=>patchTask(item.id,{completionActor:event.target.value})}>{item.taskType!=="gate"&&<option value="assignee">담당자</option>}<option value="PL">PL</option><option value="PM">PM</option></select>}</label>
        </div>
        <fieldset><legend>완료 조건</legend><div className="plan-criteria">{conditions.map(option=><label key={option.code}><input type="checkbox" checked={selectedCriteria(item).includes(option.code)} onChange={()=>toggleCriteria(item,option.code)}/>{option.label}</label>)}</div></fieldset>
        <PlanOutputs task={item} patchTask={patchTask} categories={categories}/>
        </>}
      </>};
    })}/></>
}
function PlanOutputs({task,patchTask,categories}:{task:Task;patchTask:Props["patchTask"];categories:{code:string;label:string}[]}){
  const [draft,setDraft]=useState<Deliverable>({name:"",type:"",required:true,documentKind:"document"});
  const addDeliverable=()=>{if(!task||task.kind==="summary"||!draft.name.trim()||!draft.type)return;const deliverables=[...task.deliverables,{...draft,name:draft.name.trim(),type:draft.type}];patchTask(task.id,{deliverables,completionCriteria:task.completionCriteria&&task.completionCriteria!=="PROGRESS"?task.completionCriteria:defaultCriteria({...task,deliverables})});setDraft({name:"",type:draft.type,required:true,documentKind:"document"})};
  const removeDeliverable=(index:number)=>{if(!task)return;const deliverables=task.deliverables.filter((_,row)=>row!==index),usesDefault=["","PROGRESS","PROGRESS,REQUIRED_UPLOAD"].includes(task.completionCriteria||"");patchTask(task.id,{deliverables,completionCriteria:usesDefault?defaultCriteria({...task,deliverables}):task.completionCriteria})};
  return <fieldset><legend>계획 산출물 · {task.deliverables.length}개</legend>{task.deliverables.map((output,index)=><article key={output.id||`${output.name}-${index}`}><span><b>{output.name}</b><small>{categories.find(category=>category.code===output.type)?.label||output.type||"일반문서"} · {output.documentKind==="drawing"?"도면":"일반 산출물"} · {output.required===false?"선택":"필수"}</small></span><button onClick={()=>removeDeliverable(index)}><Trash2 size={18}/></button></article>)}{!task.deliverables.length&&<p className="empty">지정된 계획 산출물이 없습니다.</p>}<label><span>산출물명</span><input value={draft.name} onChange={event=>setDraft(current=>({...current,name:event.target.value}))} placeholder="예: 요구사항 분석서"/></label><div className="two"><label><span>산출물 카테고리</span><select value={draft.type||""} onChange={event=>setDraft(current=>({...current,type:event.target.value}))}><option value="">표준 산출물 선택</option>{categories.map(category=><option key={category.code} value={category.code}>{category.label}</option>)}</select></label><label><span>등록 형식</span><select value={draft.documentKind||"document"} onChange={event=>setDraft(current=>({...current,documentKind:event.target.value==="drawing"?"drawing":"document"}))}><option value="document">일반 산출물</option><option value="drawing">도면</option></select></label></div><label className="required"><input type="checkbox" checked={draft.required!==false} onChange={event=>setDraft(current=>({...current,required:event.target.checked}))}/>필수 산출물</label><button className="primary" disabled={!draft.name.trim()||!draft.type} onClick={addDeliverable}><Plus size={18}/>산출물 지정</button></fieldset>
}
