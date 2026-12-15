// صفحات الدكتور: الرئيسية، الأدوية، الخدمات، التقرير، الموظفين
import { h, money, today, toast, errText, field, badge, typeName, download } from "./ui.js";
import { db, auth, doc, collection, addDoc, setDoc, updateDoc, deleteDoc, serverTimestamp,
  firebaseConfig, initializeApp, getAuth, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail } from "./firebase.js";
import { listDocs, where, exportAll, LOW_STOCK } from "./data.js";
import { summarize } from "./calc.js";
import { backupPdf } from "./backup.js";
import { prepareDesign, saveDiet, deleteDiet, loadDesign } from "./diets.js";

const num = v => Number(v) || 0;
const stat = (label, value, cls) => h("div", {class: cls || ""}, h("b", {}, value), h("small", {}, label));

// ---------- الرئيسية ----------
export async function home(c, {user}){
  c.append(h("h2", {}, "أهلاً يا دكتور 👋"), h("p", {class: "muted"}, "جاري التحميل..."));
  const d = today();
  const [meds, debtors, vs, ps] = await Promise.all([listDocs("meds"), listDocs("patients", where("balanceDue", ">", 0)),
    listDocs("visits", where("date", "==", d)), listDocs("payments", where("date", "==", d))]);
  const s = summarize(vs, ps), low = meds.filter(m => num(m.qty) <= LOW_STOCK).sort((a, b) => a.qty - b.qty);
  c.replaceChildren(h("h2", {}, "أهلاً يا دكتور 👋"),
    h("div", {class: "stats"}, stat("جلسات النهاردة", s.sessions), stat("حساب النهاردة", money(s.billed)), stat("اتحصّل", money(s.collected), "ok")),
    low.length ? h("div", {class: "alert"}, h("b", {}, "⚠️ أدوية قربت تخلص: "), low.map(m => h("a", {href: "#/meds"}, " " + m.name + " (باقي " + m.qty + ") "))) : null,
    h("h3", {}, "مديونيات المرضى (" + debtors.length + ")"),
    debtors.length ? h("div", {class: "list"}, debtors.sort((a, b) => b.balanceDue - a.balanceDue).map(p => h("a", {class: "row", href: "#/patient/" + p.id},
      h("div", {class: "grow"}, h("b", {}, p.name), h("small", {}, typeName(p.type))), badge(money(p.balanceDue), "bad")))) : h("p", {class: "muted"}, "مفيش مديونيات 👍"),
    h("h3", {}, "نسخة احتياطية"),
    h("p", {class: "muted"}, "حمّل نسخة من كل البيانات (PDF) واحتفظ بيها في مكان آمن."),
    h("div", {class: "row2"},
      h("button", {class: "pri", onclick: async ev => {
        const b = ev.currentTarget, t = b.textContent; b.disabled = true;
        try{
          b.textContent = "جاري التجهيز...";
          await backupPdf(d, (i, n) => { b.textContent = "جاري التجهيز... صفحة " + i + " من " + n; });
          toast("اتحمّلت النسخة الاحتياطية ✓");
        }catch(e){ toast(errText(e), "err"); }
        b.textContent = t; b.disabled = false;
      }}, "⬇️ تحميل نسخة احتياطية (PDF)"),
      h("button", {class: "mini", title: "ملف قابل للاسترجاع برمجياً", onclick: async ev => {
        const b = ev.currentTarget; b.disabled = true;
        try{ download("clinic-backup-" + d + ".json", await exportAll()); }catch(e){ toast(errText(e), "err"); }
        b.disabled = false;
      }}, "JSON (اختياري)")));
}

// ---------- الأدوية ----------
export async function medsPage(c){
  c.append(h("h2", {}, "الأدوية والمخزن"));
  const box = h("div", {});
  const nm = h("input", {type: "text", placeholder: "اسم الدواء", required: true});
  const cost = h("input", {type: "number", step: "any", min: 0, placeholder: "سعر الشراء", required: true});
  const sell = h("input", {type: "number", step: "any", min: 0, placeholder: "سعر البيع", required: true});
  const qty = h("input", {type: "number", min: 0, placeholder: "الكمية", required: true});
  const form = h("form", {class: "card", onsubmit: async ev => {
    ev.preventDefault();
    try{
      await addDoc(collection(db, "meds"), {name: nm.value.trim(), cost: num(cost.value), sell: num(sell.value), qty: num(qty.value), createdAt: serverTimestamp()});
      toast("اتضاف ✓"); form.reset(); draw();
    }catch(e){ toast(errText(e), "err"); }
  }}, h("h3", {style: "margin-top:0"}, "إضافة دواء"), nm, h("div", {class: "grid2"}, cost, sell), qty, h("button", {class: "pri", type: "submit"}, "إضافة"));
  c.append(form, box);
  async function draw(){
    const meds = await listDocs("meds"); meds.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
    box.replaceChildren(h("p", {class: "muted"}, "التحذير بيظهر لما الباقي " + LOW_STOCK + " أو أقل."),
      ...meds.map(m => {
        const i = {n: h("input", {type: "text", value: m.name}), c: h("input", {type: "number", step: "any", value: m.cost}),
          s: h("input", {type: "number", step: "any", value: m.sell}), q: h("input", {type: "number", value: m.qty})};
        return h("div", {class: "card " + (num(m.qty) <= LOW_STOCK ? "lowcard" : "")},
          num(m.qty) <= LOW_STOCK ? h("div", {class: "alert"}, "⚠️ باقي " + m.qty + " بس") : null,
          field("الاسم", i.n), h("div", {class: "grid3"}, field("شراء", i.c), field("بيع", i.s), field("الكمية", i.q)),
          h("div", {class: "row2"},
            h("button", {class: "pri", onclick: async () => {
              try{ await updateDoc(doc(db, "meds", m.id), {name: i.n.value.trim(), cost: num(i.c.value), sell: num(i.s.value), qty: num(i.q.value)}); toast("اتحفظ ✓"); draw(); }catch(e){ toast(errText(e), "err"); }
            }}, "حفظ"),
            h("button", {class: "danger", onclick: async () => {
              if(!confirm("تمسح " + m.name + "؟")) return;
              try{ await deleteDoc(doc(db, "meds", m.id)); draw(); }catch(e){ toast(errText(e), "err"); }
            }}, "حذف")));
      }), meds.length ? null : h("p", {class: "muted"}, "لسه مفيش أدوية."));
  }
  draw();
}

// ---------- الخدمات والأسعار ----------
export async function servicesPage(c){
  c.append(h("h2", {}, "الجلسات والأسعار"));
  const box = h("div", {});
  const nm = h("input", {type: "text", placeholder: "اسم الخدمة (مثلاً: جلسة علاج طبيعي)", required: true});
  const pr = h("input", {type: "number", step: "any", min: 0, placeholder: "السعر", required: true});
  const tp = h("select", {}, h("option", {value: "physio"}, "علاج طبيعي"), h("option", {value: "nutrition"}, "تغذية علاجية"), h("option", {value: "both"}, "الاتنين"));
  const form = h("form", {class: "card", onsubmit: async ev => {
    ev.preventDefault();
    try{ await addDoc(collection(db, "services"), {name: nm.value.trim(), price: num(pr.value), type: tp.value}); toast("اتضافت ✓"); form.reset(); draw(); }
    catch(e){ toast(errText(e), "err"); }
  }}, h("h3", {style: "margin-top:0"}, "إضافة خدمة"), nm, h("div", {class: "grid2"}, pr, tp), h("button", {class: "pri", type: "submit"}, "إضافة"));
  c.append(form, box);
  async function draw(){
    const list = await listDocs("services"); list.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
    box.replaceChildren(...list.map(s => {
      const n = h("input", {type: "text", value: s.name}), p = h("input", {type: "number", step: "any", value: s.price});
      const t = h("select", {value: s.type}, h("option", {value: "physio"}, "علاج طبيعي"), h("option", {value: "nutrition"}, "تغذية علاجية"), h("option", {value: "both"}, "الاتنين"));
      return h("div", {class: "card"}, field("الاسم", n), h("div", {class: "grid2"}, field("السعر", p), field("النوع", t)),
        h("div", {class: "row2"},
          h("button", {class: "pri", onclick: async () => { try{ await updateDoc(doc(db, "services", s.id), {name: n.value.trim(), price: num(p.value), type: t.value}); toast("اتحفظ ✓"); }catch(e){ toast(errText(e), "err"); } }}, "حفظ"),
          h("button", {class: "danger", onclick: async () => { if(!confirm("تمسح الخدمة؟ الزيارات القديمة مش هتتأثر.")) return; try{ await deleteDoc(doc(db, "services", s.id)); draw(); }catch(e){ toast(errText(e), "err"); } }}, "حذف")));
    }), list.length ? null : h("p", {class: "muted"}, "لسه مفيش خدمات. ضيف الجلسات وأسعارها."));
  }
  draw();
}

// ---------- التقرير ----------
export async function reportPage(c){
  c.append(h("h2", {}, "تقرير الجلسات والحسابات"));
  const from = h("input", {type: "date", value: today()}), to = h("input", {type: "date", value: today()});
  const out = h("div", {});
  const go = h("button", {class: "pri", onclick: load}, "عرض");
  c.append(h("div", {class: "card noprint"}, h("div", {class: "grid2"}, field("من", from), field("إلى", to)),
    h("div", {class: "row2"}, go, h("button", {onclick: () => window.print()}, "🖨️ طباعة / PDF"))), out);
  async function load(){
    const f = from.value, t = to.value; if(!f || !t || f > t){ toast("اختار فترة صحيحة", "err"); return; }
    out.replaceChildren(h("p", {class: "muted"}, "جاري التحميل..."));
    try{
      const [vs, ps] = await Promise.all([listDocs("visits", where("date", ">=", f), where("date", "<=", t)),
        listDocs("payments", where("date", ">=", f), where("date", "<=", t))]);
      vs.sort((a, b) => (a.date || "").localeCompare(b.date || "")); ps.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      const s = summarize(vs, ps);
      const byMed = {};
      vs.forEach(v => (v.meds || []).forEach(m => { const r = byMed[m.name] || (byMed[m.name] = {qty: 0, rev: 0, cost: 0}); r.qty += m.qty; r.rev += m.qty * m.sell; r.cost += m.qty * m.cost; }));
      const T = (head, rows) => h("div", {class: "tbl"}, h("table", {}, h("thead", {}, h("tr", {}, head.map(x => h("th", {}, x)))), h("tbody", {}, rows)));
      out.replaceChildren(
        h("h3", {}, "الفترة: " + (f === t ? f : f + " → " + t)),
        h("div", {class: "stats"}, stat("جلسات حضرت", s.sessions), stat("غياب", s.absent), stat("إيراد الجلسات", money(s.services))),
        h("div", {class: "stats"}, stat("مبيعات الأدوية", money(s.medsSales)), stat("إجمالي الحساب", money(s.billed)), stat("اللي اتحصّل فعلاً", money(s.collected), "ok")),
        h("div", {class: "stats"}, stat("متبقي على المرضى", money(s.due), s.due > 0 ? "bad" : ""), stat("تكلفة الأدوية", money(s.medsCost)), stat("صافي ربح الأدوية", money(s.medsProfit), "ok")),
        h("h3", {}, "حسب الموظف"),
        T(["الموظف", "زيارات سجّلها", "حساب", "حصّل"], Object.entries(s.byStaff).map(([n, r]) => h("tr", {}, h("td", {}, n), h("td", {}, r.visits), h("td", {}, money(r.billed)), h("td", {}, money(r.collected))))),
        h("h3", {}, "الأدوية المصروفة"),
        Object.keys(byMed).length ? T(["الدواء", "الكمية", "المبيعات", "التكلفة", "الربح"], Object.entries(byMed).map(([n, r]) => h("tr", {}, h("td", {}, n), h("td", {}, r.qty), h("td", {}, money(r.rev)), h("td", {}, money(r.cost)), h("td", {}, money(r.rev - r.cost))))) : h("p", {class: "muted"}, "لا يوجد."),
        h("div", {class: "profit"}, "صافي ربح الأدوية = سعر البيع − سعر الشراء = ", h("b", {}, money(s.medsProfit))),
        h("h3", {}, "تفاصيل الزيارات (" + vs.length + ")"),
        T(["التاريخ", "المريض", "الجلسة", "الأدوية", "الإجمالي", "المدفوع", "سجّلها"], vs.map(v => h("tr", {},
          h("td", {}, v.date), h("td", {}, h("a", {href: "#/patient/" + v.patientId}, v.patientName)), h("td", {}, v.attended ? (v.serviceName || "—") : "❌ غايب"),
          h("td", {}, (v.meds || []).map(m => m.name + "×" + m.qty).join("، ") || "—"), h("td", {}, money(v.total)), h("td", {}, money(v.paidTotal)), h("td", {}, v.createdByName)))),
        h("h3", {}, "الدفعات المحصّلة (" + ps.length + ")"),
        T(["التاريخ", "المريض", "المبلغ", "حصّلها"], ps.map(p => h("tr", {}, h("td", {}, p.date), h("td", {}, p.patientName), h("td", {}, money(p.amount)), h("td", {}, p.createdByName)))));
    }catch(e){ out.replaceChildren(h("p", {class: "alert"}, errText(e))); }
  }
  load();
}

// ---------- الموظفين ----------
let secondary = null;
export async function staffPage(c, {user}){
  c.append(h("h2", {}, "الموظفين (الاستقبال)"));
  const nm = h("input", {type: "text", placeholder: "اسم الموظف", required: true});
  const em = h("input", {type: "email", placeholder: "الإيميل", required: true});
  const pw = h("input", {type: "text", placeholder: "باسورد مؤقت (6 حروف على الأقل)", required: true, minlength: 6});
  const msg = h("p", {class: "hint"});
  const box = h("div", {});
  const form = h("form", {class: "card", onsubmit: async ev => {
    ev.preventDefault(); msg.textContent = "جاري الإنشاء...";
    try{
      secondary = secondary || initializeApp(firebaseConfig, "staff-creator");
      const a2 = getAuth(secondary);
      const cred = await createUserWithEmailAndPassword(a2, em.value.trim(), pw.value);
      await signOut(a2);
      await setDoc(doc(db, "users", cred.user.uid), {name: nm.value.trim(), email: em.value.trim(), role: "reception", active: true, createdAt: serverTimestamp()});
      msg.textContent = "اتعمل ✓ ادّيله الإيميل والباسورد، وممكن يغيّره من «نسيت الباسورد».";
      form.reset(); draw();
    }catch(e){ msg.textContent = errText(e); }
  }}, h("h3", {style: "margin-top:0"}, "إضافة موظف استقبال"), nm, em, pw, h("button", {class: "pri", type: "submit"}, "إنشاء الحساب"), msg);
  c.append(form, box);
  async function draw(){
    const us = await listDocs("users"); us.sort((a, b) => (a.role || "").localeCompare(b.role || ""));
    box.replaceChildren(...us.map(u => h("div", {class: "card"},
      h("div", {class: "top"}, h("b", {}, u.name), badge(u.role === "doctor" ? "دكتور" : "استقبال", "info"), badge(u.active === false ? "موقوف" : "شغّال", u.active === false ? "bad" : "ok")),
      h("small", {class: "muted", style: "direction:ltr;display:block"}, u.email || ""),
      u.id === user.uid ? null : h("div", {class: "row2"},
        h("button", {onclick: async () => { try{ await updateDoc(doc(db, "users", u.id), {active: u.active === false}); draw(); }catch(e){ toast(errText(e), "err"); } }}, u.active === false ? "تشغيل" : "إيقاف"),
        u.email ? h("button", {onclick: async () => { try{ await sendPasswordResetEmail(auth, u.email); toast("اتبعت رابط تغيير الباسورد ✓"); }catch(e){ toast(errText(e), "err"); } }}, "رابط تغيير الباسورد") : null))));
  }
  draw();
}

// ---------- الأنظمة الغذائية ----------
const SLOT_HELP = {print: "ملف الطباعة (PowerPoint بدون تصميم)", wa: "ملف الواتساب (PowerPoint بالتصميم)"};
export async function dietsPage(c){
  c.append(h("h2", {}, "الأنظمة الغذائية"),
    h("p", {class: "muted"}, "ارفع ملفين PowerPoint منفصلين لكل نظام: نسخة للطباعة ونسخة للواتساب. اكتب {{الاسم}} و{{الوزن}} و{{التاريخ}} في أماكنها داخل كل ملف، وهيتبدّلوا تلقائيًا ببيانات المريض. لو ما أضفتيش المتغيرات، هتظهر البيانات في شريط أسفل أول سلايد. عند اختيار الطباعة أو الواتساب، ملف PowerPoint هيتحوّل تلقائيًا إلى PDF بعد إضافة البيانات. ممكن كمان ترفعي PDF أو صورة، لكن مش هيتضاف لهم بيانات تلقائيًا."));
  const box = h("div", {});
  const nm = h("input", {type: "text", placeholder: "اسم النظام (مثلاً: كيتو 1500 سعر)", required: true});
  const txt = h("textarea", {rows: 3, placeholder: "نص بديل للطباعة لو مفيش ملف (اختياري)"});
  const accept = ".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/pdf,image/*";
  const fp = h("input", {type: "file", accept}), fw = h("input", {type: "file", accept});
  const msg = h("p", {class: "hint"});
  const form = h("form", {class: "card", onsubmit: async ev => {
    ev.preventDefault(); const btn = form.querySelector("button[type=submit]"); btn.disabled = true; msg.className = "hint"; msg.textContent = "جاري الرفع...";
    try{
      const files = {print: fp.files[0] ? await prepareDesign(fp.files[0]) : null, wa: fw.files[0] ? await prepareDesign(fw.files[0]) : null};
      if(!files.print && !files.wa && !txt.value.trim()) throw new Error("ارفع ملف واحد على الأقل (أو اكتب نص).");
      await saveDiet({name: nm.value.trim(), content: txt.value.trim(), files});
      toast("اتضاف النظام ✓"); msg.textContent = ""; form.reset(); draw();
    }catch(e){ msg.className = "hint err"; msg.textContent = errText(e); }
    btn.disabled = false;
  }}, h("h3", {style: "margin-top:0"}, "إضافة نظام غذائي"), nm,
    field(SLOT_HELP.print, fp), field(SLOT_HELP.wa, fw), field("نص بديل للطباعة (اختياري)", txt),
    h("button", {class: "pri", type: "submit"}, "⬆️ رفع النظام"), msg);
  c.append(form, box);
  async function draw(){
    const list = await listDocs("diets"); list.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
    box.replaceChildren(...list.map(d => {
      const n = h("input", {type: "text", value: d.name}), t = h("textarea", {rows: 3, value: d.content || ""});
      const slots = {};
      const slotRow = slot => {
        const m = d.files && d.files[slot], nf = h("input", {type: "file", accept}), rm = h("input", {type: "checkbox"});
        slots[slot] = {nf, rm};
        return h("div", {class: "slotbox"}, h("b", {}, SLOT_HELP[slot]),
          m ? h("div", {class: "row2"}, h("span", {class: "grow"}, "📎 " + m.name + " (" + Math.max(1, Math.round((m.size || 0) / 1024)) + " ك.ب)"),
            h("button", {type: "button", class: "mini", onclick: async () => {
              try{ const u = URL.createObjectURL(await loadDesign(d, slot)); const a = h("a", {href: u, download: m.name, target: "_blank"}); document.body.append(a); a.click(); a.remove(); }
              catch(e){ toast(errText(e), "err"); }
            }}, "تحميل"),
            h("label", {class: "chip"}, rm, h("span", {}, "شيل"))) : h("small", {class: "muted"}, "مفيش ملف."),
          field(m ? "استبدال" : "إضافة", nf));
      };
      return h("div", {class: "card dietcard"}, field("الاسم", n), slotRow("print"), slotRow("wa"), field("نص بديل للطباعة", t),
        h("div", {class: "row2"},
          h("button", {class: "pri", onclick: async ev => {
            const b = ev.currentTarget; b.disabled = true;
            try{
              const files = {}, remove = {};
              for(const s of ["print", "wa"]){
                const x = slots[s]; files[s] = x.nf.files[0] ? await prepareDesign(x.nf.files[0]) : null; remove[s] = !files[s] && x.rm.checked;
              }
              await saveDiet({id: d.id, old: d, name: n.value.trim(), content: t.value.trim(), files, remove});
              toast("اتحفظ ✓"); draw();
            }catch(e){ toast(errText(e), "err"); b.disabled = false; }
          }}, "حفظ"),
          h("button", {class: "danger", onclick: async () => {
            if(!confirm("تمسح النظام «" + d.name + "»؟ سجل المرضى هيفضل محفوظ باسمه.")) return;
            try{ await deleteDiet(d); draw(); }catch(e){ toast(errText(e), "err"); }
          }}, "حذف")));
    }), list.length ? null : h("p", {class: "muted"}, "لسه مفيش أنظمة. ارفع أول نظام فوق."));
  }
  draw();
}
