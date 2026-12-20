"use client";

import {useMemo} from "react";
import {ChevronDown,ChevronRight,ChevronsDownUp,ChevronsUpDown,Layers3} from "lucide-react";
import {V2ListTable,type V2ListColumn} from "./v2-list-table";
import {indexBom,visibleBomRows,type BomRow,type Expansion,type Part} from "./project-bom-model";
import "./project-bom-tree.css";

const quantityFormat = new Intl.NumberFormat("ko-KR",{maximumFractionDigits:20});
const won = new Intl.NumberFormat("ko-KR",{maximumFractionDigits:0});
const columns:V2ListColumn[] = [
  {key:"name",label:"구조 / 품명",width:320,grow:true},
  {key:"number",label:"품번",width:155},
  {key:"quantity",label:"수량",width:100,header:<span className="project-bom-number">수량</span>},
  {key:"unit",label:"단위",width:64},
  {key:"cost",label:"Roll-up 원가",width:156,header:<span className="project-bom-number">Roll-up 원가</span>},
  {key:"status",label:"상태",width:88},
  {key:"action",label:"액션",width:108},
];

function openEditor(partId:string){
  window.dispatchEvent(new CustomEvent("v2-open-part-bom",{detail:{partId}}));
}

export function ProjectBomTree({parts,links,expansion,onChange}:{
  parts:Part[];links:BomRow[];expansion:Expansion;onChange:(next:Expansion)=>void;
}){
  const tree = useMemo(()=>indexBom(parts,links),[parts,links]);
  const rows = useMemo(()=>visibleBomRows(tree,expansion),[tree,expansion]);
  const toggle = (path:string,expanded:boolean)=>{
    const overrides = new Map(expansion.overrides);
    overrides.set(path,!expanded);
    onChange({...expansion,overrides});
  };
  return <>
    <header className="project-bom-toolbar">
      <b>프로젝트 BOM</b>
      <span><strong>{tree.children.size}</strong> BOM</span>
      <span><strong>{links.length}</strong> 구성 연결</span>
      <div>
        <button type="button" disabled={!rows.length} onClick={()=>onChange({mode:"none",overrides:new Map()})}>
          <ChevronsDownUp size={18}/>모두 접기
        </button>
        <button type="button" disabled={!rows.length} onClick={()=>onChange({mode:"all",overrides:new Map()})}>
          <ChevronsUpDown size={18}/>모두 펼치기
        </button>
      </div>
    </header>
    <V2ListTable label="프로젝트 BOM" columns={columns}
      empty={!rows.length && (links.length?"BOM 최상위 품목을 확인해 주세요.":"이 프로젝트에 지정된 BOM이 없습니다.")}>
      {rows.map(({path,depth,part,quantity,unit,hasChildren,expanded})=>{
        const name = <><span className="project-bom-icon">
          {depth===0?<Layers3 size={18}/>:<span className={hasChildren?"pbw-type-dot assembly":"pbw-type-dot"}/>}
        </span><span className="v2-list-cell">{part.name}</span></>;
        return <tr key={path} className={depth===0?"project-bom-root":undefined}>
          <td>
            <div className="project-bom-indent" style={{paddingLeft:depth*20}} data-v2-tip={part.name}>
              {hasChildren?<button type="button" aria-expanded={expanded}
                aria-label={part.name+(expanded?" 접기":" 펼치기")} onClick={()=>toggle(path,expanded)}>
                {expanded?<ChevronDown size={18}/>:<ChevronRight size={18}/>}{name}
              </button>:<span className="project-bom-leaf">{name}</span>}
            </div>
          </td>
          <td>{part.partNumber}</td>
          <td><span className="project-bom-number">{quantityFormat.format(quantity)}</span></td>
          <td>{unit||"—"}</td>
          <td><span className="project-bom-number">{part.rollupCost==null?"—":won.format(part.rollupCost)+"원"}</span></td>
          <td>{part.status==="active"?"사용 중":part.status==="inactive"?"미사용":part.status||"—"}</td>
          <td>{hasChildren&&<button type="button" className="project-bom-open"
            aria-label={part.partNumber+" BOM 열기"} onClick={()=>openEditor(part.id)}>BOM 열기</button>}</td>
        </tr>;
      })}
    </V2ListTable>
  </>;
}
