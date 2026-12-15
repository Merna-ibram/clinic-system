// صفحات الاستقبال + ملف المريض (مشتركة مع الدكتور)
import { h, money, today, toast, errText, field, badge, typeName, hasType, typeFrom, genderName, waLink } from "./ui.js";
import { db, doc, collection, addDoc, updateDoc, serverTimestamp } from "./firebase.js";
import { listDocs, getOne, saveVisit, collectPayment, deleteVisit, removeFromType, deletePatient, where, LOW_STOCK } from "./data.js";
import { buildForm, PHYSIO, NUTRITION } from "./forms.js";
import { bmi, bmiLabel, bmr, ACTIVITY, summarize, isFinished, nextEnd } from "./calc.js";
import { printDiet, whatsappDiet, loadDesign } from "./diets.js";
const secs = x => (x && x.createdAt && x.createdAt.seconds) || 0;

// ---------- عناصر مشتركة: النوع (ذكر/أنثى) + القسم (علاج طبيعي / تغذية / الاتنين) ----------
function genderPick(value){
  const chip = (v, t) => h("label", {class: "chip"}, h("input", {type: "radio", name: "gender", value: v, checked: value === v, required: true}), h("span", {}, t));
  return h("div", {class: "f"}, h("span", {}, "النوع"), h("div", {class: "radios two"}, chip("male", "ذكر"), chip("female", "أنثى")));
}
function typePick(type){
  const chip = (n, t, on) => h("label", {class: "chip"}, h("input", {type: "checkbox", name: n, checked: on}), h("span", {}, t));
  return h("div", {class: "f"}, h("span", {}, "القسم (ممكن الاتنين مع بعض)"),
    h("div", {class: "radios two"}, chip("t_physio", "علاج طبيعي", hasType({type}, "physio")), chip("t_nutrition", "تغذية علاجية", hasType({type}, "nutrition"))));
}
const readType = fd => fd.get("t_physio") || fd.get("t_nutrition") ? typeFrom(!!fd.get("t_physio"), !!fd.get("t_nutrition")) : null;

// ---------- تسجيل مريض جديد ----------
export async function newPatient(c, {user, go}){
  c.append(h("h2", {}, "تسجيل مريض جديد"));
  const inp = (name, label, attrs) => field(label, h("input", {name, ...attrs}));
  const form = h("form", {class: "card", onsubmit: async ev => {
    ev.preventDefault();
    const fd = new FormData(form), btn = form.querySelector("button[type=submit]");
    const type = readType(fd);
    if(!type){ toast("اختار علاج طبيعي أو تغذية (أو الاتنين).", "err"); return; }
    btn.disabled = true;
    try{
      const ref = await addDoc(collection(db, "patients"), {
        name: fd.get("name").trim(), age: Number(fd.get("age")) || null, address: fd.get("address").trim(),
        weight: Number(fd.get("weight")) || null, height: Number(fd.get("height")) || null, gender: fd.get("gender"),
        complaint: fd.get("complaint").trim(), phone: fd.get("phone").trim(),
        type, sessionsCount: 0, balanceDue: 0, lastVisit: null,
        createdBy: user.uid, createdByName: user.name, createdAt: serverTimestamp()
      });
      toast("اتسجل المريض ✓"); go("patient/" + ref.id);
    }catch(e){ btn.disabled = false; toast(errText(e), "err"); }
  }},
    inp("name", "الاسم", {type: "text", required: true}),
    genderPick(null),
    h("div", {class: "grid2"}, inp("age", "السن", {type: "number", min: 0, max: 120}), inp("weight", "الوزن (كجم)", {type: "number", step: "0.1", min: 0})),
    h("div", {class: "grid2"}, inp("height", "الطول (سم)", {type: "number", step: "0.1", min: 0}), inp("phone", "التليفون", {type: "tel"})),
    inp("address", "العنوان", {type: "text"}),
    field("الشكوى", h("textarea", {name: "complaint", rows: 2, required: true})),
    typePick("physio"),
    h("button", {type: "submit", class: "pri"}, "حفظ وتسجيل زيارة"));
  c.append(form);
}

// ---------- قايمة المرضى ----------
export async function patientsList(c, {arg, user}){
  const type = arg === "physio" || arg === "nutrition" ? arg : null, isDoc = user.role === "doctor";
  c.append(h("h2", {}, type ? "مرضى " + typeName(type) : "كل المرضى"));
  const search = h("input", {type: "search", placeholder: "ابحث بالاسم أو التليفون..."});
  const list = h("div", {class: "list"}, h("p", {class: "muted"}, "جاري التحميل..."));
  c.append(search, list);
  const items = type ? await listDocs("patients", where("type", "in", [type, "both"])) : await listDocs("patients");
  items.sort((a, b) => (b.lastVisit || "").localeCompare(a.lastVisit || "") || secs(b) - secs(a));
  // 🗑️ في قسم معيّن: بيشيله من القسم ده بس (لو في الاتنين يفضل في التاني). في «كل المرضى»: بيمسحه من كله.
  const trash = async p => {
    const both = p.type === "both", full = !type || !both;
    const msg = !type ? "تمسح «" + p.name + "» نهائياً من كل الأقسام؟\nزياراته ودفعاته هتفضل محفوظة في الحسابات والتقارير.\n\nمتأكد؟"
      : both ? "تشيل «" + p.name + "» من " + typeName(type) + " بس؟\nهيفضل في " + typeName(type === "physio" ? "nutrition" : "physio") + " ومش هيتمسح من كل المرضي.\n\nمتأكد؟"
      : "تمسح «" + p.name + "» نهائياً؟\nهو في " + typeName(type) + " بس، فهيتمسح من كل المرضى كمان. زياراته ودفعاته هتفضل محفوظة في الحسابات والتقارير.\n\nمتأكد؟";
    if(!confirm(msg)) return;
    try{
      if(!type) await deletePatient(p); else await removeFromType(p, type);
      items.splice(items.indexOf(p), 1);
      toast(full ? "اتمسح ✓" : "اتشال من " + typeName(type) + " ✓"); draw();
    }catch(e){ toast(errText(e), "err"); }
  };
  const renew = async p => {
    try{ await updateDoc(doc(db, "patients", p.id), {finished: false, renewedAt: p.sessionsCount || 0}); p.finished = false; p.renewedAt = p.sessionsCount || 0; toast("اتجدّد ✓ رجع للمرضى"); draw(); }
    catch(e){ toast(errText(e), "err"); }
  };
  const rowOf = (p, done) => h("div", {class: "row"},
    h("a", {class: "rowlink", href: "#/patient/" + p.id},
      h("div", {class: "grow"}, h("b", {}, p.name), h("small", {}, [genderName(p.gender), p.age ? p.age + " سنة" : "", p.phone || "", p.lastVisit ? "آخر زيارة " + p.lastVisit : "لسه ماجاش"].filter(Boolean).join(" • "))),
      (!type || p.type === "both") && badge(typeName(p.type)),
      badge((p.sessionsCount || 0) + "/" + nextEnd(p) + " جلسة", "ok"),
      p.balanceDue > 0 && badge("عليه " + money(p.balanceDue), "bad")),
    done && h("button", {class: "mini", onclick: () => renew(p)}, "🔄 تجديد"),
    isDoc && h("button", {class: "trash", title: "مسح", "aria-label": "مسح " + p.name, onclick: () => trash(p)}, "🗑️"));
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const shown = items.filter(p => !q || (p.name || "").toLowerCase().includes(q) || (p.phone || "").includes(q));
    if(type){   // صفحة قسم معيّن: قايمة واحدة
      list.replaceChildren(...(shown.length ? shown.map(p => rowOf(p, false)) : [h("p", {class: "muted"}, "مفيش نتايج.")]));
      return;
    }
    // كل المرضى: نصين — المرضى الحاليين / اللي خلصوا الجلسات لحد ما يجدّدوا
    const act = shown.filter(p => !isFinished(p)), fin = shown.filter(isFinished);
    list.replaceChildren(
      h("h3", {}, "المرضى (" + act.length + ")"), ...(act.length ? act.map(p => rowOf(p, false)) : [h("p", {class: "muted"}, "مفيش نتايج.")]),
      h("h3", {}, "خلصوا الجلسات — في انتظار التجديد (" + fin.length + ")"), ...(fin.length ? fin.map(p => rowOf(p, true)) : [h("p", {class: "muted"}, "مفيش حد خلّص جلساته.")]));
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

  const diets = isDoc && hasType(patient, "nutrition") ? await listDocs("diets").catch(() => []) : [];
  c.append(headerCard(patient, isDoc, reload));
  const rf = patient.physio && patient.physio.redflags;
  if(isDoc && rf && rf.length) c.append(h("div", {class: "alert"}, "⚠️ علامات خطر مسجّلة: " + rf.join("، ")));
  c.append(visitCard(patient, services, meds, user, reload));
  c.append(h("h3", {}, "الزيارات (" + visits.length + ")"), visitsTable(visits, user, reload));
  if(hasType(patient, "nutrition")) c.append(weightLog(visits, patient));
  if(isDoc){
    if(hasType(patient, "physio")) c.append(clinicalCard(patient, "physio", user, lastW, reload, diets));
    if(hasType(patient, "nutrition")) c.append(clinicalCard(patient, "nutrition", user, lastW, reload, diets));
  }
}

function headerCard(p, isDoc, reload){
  const card = h("div", {class: "card"});
  const draw = () => {
    card.replaceChildren(
      h("div", {class: "top"}, h("h2", {style: "margin:0"}, p.name), badge(typeName(p.type), "info")),
      h("div", {class: "info"},
        p.gender ? h("span", {}, "النوع: " + genderName(p.gender)) : null,
        p.age ? h("span", {}, "السن: " + p.age) : null, p.weight ? h("span", {}, "الوزن: " + p.weight + " كجم") : null,
        p.height ? h("span", {}, "الطول: " + p.height + " سم") : null,
        p.address ? h("span", {}, "العنوان: " + p.address) : null,
        p.phone ? h("span", {}, "📞 ", h("a", {href: "tel:" + p.phone}, p.phone), waLink(p.phone) ? h("a", {href: waLink(p.phone), target: "_blank", rel: "noopener"}, " واتساب") : null) : null),
      h("p", {}, h("b", {}, "الشكوى: "), p.complaint || "—"),
      h("div", {class: "stats"},
        h("div", {}, h("b", {}, p.sessionsCount || 0), h("small", {}, "جلسة حضرها")),
        h("div", {class: p.balanceDue > 0 ? "bad" : ""}, h("b", {}, money(p.balanceDue)), h("small", {}, "متبقي عليه")),
        h("div", {}, h("b", {}, p.lastVisit || "—"), h("small", {}, "آخر زيارة"))),
      h("p", {class: "hint"}, "الجلسات: " + (p.sessionsCount || 0) + " — الدورة الحالية بتخلص عند جلسة " + nextEnd(p) + (isFinished(p) ? " — ✅ خلّص الجلسات (في انتظار التجديد)" : "")),
      h("div", {class: "row2"}, h("button", {class: "mini", onclick: edit}, "✏️ تعديل البيانات"),
        isFinished(p)
          ? h("button", {class: "mini", onclick: () => setCycle({finished: false, renewedAt: p.sessionsCount || 0}, "اتجدّد ✓")}, "🔄 تجديد المواعيد")
          : (isDoc ? h("button", {class: "mini", onclick: () => setCycle({finished: true}, "اتنقل لقسم خلّصوا الجلسات ✓")}, "✅ خلص جلسات") : null)));
  };
  const setCycle = async (data, okMsg) => {
    try{ await updateDoc(doc(db, "patients", p.id), data); toast(okMsg); reload(); }catch(e){ toast(errText(e), "err"); }
  };
  const edit = () => {
    const i = (n, l, a) => field(l, h("input", {name: n, value: p[n] == null ? "" : p[n], ...a}));
    const form = h("form", {onsubmit: async ev => {
      ev.preventDefault(); const fd = new FormData(form);
      try{
        const type = readType(fd);
        if(!type){ toast("اختار علاج طبيعي أو تغذية (أو الاتنين).", "err"); return; }
        await updateDoc(doc(db, "patients", p.id), {name: fd.get("name").trim(), age: Number(fd.get("age")) || null, address: fd.get("address").trim(),
          weight: Number(fd.get("weight")) || null, height: Number(fd.get("height")) || null, gender: fd.get("gender") || null,
          complaint: fd.get("complaint").trim(), phone: fd.get("phone").trim(), type});
        toast("اتحفظ ✓"); reload();
      }catch(e){ toast(errText(e), "err"); }
    }},
      i("name", "الاسم", {type: "text", required: true}),
      genderPick(p.gender),
      h("div", {class: "grid2"}, i("age", "السن", {type: "number"}), i("weight", "الوزن", {type: "number", step: "0.1"})),
      h("div", {class: "grid2"}, i("height", "الطول (سم)", {type: "number", step: "0.1"}), i("phone", "التليفون", {type: "tel"})),
      i("address", "العنوان", {type: "text"}),
      field("الشكوى", h("textarea", {name: "complaint", rows: 2, value: p.complaint || ""})),
      typePick(p.type),
      h("div", {class: "row2"}, h("button", {type: "submit", class: "pri"}, "حفظ"), h("button", {type: "button", onclick: draw}, "إلغاء")));
    card.replaceChildren(form);
  };
  draw(); return card;
}

function visitCard(patient, services, meds, user, reload){
  const isDoc = user.role === "doctor";
  let list = services.filter(s => s.type === "both" || hasType(patient, s.type));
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

function clinicalCard(patient, key, user, lastW, reload, diets){
  const nutri = key === "nutrition";
  const saved = patient[key] || {};
  const f = buildForm(nutri ? NUTRITION : PHYSIO, nutri ? {...saved, height: saved.height != null ? saved.height : patient.height} : saved, {diets});
  const msg = h("div", {class: "hint"});
  if(nutri){
    // BMI + معادلة السعرات (BMR) من: النوع + السن + الوزن + الطول
    const box = h("div", {class: "kcalbox"});
    const upd = () => {
      const height = Number(f.refs.height.value), b = bmi(Number(lastW), height);
      msg.textContent = b ? "BMI = " + b + " (" + bmiLabel(b) + ") — على وزن " + lastW + " كجم" : "";
      const inp = {gender: patient.gender, age: patient.age, weight: lastW, height};
      const v = bmr(inp);
      if(v == null){
        const miss = [!patient.gender && "النوع", !(patient.age > 0) && "السن", !(Number(lastW) > 0) && "الوزن", !(height > 0) && "الطول"].filter(Boolean);
        box.replaceChildren(h("small", {}, "🔥 حساب السعرات: ناقص " + miss.join("، ") + (miss.some(x => x !== "الطول") ? " (من «تعديل البيانات» فوق)" : "")));
        return;
      }
      const fac = ACTIVITY[f.refs.activity.value], tdee = fac ? Math.round(v * fac) : null;
      const use = n => h("button", {type: "button", class: "mini", onclick: () => { f.refs.kcal.value = n; toast("اتحطت في السعرات المستهدفة (لسه ماتحفظتش)"); }}, "استخدمها");
      box.replaceChildren(
        h("div", {class: "kline"}, h("span", {}, "🔥 معدل الحرق الأساسي (BMR): "), h("b", {}, v + " سعر"), use(v)),
        tdee ? h("div", {class: "kline"}, h("span", {}, "مع النشاط (" + f.refs.activity.value + "): "), h("b", {}, tdee + " سعر"), use(tdee)) : null,
        h("small", {}, "محسوبة من: " + genderName(patient.gender) + " • " + patient.age + " سنة • " + lastW + " كجم • " + height + " سم"));
    };
    f.refs.kcal.closest("label").after(box);
    f.refs.height.addEventListener("input", upd); f.refs.activity.addEventListener("change", upd); upd();

    // النظام الغذائي: طباعة / واتساب (PowerPoint بيتحط فيه الاسم والوزن والتاريخ) + سجل الأنظمة اللي المريض أخدها
    const sel = f.refs.dietId, cur = () => diets.find(d => d.id === sel.value);
    const log = [...(patient.dietLog || [])];
    const warn = h("div", {class: "hint err"}), logBox = h("div", {class: "dietlog"});
    const saveLog = () => updateDoc(doc(db, "patients", patient.id), {dietLog: log});
    const drawLog = () => {
      const d = cur(), prev = d && log.filter(e => e.dietId === d.id).pop();
      warn.textContent = prev ? "⚠️ المريض أخد النظام ده قبل كده (" + prev.date + "). اختار نظام تاني لو مش عايز تكرره." : "";
      logBox.replaceChildren(h("b", {}, "📋 الأنظمة اللي أخدها (" + log.length + ")"),
        ...(log.length ? log.map((e, i) => [e, i]).reverse().map(([e, i]) => h("div", {class: "logrow"},
          h("span", {class: "grow"}, e.date + " • " + e.dietName + " • " + e.via + (e.by ? " • " + e.by : "")),
          h("button", {type: "button", class: "trash", title: "شيل من السجل", onclick: async () => {
            if(!confirm("تشيل «" + e.dietName + "» من سجل المريض؟")) return;
            try{ log.splice(i, 1); await saveLog(); drawLog(); }catch(err){ toast(errText(err), "err"); }
          }}, "✕"))) : [h("small", {class: "muted"}, "لسه ماخدش أي نظام.")]));
    };
    const addLog = async (d, via) => { log.push({dietId: d.id, dietName: d.name, date: today(), via, by: user.name}); await saveLog(); drawLog(); };
    const run = (fn, via) => async ev => {
      const d = cur(); if(!d){ toast("اختار النظام الأول.", "err"); return; }
      const prev = log.filter(e => e.dietId === d.id).pop();
      if(prev && !confirm("المريض أخد «" + d.name + "» قبل كده يوم " + prev.date + ".\nتكرره تاني؟")) return;
      const b = ev.currentTarget; b.disabled = true;
      try{ await fn({patient, diet: d, kcal: f.refs.kcal.value, weight: lastW}); await addLog(d, via); }catch(e){ toast(errText(e), "err"); }
      b.disabled = false;
    };
    sel.closest("label").after(warn, h("div", {class: "row2 dietbar"},
      h("button", {type: "button", onclick: run(printDiet, "طباعة")}, "🖨️ طباعة"),
      h("button", {type: "button", onclick: run(whatsappDiet, "واتساب")}, "📲 واتساب"),
      h("button", {type: "button", class: "mini", title: "سجّل إنه أخد النظام من غير إرسال", onclick: async () => {
        const d = cur(); if(!d){ toast("اختار النظام الأول.", "err"); return; }
        try{ await addLog(d, "يدوي"); toast("اتسجّل ✓"); }catch(e){ toast(errText(e), "err"); }
      }}, "📝 سجّل")), logBox);
    sel.addEventListener("change", () => { drawLog(); const d = cur(); if(d){ loadDesign(d, "wa").catch(() => {}); loadDesign(d, "print").catch(() => {}); } });   // تحميل مسبق عشان الإرسال يبقى سريع
    drawLog(); if(cur()){ loadDesign(cur(), "wa").catch(() => {}); loadDesign(cur(), "print").catch(() => {}); }
  }
  const btn = h("button", {class: "pri", onclick: async () => {
    btn.disabled = true;
    try{
      const data = f.collect();
      await updateDoc(doc(db, "patients", patient.id), {[key]: data, ...(nutri && data.height ? {height: data.height} : {}), clinicalUpdatedAt: serverTimestamp(), clinicalUpdatedBy: user.name});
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
