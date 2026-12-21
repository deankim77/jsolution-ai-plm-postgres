"use client";
import {detectAiArtifactType} from "../ai-artifact-download";
import "./ai-conversation-label.css";

type RefItem={id?:string;title?:string;kind?:string;meta?:string;fileName?:string;revision?:number;projectId?:string;projectCode?:string;projectName?:string;wbsCode?:string;versionId?:string};
export type HistoryItem={id:string;title:string;source:string;contextType:string;contextTitle:string;contextItems:RefItem[];groupName?:string;updatedAt:number;question?:string;references?:RefItem[];answered?:boolean};
const documentRef=(r:RefItem)=>r.kind==="문서"||r.kind==="산출물";
const label=(r:RefItem)=>r.title||r.fileName||r.kind||"자료";
const info=(r:RefItem)=>[r.projectCode,r.wbsCode&&"WBS "+r.wbsCode,r.revision!=null&&"Rev."+String(r.revision).padStart(2,"0")].filter(Boolean).join(" · ")||r.meta;
const compact=(s:string)=>s.toLowerCase().replace(/\s+/g,"");
export function describe(c:HistoryItem){
  const refs=c.references??c.contextItems;
  const projects=new Map<string,string>();
  for(const r of refs){
    const fallback=documentRef(r)&&r.meta?.match(/^([A-Z0-9_-]+) · (?:\d|프로젝트 공통)/)?.[1];
    const code=r.projectCode||fallback||r.projectName;
    if(code)projects.set(code,r.projectName||code);
  }
  const context=c.contextTitle?.split(/ · (?:선택|원본 파일|문서:|산출물:)/)[0];
  if(!projects.size&&context&&!/^(통합 업무|개인 업무|프로젝트|MY AI 대화|일반 AI 대화)$/.test(context))projects.set(context,context);
  const [,name]=[...projects][0]||["",""];
  const short=name.match(/^[A-Za-z0-9_-]+(?: [A-Z0-9]{1,3}\b)?/)?.[0]||name;
  const prefix=short&&!c.title.startsWith(short)?'['+short+(projects.size>1?' 외 '+(projects.size-1)+'개':'')+'] ':'';
  const question=c.question||c.title;
  const format=c.answered?detectAiArtifactType(question)?.toUpperCase():"";
  const auto=c.question&&c.title===c.question.slice(0,42);
  const summary=auto&&refs.length&&refs.every(documentRef)&&/^(선택된?\s*)?(문서|산출물)(들)?[을를]?\s*(1|한)\s*장(의)?\s*슬라이드(로)?\s*(정리|요약)(?:해\s*줘|해\s*주세요|\s*요약부탁해)?[.!?\s]*$/.test(question);
  const title=summary?'산출물 '+refs.length+'건 슬라이드 요약':c.title;
  const subtitle=[refs.length?label(refs[0])+(refs.length>1?' 외 '+(refs.length-1)+'건':''):c.source,format,c.groupName].filter(Boolean).join(" · ");
  const full=[...projects].map(([k,v])=>k===v?v:v+" · "+k).join(" / ");
  const hint=[full,title,...refs.map(r=>[label(r),info(r)].filter(Boolean).join(" · "))].filter(Boolean).join("\n");
  const search=compact([hint,prefix,subtitle,c.title,c.source,c.contextTitle,question,...refs.flatMap(r=>[r.kind,r.meta,r.fileName])].join(" "));
  return {prefix,title,subtitle,full,refs,hint,projects,search};
}

export function matches(c:HistoryItem,q:string,project:string){
  const row=describe(c);
  return (!project||row.projects.has(project))&&q.trim().split(/\s+/).every(term=>row.search.includes(compact(term)));
}
export function ProjectFilter({items,value,onChange}:{items:HistoryItem[];value:string;onChange:(v:string)=>void}){
  const projects=new Map(items.flatMap(c=>[...describe(c).projects]));
  return <select className="ai-project-filter" aria-label="AI 대화 프로젝트" value={value} onChange={e=>onChange(e.target.value)}><option value="">전체 프로젝트</option>{[...projects].map(([code,name])=><option key={code} value={code}>{name}</option>)}</select>;
}
export function HistoryLabel({item}:{item:HistoryItem}){
  const row=describe(item);
  return <span className="ai-three-lines" data-v2-tip={row.hint}><b><strong>{row.prefix}</strong>{row.title}</b><small>{row.subtitle}</small><em>{new Date(item.updatedAt*1000).toLocaleString("ko-KR")}</em></span>;
}
export function References({item}:{item:HistoryItem}){
  const {full,refs,hint}=describe(item);
  return <details key={item.id} className="ai-ref-details"><summary data-v2-tip={hint}>{full||"일반 AI 대화"} · 참조 자료 {refs.length}건</summary>
    {refs.map((r,i)=><div key={i}>{r.versionId&&documentRef(r)?<button type="button" onClick={()=>window.dispatchEvent(new CustomEvent("jsolution-ai-reference-preview",{detail:{deliverableId:r.id,versionId:r.versionId,name:label(r)}}))}>{label(r)}</button>:label(r)} <small>{info(r)}</small></div>)}
  </details>;
}
