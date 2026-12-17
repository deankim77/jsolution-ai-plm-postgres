import test from "node:test";
import assert from "node:assert/strict";
import {makePlan} from "../scripts/duotite-plan.mjs";
import {examples} from "../scripts/gate-examples.mjs";
import {gateOriginResolver,gateProcesses} from "../lib/project-gate-process.ts";
import {writeReferences,readReferences,reviewScope} from "../lib/wbs-references.ts";

const sources=examples.slice(0,2).map(t=>({...t,id:t.code,version:"v1.0"}));
const {rows,base}=makePlan(sources,"2026-12-18");
const build=t=>({...t.row,clientKey:t.row.id,refs:t.refs,status:t.status,issues:0,missing:t.row.deliverables.map(d=>d.name)});
const tasks=rows.map(build);
const ids=new Map(tasks.map(t=>[t.id,t.id]));
const snapshot=writeReferences(JSON.stringify({definition:{templateType:"project",wbs:base}}),tasks,ids,tasks.map(t=>t.kind==="summary"));
const refs=readReferences(snapshot);
const resolve=gateOriginResolver(snapshot,refs,sources);
test("3개 프로세스별 Gate 판정과 현재 단계",()=>{
  const groups=gateProcesses(tasks.filter(t=>t.taskType==="gate").map(t=>{
    const gate={taskId:t.id,name:t.name,gateCode:t.id,decision:t.status==="completed"?"PASS":null};
    const scope=reviewScope(refs,tasks,t.id);
    assert.equal(scope.counts.activityCount,t.refs.length?2:4);
    if(gate.decision)assert.equal(scope.incompleteTasks.length+scope.missingDeliverables.length,0);
    return {...gate,origin:resolve(gate)};
  }));
  assert.deepEqual(groups.map(g=>[g.items.length,g.passed,g.current.origin.code]),[[6,3,"G4"],[5,2,"G3"],[6,2,"G3"]]);
  assert.deepEqual(refs["1.1"].map(r=>r.mode),["link","link"]);
  assert.equal(refs["3.3"].length,2);
});
test("선행 업무가 끝난 뒤 시작하고 승인 전 필수 자료를 유지한다",()=>{
  assert.equal(ids.size,rows.length);
  const seen=new Map();
  for(const t of rows){
    if(t.row.parentId)assert.ok(seen.has(t.row.parentId));
    if(t.row.predecessor)assert.ok(seen.get(t.row.predecessor).end<t.start,t.row.id);
    assert.ok(t.start<=t.end);
    if(t.row.deliverables.length)assert.notEqual(t.status,"completed");
    seen.set(t.row.id,t);
  }
  assert.equal(rows.flatMap(t=>t.row.deliverables).length,15);
});
