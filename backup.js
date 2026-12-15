// النسخة الاحتياطية PDF: كل البيانات في ملف مقروء (مرضى، ملفات طبية، زيارات، دفعات، أدوية، خدمات، موظفين، أنظمة)
import { listDocs } from "./data.js";
import { makePdf } from "./pdf.js";
import { typeName, genderName } from "./ui.js";
import { PHYSIO, NUTRITION } from "./forms.js";

const money = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("en-US");
const val = v => Array.isArray(v) ? v.join("، ") : (v == null ? "" : String(v));

// بيرجّع الحقول المتعبّية في الملف الطبي: [[السؤال, الإجابة], ...]
function medicalRows(spec, data){
  if(!data) return [];
  const rows = [];
  for(const f of spec){
    if(f.t === "h" || f.type === "diet") continue;
    const v = val(data[f.k]);
    if(v !== "") rows.push([f.label, v]);
  }
  if(data.dietName) rows.push(["النظام الغذائي", data.dietName]);
  return rows;
}

export async function backupPdf(date, onProgress){
  const [patients, visits, payments, meds, services, users, diets] = await Promise.all(
    ["patients", "visits", "payments", "meds", "services", "users", "diets"].map(n => listDocs(n).catch(() => [])));
  patients.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
  visits.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  payments.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  meds.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
  services.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));

  const blocks = [
    {p: "تاريخ النسخة: " + date + "\nمرضى: " + patients.length + " • زيارات: " + visits.length + " • دفعات: " + payments.length +
      " • أدوية: " + meds.length + " • خدمات: " + services.length + " • أنظمة غذائية: " + diets.length},
    {h: "المرضى (" + patients.length + ")"},
    {head: ["الاسم", "القسم", "النوع", "السن", "التليفون", "الجلسات", "المتبقي", "آخر زيارة"],
      rows: patients.map(p => [p.name, typeName(p.type), genderName(p.gender), p.age, p.phone, p.sessionsCount || 0, money(p.balanceDue), p.lastVisit]), empty: "لا يوجد مرضى."},
    {h: "الملفات الطبية وبيانات المرضى"}
  ];
  for(const p of patients){
    const base = [["الشكوى", p.complaint], ["العنوان", p.address], ["الوزن (كجم)", p.weight], ["الطول (سم)", p.height]].filter(r => r[1] != null && r[1] !== "");
    const rows = [...base, ...medicalRows(PHYSIO, p.physio).map(r => ["🦴 " + r[0], r[1]]), ...medicalRows(NUTRITION, p.nutrition).map(r => ["🥗 " + r[0], r[1]]),
      ...(p.dietLog && p.dietLog.length ? [["📋 الأنظمة اللي أخدها", p.dietLog.map(e => e.date + " " + e.dietName + " (" + e.via + ")").join("\n")]] : [])];
    if(!rows.length) continue;
    blocks.push({head: [p.name + " — " + typeName(p.type), ""], rows});
  }
  blocks.push(
    {h: "الزيارات (" + visits.length + ")"},
    {head: ["التاريخ", "المريض", "الجلسة", "الأدوية", "الإجمالي", "المدفوع", "سجّلها"],
      rows: visits.map(v => [v.date, v.patientName, v.attended ? (v.serviceName || "—") : "❌ غايب", (v.meds || []).map(m => m.name + "×" + m.qty).join("، "), money(v.total), money(v.paidTotal), v.createdByName]), empty: "لا يوجد."},
    {h: "الدفعات (" + payments.length + ")"},
    {head: ["التاريخ", "المريض", "المبلغ", "حصّلها"], rows: payments.map(p => [p.date, p.patientName, money(p.amount), p.createdByName]), empty: "لا يوجد."},
    {h: "الأدوية والمخزن (" + meds.length + ")"},
    {head: ["الدواء", "سعر الشراء", "سعر البيع", "الكمية"], rows: meds.map(m => [m.name, money(m.cost), money(m.sell), m.qty]), empty: "لا يوجد."},
    {h: "الجلسات والأسعار (" + services.length + ")"},
    {head: ["الخدمة", "السعر", "القسم"], rows: services.map(s => [s.name, money(s.price), s.type === "both" ? "الاتنين" : typeName(s.type)]), empty: "لا يوجد."},
    {h: "الموظفين (" + users.length + ")"},
    {head: ["الاسم", "الدور", "الإيميل", "الحالة"], rows: users.map(u => [u.name, u.role === "doctor" ? "دكتور" : "استقبال", u.email, u.active === false ? "موقوف" : "شغّال"]), empty: "لا يوجد."},
    {h: "الأنظمة الغذائية (" + diets.length + ")"},
    {head: ["النظام", "ملف الطباعة", "ملف الواتساب", "النص"], rows: diets.map(d => [d.name, d.files && d.files.print ? d.files.print.name : "—", d.files && d.files.wa ? d.files.wa.name : "—", d.content]), empty: "لا يوجد."}
  );
  return makePdf("clinic-backup-" + date + ".pdf", "🩺 نسخة احتياطية — العيادة", blocks, onProgress);
}
