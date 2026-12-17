export type Standard = { code: string; label: string };

// A legacy category can contain very different documents. Only link known names.
const aliases: Record<string, [RegExp, string][]> = {
  PLAN_DEV: [[/^(프로젝트)?착수보고서$/, "P01_INIT_REPORT"], [/^(프로젝트)?수행계획서$/, "P01_EXEC_PLAN"]],
  PLAN_ORG: [[/^TFT조직도$/i, "P01_TFT_ORG"]],
  PLAN_MEETING: [[/회의록$/, "P01_MEETING"]],
  DEV_REQUIREMENT: [[/요구사항추적표$/, "P01_REQUIRE_TRACE"], [/^(AS-IS)?\(?요구사항\)?분석서$/i, "P01_REQUIRE_ANALYSIS"]],
  DEV_SPEC: [[/^(제품|기술)?사양서$/, "P02_SPEC"]],
  DEV_RESULT: [[/개발결과서$/, "P03_DEV_RESULT"]],
  DESIGN_DRAWING: [[/도면|drawing|\.dwg$/i, "P02_DRAWING"]],
  DRAWING: [[/도면|drawing|\.dwg$/i, "P02_DRAWING"]],
  DESIGN_BOM: [[/BOM|부품표|자재명세/i, "P02_BOM"]],
  BOM: [[/BOM|부품표|자재명세/i, "P02_BOM"]],
  DESIGN_CHANGE: [[/설계변경서$/, "P02_CHANGE_DOC"]],
  PURCHASE_QUOTE: [[/견적서$/, "P04_QUOTE"]],
  PURCHASE_ORDER: [[/발주서$/, "P04_PO"]],
  PURCHASE_VENDOR: [[/(업체|협력사)평가서$/, "P04_VENDOR_EVAL"]],
  QUALITY_FMEA: [[/FMEA/i, "P05_FMEA"]],
  QUALITY_INSPECTION: [[/검사기준서$/, "P05_INSPECTION"]],
  QUALITY_TEST: [[/시험성적서$/, "P05_TEST_CERT"], [/^(?!.*계획).*(시험|테스트)결과서$/, "P03_TEST_RESULT"]],
  QUALITY_ISIR: [[/ISIR/i, "P05_ISIR"]],
  QUALITY_ACTION: [[/조치서$/, "P05_ACTION"]],
  PRODUCTION_PROCESS: [[/공정계획서$/, "P06_PROCESS_PLAN"]],
  PRODUCTION_STANDARD: [[/작업표준서$/, "P06_WORK_STANDARD"]],
  PRODUCTION_TRANSFER: [[/양산이관서$/, "P07_TRANSFER"]],
  APPROVAL_GATE: [[/(gate|게이트)(검토|판정)?체크리스트$/i, "P08_GATE_CHECK"], [/(gate|게이트)승인서$/i, "P08_GATE_APPROVAL"]],
  APPROVAL_SIGN: [[/최종승인서$/, "P08_SIGNOFF"]],
  COMMON_CONTRACT: [[/계약서$/, "P04_CONTRACT"]],
};

// Match the document within its original category. Never map a whole legacy group.
const legacyNames: Record<string, [RegExp, string][]> = {
  DEV_SPEC: [[/^(원단설계사양서|최종사양확정서|.+시스템기본설계사양서)$/, "P02_SPEC"]],
  DESIGN_ELECTRICAL: [[/^전기·제어설계사양서$/, "P02_SPEC"]],
  DEV_REQUIREMENT: [[/^고객요구사항정의서$/, "P01_REQUIRE_ANALYSIS"]],
  APPROVAL_GATE: [[/^G\d+단계검토(·|및)승인기록$/i, "P08_APPROVAL_RECORD"]],
  "Gate 승인": [[/^G\d+Gate검토체크리스트$/i, "P08_GATE_CHECK"]],
  PRODUCTION_TRANSFER: [[/^양산이관확인서$/, "P07_TRANSFER"]],
  PRODUCTION_PROCESS: [[/^양산공정조건서$/, "P06_PROCESS_CONDITION"]],
  PRODUCTION_CAPA: [[/^FULLCAPA검증결과서$/i, "P05_VALIDATION"]],
  DESIGN_DRAWING: [[/^샘플DWG등록\d+$/i, "P02_DRAWING"]],
  DRAWING: [[/^(원료이송계통도|ControlPanel전기개략도)HD-[A-Z]+-\d+$/i, "P02_DRAWING"]],
  COMMON_REFERENCE: [
    [/^(상품개발추진|업무개선추진|프로젝트수행)계획서$/, "P01_EXEC_PLAN"],
    [/^(상품개발요건정의서|기능및연계요건정의서|사용자요구사항정의서|현행업무분석서)$/, "P01_REQUIRE_ANALYSIS"],
    [/^사용자인수검증결과서$/, "P05_VALIDATION"],
    [/^(통합|단위)테스트결과서$/, "P03_TEST_RESULT"],
    [/^업무개선완료보고서$/, "P01_FINAL_REPORT"],
  ],
  GENERAL: [[/^성능시험결과보고서$/, "P03_TEST_RESULT"]],
  "CSM 신차개발": [
    [/회의록$/, "P01_MEETING"], [/^프로젝트완료보고서$/, "P01_FINAL_REPORT"],
    [/^검사기준서$/, "P05_INSPECTION"], [/^접수도면$/, "P02_DRAWING"],
    [/^(新ISIR18단계최종|부품ISIR)승인서$/, "P05_ISIR"],
    [/^신기술·신공법·신규자재개발결과서$/, "P03_DEV_RESULT"],
    [/^한계내구·악의조건시험결과서$/, "P03_TEST_RESULT"],
    [/^시작품검증결과서$/, "P05_VALIDATION"], [/^공정FMEA$/, "P05_FMEA"],
    [/^원부자재업체평가표$/, "P04_VENDOR_EVAL"], [/^(양산|시작품)관리계획서$/, "P06_CONTROL_PLAN"],
  ],
  "CIM · Gate 관리": [
    [/^Gate체크리스트$/, "P08_GATE_CHECK"], [/^최종Gate승인서$/, "P08_GATE_APPROVAL"],
    [/^프로젝트완료보고서$/, "P01_FINAL_REPORT"],
  ],
  "CIM · 도면 관리": [[/^(기준|변경)도면$/, "P02_DRAWING"], [/^변경BOM$/, "P02_BOM"]],
  "CIM · 품질 관리": [[/^조치결과서$/, "P05_ACTION"]],
  "CIM · 협업 관리": [
    [/^양산이관완료서$/, "P07_TRANSFER"], [/^TFT조직도$/, "P01_TFT_ORG"], [/회의록$/, "P01_MEETING"],
  ],
  "CIM · 메일 / 알람 / 결재": [[/^Gate\d+승인서$/, "P08_GATE_APPROVAL"]],
  "CIM · 문서 관리": [
    [/^(개발품|양산품)사양서$/, "P02_SPEC"], [/^최종도면$/, "P02_DRAWING"],
    [/^(최종BOM|BOM초안)$/, "P02_BOM"],
  ],
  "CIM · 기타 (시스템 공통)": [[/^주간보고서$/, "P01_WEEKLY_REPORT"]],
};

const compact = (text: string) => text.normalize("NFC").replace(/\s+/g, "");
export function standardResolver(standards: Standard[]) {
  const codes = new Set(standards.map(row => row.code));
  const labels = new Map<string, string | null>();
  for (const {code,label} of standards) {
    for (const key of new Set([compact(label), compact(label.split(">").at(-1) || "")])) {
      if (key) labels.set(key, labels.has(key) ? null : code);
    }
  }
  return (value: string | null | undefined, name: string): string | undefined => {
    const old = value?.trim() || "";
    if (codes.has(old)) return old;
    const path = compact(old);
    if (labels.has(path)) return labels.get(path) || undefined;
    const key = compact(name || "");
    if (Object.hasOwn(legacyNames, old)) {
      const match = legacyNames[old].find(([pattern]) => pattern.test(key));
      if (match) return codes.has(match[1]) ? match[1] : undefined;
    }
    // Never infer a replacement for an unknown customer code or obsolete full path.
    if (!Object.hasOwn(aliases, old) && !["PLAN_SCHEDULE","APPROVAL_FINAL","COMMON_REFERENCE","COMMON_ETC","GENERAL"].includes(old)) return;
    if (labels.has(key)) return labels.get(key) || undefined;
    const match = aliases[old]?.find(([pattern]) => pattern.test(key));
    return match && codes.has(match[1]) ? match[1] : undefined;
  };
}

// Frozen aliases for reading old template versions after the master rows are removed.
export const legacyCategories = [
  ["PLAN_DEV", "기획 > 개발계획", "P01_EXEC_PLAN"],
  ["PLAN_SCHEDULE", "기획 > 일정", "P01_EXEC_PLAN"],
  ["PLAN_ORG", "기획 > 조직", "P01_TFT_ORG"],
  ["PLAN_MEETING", "기획 > 회의", "P01_MEETING"],
  ["DEV_REQUIREMENT", "개발 > 요구사항", "P01_REQUIRE_ANALYSIS"],
  ["DEV_SPEC", "개발 > 사양", "P02_SPEC"],
  ["DEV_RESULT", "개발 > 개발결과", "P03_DEV_RESULT"],
  ["DESIGN_DRAWING", "설계 > 도면", "P02_DRAWING"],
  ["DESIGN_BOM", "설계 > BOM", "P02_BOM"],
  ["DESIGN_CHANGE", "설계 > 설계변경", "P02_CHANGE_DOC"],
  ["PURCHASE_QUOTE", "구매 > 견적", "P04_QUOTE"],
  ["PURCHASE_VENDOR", "구매 > 업체평가", "P04_VENDOR_EVAL"],
  ["PURCHASE_ORDER", "구매 > 발주", "P04_PO"],
  ["QUALITY_FMEA", "품질 > FMEA", "P05_FMEA"],
  ["QUALITY_INSPECTION", "품질 > 검사기준", "P05_INSPECTION"],
  ["QUALITY_TEST", "품질 > 시험결과", "P03_TEST_RESULT"],
  ["QUALITY_ISIR", "품질 > ISIR", "P05_ISIR"],
  ["PRODUCTION_PROCESS", "생산 > 공정계획", "P06_PROCESS_PLAN"],
  ["PRODUCTION_STANDARD", "생산 > 작업표준", "P06_WORK_STANDARD"],
  ["PRODUCTION_TRANSFER", "생산 > 양산이관", "P07_TRANSFER"],
  ["APPROVAL_GATE", "승인 > Gate", "P08_GATE_CHECK"],
  ["APPROVAL_SIGN", "승인 > 승인서", "P08_SIGNOFF"],
  ["APPROVAL_FINAL", "승인 > 완료보고", "P01_FINAL_REPORT"],
  ["COMMON_CONTRACT", "공통 > 계약", "P04_CONTRACT"],
  ["COMMON_REFERENCE", "공통 > 참고자료", "P01_REFERENCE"],
  ["COMMON_ETC", "공통 > 기타", "P01_REFERENCE"],
] as const;

export function projectCategoryResolver(standards: Standard[]) {
  const resolve = standardResolver(standards);
  const active = new Set(standards.map(s => s.code));
  return (value: string | null | undefined, name: string) => {
    const old = value?.trim();
    const entry = legacyCategories.find(([code,label]) => old === code || old === label);
    if (!entry || !active.has("P01_REFERENCE") || active.has(old || "")) return resolve(value,name);
    const [code,,fallback] = entry;
    if (code === "PLAN_DEV" && name?.trim() === "개발 타당성 검토서" && active.has("P01_FEASIBILITY")) return "P01_FEASIBILITY";
    return resolve(code,name) || (active.has(fallback) ? fallback : "P01_REFERENCE");
  };
}
