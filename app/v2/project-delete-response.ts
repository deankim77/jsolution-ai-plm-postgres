// Never infer a destructive operation succeeded from HTTP status alone.
export async function readProjectDeleteResponse(response:Response, projectId:string){
  const result=await response.json().catch(()=>null);
  if(!response.ok || result?.ok!==true || result.projectId!==projectId){
    const error=typeof result?.error==="string" && result.error.trim()
      ? result.error
      : `삭제 결과를 확인할 수 없습니다(HTTP ${response.status}). 프로젝트 목록을 새로고침해 확인해 주세요.`;
    return {ok:false,error} as const;
  }
  const failedFiles=Number.isSafeInteger(result.failedFiles) && result.failedFiles>0 ? Number(result.failedFiles) : 0;
  return {ok:true,failedFiles} as const;
}
