// الأنظمة الغذائية: كل نظام ليه ملف «للطباعة» وملف «للواتساب» (PowerPoint أو PDF أو صورة).
// PowerPoint بيتحط فيه اسم المريض والوزن والتاريخ أوتوماتيك. الملفات بتتخزّن في Firestore مقسّمة قطع
// (من غير Firebase Storage عشان يفضل مجاني).
import { db, doc, collection, writeBatch, serverTimestamp } from "./firebase.js";
import { listDocs, where } from "./data.js";
import { toast, waLink, download } from "./ui.js";
import { isPptx, stampPptx, pptxToPdf } from "./pptx.js";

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
      const {blob: stamped, ratio} = await stampPptx(blob, info({patient, kcal, weight}));
      const pdf = await pptxToPdf(stamped, ratio, diet.name + ".pdf");
      const url = URL.createObjectURL(pdf);
      const tab = window.open(url, "_blank");
      if(!tab){ download(diet.name + ".pdf", pdf, "application/pdf"); toast("اتحمّل ملف PDF للطباعة."); }
      else toast("اتجهّز ملف PDF ببيانات المريض. اطبعيه من الملف المفتوح.");
      setTimeout(() => URL.revokeObjectURL(url), 120000);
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

const toB64 = blobToB64;
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => (b % 36).toString(36)).join("");

// بيرفع الملف كلينك سري (share.html#token) وبيرجّع اللينك
async function shareLink(blob, name){
  const b64 = await toB64(blob), t = token(), writes = [];
  for(let i = 0, n = 0; i < b64.length; i += CHUNK, n++){
    const data = b64.slice(i, i + CHUNK), id = t + "_" + n;
    writes.push(b => b.set(doc(db, "shareChunks", id), {data}));
  }
  for(let i = 0; i < writes.length; i += 5){ const b = writeBatch(db); writes.slice(i, i + 5).forEach(w => w(b)); await b.commit(); }
  const b = writeBatch(db);
  b.set(doc(db, "shares", t), {name, type: blob.type || "application/pdf", chunks: writes.length, createdAt: serverTimestamp()});
  await b.commit();
  return location.origin + location.pathname.replace(/[^/]*$/, "") + "share.html#" + t;
}

// واتساب: بيفتح محادثة رقم المريض (واتساب أو بيزنس) برسالة «أهلاً + اسم المريض + لينك النظام PDF» جاهزة للإرسال.
// الـ PDF (بعد وضع الاسم والوزن والتاريخ) بيتخزّن بلينك سري والمريض يفتحه من الرسالة. مفيش تنزيل.
export async function whatsappDiet({patient, diet, kcal, weight}){
  const phone = waLink(patient.phone);
  if(!phone){ toast("رقم موبايل المريض غير مسجل. أضيفي الرقم في بياناته أولاً.", "err"); return; }
  const go = text => phone + "?text=" + encodeURIComponent(text);
  const hello = "أهلاً " + patient.name;
  const slot = hasFile(diet, "wa") ? "wa" : hasFile(diet, "print") ? "print" : null;
  if(!slot){ window.open(go(hello + (diet.content ? "\n\n" + diet.content : "")), "_blank", "noopener"); return; }
  // نفتح النافذة فوراً (قبل التجهيز) عشان المتصفح مايمنعهاش
  const w = window.open("", "_blank");
  toast("جاري تجهيز الملف...", "warn");
  try{
    let blob = await loadDesign(diet, slot); const m = diet.files[slot];
    let name = m.name;
    if(isPptx(m.type, m.name)){
      const stamped = await stampPptx(blob, info({patient, kcal, weight}));
      blob = await pptxToPdf(stamped.blob, stamped.ratio, diet.name + ".pdf");
      name = String((diet.name || "النظام الغذائي") + " - " + patient.name).replace(/[\\/:*?"<>|#&']/g, " ").replace(/\s+/g, " ").trim() + ".pdf";
    }
    const link = await shareLink(blob, name);
    const url = go(hello + "\nده النظام الغذائي الخاص بيك:\n" + link);
    if(w) w.location.href = url; else window.open(url, "_blank", "noopener");
  }catch(e){ if(w) w.close(); throw e; }
}
