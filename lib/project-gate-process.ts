import type {References} from "./wbs-references";

type TemplateRow={id:string;taskType?:string;kind?:string;wbsCode?:string};
type Definition={wbs?:TemplateRow[];templateType?:string};
export type GateTemplate={id:string;name:string;version:string;definition:Definition|string};
export type GateOrigin={id:string;name:string;version?:string;total?:number;code:string;order?:number};
type Approval={taskId:string;gateCode:string;name:string;decision?:string|null;origin?:GateOrigin};

function parse<T>(value:unknown):T|undefined{
  try{return typeof value==="string"?JSON.parse(value):value as T}catch{return undefined}
}
function approvals(definition?:Definition){
  return Array.isArray(definition?.wbs)?definition.wbs.filter(row=>row?.taskType==="gate"&&row.kind!=="summary"):[];
}

// Group by the original template version. A task linked as evidence is not another approval.
export function gateOriginResolver(raw:unknown,refs:References,templates:GateTemplate[]){
  const snapshot=parse<{definition:Definition;templateName:string;version:string}>(raw);
  const base=snapshot?.definition?.templateType==="gate";
  const sources=new Map(templates.map(t=>[t.id,{...t,rows:approvals(parse<Definition>(t.definition))}]));
  return (gate:Approval):GateOrigin=>{
    const ref=refs[gate.taskId]?.find(r=>r.mode==="insert");
    const prefix=gate.name.match(/^([A-Za-z]+[-_]?\d+)(?=\s|$)/)?.[1];
    if(!ref)return {id:"base",name:base&&snapshot?.templateName||"기본 Gate",version:base?snapshot?.version:undefined,
      total:base?approvals(snapshot?.definition).length||undefined:undefined,code:prefix||gate.gateCode};
    const template=sources.get(ref.source);
    const index=template?.rows.findIndex(row=>row.id===ref.item)??-1;
    const original=template?.rows[index];
    const code=(original?.wbsCode||ref.item).replace(/-(REVIEW|R)$/i,"");
    return {id:"template:"+ref.source,name:template?.name||ref.title.split(" · ")[0]||"추가 Gate",version:template?.version,
      total:template?.rows.length||undefined,order:index<0?undefined:index,
      code:/^[A-Za-z]+[-_]?\d+$/.test(code)?code:prefix||gate.gateCode};
  };
}

export function gateProcesses<T extends Approval>(gates:T[]){
  const groups=new Map<string,{origin:GateOrigin;items:T[]}>();
  for(const gate of gates){
    const origin=gate.origin??{id:"base",name:"기본 Gate",code:gate.gateCode};
    const group=groups.get(origin.id)??{origin,items:[] as T[]};
    group.items.push(gate);
    groups.set(origin.id,group);
  }
  return [...groups.values()].sort((a,b)=>Number(b.origin.id==="base")-Number(a.origin.id==="base")).map(({origin,items})=>{
    items.sort((a,b)=>(a.origin?.order??Infinity)-(b.origin?.order??Infinity));
    const passed=items.filter(g=>g.decision==="PASS").length;
    const conditional=items.filter(g=>g.decision==="CONDITIONAL_PASS").length;
    const current=items.find(g=>g.decision!=="PASS"&&g.decision!=="CONDITIONAL_PASS");
    return {...origin,items,passed,conditional,current};
  });
}
