import {contextErrorResponse,requireProjectAccess,resolveRequestContext} from "../../../../db/request-context";
import {getLegacyDbCompat} from "../../../../db/postgres-d1-compat";
import {deleteProject} from "../../../../services/project-deletion-service";

export async function DELETE(request:Request,{params}:{params:Promise<{projectId:string}>}){
  try{
    const {projectId}=await params;
    const db=getLegacyDbCompat();
    const context=await resolveRequestContext(request,db);
    const access=await requireProjectAccess(db,context,projectId);
    return Response.json(await deleteProject(context,projectId,access));
  }catch(reason){
    const known=contextErrorResponse(reason);
    if(known)return known;
    console.error("Project deletion failed",reason);
    const error=reason as {code?:string;cause?:{code?:string}}|null;
    if((error?.cause?.code??error?.code)==="23503"){
      return Response.json({error:"다른 업무에서 이 프로젝트의 자료를 참조하고 있어 삭제할 수 없습니다. 연결된 문서와 워크플로우를 확인해 주세요."},{status:409});
    }
    return Response.json({error:"프로젝트 삭제 처리 중 오류가 발생했습니다. 프로젝트 목록과 서버 로그를 확인해 주세요."},{status:500});
  }
}
