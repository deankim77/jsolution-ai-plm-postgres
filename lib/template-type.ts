export const templateLabels = {project:"일반 프로젝트", gate:"Gate 프로세스"} as const;
export type TemplateType = keyof typeof templateLabels;

export function templateTypeOf(definition?: {templateType?:unknown} | null): TemplateType {
  return definition?.templateType === "gate" ? "gate" : "project";
}

type Row = {kind?:string; taskType?:string};
export const isGateRow = (row:Row) => row.kind !== "summary" && row.taskType === "gate";

export function templateTypeError(definition:{templateType?:unknown; wbs?:Row[]}) {
  const type=definition.templateType;
  if(type!==undefined && type!=="project" && type!=="gate") return "템플릿 유형을 확인해 주세요.";
  if(type==="gate" && !definition.wbs?.some(isGateRow)) return "Gate 프로세스에는 완료 조건이 ‘Gate 승인’인 업무가 하나 이상 필요합니다.";
  return "";
}
