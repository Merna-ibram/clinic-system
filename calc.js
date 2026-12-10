// حسابات التقارير (دوال بسيطة بدون Firebase عشان تتختبر)
export function summarize(visits, payments){
  const s = {sessions: 0, absent: 0, services: 0, medsSales: 0, medsCost: 0, medsProfit: 0,
    billed: 0, collected: 0, due: 0, byStaff: {}};
  const staff = n => s.byStaff[n] || (s.byStaff[n] = {visits: 0, billed: 0, collected: 0});
  for(const v of visits){
    const who = staff(v.createdByName || "—");
    who.visits++;
    if(v.attended) s.sessions++; else s.absent++;
    s.services += v.attended ? (Number(v.servicePrice) || 0) : 0;
    s.medsSales += Number(v.medsTotal) || 0;
    s.medsCost += Number(v.medsCost) || 0;
    s.medsProfit += Number(v.medsProfit) || 0;
    const total = Number(v.total) || 0;
    s.billed += total; who.billed += total;
    s.due += Math.max(0, total - (Number(v.paidTotal) || 0));
  }
  for(const p of payments){
    const a = Number(p.amount) || 0;
    s.collected += a; staff(p.createdByName || "—").collected += a;
  }
  return s;
}
export const bmi = (kg, cm) => (kg > 0 && cm > 0) ? Math.round(kg / Math.pow(cm / 100, 2) * 10) / 10 : null;
export function bmiLabel(b){
  if(b == null) return "";
  return b < 18.5 ? "نحافة" : b < 25 ? "وزن طبيعي" : b < 30 ? "وزن زائد" : "سمنة";
}
