// الأنظمة الغذائية: حفظ (نص للطباعة + ملف تصميم للواتساب) وطباعة وإرسال
// ملف التصميم بيتخزّن في Firestore مقسّم قطع (من غير Firebase Storage عشان يفضل مجاني).
import { db, doc, collection, writeBatch, serverTimestamp } from "./firebase.js";
import { listDocs, where } from "./data.js";
import { toast, waLink, download } from "./ui.js";

const CHUNK = 700000;              // حروف base64 في كل قطعة (حد المستند 1MB)
export const MAX_DESIGN = 4 * 1024 * 1024;
const cache = new Map();

const blobToB64 = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] || "");
  r.onerror = () => no(new Error("مقدرتش أقرا الملف."));
  r.readAsDataURL(blob);
});

async function shrinkImage(file){
  const url = URL.createObjectURL(file);
  try{
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("الصورة مش مفهومة.")); i.src = url; });
    for(const [maxDim, q] of [[2000, .85], [1800, .75], [1500, .65], [1200, .6]]){
      const k = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement("canvas");
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
      const blob = await new Promise(r => cv.toBlob(r, "image/jpeg", q));
      if(blob && blob.size <= MAX_DESIGN) return blob;
    }
    throw new Error("الصورة كبيرة قوي حتى بعد التصغير.");
  } finally { URL.revokeObjectURL(url); }
}

// بيجهّز ملف التصميم (صورة بتتصغّر أو PDF) → {b64, type, name, size}
export async function prepareDesign(file){
  // الملف بيتخزّن زي ما هو (نفس الاسم والصيغة). الصورة الكبيرة بس (فوق 4 ميجا) بتتصغّر وبتتحوّل JPG.
  let blob = file, name = file.name;
  if(file.type.startsWith("image/")){
    if(file.size > MAX_DESIGN){ blob = await shrinkImage(file); name = name.replace(/\.[^.]+$/, "") + ".jpg"; }
  } else if(file.type !== "application/pdf") throw new Error("التصميم لازم يكون صورة أو PDF.");
  if(blob.size > MAX_DESIGN) throw new Error("الملف أكبر من 4 ميجا.");
  return {b64: await blobToB64(blob), type: blob.type, name, size: blob.size};
}

// إضافة/تعديل نظام. design = ناتج prepareDesign، أو removeDesign لمسح التصميم الحالي.
export async function saveDiet({id, name, content, design, removeDesign}){
  const ref = id ? doc(db, "diets", id) : doc(collection(db, "diets"));
  const b = writeBatch(db);
  const data = {name, content};
  if(design || removeDesign){
    if(id) (await listDocs("dietDesigns", where("dietId", "==", id))).forEach(o => b.delete(doc(db, "dietDesigns", o.id)));
    if(design){
      let n = 0;
      for(let i = 0; i < design.b64.length; i += CHUNK, n++)
        b.set(doc(collection(db, "dietDesigns")), {dietId: ref.id, idx: n, data: design.b64.slice(i, i + CHUNK)});
      Object.assign(data, {hasDesign: true, designName: design.name, designType: design.type, designSize: design.size, designVer: Date.now()});
    } else Object.assign(data, {hasDesign: false, designName: "", designType: "", designSize: 0, designVer: Date.now()});
  }
  if(id) b.update(ref, data); else b.set(ref, {hasDesign: false, ...data, createdAt: serverTimestamp()});
  await b.commit();
  cache.delete(ref.id);
  return ref.id;
}

export async function deleteDiet(d){
  const b = writeBatch(db);
  (await listDocs("dietDesigns", where("dietId", "==", d.id))).forEach(o => b.delete(doc(db, "dietDesigns", o.id)));
  b.delete(doc(db, "diets", d.id));
  await b.commit(); cache.delete(d.id);
}

// بيرجّع ملف التصميم كـ Blob (بيتخزّن مؤقتاً عشان الإرسال يبقى سريع)
export function loadDesign(d){
  if(!d || !d.hasDesign) return Promise.resolve(null);
  const key = d.id + ":" + (d.designVer || 0);
  const hit = cache.get(d.id);
  if(hit && hit.key === key) return hit.p;
  const p = (async () => {
    const parts = (await listDocs("dietDesigns", where("dietId", "==", d.id))).sort((a, b) => a.idx - b.idx);
    if(!parts.length) throw new Error("ملف التصميم مش موجود.");
    return (await fetch("data:" + (d.designType || "application/octet-stream") + ";base64," + parts.map(x => x.data).join(""))).blob();
  })();
  cache.set(d.id, {key, p}); p.catch(() => cache.delete(d.id));
  return p;
}

const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));

// طباعة النظام بدون التصميم (نص بس) — بيفتح نافذة الطباعة
export async function printDiet({patient, diet, kcal}){
  let body;
  if(diet.content && diet.content.trim()) body = '<div class="c">' + esc(diet.content) + "</div>";
  else if(diet.hasDesign){
    const blob = await loadDesign(diet);
    if(blob.type === "application/pdf"){ window.open(URL.createObjectURL(blob), "_blank"); toast("النظام ده ملف PDF بس، فتحته وإنت اطبعه من هناك."); return; }
    body = '<img src="' + URL.createObjectURL(blob) + '" style="max-width:100%">';
  } else { toast("النظام ده فاضي، ضيف له نص من صفحة «الأنظمة الغذائية».", "err"); return; }
  const html = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + esc(diet.name) + '</title><style>' +
    "body{font-family:Tahoma,Arial,sans-serif;color:#000;margin:24px;line-height:1.8}h1{font-size:22px;margin:0 0 6px}" +
    ".m{display:flex;flex-wrap:wrap;gap:4px 24px;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:14px;font-size:15px}" +
    ".c{white-space:pre-wrap;font-size:16px}</style></head><body>" +
    "<h1>" + esc(diet.name) + "</h1><div class=\"m\"><span>المريض: <b>" + esc(patient.name) + "</b></span>" +
    (kcal ? "<span>السعرات المستهدفة: <b>" + esc(kcal) + "</b></span>" : "") +
    "<span>التاريخ: " + new Date().toLocaleDateString("en-GB") + "</span></div>" + body + "</body></html>";
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.append(f);
  f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); }, 400);
}

// إرسال بالواتساب بالتصميم. موبايل: بيفتح قايمة المشاركة بالملف. كمبيوتر: بيحمّل التصميم ويفتح المحادثة.
export async function whatsappDiet({patient, diet, kcal}){
  const intro = "أهلاً " + patient.name + " 👋\nده النظام الغذائي الخاص بيك: " + diet.name + (kcal ? "\nالسعرات المستهدفة: " + kcal : "");
  const link = waLink(patient.phone) || "https://wa.me/";
  const open = text => window.open(link + "?text=" + encodeURIComponent(text), "_blank", "noopener");
  if(!diet.hasDesign){
    open(intro + (diet.content ? "\n\n" + diet.content : "")); return;
  }
  const blob = await loadDesign(diet);
  const file = new File([blob], diet.designName || ("diet." + (blob.type === "application/pdf" ? "pdf" : "jpg")), {type: blob.type});
  if(navigator.canShare && navigator.canShare({files: [file]})){
    try{ await navigator.share({files: [file], text: intro}); return; }
    catch(e){ if(e && e.name === "AbortError") return; }
  }
  download(file.name, file, file.type);
  toast("اتحمّل ملف التصميم. هيفتح الواتساب، ابعته كمرفق.", "warn");
  setTimeout(() => open(intro), 600);
}
