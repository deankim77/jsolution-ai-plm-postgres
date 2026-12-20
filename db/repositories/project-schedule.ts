import {and,eq} from "drizzle-orm";
import {getDb} from "../index";
import {projectsDb,wbsTasks,auditLogs} from "../schema";
import type {RequestContext} from "../request-context";

export type PlanUpdate={id:string;plannedStart:string;plannedEnd:string;durationDays?:number};
type ScheduleAudit={action:"SCHEDULE_UPDATED"|"WBS_SCHEDULE_UPDATED";entityId:string;detail:object};
export const planLocked="준비 상태의 프로젝트만 계획 일정을 변경할 수 있습니다.";

export async function savePreparingSchedule(context:RequestContext,projectId:string,updates:PlanUpdate[],audit:ScheduleAudit){
  return getDb().transaction(async tx=>{
    // Lock the project before any task writes so a concurrent start cannot split a cascade.
    const [project]=await tx.select({status:projectsDb.status}).from(projectsDb)
      .where(and(eq(projectsDb.companyId,context.companyId),eq(projectsDb.id,projectId))).for("update");
    if(project?.status!=="preparing")return false;
    const now=Math.floor(Date.now()/1000);
    for(const {id,plannedStart,plannedEnd,durationDays} of updates){
      const changed=await tx.update(wbsTasks).set({plannedStart,plannedEnd,durationDays,updatedAt:now})
        .where(and(eq(wbsTasks.id,id),eq(wbsTasks.projectId,projectId))).returning({id:wbsTasks.id});
      if(!changed.length)throw new Error("WBS 업무가 변경되었습니다. 새로고침 후 다시 시도해 주세요.");
    }
    await tx.update(projectsDb).set({updatedAt:now}).where(eq(projectsDb.id,projectId));
    await tx.insert(auditLogs).values({id:crypto.randomUUID(),companyId:context.companyId,actorUserId:context.userId,
      action:audit.action,entityType:audit.action==="SCHEDULE_UPDATED"?"PROJECT":"WBS_TASK",
      entityId:audit.entityId,detail:JSON.stringify(audit.detail),createdAt:now});
    return true;
  });
}
