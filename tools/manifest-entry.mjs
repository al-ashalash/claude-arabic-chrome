// manifest-entry.mjs — مدخل النطاق في المانيفست (content_scripts) من صفّه في جدول النطاقات (cml-const.js).
// مصدرٌ واحد يبني به build.mjs مانيفست الحزمة، ويضيف به rtl-audit مدخلَ النطاق القادم إلى نسخته المشغَّلة المؤقتة.
// ★ (ر28-ب، ٢٠ جمادى الأولى ١٤٤٨هـ — السؤال 2 على افتراضه، PLAN §٧ الخطر 3) مانيفست الحزمة يحمل مداخل النطاقات المشحونة وحدها: النطاق القادم
// (status.upcoming: claude.com وبوابة Anthropic) لا مدخل له، لأن مضيفًا جديدًا في تحديثٍ يجعل كروم يعطّل الإضافة عند المستخدم حتى يوافق على
// الإذن الجديد، والنطاق القادم لا يعمل فيه شيئًا. فيُعلن المضيف مع قاموسه في الإصدار الذي يشحنه (الإصدار التالي لـ3.0.0: 4.0.0، أو 4.x لاحقٌ إن نقلته نقطة القطع في الخطة)، وصفُّه وقاموسه وأوراقه باقيةٌ في الشجرة.
import fs from "node:fs";
import path from "node:path";

// ترتيب السكربتات إلزامي (الثوابت ثم المشترك ثم الاتجاه ثم التغطية للتطبيق ثم وحدة الخط ثم القاموس **قبل** المحرّك)، وأنماطها: base.css أولًا
// (يعلن الطبقات)، ثم لقطة الاتجاه إن وُجدت، ثم إصلاحات النطاق النقطية
export const SNAPSHOT = { app: "rtl-overrides.css", support: "rtl-intercom.css", privacy: "rtl-intercom.css", docs: "rtl-docs.css", code: "rtl-code.css",
  legal: "rtl-legal.css", academy: "rtl-academy.css", com: "rtl-com.css" };
export const POINT = { app: "app-point.css", support: "intercom-point.css", privacy: "intercom-point.css", docs: "docs-point.css", code: "code-point.css",
  legal: "legal-point.css", academy: "academy-point.css", com: "com-point.css" };

// ملف بصمات التغطية لنطاقٍ (أو null): من الجدول نفسه، فالمانيفست وverify-package وقدرة «فحص الاتجاه» (C.caps) حكمٌ واحد
export function coverageOf(id, C) {
  const m = (C && C.RTL_COVERAGE) || {};
  return Object.prototype.hasOwnProperty.call(m, id) && m[id] ? m[id] : null;
}

// C: جدول النطاقات المحمَّل (globalThis.CMLConst، أو جدول نسخةٍ مشغَّلة)؛ ext: مجلد الإضافة الذي تُطلب فيه الأوراق
export function contentScriptFor(domain, C, ext) {
  const js = ["cml-const.js", "cml-shared.js", "cml-rtl.js"];
  // ★ (هـ5-ط — القرار 212) بصمات تغطية لقطة الاتجاه لكل موقعٍ له ورقة اتجاه (C.RTL_COVERAGE)، لا للتطبيق وحده: بياناتٌ ساكنة يقرؤها «فحص الاتجاه» وحده
  const cov = coverageOf(domain.id, C);
  if (cov) js.push(cov);
  // وحدة الخط العربي بعد الاتجاه وقبل القاموس (DESIGN-fonts §٤.٣): يُنشئها المحرّك عند document_start فتركّب محفّزاتها
  // ★ (ر20-أ) وقاموس كل صنف مسارٍ مشحون بعد قاموس النطاق وقبل المحرّك؛ والقادم لا يُحقن (C.classUpcoming)
  js.push("cml-font.js", domain.dict, ...C.routeClasses(domain.id).filter((c) => !C.classUpcoming(c)).map((c) => c.dict), "engine.js");
  const css = ["base.css"];
  const snap = SNAPSHOT[domain.id];
  if (snap && fs.existsSync(path.join(ext, snap))) css.push(snap);
  // إصلاحات النطاق النقطية بعد لقطته: التطبيق، ومنصة Intercom لمركزي المساعدة والخصوصية، والوثائق، ووثائق Claude Code،
  // والوثائق القانونية (تنبيهها وغلاف الموقع LTR — ر3)، والأكاديمية (جزر المتون واللافتة والمنتقي LTR — ر4)، وclaude.com (مؤشر التبويبات
  // والأسهم والحركات ومتن الهيكل — ر16-أ؛ وكل قواعده خلف سمات المحرّك)
  const point = POINT[domain.id];
  if (point && fs.existsSync(path.join(ext, point))) css.push(point);
  // ★ (م3-ب) ورقة خط القراءة في المتون بعدها، في النطاقات التي يرسم متنَها خطُّ الواجهة وحدها (C.READ_FONT_BODY)؛ وكل قواعدها خلف سمةٍ يكتبها المحرّك
  if ((C.READ_FONT_BODY || []).includes(domain.id) && fs.existsSync(path.join(ext, "read.css"))) css.push("read.css");
  const cs = { matches: domain.matches.slice(), js, css, run_at: "document_start", all_frames: !!domain.allFrames };
  if (domain.excludeMatches && domain.excludeMatches.length) cs.exclude_matches = domain.excludeMatches.slice();
  return cs;
}

// مداخل مانيفست الحزمة: النطاقات المشحونة وحدها، بترتيب الجدول
export function packageEntries(C, ext) {
  return C.DOMAINS.filter((d) => !C.upcoming(d.id)).map((d) => contentScriptFor(d, C, ext));
}
