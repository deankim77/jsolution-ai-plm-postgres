// Fictional development records for the J SOLUTION demo tenant.
export const code = "SYLFIRM-X-MFDS-DEMO";
export const name = "SYLFIRM X 마이크로니들 RF 의료기기 개발";
export const description = "비올메디컬 시연용 가상 프로젝트입니다. 식약처 인허가 준비 과정을 보여주며 Gate 통과는 사내 검토 완료만 의미합니다. 부품, 비용 및 문서는 가상 자료입니다.";
export const roles = {
  PROJECT_PM:"프로젝트 관리자", RA_KR:"국내 인허가", QA:"품질·검증",
  RD:"전자·시스템 개발", ME:"기구·시제품 개발", SW:"소프트웨어 개발"
};

// Workday offsets from the demo date. Each stage ends with its sole review.
const stages = [
  [
    ["RA_KR",-55,-51,"A01","사용 목적과 PW·CW 작동 방식 정리","제품 요구사항 정의서","P01_REQUIRE_ANALYSIS"],
    ["RD",-50,-46,"","콘솔·핸드피스·팁의 제품 구성 확정","제품 구성 명세서","P02_SPEC"],
    ["RA_KR",-45,-41,"A02","","국내 품목 검토서","P01_REFERENCE"],
    ["PROJECT_PM",-40,-40,"REVIEW"]
  ],
  [
    ["ME",-39,-35,"A01","원재료와 제품 구조 정리 및 설계 BOM 확정","시제품 설계 BOM","P02_BOM"],
    ["SW",-34,-30,"","모드 선택과 팁 인식 화면 흐름 설계","화면 인터페이스 명세서","P02_SPEC"],
    ["QA",-29,-25,"","팁 식별 및 연결 오류 위험 검토","설계 위험 검토서","P05_FMEA"],
    ["RD",-24,-20,"","설계 입력과 검증 항목 연결","요구사항 추적표","P01_REQUIRE_TRACE"],
    ["RA_KR",-19,-15,"A02","","국내 기술문서 초안","P02_SPEC"],
    ["PROJECT_PM",-14,-14,"REVIEW"]
  ],
  [
    ["ME",-13,-10,"","시제품 조립 및 시료 식별표 대조","시제품 조립 기록서","P03_SAMPLE_RESULT"],
    ["QA",-9,-6,"A01","","시제품 검증 계획서","P03_TEST_PLAN"],
    ["SW",-5,3,"","PW·CW 모드 표시와 이벤트 로그 대조","모드 표시 검증 결과서","P03_TEST_RESULT",70,"두 모드 화면 10건 중 7건 대조 완료. 재연결 로그 3건 확인 중"],
    ["RD",-5,5,"","핸드피스 연결 상태와 팁 인식 기록 검토","팁 식별 검증 결과서","P05_VALIDATION",45,"시료 SX-B01의 식별 기록 확인 완료. SX-B02의 라벨 개정 확인 중"],
    ["RA_KR",-5,8,"A02","","시험자료 목록","P05_TEST_CERT",30,"본체 모델과 시험 접수표 대조 완료. 핸드피스 및 팁 자료 회신 대기"],
    ["PROJECT_PM",9,9,"REVIEW"]
  ],
  [
    ["RA_KR",10,14,"A01","","신청 자료 목록","P01_REFERENCE"],
    ["QA",15,20,"","보완 후보별 근거 자료 재확인"],
    ["RA_KR",21,26,"A02","","신청 및 보완 이력","P01_REFERENCE"],
    ["PROJECT_PM",27,27,"REVIEW"]
  ],
  [
    ["RA_KR",28,32,"A01","","심사 결과 기록","P01_REFERENCE"],
    ["QA",33,36,"A02","","변경관리 대상 목록","P01_REQUIRE_TRACE"],
    ["ME",37,40,"","생산 이관용 BOM과 검사 문서 대조","생산 이관서","P07_TRANSFER"],
    ["PROJECT_PM",41,41,"REVIEW"]
  ]
];

export function makePlan(source, today) {
  const wbs = source.definition.wbs;
  if(source.code!=="GATE-MFDS-DEVICE" || source.definition.templateType!=="gate" ||
     wbs.filter(t=>t.taskType==="gate").length!==5) throw Error("식약처 Gate 템플릿 확인 필요");
  const anchor = new Date(today+"T00:00:00Z");
  while([0,6].includes(anchor.getUTCDay())) anchor.setUTCDate(anchor.getUTCDate()-1);
  function date(offset) {
    const d = new Date(anchor);
    for(let left=Math.abs(offset);left;){
      d.setUTCDate(d.getUTCDate()+Math.sign(offset));
      if(![0,6].includes(d.getUTCDay())) left--;
    }
    return d.toISOString().slice(0,10);
  }
  const rows = [];
  let previous="", count=0;
  const status = p=>p===100?"completed":p?"active":"planned";
  stages.forEach((items,i)=>{
    const group=String(i+1), stage="G"+group;
    const summary=wbs.find(t=>t.id===stage && t.kind==="summary");
    if(!summary) throw Error("단계 확인 필요 "+stage);
    const children=items.map(([role,from,to,key,title,output,type,active,note],j)=>{
      const id=group+"."+(j+1), gate=key==="REVIEW";
      const t=key && wbs.find(t=>t.id===stage+"-"+key && t.parentId===stage);
      if(key && (!t || (t.taskType==="gate")!==gate)) throw Error("식약처 업무 확인 필요 "+stage+"-"+key);
      const refs=t?[{source:source.id,item:t.id,stage,title:source.name+" · "+t.name,mode:"insert"}]:[];
      const progress=active??(to<0?100:0);
      const deliverables=output?[{name:output,type,masterCode:type,required:true,documentKind:"document"}]:[];
      const row={id,parentId:group,level:2,kind:"task",name:title||t.name,role,taskType:gate?"gate":"normal",
        predecessor:i===2 && j>=2 && !gate?"3.2":previous,durationDays:to-from+1,deliverables,
        completionActor:gate?"PM":"assignee",completionCriteria:gate?"GATE_APPROVAL":output?"PROGRESS,REQUIRED_UPLOAD":"PROGRESS"};
      previous=id;
      const pdf=output && progress===100?"SX-"+String(++count).padStart(2,"0"):null;
      return {row,refs,pdf,progress,status:status(progress),start:date(from),end:date(to),note};
    });
    const progress=Math.floor(children.reduce((n,t)=>n+t.progress,0)/children.length);
    rows.push({row:{id:group,level:1,kind:"summary",name:"식약처 "+stage+" "+summary.name,
      taskType:"normal",durationDays:0,deliverables:[],completionActor:"assignee",completionCriteria:"CHILD_COMPLETE"},
      start:children[0].start,end:children.at(-1).end,refs:[],progress,status:status(progress)},...children);
  });
  return {rows,start:rows[0].start,end:rows.at(-1).end,asOf:date(0),date};
}

export const cases=[
 ["3.3","issue","high","in_progress",2,"재연결 후 모드 변경 로그 누락","화면 캡처 3건에 대응하는 로그가 없어 시각 대조가 필요합니다.","SW팀이 재연결 전후 기록을 분리해 확인 중"],
 ["3.4","issue","medium","open",3,"SX-B02 팁 라벨 개정 기호 차이","시료 라벨과 전산 목록의 개정 기호를 대조해 주세요."],
 ["3.1","issue","low","resolved",-6,"조립 사진의 시료 번호 중복","핸드피스 사진에 본체 번호가 중복 기재되었습니다.","시료별 사진 인덱스를 정정하고 SX-09에 반영"],
 ["3.5","risk","high","in_progress",5,"시험 접수표의 모델명 정정 지연","대조표 확정이 늦어지면 G3 사내 검토가 지연될 수 있습니다.","우선 확인할 모델 목록을 시험 담당자와 공유"],
 ["3.4","risk","medium","open",4,"예비 핸드피스 입고 지연 가능성","입고 일정 변경에 대비해 기존 시료 사용 일정을 확인합니다."],
 ["3.3","collaboration","medium","open",2,"재연결 화면 캡처와 로그 묶음 요청","SX-10의 화면 확인 항목에 맞춰 시료 번호별 자료를 보내 주세요."],
 ["3.5","collaboration","medium","in_progress",4,"시료 대응표 공동 검토","품질팀과 인허가 담당자가 모델명과 시료 번호를 대조합니다.","본체 확인 완료, 팁 표기 확인 중"],
 ["3.2","collaboration","low","closed",-5,"검증용 시료 목록 공유","조립 기록서와 검증 계획서의 시료 목록을 확인해 주세요.","SX-B01과 SX-B02의 연결 관계 확인 완료"]
];

export const budgets={MATERIAL_BOM:3500000,MATERIAL_OTHER:3500000,EXPENSE:12000000,OUTSOURCE:18000000,OTHER:3000000};
export const expenses=[
  ["2.1","OUTSOURCE_DESIGN",3200000,"콘솔 외장 설계"],
  ["2.2","OUTSOURCE_DEVELOPMENT",2700000,"화면 시제품 제작"],
  ["2.3","EXPENSE_TRAVEL",240000,"설계 검토 출장"],
  ["2.4","OUTSOURCE_SERVICE",1450000,"요구사항 검증 지원"],
  ["3.1","MATERIAL_PROTOTYPE",1320000,"추가 시료 자재"],
  ["3.1","OUTSOURCE_MACHINING",1840000,"조립 지그 가공"],
  ["3.2","EXPENSE_TRANSPORT",135000,"시험 시료 운송"],
  ["3.2","EXPENSE_TEST_CERT",2400000,"시험 접수 선금"],
  ["3.3","EXPENSE_EQUIPMENT",850000,"검증 장비 대여"],
  ["3.4","EXPENSE_CONSUMABLE",280000,"시료 식별 소모품"]
];

export const assemblies=[
  ["C","본체 콘솔",[
    ["메인 프레임",1,208000,201000],["외장 패널",1,132000,129000],["터치 디스플레이",1,330000,317000],["이동 캐스터",4,12500,12000]]],
  ["R","RF 제어 모듈",[
    ["전원 모듈",1,245000,239000],["시스템 제어 보드",1,410000,402000],["PW·CW RF 모듈",1,760000,741000],["신호 하네스",2,24000,23000]]],
  ["H","핸드피스",[
    ["그립 하우징",1,82000,78000],["팁 인식 보드",1,145000,142000],["연결 케이블",1,96000,94500]]],
  ["T","49핀 팁 세트",[
    ["49핀 팁 카트리지",2,125000,120000],["보호 캡",2,4500,4300],["식별 라벨",2,1000,950]]],
  ["F","풋스위치",[
    ["페달 하우징",1,64000,62500],["스위치 모듈",1,85000,82000],["페달 케이블",1,39000,36500]]]
];
