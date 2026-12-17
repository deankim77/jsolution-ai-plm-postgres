import {existsSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {randomUUID,createHash} from "node:crypto";
import {sql} from "drizzle-orm";
import {drizzle} from "drizzle-orm/node-postgres";
import pg from "pg";
import {code,name} from "./duotite-plan.mjs";
import {reports} from "./duotite-reports.mjs";
import {renderPdf} from "./duotite-pdf.mjs";
import {getStorageAdapter} from "../lib/storage-adapter.ts";

const active=[
 ["4.2",16,30,"본체와 Basic 조립 준비 완료. Pen 케이블의 개정 표기를 대조 중입니다."],
 ["9.1",23,32,"국내 신청 모델 대조표에 본체와 Basic을 연결했습니다. 시험소의 Pen 표기 회신을 기다립니다."],
 ["14.1",17,25,"TC-01~04의 영문 결과표를 구성했습니다. 교체 전후 기록과 오류 화면을 요청했습니다."]
];
const cases=[
 ["4.2","issue","high","in_progress",3,"Pen 케이블 개정 표기 불일치","입고표 A와 라벨 A1의 차이를 확인한 후 조립표를 확정한다.","구매 담당에 개정 대조표 요청"],
 ["9.1","issue","medium","open",5,"시험소 시료명에 Pen 모델 코드 누락","국내 모델 대조표 DT-08과 시험소 접수 내역을 비교하고 정정본을 확보한다."],
 ["4.1","issue","low","resolved",0,"본체 도면 개정본 중복","입고 자료에 Rev.A와 Rev.B가 함께 첨부됐다.","설계 BOM DT-04의 Rev.B와 대조하고 구본을 분리함"],
 ["14.1","risk","high","in_progress",7,"교체 시험 로그 누락 시 미국 검토 지연","TC-02 분리 시각이 없으면 전후 비교가 어렵다. 재시험 시간을 선점한다.","검증팀과 예비 일정 협의 중"],
 ["9.1","risk","medium","open",10,"국내 모델별 시험자료 매칭 지연","시험소 표기 변경 시 대조표에 영향을 받는 항목을 사전 분류한다."],
 ["4.2","risk","medium","open",4,"대체 케이블 입고 일정 변동","개정 확인이 늦어지면 Basic 조립을 우선하고 Pen 일정을 재검토한다."],
 ["14.1","collaboration","medium","open",6,"검증팀에 영문 오류 안내 화면 요청","TC-03 오류 번호와 TC-04 영문 캡처를 같은 시료 번호로 공유해 주세요."],
 ["9.1","collaboration","medium","in_progress",4,"국내 RA와 시료 대응표 공동 검토","본체와 두 핸드피스의 국문 명칭을 검토해 주세요.","본체 대조 완료, Pen 회신 대기"],
 ["4.1","collaboration","low","closed",0,"설계팀에 입고 도면 기준 확인 요청","본체 입고 기준 도면의 개정을 확인해 주세요.","Rev.B 기준을 확인해 입고 대장에 반영함"]
];

export async function populate(db,email,apply=false,render=renderPdf,files=getStorageAdapter()){
 const written=[];
 let committing=false;
 try{return await db.transaction(async tx=>{
  const read=async q=>(await tx.execute(q)).rows;
  const rows=await read(sql`SELECT u.company_id,u.id,p.id AS pid FROM users u
    JOIN project_members m ON m.user_id=u.id AND m.project_role='PM'
    JOIN projects p ON p.id=m.project_id AND p.company_id=u.company_id
    WHERE lower(u.email)=lower(${email}) AND u.status='active' AND p.code=${code} AND p.name=${name} AND p.status='active' FOR UPDATE OF p`);
  if(rows.length!==1)throw Error("활성 DUOTITE 시연 프로젝트와 PM을 확인하세요.");
  const [{company_id:company,id:user,pid}]=rows;
  const key=k=>createHash("sha256").update(JSON.stringify([company,code,k])).digest("hex").slice(0,32);
  if(pid!==key("project"))throw Error("시연 프로젝트 ID 불일치");
  const marker=key("reports-v1");
  if((await read(sql`SELECT id FROM audit_logs WHERE id=${marker}`)).length)
    return {code,alreadyApplied:true};
  const tasks=await read(sql`SELECT * FROM wbs_tasks WHERE project_id=${pid} FOR UPDATE`);
  function task(w){
    const matches=tasks.filter(t=>t.wbs_code===w);
    if(matches.length!==1)throw Error("WBS 확인 "+w);
    return matches[0];
  }
  const standards=await read(sql`SELECT code FROM common_codes WHERE company_id=${company} AND group_code='DELIVERABLE_STANDARD' AND enabled=1`);
  const docs=await read(sql`SELECT name,task_id FROM deliverables WHERE project_id=${pid}`);
  const actuals=await read(sql`SELECT * FROM task_actuals WHERE project_id=${pid} FOR UPDATE`);
  const now=Math.floor(Date.now()/1000),audit={created_at:now,updated_at:now};
  const anchor=task("4.2").planned_start;
  const day=n=>new Date(Date.parse(anchor)+86400000*n).toISOString().slice(0,10);
  const insert=async(table,row)=>{
    const cols=sql.join(Object.keys(row).map(k=>sql.identifier(k)),sql`,`);
    const vals=sql.join(Object.values(row).map(v=>sql`${v}`),sql`,`);
    await tx.execute(sql`INSERT INTO ${sql.identifier(table)} (${cols}) VALUES (${vals})`);
  };
  const log=(action,entity_type,entity_id,detail,id=randomUUID())=>insert("audit_logs",{id,company_id:company,actor_user_id:user,action,entity_type,entity_id,created_at:now,detail:JSON.stringify({projectId:pid,simulation:true,...detail})});
  const result={code,documents:reports.length,issues:3,risks:3,collaboration:3,progress:{},actuals:actuals.length};
  for(const d of reports){
    const t=task(d.wbs);
    if(t.progress!==100||!standards.some(s=>s.code===d.category)||docs.some(x=>x.task_id===t.id&&x.name===d.title))throw Error("산출물 확인 "+d.title);
  }
  for(const [w,old,value,note] of active){
    const t=task(w),list=actuals.filter(a=>a.task_id===t.id),a=list[0];
    if(list.length!==1||t.progress!==old||a.progress!==old||a.user_id!==user||a.actual_date!==anchor||a.work_note!=="[시연] "+t.name+" 진행 중"||a.actual_hours!==3||a.completed||t.status!=="active")
      throw Error("기존 실적이 변경되어 보존합니다. WBS "+w);
    result.progress[w]=value;
    if(!apply)continue;
    await tx.execute(sql`UPDATE task_actuals SET progress=${value},work_note=${"[시연] "+note},updated_at=${now} WHERE id=${a.id}`);
    await tx.execute(sql`UPDATE wbs_tasks SET progress=${value},updated_at=${now} WHERE id=${t.id}`);
    const children=tasks.filter(x=>x.parent_id===t.parent_id);
    const avg=p=>Math.floor(children.reduce((sum,x)=>sum+(x.id===t.id?p:x.progress),0)/children.length);
    if(tasks.find(x=>x.id===t.parent_id)?.progress!==avg(old))throw Error("그룹 실적 변경 "+w);
    await tx.execute(sql`UPDATE wbs_tasks SET progress=${avg(value)},updated_at=${now} WHERE id=${t.parent_id}`);
    await log("DEMO_ACTUAL_UPDATED","TASK",t.id,{old,value,actualId:a.id});
  }
  if(!apply)return result;
  const columns=new Set((await read(sql`SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='deliverables'`)).map(c=>c.column_name));
  for(const d of reports){
    const t=task(d.wbs),data=await render(d,t.planned_end);
    const id=key(d.number),version=randomUUID(),file=d.number+"_"+d.title+".pdf";
    const path=pid+"/"+id+"/rev-01-"+version+"-"+file;
    const stamp=Math.min(now,Date.parse(t.planned_end+"T15:00:00+09:00")/1000);
    const base={project_id:pid,task_id:t.id,file_key:path,created_at:stamp};
    const extra=Object.fromEntries(Object.entries({source:"ad_hoc",created_by:user,document_kind:"document",owner_user_id:user}).filter(([k])=>columns.has(k)));
    written.push(path);
    await files.put(path,new Blob([data]),{httpMetadata:{contentType:"application/pdf"},customMetadata:{originalName:file,deliverableName:d.title,revision:"1"}});
    const stored=await files.get(path);
    if(!stored||!Buffer.from(await new Response(stored.body).arrayBuffer()).equals(data))throw Error("파일 확인 실패 "+file);
    await insert("deliverables",{...base,...extra,id,name:d.title,category:d.category,required:0,status:"submitted",version:"Rev.01",updated_at:stamp});
    await insert("deliverable_versions",{...base,id:version,deliverable_id:id,revision:1,file_name:file,file_size:data.length,content_type:"application/pdf",note:"[시연] "+d.decision,created_by:user});
    await log("DELIVERABLE_REVISION_ADDED","DELIVERABLE",id,{taskId:t.id,versionId:version,revision:1,fileName:file});
  }
  for(const [w,issue_type,severity,status,offset,title,desc,note] of cases){
    const id=key("case/"+title),task_id=task(w).id,description="[시연] "+desc;
    await insert("project_issues",{id,project_id:pid,task_id,issue_type,title,description,severity,status,owner_user_id:user,due_date:day(offset),created_by:user,...audit});
    const action=(action,note,created_at)=>insert("project_issue_actions",{id:randomUUID(),issue_id:id,project_id:pid,action,note,actor_user_id:user,created_at});
    await action("CREATED",description,now-(note?1:0));
    if(note)await action("STATUS_"+status.toUpperCase(),note,now);
    await log("PROJECT_ISSUE_CREATED","PROJECT_ISSUE",id,{taskId:task_id,issueType:issue_type,title,status});
  }
  await log("DUOTITE_DEMO_POPULATED","PROJECT",pid,result,marker);
  committing=true;
  return result;
 })}catch(e){
  // An ambiguous commit must never leave committed revisions without files.
  if(!committing)for(const path of written)await files.delete(path).catch(()=>console.warn("임시 파일 확인",path));
  throw e;
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [email,flag,...rest]=process.argv.slice(2);
 if(!email||rest.length||(flag!==undefined&&flag!=="--apply"))throw Error("EMAIL [--apply]");
 if(existsSync(".env"))process.loadEnvFile(".env");
 if(!process.env.DATABASE_URL)throw Error("DATABASE_URL 필요");
 const client=new pg.Client({connectionString:process.env.DATABASE_URL});
 await client.connect();
 try{console.log(flag?"등록 결과":"미리보기",await populate(drizzle(client),email,flag==="--apply"))}
 finally{await client.end()}
}
