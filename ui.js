// أدوات واجهة صغيرة
export function h(tag, props, ...kids){
  const e = document.createElement(tag);
  let value;
  for(const [k, v] of Object.entries(props || {})){
    if(v == null || v === false) continue;
    if(k === "class") e.className = v;
    else if(k === "style") e.style.cssText = v;
    else if(k === "value") value = v;
    else if(k === "checked") e.checked = true;
    else if(k === "disabled") e.disabled = true;
    else if(k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2).toLowerCase(), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  kids.flat(Infinity).forEach(c => {
    if(c == null || c === false) return;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  });
  if(value !== undefined) e.value = value;
  return e;
}
export const money = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("en-US") + " ج";
export function today(){
  const d = new Date(), p = n => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}
export function toast(msg, kind){
  let box = document.getElementById("toasts");
  if(!box){ box = h("div", {id: "toasts"}); document.body.append(box); }
  const t = h("div", {class: "toast " + (kind || "")}, msg);
  box.append(t); setTimeout(() => t.remove(), kind === "warn" ? 7000 : 3500);
}
export function errText(e){
  const c = e && e.code || "";
  if(c.includes("permission-denied")) return "مش مسموحلك بالعملية دي.";
  if(c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "الإيميل أو الباسورد غلط.";
  if(c.includes("email-already-in-use")) return "الإيميل ده مستخدم قبل كده.";
  if(c.includes("weak-password")) return "الباسورد ضعيف (6 حروف على الأقل).";
  if(c.includes("invalid-email")) return "الإيميل مكتوب غلط.";
  if(c.includes("too-many-requests")) return "محاولات كتير، استنى شوية.";
  if(c.includes("network")) return "مشكلة في الإنترنت.";
  return (e && e.message) || "حصلت مشكلة.";
}
export const field = (label, input) => h("label", {class: "f"}, h("span", {}, label), input);
export const badge = (text, cls) => h("span", {class: "badge " + (cls || "")}, text);
export const typeName = t => t === "physio" ? "علاج طبيعي" : t === "nutrition" ? "تغذية علاجية" : t === "both" ? "علاج طبيعي + تغذية" : (t || "");
// المريض ممكن يكون في قسم واحد أو الاتنين (type = physio | nutrition | both)
export const hasType = (p, t) => !!p && (p.type === t || p.type === "both");
export const typeFrom = (physio, nutrition) => physio && nutrition ? "both" : nutrition ? "nutrition" : "physio";
export const genderName = g => g === "male" ? "ذكر" : g === "female" ? "أنثى" : "";
export const waLink = p => { let n = String(p || "").replace(/\D/g, ""); if(n.startsWith("0")) n = "20" + n.slice(1); return n ? "https://wa.me/" + n : ""; };
const loaded = {};
export function loadScript(src){
  return loaded[src] || (loaded[src] = new Promise((ok, no) => {
    const s = document.createElement("script"); s.src = src; s.onload = ok;
    s.onerror = () => { delete loaded[src]; no(new Error("مقدرتش أحمّل مكتبة من الإنترنت.")); };
    document.head.append(s);
  }));
}
export function download(name, text, mime){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], {type: mime || "application/json"}));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
