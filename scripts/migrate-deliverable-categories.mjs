import pg from "pg";
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {standardResolver} from "../lib/deliverable-standard.ts";

const groupKey = row => JSON.stringify([row.category,row.name]);

export function groupPending(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = groupKey(row);
    if (!groups.has(key)) groups.set(key,{category:row.category,name:row.name,count:0,to:""});
    groups.get(key).count++;
  }
  return [...groups.values()].sort((a,b)=>b.count-a.count);
}

export function reviewedRows(review) {
  const byGroup = new Map();
  const counts = new Map(groupPending(review.pending).map(group=>[groupKey(group),group.count]));
  for (const group of review.pendingGroups ?? []) {
    if (!group.to) continue;
    const key = groupKey(group);
    if (counts.get(key)!==group.count || byGroup.has(key)) throw Error("검토 그룹 확인 필요 "+group.name);
    byGroup.set(key,group.to);
  }
  return review.pending.map(row=>({...row,to:row.to || byGroup.get(groupKey(row))})).filter(row=>row.to);
}

export async function migrate(db, email, {apply=false, review, rollback, save}={}) {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  try {
    const companies = (await db.query("SELECT DISTINCT company_id FROM users WHERE lower(email)=lower($1)",[email])).rows;
    if(companies.length!==1 || !companies[0].company_id) throw Error("회사 식별 실패");
    const company = companies[0].company_id;
    const snapshot = rollback || review;
    if(snapshot && (snapshot.company!==company || snapshot.format!==1)) throw Error("회사 또는 파일 형식 오류");
    const standards = (await db.query("SELECT code,label FROM common_codes WHERE company_id=$1 AND group_code='DELIVERABLE_STANDARD' AND enabled=1",[company])).rows;
    const valid = new Set(standards.map(s=>s.code));
    if(!rollback && (!valid.size || valid.size!==standards.length)) throw Error("시스템 설정에서 표준 산출물 등록 및 코드 중복을 확인하세요.");
    const resolve = standardResolver(standards);
    const rows = (await db.query("SELECT d.id,d.project_id,p.code AS project_code,d.category,d.name,d.updated_at FROM deliverables d JOIN projects p ON p.id=d.project_id WHERE p.company_id=$1 ORDER BY d.project_id,d.id",[company])).rows;
    const current = new Map(rows.map(d=>[d.id,d]));
    const changes=[], pending=[];
    let unchanged=0;
    if(snapshot) {
      if(rollback && !rollback.applied) throw Error("적용 백업이 필요합니다.");
      const selected = rollback ? rollback.changes : reviewedRows(review);
      const seen=new Set();
      for(const item of selected) {
        const d=current.get(item.id);
        if(!d || seen.has(item.id) || d.project_id!==item.project_id || d.name!==item.name || d.updated_at!==item.updated_at ||
          d.category!==(rollback?item.to:item.category) || (!rollback && !valid.has(item.to))) throw Error("검토 이후 변경 또는 잘못된 코드 "+item.id);
        seen.add(d.id);
        changes.push({...d,to:rollback?item.category:item.to});
      }
    } else {
      for(const d of rows) {
        if(valid.has(d.category)) {unchanged++;continue}
        const to=resolve(d.category,d.name);
        if(to) changes.push({...d,to});
        else pending.push({...d,to:""});
      }
    }
    const report={format:1,company,applied:apply,unchanged,pendingGroups:groupPending(pending),changes,pending,standards};
    if(apply && changes.length) {
      for(const row of changes) {
        const result=await db.query("UPDATE deliverables d SET category=$1 WHERE d.id=$2 AND d.project_id=$3 AND d.category IS NOT DISTINCT FROM $4 AND EXISTS (SELECT 1 FROM projects p WHERE p.id=d.project_id AND p.company_id=$5) RETURNING d.id",[row.to,row.id,row.project_id,row.category,company]);
        if(result.rows.length!==1) throw Error("변경 실패 "+row.id);
      }
    }
    if(save) await save(report);
    else if(apply) throw Error("백업 저장 경로가 필요합니다.");
    await db.query(apply?"COMMIT":"ROLLBACK");
    return report;
  } catch(error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [email,...args]=process.argv.slice(2);
  const apply=args[0]==="--apply";
  if(apply) args.shift();
  if(!email || (args.length && (args.length!==2 || !["--review","--rollback"].includes(args[0]))))
    throw Error("node scripts/migrate-deliverable-categories.mjs EMAIL [--apply] [--review FILE | --rollback FILE]");
  if(!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
  if(!process.env.DATABASE_URL) throw Error("DATABASE_URL이 필요합니다.");
  const options=args.length?{[args[0].slice(2)]:JSON.parse(readFileSync(args[1],"utf8"))}:{};
  const db=new pg.Client({connectionString:process.env.DATABASE_URL});
  const file=join(homedir(),"deliverables-"+(apply?"backup-":"preview-")+Date.now()+".json");
  await db.connect();
  try {
    const report=await migrate(db,email,{...options,apply,save:data=>writeFileSync(file,JSON.stringify(data,null,2),{flag:"wx",mode:0o600})});
    console.log(apply?"적용 완료":"미리보기", {company:report.company,changes:report.changes.length,pending:report.pending.length,groups:report.pendingGroups.length,unchanged:report.unchanged,file});
  } finally {await db.end()}
}
