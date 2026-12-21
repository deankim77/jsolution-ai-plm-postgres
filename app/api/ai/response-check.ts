export class AiFailure extends Error { fileRejected=false; }

export function isSlideSummary(message:string) {
  return /(?:1|한)\s*장(?:의)?\s*(?:슬라이드|ppt)|(?:슬라이드|ppt)\s*(?:1|한)\s*장/i.test(message);
}

export function slideInstruction(message:string) {
  return isSlideSummary(message) ? "\n첫 줄은 ‘슬라이드 1: 제목’ 형식으로 쓰고, 선택한 자료별 핵심을 3~5개 항목으로 압축해 한 장만 작성하세요. 표지와 부록은 제외하세요." : "";
}

export async function requestAi(model:string, apiKey:string, input:unknown, limit:number, cacheKey:string) {
  const signal=AbortSignal.timeout(85000);
  const response=await fetch("https://api.openai.com/v1/responses", {
    method:"POST", signal,
    headers:{"content-type":"application/json",authorization:`Bearer ${apiKey}`},
    body:JSON.stringify({model,input,store:false,max_output_tokens:Math.max(limit,2048),prompt_cache_key:cacheKey}),
  });
  const data=await response.json().catch(()=>null);
  if(!response.ok || !data || data.error || (data.status && data.status!=="completed")) {
    const code=String(data?.error?.code||data?.incomplete_details?.reason||"");
    const param=String(data?.error?.param||"");
    const safe=(s:string)=>/^[\w.[\]-]{1,64}$/.test(s)?s:"";
    const status=[`HTTP ${response.status}`,safe(code),safe(param)].filter(Boolean).join(" · ");
    console.error("[ai/responses]",status,response.headers.get("x-request-id"));
    const reason=response.status===401?"OpenAI API 키를 확인해 주세요."
      :response.status===429?"OpenAI 사용 한도와 요청 제한을 확인해 주세요."
      :code==="model_not_found"||param==="model"||response.status===403?"OPENAI_MODEL 설정과 모델 접근 권한을 확인해 주세요."
      :!data?"AI 서버 응답 형식을 확인할 수 없습니다."
      :data.status==="incomplete"?"AI 응답이 중간에 종료됐습니다."
      :"AI 요청을 처리하지 못했습니다.";
    const failure=new AiFailure(`${reason} (${status})`);
    failure.fileRejected=response.status===400 && /file|image/i.test(code+" "+param);
    throw failure;
  }
  return data;
}
