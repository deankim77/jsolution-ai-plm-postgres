// Internal PM review stages for demonstrations. These are not regulatory checklists.
// FDA https://www.fda.gov/medical-devices/premarket-notification-510k/510k-submission-process
// MFDS https://emedi.mfds.go.kr/
const catalog = [
  ["GATE-FDA-510K", "FDA 510(k) 제출 준비", "의료기기 개발팀의 미국 제출 준비와 결과 추적", [
    ["제품 범위 확정","사용 목적과 대상 사용자 정의","제품 사양과 모델 범위 검토","제품 범위 정의서"],
    ["제출 경로 검토","품목 분류와 510(k) 적용 여부 검토","비교기기 후보와 기술 특성 대조","비교기기 검토표"],
    ["시험 및 검증","위험 분석에 따른 시험 항목 선정","성능시험 결과와 미해결 항목 검토","성능시험 결과 보고서"],
    ["제출 자료 검토","표시사항과 사용 설명서 검토","eSTAR 입력 내용과 첨부자료 대조","제출자료 검토표"],
    ["접수 및 질의 대응","제출본과 접수 내역 보관","추가 정보 요청 여부와 회신 내역 확인","접수 및 대응 기록"],
    ["심사 결과 확인","FDA 결정 문서와 대상 모델 대조","결과에 따른 후속 조치와 공유 범위 확정","결정문 및 조치 기록"]
  ]],
  ["GATE-MFDS-DEVICE", "식약처 의료기기 품목허가 준비", "국내 품목허가 대상 의료기기의 기술문서와 심사 대응", [
    ["품목 및 경로 검토","제품의 사용 목적과 작용 원리 정리","품목 분류와 허가 대상 여부 검토","품목 검토서"],
    ["기술문서 준비","원재료와 제품 구조 정리","사용 방법과 주의사항 검토","기술문서 초안"],
    ["시험자료 검토","적용 시험규격과 시험 범위 확인","시험성적서와 신청 모델 대조","시험자료 목록"],
    ["신청 및 보완 관리","허가 신청본과 접수 정보 등록","보완 요청 여부와 대응 결과 검토","신청 및 보완 이력"],
    ["결과 및 변경 관리","심사 결과와 허가 범위 확인","변경관리 대상 문서와 담당자 지정","심사 결과 기록"]
  ]],
  ["GATE-PSO-13", "PSO 양산 공정 검증", "자동차 부품 공급사의 고객별 공정 검증 예시", [
    ["요구사항","고객 요구사항 접수","검증 대상 부품과 일정 합의","요구사항 목록"],
    ["설계 기준","최신 도면과 사양 확인","특별특성 식별","특별특성 목록"],
    ["공정 흐름","공정 순서와 배치 확인","자재와 반제품 이동 검토","공정 흐름도"],
    ["공정 위험 분석","고장 형태와 원인 분석","위험 저감 조치 확인","공정 FMEA"],
    ["관리 계획","관리 항목과 주기 정의","이상 발생 대응 절차 검토","공정 관리계획서"],
    ["설비 및 금형","설비와 금형 준비 상태 점검","예방보전 계획 검토","설비 점검표"],
    ["측정 시스템","계측기 교정 상태 확인","측정 시스템 분석 결과 검토","측정 시스템 평가서"],
    ["작업 표준","작업 표준서 현장 대조","작업자 교육 이력 확인","교육 기록"],
    ["자재 및 추적성","입고 검사와 식별 상태 점검","로트 추적 모의 검증","추적성 검증표"],
    ["시험 생산","시험 생산 조건 합의","사이클 타임과 생산 수량 기록","시험 생산 실적"],
    ["공정 능력","특별특성 측정 결과 취합","합의한 공정능력 기준 검토","공정능력 보고서"],
    ["시정 조치","부적합 원인과 조치 담당 지정","조치 효과 재검증","시정조치 결과서"],
    ["양산 준비 검토","고객 검토 결과와 잔여 조건 확인","양산 이관 자료 정리","양산 이관 검토서"]
  ]]
];

export const examples=catalog.map(([code,name,description,phases])=>{
  const wbs=phases.flatMap(([title,first,second,output],index)=>{
    const id="G"+(index+1);
    const task={level:2,kind:"task",parentId:id,role:"QA",taskType:"normal",durationDays:2,completionActor:"assignee",completionCriteria:"PROGRESS"};
    return [
      {id,level:1,kind:"summary",name:title,role:"",taskType:"normal",durationDays:0,completionCriteria:"CHILD_COMPLETE"},
      {...task,id:id+"-A01",name:first,predecessor:index?"G"+index+"-REVIEW":""},
      {...task,id:id+"-A02",name:second,predecessor:id+"-A01",completionCriteria:"PROGRESS,REQUIRED_UPLOAD",
        deliverables:[{name:output,type:"GENERAL",required:true,documentKind:"document"}]},
      {...task,id:id+"-REVIEW",name:id+" "+title+" 내부 승인",durationDays:1,role:"PROJECT_PM",
        taskType:"gate",completionActor:"PM",completionCriteria:"GATE_APPROVAL",predecessor:id+"-A02"}
    ];
  });
  return {code,name,definition:{templateType:"gate",roles:["PROJECT_PM","QA"],wbs,
    description:description+" · 사내 시연용 "+phases.length+"단계 예시. 실제 품목 및 고객 기준에 맞게 조정하세요."}};
});
