import {canManageProject,RequestContextError,type RequestContext} from "../db/request-context";
import {deleteProjectRecords} from "../db/repositories/project-deletion-repository";
import {invalidateProjectMaster} from "../lib/project-master-cache";
import {getStorageAdapter} from "../lib/storage-adapter";

export async function deleteProject(context:RequestContext,projectId:string,access:{projectRole?:string;isAdmin:boolean}){
  if(!canManageProject(context,access.projectRole))throw new RequestContextError("프로젝트를 삭제할 권한이 없습니다.",403);
  const storage=getStorageAdapter();
  const {keys,detail}=await deleteProjectRecords(context.companyId,projectId,context.userId,access.isAdmin,project=>{
    if(!project)throw new RequestContextError("프로젝트를 찾을 수 없습니다.",404);
    if(project.code==="SYS-DOCUMENT-LIBRARY")throw new RequestContextError("시스템 문서 보관함은 삭제할 수 없습니다.",403);
    if(!access.isAdmin && project.status!=="preparing")throw new RequestContextError("PM 또는 PL은 준비 중인 프로젝트만 삭제할 수 있습니다.",409);
  });
  invalidateProjectMaster(context.companyId);
  // Never remove binaries before the transaction has committed.
  let failedFiles=0;
  for(let i=0;i<keys.length;i+=16){
    const results=await Promise.allSettled(keys.slice(i,i+16).map(async key=>storage.delete(key)));
    results.forEach((result,j)=>{
      if(result.status==="rejected"){
        failedFiles++;
        console.error("Project file cleanup failed",projectId,keys[i+j],result.reason);
      }
    });
  }
  return {ok:true,projectId,...detail,failedFiles};
}
