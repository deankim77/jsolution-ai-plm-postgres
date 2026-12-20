"use client";
import {completionLabels, conditionCodes, changeGate} from "../../lib/completion-criteria";

type MasterCode={groupCode:string;enabled?:boolean|number;code:string;label:string};
export function conditionOptions(codes:MasterCode[] = []) {
  const labels = new Map(Object.entries(completionLabels));
  for(const item of codes) {
    if(item.groupCode==="COMPLETION_CONDITION" && item.enabled && item.code)
      labels.set(item.code,item.label || item.code);
  }
  return labels;
}

type Props = {
  options:ReturnType<typeof conditionOptions>;
  task:{completionCriteria?:string|null;completionActor?:string;taskType?:string};
  fallback?:string;
  change:(patch:{completionCriteria:string;taskType?:"gate"|"normal";completionActor?:string})=>void;
};
export function CompletionConditions({options,task,fallback="",change}:Props) {
  const selected = conditionCodes(task.completionCriteria || fallback);
  const labels = new Map(options);
  for(const code of selected) if(!labels.has(code)) labels.set(code,code);
  function toggle(code:string, checked:boolean) {
    if(code==="GATE_APPROVAL") {
      change(changeGate({...task,completionCriteria:selected.join(",")},checked));
      return;
    }
    const next = checked ? [...selected,code] : selected.filter(value=>value!==code);
    change({completionCriteria:next.join(",")});
  }
  return <fieldset><legend>완료 조건</legend>
    <div className="plan-criteria">{Array.from(labels,([code,label])=>
      <label key={code} data-v2-tip={code==="REVIEW_COMPLETE"?"산출물 검토 완료":undefined}>
        <input type="checkbox" checked={selected.includes(code)} onChange={e=>toggle(code,e.target.checked)}/>{label}
      </label>)}</div>
    {!selected.length && <small>선택 안 함 · 프로젝트 생성 시 기본 완료 조건 적용</small>}
  </fieldset>;
}
