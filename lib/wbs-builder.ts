export type Deliverable={masterCode?:string;id?:string;name:string;type?:string;required?:boolean;status?:string;documentKind?:"document"|"drawing"};
export type Task={id:string;wbsCode:string;parentId?:string|null;parentCode?:string|null;level:number;sortOrder:number;kind:"summary"|"task";name:string;taskType:"normal"|"gate";durationDays:number;plannedStart?:string;plannedEnd?:string;predecessorCode?:string;roleCode?:string;assigneeUserId?:string;assigneeName?:string;completionActor?:string;completionCriteria?:string;progress:number;status:string;deliverables:Deliverable[];issueCount?:number;draft?:boolean;refs?:SourceRef[]};

export type SourceRef={source:string;item:string;stage:string;title:string;mode:"insert"|"link";gateReview?:boolean};

// Only the original name is editable and persisted. Keep the process in the label
// so identically named reviews from two templates can be distinguished.
export function linkedGateSuffix(task:{refs?:SourceRef[]}){
  return task.refs?.filter(r=>r.mode==="link").map(r=>" ("+r.title+")").join("")??"";
};
export type Source={id:string;name:string;gate:boolean;rows:SourceRow[]};
export type SourceRow=Partial<Task>&{id:string;name:string;role?:string;predecessor?:string;deliverable?:string;deliverableCategory?:string;deliverableRequired?:boolean;deliverableDocumentKind?:"document"|"drawing"};
export type Placement="before"|"inside"|"after"|"end";
export type Branch={id:string;level:number};
export function blockEnd(rows:Branch[],index:number){
  let end=index+1;
  while(end<rows.length&&rows[end].level>rows[index].level)end++;
  return end;
}
export function arrange(rows:Task[]):Task[]{
  const stack:Task[]=[],counts=[0,0,0,0,0],codes=new Map<string,string>();
  const result=rows.map((item,i)=>{
    const depth=item.level-1,parent=stack[depth-1];
    if(depth<0||depth>=5||(depth&&!parent))throw Error("WBS는 1~5레벨로 구성해 주세요.");
    if(depth&&parent.kind!=="summary")throw Error("하위 업무는 그룹에만 추가할 수 있습니다.");
    if(item.kind==="summary"&&!(rows[i+1]?.level>item.level))throw Error("그룹에는 업무가 하나 이상 필요합니다. 그룹 전체를 이동하거나 삭제해 주세요.");
    counts[depth]++;counts.fill(0,depth+1);
    const code=item.wbsCode&&!/^\d+(\.\d+)*$/.test(item.wbsCode)&&!item.wbsCode.startsWith("@new:")
      ?item.wbsCode:counts.slice(0,item.level).join(".");
    if(item.wbsCode)codes.set(item.wbsCode,code);
    const next={...item,sortOrder:i,parentId:parent?.id??null,parentCode:parent?.wbsCode??null,wbsCode:code};
    stack.length=depth;stack.push(next);
    return next;
  });
  return result.map(row=>({...row,predecessorCode:row.predecessorCode?codes.get(row.predecessorCode):undefined}));
}
export function place(rows:Task[],items:Task[],target:string,where:Placement){
  const at=rows.findIndex(r=>r.id===target);
  if(where!=="end"&&at<0)throw Error("삽입할 위치를 다시 선택해 주세요.");
  const i=where==="end"?rows.length:where==="before"?at:blockEnd(rows,at);
  const level=where==="end"?1:rows[at].level+Number(where==="inside");
  if(where==="inside"&&rows[at].kind!=="summary")throw Error("그룹을 선택해 주세요.");
  const shifted=items.map(t=>({...t,level:t.level+level-1}));
  return arrange([...rows.slice(0,i),...shifted,...rows.slice(i)]);
}
export function moveBlock(rows:Task[],id:string,target:string,where:Placement){
  const at=rows.findIndex(r=>r.id===id);
  if(at<0)throw Error("이동할 업무를 선택해 주세요.");
  const end=blockEnd(rows,at);
  const block=rows.slice(at,end).map(t=>({...t,level:t.level-rows[at].level+1}));
  if(block.some(t=>t.id===target))throw Error("자기 자신이나 하위 업무로 이동할 수 없습니다.");
  return place([...rows.slice(0,at),...rows.slice(end)],block,target,where);
}
export function sourceTree(source:Source){
  const stack:string[]=[];
  return source.rows.map((item,index)=>{
    const level=Math.max(1,Number(item.level)||1);
    stack.length=level-1;
    const parent=stack.at(-1);
    const summary=Number(source.rows[index+1]?.level)>level;
    const row={...item,level,summary,parent,stage:parent||"root"};
    stack.push(item.id);
    return row;
  });
}
export function applySource(rows:Task[],source:Source,checked:Set<string>,target:string,where:Placement|"link",start:string,roles:string[],forTemplate=false){
  const tree=sourceTree(source);
  const selected=tree.filter(t=>checked.has(t.id));
  if(!selected.length)throw Error("가져올 업무를 선택해 주세요.");
  const assigned=new Map<string,Task>();
  for(const t of rows)for(const ref of t.refs??[])if(ref.source===source.id)assigned.set(ref.item,t);
  const ref=(t:typeof tree[number],mode:SourceRef["mode"])=>({source:source.id,item:t.id,stage:t.stage,title:source.name+" · "+t.name,mode,...(mode==="link"&&t.taskType==="gate"?{gateReview:true}:{})});
  if(where==="link"){
    const t=selected[0],dest=rows.find(r=>r.id===target);
    if(!source.gate||selected.length!==1||t.summary||dest?.kind!=="task")
      throw Error("오른쪽 Gate 프로세스와 왼쪽 WBS에서 그룹을 제외한 업무를 한 건씩 선택해 주세요.");
    if(assigned.has(t.id))throw Error("이미 적용한 업무입니다.");
    return rows.map(r=>r===dest?{...r,refs:[...(r.refs??[]),ref(t,"link")]}:r);
  }
  const picked=selected.filter(t=>!t.summary && (!source.gate||!assigned.has(t.id)));
  if(!picked.length)throw Error("새로 삽입할 업무가 없습니다.");
  const include=new Set(picked.map(t=>t.id));
  const byId=new Map(tree.map(t=>[t.id,t]));
  for(const item of picked){
    let p=item.parent;
    while(p){if(checked.has(p))include.add(p);p=byId.get(p)?.parent}
  }
  const imported=tree.filter(t=>include.has(t.id));
  const ids=new Map(imported.map(t=>[t.id,crypto.randomUUID()]));
  const levels=new Map<string,number>();
  const byCode=new Map(tree.map(t=>[t.wbsCode||t.id,t.id]));
  const items:Task[]=imported.map(t=>{
    const level=1+(levels.get(t.parent||"")||0);
    levels.set(t.id,level);
    const gate=!t.summary&&t.taskType==="gate",role=t.roleCode||t.role||"";
    const prev=byCode.get(t.predecessorCode||t.predecessor||"");
    const outputs=t.deliverables?.length?t.deliverables:t.deliverable?[{name:t.deliverable,type:t.deliverableCategory,required:t.deliverableRequired,documentKind:t.deliverableDocumentKind}]:[];
    const id=ids.get(t.id)!;
    return {id,wbsCode:"@new:"+id,name:t.name,level,sortOrder:0,draft:true,kind:t.summary?"summary":"task",
      taskType:gate?"gate":"normal",durationDays:t.summary?0:Math.max(1,t.durationDays||1),plannedStart:t.summary?undefined:start,
      predecessorCode:prev&&ids.has(prev)?"@new:"+ids.get(prev):prev&&source.gate?assigned.get(prev)?.wbsCode:undefined,
      roleCode:forTemplate?role:roles.includes(role)?role:undefined,completionActor:gate?(t.completionActor==="PL"?"PL":"PM"):t.completionActor||"assignee",
      completionCriteria:forTemplate?(t.completionCriteria??""):t.completionCriteria||"PROGRESS",progress:0,status:"planned",
      deliverables:t.summary?[]:outputs.map(d=>({name:d.name,type:d.type,documentKind:d.documentKind,required:d.required!==false&&Number(d.required)!==0,...(forTemplate&&"masterCode" in d?{masterCode:d.masterCode}:{})})),
      refs:source.gate&&!t.summary?[ref(t,"insert")]:forTemplate&&!t.summary?t.refs??[]:[]};
  });
  return place(rows,items,target,where);
}
