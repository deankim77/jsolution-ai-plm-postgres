"use client";

import "./ai-artifact-preview.css";
import {reportSlides} from "../lib/report-slides";
import { useMemo,useState,useEffect,useRef } from "react";
import { ChevronLeft,ChevronRight,Download,Maximize2,Minimize2,Minus,Plus,PanelLeft } from "lucide-react";
import { artifactLabel,artifactRows,downloadAiArtifact,type AiArtifactType } from "./ai-artifact-download";

export type ArtifactPreviewData={
  type:AiArtifactType;
  title:string;
  content:string;
  fileBase:string;
  generatedBy?:"system"|"ai";
};

function splitPages(content:string,type:AiArtifactType){
  if(type==="xlsx"||type==="image")return [content];
  const paragraphs=content.split(/\n{2,}/).map(item=>item.trim()).filter(Boolean);
  const pages:string[]=[];
  let current="";
  for(const paragraph of paragraphs.length?paragraphs:[content]){
    if(current&&`${current}\n\n${paragraph}`.length>1500){pages.push(current);current=paragraph;}
    else current=current?`${current}\n\n${paragraph}`:paragraph;
  }
  if(current)pages.push(current);
  return pages.length?pages:[content];
}

export default function ArtifactPreviewView({data}:{data:ArtifactPreviewData}){
  const pages=useMemo(()=>data.type==="pptx"?[]:splitPages(data.content,data.type),[data]);
  const [page,setPage]=useState(0);
  const current=Math.min(page,Math.max(0,pages.length-1));
  if(data.type==="pptx")return <SlideViewer key={data.fileBase+data.title} data={data}/>;
  return <div className={`content ai-native-artifact-preview type-${data.type}`}>
    <section className="panel ai-artifact-workspace">
      <header className="ai-artifact-preview-head">
        <div><span>{data.generatedBy==="system"?"PROJECT REPORT":"AI GENERATED"} {artifactLabel(data.type)}</span><strong>{data.title}</strong><small>정식 Workspace 탭에서 전체 내용을 확인합니다.</small></div>
        <div><button onClick={()=>downloadAiArtifact(data.type,data.content,data.fileBase)}><Download size={15}/> 다운로드</button></div>
      </header>
      <div className="ai-artifact-preview-toolbar">
        <button disabled={current<=0} onClick={()=>setPage(value=>Math.max(0,value-1))}><ChevronLeft size={15}/> 이전</button>
        <strong>{current+1} / {Math.max(1,pages.length)}</strong>
        <button disabled={current>=pages.length-1} onClick={()=>setPage(value=>Math.min(pages.length-1,value+1))}>다음 <ChevronRight size={15}/></button>
      </div>
      <div className="ai-artifact-preview-stage">
        {data.type==="xlsx"?<div className="ai-artifact-sheet"><table><tbody>{artifactRows(data.content).map((row,rowIndex)=><tr key={rowIndex}>{row.map((cell,colIndex)=><td key={colIndex}>{cell}</td>)}</tr>)}</tbody></table></div>:
        data.type==="image"?<div className="ai-artifact-image-page"><div className="ai-artifact-image-card"><span>JSOLUTION AI</span><h1>{data.title}</h1><p>{data.content}</p></div></div>:
        <article className="ai-artifact-page document"><h1>{data.title}</h1><div className="ai-artifact-rule"/><div className="ai-artifact-copy">{pages[current]||data.content}</div><footer>JSOLUTION PMS · {data.generatedBy==="system"?"저장 데이터 자동 보고서":"AI 생성 자료"}</footer></article>}
      </div>
    </section>
  </div>;
}

type Zoom="fit"|"width"|number;
const presets=[50,75,100,125,150,175,200];

function SlideViewer({data}:{data:ArtifactPreviewData}){
  const slides=useMemo(()=>reportSlides(data.content),[data.content]);
  const [index,go]=useState(0);
  const [mode,zoom]=useState<Zoom>("fit");
  const [list,toggle]=useState(false);
  const [full,expand]=useState(false);
  const [size,measure]=useState({width:1280,height:720});
  const root=useRef<HTMLDivElement>(null);
  const stage=useRef<HTMLDivElement>(null);
  const selected=useRef<HTMLButtonElement>(null);
  const current=Math.max(0,Math.min(index,slides.length-1));
  const slide=slides[current]??{title:data.title,body:data.content};
  useEffect(()=>{
    const el=stage.current;
    if(!el)return;
    const observer=new ResizeObserver(([entry])=>{
      const {width,height}=entry.contentRect;
      if(width>2&&height>2)measure({width,height});
    });
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    const sync=()=>expand(document.fullscreenElement===root.current);
    const key=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
      if(e.target instanceof Element&&e.target.closest("input,select,textarea,[contenteditable=true],[role=dialog]"))return;
      if(e.key==="Escape")expand(false);
      if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;
      e.preventDefault();
      go(Math.max(0,Math.min(slides.length-1,current+(e.key==="ArrowRight"?1:-1))));
    };
    document.addEventListener("fullscreenchange",sync);
    document.addEventListener("keydown",key);
    return ()=>{
      document.removeEventListener("fullscreenchange",sync);
      document.removeEventListener("keydown",key);
    };
  },[current,slides.length]);
  useEffect(()=>{
    stage.current?.scrollTo(0,0);
    selected.current?.scrollIntoView({block:"nearest"});
  },[current,list]);
  async function fullscreen(){
    if(full){
      if(document.fullscreenElement===root.current)await document.exitFullscreen();
      expand(false);
    }else if(root.current){
      try{await root.current.requestFullscreen()}catch{expand(true)}
    }
  }
  const scale=typeof mode==="number"?mode/100:Math.max(.01,Math.min((size.width-2)/1280,mode==="fit"?(size.height-2)/720:Infinity));
  const percent=Math.round(scale*100);
  const adjust=(delta:number)=>zoom(Math.max(50,Math.min(200,percent+delta)));
  function page(item:typeof slide){
    return <span className="ppt-paper">
      <strong>{item.title}</strong><span className="ppt-body">{item.body}</span>
      <small>JSOLUTION PMS · {data.generatedBy==="system"?"저장 데이터 자동 보고서":"AI 생성 자료"}</small>
    </span>;
  }
  return <div ref={root} className="ppt-view" data-wide={full}>
    <div className="ppt-bar">
      <div>
        <button aria-label="슬라이드 목록" data-v2-tip="슬라이드 목록" aria-pressed={list} onClick={()=>toggle(!list)}><PanelLeft size={18}/></button>
        <strong data-v2-tip={data.title}>{data.title}</strong>
      </div>
      <div>
        <button disabled={!current} onClick={()=>go(current-1)}><ChevronLeft size={18}/> 이전</button>
        <span aria-live="polite">{current+1} / {slides.length||1}</span>
        <button disabled={current+1>=slides.length} onClick={()=>go(current+1)}>다음 <ChevronRight size={18}/></button>
      </div>
      <div>
        <button aria-label="축소" disabled={percent<=50} onClick={()=>adjust(-10)}><Minus size={18}/></button>
        <select aria-label="배율" value={percent} onChange={e=>zoom(Number(e.target.value))}>
          {!presets.includes(percent)&&<option disabled value={percent}>{percent}%</option>}
          {presets.map(n=><option key={n} value={n}>{n}%</option>)}
        </select>
        <button aria-label="확대" disabled={percent>=200} onClick={()=>adjust(10)}><Plus size={18}/></button>
        <button aria-pressed={mode==="fit"} onClick={()=>zoom("fit")}>화면 맞춤</button>
        <button aria-pressed={mode==="width"} onClick={()=>zoom("width")}>너비 맞춤</button>
        <button onClick={()=>downloadAiArtifact(data.type,data.content,data.fileBase)}><Download size={18}/> 다운로드</button>
        <button className="ppt-wide" onClick={()=>void fullscreen()}>{full?<Minimize2 size={18}/>:<Maximize2 size={18}/>}{full?"전체화면 종료":"전체화면"}</button>
      </div>
    </div>
    <div className="ppt-desk">
      {list&&<div className="ppt-list">{slides.map((item,i)=>
        <button key={i} ref={current===i?selected:null} aria-current={current===i?"page":undefined} onClick={()=>go(i)}>
          <span aria-hidden="true">{page(item)}</span>{i+1}. {item.title}
        </button>)}</div>}
      <div className="ppt-stage" ref={stage}>
        <div style={{width:1280*scale,height:720*scale}}>
          <div key={current} style={{transform:"scale("+scale+")",transformOrigin:"top left"}}>{page(slide)}</div>
        </div>
      </div>
    </div>
  </div>;
}
