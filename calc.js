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

// معدل الحرق الأساسي BMR (معادلة Mifflin-St Jeor)
//   رجل:  10×الوزن(كجم) + 6.25×الطول(سم) − 5×السن + 5
//   سيدة: 10×الوزن(كجم) + 6.25×الطول(سم) − 5×السن − 161
export function bmr({gender, weight, height, age}){
  const w = Number(weight), h = Number(height), a = Number(age);
  if(!(w > 0 && h > 0 && a > 0) || (gender !== "male" && gender !== "female")) return null;
  return Math.round(10 * w + 6.25 * h - 5 * a + (gender === "male" ? 5 : -161));
}
// معامل النشاط (نفس اختيارات «النشاط البدني» في ملف التغذية)
export const ACTIVITY = {"قليل جداً": 1.2, "خفيف": 1.375, "متوسط": 1.55, "عالي": 1.725};

// دورة الجلسات: الجلسات بتخلص عند مضاعفات 6 (6، 12، 18...) والمريض بينتقل لقسم «خلصوا الجلسات» لحد ما يجدّد.
// بعد التجديد العدّ بيكمّل (7، 8...). كمان الدكتور يقدر يدوس «خلص جلسات» في أي وقت.
export const SESSIONS_PER_CYCLE = 6;
export const cycleSessions = p => { const n = Number(p.sessionsCount) || 0; return n > 0 && n % SESSIONS_PER_CYCLE === 0 ? SESSIONS_PER_CYCLE : n % SESSIONS_PER_CYCLE; };
export const isFinished = p => {
  const n = Number(p.sessionsCount) || 0;
  return p.finished === true || (n > 0 && n % SESSIONS_PER_CYCLE === 0 && Number(p.renewedAt) !== n);
};
// رقم الجلسة اللي الدورة الحالية بتخلص عندها (6، 12، 18...). مثلاً مريض عنده 7 جلسات: 12.
export const nextEnd = p => {
  const n = Number(p.sessionsCount) || 0;
  if(n > 0 && n % SESSIONS_PER_CYCLE === 0) return Number(p.renewedAt) === n ? n + SESSIONS_PER_CYCLE : n;
  return Math.ceil(n / SESSIONS_PER_CYCLE) * SESSIONS_PER_CYCLE || SESSIONS_PER_CYCLE;
};
