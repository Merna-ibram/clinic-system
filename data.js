import { db, doc, collection, getDoc, getDocs, updateDoc, deleteDoc, query, writeBatch, runTransaction,
  increment, serverTimestamp, where, deleteField } from "./firebase.js";

export const LOW_STOCK = 2;   // تحذير لما الباقي يبقى 2 أو أقل

export async function listDocs(name, ...conds){
  const ref = collection(db, name);
  const s = await getDocs(conds.length ? query(ref, ...conds) : ref);
  return s.docs.map(d => ({id: d.id, ...d.data()}));
}
export async function getOne(name, id){
  const s = await getDoc(doc(db, name, id));
  return s.exists() ? {id: s.id, ...s.data()} : null;
}

// تسجيل زيارة: كل حاجة في عملية واحدة (الجلسة + الأدوية + خصم المخزون + الدفع + عدّادات المريض)
export async function saveVisit(a, user){
  const attended = !!a.attended;
  const merged = {};
  (attended ? a.meds : []).forEach(m => { merged[m.id] = (merged[m.id] || 0) + Number(m.qty); });
  const medIds = Object.keys(merged);
  const visitRef = doc(collection(db, "visits"));
  const payRef = doc(collection(db, "payments"));
  const warnings = [];
  const out = await runTransaction(db, async tx => {
    warnings.length = 0;
    let svc = null;
    if(attended && a.serviceId){
      const s = await tx.get(doc(db, "services", a.serviceId));
      if(!s.exists()) throw new Error("الخدمة دي اتمسحت.");
      svc = {id: s.id, ...s.data()};
    }
    const snaps = [];
    for(const id of medIds){
      const s = await tx.get(doc(db, "meds", id));
      if(!s.exists()) throw new Error("دواء مش موجود في المخزن.");
      snaps.push({id, ...s.data()});
    }
    const items = snaps.map(m => {
      const qty = merged[m.id];
      if(m.qty < qty) throw new Error("المتاح من «" + m.name + "» " + m.qty + " بس.");
      return {id: m.id, name: m.name, qty, sell: Number(m.sell) || 0, cost: Number(m.cost) || 0};
    });
    const servicePrice = svc ? Number(svc.price) || 0 : 0;
    const medsTotal = items.reduce((x, i) => x + i.qty * i.sell, 0);
    const medsCost = items.reduce((x, i) => x + i.qty * i.cost, 0);
    const total = servicePrice + medsTotal;
    const paid = Math.min(Math.max(Number(a.paid) || 0, 0), total);
    snaps.forEach(m => {
      const left = m.qty - merged[m.id];
      tx.update(doc(db, "meds", m.id), {qty: left});
      if(left <= LOW_STOCK) warnings.push({name: m.name, left});
    });
    const type = svc && svc.type && svc.type !== "both" ? svc.type : a.patient.type;
    tx.set(visitRef, {
      patientId: a.patient.id, patientName: a.patient.name, type,
      serviceId: svc ? svc.id : null, serviceName: svc ? svc.name : "", servicePrice,
      attended, date: a.date, weight: a.weight ? Number(a.weight) : null, notes: a.notes || "",
      meds: items, medsTotal, medsCost, medsProfit: medsTotal - medsCost,
      total, paidTotal: paid,
      createdBy: user.uid, createdByName: user.name, createdAt: serverTimestamp()
    });
    tx.update(doc(db, "patients", a.patient.id), {
      sessionsCount: increment(attended ? 1 : 0),
      balanceDue: increment(total - paid),
      lastVisit: a.date
    });
    if(paid > 0) tx.set(payRef, {
      visitId: visitRef.id, patientId: a.patient.id, patientName: a.patient.name,
      amount: paid, date: a.date, createdBy: user.uid, createdByName: user.name, createdAt: serverTimestamp()
    });
    return {total, paid};
  });
  return {...out, warnings};
}

// تحصيل مبلغ متبقي على زيارة قديمة
export async function collectPayment(visit, amount, date, user){
  amount = Number(amount);
  const due = (Number(visit.total) || 0) - (Number(visit.paidTotal) || 0);
  if(!(amount > 0) || amount > due) throw new Error("المبلغ لازم يكون أكبر من صفر ومايزيدش عن المتبقي (" + due + ").");
  const b = writeBatch(db);
  b.update(doc(db, "visits", visit.id), {paidTotal: increment(amount)});
  b.update(doc(db, "patients", visit.patientId), {balanceDue: increment(-amount)});
  b.set(doc(collection(db, "payments")), {
    visitId: visit.id, patientId: visit.patientId, patientName: visit.patientName,
    amount, date, createdBy: user.uid, createdByName: user.name, createdAt: serverTimestamp()
  });
  await b.commit();
}

// حذف زيارة (للدكتور بس): بيرجّع الأدوية للمخزن وبيصحّح عدّادات المريض ويمسح دفعاتها
export async function deleteVisit(visit, restoreStock = true){
  const pays = await listDocs("payments", where("visitId", "==", visit.id));
  await runTransaction(db, async tx => {
    const refs = restoreStock ? (visit.meds || []).map(m => doc(db, "meds", m.id)) : [];
    const snaps = [];
    for(const r of refs) snaps.push(await tx.get(r));
    snaps.forEach((s, i) => { if(s.exists()) tx.update(refs[i], {qty: (s.data().qty || 0) + visit.meds[i].qty}); });
    tx.update(doc(db, "patients", visit.patientId), {
      sessionsCount: increment(visit.attended ? -1 : 0),
      balanceDue: increment(-((Number(visit.total) || 0) - (Number(visit.paidTotal) || 0)))
    });
    pays.forEach(p => tx.delete(doc(db, "payments", p.id)));
    tx.delete(doc(db, "visits", visit.id));
  });
}

// مسح مريض بالكامل (للدكتور): زياراته (من غير ما ترجّع الأدوية للمخزن) + دفعاته + ملفه
export async function deletePatient(p){
  const vs = await listDocs("visits", where("patientId", "==", p.id));
  for(const v of vs) await deleteVisit(v, false);   // الأدوية اللي اتصرفت فعلاً ماترجعش للمخزن
  const ps = await listDocs("payments", where("patientId", "==", p.id));
  for(let i = 0; i < ps.length; i += 400){
    const b = writeBatch(db);
    ps.slice(i, i + 400).forEach(x => b.delete(doc(db, "payments", x.id)));
    await b.commit();
  }
  await deleteDoc(doc(db, "patients", p.id));
}
// شيل المريض من قسم واحد بس. لو كان في القسم ده بس = يتمسح كله. لو في الاتنين = يفضل في التاني.
export async function removeFromType(p, t){
  if(p.type !== "both") return deletePatient(p);
  await updateDoc(doc(db, "patients", p.id), {type: t === "physio" ? "nutrition" : "physio", [t]: deleteField()});
}

export async function exportAll(){
  const out = {exportedAt: new Date().toISOString()};
  for(const n of ["patients", "visits", "payments", "meds", "services", "users", "diets"]) out[n] = await listDocs(n);
  return JSON.stringify(out, null, 1);
}
export { where, updateDoc, deleteDoc };
