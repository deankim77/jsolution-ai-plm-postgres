import {sql} from "drizzle-orm";
import {getDb} from "./index";
import {projectCategoryResolver} from "../lib/deliverable-standard";

export async function projectStandardResolver(companyId: string) {
  const result = await getDb().execute<{code: string; label: string}>(sql`
    SELECT code, label FROM common_codes
    WHERE company_id = ${companyId} AND group_code = 'DELIVERABLE_STANDARD' AND enabled = 1
  `);
  return projectCategoryResolver(result.rows);
}
