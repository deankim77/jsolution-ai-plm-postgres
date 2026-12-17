import type {ReactNode} from "react";
import {Bell, Building2, CalendarDays, Cloud, Code2, FileStack, History, KeyRound, Settings, Sparkles, TableProperties, Users} from "lucide-react";
import "./settings-tabs.css";

export const sections = [
  {key:"features",label:"사용 기능 설정",icon:Settings},
  {key:"company",label:"회사 기본정보",icon:Building2},
  {key:"calendar",label:"근무 캘린더",icon:CalendarDays},
  {key:"organization",label:"조직",icon:Building2},
  {key:"user",label:"사용자",icon:Users},
  {key:"role",label:"권한",icon:KeyRound},
  {key:"code",label:"공통코드",icon:Code2},
  {key:"partBom",label:"PART · BOM",icon:TableProperties},
  {key:"deliverableCategory",label:"산출물 카테고리",icon:FileStack},
  {key:"notification",label:"알림 · 보고",icon:Bell},
  {key:"ai",label:"AI 설정",icon:Sparkles},
  {key:"audit",label:"감사 이력",icon:History},
  {key:"integration",label:"파일 연동",icon:Cloud}
] as const;

export type SettingsTab = typeof sections[number]["key"];

type HeaderProps = {
  section: SettingsTab;
  title: string;
  caption: string;
  description: string;
  children?: ReactNode;
};

export function SettingsTabHeader({section, title, caption, description, children}: HeaderProps) {
  const Icon = sections.find(tab => tab.key === section)!.icon;
  return (
    <header className="settings-tab-header">
      <Icon size={18} aria-hidden="true" />
      <div className="wv2-settings-heading">
        <h2>{title}</h2>
        <small>({caption})</small>
        <p>{description}</p>
      </div>
      {children}
    </header>
  );
}
