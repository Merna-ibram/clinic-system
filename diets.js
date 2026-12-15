// الأنظمة الغذائية: كل نظام ليه ملف «للطباعة» وملف «للواتساب» (PowerPoint أو PDF أو صورة).
// PowerPoint بيتحط فيه اسم المريض والوزن والتاريخ أوتوماتيك. الملفات بتتخزّن في Firestore مقسّمة قطع
// (من غير Firebase Storage عشان يفضل مجاني).
import { db, doc, collection, writeBatch, serverTimestamp } from "./firebase.js";
import { listDocs, where } from "./data.js";
import { toast, waLink, download } from "./ui.js";
import { isPptx, stampPptx, renderSlides } from "./pptx.js";

const CHUNK = 700000;                      // حروف base64 في كل قطعة (حد المستند 1MB)
export const MAX_FILE = 10 * 1024 * 1024;
export const SLOTS = {print: "للطباعة", wa: "للواتساب"};
const cache = new Map();

const blobToB64 = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(",")[1] || "");
  r.onerror = () => no(new Error("مقدرتش أقرا الملف."));
  r.readAsDataURL(blob);
});

// بيجهّز الملف (PowerPoint / PDF / صورة) من غير ما يغيّر فيه حاجة → {b64, type, name, size}
export async function prepareDesign(file){
  const ok = isPptx(file.type, file.name) || file.type === "application/pdf" || file.type.startsWith("image/");
  if(!ok) throw new Error("الملف لازم يكون PowerPoint (.pptx) أو PDF أو صورة.");
  if(file.size > MAX_FILE) throw new Error("الملف أكبر من 10 ميجا.");
  const type = isPptx(file.type, file.name) ? "application/vnd.openxmlformats-officedocument.presentationml.presentation" : file.type;
  return {b64: await blobToB64(file), type, name: file.name, size: file.size};
}

// إضافة/تعديل نظام. files = {print: ناتج prepareDesign | null, wa: ...}، remove = {print: bool, wa: bool}
// old = النظام الحالي (لو تعديل)
export async function saveDiet({id, old, name, content, files = {}, remove = {}}){
  const ref = id ? doc(db, "diets", id) : doc(collection(db, "diets"));
  const meta = {...((old && old.files) || {})};
  const writes = [];            // كل عنصر = دالة بتضيف على batch
  for(const slot of Object.keys(SLOTS)){
    const f = files[slot];
    if(!f && !remove[slot]) continue;
    if(id) (await listDocs("dietDesigns", where("dietId", "==", id))).filter(o => o.slot === slot)
      .forEach(o => writes.push(b => b.delete(doc(db, "dietDesigns", o.id))));
    if(f){
      for(let i = 0, n = 0; i < f.b64.length; i += CHUNK, n++){
        const part = f.b64.slice(i, i + CHUNK), idx = n;
        writes.push(b => b.set(doc(collection(db, "dietDesigns")), {dietId: ref.id, slot, idx, data: part}));
      }
      meta[slot] = {name: f.name, type: f.type, size: f.size, ver: Date.now()};
    } else delete meta[slot];
  }
  // كل batch بحجم صغير (حد الطلب 10MB)، ومستند النظام آخر حاجة
  for(let i = 0; i < writes.length; i += 5){
    const b = writeBatch(db); writes.slice(i, i + 5).forEach(w => w(b)); await b.commit();
  }
  const data = {name, content, files: meta};
  const b = writeBatch(db);
  if(id) b.update(ref, data); else b.set(ref, {...data, createdAt: serverTimestamp()});
  await b.commit();
  [...Object.keys(SLOTS)].forEach(s => cache.delete(ref.id + ":" + s));
  return ref.id;
}

export async function deleteDiet(d){
  const parts = await listDocs("dietDesigns", where("dietId", "==", d.id));
  for(let i = 0; i < parts.length; i += 400){
    const b = writeBatch(db); parts.slice(i, i + 400).forEach(o => b.delete(doc(db, "dietDesigns", o.id))); await b.commit();
  }
  const b = writeBatch(db); b.delete(doc(db, "diets", d.id)); await b.commit();
}

// ملف الطباعة/الواتساب كـ Blob (بيتخزّن مؤقتاً عشان الإرسال يبقى سريع)
export function loadDesign(d, slot = "wa"){
  const m = d && d.files && d.files[slot];
  if(!m) return Promise.resolve(null);
  const key = d.id + ":" + slot, hit = cache.get(key);
  if(hit && hit.ver === m.ver) return hit.p;
  const p = (async () => {
    const parts = (await listDocs("dietDesigns", where("dietId", "==", d.id))).filter(x => x.slot === slot).sort((a, b) => a.idx - b.idx);
    if(!parts.length) throw new Error("الملف مش موجود.");
    return (await fetch("data:" + (m.type || "application/octet-stream") + ";base64," + parts.map(x => x.data).join(""))).blob();
  })();
  cache.set(key, {ver: m.ver, p}); p.catch(() => cache.delete(key));
  return p;
}
export const hasFile = (d, slot) => !!(d && d.files && d.files[slot]);

const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const info = ({patient, kcal, weight}) => ({name: patient.name, weight, kcal});

function printHtml(title, body, css){
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.append(f);
  f.contentDocument.open();
  f.contentDocument.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + esc(title) + "</title><style>" + css + "</style></head><body>" + body + "</body></html>");
  f.contentDocument.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); }, 600);
  return f;
}

// طباعة: ملف «الطباعة» (PowerPoint بيتحط فيه بيانات المريض)، وإلا النص، وإلا ملف الواتساب.
export async function printDiet({patient, diet, kcal, weight}){
  const slot = hasFile(diet, "print") ? "print" : (diet.content && diet.content.trim()) ? null : hasFile(diet, "wa") ? "wa" : null;
  if(slot){
    const blob = await loadDesign(diet, slot), m = diet.files[slot];
    if(isPptx(m.type, m.name)){
      const {blob: out, ratio} = await stampPptx(blob, info({patient, kcal, weight}));
      const {host, W, H} = await renderSlides(out, ratio);
      const land = ratio <= 1, pw = land ? 1122 : 794, ph = land ? 794 : 1122, k = Math.min(pw / W, ph / H);
      const pages = Array.from(host.querySelectorAll(":scope > div, :scope > div > div")).length ? host.innerHTML : "";
      // كل سلايد في صفحة، متصغّرة/متكبّرة على قد الورقة
      const slides = Array.from(host.querySelectorAll(".pptx-preview-slide-wrapper"));
      const body = (slides.length ? slides.map(s => s.outerHTML) : [pages]).map(h => '<div class="pg"><div class="sl">' + h + "</div></div>").join("");
      printHtml(diet.name, body, "@page{size:A4 " + (land ? "landscape" : "portrait") + ";margin:0}html,body{margin:0;padding:0}" +
        ".pg{width:" + pw + "px;height:" + ph + "px;overflow:hidden;page-break-after:always;position:relative}" +
        ".sl{position:absolute;top:0;left:0;transform-origin:top left;transform:scale(" + k + ") translate(" + ((pw / k - W) / 2) + "px,0);width:" + W + "px}" +
        ".pptx-preview-slide-wrapper{margin:0!important;box-shadow:none!important}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}");
      setTimeout(() => host.remove(), 90000);
      return;
    }
    if(m.type === "application/pdf"){ window.open(URL.createObjectURL(blob), "_blank"); toast("الملف PDF، فتحته وإنت اطبعه من هناك."); return; }
    printHtml(diet.name, '<img src="' + URL.createObjectURL(blob) + '" style="max-width:100%">', "body{margin:0}");
    return;
  }
  if(!(diet.content && diet.content.trim())){ toast("النظام ده مفيهوش ملف ولا نص للطباعة.", "err"); return; }
  printHtml(diet.name, "<h1>" + esc(diet.name) + '</h1><div class="m"><span>المريض: <b>' + esc(patient.name) + "</b></span>" +
    (weight ? "<span>الوزن: <b>" + esc(weight) + " كجم</b></span>" : "") + (kcal ? "<span>السعرات: <b>" + esc(kcal) + "</b></span>" : "") +
    "<span>التاريخ: " + new Date().toLocaleDateString("en-GB") + '</span></div><div class="c">' + esc(diet.content) + "</div>",
    "body{font-family:Tahoma,Arial,sans-serif;margin:24px;line-height:1.8}h1{font-size:22px;margin:0 0 6px}" +
    ".m{display:flex;flex-wrap:wrap;gap:4px 24px;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:14px}.c{white-space:pre-wrap;font-size:16px}");
}

// واتساب: ملف «الواتساب» (وإلا ملف الطباعة). PowerPoint بيتحط فيه بيانات المريض.
// موبايل: قايمة المشاركة بالملف. كمبيوتر: بيحمّل الملف ويفتح المحادثة.
export async function whatsappDiet({patient, diet, kcal, weight}){
  const intro = "أهلاً " + patient.name + " 👋\nده النظام الغذائي الخاص بيك: " + diet.name + (kcal ? "\nالسعرات المستهدفة: " + kcal : "");
  const link = waLink(patient.phone) || "https://wa.me/";
  const open = text => window.open(link + "?text=" + encodeURIComponent(text), "_blank", "noopener");
  const slot = hasFile(diet, "wa") ? "wa" : hasFile(diet, "print") ? "print" : null;
  if(!slot){ open(intro + (diet.content ? "\n\n" + diet.content : "")); return; }
  let blob = await loadDesign(diet, slot); const m = diet.files[slot];
  let name = m.name;
  if(isPptx(m.type, m.name)) blob = (await stampPptx(blob, info({patient, kcal, weight}))).blob;
  const file = new File([blob], name, {type: blob.type || m.type});
  if(navigator.canShare && navigator.canShare({files: [file]})){
    try{ await navigator.share({files: [file], text: intro}); return; }
    catch(e){ if(e && e.name === "AbortError") return; }
  }
  download(file.name, file, file.type);
  toast("اتحمّل الملف. هيفتح الواتساب، ابعته كمرفق.", "warn");
  setTimeout(() => open(intro), 600);
}
