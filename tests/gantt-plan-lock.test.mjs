import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url),ts=require("typescript");
function compile(file,imports){
  const result=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  assert.equal(result.diagnostics.length,0);
  const out={};
  new Function("require","exports",result.outputText)(id=>imports[id.split("/").at(-1)]??require(id),out);
  return out;
}

test("간트 계획 편집 잠금 시 기간 핸들과 일정 변경 버튼만 잠근다",()=>{
  const {AdvancedGanttView}=compile("app/v2/advanced-gantt-view.tsx",{
    "gantt-connector":{GanttConnector:()=>null,dependencyRoutes:()=>[]},
    "gantt-pdf":{GanttPdf:()=>"PDF 저장"},"gantt-fullscreen":{GanttFullscreen:()=>"전체화면"},
    "wbs-builder":{linkedGateSuffix:()=>""},"wbs-task-icon":{WbsTaskIcon:()=>null},
    "schedule-replanning":{},"local-calendar-date":{localCalendarDate:()=>"2026-12-20"},
    "business-calendar":compile("app/v2/business-calendar.ts",{}),
    "wbs-collapse-state":{useSharedWbsCollapse:()=>({collapsed:new Set()}),filterCollapsedWbs:t=>t,WbsHierarchyControls:()=>null,WbsScheduleToolbarControls:()=>null}
  });
  const tasks=["normal","gate"].map((taskType,i)=>({id:String(i),wbsCode:String(i+1),name:taskType,level:1,kind:"task",taskType,durationDays:1,plannedStart:"2026-12-21",plannedEnd:"2026-12-21",progress:0,status:"planned"}));
  for(const canEdit of [false,true]){
    const html=require("react-dom/server").renderToStaticMarkup(require("react").createElement(AdvancedGanttView,{tasks,projectId:"p",reportProject:{name:"test"},baseline:{baseline:null,tasks:[]},canEdit}));
    assert.equal((html.match(/class="resize /g)||[]).length,canEdit?2:0);
    for(const cls of ["task-bar","gate-marker"])assert.equal(html.split('class="'+cls+'"')[1].split(">")[0].includes("cursor:pointer"),!canEdit);
    for(const label of ["후속 자동조정","일정 재조정안","Critical Path","PDF 저장","전체화면"]){
      assert(html.includes(label));
      if(!["PDF 저장","전체화면"].includes(label))assert.equal(html.split(label)[0].split("<button").at(-1).includes("disabled"),!canEdit&&label!=="Critical Path");
    }
  }
});

for(const path of ["schedule","wbs/schedule"])test(path+" 일정 저장은 준비 상태에서만 허용한다",async()=>{
  let status="active",writes=0,allowed=true;
  const db={prepare:()=>({bind:()=>({first:async()=>({id:"t",kind:"task"}),all:async()=>({results:[{id:"t"}]})})})};
  const {PATCH}=compile("app/api/projects/[projectId]/"+path+"/route.ts",{
    "postgres-d1-compat":{getLegacyDbCompat:()=>db},"project-data-foundation":{ensureProjectDataFoundation:async()=>{}},
    "request-context":{resolveRequestContext:async()=>({}),requireProjectAccess:async()=>({project:{status}}),canManageProject:()=>allowed},
    "project-schedule":{planLocked:"locked",savePreparingSchedule:async()=>{writes++;return true}}
  });
  const row={id:"t",plannedStart:"2026-12-21",plannedEnd:"2026-12-22"};
  const call=()=>PATCH({json:async()=>({...row,taskId:"t",updates:[row]})},{params:Promise.resolve({projectId:"p"})});
  for(status of ["active","stopped","completed","unknown"])assert.equal((await call()).status,409);
  status="preparing";allowed=false;
  assert.equal((await call()).status,403);
  assert.equal(writes,0);
  allowed=true;
  assert.equal((await call()).status,200);
  assert.equal(writes,1);
});

test("권한 확인 이후 프로젝트가 시작되면 일정과 감사 로그를 기록하지 않는다",async()=>{
  const tx={select:()=>({from:()=>({where:()=>({for:async mode=>{assert.equal(mode,"update");return [{status:"active"}]}})})})};
  const {savePreparingSchedule}=compile("db/repositories/project-schedule.ts",{
    "drizzle-orm":{eq:()=>null,and:()=>null},index:{getDb:()=>({transaction:fn=>fn(tx)})},schema:{projectsDb:{}}
  });
  assert.equal(await savePreparingSchedule({companyId:"c"},"p",[{id:"t"}],{}),false);
});
