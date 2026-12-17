import {sql} from "drizzle-orm";
import {getDb} from "./index";
import type {Activity} from "../lib/wbs-references";

export async function readGateActivities(companyId:string,projectId:string){
  const result=await getDb().execute<Activity>(sql`
    SELECT t.id,t.name,t.wbs_code AS "wbsCode",t.task_type AS "taskType",t.status,
      (SELECT count(*)::int FROM project_issues i WHERE i.project_id=t.project_id AND i.task_id=t.id
        AND i.status NOT IN ('resolved','closed','completed')) AS issues,
      ARRAY(SELECT d.name FROM deliverables d WHERE d.project_id=t.project_id AND d.task_id=t.id AND d.required=1
        AND d.status NOT IN ('approved','completed') ORDER BY d.created_at) AS missing
    FROM wbs_tasks t JOIN projects p ON p.id=t.project_id
    WHERE p.company_id=${companyId} AND t.project_id=${projectId} AND t.kind='task' ORDER BY t.sort_order`);
  return result.rows;
}
