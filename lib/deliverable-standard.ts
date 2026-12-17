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
    // Never infer a replacement for an unknown customer code or obsolete full path.
    if (!Object.hasOwn(aliases, old) && !["PLAN_SCHEDULE","APPROVAL_FINAL","COMMON_REFERENCE","COMMON_ETC","GENERAL"].includes(old)) return;
    const key = compact(name || "");
    if (labels.has(key)) return labels.get(key) || undefined;
    const match = aliases[old]?.find(([pattern]) => pattern.test(key));
    return match && codes.has(match[1]) ? match[1] : undefined;
  };
}
