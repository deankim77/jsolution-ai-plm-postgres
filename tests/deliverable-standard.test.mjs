import test from "node:test";
import assert from "node:assert/strict";
import {standardResolver} from "../lib/deliverable-standard.ts";
const resolve=standardResolver([
  {code:"P01_INIT_REPORT",label:"기획 > 착수보고서"},
  {code:"P01_FINAL_REPORT",label:"기획 > 완료보고서"},
  {code:"P07_RELEASE_REPORT",label:"출시 > 완료보고서"},
  {code:"P08_GATE_CHECK",label:"승인 > Gate 체크리스트"},
]);
test("같은 구분의 서로 다른 산출물을 일괄 변환하지 않는다",()=>{
  assert.equal(resolve("PLAN_DEV","프로젝트 착수보고서"),"P01_INIT_REPORT");
  assert.equal(resolve("PLAN_DEV","개발 타당성 검토서"),undefined);
  assert.equal(resolve("APPROVAL_GATE","G1 Gate 검토 체크리스트"),"P08_GATE_CHECK");
  assert.equal(resolve("DESIGN_BOM","BOM"),undefined);
});
test("경로 및 표준 코드를 보존하고 중복 명칭과 회사별 코드는 보류한다",()=>{
  assert.equal(resolve("기획 > 완료보고서","기타"),"P01_FINAL_REPORT");
  assert.equal(resolve("P07_RELEASE_REPORT","착수보고서"),"P07_RELEASE_REPORT");
  assert.equal(resolve("GENERAL","완료보고서"),undefined);
  assert.equal(resolve("CUSTOM","착수보고서"),undefined);
  assert.equal(resolve(null,"착수보고서"),undefined);
});

import {groupPending,reviewedRows} from "../scripts/migrate-deliverable-categories.mjs";
test("Gate 기록과 승인서 및 요청서를 구분한다",()=>{
  const classify=standardResolver([
    {code:"P08_APPROVAL_RECORD",label:"승인 이력서"},
    {code:"P08_GATE_APPROVAL",label:"Gate 승인서"},
    {code:"P05_INSPECTION",label:"검사 기준서"},
  ]);
  assert.equal(classify("APPROVAL_GATE","G3 단계 검토 및 승인 기록"),"P08_APPROVAL_RECORD");
  assert.equal(classify("CIM · Gate 관리","최종 Gate 승인서"),"P08_GATE_APPROVAL");
  assert.equal(classify("CIM · Gate 관리","Gate 승인 요청서"),undefined);
  assert.equal(classify("QUALITY_INSPECTION","초기 양산품 전수 검사 결과서"),undefined);
  assert.equal(classify("DEV_SPEC","원단 설계 사양서"),undefined);
});
test("그룹 검토는 분류와 이름이 모두 같은 기존 행에만 적용하고 개별 선택을 우선한다",()=>{
  const pending=["A","B","A"].map((category,id)=>({id,category,name:"검토서",to:""}));
  const pendingGroups=groupPending(pending);
  pendingGroups[0].to="STD1";
  pending[2].to="STD2";
  assert.deepEqual(reviewedRows({pending,pendingGroups}).map(d=>[d.id,d.to]),[[0,"STD1"],[2,"STD2"]]);
  assert.deepEqual(reviewedRows({pending}).map(d=>d.id),[2]);
  assert.throws(()=>reviewedRows({pending:pending.slice(0,2),pendingGroups}),/그룹/);
});

import {approximate,additions} from "../scripts/deliverable-approximate.mjs";
test("전체 이관은 유사한 표준을 우선하고 무관한 자료는 참고자료로 보존한다",()=>{
  assert.equal(approximate("목표 원가 검토서"),"P01_COST_REVIEW");
  assert.equal(approximate("초기 양산품 전수 검사 결과서"),"P05_VALIDATION");
  assert.equal(approximate("Gate 승인 요청서"),"P01_REFERENCE");
  assert.equal(approximate(""),"P01_REFERENCE");
  assert.equal(additions.size,3);
});
