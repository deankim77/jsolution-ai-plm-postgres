import {Diamond,DiamondPlus,Link2} from "lucide-react";
import type {ReactNode} from "react";
import type {SourceRef} from "../../lib/wbs-builder";
import "./wbs-task-icon.css";

export type GateIconTask={taskType?:string;refs?:SourceRef[]};

export function gateTaskKind(task:GateIconTask){
  const linked=task.refs?.some(ref=>ref.mode==="link");
  const inserted=task.refs?.some(ref=>ref.mode==="insert");
  return linked?"linked":inserted?"inserted":task.taskType==="gate"?"gate":null;
}

export function WbsTaskIcon({task,children}:{task:GateIconTask;children?:ReactNode}){
  const type=gateTaskKind(task);
  if(!type)return <>{children}</>;
  const Icon=type==="linked"?Link2:type==="inserted"?DiamondPlus:Diamond;
  const labels=task.refs?.map(ref=>(ref.mode==="link"?"Gate 연결":"Gate 프로세스에서 삽입")+" · "+ref.title);
  const title=labels?.join("\n")||"Gate 승인 업무";
  return <Icon className={"wv2-task-icon is-"+type} size={18} role="img" aria-label={title}>
    <title>{title}</title>
  </Icon>;
}
