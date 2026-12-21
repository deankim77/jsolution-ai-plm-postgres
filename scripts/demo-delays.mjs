// One-time fixture for the 2026-12-21 demo. No changes to baselines, gates or templates.
import {randomUUID} from "node:crypto";
import {existsSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {sql} from "drizzle-orm";
import {drizzle} from "drizzle-orm/node-postgres";
import pg from "pg";
import {code as sx} from "./sylfirm-x-plan.mjs";
import {code as duo} from "./duotite-plan.mjs";

const cases=[
  [sx,"3.3","PW·CW 모드 표시와 이벤트 로그 대조",70,70,"2026-12-17","재연결 후 모드 변경 로그 누락",
    "재연결 시 모드 변경 로그 3건 누락","SW 담당자가 기록 오류를 수정하고 화면 캡처 3건과 재시험 로그를 대조한다."],
  [sx,"3.4","핸드피스 연결 상태와 팁 인식 기록 검토",45,45,"2026-12-18","SX-B02 팁 라벨 개정 기호 차이",
    "SX-B02 라벨 확인 및 추가 시료 입고 지연","구매팀이 입고일을 재확인하고 개발팀이 개정 라벨과 팁 인식 기록을 다시 대조한다."],
  [duo,"4.2","본체·핸드피스 시제품 조립 및 식별",30,60,"2026-12-18","Pen 케이블 개정 표기 불일치",
    "개정 표기 불일치로 외주 Pen 케이블 입고 지연","본체와 Basic을 먼저 조립하고 협력사 개정표 확인 후 Pen 조립과 식별 검사를 마친다."],
  [duo,"9.1","식약처 · 시험성적서와 신청 모델 대조",32,80,"2026-12-18","시험소 시료명에 Pen 모델 코드 누락",
    "시험기관의 Pen 모델 코드 보완자료 회신 지연","국내 인허가 담당자가 정정본을 확보해 DT-08 모델 대조표와 교차 검토한다."]
];

export async function applyDelays(db,email,apply=false){
  return db.transaction(async tx=>{
    const read=async query=>(await tx.execute(query)).rows;
    const one=async(query,label)=>{
      const rows=await read(query);
      if(rows.length!==1)throw Error(label+" 확인 필요 ("+rows.length+"건)");
      return rows[0];
    };
    const actor=await one(sql`SELECT id FROM users WHERE company_id='company-jsolution'
      AND lower(email)=lower(${email}) AND status='active'`,"시연 계정");
    const now=Math.floor(Date.now()/1000), result=[];
    for(const [code,w,name,old,progress,end,title,reason,plan] of cases){
      const label=code+" "+w;
      const t=await one(sql`SELECT t.* FROM projects p JOIN wbs_tasks t ON t.project_id=p.id
        JOIN project_members m ON m.project_id=p.id AND m.user_id=${actor.id}
        WHERE p.company_id='company-jsolution' AND p.code=${code} AND t.wbs_code=${w}
        AND t.name=${name} AND t.task_type='normal' AND t.kind='task' FOR UPDATE OF t`,label);
      const marker="DEMO_DELAY_20261221";
      if((await read(sql`SELECT id FROM audit_logs WHERE entity_id=${t.id} AND action=${marker}`)).length){
        result.push({label,status:"이미 적용"});continue;
      }
      if(!t.planned_start||t.planned_start>end||t.planned_end<"2026-12-21"||t.progress!==old||t.status!=="active"||!t.assignee_user_id)
        throw Error(label+" 기존 일정·실적 변경 감지, 전체 취소");
      const actual=await one(sql`SELECT * FROM task_actuals WHERE task_id=${t.id} AND project_id=${t.project_id} FOR UPDATE`,label+" 실적");
      if(actual.progress!==old||actual.completed||!actual.work_note?.startsWith("[시연]"))throw Error(label+" 실적 확인 필요");
      const issue=await one(sql`SELECT id FROM project_issues WHERE project_id=${t.project_id} AND task_id=${t.id}
        AND issue_type='issue' AND title=${title} AND status IN ('open','in_progress') AND description LIKE '[시연]%' FOR UPDATE`,label+" 이슈");
      const days=await one(sql`SELECT count(*)::int AS n FROM generate_series(${t.planned_start}::date,${end}::date,interval '1 day') d
        WHERE extract(isodow FROM d)<=5`,label);
      result.push({label,name,end,progress,reason,plan});
      if(!apply)continue;
      const note="[시연] 지연 사유: "+reason+" / 조치 계획: "+plan;
      await tx.execute(sql`UPDATE wbs_tasks SET planned_end=${end},duration_days=${days.n},progress=${progress},updated_at=${now} WHERE id=${t.id}`);
      if(old!==progress)await tx.execute(sql`UPDATE wbs_tasks SET progress=(SELECT floor(avg(progress))::int FROM wbs_tasks WHERE parent_id=${t.parent_id}),updated_at=${now}
        WHERE id=${t.parent_id} AND project_id=${t.project_id} AND kind='summary'`);
      await tx.execute(sql`INSERT INTO task_actuals(id,project_id,task_id,user_id,actual_date,actual_hours,progress,work_note,completed,created_at,updated_at)
        VALUES(${randomUUID()},${t.project_id},${t.id},${t.assignee_user_id},'2026-12-21',0,${progress},${note},0,${now},${now})`);
      await tx.execute(sql`UPDATE project_issues SET description=description||E'\\n'||${note},updated_at=${now} WHERE id=${issue.id}`);
      await tx.execute(sql`INSERT INTO project_issue_actions(id,project_id,issue_id,action,note,actor_user_id,created_at)
        VALUES(${randomUUID()},${t.project_id},${issue.id},'COMMENT',${note},${actor.id},${now})`);
      const detail=JSON.stringify({projectId:t.project_id,w,oldEnd:t.planned_end,oldDays:t.duration_days,old,end,progress,issueId:issue.id});
      await tx.execute(sql`INSERT INTO audit_logs(id,company_id,actor_user_id,action,entity_type,entity_id,detail,created_at)
        VALUES(${randomUUID()},'company-jsolution',${actor.id},${marker},'TASK',${t.id},${detail},${now})`);
    }
    return result;
  });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [email,flag,...extra]=process.argv.slice(2);
  if(!email||extra.length||(flag!==undefined&&flag!=="--apply"))throw Error("EMAIL [--apply]");
  if(existsSync(".env"))process.loadEnvFile(".env");
  if(!process.env.DATABASE_URL)throw Error("DATABASE_URL 필요");
  const client=new pg.Client({connectionString:process.env.DATABASE_URL});
  await client.connect();
  try{console.log(flag?"적용 결과":"미리보기",await applyDelays(drizzle(client),email,flag==="--apply"))}
  finally{await client.end()}
}
