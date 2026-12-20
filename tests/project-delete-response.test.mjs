import test from "node:test";
import assert from "node:assert/strict";
import {readProjectDeleteResponse} from "../app/v2/project-delete-response.ts";

test("empty or non-JSON delete responses never confirm deletion or leak a JSON parse error",async()=>{
  for(const response of [new Response(null,{status:500}),new Response(null,{status:204}),new Response("<html>gateway</html>",{status:502})]){
    const result=await readProjectDeleteResponse(response,"one");
    assert.equal(result.ok,false);
    assert.match(result.error,new RegExp("HTTP "+response.status));
    assert.doesNotMatch(result.error,/SyntaxError|JSON|<html>/);
  }
});

test("delete confirmation requires the selected project and preserves server diagnostics",async()=>{
  const read=(body,status=200)=>readProjectDeleteResponse(Response.json(body,{status}),"one");
  assert.deepEqual(await read({error:"다른 업무에서 참조 중입니다."},409),{ok:false,error:"다른 업무에서 참조 중입니다."});
  assert.equal((await read({ok:true,projectId:"two"})).ok,false);
  assert.equal((await read({ok:true,projectId:"one"},500)).ok,false);
  assert.deepEqual(await read({ok:true,projectId:"one",failedFiles:1}),{ok:true,failedFiles:1});
});
