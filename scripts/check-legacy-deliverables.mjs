import pg from "pg";
import {existsSync} from "node:fs";
import {pathToFileURL} from "node:url";

export async function checkLegacy(db,email) {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const companies=(await db.query("SELECT DISTINCT company_id FROM users WHERE lower(email)=lower($1)",[email])).rows;
    if(companies.length!==1 || !companies[0].company_id) throw Error("회사 식별 실패");
    const company=companies[0].company_id;
    const query=async sql=>(await db.query(sql,[company])).rows;
    const legacy=await query("SELECT id,code,label FROM common_codes WHERE company_id=$1 AND group_code='DELIVERABLE_CATEGORY'");
    const values=new Set(legacy.flatMap(r=>[r.id,r.code,r.label]).filter(Boolean));
    const report={company,legacyRows:legacy.length};
    function matches(value) {
      if(typeof value==="string") return values.has(value.trim());
      return value!==null && typeof value==="object" && Object.values(value).some(matches);
    }
    for(const [key,sql] of Object.entries({
      deliverables:"SELECT d.category FROM deliverables d JOIN projects p ON p.id=d.project_id WHERE p.company_id=$1",
      projectDocuments:"SELECT d.category FROM project_documents d JOIN projects p ON p.id=d.project_id WHERE p.company_id=$1",
      workflowTemplates:"SELECT document_category AS category FROM workflow_templates WHERE company_id=$1"
    })) report[key]=(await query(sql)).filter(row=>matches(row.category)).length;

    // Count exact string matches in historical JSON separately. These are candidates, not foreign keys.
    report.historyCandidates={};
    report.unreadable=0;
    for(const [key,sql] of Object.entries({
      projectSnapshots:"SELECT template_snapshot AS definition FROM projects WHERE company_id=$1",
      templateVersions:"SELECT v.definition FROM template_versions v JOIN templates t ON t.id=v.template_id WHERE t.company_id=$1",
      workflowVersions:"SELECT v.definition FROM workflow_template_versions v JOIN workflow_templates t ON t.id=v.template_id WHERE t.company_id=$1"
    })) {
      report.historyCandidates[key]=0;
      for(const {definition} of await query(sql)) {
        if(!definition) continue;
        try {
          if(matches(typeof definition==="string"?JSON.parse(definition):definition)) report.historyCandidates[key]++;
        } catch {report.unreadable++}
      }
    }
    return report;
  } finally {await db.query("ROLLBACK")}
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  if(!process.argv[2]) throw Error("node scripts/check-legacy-deliverables.mjs EMAIL");
  if(!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
  if(!process.env.DATABASE_URL) throw Error("DATABASE_URL이 필요합니다.");
  const db=new pg.Client({connectionString:process.env.DATABASE_URL});
  await db.connect();
  try {console.log(await checkLegacy(db,process.argv[2]))} finally {await db.end()}
}
