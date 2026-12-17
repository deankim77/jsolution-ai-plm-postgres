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
          !["link","insert"].includes(r.mode)||(r.mode==="link"&&task.taskType==="gate"))throw Error("Gate 연결 대상을 확인해 주세요.");
      const key=JSON.stringify([r.source,r.item]);
      if(used.has(key))throw Error("이미 적용한 Gate 업무입니다.");
      used.add(key);
      return {source:r.source,item:r.item,stage:r.stage,title:r.title,mode:r.mode};
    });
  });
  if(!Object.keys(old).length&&!used.size)return null;
  return JSON.stringify({...snapshot(raw),wbsReferences:next});
}

export type Activity={parentId?:string|null;id:string;name:string;wbsCode:string;taskType:string;status:string;issues:number;missing:string[]};
export function reviewScope(refs:References,rows:Activity[],gateId:string){
  const key=refs[gateId]?.find(r=>r.mode==="insert");
  const gate=rows.find(t=>t.id===gateId);
  if(!key&&(!gate?.parentId||!Object.keys(refs).length))return;
  const members=rows.filter(t=>t.taskType!=="gate"&&(key
    ?refs[t.id]?.some(r=>r.source===key.source&&r.stage===key.stage)
    :t.parentId===gate?.parentId&&!refs[t.id]?.some(r=>r.mode==="insert")));
  const missingDeliverables=[...members,...rows.filter(t=>t.id===gateId)].flatMap(t=>t.missing.map(name=>({name,wbsCode:t.wbsCode})));
  const incompleteTasks=members.filter(t=>t.status!=="completed").map(({wbsCode,name})=>({wbsCode,name}));
  return {missingDeliverables,incompleteTasks,counts:{activityCount:members.length,completedActivityCount:members.length-incompleteTasks.length,
    missingRequiredDeliverables:missingDeliverables.length,openGateIssues:members.reduce((n,t)=>n+t.issues,0)+(rows.find(t=>t.id===gateId)?.issues??0)}};
}
