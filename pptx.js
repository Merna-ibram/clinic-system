// PowerPoint: بيحط اسم المريض والوزن والتاريخ جوه الملف، وبيعرضه عشان الطباعة.
// - لو في الملف {{الاسم}} أو {{الوزن}} أو {{التاريخ}} أو {{السعرات}} بيتبدّلوا مكانهم (التصميم بيفضل زي ما هو).
// - لو مفيش، بيتضاف شريط بالبيانات في آخر أول سلايد.
import { loadScript } from "./ui.js";

const JSZIP = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
const PREVIEW = "https://cdn.jsdelivr.net/npm/pptx-preview@1.0.7/dist/pptx-preview.umd.js";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const ser = doc => { const x = new XMLSerializer().serializeToString(doc); return /^<\?xml/.test(x) ? x : DECL + x; };
export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export const isPptx = (type, name) => /presentationml\.presentation/.test(type || "") || /\.pptx$/i.test(name || "");

const fmtDate = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear(); };
const esc = s => String(s).replace(/[&<>]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;"}[c]));

// info: {name, weight, kcal} → {blob, ratio (ارتفاع÷عرض السلايد)}
export async function stampPptx(blob, info){
  await loadScript(JSZIP);
  const zip = await window.JSZip.loadAsync(blob);
  const date = fmtDate(), weight = info.weight ? info.weight + " كجم" : "";
  const vals = {"الاسم": info.name, name: info.name, "الوزن": weight, weight, "التاريخ": date, date,
    "السعرات": info.kcal ? info.kcal + " سعر" : "", kcal: info.kcal ? info.kcal + " سعر" : ""};
  const paths = Object.keys(zip.files).filter(p => /^ppt\/(slides\/slide|slideLayouts\/slideLayout|slideMasters\/slideMaster)\d+\.xml$/.test(p));
  let found = false;
  const replaced = new Set();
  for(const p of paths){
    const doc = new DOMParser().parseFromString(await zip.file(p).async("string"), "application/xml");
    let changed = false;
    for(const para of Array.from(doc.getElementsByTagNameNS(A, "p"))){
      const ts = Array.from(para.getElementsByTagNameNS(A, "t"));
      if(!ts.length) continue;
      const full = ts.map(t => t.textContent).join("");
      if(!full.includes("{{")) continue;      // PowerPoint بيقسّم النص لقطع، فبنجمعه الأول
      const out = full.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (m, k) => {
        if(!(k in vals)) return m;
        if(k === "الاسم" || k === "name") replaced.add("name");
        if(k === "الوزن" || k === "weight") replaced.add("weight");
        if(k === "التاريخ" || k === "date") replaced.add("date");
        return vals[k];
      });
      if(out === full) continue;
      ts[0].textContent = out; ts.slice(1).forEach(t => { t.textContent = ""; });
      changed = found = true;
    }
    if(changed) zip.file(p, ser(doc));
  }
  const pres = new DOMParser().parseFromString(await zip.file("ppt/presentation.xml").async("string"), "application/xml");
  const sz = pres.getElementsByTagNameNS(P, "sldSz")[0];
  const cx = Number(sz.getAttribute("cx")), cy = Number(sz.getAttribute("cy"));
  if(!replaced.has("name") || !replaced.has("weight") || !replaced.has("date")){
    const first = zip.file("ppt/slides/slide1.xml") ? "ppt/slides/slide1.xml" : paths.filter(p => p.includes("/slides/")).sort()[0];
    const doc = new DOMParser().parseFromString(await zip.file(first).async("string"), "application/xml");
    const tree = doc.getElementsByTagNameNS(P, "spTree")[0];
    const id = Math.max(1, ...Array.from(doc.getElementsByTagNameNS(P, "cNvPr")).map(e => Number(e.getAttribute("id")) || 0)) + 1;
    const line = [!replaced.has("name") && "الاسم: " + info.name, !replaced.has("weight") && weight && "الوزن: " + weight, !replaced.has("date") && "التاريخ: " + date].filter(Boolean).join("     |     ");
    const h = 520000, m = 300000;
    const frag = new DOMParser().parseFromString('<root xmlns:a="' + A + '" xmlns:p="' + P + '"><p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="بيانات المريض"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="' + m + '" y="' + (cy - h - 120000) + '"/><a:ext cx="' + (cx - 2 * m) + '" cy="' + h + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>' +
      '<p:txBody><a:bodyPr wrap="square" rtlCol="1" anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr" rtl="1"/><a:r><a:rPr lang="ar-EG" sz="1800" b="1"><a:solidFill><a:srgbClr val="222222"/></a:solidFill></a:rPr><a:t>' + esc(line) + '</a:t></a:r></a:p></p:txBody></p:sp></root>', "application/xml");
    tree.appendChild(doc.importNode(frag.documentElement.firstChild, true));
    zip.file(first, ser(doc));
  }
  return {blob: await zip.generateAsync({type: "blob", mimeType: PPTX_MIME, compression: "DEFLATE"}), ratio: cy / cx};
}

// بيرسم السلايدات (HTML) عشان تتطبع. بيرجّع {host, slides: [outerHTML...]}
export async function renderSlides(blob, ratio){
  await loadScript(PREVIEW);
  const W = 960, H = Math.round(W * ratio);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-30000px;top:0;width:" + W + "px";
  document.body.append(host);
  const pv = window.pptxPreview.init(host, {width: W, height: H});
  await pv.preview(await blob.arrayBuffer());
  return {host, W, H};
}
const H2C = "https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
const JSPDF = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";

// يحوّل كل سلايد بعد إضافة بيانات المريض إلى صفحة داخل PDF.
export async function pptxToPdf(blob, ratio, filename = "diet.pdf"){
  await Promise.all([loadScript(H2C), loadScript(JSPDF)]);
  const {host} = await renderSlides(blob, ratio);
  try{
    const slides = Array.from(host.querySelectorAll(".pptx-preview-slide-wrapper"));
    if(!slides.length) throw new Error("مقدرتش أحوّل ملف PowerPoint. تأكدي إن الملف سليم.");
    await new Promise(resolve => setTimeout(resolve, 400));      // عشان الصور تخلّص تحميل
    // مقاس الصفحة = مقاس السلايد (من غير تمطيط)
    const landscape = ratio <= 1, pw = landscape ? 297 : 210, ph = Math.round(pw * ratio * 100) / 100;
    const pdf = new window.jspdf.jsPDF({orientation: landscape ? "landscape" : "portrait", unit: "mm", format: [pw, ph], compress: true});
    for(let i = 0; i < slides.length; i++){
      // pptx-preview بيحط letter-spacing سالب، وده بيفكّك حروف العربي (html2canvas بيرسم كل حرف لوحده)
      slides[i].querySelectorAll("*").forEach(e => { e.style.letterSpacing = "normal"; });
      slides[i].style.margin = "0"; slides[i].style.boxShadow = "none";
      const canvas = await window.html2canvas(slides[i], {scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false});
      if(i) pdf.addPage([pw, ph], landscape ? "landscape" : "portrait");
      pdf.addImage(canvas.toDataURL("image/jpeg", .92), "JPEG", 0, 0, pw, ph, undefined, "FAST");
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    return pdf.output("blob");
  } finally { host.remove(); }
}

