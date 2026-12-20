"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {Maximize2,Minimize2,PanelRight,GripVertical,Undo2,Redo2} from "lucide-react";
import "./split-plan.css";

type NodeRow={id:string;group:boolean;cells:ReactNode;actions:ReactNode;details:()=>ReactNode};
type Props<T>={title:string;tools:ReactNode;save:ReactNode;columns:string[];rows:NodeRow[];
  data:T;restore:(data:T)=>void;saving:boolean;onDropRow:(from:string,to:string,where:"before"|"inside"|"after")=>void;
  extra?:ReactNode;notice?:string};

export function SplitPlan<T>({title,tools,save,columns,rows,data,restore,saving,onDropRow,extra,notice}:Props<T>){
  const root=useRef<HTMLDivElement>(null),body=useRef<HTMLDivElement>(null);
  const [active,pick]=useState(""),[wide,setWide]=useState(false),[hidden,hide]=useState(false);
  const [ratio,resize]=useState(65),[error,warn]=useState("");
  const row=rows.find(r=>r.id===active)??rows[0];
  const [history,setHistory]=useState<{past:T[];future:T[]}>({past:[],future:[]});
  const last=useRef(data);
  useEffect(()=>{
    if(saving){setHistory({past:[],future:[]});last.current=data;return}
    if(data===last.current)return;
    const old=last.current;
    last.current=data;
    setHistory(h=>({past:[...h.past.slice(-39),old],future:[]}));
  },[data,saving]);
  function travel(back:boolean){
    const {past,future}=history;
    const next=(back?past:future).at(-1);
    if(next===undefined)return;
    last.current=next;
    setHistory(back?{past:past.slice(0,-1),future:[...future,data]}:{past:[...past,data],future:future.slice(0,-1)});
    restore(next);
  }
  useEffect(()=>{
    const sync=()=>setWide(document.fullscreenElement===root.current);
    const esc=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!document.fullscreenElement)setWide(false)};
    document.addEventListener("fullscreenchange",sync);
    window.addEventListener("keydown",esc);
    return ()=>{document.removeEventListener("fullscreenchange",sync);window.removeEventListener("keydown",esc)};
  },[]);
  async function fullscreen(){
    if(document.fullscreenElement===root.current){await document.exitFullscreen();return}
    if(wide){setWide(false);return}
    try{await root.current!.requestFullscreen()}catch{setWide(true)}
  }
  const clamp=(n:number)=>resize(Math.max(35,Math.min(80,n)));
  return <div className="plan-split" ref={root} data-wide={wide}>
    <div className="plan-title"><strong>{title}</strong>
      <button data-v2-tip="실행 취소" aria-label="실행 취소" disabled={!history.past.length||saving} onClick={()=>travel(true)}><Undo2 size={18}/></button>
      <button data-v2-tip="다시 실행" aria-label="다시 실행" disabled={!history.future.length||saving} onClick={()=>travel(false)}><Redo2 size={18}/></button>
      <button onClick={()=>hide(!hidden)}><PanelRight size={18}/>{hidden?"상세 열기":"상세 접기"}</button>
      {save}
      <button className="plan-expand" onClick={fullscreen}>{wide?<Minimize2 size={18}/>:<Maximize2 size={18}/>}{wide?"전체화면 종료":"전체화면"}</button>
    </div>
    <div className="plan-tools">{tools}{row?.actions}</div>
    {(error||notice)&&<div role="status">{error||notice}</div>}
    <div className="plan-body" ref={body} style={{gridTemplateColumns:hidden?"100%":"minmax(0,"+ratio+"fr) 8px minmax(320px,"+(100-ratio)+"fr)"}}>
      <div className="plan-list"><table><thead><tr><th/>{columns.map((name,i)=><th key={i}>{i===0?extra:name}</th>)}</tr></thead>
      <tbody>{rows.map(r=><tr key={r.id} data-current={row===r} data-group={r.group} onFocus={()=>pick(r.id)} onClick={()=>pick(r.id)}
        onDragOver={e=>{if(e.dataTransfer.types.includes("application/x-plan-row"))e.preventDefault()}}
        onDrop={e=>{const id=e.dataTransfer.getData("application/x-plan-row");if(!id||id===r.id)return;
          e.preventDefault();const rect=e.currentTarget.getBoundingClientRect(),y=(e.clientY-rect.top)/rect.height;
          try{onDropRow(id,r.id,r.group&&y>.25&&y<.75?"inside":y<.5?"before":"after");pick(id);warn("")}catch(reason){warn((reason as Error).message)}
        }}>
        <td draggable data-v2-tip="드래그하여 이동 · 그룹 중앙에 놓으면 하위로 이동" onDragStart={e=>e.dataTransfer.setData("application/x-plan-row",r.id)}><GripVertical size={18}/></td>{r.cells}
      </tr>)}</tbody></table></div>
      <div hidden={hidden} className="plan-divider" role="separator" aria-orientation="vertical" tabIndex={0} aria-valuenow={ratio}
        onDoubleClick={()=>resize(65)} onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight")clamp(ratio+(e.key==="ArrowLeft"?-2:2))}}
        onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{
          if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
          const rect=body.current!.getBoundingClientRect();clamp(Math.round(100*(e.clientX-rect.left)/rect.width))
        }}/>
      <div hidden={hidden} className="plan-detail" key={row?.id}>{row?.details()??"업무를 추가하세요."}</div>
    </div>
  </div>
}

export function Predecessor({options,value,change}:{options:{code:string;name:string}[];value?:string;change:(code:string)=>void}){
  const [q,search]=useState("");
  return <div className="plan-prev"><input placeholder="선행 업무명 · WBS 검색" value={q} onChange={e=>search(e.target.value)}/>
    <select aria-label="선행 Task" value={value||""} onChange={e=>change(e.target.value)}>
      <option value="">선행 없음</option>{options.filter(o=>o.code===value||(o.code+" "+o.name).toLowerCase().includes(q.trim().toLowerCase())).map(o=><option key={o.code} value={o.code}>{o.code} {o.name}</option>)}
    </select>
    <button disabled={!options.length} onClick={()=>change(options.at(-1)!.code)}>직전 업무 연결</button>
    <button disabled={!value} onClick={()=>change("")}>연결 해제</button>
  </div>
}