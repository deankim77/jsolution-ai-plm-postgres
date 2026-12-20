import {sql} from "drizzle-orm";
import {getDb} from "../index";

type Project = {id:string;code:string;name:string;status:string};
type LockCheck = (project:Project|null) => void;
const files = [
  ["deliverables","file_key"], ["deliverable_versions","file_key"],
  ["deliverable_versions","preview_file_key"], ["project_documents","file_key"],
  ["issue_attachments","file_key"], ["workflow_source_attachments","file_key"],
] as const;

// Child rows must go first. Never remove shared part masters, BOM structures or templates.
const byProject = [
  "design_change_requests","quality_cases","workflow_source_attachments","workflow_instances",
  "issue_attachments","project_issue_actions","deliverable_reviews","deliverable_versions",
  "project_gate_decisions","project_baselines","task_actuals","user_notifications",
  "project_cost_entries","project_cost_budgets","project_cost_bom_roots","project_cost_profiles",
  "project_part_costs","part_cost_history","deliverables","project_issues","project_documents",
  "project_meetings","project_profiles","project_shares","wbs_tasks","user_roles","project_roles","project_members",
] as const;

export function deleteProjectRecords(companyId:string, projectId:string, userId:string, adminDelete:boolean, check:LockCheck){
  return getDb().transaction(async tx=>{
    const locked=await tx.execute<Project>(sql`
      SELECT id,code,name,status FROM projects
      WHERE company_id=${companyId} AND id=${projectId} FOR UPDATE`);
    const project=locked.rows[0];
    check(project??null);
    if(!project)throw new Error("Missing locked project");

    // Some installations predate optional workflow and preview tables.
    const metadata=await tx.execute<{table_name:string;column_name:string}>(sql`
      SELECT table_name,column_name FROM information_schema.columns
      WHERE table_schema=current_schema() AND column_name IN
        ('project_id','company_id','workflow_id','source_id','baseline_id','file_key','preview_file_key')`);
    const columns=new Set(metadata.rows.map(row=>row.table_name+"."+row.column_name));
    const has=(table:string,column:string)=>columns.has(table+"."+column);
    const scope=(table:string)=>has(table,"company_id")
      ? sql`project_id=${projectId} AND company_id=${companyId}` : sql`project_id=${projectId}`;

    // Collect only files that no other project or standalone record still references.
    const refs=files.filter(([table,key])=>has(table,key)&&has(table,"project_id")).map(([table,key])=>
      sql`SELECT ${sql.identifier(key)} AS file_key, (${scope(table)}) AS owned
          FROM ${sql.identifier(table)} WHERE ${sql.identifier(key)} IS NOT NULL`);
    const keys=refs.length?(await tx.execute<{file_key:string}>(sql`
      SELECT file_key FROM (${sql.join(refs,sql` UNION ALL `)}) AS refs
      WHERE file_key<>'' GROUP BY file_key HAVING bool_and(owned IS TRUE)`)).rows.map(row=>row.file_key):[];

    for(const table of ["workflow_source_drawing_links","workflow_source_part_links"]){
      if(!has(table,"source_id"))continue;
      for(const [source,type] of [["design_change_requests","ECR"],["quality_cases","QUALITY"]]){
        if(!has(source,"project_id"))continue;
        await tx.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE company_id=${companyId}
          AND source_type=${type} AND source_id IN (SELECT id FROM ${sql.identifier(source)} WHERE ${scope(source)})`);
      }
    }
    if(has("workflow_instances","project_id")){
      for(const table of ["workflow_step_documents","workflow_step_document_rules","workflow_history","workflow_instance_steps","workflow_instance_deliverables"]){
        if(has(table,"workflow_id"))await tx.execute(sql`DELETE FROM ${sql.identifier(table)}
          WHERE workflow_id IN (SELECT id FROM workflow_instances WHERE ${scope("workflow_instances")})`);
      }
    }
    if(has("project_baseline_tasks","baseline_id") && has("project_baselines","project_id")){
      await tx.execute(sql`DELETE FROM project_baseline_tasks WHERE baseline_id IN
        (SELECT id FROM project_baselines WHERE project_id=${projectId})`);
    }
    for(const table of byProject){
      if(has(table,"project_id"))await tx.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE ${scope(table)}`);
    }
    const deleted=await tx.execute(sql`DELETE FROM projects WHERE id=${projectId} AND company_id=${companyId} RETURNING id`);
    if(deleted.rows.length!==1)throw new Error("Project deletion did not affect exactly one row");
    const {name,code,status}=project;
    const detail={name,code,status,adminDelete,fileCount:keys.length};
    await tx.execute(sql`INSERT INTO audit_logs (id,company_id,actor_user_id,action,entity_type,entity_id,detail,created_at)
      VALUES (${crypto.randomUUID()},${companyId},${userId},'PROJECT_DELETED','PROJECT',${projectId},
        ${JSON.stringify(detail)},${Math.floor(Date.now()/1000)})`);
    return {keys,detail};
  });
}
