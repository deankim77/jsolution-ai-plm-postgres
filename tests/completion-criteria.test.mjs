import test from "node:test";
import assert from "node:assert/strict";
import {changeGate,conditionCodes,gateFields,completionLabels} from "../lib/completion-criteria.ts";

test("Gate toggles preserve review, approval and company-specific conditions",()=>{
  const completionCriteria="REVIEW_COMPLETE,REQUIRED_APPROVAL,OWNER_CONFIRM,CUSTOM";
  const gate=changeGate({completionCriteria,completionActor:"PL"},true);
  assert.equal(gate.completionActor,"PL");
  assert.equal(gate.taskType,"gate");
  assert.equal(gate.completionCriteria,completionCriteria+",GATE_APPROVAL");
  assert.equal(changeGate(gate,false).completionCriteria,completionCriteria);
});
test("legacy Gate criteria get a valid approver when projects are created",()=>{
  assert.deepEqual(gateFields({completionCriteria:"PROGRESS, GATE_APPROVAL"}),{taskType:"gate",completionActor:"PM"});
  assert.equal(gateFields({kind:"summary",taskType:"gate"}).taskType,"normal");
  assert.equal(gateFields({taskType:"gate",completionActor:"PL"}).completionActor,"PL");
});
test("legacy choices and empty defaults remain distinct",()=>{
  assert.deepEqual(conditionCodes(""),[]);
  assert.deepEqual(conditionCodes("PROGRESS,REQUIRED_UPLOAD, PROGRESS"),["PROGRESS","REQUIRED_UPLOAD"]);
  for(const key of ["PROGRESS","REQUIRED_UPLOAD","REVIEW_COMPLETE","REQUIRED_APPROVAL","OWNER_CONFIRM","CHILD_COMPLETE","GATE_APPROVAL"])
    assert.ok(completionLabels[key]);
});
