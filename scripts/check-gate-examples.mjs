import assert from "node:assert/strict";
import {examples} from "./gate-examples.mjs";
import {isGateRow,templateTypeOf,templateTypeError} from "../lib/template-type.ts";

assert.equal(templateTypeOf({wbs:[{taskType:"gate"}]}),"project");
assert.ok(templateTypeError({templateType:"gate",wbs:[{kind:"summary",taskType:"gate"}]}));
assert.ok(templateTypeError({templateType:"invalid"}));
assert.equal(new Set(examples.map(t=>t.code)).size,3);
assert.deepEqual(examples.map(t=>t.definition.wbs.filter(isGateRow).length),[6,5,13]);
for(const {definition} of examples){
  assert.equal(templateTypeOf(definition),"gate");
  assert.equal(templateTypeError(definition),"");
  const seen=new Set();
  for(const row of definition.wbs){
    assert.ok(!seen.has(row.id));
    if(row.parentId)assert.ok(seen.has(row.parentId));
    if(row.predecessor)assert.ok(seen.has(row.predecessor));
    if(isGateRow(row))assert.equal(row.completionActor,"PM");
    seen.add(row.id);
  }
}
console.log("Gate template checks passed");
