import pg from "pg";
import {existsSync,readFileSync,writeFileSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {legacyCategories,projectCategoryResolver} from "../lib/deliverable-standard.ts";

const group="DELIVERABLE_CATEGORY";
const expected=new Set(legacyCategories.map(([code])=>code));
function verifyCodes(rows,company) {
  if(rows.length!==26 || new Set(rows.map(r=>r.code)).size!==26 ||
    rows.some(r=>r.company_id!==company || r.group_code!==group || !expected.has(r.code)))
    throw Error("기존 26개 코드 목록이 달라 작업을 중단했습니다.");
}

export async function retire(db,email,{apply=false,restore,save}={}) {
  await db.query(apply?"BEGIN":"BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const query=async(sql,args=[])=>(await db.query(sql,args)).rows;
  try {
    if(apply) {
      await db.query("SET LOCAL lock_timeout='5s'");
      await db.query("LOCK TABLE common_codes, projects, project_documents, deliverables, workflow_templates, workflow_instances IN SHARE ROW EXCLUSIVE MODE");
    }
    const companies=await query("SELECT DISTINCT company_id FROM users WHERE lower(email)=lower($1)",[email]);
    const company=companies[0]?.company_id;
    if(companies.length!==1 || company!=="company-jsolution") throw Error("대상 회사 확인 실패");
    const codes=await query("SELECT * FROM common_codes WHERE company_id=$1 AND group_code=$2 ORDER BY code",[company,group]);
    const update=async(doc,from,to)=>{
      const rows=await query(`UPDATE project_documents d SET category=$1 FROM projects p
        WHERE p.id=d.project_id AND p.company_id=$2 AND d.id=$3 AND d.project_id=$4
        AND d.category=$5 AND d.updated_at=$6 AND d.title=$7 RETURNING d.id`,
        [to,company,doc.id,doc.project_id,from,doc.updated_at,doc.title]);
      if(rows.length!==1) throw Error("대상 문서 변경 감지");
    };
    if(restore) {
      if(codes.length || restore.company!==company || restore.format!=="legacy-category-v1") throw Error("복구 대상 불일치");
      verifyCodes(restore.codes,company);
      const {doc,to}=restore;
      if(!restore.codes.some(r=>[r.id,r.code,r.label].includes(doc.category.trim()))) throw Error("원본 분류 확인 실패");
      const match=await query("SELECT d.id FROM project_documents d JOIN projects p ON p.id=d.project_id WHERE p.company_id=$1 AND d.id=$2 AND d.category=$3 AND d.updated_at=$4 AND d.title=$5 AND d.project_id=$6",[company,doc.id,to,doc.updated_at,doc.title,doc.project_id]);
      if(match.length!==1) throw Error("복구 전 문서 변경 감지");
      if(apply) {
        await db.query("INSERT INTO common_codes SELECT * FROM json_populate_recordset(NULL::common_codes,$1::json)",[JSON.stringify(restore.codes)]);
        await update(doc,to,doc.category);
      }
      await db.query(apply?"COMMIT":"ROLLBACK");
      return {company,restoreCodes:26,restoreDocuments:1};
    }
    if(!codes.length) {
      await db.query("ROLLBACK");
      return {company,legacyRows:0,deleted:0,changed:0};
    }
    verifyCodes(codes,company);
    const refs=[...new Set(codes.flatMap(r=>[r.id,r.code,r.label]))];
    const checkRefs=async()=>{
      const [counts]=await query(`SELECT
        (SELECT count(*)::int FROM deliverables d JOIN projects p ON p.id=d.project_id WHERE p.company_id=$1 AND trim(d.category)=ANY($2::text[])) AS outputs,
        (SELECT count(*)::int FROM workflow_templates WHERE company_id=$1 AND trim(document_category)=ANY($2::text[])) AS workflows,
        (SELECT count(*)::int FROM project_documents d JOIN projects p ON p.id=d.project_id WHERE p.company_id=$1 AND trim(d.category)=ANY($2::text[])) AS docs`,[company,refs]);
      if(counts.outputs || counts.workflows) throw Error("산출물 또는 워크플로우에 기존 코드가 남아 있습니다.");
      return counts.docs;
    };
    if(await checkRefs()!==1) throw Error("기존 코드 연결 문서가 1건이 아닙니다.");
    const [doc]=await query(`SELECT d.id,d.project_id,p.code AS project_code,d.title,d.category,d.updated_at
      FROM project_documents d JOIN projects p ON p.id=d.project_id
      WHERE p.company_id=$1 AND trim(d.category)=ANY($2::text[])`,[company,refs]);
    const linked=await query(`SELECT DISTINCT d.category FROM workflow_instances w
      LEFT JOIN deliverables d ON d.id=w.main_deliverable_id AND d.project_id=w.project_id
      WHERE w.company_id=$1 AND w.project_id=$2 AND w.official_document_id=$3 AND w.main_deliverable_id IS NOT NULL`,[company,doc.project_id,doc.id]);
    const standards=await query("SELECT code,label FROM common_codes WHERE company_id=$1 AND group_code='DELIVERABLE_STANDARD' AND enabled=1",[company]);
    const original=codes.filter(r=>[r.id,r.code,r.label].includes(doc.category.trim()));
    if(original.length!==1 || linked.length>1) throw Error("문서 분류가 모호합니다.");
    const to=linked.length ? linked[0].category : projectCategoryResolver(standards)(original[0].code,doc.title);
    if(!to || refs.includes(to) || standards.filter(s=>s.code===to).length!==1) throw Error("대상 표준 코드 확인 실패");
    const report={company,project:doc.project_code,title:doc.title,from:doc.category,to,source:linked.length?"workflow":"category",changed:1,deleted:26};
    if(apply) {
      if(!save) throw Error("백업이 필요합니다.");
      await save({format:"legacy-category-v1",company,codes,doc,to});
      await update(doc,doc.category,to);
      if(await checkRefs()!==0) throw Error("이관 검증 실패");
      const deleted=await query("DELETE FROM common_codes WHERE company_id=$1 AND group_code=$2 AND id=ANY($3::text[]) RETURNING id",[company,group,codes.map(r=>r.id)]);
      const remaining=await query("SELECT id FROM common_codes WHERE company_id=$1 AND group_code=$2",[company,group]);
      const verified=await query("SELECT id FROM project_documents WHERE id=$1 AND project_id=$2 AND category=$3",[doc.id,doc.project_id,to]);
      if(deleted.length!==26 || remaining.length || verified.length!==1) throw Error("이관 또는 삭제 건수 불일치");
    }
    await db.query(apply?"COMMIT":"ROLLBACK");
    return report;
  } catch(err) {
    await db.query("ROLLBACK");
    throw err;
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [email,...args]=process.argv.slice(2);
  const apply=args[0]==="--apply";
  if(apply) args.shift();
  if(!email || (args.length && (args.length!==2 || args[0]!=="--restore"))) throw Error("EMAIL [--apply] [--restore FILE]");
  const restore=args.length?JSON.parse(readFileSync(args[1],"utf8")):undefined;
  if(args.length && !restore) throw Error("백업 파일 오류");
  if(!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
  if(!process.env.DATABASE_URL) throw Error("DATABASE_URL이 필요합니다.");
  const db=new pg.Client({connectionString:process.env.DATABASE_URL});
  await db.connect();
  try {
    let backup;
    const report=await retire(db,email,{apply,restore,save:data=>{
      backup=join(homedir(),"legacy-category-backup-"+Date.now()+".json");
      writeFileSync(backup,JSON.stringify(data,null,2),{mode:0o600,flag:"wx",flush:true});
    }});
    console.log(apply?"적용 완료":"미리보기",report,backup||"");
  } finally {await db.end()}
}
