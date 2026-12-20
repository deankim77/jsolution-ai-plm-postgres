export const completionLabels: Record<string,string> = {
  PROGRESS:"진척 완료", REQUIRED_UPLOAD:"필수 등록", REVIEW_COMPLETE:"검토 완료",
  REQUIRED_APPROVAL:"필수 승인", CHILD_COMPLETE:"하위 완료", GATE_APPROVAL:"Gate 승인", OWNER_CONFIRM:"담당 확인"
};

export function conditionCodes(value?:string|null) {
  return [...new Set((value || "").split(",").map(code=>code.trim()).filter(Boolean))];
}

type Task = {kind?:string; completionActor?:string; taskType?:string; completionCriteria?:string|null};
export function gateFields(task:Task) {
  const gate = task.kind !== "summary" && (task.taskType === "gate" || conditionCodes(task.completionCriteria).includes("GATE_APPROVAL"));
  return {
    taskType: gate ? "gate" as const : "normal" as const,
    completionActor: gate ? (task.completionActor === "PL" ? "PL" : "PM") : task.completionActor || "assignee"
  };
}

export function changeGate(task:Task, enabled:boolean) {
  const codes = conditionCodes(task.completionCriteria).filter(code=>code!=="GATE_APPROVAL");
  if(enabled) codes.push("GATE_APPROVAL");
  return {
    ...gateFields({taskType:enabled?"gate":"normal",completionActor:enabled?task.completionActor:"assignee"}),
    completionCriteria:codes.join(",")
  };
}
