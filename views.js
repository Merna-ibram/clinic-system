// صفحات الاستقبال + ملف المريض (مشتركة مع الدكتور)
import { h, money, today, toast, errText, field, badge, typeName } from "./ui.js";
import { db, doc, collection, addDoc, updateDoc, serverTimestamp } from "./firebase.js";
import { listDocs, getOne, saveVisit, collectPayment, deleteVisit, where, LOW_STOCK } from "./data.js";
import { buildForm, PHYSIO, NUTRITION } from "./forms.js";
import { bmi, bmiLabel, summarize } from "./calc.js";

const waLink = p => { let n = String(p || "").replace(/\D/g, ""); if(n.startsWith("0")) n = "20" + n.slice(1); return n ? "https://wa.me/" + n : ""; };
const secs = x => (x && x.createdAt && x.createdAt.seconds) || 0;

// ---------- تسجيل مريض جديد ----------
export async function newPatient(c, {user, go}){
  c.append(h("h2", {}, "تسجيل مريض جديد"));
  const inp = (name, label, attrs) => field(label, h("input", {name, ...attrs}));
  const form = h("form", {class: "card", onsubmit: async ev => {
    ev.preventDefault();
    const fd = new FormData(form), btn = form.querySelector("button[type=submit]");
    btn.disabled = true;
    try{
      const ref = await addDoc(collection(db, "patients"), {
        name: fd.get("name").trim(), age: Number(fd.get("age")) || null, address: fd.get("address").trim(),
        weight: Number(fd.get("weight")) || null, complaint: fd.get("complaint").trim(), phone: fd.get("phone").trim(),
        type: fd.get("type"), sessionsCount: 0, balanceDue: 0, lastVisit: null,
        createdBy: user.uid, createdByName: user.name, createdAt: serverTimestamp()
      });
      toast("اتسجل المريض ✓"); go("patient/" + ref.id);
    }catch(e){ btn.disabled = false; toast(errText(e), "err"); }
  }},
    inp("name", "الاسم", {type: "text", required: true}),
    h("div", {class: "grid2"}, inp("age", "السن", {type: "number", min: 0, max: 120}), inp("weight", "الوزن (كجم)", {type: "number", step: "0.1", min: 0})),
    inp("phone", "التليفون", {type: "tel"}),
    inp("address", "العنوان", {type: "text"}),
    field("الشكوى", h("textarea", {name: "complaint", rows: 2, required: true})),
    h("div", {class: "f"}, h("span", {}, "نوع الجلسة"),
      h("div", {class: "radios"},
        h("label", {class: "chip"}, h("input", {type: "radio", name: "type", value: "physio", checked: true}), h("span", {}, "علاج طبيعي")),
        h("label", {class: "chip"}, h("input", {type: "radio", name: "type", value: "nutrition"}), h("span", {}, "تغذية علاجية")))),
    h("button", {type: "submit", class: "pri"}, "حفظ وتسجيل زيارة"));
  c.append(form);
}

// ---------- قايمة المرضى ----------
export async function patientsList(c, {arg}){
  const type = arg === "physio" || arg === "nutrition" ? arg : null;
  c.append(h("h2", {}, type ? "مرضى " + typeName(type) : "كل المرضى"));
  const search = h("input", {type: "search", placeholder: "ابحث بالاسم أو التليفون..."});
  const list = h("div", {class: "list"}, h("p", {class: "muted"}, "جاري التحميل..."));
  c.append(search, list);
  const items = type ? await listDocs("patients", where("type", "==", type)) : await listDocs("patients");
  items.sort((a, b) => (b.lastVisit || "").localeCompare(a.lastVisit || "") || secs(b) - secs(a));
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const shown = items.filter(p => !q || (p.name || "").toLowerCase().includes(q) || (p.phone || "").includes(q));
    list.replaceChildren(...(shown.length ? shown.map(p => h("a", {class: "row", href: "#/patient/" + p.id},
      h("div", {class: "grow"}, h("b", {}, p.name), h("small", {}, [p.age ? p.age + " سنة" : "", p.phone || "", p.lastVisit ? "آخر زيارة " + p.lastVisit : "لسه ماجاش"].filter(Boolean).join(" • "))),
      !type && badge(typeName(p.type)),
      badge((p.sessionsCount || 0) + " جلسة", "ok"),
      p.balanceDue > 0 && badge("عليه " + money(p.balanceDue), "bad"))) : [h("p", {class: "muted"}, "مفيش نتايج.")]));
  };
  search.addEventListener("input", draw); draw();
}

// ---------- ملف المريض ----------
export async function patientPage(c, ctx){
  const {user, arg: id} = ctx, isDoc = user.role === "doctor";
  c.append(h("p", {class: "muted"}, "جاري التحميل..."));
  const [patient, visits, services, meds] = await Promise.all([
    getOne("patients", id), listDocs("visits", where("patientId", "==", id)), listDocs("services"), listDocs("meds")]);
  c.replaceChildren();
  if(!patient){ c.append(h("p", {}, "المريض مش موجود.")); return; }
  const reload = () => { c.replaceChildren(); return patientPage(c, ctx); };
  visits.sort((a, b) => (b.date || "").localeCompare(a.date || "") || secs(b) - secs(a));
  const lastW = (visits.find(v => v.weight) || {}).weight || patient.weight;

  c.append(headerCard(patient, isDoc, reload));
  const rf = patient.physio && patient.physio.redflags;
  if(isDoc && rf && rf.length) c.append(h("div", {class: "alert"}, "⚠️ علامات خطر مسجّلة: " + rf.join("، ")));
  c.append(visitCard(patient, services, meds, user, reload));
  c.append(h("h3", {}, "الزيارات (" + visits.length + ")"), visitsTable(visits, user, reload));
  if(patient.type === "nutrition") c.append(weightLog(visits, patient));
  if(isDoc) c.append(clinicalCard(patient, user, lastW, reload));
}

function headerCard(p, isDoc, reload){
  const card = h("div", {class: "card"});
  const draw = () => {
    card.replaceChildren(
      h("div", {class: "top"}, h("h2", {style: "margin:0"}, p.name), badge(typeName(p.type), "info")),
      h("div", {class: "info"},
        p.age ? h("span", {}, "السن: " + p.age) : null, p.weight ? h("span", {}, "الوزن: " + p.weight + " كجم") : null,
        p.address ? h("span", {}, "العنوان: " + p.address) : null,
        p.phone ? h("span", {}, "📞 ", h("a", {href: "tel:" + p.phone}, p.phone), waLink(p.phone) ? h("a", {href: waLink(p.phone), target: "_blank", rel: "noopener"}, " واتساب") : null) : null),
      h("p", {}, h("b", {}, "الشكوى: "), p.complaint || "—"),
      h("div", {class: "stats"},
        h("div", {}, h("b", {}, p.sessionsCount || 0), h("small", {}, "جلسة حضرها")),
        h("div", {class: p.balanceDue > 0 ? "bad" : ""}, h("b", {}, money(p.balanceDue)), h("small", {}, "متبقي عليه")),
        h("div", {}, h("b", {}, p.lastVisit || "—"), h("small", {}, "آخر زيارة"))),
      h("button", {class: "mini", onclick: edit}, "✏️ تعديل البيانات"));
  };
  const edit = () => {
    const i = (n, l, a) => field(l, h("input", {name: n, value: p[n] == null ? "" : p[n], ...a}));
    const form = h("form", {onsubmit: async ev => {
      ev.preventDefault(); const fd = new FormData(form);
      try{
        await updateDoc(doc(db, "patients", p.id), {name: fd.get("name").trim(), age: Number(fd.get("age")) || null, address: fd.get("address").trim(),
          weight: Number(fd.get("weight")) || null, complaint: fd.get("complaint").trim(), phone: fd.get("phone").trim(), type: fd.get("type")});
        toast("اتحفظ ✓"); reload();
      }catch(e){ toast(errText(e), "err"); }
    }},
      i("name", "الاسم", {type: "text", required: true}),
      h("div", {class: "grid2"}, i("age", "السن", {type: "number"}), i("weight", "الوزن", {type: "number", step: "0.1"})),
      i("phone", "التليفون", {type: "tel"}), i("address", "العنوان", {type: "text"}),
      field("الشكوى", h("textarea", {name: "complaint", rows: 2, value: p.complaint || ""})),
      field("النوع", h("select", {name: "type", value: p.type}, h("option", {value: "physio"}, "علاج طبيعي"), h("option", {value: "nutrition"}, "تغذية علاجية"))),
      h("div", {class: "row2"}, h("button", {type: "submit", class: "pri"}, "حفظ"), h("button", {type: "button", onclick: draw}, "إلغاء")));
    card.replaceChildren(form);
  };
  draw(); return card;
}

function visitCard(patient, services, meds, user, reload){
  const isDoc = user.role === "doctor";
  let list = services.filter(s => s.type === "both" || s.type === patient.type);
  if(!list.length) list = services;
  list.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
  const stock = meds.filter(m => m.qty > 0).sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
  const cart = [];
  const date = h("input", {type: "date", value: today(), disabled: !isDoc});
  const svc = h("select", {}, h("option", {value: ""}, "— اختار الجلسة —"), list.map(s => h("option", {value: s.id}, s.name + " — " + money(s.price))));
  const attended = h("input", {type: "checkbox", checked: true});
  const weight = h("input", {type: "number", step: "0.1", min: 0, placeholder: "وزن اليوم (اختياري)"});
  const notes = h("input", {type: "text", placeholder: "ملاحظات (اختياري)"});
  const medSel = h("select", {}, h("option", {value: ""}, "— اختار دواء —"),
    stock.map(m => h("option", {value: m.id}, m.name + " — " + money(m.sell) + " (باقي " + m.qty + ")" + (m.qty <= LOW_STOCK ? " ⚠️" : ""))));
  const medQty = h("input", {type: "number", min: 1, value: 1, style: "width:70px"});
  const addBtn = h("button", {type: "button"}, "+ إضافة");
  const cartBox = h("div", {class: "cart"});
  const totalEl = h("div", {class: "total"});
  const paid = h("input", {type: "number", min: 0, step: "any", placeholder: "المدفوع"});
  const payAll = h("input", {type: "checkbox"});
  const saveBtn = h("button", {type: "button", class: "pri"}, "💾 حفظ الزيارة");
  let total = 0;
  const calc = () => {
    const s = list.find(x => x.id === svc.value), att = attended.checked;
    total = (att && s ? Number(s.price) || 0 : 0) + (att ? cart.reduce((a, i) => a + i.qty * i.sell, 0) : 0);
    totalEl.textContent = att ? "الإجمالي: " + money(total) : "غايب: مفيش حساب";
    medSel.disabled = addBtn.disabled = svc.disabled = paid.disabled = payAll.disabled = !att;
    if(!att){ paid.value = ""; payAll.checked = false; }
    else if(payAll.checked) paid.value = total;
  };
  const drawCart = () => {
    cartBox.replaceChildren(...cart.map((i, ix) => h("div", {class: "cartrow"},
      h("span", {}, i.name + " × " + i.qty), h("span", {}, money(i.qty * i.sell)),
      h("button", {type: "button", class: "x", onclick: () => { cart.splice(ix, 1); drawCart(); }}, "✕"))));
    calc();
  };
  addBtn.onclick = () => {
    const m = stock.find(x => x.id === medSel.value), q = Number(medQty.value) || 0;
    if(!m || q < 1) return;
    const ex = cart.find(i => i.id === m.id);
    if((ex ? ex.qty : 0) + q > m.qty){ toast("المتاح من " + m.name + " " + m.qty + " بس", "err"); return; }
    if(ex) ex.qty += q; else cart.push({id: m.id, name: m.name, sell: Number(m.sell) || 0, qty: q});
    medSel.value = ""; medQty.value = 1; drawCart();
  };
  svc.addEventListener("change", calc); attended.addEventListener("change", calc); payAll.addEventListener("change", calc);
  saveBtn.onclick = async () => {
    if(attended.checked && !svc.value && !cart.length){ toast("اختار الجلسة أو دواء.", "err"); return; }
    saveBtn.disabled = true;
    try{
      const r = await saveVisit({patient, serviceId: svc.value, attended: attended.checked, date: date.value || today(),
        weight: weight.value, notes: notes.value.trim(), meds: cart, paid: paid.value}, user);
      toast("اتسجلت الزيارة ✓ الإجمالي " + money(r.total) + " • المدفوع " + money(r.paid));
      r.warnings.forEach(w => toast("⚠️ تحذير: باقي " + w.left + " بس من «" + w.name + "»", "warn"));
      reload();
    }catch(e){ saveBtn.disabled = false; toast(errText(e), "err"); }
  };
  calc();
  const card = h("div", {class: "card"},
    h("h3", {style: "margin-top:0"}, "تسجيل زيارة / جلسة"),
    list.length ? null : h("p", {class: "alert"}, "الدكتور لسه ماضافش خدمات وأسعار."),
    isDoc ? field("التاريخ", date) : null,
    h("label", {class: "chip big"}, attended, h("span", {}, "المريض جه")),
    field("الجلسة", svc), field("الوزن", weight),
    h("div", {class: "f"}, h("span", {}, "أدوية"), h("div", {class: "row2"}, medSel, medQty, addBtn)), cartBox,
    field("ملاحظات", notes), totalEl,
    h("div", {class: "row2"}, field("المدفوع", paid), h("label", {class: "chip"}, payAll, h("span", {}, "دفع الكل"))),
    saveBtn);
  return card;
}

function visitsTable(visits, user, reload){
  if(!visits.length) return h("p", {class: "muted"}, "مفيش زيارات لسه.");
  const rows = visits.map(v => {
    const due = (Number(v.total) || 0) - (Number(v.paidTotal) || 0);
    const acts = h("td", {});
    if(due > 0) acts.append(h("button", {class: "mini", onclick: async () => {
      const a = prompt("المبلغ المحصّل؟ (المتبقي " + due + ")", due);
      if(a == null) return;
      try{ await collectPayment(v, a, today(), user); toast("اتحصّل ✓"); reload(); }catch(e){ toast(errText(e), "err"); }
    }}, "تحصيل"));
    if(user.role === "doctor") acts.append(h("button", {class: "mini danger", onclick: async () => {
      if(!confirm("تمسح الزيارة دي؟ الأدوية هترجع للمخزن.")) return;
      try{ await deleteVisit(v); toast("اتمسحت"); reload(); }catch(e){ toast(errText(e), "err"); }
    }}, "حذف"));
    return h("tr", {},
      h("td", {}, v.date), h("td", {}, v.attended ? (v.serviceName || "—") : "❌ غايب"),
      h("td", {}, (v.meds || []).map(m => m.name + "×" + m.qty).join("، ") || "—"),
      h("td", {}, money(v.total)), h("td", {}, money(v.paidTotal)),
      h("td", {class: due > 0 ? "bad" : ""}, due > 0 ? money(due) : "✓"),
      h("td", {}, v.createdByName || ""), acts);
  });
  return h("div", {class: "tbl"}, h("table", {},
    h("thead", {}, h("tr", {}, ["التاريخ", "الجلسة", "الأدوية", "الإجمالي", "المدفوع", "المتبقي", "سجّلها", ""].map(t => h("th", {}, t)))),
    h("tbody", {}, rows)));
}

function weightLog(visits, patient){
  const ws = visits.filter(v => v.weight).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  if(!ws.length) return h("div", {});
  const first = ws[0].weight, last = ws[ws.length - 1].weight, d = Math.round((last - first) * 10) / 10;
  return h("div", {class: "card"}, h("h3", {style: "margin-top:0"}, "تطور الوزن"),
    h("p", {}, "من " + first + " إلى " + last + " كجم (", h("b", {class: d <= 0 ? "ok" : "bad"}, (d > 0 ? "+" : "") + d + " كجم"), ")"),
    h("div", {class: "chips"}, ws.map(v => h("span", {class: "chip"}, v.date + ": " + v.weight))));
}

function clinicalCard(patient, user, lastW, reload){
  const nutri = patient.type === "nutrition", key = nutri ? "nutrition" : "physio";
  const f = buildForm(nutri ? NUTRITION : PHYSIO, patient[key]);
  const msg = h("div", {class: "hint"});
  if(nutri){
    const upd = () => { const b = bmi(Number(lastW), Number(f.refs.height.value)); msg.textContent = b ? "BMI = " + b + " (" + bmiLabel(b) + ") — على وزن " + lastW + " كجم" : ""; };
    f.refs.height.addEventListener("input", upd); upd();
  }
  const btn = h("button", {class: "pri", onclick: async () => {
    btn.disabled = true;
    try{
      const data = f.collect();
      await updateDoc(doc(db, "patients", patient.id), {[key]: data, clinicalUpdatedAt: serverTimestamp(), clinicalUpdatedBy: user.name});
      toast("اتحفظ ملف المريض ✓");
      if(!nutri && data.redflags && data.redflags.length) toast("⚠️ فيه علامات خطر مسجّلة. راجع الحالة.", "warn");
      reload();
    }catch(e){ btn.disabled = false; toast(errText(e), "err"); }
  }}, "💾 حفظ الملف الطبي");
  return h("details", {class: "card", open: true},
    h("summary", {}, nutri ? "🥗 ملف التغذية العلاجية" : "🦴 ملف العلاج الطبيعي"), f.el, msg, btn);
}

// ---------- زياراتي النهاردة ----------
export async function todayPage(c, {user}){
  const d = today(), isDoc = user.role === "doctor";
  c.append(h("h2", {}, isDoc ? "زيارات النهاردة (الكل)" : "زياراتي النهاردة"), h("p", {class: "muted"}, "جاري التحميل..."));
  const [vs, ps] = await Promise.all([listDocs("visits", where("date", "==", d)), listDocs("payments", where("date", "==", d))]);
  const mv = isDoc ? vs : vs.filter(v => v.createdBy === user.uid), mp = isDoc ? ps : ps.filter(p => p.createdBy === user.uid);
  mv.sort((a, b) => secs(b) - secs(a));
  const s = summarize(mv, mp);
  c.replaceChildren(h("h2", {}, isDoc ? "زيارات النهاردة (الكل)" : "زياراتي النهاردة"),
    h("div", {class: "stats"},
      h("div", {}, h("b", {}, s.sessions), h("small", {}, "جلسات")),
      h("div", {}, h("b", {}, money(s.billed)), h("small", {}, "إجمالي الحساب")),
      h("div", {class: "ok"}, h("b", {}, money(s.collected)), h("small", {}, "اللي اتحصّل"))),
    mv.length ? h("div", {class: "list"}, mv.map(v => h("a", {class: "row", href: "#/patient/" + v.patientId},
      h("div", {class: "grow"}, h("b", {}, v.patientName), h("small", {}, (v.attended ? (v.serviceName || "أدوية") : "غايب") + " • " + (v.createdByName || ""))),
      badge(money(v.total)), (v.total - v.paidTotal) > 0 && badge("متبقي " + money(v.total - v.paidTotal), "bad")))) : h("p", {class: "muted"}, "لسه مفيش زيارات النهاردة."));
}
