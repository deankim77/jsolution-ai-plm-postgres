import type {GateOrigin} from "./project-gate-process";

type Gate={origin?:GateOrigin;gateCode:string;decision?:string|null;status?:string;delayRate?:number;healthScore?:number};
type Metric={id:string;gates?:Gate[];delayedCount?:number};
const code=(gate:Gate)=>gate.origin?.code||gate.gateCode;
// Count each project once at its first Gate without a full PASS, including conditional approvals.
const pending=(gate:Gate)=>gate.decision!=="PASS";
const order=(gate:Gate)=>gate.origin?.order??Infinity;
const compare=(a:Gate,b:Gate)=>order(a)-order(b)||code(a).localeCompare(code(b),"en",{numeric:true});

export function currentApproval<T extends Gate>(gates:T[]){
  return gates.filter(pending).sort((a,b)=>Number(b.origin?.id==="base")-Number(a.origin?.id==="base")||order(a)-order(b))[0];
}
export function currentStage(gates:Gate[]){
  const next=currentApproval(gates);
  return next?code(next):gates.length?"COMPLETE":"";
}

export function processStages<T extends Gate>(gate:T){
  return [gate,...(gate.origin?.linked??[]).map(origin=>({...gate,origin}))];
}

export function portfolioProcesses(metrics:Metric[]){
  const groups=new Map<string,{name:string;version?:string;projects:Map<string,Gate[]>}>();
  const delayed=new Set(metrics.filter(m=>Number(m.delayedCount)>0).map(m=>m.id));
  for(const metric of metrics)for(const gate of (metric.gates??[]).flatMap(processStages)){
    const {id,name,version}=gate.origin??{id:"base",name:"기본 Gate"};
    const group=groups.get(id)??{name,version,projects:new Map<string,Gate[]>()};
    const list=group.projects.get(metric.id)??[];
    list.push(gate);
    group.projects.set(metric.id,list);
    groups.set(id,group);
  }
  return [...groups].map(([id,{name,version,projects}])=>{
    const all=[...projects.values()].flat();
    const current=new Map([...projects].map(([key,gates])=>[key,currentStage(gates)]));
    const codes=[...new Set([...all].sort(compare).map(code))];
    const stages=codes.map(gateCode=>{
      const passed=new Map<string,Gate>();
      for(const [key,list] of projects){
        const matches=list.filter(g=>code(g)===gateCode);
        if(matches.length&&matches.every(g=>g.decision==="PASS"))
          passed.set(key,matches.reduce((a,b)=>Number(a.delayRate)>Number(b.delayRate)?a:b));
      }
      const values=[...passed.values()],count=values.length;
      const delayedCount=values.filter(g=>Number(g.delayRate)>0).length;
      return {gateCode,count,projectCount:count,projectIds:[...passed.keys()],normalCount:count-delayedCount,delayedCount,
        healthScore:count?Math.round(values.reduce((n,g)=>n+Number(g.healthScore??100),0)/count):0};
    });
    const distribution=[...codes,"COMPLETE"].map(gateCode=>({gateCode,count:[...current.values()].filter(c=>c===gateCode).length}));
    return {id,name,version,current,codes,stages,distribution,total:all.length,passed:all.filter(g=>g.decision==="PASS").length,
      conditional:all.filter(g=>g.decision==="CONDITIONAL_PASS").length,
      waiting:all.filter(g=>(g.decision||g.status)?.toUpperCase()==="REVIEW").length,
      delayed:[...projects.keys()].filter(key=>delayed.has(key)).length};
  }).sort((a,b)=>Number(b.id==="base")-Number(a.id==="base")||a.name.localeCompare(b.name,"ko")||a.id.localeCompare(b.id));
}
