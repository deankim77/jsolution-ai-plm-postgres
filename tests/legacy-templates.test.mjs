import test from "node:test";
import assert from "node:assert/strict";
import {legacyCategories,projectCategoryResolver} from "../lib/deliverable-standard.ts";
const resolve=projectCategoryResolver([
  {code:"P01_REFERENCE",label:"기타 참고자료"},
  {code:"P01_INIT_REPORT",label:"착수보고서"},
  {code:"P01_EXEC_PLAN",label:"수행계획서"},
]);
test("기존 템플릿의 26개 분류 코드와 표시명을 활성 표준으로 변환한다",()=>{
  assert.equal(new Set(legacyCategories.map(([code])=>code)).size,26);
  for(const [code,label] of legacyCategories) {
    for(const value of [code,label]) assert.ok(["P01_REFERENCE","P01_EXEC_PLAN"].includes(resolve(value,"기타")));
  }
  assert.equal(resolve("PLAN_DEV","프로젝트 착수보고서"),"P01_INIT_REPORT");
  assert.equal(resolve("P01_EXEC_PLAN","착수보고서"),"P01_EXEC_PLAN");
  assert.equal(resolve("CUSTOM","착수보고서"),undefined);
});
