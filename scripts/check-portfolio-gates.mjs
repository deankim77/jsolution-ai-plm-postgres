import assert from "node:assert/strict";
import {portfolioProcesses,currentStage} from "../lib/portfolio-gate-process.ts";

const gate=(id,n,decision)=>({gateCode:"1."+n,decision,origin:{id,name:id,code:"G"+n,order:n}});
const pso=Array.from({length:13},(_,i)=>gate("PSO",i+1,i?"REVIEW":"PASS"));
const projects=[
  {id:"mixed",gates:[...pso,gate("base",1,"REVIEW")],delayedCount:1},
  {id:"passed",gates:[gate("base",1,"PASS"),gate("base",4,"PASS")]},
  {id:"conditional",gates:[gate("base",4,"CONDITIONAL_PASS")]},
  {id:"plain",gates:[]}
];
const [base,extra]=portfolioProcesses(projects);
assert.equal(currentStage([]),"");
assert.deepEqual(portfolioProcesses([projects[3]]),[]);
assert.deepEqual(base.codes,["G1","G4"]);
assert.equal(base.total,4);
assert.equal(base.passed,2);
assert.equal(base.conditional,1);
assert.equal(base.waiting,1);
assert.equal(base.delayed,1);
assert.deepEqual(base.stages[0].projectIds,["passed"]);
assert.equal(base.current.get("passed"),"COMPLETE");
assert.equal(base.current.get("conditional"),"G4");
assert.deepEqual(base.stages[1].projectIds,["passed"]);
assert.deepEqual(base.distribution,[
  {gateCode:"G1",count:1},{gateCode:"G4",count:1},{gateCode:"COMPLETE",count:1}
]);
const conditional=gate("base",6,"CONDITIONAL_PASS");
assert.equal(currentStage([gate("base",5,"PASS"),conditional]),"G6");
assert.equal(currentStage([gate("base",7,"REVIEW"),conditional]),"G6");
assert.equal(currentStage([conditional,gate("base",3,"CONDITIONAL_PASS")]),"G3");
assert.equal(currentStage([{...conditional,decision:"PASS"}]),"COMPLETE");
assert.equal(extra.current.get("mixed"),"G2");
assert.equal(extra.codes[12],"G13");
assert.deepEqual(extra.stages[0].projectIds,["mixed"]);
for(const group of [base,extra])assert.equal(group.distribution.reduce((n,s)=>n+s.count,0),group.current.size);
console.log("Portfolio Gate checks passed.");
