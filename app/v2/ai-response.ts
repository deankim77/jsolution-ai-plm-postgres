export function isAiFailureNotice(content:string) {
  return /질문은 (?:MY AI 대화에 )?저장되었습니다\.$/.test(content.trim());
}

export async function readAiResponse(response:Response) {
  const data=await response.json().catch(()=>null);
  if(data && typeof data==="object" && !Array.isArray(data))return data;
  const message=response.redirected||response.status===401?"로그인 상태를 확인해 주세요."
    :[502,504,524].includes(response.status)?"AI 서버 연결이 끊겼습니다. MY AI HOME에서 저장 여부를 확인해 주세요."
    :"AI 서비스에서 올바른 응답을 받지 못했습니다.";
  throw new Error(`${message} (HTTP ${response.status})`);
}
