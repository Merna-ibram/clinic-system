import { auth, db, configReady, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, doc, getDoc } from "./firebase.js";
import { h, toast, errText, field } from "./ui.js";
import * as V from "./views.js";
import * as D from "./views-doctor.js";

const root = document.getElementById("app");
let user = null;

const NAV = {
  doctor: [["home", "الرئيسية"], ["patients/physio", "علاج طبيعي"], ["patients/nutrition", "تغذية علاجية"], ["diets", "الأنظمة الغذائية"], ["patients", "كل المرضى"],
    ["new-patient", "مريض جديد"], ["today", "النهاردة"], ["meds", "الأدوية"], ["services", "الجلسات والأسعار"], ["report", "التقرير"], ["staff", "الموظفين"]],
  reception: [["new-patient", "مريض جديد"], ["patients", "المرضى"], ["today", "زياراتي النهاردة"]]
};
const DOCTOR_ONLY = ["home", "meds", "services", "report", "staff", "diets"];

if(!configReady){
  root.replaceChildren(h("div", {class: "card"}, h("h3", {}, "⚙️ الإعداد ناقص"),
    h("p", {}, "افتح ملف firebase-config.js وحط إعدادات مشروع Firebase بتاعك (الخطوات في README).")));
} else {
  onAuthStateChanged(auth, async u => {
    if(!u){ user = null; return renderLogin(); }
    try{
      const s = await getDoc(doc(db, "users", u.uid));
      if(!s.exists() || s.data().active === false) return renderBlocked();
      user = {uid: u.uid, email: u.email, ...s.data()};
      route();
    }catch(e){ renderBlocked(errText(e)); }
  });
  window.addEventListener("hashchange", () => user && route());
}

function renderLogin(){
  const em = h("input", {type: "email", required: true, autocomplete: "username"});
  const pw = h("input", {type: "password", required: true, autocomplete: "current-password"});
  const msg = h("p", {class: "hint"});
  const form = h("form", {class: "card login", onsubmit: async ev => {
    ev.preventDefault(); msg.className = "hint"; msg.textContent = "لحظة...";
    try{ await signInWithEmailAndPassword(auth, em.value.trim(), pw.value); }
    catch(e){ msg.className = "hint err"; msg.textContent = errText(e); }
  }}, h("h2", {style: "margin-top:0"}, "🩺 نظام العيادة"), field("الإيميل", em), field("الباسورد", pw),
    h("button", {class: "pri", type: "submit"}, "دخول"),
    h("button", {type: "button", class: "linkbtn", onclick: async () => {
      if(!em.value.trim()){ msg.className = "hint err"; msg.textContent = "اكتب الإيميل الأول."; return; }
      try{ await sendPasswordResetEmail(auth, em.value.trim()); msg.className = "hint ok"; msg.textContent = "بعتنالك رابط تغيير الباسورد."; }
      catch(e){ msg.className = "hint err"; msg.textContent = errText(e); }
    }}, "نسيت الباسورد؟"), msg);
  root.replaceChildren(form);
}

function renderBlocked(err){
  root.replaceChildren(h("div", {class: "card login"}, h("h3", {}, "الحساب مش مفعّل"),
    h("p", {}, err || "حسابك مش مربوط بالعيادة أو متوقف. كلّم الدكتور."),
    h("button", {onclick: () => signOut(auth)}, "خروج")));
}

function route(){
  const parts = (location.hash.replace(/^#\/?/, "") || "").split("/");
  let page = parts[0] || (user.role === "doctor" ? "home" : "new-patient");
  const arg = parts[1];
  if(DOCTOR_ONLY.includes(page) && user.role !== "doctor"){ location.hash = "#/new-patient"; return; }
  const cur = parts.slice(0, page === "patients" && arg ? 2 : 1).join("/") || page;
  const nav = h("nav", {}, NAV[user.role === "doctor" ? "doctor" : "reception"].map(([p, t]) =>
    h("a", {href: "#/" + p, class: p === cur ? "on" : ""}, t)));
  const view = h("main", {});
  root.replaceChildren(
    h("header", {}, h("b", {}, "🩺 " + (user.role === "doctor" ? "الدكتور" : "الاستقبال") + " — " + user.name),
      h("button", {class: "mini", onclick: () => signOut(auth)}, "خروج")), nav, view);
  const ctx = {user, arg, go: p => { location.hash = "#/" + p; }};
  const pages = {home: D.home, diets: D.dietsPage, meds: D.medsPage, services: D.servicesPage, report: D.reportPage, staff: D.staffPage,
    "new-patient": V.newPatient, patients: V.patientsList, patient: V.patientPage, today: V.todayPage};
  const fn = pages[page] || (user.role === "doctor" ? D.home : V.newPatient);
  Promise.resolve(fn(view, ctx)).catch(e => { view.replaceChildren(h("div", {class: "alert"}, errText(e))); console.error(e); });
}
