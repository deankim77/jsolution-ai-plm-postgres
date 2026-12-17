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
