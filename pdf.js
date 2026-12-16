// مولّد PDF للنسخة الاحتياطية.
// بيرسم كل صفحة HTML بالمتصفح (عشان العربي يطلع سليم) وبيحوّلها لصورة جوه ملف PDF.
// الصفحات بتتبني واحدة واحدة فمفيش مشكلة مع الحجم الكبير.
import { h, loadScript } from "./ui.js";

const H2C = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";
const W = 794, H = 1123, PAD = 34, FOOT = 26;
const FONT = '"Tajawal",Tahoma,"Segoe UI",Arial,sans-serif';

// blocks: {h: "عنوان"} | {p: "نص"} | {head: [...], rows: [[...]], empty: "لا يوجد"}
export async function makePdf(filename, title, blocks, onProgress, opts = {}){
  await Promise.all([loadScript(H2C), loadScript(JSPDF)]);
  const stage = h("div", {style: "position:fixed;top:0;left:-20000px;width:" + W + "px;pointer-events:none"});
  document.body.append(stage);
  try{
    const pages = paginate(stage, title, blocks);
    const pdf = new window.jspdf.jsPDF({unit: "mm", format: "a4", compress: true});
    for(let i = 0; i < pages.length; i++){
      pages[i].foot.textContent = "صفحة " + (i + 1) + " من " + pages.length;
      const cv = await window.html2canvas(pages[i].el, {scale: 1.6, backgroundColor: "#fff", logging: false});
      if(i) pdf.addPage();
      pdf.addImage(cv.toDataURL("image/jpeg", .85), "JPEG", 0, 0, 210, 297);
      if(onProgress) onProgress(i + 1, pages.length);
      await new Promise(r => setTimeout(r, 0));
    }
    if(opts.blob) return pdf.output("blob");
    pdf.save(filename);
    return pages.length;
  } finally { stage.remove(); }
}

function paginate(stage, title, blocks){
  const pages = [];
  let body;
  const newPage = () => {
    const foot = h("div", {style: "position:absolute;bottom:10px;left:0;right:0;text-align:center;font-size:11px;color:#666"});
    body = h("div", {style: "height:" + (H - PAD * 2 - FOOT) + "px;overflow:hidden"});
    const el = h("div", {style: "position:relative;box-sizing:border-box;width:" + W + "px;height:" + H + "px;padding:" + PAD + "px;background:#fff;color:#000;direction:rtl;text-align:right;font-family:" + FONT + ";font-size:13px;line-height:1.5;overflow:hidden"}, body, foot);
    stage.append(el); pages.push({el, foot});
  };
  const over = () => body.scrollHeight > body.clientHeight + 1;
  // صفحة جديدة، والعنوان اللي كان في آخر الصفحة بينتقل معاها (مايبقاش لوحده)
  const nextPage = () => {
    const last = body.lastElementChild, keep = last && last.tagName === "H2" ? last : null;
    if(keep) keep.remove();
    newPage(); if(keep) body.append(keep);
  };
  const place = node => {
    body.append(node);
    if(over() && body.children.length > 1){ node.remove(); nextPage(); body.append(node); }
  };
  const tbl = head => {
    const tb = h("tbody", {});
    const t = h("table", {style: "width:100%;border-collapse:collapse;margin-bottom:10px;table-layout:auto"},
      head && head.length ? h("thead", {}, h("tr", {}, head.map(x => h("th", {style: "background:#eef2f5;border:1px solid #bbb;padding:4px 6px;font-size:12px;text-align:right"}, x)))) : null, tb);
    return {t, tb};
  };
  const cell = v => h("td", {style: "border:1px solid #ccc;padding:4px 6px;vertical-align:top;font-size:12px;word-break:break-word;white-space:pre-wrap"}, v == null || v === "" ? "—" : v);

  newPage();
  body.append(h("h1", {style: "margin:0 0 4px;font-size:24px"}, title));
  for(const b of blocks){
    if(b.h) place(h("h2", {style: "margin:14px 0 6px;font-size:17px;border-bottom:2px solid #0d9488;padding-bottom:3px;color:#0f766e"}, b.h));
    if(b.p) place(h("p", {style: "margin:4px 0 8px;white-space:pre-wrap"}, b.p));
    if(b.rows){
      if(!b.rows.length){ place(h("p", {style: "color:#666"}, b.empty || "لا يوجد.")); continue; }
      let cur = tbl(b.head), n = 0;
      place(cur.t);
      for(const r of b.rows){
        const tr = h("tr", {}, r.map(cell));
        cur.tb.append(tr);
        if(over()){
          cur.tb.removeChild(tr);
          if(!n) cur.t.remove();
          nextPage();
          cur = tbl(b.head); body.append(cur.t); cur.tb.append(tr); n = 0;
        }
        n++;
      }
    }
  }
  return pages;
}
