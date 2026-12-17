import assert from "node:assert/strict";
import {examples} from "./gate-examples.mjs";
import {makePlan} from "./duotite-plan.mjs";
import {reports} from "./duotite-reports.mjs";
import {reportHtml,renderPdf} from "./duotite-pdf.mjs";

delete process.env.DUOTITE_PDF_DIR;
const sources=examples.filter(t=>["GATE-FDA-510K","GATE-MFDS-DEVICE"].includes(t.code)).map(t=>({...t,id:t.code,version:"v1.0"}));
const {rows}=makePlan(sources,"2026-12-18");
assert.equal(reports.length,10);
assert.equal(new Set(reports.map(d=>d.wbs)).size,10);
for(const d of reports){
 const t=rows.find(x=>x.row.id===d.wbs);
 assert.equal(t.status,"completed");
 assert.equal(t.row.deliverables.length,0);
 assert.equal(d.items.length,4);
 for(const r of d.items)assert.equal(r.length,3);
 const pdf=await renderPdf(d,t.end);
 assert.ok(pdf.includes(Buffer.from("%PDF-")));
 const html=reportHtml(d,t.end);
 assert.equal(html.match(/<article>/g).length,2);
 assert.equal(html.match(/시연용 가상 자료/g).length,2);
}
console.log("DUOTITE reports OK");
