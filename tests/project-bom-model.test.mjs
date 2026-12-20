import assert from "node:assert/strict";
import test from "node:test";
import {indexBom,initialExpansion,visibleBomRows} from "../app/v2/project-bom-model.ts";

const parts = ["A","B","C","D","E","F","OTHER"].map(id=>({id,unit:"SET"}));
const edge = (parentPartId,childPartId,sortOrder=0,quantity=1)=>({
  id:parentPartId+"-"+childPartId,parentPartId,childPartId,sortOrder,quantity,unit:"EA"
});
const tree = indexBom(parts,[
  edge("A","C",2),edge("A","B",1),edge("B","D"),edge("C","D"),edge("D","E",1,3),edge("F","E")
]);
const ids = rows=>rows.map(row=>row.part.id);
const all = {mode:"all",overrides:new Map()};

test("starts at each root with direct children in editor order, independent of other parts",()=>{
  const rows=visibleBomRows(tree,initialExpansion);
  assert.deepEqual(ids(rows),["A","B","C","F","E"]);
  assert.deepEqual(rows.map(row=>row.depth),[0,1,1,0,1]);
  assert.equal(rows[0].unit,"SET");
  assert.deepEqual(ids(visibleBomRows(tree,{...all,mode:"none"})),["A","F"]);
  assert.deepEqual(visibleBomRows(indexBom(parts,[]),all),[]);
});

test("reused subassemblies have independent paths and preserve per-link quantities",()=>{
  const rows=visibleBomRows(tree,all);
  assert.deepEqual(ids(rows),["A","B","D","E","C","D","E","F","E"]);
  assert.equal(new Set(rows.map(row=>row.path)).size,rows.length);
  assert.deepEqual(rows.filter(row=>row.part.id==="E").map(row=>row.quantity),[3,3,1]);
  assert.equal(rows[3].unit,"EA");
  assert.equal(rows[3].hasChildren,false);
  const collapsed=visibleBomRows(tree,{...all,overrides:new Map([[rows[2].path,false]])});
  assert.deepEqual(ids(collapsed),["A","B","D","C","D","E","F","E"]);
});

test("a cycle cannot recursively expand an ancestor",()=>{
  const invalid=indexBom(parts,[edge("A","B"),edge("B","C"),edge("C","B")]);
  assert.deepEqual(ids(visibleBomRows(invalid,all)),["A","B","C"]);
});
