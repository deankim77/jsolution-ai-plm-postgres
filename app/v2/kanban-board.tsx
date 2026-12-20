"use client";
import {useState} from "react";
import {ChevronDown,Users} from "lucide-react";
import {localCalendarDate} from "../../lib/local-calendar-date";
import {isTaskDelayed} from "../../lib/task-delay";
import type {Task} from "../../lib/wbs-builder";
import "./kanban-board.css";

export const boardDefaults={owners:[] as string[],mine:false,late:false,period:"",from:"",to:""};
type BoardFilters=typeof boardDefaults;
const owner=(task:Task)=>task.assigneeUserId||"";

export function boardTasks(tasks:Task[],filters:BoardFilters,userId?:string){
  const date=new Date(),today=localCalendarDate(date);
  let from="",to="";
  switch(filters.period){
    case "today":from=to=today;break;
    case "week":
      date.setDate(date.getDate()-(date.getDay()+6)%7);
      from=localCalendarDate(date);
      date.setDate(date.getDate()+6);
      to=localCalendarDate(date);
      break;
    case "month":
      from=today.slice(0,8)+"01";
      to=localCalendarDate(new Date(date.getFullYear(),date.getMonth()+1,0));
      break;
    case "custom":from=filters.from;to=filters.to;
  }
  return tasks.filter(t=>t.kind==="task"&&(!filters.mine||Boolean(userId&&owner(t)===userId))
    &&(!filters.owners.length||filters.owners.includes(owner(t)))
    &&(!filters.late||isTaskDelayed(t,today))
    &&(!from&&!to||Boolean(t.plannedEnd&&(!from||t.plannedEnd>=from)&&(!to||t.plannedEnd<=to))));
}

export function BoardFiltersBar({tasks,value,onChange,showPeriod=true}:{showPeriod?:boolean;tasks:Task[];value:BoardFilters;onChange:(next:BoardFilters)=>void}){
  const [open,setOpen]=useState(false);
  const options=new Map<string,string>([["","미배정"]]);
  for(const task of tasks)if(task.kind==="task"&&task.assigneeUserId) options.set(task.assigneeUserId,task.assigneeName||task.assigneeUserId);
  const {owners,mine,late,period}=value;
  const change=(next:Partial<BoardFilters>)=>onChange({...value,...next});
  return <>
    <div className="wv2-toolbar-menu board-owners" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(false)}} onKeyDown={e=>{if(e.key==="Escape"&&open){e.preventDefault();setOpen(false)}}}>
      <button type="button" aria-expanded={open} className={owners.length?"active":""} onClick={()=>setOpen(!open)}><Users size={18}/>{owners.length===1?options.get(owners[0])||"담당자":owners.length?"담당자 "+owners.length:"담당자 전체"}<ChevronDown size={18}/></button>
      {open&&<div className="popover columns">
        <button onClick={()=>change({owners:[]})}>전체 담당자</button>
        {[...options].map(([id,name])=><label key={id}><input type="checkbox" checked={owners.includes(id)} onChange={()=>change({mine:false,owners:owners.includes(id)?owners.filter(x=>x!==id):[...owners,id]})}/>{name}</label>)}
      </div>}
    </div>
    <button aria-pressed={mine} className={mine?"active":""} onClick={()=>change({mine:!mine,owners:[]})}>내 업무만</button>
    {showPeriod&&<select aria-label="마감 기간" value={period} onChange={e=>change({period:e.target.value})}>
      <option value="">전체 기간</option><option value="today">오늘 마감</option><option value="week">이번 주 마감</option><option value="month">이번 달 마감</option><option value="custom">기간 지정</option>
    </select>}
    {period==="custom"&&<><input aria-label="마감 시작일" type="date" value={value.from} max={value.to} onChange={e=>change({from:e.target.value})}/>~<input aria-label="마감 종료일" type="date" min={value.from} value={value.to} onChange={e=>change({to:e.target.value})}/></>}
    <button aria-pressed={late} className={late?"active":""} onClick={()=>change({late:!late})}>지연 업무만</button>
  </>;
}
