import {gateOriginResolver} from "../lib/project-gate-process";
import {readReferences} from "../lib/wbs-references";
import {sql} from "drizzle-orm";
import {getDb} from "./index";
import type {Activity} from "../lib/wbs-references";

export async function readGateActivities(companyId:string,projectId:string){
  const result=await getDb().execute<Activity & {parentId:string|null}>(sql`
    SELECT t.id,t.parent_id AS "parentId",t.name,t.wbs_code AS "wbsCode",t.task_type AS "taskType",t.status,
      (SELECT count(*)::int FROM project_issues i WHERE i.project_id=t.project_id AND i.task_id=t.id
        AND i.status NOT IN ('resolved','closed','completed')) AS issues,
      ARRAY(SELECT d.name FROM deliverables d WHERE d.project_id=t.project_id AND d.task_id=t.id AND d.required=1
        AND d.status NOT IN ('approved','completed') ORDER BY d.created_at) AS missing
    FROM wbs_tasks t JOIN projects p ON p.id=t.project_id
    WHERE p.company_id=${companyId} AND t.project_id=${projectId} AND t.kind='task' ORDER BY t.sort_order`);
  return result.rows;
}

export async function readGateTemplates(companyId:string,versionIds:string[]){
  if(!versionIds.length)return [];
  const result=await getDb().execute<{id:string;name:string;version:string;definition:string}>(sql`
    SELECT v.id,t.name,v.version,v.definition FROM template_versions v
    JOIN templates t ON t.id=v.template_id
    WHERE t.company_id=${companyId} AND v.id IN (${sql.join(versionIds.map(id=>sql`${id}`),sql`, `)})`);
  return result.rows;
}

// Resolve each project's native and inserted approvals in batches. Snapshots stay server-side.
export async function portfolioOrigins(companyId:string,ids:string[]){
  const resolvers=new Map<string,ReturnType<typeof gateOriginResolver>>();
  if(!ids.length)return resolvers;
  const result=await getDb().execute<{id:string;version:string;snapshot:string}>(sql`
    SELECT id,template_version_id AS version,template_snapshot AS snapshot FROM projects
    WHERE company_id=${companyId} AND id IN (${sql.join(ids.map(id=>sql`${id}`),sql`, `)})`);
  const projects=result.rows.map(p=>({...p,refs:readReferences(p.snapshot)}));
  const sources=new Set<string>();
  for(const p of projects)for(const refs of Object.values(p.refs))for(const ref of refs)if(ref.mode==="insert")sources.add(ref.source);
  const templates=await readGateTemplates(companyId,[...sources]);
  for(const p of projects){
    const resolve=gateOriginResolver(p.snapshot,p.refs,templates);
    resolvers.set(p.id,gate=>{
      const origin=resolve(gate);
      return origin.id==="base"&&(origin.version||origin.total||origin.name!=="기본 Gate")
        ?{...origin,id:"template:"+p.version}:origin;
    });
  }
  return resolvers;
}
