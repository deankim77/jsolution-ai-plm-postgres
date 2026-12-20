// Run from the AI PMS project root. Preview by default, add --apply to register once.
// node scripts/seed-sylfirm-x-demo.mjs dean@jsolution.io [--apply]
import {existsSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {randomUUID,createHash} from "node:crypto";
import {sql} from "drizzle-orm";
import {drizzle} from "drizzle-orm/node-postgres";
import pg from "pg";
import {readFile} from "node:fs/promises";
import {getStorageAdapter} from "../lib/storage-adapter.ts";
import {code,name,description,roles,makePlan,assemblies,cases,budgets,expenses} from "./sylfirm-x-plan.mjs";

const company="company-jsolution";
const stamp=day=>Math.min(Math.floor(Date.now()/1000),Date.parse(day+"T16:00:00+09:00")/1000);

async function getTeam(read,email){
  const roster=await read(sql`SELECT u.id,u.name,u.email,m.project_role,t.role_code,count(t.id) AS n
    FROM projects p JOIN project_members m ON m.project_id=p.id
    JOIN users u ON u.id=m.user_id AND u.company_id=p.company_id AND u.status='active'
    LEFT JOIN wbs_tasks t ON t.project_id=p.id AND t.assignee_user_id=u.id
    WHERE p.company_id=${company} AND p.code='DUOTITE-HIFU-DEMO'
    GROUP BY u.id,u.name,u.email,m.project_role,t.role_code ORDER BY n DESC,u.id`);
  const pm=roster.find(r=>r.email.toLowerCase()===email.toLowerCase() && r.project_role==="PM");
  if(!pm || pm.email.toLowerCase()!=="dean@jsolution.io") throw Error("DUOTITE 시연 PM을 확인하세요.");
  const staff=roster.filter(r=>r.project_role!=="PM");
  const team={PROJECT_PM:pm};
  // Prefer the same specialties. Fill gaps only from active DUOTITE assignees.
  for(const exact of [true,false]){
    for(const role of Object.keys(roles)){
      if(team[role])continue;
      const person=staff.find(r=>(!exact||r.role_code===role) && !Object.values(team).some(p=>p.id===r.id));
      if(person)team[role]=person;
    }
  }
  if(Object.keys(team).length!==Object.keys(roles).length)throw Error("DUOTITE 활성 업무 담당자가 5명 이상 필요합니다.");
  return team;
}

async function saveBom(insert,project,user,owner,audit){
  const shared={company_id:company,project_id:project}, now=audit.updated_at;
  async function part(key,title,part_type,parent,sort_order,quantity=1,target_cost=0,actual_cost=0){
    const id=randomUUID(),part_number="SX-DEMO-"+key,leaf=part_type==="PART",unit=leaf?"EA":"SET";
    await insert("product_parts",{id,company_id:company,part_number,name:title,part_type,
      spec:"[시연] "+title+" · 가상 구성",unit,revision:"A",status:"active",standard_cost:target_cost,actual_cost,created_by:user,...audit});
    await insert("part_number_history",{id:randomUUID(),company_id:company,part_id:id,part_number,rule_code:"SYLFIRM_DEMO",created_by:user,created_at:now});
    if(parent)await insert("product_bom_items",{id:randomUUID(),company_id:company,parent_part_id:parent,child_part_id:id,
      quantity,unit,sort_order,note:name+" · "+code,...audit});
    await insert("project_part_costs",{...shared,part_id:id,target_cost,actual_cost,cost_mode:leaf?"DIRECT":"AUTO",updated_by:user,updated_at:now});
    if(leaf)await insert("part_cost_history",{id:randomUUID(),...shared,part_id:id,target_cost,actual_cost,created_by:user,created_at:now});
    return id;
  }
  const root=await part("00","SYLFIRM X","TOP_ITEM");
  for(const [i,[key,title,items]] of assemblies.entries()){
    const parent=await part(key,"SYLFIRM X "+title,"ASSEMBLY",root,i+1);
    for(const [j,[label,qty,target,actual]] of items.entries()){
      await part(key+"0"+(j+1),label,"PART",parent,j+1,qty,target,actual);
    }
  }
  await insert("project_cost_profiles",{...shared,bom_root_part_id:root,updated_by:user,updated_at:now});
  await insert("project_cost_bom_roots",{...shared,root_part_id:root,owner_user_id:owner,sort_order:1,enabled:1,created_by:user,...audit});
}

export async function installSylfirm(db,email,apply=false,storage=getStorageAdapter()){
  const written=[];
  let committing=false;
  try{return await db.transaction(async tx=>{
    const read=async query=>(await tx.execute(query)).rows;
    if(email.toLowerCase()!=="dean@jsolution.io")throw Error("시연 PM 이메일을 확인하세요.");
    const stable=k=>createHash("sha256").update(JSON.stringify([company,code,k])).digest("hex").slice(0,32);
    const project=stable("project");
    const found=await read(sql`SELECT id FROM projects WHERE company_id=${company} AND (code=${code} OR name=${name})`);
    if(found.length){
      if(found.length!==1||found[0].id!==project)throw Error("동일 코드 프로젝트가 있어 중단했습니다.");
      return {code,company,created:false,message:"이미 등록된 데모를 유지합니다."};
    }
    const team=await getTeam(read,email),user=team.PROJECT_PM.id;
    const [type]=await read(sql`SELECT id FROM project_types WHERE company_id=${company} AND code='MEDICAL_DEVICE' AND status='active'`);
    if(!type)throw Error("의료기기 프로젝트 유형 MEDICAL_DEVICE 확인 필요");
    if((await read(sql`SELECT id FROM product_parts WHERE company_id=${company} AND part_number LIKE 'SX-DEMO-%' LIMIT 1`)).length)
      throw Error("기존 SX-DEMO 품번을 보존하기 위해 중단했습니다.");
    const now=Math.floor(Date.now()/1000),audit={created_at:now,updated_at:now};
    async function insert(table,row){
      const fields=sql.join(Object.keys(row).map(key=>sql.identifier(key)),sql`,`);
      const values=sql.join(Object.values(row).map(value=>sql`${value}`),sql`,`);
      await tx.execute(sql`INSERT INTO ${sql.identifier(table)} (${fields}) VALUES (${values})`);
    }
    const log=(action,entity_type,entity_id)=>insert("audit_logs",{id:randomUUID(),company_id:company,actor_user_id:user,action,entity_type,entity_id,detail:JSON.stringify({source:code,simulation:true}),created_at:now});
    const sources=await read(sql`SELECT t.name,t.code,v.id,v.definition FROM templates t JOIN template_versions v ON v.template_id=t.id
      WHERE t.company_id=${company} AND t.status='active' AND t.code='GATE-MFDS-DEVICE' AND v.version='v1.0'`);
    if(sources.length!==1)throw Error("식약처 인허가 템플릿 v1.0 확인 필요");
    const source=sources[0],today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(new Date());
    const plan=makePlan({...source,definition:JSON.parse(source.definition)},today);
    const base={id:stable("version"),name:"SYLFIRM X 국내 인허가 개발",version:"v1.0",
      definition:{templateType:"project",description,roles:Object.keys(roles),wbs:plan.rows.map(t=>t.row)}};
    if((await read(sql`SELECT id FROM templates WHERE company_id=${company} AND code=${code}`)).length)
      throw Error("동일 코드 템플릿이 존재합니다.");
    const standards=new Set((await read(sql`SELECT code FROM common_codes WHERE company_id=${company} AND group_code='DELIVERABLE_STANDARD' AND enabled=1`)).map(s=>s.code));
    const outputs=plan.rows.flatMap(t=>t.row.deliverables);
    for(const output of outputs)if(!standards.has(output.type))throw Error("활성 표준 산출물 확인 필요 "+output.type);
    const ids=new Map(plan.rows.map(({row})=>[row.id,randomUUID()]));
    const refs=Object.fromEntries(plan.rows.filter(t=>t.refs.length).map(t=>[ids.get(t.row.id),t.refs]));
    const snapshot={templateName:base.name,definition:base.definition,version:base.version,wbsReferences:refs};
    const categories=await read(sql`SELECT code FROM project_cost_categories WHERE company_id=${company} AND enabled=1 AND source_type='MANUAL'`);
    for(const [,key] of expenses)if(!categories.some(c=>c.code===key))throw Error("활성 경비 항목 확인 필요 "+key);
    const pdfs=new Map();
    for(const {pdf} of plan.rows.filter(t=>t.pdf)){
      const data=await readFile(new URL("./sylfirm-x-pdfs/"+pdf+".pdf",import.meta.url));
      if(data.toString("ascii",0,5)!=="%PDF-" || data.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length!==2)throw Error(pdf+" PDF 확인 필요");
      pdfs.set(pdf,data);
    }
    const gates=plan.rows.filter(t=>t.row.taskType==="gate");
    const leaves=assemblies.flatMap(a=>a[2]);
    const sum=i=>leaves.reduce((s,a)=>s+a[1]*a[i],0);
    const report={company,code,name,created:apply,start:plan.start,end:plan.end,rows:plan.rows.length,gates:gates.length,
      internalPass:gates.filter(g=>g.progress===100).length,outputs:outputs.length,pdfs:pdfs.size,
      members:Object.fromEntries(Object.entries(team).map(([role,u])=>[roles[role],u.name])),
      actuals:plan.rows.filter(t=>t.row.kind==="task" && t.row.taskType==="normal" && t.progress).length,
      issues:cases.filter(c=>c[1]==="issue").length,risks:cases.filter(c=>c[1]==="risk").length,
      collaboration:cases.filter(c=>c[1]==="collaboration").length,expenses:expenses.length,parts:1+assemblies.length+leaves.length,bomTarget:sum(2),bomActual:sum(3),
      budget:Object.values(budgets).reduce((a,b)=>a+b,0),spent:sum(3)+expenses.reduce((s,e)=>s+e[2],0)};
    if(!apply)return report;
    await insert("templates",{id:stable("template"),company_id:company,code,name:base.name,status:"active",...audit});
    await insert("template_versions",{id:base.id,template_id:stable("template"),version:base.version,definition:JSON.stringify(base.definition),published_at:now,created_by:user,...audit});
    await log("TEMPLATE_CREATED","TEMPLATE",stable("template"));
    await insert("projects",{id:project,company_id:company,template_version_id:base.id,project_type_id:type.id,code,name,start_date:plan.start,end_date:plan.end,status:"active",template_snapshot:JSON.stringify(snapshot),...audit});
    await insert("project_profiles",{project_id:project,description,visibility:"restricted",updated_at:now});
    for(const person of Object.values(team))await insert("project_members",{project_id:project,user_id:person.id,project_role:person.project_role,...audit});
    let sort=0;
    for(const [role,title] of Object.entries(roles))await insert("project_roles",{id:randomUUID(),project_id:project,code:role,name:title,sort_order:++sort,...audit});
    const baseline= randomUUID();
    await insert("project_baselines",{id:baseline,project_id:project,version:1,name:"프로젝트 시작 Baseline v1",captured_at:stamp(plan.start),captured_by:user,is_active:1});
    sort=0;
    const owners=new Map();
    for(const {row:r,start,end,progress,status,pdf,note} of plan.rows){
      const id=ids.get(r.id),summary=r.kind==="summary",gate=r.taskType==="gate";
      const owner=summary?null:team[r.role].id;
      owners.set(r.id,owner);
      const schedule={wbs_code:r.id,name:r.name,planned_start:start,planned_end:end,duration_days:r.durationDays,sort_order:++sort};
      await insert("wbs_tasks",{id,project_id:project,...schedule,parent_id:ids.get(r.parentId)??null,level:r.level,kind:r.kind,task_type:r.taskType,
        predecessor_id:ids.get(r.predecessor)??null,role_code:r.role||null,assignee_user_id:owner,progress,status,completion_actor:r.completionActor,completion_criteria:r.completionCriteria,...audit});
      await insert("project_baseline_tasks",{baseline_id:baseline,task_id:id,...schedule});
      for(const d of r.deliverables){
        const doc=randomUUID(),meta={project_id:project,task_id:id};
        const fields={...meta,id:doc,name:d.name,category:d.type,required:1,owner_user_id:owner};
        if(!pdf){
          await insert("deliverables",{...fields,status:"planned",...audit});
          continue;
        }
        const data=pdfs.get(pdf),version=randomUUID(),file=pdf+"_"+d.name+".pdf";
        const path=project+"/"+doc+"/rev-01-"+version+"-"+file;
        const ts=stamp(end);
        written.push(path);
        await storage.put(path,new Blob([data]),{httpMetadata:{contentType:"application/pdf"},
          customMetadata:{originalName:file,deliverableName:d.name,revision:"1"}});
        const stored=await storage.get(path);
        if(!stored||!Buffer.from(await new Response(stored.body).arrayBuffer()).equals(data))throw Error("파일 확인 실패 "+file);
        await insert("deliverables",{...fields,file_key:path,status:"submitted",version:"Rev.01",created_at:ts,updated_at:ts});
        await insert("deliverable_versions",{...meta,id:version,deliverable_id:doc,revision:1,file_key:path,file_name:file,
          file_size:data.length,content_type:"application/pdf",note:"시연용 가상 검토 자료",created_by:owner,created_at:ts});
        await log("DELIVERABLE_REVISION_ADDED","DELIVERABLE",doc);
      }
      if(summary||!progress)continue;
      const actualDate=progress===100?end:plan.asOf;
      const ts=stamp(actualDate);
      if(gate)await insert("project_gate_decisions",{id:randomUUID(),project_id:project,gate_task_id:id,gate_code:r.id,decision:"PASS",note:"[시연] 사내 검토 완료 · 외부 기관 결정과 무관",decided_by:user,decided_at:ts});
      else await insert("task_actuals",{id:randomUUID(),project_id:project,task_id:id,user_id:owner,actual_date:actualDate,actual_hours:progress===100?6:3,
        work_note:"[시연] "+(note||r.name+" 완료"),progress,completed:progress===100?1:0,created_at:ts,updated_at:ts});
    }
    for(const [w,issue_type,severity,status,offset,title,detail,note] of cases){
      const id=randomUUID(),owner=owners.get(w),ts=stamp(plan.date(Math.min(0,offset)));
      const description="[시연] "+detail;
      await insert("project_issues",{id,project_id:project,task_id:ids.get(w),issue_type,title,description,severity,status,
        owner_user_id:owner,due_date:plan.date(offset),created_by:user,created_at:ts-1,updated_at:ts});
      const action=(action,note,actor_user_id,created_at)=>insert("project_issue_actions",{id:randomUUID(),issue_id:id,
        project_id:project,action,note,actor_user_id,created_at});
      await action("CREATED",description,user,ts-1);
      if(note)await action("STATUS_"+status.toUpperCase(),note,owner,ts);
      await log("PROJECT_ISSUE_CREATED","PROJECT_ISSUE",id);
    }
    await saveBom(insert,project,user,team.ME.id,audit);
    for(const [key,amount] of Object.entries(budgets))await insert("project_cost_budgets",{company_id:company,project_id:project,
      category_code:"SUMMARY_"+key,amount,updated_by:user,updated_at:now});
    for(const [w,category_code,amount,note] of expenses){
      const task=plan.rows.find(t=>t.row.id===w);
      await insert("project_cost_entries",{id:randomUUID(),company_id:company,project_id:project,task_id:ids.get(w),category_code,
        amount,occurred_on:task.progress===100?task.end:plan.asOf,note:"[시연] "+note,created_by:user,...audit});
    }
    await log("PROJECT_CREATED","PROJECT",project);
    committing=true;
    return report;
  })}catch(error){
    // A failed COMMIT can be ambiguous. Never delete a possibly committed attachment.
    if(!committing)for(const key of written)await storage.delete(key).catch(()=>console.warn("임시 파일 확인",key));
    throw error;
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [email,flag,...extra]=process.argv.slice(2);
  if(!email||extra.length||(flag!==undefined&&flag!=="--apply"))throw Error("EMAIL [--apply]");
  if(existsSync(".env"))process.loadEnvFile(".env");
  if(!process.env.DATABASE_URL)throw Error("DATABASE_URL이 필요합니다.");
  const client=new pg.Client({connectionString:process.env.DATABASE_URL});
  await client.connect();
  try {console.log(flag?"등록 결과":"미리보기",await installSylfirm(drizzle(client),email,flag==="--apply"))}
  finally {await client.end()}
}
