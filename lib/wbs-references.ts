import type {SourceRef} from "./wbs-builder";
export type References=Record<string,SourceRef[]>;
type Snapshot={wbsReferences?:References};
function snapshot(raw:unknown):Snapshot{
  const value=typeof raw==="string"?JSON.parse(raw||"{}"):raw??{};
  if(typeof value!=="object"||Array.isArray(value)||!value)throw Error("프로젝트 기준 정보를 확인해 주세요.");
  return value as Snapshot;
}
export function readReferences(raw:unknown):References{
  try{return snapshot(raw).wbsReferences??{}}catch{return {}}
}

// Remap draft IDs in the same transaction as the project WBS. Preserve the original template.
export function writeReferences(raw:unknown,tasks:Array<{clientKey:string;refs?:SourceRef[];taskType?:string}>,ids:Map<string,string>,groups:boolean[]){
  const old=readReferences(raw),next:References=Object.create(null),used=new Set<string>();
  tasks.forEach((task,i)=>{
    const id=ids.get(task.clientKey)!;
    const refs=task.refs===undefined?old[id]:task.refs;
    if(!refs?.length)return;
    if(groups[i]||!Array.isArray(refs))throw Error("Gate 연결을 해제한 후 그룹으로 변경해 주세요.");
    next[id]=refs.map(r=>{
      if(!r||![r.source,r.item,r.stage,r.title].every(v=>typeof v==="string"&&v.length&&v.length<=1024)||
          !["link","insert"].includes(r.mode))throw Error("Gate 연결 대상을 확인해 주세요.");
      const key=JSON.stringify([r.source,r.item]);
      if(used.has(key))throw Error("이미 적용한 Gate 업무입니다.");
      used.add(key);
      return {source:r.source,item:r.item,stage:r.stage,title:r.title,mode:r.mode,...(r.mode==="link"&&r.gateReview===true?{gateReview:true}:{})};
    });
  });
  if(!Object.keys(old).length&&!used.size)return null;
  return JSON.stringify({...snapshot(raw),wbsReferences:next});
}

export type Activity={parentId?:string|null;id:string;name:string;wbsCode:string;taskType:string;status:string;issues:number;missing:string[]};
export function reviewScope(refs:References,rows:Activity[],gateId:string){
  const gateRefs=refs[gateId]??[];
  const inserted=gateRefs.find(r=>r.mode==="insert");
  const stages=gateRefs.filter(r=>r.mode==="insert"||r.gateReview);
  const gate=rows.find(t=>t.id===gateId);
  if(!stages.length&&(!gate?.parentId||!Object.keys(refs).length))return;
  // A merged review keeps its own activities and includes linked stages once.
  const members=rows.filter(t=>{
    if(t.taskType==="gate"||t.id===gateId)return false;
    const activityRefs=refs[t.id]??[];
    if(!inserted&&gate?.parentId&&t.parentId===gate.parentId&&!activityRefs.some(r=>r.mode==="insert"))return true;
    return activityRefs.some(r=>stages.some(stage=>r.source===stage.source&&r.stage===stage.stage));
  });
  const missingDeliverables=[...members,...rows.filter(t=>t.id===gateId)].flatMap(t=>t.missing.map(name=>({name,wbsCode:t.wbsCode})));
  const incompleteTasks=members.filter(t=>t.status!=="completed").map(({wbsCode,name})=>({wbsCode,name}));
  return {missingDeliverables,incompleteTasks,counts:{activityCount:members.length,completedActivityCount:members.length-incompleteTasks.length,
    missingRequiredDeliverables:missingDeliverables.length,openGateIssues:members.reduce((n,t)=>n+t.issues,0)+(rows.find(t=>t.id===gateId)?.issues??0)}};
}
