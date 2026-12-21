"use client";
import {useEffect,useRef,useState} from "react";
import {Maximize2,Minimize2} from "lucide-react";

export function ExpandWorkflow(){
  const [wide,setWide]=useState(false);
  const owner=useRef<Element|null>(null);
  function leave(){
    const root=owner.current;
    owner.current=null;
    if(root&&document.fullscreenElement===root)void document.exitFullscreen().catch(()=>{});
    setWide(false);
  }
  useEffect(()=>{
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!e.defaultPrevented)leave()};
    const sync=()=>{if(owner.current&&document.fullscreenElement!==owner.current)leave()};
    document.addEventListener("keydown",escape);
    document.addEventListener("fullscreenchange",sync);
    return ()=>{
      document.removeEventListener("keydown",escape);
      document.removeEventListener("fullscreenchange",sync);
      leave();
    };
  },[]);
  return <button className="flow-expand" aria-pressed={wide} onClick={e=>{
    if(wide)return leave();
    setWide(true);
    const root=e.currentTarget.closest(".flow-design");
    if(!root||!document.fullscreenEnabled||document.fullscreenElement)return;
    owner.current=root;
    void root.requestFullscreen().then(()=>{
      if(owner.current!==root&&document.fullscreenElement===root)void document.exitFullscreen().catch(()=>{});
    }).catch(()=>{owner.current=null});
  }}>{wide?<Minimize2 size={18}/>:<Maximize2 size={18}/>}{wide?"전체화면 종료":"전체화면"}</button>
}
