// Explicit, tenant-scoped demo install. Never run on application start.
import {existsSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {randomUUID,createHash} from "node:crypto";
import {sql} from "drizzle-orm";
import {drizzle} from "drizzle-orm/node-postgres";
import pg from "pg";
import {examples} from "./gate-examples.mjs";

export async function installGateDemo(db,email,start){
  if(!email || !/^\d{4}-\d{2}-\d{2}$/.test(start) || new Date(start).toISOString().slice(0,10)!==start)
    throw Error("활성 PM 이메일과 시작일(YYYY-MM-DD)을 지정하세요.");
  return db.transaction(async tx=>{
    const run=async query=>(await tx.execute(query)).rows;
    const users=await run(sql`select id,company_id from users where lower(email)=lower(${email}) and status='active'`);
    if(users.length!==1)throw Error("활성 PM 계정 한 건을 확인할 수 없습니다.");
    const {id:user,company_id:company}=users[0];
    const now=Math.floor(Date.now()/1000);
    const stable=key=>createHash("sha256").update(JSON.stringify(["gate-demo-v1",company,key])).digest("hex").slice(0,32);
    const code="MED-510K-DEMO",project=stable(code);
    const log=(action,kind,id)=>run(sql`insert into audit_logs(id,company_id,actor_user_id,action,entity_type,entity_id,detail,created_at)
      values(${randomUUID()},${company},${user},${action},${kind},${id},'{"source":"gate-demo-v1"}',${now})`);
    const found=await run(sql`select id,code from templates where company_id=${company} and code in (${sql.join(examples.map(t=>sql`${t.code}`),sql`,`)})`);
    const projects=await run(sql`select id from projects where company_id=${company} and code=${code}`);
    if(found.length===examples.length && found.every(t=>t.id===stable(t.code)) && projects[0]?.id===project)
      return {code,created:false};
    if(found.length||projects.length)throw Error("동일 코드 데이터가 있어 등록을 중단했습니다. 기존 내용은 유지됩니다.");
    for(const t of examples){
      const id=stable(t.code),version=stable(t.code+"/1");
      await run(sql`insert into templates(id,company_id,code,name,status,created_at,updated_at)
        values(${id},${company},${t.code},${t.name},'active',${now},${now})`);
      await run(sql`insert into template_versions(id,template_id,version,definition,published_at,created_by,created_at,updated_at)
        values(${version},${id},'v1.0',${JSON.stringify(t.definition)},${now},${user},${now},${now})`);
      await log("TEMPLATE_CREATED","TEMPLATE",id);
    }
    const fda=examples[0],{wbs,roles}=fda.definition;
    const ids=new Map(wbs.map(t=>[t.id,randomUUID()]));
    const cursor=new Date(start);
    function businessDay(){
      while([0,6].includes(cursor.getUTCDay()))cursor.setUTCDate(cursor.getUTCDate()+1);
      const date=cursor.toISOString().slice(0,10);
      cursor.setUTCDate(cursor.getUTCDate()+1);
      return date;
    }
    const schedule=wbs.map(task=>Array.from({length:task.durationDays},businessDay));
    const snapshot=JSON.stringify({templateName:fda.name,version:"v1.0",definition:fda.definition});
    await run(sql`insert into projects(id,company_id,template_version_id,code,name,start_date,end_date,status,template_snapshot,created_at,updated_at)
      values(${project},${company},${stable(fda.code+"/1")},${code},'[시연] 피부용 의료기기 개발 · FDA 510(k) 제출 준비',
      ${schedule[1][0]},${schedule.at(-1).at(-1)},'preparing',${snapshot},${now},${now})`);
    await run(sql`insert into project_profiles(project_id,description,visibility,updated_at)
      values(${project},'가상 제품의 사내 검토 시나리오입니다. 외부 기관의 결정과 사내 승인을 구분합니다.','restricted',${now})`);
    await run(sql`insert into project_members(project_id,user_id,project_role,created_at,updated_at) values(${project},${user},'PM',${now},${now})`);
    for(const [index,role] of roles.entries()){
      await run(sql`insert into project_roles(id,project_id,code,name,sort_order,created_at,updated_at)
        values(${randomUUID()},${project},${role},${role==="QA"?"품질 검토":"프로젝트 관리자"},${index+1},${now},${now})`);
    }
    for(const [i,t] of wbs.entries()){
      const id=ids.get(t.id),dates=schedule[i],summary=t.kind==="summary";
      await run(sql`insert into wbs_tasks(id,project_id,wbs_code,parent_id,level,sort_order,kind,name,task_type,duration_days,planned_start,planned_end,
        predecessor_id,role_code,assignee_user_id,progress,status,completion_actor,completion_criteria,created_at,updated_at)
        values(${id},${project},${t.id},${ids.get(t.parentId)??null},${t.level},${i+1},${t.kind},${t.name},${t.taskType},${t.durationDays},
        ${dates[0]??null},${dates.at(-1)??null},${ids.get(t.predecessor)??null},${t.role||null},${summary?null:user},0,'planned',
        ${t.completionActor||"assignee"},${t.completionCriteria},${now},${now})`);
      for(const d of t.deliverables??[])await run(sql`insert into deliverables(id,project_id,task_id,name,category,required,status,created_at,updated_at)
        values(${randomUUID()},${project},${id},${d.name},${d.type},1,'planned',${now},${now})`);
    }
    await log("PROJECT_CREATED","PROJECT",project);
    return {code,created:true,templates:examples.length,rows:wbs.length};
  });
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  if(!process.env.DATABASE_URL && existsSync(".env"))process.loadEnvFile(".env");
  if(!process.env.DATABASE_URL)throw Error("DATABASE_URL is required");
  const client=new pg.Client({connectionString:process.env.DATABASE_URL});
  await client.connect();
  try{console.log(await installGateDemo(drizzle(client),process.argv[2],process.argv[3]))}
  finally{await client.end()}
}
