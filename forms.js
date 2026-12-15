// نماذج الفحص الطبي (الدكتور يقدر يعدّل الأسئلة من هنا)
import { h, field } from "./ui.js";

export const PHYSIO = [
  {t: "h", label: "سبب الشكوى"},
  {k: "cause", label: "سبب الإصابة / الألم", type: "select", opts: ["حادث سير", "وقعة / سقوط", "إصابة رياضية", "مجهود زائد / رفع أحمال", "وضعية خاطئة / شغل مكتبي", "بعد عملية جراحية", "تدريجي بدون سبب واضح", "أخرى"]},
  {k: "causeNote", label: "تفاصيل الحادث أو السبب (إمتى وإزاي حصل)", type: "textarea"},
  {k: "onset", label: "بداية الألم (من كام يوم/شهر)", type: "text"},
  {k: "site", label: "مكان الألم", type: "text"},
  {k: "pain", label: "شدة الألم من 0 لـ 10", type: "number", min: 0, max: 10},
  {k: "painType", label: "طبيعة الألم", type: "multi", opts: ["حاد", "مزمن", "حارق", "نابض", "مستمر", "متقطع", "بيزيد مع الحركة", "بيزيد بالراحة / بالليل", "بينتشر لمكان تاني"]},
  {k: "symptoms", label: "أعراض مصاحبة", type: "multi", opts: ["تنميل", "ضعف عضلات", "تورم", "سخونة في المنطقة", "محدودية حركة", "تيبس الصبح", "دوخة / صداع", "نقص إحساس"]},
  {k: "redflags", label: "⚠️ علامات خطر (لو فيه واحدة راجع الحالة / حوّل لطبيب)", type: "multi", opts: ["فقدان تحكم في البول أو البراز", "ضعف شديد مفاجئ", "سخونة / حمى مع الألم", "نزول وزن غير مبرر", "ألم ليلي مش بيهدى بالراحة", "تاريخ ورم / سرطان"]},
  {t: "h", label: "التاريخ المرضي"},
  {k: "imaging", label: "أشعة / تحاليل سابقة ونتيجتها", type: "textarea"},
  {k: "prevTreatment", label: "علاج سابق (جلسات / أدوية / حقن / جراحة) وأثره", type: "textarea"},
  {k: "chronic", label: "أمراض مزمنة", type: "multi", opts: ["سكر", "ضغط", "قلب", "هشاشة عظام", "روماتويد", "غدة درقية", "سرطان", "كلى", "كبد", "جلطات / سيولة"]},
  {k: "surgeries", label: "عمليات سابقة", type: "text"},
  {k: "meds", label: "أدوية بياخدها حالياً", type: "text"},
  {k: "allergy", label: "حساسية", type: "text"},
  {k: "pregnant", label: "حمل (للسيدات)", type: "select", opts: ["لا ينطبق", "لا", "نعم"]},
  {k: "job", label: "المهنة والنشاط اليومي / رياضة", type: "text"},
  {t: "h", label: "الفحص والتشخيص"},
  {k: "exam", label: "الفحص الإكلينيكي (مدى الحركة، قوة العضلات، اختبارات خاصة)", type: "textarea"},
  {k: "diagnosis", label: "التشخيص", type: "textarea"},
  {k: "plan", label: "خطة العلاج", type: "textarea"},
  {k: "sessionsPlanned", label: "عدد الجلسات المقترح", type: "number", min: 0}
];

export const NUTRITION = [
  {t: "h", label: "الهدف والقياسات"},
  {k: "goal", label: "الهدف", type: "select", opts: ["إنقاص وزن", "زيادة وزن", "تثبيت الوزن وتحسين الشكل", "نظام غذائي لعلاج مرض", "أخرى"]},
  {k: "height", label: "الطول (سم)", type: "number", min: 50, max: 230},
  {k: "targetWeight", label: "الوزن المستهدف (كجم)", type: "number"},
  {k: "waist", label: "محيط الوسط (سم)", type: "number"},
  {k: "maxWeight", label: "أعلى وزن وصله (كجم)", type: "number"},
  {k: "minWeight", label: "أقل وزن وصله كشخص بالغ (كجم)", type: "number"},
  {k: "weightChange", label: "تغيّر الوزن في آخر 6 شهور", type: "text"},
  {t: "h", label: "محاولات سابقة"},
  {k: "dietBefore", label: "عمل دايت قبل كده؟", type: "select", opts: ["لا", "نعم"]},
  {k: "dietTypes", label: "نوع الأنظمة اللي جربها", type: "multi", opts: ["كيتو", "صيام متقطع", "تقليل كربوهيدرات", "عد سعرات", "دايت مع دكتور / أخصائي", "أدوية / حقن تخسيس", "عملية سمنة", "أعشاب / مكملات"]},
  {k: "dietResult", label: "المدة والنتيجة", type: "textarea"},
  {k: "stopReasons", label: "ليه وقف أو ماكملش؟", type: "multi", opts: ["الجوع / الحرمان", "ثبات الوزن (Plateau)", "صعوبة الالتزام", "التكلفة", "سفر / ظروف اجتماعية", "أعراض جانبية (دوخة، صداع، إرهاق)", "الوزن رجع بعد التوقف", "ملل من الأكل"]},
  {k: "stopNote", label: "تفاصيل تانية عن أسباب التوقف", type: "textarea"},
  {t: "h", label: "السجل المرضي (اللي ممكن يمنع النزول)"},
  {k: "conditions", label: "أمراض", type: "multi", opts: ["سكر", "مقاومة أنسولين", "خمول غدة درقية", "تكيس مبايض PCOS", "ضغط", "دهون / كوليسترول", "قولون عصبي", "حموضة / قرحة", "كلى", "دهون على الكبد", "أنيميا", "نقص فيتامين د", "اضطرابات أكل", "اكتئاب / قلق"]},
  {k: "blockers", label: "عوامل بتصعّب النزول", type: "multi", opts: ["كورتيزون", "أدوية نفسية / عصبية بتزود الوزن", "هرمونات / حبوب منع حمل", "حمل أو رضاعة", "سن اليأس", "قلة نوم", "توتر", "قلة حركة بسبب إصابة", "احتباس سوائل"]},
  {k: "meds", label: "أدوية ومكملات حالية", type: "text"},
  {k: "foodAllergy", label: "حساسية أكل / أكل مش بياكله", type: "text"},
  {k: "labs", label: "تحاليل (سكر صائم، HbA1c، TSH، CBC، فيتامين د...)", type: "textarea"},
  {t: "h", label: "نمط الحياة والأكل"},
  {k: "meals", label: "عدد الوجبات في اليوم", type: "number", min: 0},
  {k: "typicalDay", label: "وصف يوم أكل عادي (فطار / غدا / عشا / سناكس)", type: "textarea"},
  {k: "habits", label: "عادات", type: "multi", opts: ["مشروبات غازية", "سكريات كتير", "أكل برة كتير", "سهر وأكل بالليل", "قهوة / شاي كتير", "قليل مياه", "أكل سريع", "نشويات كتير"]},
  {k: "water", label: "المياه في اليوم (لتر)", type: "number"},
  {k: "activity", label: "النشاط البدني", type: "select", opts: ["قليل جداً", "خفيف", "متوسط", "عالي"]},
  {k: "sleep", label: "ساعات النوم", type: "number"},
  {k: "smoking", label: "تدخين", type: "select", opts: ["لا", "نعم", "سابقاً"]},
  {k: "cycle", label: "للسيدات: الدورة / حمل", type: "text"},
  {t: "h", label: "التقييم والخطة"},
  {k: "assessment", label: "التقييم", type: "textarea"},
  {k: "kcal", label: "السعرات المستهدفة", type: "number"},
  {k: "dietId", label: "النظام الغذائي", type: "diet"},
  {k: "plan", label: "الخطة الغذائية والتوصيات", type: "textarea"},
  {k: "followUp", label: "موعد المتابعة", type: "text"}
];

// بيبني الفورم ويرجّع {el, collect, refs}
// ctx.diets = الأنظمة الغذائية المرفوعة (بتظهر في خانة «النظام الغذائي»)
export function buildForm(spec, data, ctx){
  data = data || {};
  ctx = ctx || {};
  const refs = {};
  const el = h("div", {class: "clin"});
  for(const f of spec){
    if(f.t === "h"){ el.append(h("h4", {}, f.label)); continue; }
    const v = data[f.k];
    let input;
    if(f.type === "textarea") input = h("textarea", {rows: 2, value: v || ""});
    else if(f.type === "number") input = h("input", {type: "number", step: "any", min: f.min, max: f.max, value: v == null ? "" : v});
    else if(f.type === "select") input = h("select", {value: v || ""}, h("option", {value: ""}, "—"), f.opts.map(o => h("option", {value: o}, o)));
    else if(f.type === "diet"){
      const ds = ctx.diets || [];
      input = h("select", {value: v || ""}, h("option", {value: ""}, ds.length ? "— اختار النظام —" : "— مفيش أنظمة مرفوعة (من صفحة «الأنظمة الغذائية») —"),
        ds.map(d => h("option", {value: d.id}, d.name)));
      if(v && !ds.some(d => d.id === v)) input.append(h("option", {value: v}, (data.dietName || "نظام محذوف") + " (محذوف)"));
      input.value = v || "";
    }
    else if(f.type === "multi"){
      const sel = new Set(v || []);
      input = h("div", {class: "chips"}, f.opts.map(o => h("label", {class: "chip"},
        h("input", {type: "checkbox", value: o, checked: sel.has(o)}), h("span", {}, o))));
    } else input = h("input", {type: "text", value: v || ""});
    refs[f.k] = input;
    el.append(f.type === "multi" ? h("div", {class: "f"}, h("span", {}, f.label), input) : field(f.label, input));
  }
  const collect = () => {
    const out = {};
    for(const f of spec){
      if(f.t === "h") continue;
      const i = refs[f.k];
      if(f.type === "multi") out[f.k] = [...i.querySelectorAll("input:checked")].map(x => x.value);
      else if(f.type === "number") out[f.k] = i.value === "" ? null : Number(i.value);
      else if(f.type === "diet"){ out[f.k] = i.value; out.dietName = i.value ? i.selectedOptions[0].textContent.replace(/ \(محذوف\)$/, "") : ""; }
      else out[f.k] = i.value.trim();
    }
    return out;
  };
  return {el, collect, refs};
}
