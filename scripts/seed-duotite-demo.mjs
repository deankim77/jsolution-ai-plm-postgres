import {existsSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {randomUUID,createHash} from "node:crypto";
import {sql} from "drizzle-orm";
import {drizzle} from "drizzle-orm/node-postgres";
import pg from "pg";
import {examples} from "./gate-examples.mjs";
import {code,name,description,roles,makePlan} from "./duotite-plan.mjs";

export async function installDuotite(db,email,apply=false) {
  return db.transaction(async tx=>{
    const read=async query=>(await tx.execute(query)).rows;
    const accounts=await read(sql`SELECT id,company_id FROM users WHERE lower(email)=lower(${email}) AND status='active'`);
    if(accounts.length!==1)throw Error("활성 PM 이메일을 확인하세요.");
    const {id:user,company_id:company}=accounts[0];
    const stable=k=>createHash("sha256").update(JSON.stringify([company,code,k])).digest("hex").slice(0,32);
    const project=stable("project");
    const found=await read(sql`SELECT id FROM projects WHERE company_id=${company} AND code=${code}`);
    if(found.length){
      if(found.length!==1||found[0].id!==project)throw Error("동일 코드 프로젝트가 있어 중단했습니다.");
      return {code,company,created:false,message:"이미 등록된 데모를 유지합니다."};
    }
    const now=Math.floor(Date.now()/1000),audit={created_at:now,updated_at:now};
    async function insert(table,row){
      const fields=sql.join(Object.keys(row).map(key=>sql.identifier(key)),sql`,`);
      const values=sql.join(Object.values(row).map(value=>sql`${value}`),sql`,`);
      await tx.execute(sql`INSERT INTO ${sql.identifier(table)} (${fields}) VALUES (${values})`);
    }
    const log=(action,entity_type,entity_id)=>insert("audit_logs",{id:randomUUID(),company_id:company,actor_user_id:user,action,entity_type,entity_id,detail:JSON.stringify({source:code,simulation:true}),created_at:now});
    async function template(t) {
      const versions=await read(sql`SELECT t.id AS tid,t.status,t.name,v.id,v.version,v.definition FROM templates t
        LEFT JOIN template_versions v ON v.template_id=t.id AND v.version='v1.0'
        WHERE t.company_id=${company} AND t.code=${t.code}`);
      const tid=stable(t.code),id=stable(t.code+"/1");
      if(versions.length) {
        const v=versions[0];
        if(versions.length!==1||!v.id||v.status!=="active"||(t.code===code && (v.tid!==tid||v.definition!==JSON.stringify(t.definition))))
          throw Error("기존 템플릿 확인 필요 "+t.code);
        return {...v,code:t.code,definition:JSON.parse(v.definition)};
      }
      if(apply) {
        await insert("templates",{id:tid,company_id:company,code:t.code,name:t.name,status:"active",...audit});
        await insert("template_versions",{id,template_id:tid,version:"v1.0",definition:JSON.stringify(t.definition),published_at:now,created_by:user,...audit});
        await log("TEMPLATE_CREATED","TEMPLATE",tid);
      }
      return {...t,id,version:"v1.0"};
    }
    const sources=[];
    for(const example of examples.filter(t=>["GATE-FDA-510K","GATE-MFDS-DEVICE"].includes(t.code)))sources.push(await template(example));
    const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Seoul"}).format(new Date());
    const plan=makePlan(sources,today);
    const base=await template({code,name:"[시연] DUOTITE HIFU 제품개발 기본 WBS",definition:{templateType:"project",description,roles:Object.keys(roles),wbs:plan.base}});
    const standards=new Set((await read(sql`SELECT code FROM common_codes WHERE company_id=${company} AND group_code='DELIVERABLE_STANDARD' AND enabled=1`)).map(s=>s.code));
    const outputs=plan.rows.flatMap(t=>t.row.deliverables);
    for(const output of outputs)if(!standards.has(output.type))throw Error("활성 표준 산출물 확인 필요 "+output.type);
    const ids=new Map(plan.rows.map(({row})=>[row.id,randomUUID()]));
    const refs=Object.fromEntries(plan.rows.filter(t=>t.refs.length).map(t=>[ids.get(t.row.id),t.refs]));
    const snapshot={templateName:base.name,definition:base.definition,version:base.version,wbsReferences:refs};
    const gates=plan.rows.filter(t=>t.row.taskType==="gate");
    const report={company,code,name,created:apply,start:plan.start,end:plan.end,rows:plan.rows.length,gates:gates.length,
      internalPass:gates.filter(g=>g.progress===100).length,outputs:outputs.length,links:Object.values(refs).flat().filter(r=>r.mode==="link").length};
    if(!apply)return report;
    await insert("projects",{id:project,company_id:company,template_version_id:base.id,code,name,start_date:plan.start,end_date:plan.end,status:"active",template_snapshot:JSON.stringify(snapshot),...audit});
    await insert("project_profiles",{project_id:project,description,visibility:"restricted",updated_at:now});
    await insert("project_members",{project_id:project,user_id:user,project_role:"PM",...audit});
    let sort=0;
    for(const [role,title] of Object.entries(roles))await insert("project_roles",{id:randomUUID(),project_id:project,code:role,name:title,sort_order:++sort,...audit});
    const baseline= randomUUID();
    await insert("project_baselines",{id:baseline,project_id:project,version:1,name:"[시연] 프로젝트 시작 Baseline v1",captured_at:now,captured_by:user,is_active:1});
    sort=0;
    for(const {row:r,start,end,progress,status} of plan.rows){
      const id=ids.get(r.id),summary=r.kind==="summary",gate=r.taskType==="gate";
      const schedule={wbs_code:r.id,name:r.name,planned_start:start,planned_end:end,duration_days:r.durationDays,sort_order:++sort};
      await insert("wbs_tasks",{id,project_id:project,...schedule,parent_id:ids.get(r.parentId)??null,level:r.level,kind:r.kind,task_type:r.taskType,
        predecessor_id:ids.get(r.predecessor)??null,role_code:r.role||null,assignee_user_id:summary?null:user,progress,status,completion_actor:r.completionActor,completion_criteria:r.completionCriteria,...audit});
      await insert("project_baseline_tasks",{baseline_id:baseline,task_id:id,...schedule});
      for(const d of r.deliverables)await insert("deliverables",{id:randomUUID(),project_id:project,task_id:id,name:d.name,category:d.type,required:1,status:"planned",...audit});
      if(summary||!progress)continue;
      const actualDate=progress===100?end:plan.asOf;
      const ts=Math.min(now,Date.parse(actualDate+"T16:00:00+09:00")/1000);
      if(gate)await insert("project_gate_decisions",{id:randomUUID(),project_id:project,gate_task_id:id,gate_code:r.id,decision:"PASS",note:"[시연] 사내 검토 완료 · 외부 기관 결정과 무관",decided_by:user,decided_at:ts});
      else await insert("task_actuals",{id:randomUUID(),project_id:project,task_id:id,user_id:user,actual_date:actualDate,actual_hours:progress===100?6:3,
        work_note:"[시연] "+r.name+(progress===100?" 완료":" 진행 중"),progress,completed:progress===100?1:0,created_at:ts,updated_at:ts});
    }
    await log("PROJECT_CREATED","PROJECT",project);
    return report;
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [email,flag,...extra]=process.argv.slice(2);
  if(!email||extra.length||(flag!==undefined&&flag!=="--apply"))throw Error("EMAIL [--apply]");
  if(!process.env.DATABASE_URL&&existsSync(".env"))process.loadEnvFile(".env");
  if(!process.env.DATABASE_URL)throw Error("DATABASE_URL이 필요합니다.");
  const client=new pg.Client({connectionString:process.env.DATABASE_URL});
  await client.connect();
  try {console.log(flag?"등록 결과":"미리보기",await installDuotite(drizzle(client),email,flag==="--apply"))}
  finally {await client.end()}
}
