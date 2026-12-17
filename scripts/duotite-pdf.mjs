import {createHash} from "node:crypto";
import {existsSync} from "node:fs";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {tmpdir} from "node:os";
import {execFile} from "node:child_process";
import {promisify} from "node:util";

export function reportHtml(d,date){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||d.items.length!==4)throw Error(d.number);
 return `<!doctype html><html lang="ko"><meta charset="utf-8"><title>${d.title}</title>
<style>
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font:15px/1.75 "Malgun Gothic","Noto Sans CJK KR",sans-serif;color:#172e43;word-break:keep-all;print-color-adjust:exact;-webkit-print-color-adjust:exact}
article{height:296mm;padding:17mm;position:relative;break-after:page}article:last-child{break-after:auto}
header,footer,nav{display:flex;align-items:center;justify-content:space-between}
header{border-top:5px solid #08776f;padding-top:14px;font:bold 14px Arial;color:#007269;letter-spacing:1px}
small{font:12px Arial;color:#546a79}h1{font-size:29px;margin:32px 0 10px;letter-spacing:-1px}
nav{color:#466174;font-size:13px;border-bottom:1px solid #ccdadd;padding-bottom:16px}
p{margin:24px 0 26px;font-size:16px;line-height:1.85}
h2{font-size:16px;margin:0 0 12px}section{display:grid;grid-template-columns:38px 113px 1fr;gap:10px;align-items:start;min-height:102px;border-bottom:1px solid #d6e0e4;padding:15px 5px}
section:first-of-type{border-top:2px solid #294a60}b{color:#08776f}aside{margin-top:25px;padding:17px 20px;background:#eef7f6;border-left:4px solid #128477;font-size:14px}aside b{display:block;margin-bottom:5px}
footer{position:absolute;left:17mm;right:17mm;bottom:14mm;border-top:1px solid #bdced6;padding-top:12px;font-size:12px;color:#53667a}
</style>${[1,2].map(n=>`<article><header>DUOTITE &nbsp; / &nbsp; HIFU DEVELOPMENT <small>${d.number} &nbsp; · &nbsp; REV. 01</small></header>
<h1>${d.title}${n===2?"  ·  후속 확인":""}</h1><nav><span>WBS ${d.wbs}　 /　 ${d.owner}</span><span>DUOTITE-HIFU-DEMO　 ·　 ${date}</span></nav>
<p>${n===1?d.intro:d.decision}</p>
<h2>${n===1?"01　검토 항목과 설계 기준":"02　항목별 확인 방법과 기록"}</h2>
${d.items.map((r,i)=>`<section><b>0${i+1}</b><strong>${r[0]}</strong><span>${r[n]}</span></section>`).join("")}
<aside><b>${n===1?"검토 요약":"인계 기준　 /　"+d.owner}</b>${n===1?d.decision:`확인 자료에 ${d.number}의 항목 번호와 검토 일자를 함께 기록한다. 미결 항목은 WBS ${d.wbs}에서 담당자와 처리 기한을 지정하고 근거 자료가 확보되면 종결한다.`}</aside>
<footer><span>시연용 가상 자료　·　실제 제품 사양, 시험 결과 또는 인허가 증빙으로 사용할 수 없습니다.</span><b>0${n} / 02</b></footer></article>`).join("")}</html>`;
}

function twoPages(data,doc){
 const bytes=data.toString("latin1");
 if(!bytes.startsWith("%PDF-")||bytes.match(/\/Type\s*\/Page\b/g)?.length!==2)throw Error(doc.number+" PDF 2쪽 확인 실패");
 return data;
}
// Pinned to the original demo schedule. Keep custom schedules date-correct.
const bundled={
 "DT-01": [
  "2026-09-24",
  "83d4e7736502b0cd13338c69a2b37406c986d96ce61e5983fc885405c2d6e5eb"
 ],
 "DT-02": [
  "2026-10-22",
  "6350f57eaac3bfde208dc0da88904cfcde99086af2b831c253dc3ef328777857"
 ],
 "DT-03": [
  "2026-11-11",
  "dd08b66a24e9052b6e1396bcdc62365469bd09eea2f8043b92e3dc969327db80"
 ],
 "DT-04": [
  "2026-11-19",
  "67094d63217c641ae24eb20539436467e951d24f295ba2be3a264a58419eedf2"
 ],
 "DT-05": [
  "2026-12-03",
  "458f2cc1809b9cf706f895df69d6b107546f5de7e5fa716c3b877d5aabdf7df7"
 ],
 "DT-06": [
  "2026-12-09",
  "d52133b008f3dc7d87b2dd97de14d6e721e681d64412db85e8aa6d94d056c514"
 ],
 "DT-07": [
  "2026-10-23",
  "644e0b29679abeb4a66918c5335e14cb2f2fb92edf5f82aba509060099eb95ed"
 ],
 "DT-08": [
  "2026-11-13",
  "c87d0e4f635fa6aa5aeef03bb835e6beda03a0e2d63c73daef68d400643e2187"
 ],
 "DT-09": [
  "2026-11-02",
  "a5227be4a55a947ef6f8a3e35ec48eef00ca58024dcc7380d5ce2ce68c5013a1"
 ],
 "DT-10": [
  "2026-12-08",
  "f374b09227238f72ad5ad77f53de927038f2a9a3dcc5fa48fd80b374228aac74"
 ]
};
export async function renderPdf(doc,date){
 if(process.env.DUOTITE_PDF_DIR){
  return twoPages(await readFile(join(process.env.DUOTITE_PDF_DIR,doc.number+"_"+doc.title+".pdf")),doc);
 }
 const entry=bundled[doc.number];
 if(entry && entry[0]===date){
  const data=await readFile(new URL("./duotite-pdfs/"+doc.number+".pdf",import.meta.url));
  if(createHash("sha256").update(data).digest("hex")!==entry[1])throw Error(doc.number+" 시연 PDF 파일이 손상되었습니다.");
  return twoPages(data,doc);
 }
 const browser=[process.env.DUOTITE_BROWSER,...["ProgramFiles","ProgramFiles(x86)","LOCALAPPDATA"].flatMap(k=>
   ["Microsoft/Edge/Application/msedge.exe","Google/Chrome/Application/chrome.exe"].map(f=>process.env[k]&&join(process.env[k],f))),"/usr/bin/chromium"].find(f=>f&&existsSync(f));
 if(!browser)throw Error("Chrome 또는 Edge 실행 경로를 DUOTITE_BROWSER에 지정하세요.");
 const dir=await mkdtemp(join(tmpdir(),"duotite-"));
 try{
  const file=join(dir,"doc.html"),pdf=join(dir,"doc.pdf");
  await writeFile(file,reportHtml(doc,date));
  await promisify(execFile)(browser,["--headless","--disable-gpu","--no-first-run","--no-default-browser-check","--no-pdf-header-footer","--user-data-dir="+join(dir,"profile"),"--print-to-pdf="+pdf,pathToFileURL(file).href],{timeout:60000,windowsHide:true});
  return twoPages(await readFile(pdf),doc);
 }finally{await rm(dir,{recursive:true,force:true,maxRetries:6})}
}
