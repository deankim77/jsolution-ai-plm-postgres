import {additions, approximate} from "./deliverable-approximate.mjs";
import {randomUUID} from "node:crypto";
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

export async function migrate(db, email, {apply=false, complete=false, review, rollback, save}={}) {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  try {
    const companies = (await db.query("SELECT DISTINCT company_id FROM users WHERE lower(email)=lower($1)",[email])).rows;
    if(companies.length!==1 || !companies[0].company_id) throw Error("회사 식별 실패");
    const company = companies[0].company_id;
    const snapshot = rollback || review;
    if(complete && snapshot) throw Error("전체 이관과 검토 또는 복구는 별도로 실행하세요.");
    if(snapshot && (snapshot.company!==company || snapshot.format!==1)) throw Error("회사 또는 파일 형식 오류");
    const standards = (await db.query("SELECT code,label FROM common_codes WHERE company_id=$1 AND group_code='DELIVERABLE_STANDARD' AND enabled=1",[company])).rows;
    const valid = new Set(standards.map(s=>s.code));
    if(!rollback && (!valid.size || valid.size!==standards.length)) throw Error("시스템 설정에서 표준 산출물 등록 및 코드 중복을 확인하세요.");
    const resolve = standardResolver(standards);
    const newStandards=[];
    const extraCodes=new Map();
    if(complete) {
      const all=(await db.query("SELECT code,label,enabled FROM common_codes WHERE company_id=$1 AND group_code='DELIVERABLE_STANDARD'",[company])).rows;
      for(const [code,label] of additions) {
        const matches=all.filter(s=>s.code===code || s.label===label);
        if(matches.length>1 || matches.some(s=>s.label!==label || !s.enabled)) throw Error("표준 코드 충돌 "+code);
        extraCodes.set(code,matches[0]?.code || code);
      }
    }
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
        else if(complete) {
          const candidate=approximate(d.name);
          const target=valid.has(candidate) || additions.has(candidate) ? candidate : "P01_REFERENCE";
          const code=extraCodes.get(target) || target;
          if(!valid.has(code)) {
            const label=additions.get(target);
            if(!label) throw Error("표준 미등록 "+target);
            newStandards.push({code,label});
            valid.add(code);
          }
          changes.push({...d,to:code,match:target==="P01_REFERENCE"?"reference":"approximate"});
        }
        else pending.push({...d,to:""});
      }
    }
    const report={format:1,company,applied:apply,unchanged,newStandards,pendingGroups:groupPending(pending),changes,pending,standards};
    if(apply && changes.length) {
      for(const {code,label} of newStandards) {
        const now=Math.floor(Date.now()/1000);
        await db.query("INSERT INTO common_codes (id,company_id,group_code,code,label,version,sort_order,enabled,created_at,updated_at) VALUES ($1,$2,'DELIVERABLE_STANDARD',$3,$4,1,$5,1,$6,$6)",[randomUUID(),company,code,label,500+[...additions.keys()].indexOf(code)*10,now]);
      }
      for(const row of changes) {
        const result=await db.query("UPDATE deliverables d SET category=$1 WHERE d.id=$2 AND d.project_id=$3 AND d.category IS NOT DISTINCT FROM $4 AND EXISTS (SELECT 1 FROM projects p WHERE p.id=d.project_id AND p.company_id=$5) RETURNING d.id",[row.to,row.id,row.project_id,row.category,company]);
        if(result.rows.length!==1) throw Error("변경 실패 "+row.id);
      }
    }
    if(complete && apply) {
      const missing=await db.query("SELECT d.id FROM deliverables d JOIN projects p ON p.id=d.project_id WHERE p.company_id=$1 AND NOT EXISTS (SELECT 1 FROM common_codes c WHERE c.company_id=p.company_id AND c.group_code='DELIVERABLE_STANDARD' AND c.enabled=1 AND c.code=d.category) LIMIT 1",[company]);
      if(missing.rows.length) throw Error("미이관 산출물 발견 "+missing.rows[0].id);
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
  const complete=args[0]==="--complete";
  if(complete) args.shift();
  const apply=args[0]==="--apply";
  if(apply) args.shift();
  if(!email || (args.length && (args.length!==2 || !["--review","--rollback"].includes(args[0]))))
    throw Error("node scripts/migrate-deliverable-categories.mjs EMAIL [--complete] [--apply] [--review FILE | --rollback FILE]");
  if(!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
  if(!process.env.DATABASE_URL) throw Error("DATABASE_URL이 필요합니다.");
  const options=args.length?{[args[0].slice(2)]:JSON.parse(readFileSync(args[1],"utf8"))}:{};
  const db=new pg.Client({connectionString:process.env.DATABASE_URL});
  const file=join(homedir(),"deliverables-"+(apply?"backup-":"preview-")+Date.now()+".json");
  await db.connect();
  try {
    const report=await migrate(db,email,{...options,complete,apply,save:data=>writeFileSync(file,JSON.stringify(data,null,2),{flag:"wx",mode:0o600})});
    console.log(apply?"적용 완료":"미리보기", {company:report.company,changes:report.changes.length,approximate:report.changes.filter(d=>d.match==="approximate").length,reference:report.changes.filter(d=>d.match==="reference").length,newStandards:report.newStandards.length,pending:report.pending.length,groups:report.pendingGroups.length,unchanged:report.unchanged,file});
  } finally {await db.end()}
}
