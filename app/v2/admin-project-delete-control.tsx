"use client";

import {useEffect,useState} from "react";
import {Trash2} from "lucide-react";
import {readProjectDeleteResponse} from "./project-delete-response";

const ADMIN_ROLES=new Set(["SUPER_ADMIN","ADMIN","SYSTEM_ADMIN"]);

type ProjectRow={id:string;code:string;name:string};

export function AdminProjectDeleteControl({project,saving}:{project:ProjectRow;saving:boolean}){
  const [isAdmin,setIsAdmin]=useState(false);
  const [deleting,setDeleting]=useState(false);
  const [notice,setNotice]=useState("");

  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/session",{cache:"no-store",signal:controller.signal}).then(response=>response.ok?response.json():Promise.reject()).then(data=>{
      const roles=Array.isArray(data?.user?.systemRoles)?data.user.systemRoles:[];
      setIsAdmin(roles.some((role:string)=>ADMIN_ROLES.has(role)));
    }).catch(()=>{if(!controller.signal.aborted)setIsAdmin(false)});
    return()=>controller.abort();
  },[]);

  const remove=async()=>{
    if(!isAdmin||!project.id||!project.code||saving||deleting)return;
    setNotice("");
    const confirmed=window.confirm(`프로젝트를 완전히 삭제할까요?\n\n${project.code} · ${project.name}\n\nWBS·실적·산출물·이슈·워크플로우·설계변경·품질·프로젝트 원가와 전용 첨부파일이 함께 삭제됩니다. 공용 부품과 BOM은 유지됩니다.\n이 작업은 되돌릴 수 없습니다.`);
    if(!confirmed)return;
    const verification=window.prompt(`삭제 확인을 위해 프로젝트 코드 ${project.code} 를 정확히 입력해 주세요.`)?.trim();
    if(verification!==project.code){setNotice("프로젝트 코드가 일치하지 않아 삭제를 취소했습니다.");return}
    setDeleting(true);
    try{
      const response=await fetch(`/api/projects/${encodeURIComponent(project.id)}`,{method:"DELETE"});
      const result=await readProjectDeleteResponse(response,project.id);
      if(!result.ok){
        setNotice(result.error);
        setDeleting(false);
        return;
      }
      if(result.failedFiles)window.alert(`프로젝트는 삭제됐지만 첨부파일 ${result.failedFiles}건이 저장소에 남았습니다. 서버 로그를 확인해 주세요.`);
      setNotice("프로젝트를 삭제했습니다. 화면을 갱신합니다…");
      window.setTimeout(()=>window.location.reload(),900);
    }catch{
      setNotice("서버 응답을 받지 못했습니다. 다시 시도하기 전에 프로젝트 목록을 새로고침해 확인해 주세요.");
      setDeleting(false);
    }
  };

  if(!isAdmin||!project.id||!project.code)return null;
  return <article>
    <b>고급 관리</b>
    <p>시스템 관리자만 프로젝트를 영구 삭제할 수 있습니다.</p>
    <button type="button" disabled={deleting||saving} onClick={remove}><Trash2 size={18}/>{deleting?"삭제 중…":"프로젝트 삭제"}</button>
    {notice&&<small role="status">{notice}</small>}
  </article>;
}
