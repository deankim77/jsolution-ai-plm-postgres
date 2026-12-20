import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {examples} from "../scripts/gate-examples.mjs";
import {makePlan,assemblies,budgets,expenses,cases,roles} from "../scripts/sylfirm-x-plan.mjs";

const source={...examples.find(t=>t.code==="GATE-MFDS-DEVICE"),id:"mfds-version"};
const {rows,asOf}=makePlan(source,"2026-12-20");
const byId=new Map(rows.map(t=>[t.row.id,t]));

test("one MFDS review per stage, exactly two internal passes",()=>{
  assert.equal(asOf,"2026-12-18");
  assert.equal(byId.size,29);
  assert.equal(rows.length,byId.size);
  const gates=rows.filter(t=>t.row.taskType==="gate");
  assert.deepEqual(gates.map(t=>t.progress),[100,100,0,0,0]);
  assert.deepEqual(gates.map(t=>t.refs[0].item),["G1-REVIEW","G2-REVIEW","G3-REVIEW","G4-REVIEW","G5-REVIEW"]);
  const refs=rows.flatMap(t=>t.refs);
  assert.ok(refs.every(t=>t.source===source.id));
  assert.equal(new Set(refs.map(t=>t.item)).size,15);
  assert.doesNotMatch(JSON.stringify(rows),/FDA|DUOTITE/i);
  for(const {row,start,end,progress} of rows){
    if(row.kind==="summary")continue;
    assert.ok(roles[row.role]);
    assert.ok(start<=end);
    if(row.predecessor)assert.ok(byId.get(row.predecessor).end<start);
    assert.equal(progress===100,end<asOf);
    assert.equal(progress===0,start>asOf);
  }
  assert.throws(()=>makePlan(examples.find(t=>t.code==="GATE-FDA-510K"),asOf));
});

test("all completed activities have two-page PDF attachments, future deliverables stay planned",async()=>{
  assert.equal(rows.flatMap(t=>t.row.deliverables).length,18);
  assert.equal(new Set(rows.filter(t=>t.pdf).map(t=>t.pdf)).size,10);
  for(const {row,pdf,progress} of rows){
    assert.equal(!!pdf,progress===100 && row.kind==="task" && row.taskType==="normal");
    if(!pdf)continue;
    assert.equal(row.deliverables.length,1);
    const data=await readFile(new URL("../scripts/sylfirm-x-pdfs/"+pdf+".pdf",import.meta.url),"latin1");
    assert.ok(data.startsWith("%PDF-"));
    assert.equal(data.match(/\/Type\s*\/Page\b/g)?.length,2);
  }
});

test("case and expense links are valid, BOM costs use quantities",()=>{
  for(const [id] of [...cases,...expenses]){
    const task=byId.get(id);
    assert.ok(task.progress>0 && task.row.kind==="task" && task.row.taskType==="normal");
  }
  const parts=assemblies.flatMap(a=>a[2]);
  assert.equal(assemblies.length,5);
  assert.equal(parts.length,17);
  const sum=idx=>parts.reduce((s,p)=>s+p[1]*p[idx],0);
  assert.equal(sum(2),2955000);
  assert.equal(sum(3),2869000);
  assert.equal(Object.values(budgets).reduce((s,v)=>s+v,0),40000000);
  assert.equal(expenses.reduce((s,e)=>s+e[2],sum(3)),17284000);
});
