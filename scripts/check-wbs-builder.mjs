import assert from "node:assert/strict";
import {linkedGateSuffix,applySource,moveBlock} from "../lib/wbs-builder.ts";
import {writeReferences,readReferences,reviewScope} from "../lib/wbs-references.ts";
import {examples} from "./gate-examples.mjs";

const sources=examples.map(t=>({id:t.code,name:t.name,gate:true,rows:t.definition.wbs}));
const base={id:"existing",level:1,wbsCode:"1",name:"검토",kind:"task",taskType:"normal",progress:100,status:"completed",
  deliverables:[{id:"old",name:"기존 자료",status:"approved"}]};
const apply=(rows,s,keys,target="",action="end")=>applySource(rows,s,new Set(keys),target,action,"2026-12-21",["QA"]);
for(const s of sources){
  const keys=s.rows.map(t=>t.id);
  const linked=apply([base],s,["G1-A01"],base.id,"link");
  const rows=apply(linked,s,keys);
  assert.equal(rows.length,keys.length);
  assert.equal(rows[0].progress,100);
  assert.equal(rows[2].predecessorCode,"1");
  assert.equal(rows[2].roleCode,"QA");
  assert.equal(rows[3].taskType,"gate");
  assert.throws(()=>apply(rows,s,keys),/새로 삽입/);
  for(const taskType of ["normal","gate"]){
    const target={...base,taskType};
    const [merged]=apply([target],s,["G1-REVIEW"],base.id,"link");
    assert.equal(merged.taskType,taskType);
    assert.equal(merged.name,base.name);
    assert.equal(merged.progress,100);
    assert.equal(merged.deliverables,base.deliverables);
    assert.throws(()=>apply([merged],s,["G1-REVIEW"],base.id,"link"),/이미/);
    const saved=writeReferences({},[{...merged,clientKey:base.id}],new Map([[base.id,"db"]]),[false]);
    const restored=readReferences(saved).db;
    assert.equal(restored[0].gateReview,true);
    assert.equal(linkedGateSuffix({refs:restored})," ("+s.name+" · "+s.rows.find(t=>t.id==="G1-REVIEW").name+")");
    assert.equal(linkedGateSuffix({refs:[]}),"");
    assert.equal(linkedGateSuffix(rows[3]),"");
  }
  assert.throws(()=>apply([base],s,[s.rows[0].id],base.id,"link"),/그룹/);
  assert.throws(()=>moveBlock(rows,rows[1].id,rows[2].id,"after"),/자기 자신/);
  const moved=moveBlock(rows,rows[1].id,base.id,"before");
  assert.equal(moved[1].predecessorCode,moved[3].wbsCode);
  const ids=new Map(rows.map((t,i)=>[t.id,"saved"+i]));
  const snap=writeReferences('{"version":1}',rows.map(t=>({...t,clientKey:t.id})),ids,rows.map(t=>t.kind==="summary"));
  assert.equal(JSON.parse(snap).version,1);
  const refs=readReferences(snap);
  assert.equal(refs.saved0[0].mode,"link");
  const activities=rows.map(t=>({...t,id:ids.get(t.id),missing:[],issues:0}));
  assert.deepEqual(reviewScope(refs,activities,"saved3").counts,{activityCount:2,completedActivityCount:1,missingRequiredDeliverables:0,openGateIssues:0});
  assert.equal(reviewScope({},activities,"saved3"),undefined);
}
const copy=apply([],{id:"other",rows:[base],gate:false},[base.id])[0];
assert.notEqual(copy.id,base.id);
assert.equal(copy.progress,0);
assert.equal(copy.deliverables[0].id,undefined);
assert.equal(copy.deliverables[0].status,undefined);
console.log("WBS builder checks passed");
