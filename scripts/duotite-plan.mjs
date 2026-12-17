// Fictional internal reviews only. No agency decisions or real clinical data.
export const code="DUOTITE-HIFU-DEMO";
export const name="[시연] DUOTITE 차세대 HIFU 의료기기 개발";
export const description="가상 제품개발 및 국내·미국 병행 인허가 시연입니다. PASS는 내부 검토 실적이며 실제 제품의 허가나 FDA 결정을 뜻하지 않습니다. 미국은 510(k) 적용을 가정합니다.";
export const roles={PROJECT_PM:"프로젝트 관리자",RD:"제품개발",QA:"품질·검증",RA_KR:"국내 인허가",RA_US:"미국 인허가",ME:"생산기술"};
const phases=[
  ["제품 기획","제품 사용 목적·대상 사용자 및 적용 범위 정의","Basic·Pen 핸드피스 사용자 요구사항 수집","국내·미국 출시 모델과 규제 검토 범위 설정","개발 일정·역할 및 설계 입력 확정"],
  ["기본설계","본체·핸드피스·카트리지 인터페이스 설계","4 MHz·7 MHz 모델별 설계 입력 대조","소프트웨어 제어 구조와 오류 처리 정의","초기 위험요인 및 설계 통제 항목 검토"],
  ["상세설계","본체 전장·기구 상세설계 및 BOM 정리","핸드피스 식별·호환성 요구사항 검토","위험 분석 기반 공통 안전성·성능 시험 항목 선정","설계 입력과 검증 항목 추적성 검토"],
  ["시제품 제작","시제품 부품 입고와 도면 버전 확인","본체·핸드피스 시제품 조립 및 식별","펌웨어 버전과 사용 화면 동작 점검","검증용 시제품 형상 및 시험 의뢰 구성 확정"],
  ["설계 검증","핸드피스별 출력 성능 시험 결과 검토","전기 안전성·전자파 적합성 자료 검토","사용적합성 및 소프트웨어 검증 이슈 종결","요구사항별 검증 결과와 잔여 위험 검토"],
  ["양산 이관","양산 BOM과 도면 개정본 확정","공정 검사 기준 및 작업 표준 검토","국가별 표시사항·출하 제한 조건 확인","설계 이관 기록과 생산 준비 상태 확인"]
];
const outputs={
  "4.2":["시제품 조립 결과서","P03_SAMPLE_RESULT"],"4.4":["시제품 시험 계획서","P03_TEST_PLAN"],
  "5.1":["출력 성능 시험 결과서","P03_TEST_RESULT"],"5.2":["전기 안전성 및 EMC 시험 성적서","P05_TEST_CERT"],
  "5.4":["설계 검증 결과서","P05_VALIDATION"],"6.1":["양산 BOM","P02_BOM"],
  "6.2":["양산 검사 기준서","P05_INSPECTION"],"6.4":["생산 이관서","P07_TRANSFER"]
};

export function makePlan(sources,asOf) {
  const anchor=new Date(asOf+"T00:00:00Z");
  if(anchor.toISOString().slice(0,10)!==asOf) throw Error("기준일 오류");
  while([0,6].includes(anchor.getUTCDay())) anchor.setUTCDate(anchor.getUTCDate()-1);
  function date(offset) {
    const day=new Date(anchor);
    for(let left=Math.abs(offset);left;) {
      day.setUTCDate(day.getUTCDate()+Math.sign(offset));
      if(![0,6].includes(day.getUTCDay())) left--;
    }
    return day.toISOString().slice(0,10);
  }
  const rows=[],index=new Map();
  function add(id,name,from,until,role="",predecessor="",gate=false,output=null,ref=null) {
    const parentId=id.split(".").slice(0,-1).join(".");
    const progress=until<0?100:from>0?0:Math.max(5,Math.floor(100*(1-from)/(until-from+2)));
    const row={id,name,parentId,level:parentId?2:1,kind:parentId?"task":"summary",role,predecessor,
      taskType:gate?"gate":"normal",durationDays:parentId?until-from+1:0,
      completionActor:gate?"PM":"assignee",completionCriteria:!parentId?"CHILD_COMPLETE":gate?"GATE_APPROVAL":output?"PROGRESS,REQUIRED_UPLOAD":"PROGRESS",
      deliverables:output?[{name:output[0],type:output[1],masterCode:output[1],required:true,documentKind:"document"}]:[]};
    const task={row,start:date(from),end:date(until),progress,refs:ref?[ref]:[]};
    rows.push(task);index.set(id,task);
  }
  const baseDays=[-65,-45,-25,-5,15,35,55];
  phases.forEach(([phase,...tasks],i)=>{
    const g=i+1,start=baseDays[i],end=baseDays[i+1]-1;
    add(String(g),"G"+g+" "+phase,start,end);
    tasks.forEach((title,j)=>{
      const id=g+"."+(j+1);
      add(id,title,start+j*5,Math.min(start+j*5+4,end-1),
        j===3||g===5||id==="3.3"?"QA":g===6?"ME":"RD",j?g+"."+j:i?i+".5":"",false,outputs[id]);
    });
    add(g+".5","G"+g+" "+phase+" 내부 승인",end,end,"PROJECT_PM",g+".4",true);
  });
  const base=rows.map(t=>t.row);
  // A single task may supply evidence for both countries. Approval tasks remain independent.
  for(const [key,role,days,categories] of [
    ["GATE-MFDS-DEVICE","RA_KR",[-59,-38,-9,34,68,80],["","","P05_TEST_CERT","P01_REFERENCE","P01_REFERENCE"]],
    ["GATE-FDA-510K","RA_US",[-56,-32,-6,35,49,82,94],["","","P03_TEST_RESULT","P01_REFERENCE","P01_REFERENCE","P01_REFERENCE"]]
  ]) {
    const source=sources.find(t=>t.code===key);
    const wbs=source?.definition?.wbs;
    if(source?.definition?.templateType!=="gate"||!Array.isArray(wbs))throw Error("Gate 템플릿 확인 필요 "+key);
    const kr=role==="RA_KR",prefix=kr?"식약처":"FDA",first=kr?7:12;
    let previous="";
    for(let i=0;i<days.length-1;i++) {
      const stage="G"+(i+1),group=String(first+i),start=days[i],end=days[i+1]-1;
      const [summary,a,b,review]=["","-A01","-A02","-REVIEW"].map(s=>wbs.find(t=>t.id===stage+s));
      if(summary?.kind!=="summary"||a?.parentId!==stage||b?.parentId!==stage||review?.parentId!==stage||review.taskType!=="gate"||!b.deliverables?.[0]?.name)
        throw Error("Gate 구성 확인 필요 "+key+" "+stage);
      const reference=(t,mode)=>({source:source.id,item:t.id,stage,title:source.name+" · "+t.name,mode});
      const label=prefix+" "+stage+" ";
      add(group,label+summary.name,start,end);
      const shared=i===0?"1.1":i===2?"3.3":null;
      const split=i===2?20:Math.floor((start+end)/2);
      let n=1;
      if(shared) index.get(shared).refs.push(reference(a,"link"));
      else {
        add(group+".1",prefix+" · "+a.name,start,split-1,role,previous,false,null,reference(a,"insert"));
        previous=group+".1";n++;
      }
      const id=group+"."+n;
      add(id,prefix+" · "+b.name,shared?start:split,end-1,role,previous||shared,false,
        categories[i]?[prefix+" "+b.deliverables[0].name,categories[i]]:null,reference(b,"insert"));
      previous=group+"."+(n+1);
      add(previous,label+summary.name+" 내부 승인",end,end,"PROJECT_PM",id,true,null,reference(review,"insert"));
    }
  }
  for(const task of rows) {
    if(task.row.kind==="summary"){
      const children=rows.filter(t=>t.row.parentId===task.row.id);
      task.progress=Math.floor(children.reduce((n,t)=>n+t.progress,0)/children.length);
    }
    task.status=task.progress===100?"completed":task.progress?"active":"planned";
  }
  return {base,rows,start:date(-65),end:date(93),asOf:date(0)};
}
