// verify-package.mjs — بوابة CI الخامسة: سلامة الحزمة قبل أي تسليم.
// تفحص: المانيفست (بنيته، صلاحياته المقتصرة على storage، وجود كل ملف يشير إليه)،
// ومصنوعات محرّك الاتجاه، والخطوط العربية المحزومة (fonts.mjs)، وألّا يتسرب ملفٌ ممنوع إلى مجلد الإضافة،
// ★ (ر8-ب) ومطابقةَ قائمتي المعاجم والمصادر في «حول» وREADME لملف المصادر حيث يوجد (check-sources.mjs).
//   node verify-package.mjs [--release] [--final]
// مع --release (تمرّره make-store-zip و make-release وسير الإصدار) يصير كل فحصٍ معلَّق خطأً،
// فلا تُحزم حزمةٌ خطوطها بلا معايرة أو قيمها مبدئية (provisional).
// ★ (ر24-و) ‎--final‎ (ويتضمّن --release): الإصدار الذي يُنشر — يرفض باسمه كل نطاقٍ قادم له مطابقةٌ في المانيفست، وكل صنف مسارٍ قادم حُقن قاموسه
// (PLAN §٧ الخطر 3: لا مطابقة خاملة في إصدار). يطلبه المسار الحقيقي لـmake-release (الذي يكتب بنية النشر) وتشغّله ر28؛ وبوابات اليوم بلا --final كما هي
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { pathToFileURL } from "node:url";
import { EXT, GLOSSARY } from "./paths.mjs";
import { siwarViolations, siwarCsvViolations, proseViolations, loadAdopted, docsCsvFiles } from "./siwar-lib.mjs";
import { verifyFonts, LOCK_PATH } from "./fonts.mjs";
import { checkSources } from "./check-sources.mjs";
import { translatesNothing, inertInRelease } from "./domain-arg.mjs";

const FINAL = process.argv.includes("--final");
const RELEASE = process.argv.includes("--release") || FINAL;
const errs = [];
function need(cond, msg) { if (!cond) errs.push(msg); }
function exists(rel) { return fs.existsSync(path.join(EXT, rel)); }

// ---- المانيفست ----
const mf = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
need(mf.manifest_version === 3, "manifest_version يجب أن يكون 3");
need(/^\d+\.\d+\.\d+$/.test(mf.version || ""), "version ليس بصيغة x.y.z: " + mf.version);
need(Array.isArray(mf.permissions) && mf.permissions.length === 1 && mf.permissions[0] === "storage",
  "الصلاحيات يجب أن تبقى [storage] وحدها — وجدت: " + JSON.stringify(mf.permissions));
need(!mf.host_permissions, "لا host_permissions في هذه الإضافة");
// ★ (مراجعة الأمن) الصلاحيات وحدها لا تحدّ المدى: مانيفستٌ يوسَّع بأي طريقٍ أخرى كان
// يمرّ من هنا ثم يُحزَم ويُنشر. فكلُّ سطحٍ يوسّع المدى ممنوعٌ صراحةً، ونطاقاتُ المطابقة
// محصورةٌ في claude.ai — تغييرُ أيٍّ منها قرارٌ يُتَّخذ هنا بالتصريح لا بالمرور الصامت.
// والخط العربي المحزوم لا يرفع هذا المنع: لا يبلغ الصفحةَ بعنوان chrome-extension:// (فلا
// web_accessible_resources)، ولا يُجلب من الشبكة (فلا content_security_policy)، بل يقرأ عامل
// الخدمة الملف المختار من الحزمة ويكتبه في chrome.storage، ويبنيه المحرّك في الصفحة
// بـ FontFace(ArrayBuffer). ويُعاد الفحص نفسه في verifyFonts أدناه حارسًا ثانيًا.
for (const k of ["optional_permissions", "optional_host_permissions", "externally_connectable",
                 "web_accessible_resources", "content_security_policy", "declarative_net_request"]) {
  need(!(k in mf), "المفتاح " + k + " يوسّع مدى الإضافة وليس في عقدها");
}
// ★ (4.0.0، م7؛ القرار 176: تصميم م0 المعتمد، DESIGN-SPEC §٤؛ وجواب السؤال 105 (أ)) أوامر المانيفست: أمرٌ واحد بعينه، «تشغيل التعريب
// وإيقافه» (CMLConst.CMD_TOGGLE) بوصفه وحده، بلا suggested_key ولا global (لا مفتاح مسبق يصطدم باختصارات المواقع أو النظام)، ولا أمرٌ محجوز
// (_execute_action وأخواته). وأي أمرٍ آخر أو مفتاحٍ فيه قرارٌ يُتَّخذ هنا بالتصريح لا بالمرور الصامت
const COMMANDS = { "toggle-translation": { description: "تشغيل التعريب وإيقافه" } };
need(JSON.stringify(mf.commands) === JSON.stringify(COMMANDS),
  "commands يجب أن تكون الأمر الواحد toggle-translation بوصفه بلا suggested_key — وجدت: " + JSON.stringify(mf.commands));
// ومفاتيح المانيفست العليا قائمةٌ مغلقة: سطحٌ جديد (صفحةٌ تستبدل صفحات المتصفح، أو أدوات المطوّر، أو شريط العنوان، أو لوحةٌ جانبية…) لا يمرّ بالسهو
const TOP_KEYS = ["manifest_version", "name", "short_name", "version", "version_name", "description", "homepage_url", "author", "icons",
                  "permissions", "background", "content_scripts", "action", "options_ui", "commands", "minimum_chrome_version"];
for (const k of Object.keys(mf)) need(TOP_KEYS.includes(k), "مفتاحٌ في المانيفست ليس في عقده: " + k);
// ★ (١-٠ب) مداخل المانيفست تطابق جدول النطاقات حرفًا: قائمةٌ مغلقة (لا تعبيرٌ نمطي يتّسع
// بالسهو)، ولكل مدخلٍ نطاقُه وقاموسُه وترتيبُه الإلزامي. توسيعُ المدى قرارٌ في cml-const.js
// يمرّ من هنا بالتصريح.
await import(pathToFileURL(path.join(EXT, "cml-const.js")).href);
const DOMAINS = globalThis.CMLConst.DOMAINS;
need(JSON.stringify(Object.keys(COMMANDS)) === JSON.stringify([globalThis.CMLConst.CMD_TOGGLE]),
  "اسم أمر المانيفست ليس CMLConst.CMD_TOGGLE الذي يستمع له العامل: " + globalThis.CMLConst.CMD_TOGGLE);
// ★ (مراجعة ر16-أ) وrtl-com.css لقطة claude.com، فيُعدّ في «أكثر من لقطة اتجاه» كسائر اللقطات
const SNAPSHOTS = ["rtl-overrides.css", "rtl-intercom.css", "rtl-docs.css", "rtl-code.css", "rtl-legal.css", "rtl-academy.css", "rtl-com.css"];
const seenDomains = new Set();
for (const cs of mf.content_scripts || []) {
  need(Array.isArray(cs.matches) && cs.matches.length > 0, "content_scripts بلا matches");
  need(!cs.match_about_blank && !cs.match_origin_as_fallback, "content_scripts تمتدّ إلى أُطرٍ خارج النطاق");
  const dom = DOMAINS.find((d) => JSON.stringify(d.matches) === JSON.stringify(cs.matches));
  if (!dom) { errs.push("مدخلٌ لا يطابق نطاقًا في الجدول: " + JSON.stringify(cs.matches)); continue; }
  need(!seenDomains.has(dom.id), "نطاقٌ بمدخلين: " + dom.id);
  seenDomains.add(dom.id);
  // ★ (ر20-أ) وقاموس كل صنف مسارٍ مشحون بعد قاموس النطاق (لوحة المطوّرين في مدخل الوثائق)، والقادم لا يُحقن
  const classDicts = globalThis.CMLConst.routeClasses(dom.id).filter((c) => !globalThis.CMLConst.classUpcoming(c)).map((c) => c.dict);
  // ★ (هـ5-ط) وبصمات تغطية لقطة الاتجاه لكل موقعٍ له ورقة اتجاه (CMLConst.RTL_COVERAGE)، لا للتطبيق وحده
  const covJs = (globalThis.CMLConst.RTL_COVERAGE || {})[dom.id];
  const wantJs = ["cml-const.js", "cml-shared.js", "cml-rtl.js"].concat(covJs ? [covJs] : [], ["cml-font.js", dom.dict], classDicts, ["engine.js"]);
  need(JSON.stringify(cs.js) === JSON.stringify(wantJs), dom.id + ": ترتيب السكربتات ليس الإلزامي: " + JSON.stringify(cs.js));
  need(Array.isArray(cs.css) && cs.css[0] === "base.css", dom.id + ": base.css أولًا (يعلن الطبقات) — وجدت: " + JSON.stringify(cs.css));
  need((cs.css || []).filter((c) => SNAPSHOTS.includes(c)).length <= 1, dom.id + ": أكثر من لقطة اتجاه");
  need(cs.run_at === "document_start", dom.id + ": run_at يجب أن يكون document_start");
  need(!!cs.all_frames === !!dom.allFrames, dom.id + ": all_frames يخالف الجدول");
  need(JSON.stringify(cs.exclude_matches || []) === JSON.stringify(dom.excludeMatches || []), dom.id + ": exclude_matches يخالف الجدول");
  // القاموس يعلن نطاقه نفسه (المحرّك يعرف نطاقه منه)
  try {
    const src = fs.readFileSync(path.join(EXT, dom.dict), "utf8");
    const ctx = {}; ctx.globalThis = ctx;
    vm.runInNewContext(src, ctx, { timeout: 20000 });
    const payload = ctx.CLAUDE_L10N || null;
    need(payload && payload.domain === dom.id, dom.id + ": قاموسه " + dom.dict + " لا يعلن نطاقه");
    // ★ (ر15، ٦ جمادى الأولى ١٤٤٨هـ) نطاقٌ مشحون (لا status.upcoming) يلزمه ما يعرّبه، وإلا قلبت الإضافة صفحاته الإنجليزية بلا تعريب: فتبديلُ صيغة
    // status وحدها قبل أن يُشحن القاموس (claude.com في CM-د) يُرفض هنا. والنطاق القادم يُشحن بقاموسٍ فارغ ومحرّكُه خامل
    if (payload && !globalThis.CMLConst.upcoming(dom.id))
      need(!translatesNothing(payload), dom.id + ": نطاقٌ مشحون بلا قاموسٍ ولا فقرات — أبقه قادمًا (status.upcoming) حتى يُشحن قاموسه");
  } catch (e) { errs.push(dom.id + ": تعذّر فحص قاموسه " + dom.dict + ": " + e.message); }
  // ★ (ر20-أ، ١٢ جمادى الأولى ١٤٤٨هـ) قاموس كل صنف مسار (لوحة المطوّرين في مدخل الوثائق): ملفُّه حاضرٌ ويعلن نطاقه وصنفه. والصنف المشحون (لا
  // status.upcoming) يلزمه ما يعرّبه كالنطاق المشحون، فشحنُ صنفٍ قبل قاموسه يُرفض هنا لا يُشحن صامتًا.
  // ★ (ر20-ج، ١٢ جمادى الأولى ١٤٤٨هـ) والمحرّك يبدّل القاموس والبيانات بالمسار منذ ر20-ج (engine.js setView وswapView)، فلا يُفحص نصُّه بعد اليوم
  // (كان الحاجز يرفض الصنف المشحون ما دام المحرّك يحكم على مساره بالخمول). والحاجز للصنف المشحون ثلاثة: قاموسٌ يعرّب شيئًا (هنا)، وقاموسُه محقونٌ في
  // مدخل نطاقه بعد قاموس النطاق وقبل المحرّك (ترتيب السكربتات أعلاه؛ وبلاه يبقى مساره خاملًا في المحرّك)، ومحدِّدات محتوى مستخدمه في بياناته المبنيّة
  // (meta.skipSel): منظر الصنف لا يأخذ من صفّ النطاق إلا حقول المضيف (CONST.CLASS_HOST_META)، فصنفٌ بلا محدِّداتٍ يعرّب محتوى المستخدم بلا حماية
  for (const cls of globalThis.CMLConst.routeClasses(dom.id)) {
    try {
      const ctx = {}; ctx.globalThis = ctx;
      vm.runInNewContext(fs.readFileSync(path.join(EXT, cls.dict), "utf8"), ctx, { timeout: 20000 });
      const p = ctx.CLAUDE_L10N_CLASSES && ctx.CLAUDE_L10N_CLASSES[cls.id];
      need(!!p && p.domain === dom.id && p.routeClass === cls.id, dom.id + "/" + cls.id + ": قاموسه " + cls.dict + " لا يعلن نطاقه وصنفه");
      if (p && !globalThis.CMLConst.classUpcoming(cls)) {
        need(!translatesNothing(p), dom.id + "/" + cls.id + ": صنفٌ مشحون بلا قاموس — أبقه قادمًا (status.upcoming) حتى يُشحن قاموسه");
        need(!!(p.meta && typeof p.meta.skipSel === "string" && p.meta.skipSel.trim()),
             dom.id + "/" + cls.id + ": صنفٌ مشحون بلا محدِّدات محتوى المستخدم في بياناته (meta.skipSel) — منظر الصنف لا يرثها من النطاق");
      }
    } catch (e) { errs.push(dom.id + "/" + cls.id + ": تعذّر فحص قاموس الصنف " + cls.dict + ": " + e.message); }
  }
}
// ★ (ر28-ب، ٢٠ جمادى الأولى ١٤٤٨هـ — السؤال 2 على افتراضه) كل نطاقٍ مشحون له مدخله؛ والقادم (status.upcoming) محجوبٌ عن المانيفست كما يبنيه build.mjs
// (manifest-entry.mjs ‏packageEntries)، فلا يُعلن مضيفُه حتى يُشحن بقاموسه. ومدخلُه إن وُجد يُفحص فوق كغيره، ويرفضه ‎--final‎ باسمه أدناه
for (const d of DOMAINS) if (!globalThis.CMLConst.upcoming(d.id)) need(seenDomains.has(d.id), "نطاقٌ مشحون في الجدول بلا مدخلٍ في المانيفست: " + d.id);
// ★ (ر24-و، PLAN §٧ الخطر 3) الإصدار النهائي لا يحمل مطابقةً خاملة: نطاقٌ قادم له مدخل، أو صنفُ مسارٍ قادم حُقن قاموسه — بالاسم
if (FINAL) {
  for (const x of inertInRelease(mf, globalThis.CMLConst)) {
    errs.push(x.kind === "domain"
      ? x.id + ": نطاقٌ قادم (status.upcoming) له مطابقةٌ في المانيفست (" + x.matches.join(" ") + ") — الإصدار النهائي لا يحمل مطابقةً خاملة (PLAN §٧ الخطر 3): اشحنه بقاموسه، أو احجب صفّه ومطابقته معًا"
      : x.id + ": صنفُ مسارٍ قادم حُقن قاموسه " + x.dict + " في المانيفست — الإصدار النهائي لا يحمله (PLAN §٧ الخطر 3)");
  }
}
need(!mf.permissions.some((p) => /^(?:https?|file|ftp):|^\*|^<all_urls>$/.test(p)), "نطاق مضيف مدسوس في permissions");
need(mf.background && mf.background.service_worker === "sw.js", "background.service_worker يجب أن يكون sw.js");

// ---- حدود المتجر (فحص الإطلاق 2026-09-18، G16): رفضٌ صامت يُكتشف هنا لا في لوحة المطوّرين ----
need(typeof mf.name === "string" && mf.name.length <= 75, "name يتجاوز 75 حرفًا: " + (mf.name || "").length);
need(typeof mf.short_name === "string" && mf.short_name.length <= 16, "short_name يتجاوز 16 حرفًا");
need(typeof mf.description === "string" && mf.description.length <= 132, "description يتجاوز 132 حرفًا: " + (mf.description || "").length);
need(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(mf.homepage_url || ""), "homepage_url مفقود أو ليس رابط المستودع");
for (const [size, file] of Object.entries(mf.icons || {})) {
  const fp = path.join(EXT, file);
  if (!fs.existsSync(fp)) continue; // يُبلَّغ عنه في فحص المراجع أدناه
  const b = fs.readFileSync(fp);
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
  need(String(w) === size && String(h) === size, "أبعاد الأيقونة " + file + " هي " + w + "×" + h + " لا " + size + "×" + size);
}

// كل ملف يشير إليه المانيفست موجود فعلًا
const refs = [];
for (const cs of mf.content_scripts || []) {
  for (const f of cs.js || []) refs.push(f);
  for (const f of cs.css || []) refs.push(f);
}
refs.push(mf.background.service_worker);
for (const k in mf.icons || {}) refs.push(mf.icons[k]);
if (mf.action) {
  if (mf.action.default_popup) refs.push(mf.action.default_popup);
  for (const k in mf.action.default_icon || {}) refs.push(mf.action.default_icon[k]);
}
if (mf.options_ui && mf.options_ui.page) refs.push(mf.options_ui.page);
for (const w of mf.web_accessible_resources || []) {
  for (const r of w.resources || []) if (!r.includes("*")) refs.push(r);
}
for (const r of refs) need(exists(r), "ملف يشير إليه المانيفست مفقود: " + r);

// وما يستورده عامل الخدمة (importScripts لا يمر بالمانيفست) — بعد إسقاط التعليقات:
// سطرٌ معلَّق فيه importScripts كان يُفشل البوابة على ملفٍ لا يُستورد أصلًا
const sw = fs.readFileSync(path.join(EXT, "sw.js"), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
for (const m of sw.matchAll(/importScripts\(([^)]*)\)/g)) {
  for (const raw of m[1].split(",")) {
    const s = raw.trim();
    const q = /^["']([^"']+)["']$/.exec(s); // الحرفية المقتبسة وحدها تُفحص وجودًا
    if (q) need(exists(q[1]), "ملف يستورده عامل الخدمة مفقود: " + q[1]);
  }
}

// ---- مصنوعات محرّك الاتجاه ----
need(exists("rtl-overrides.css") && fs.statSync(path.join(EXT, "rtl-overrides.css")).size > 50000,
  "rtl-overrides.css مفقود أو هزيل");
try {
  await import(new URL("file:///" + path.join(EXT, "rtl-coverage.js").replace(/\\/g, "/")).href);
  need(globalThis.CMLRtlCoverage && globalThis.CMLRtlCoverage.keys.length > 500,
    "بصمات التغطية أقل من المتوقع: " + (globalThis.CMLRtlCoverage ? globalThis.CMLRtlCoverage.keys.length : 0));
} catch (e) { errs.push("rtl-coverage.js لا يُحمَّل: " + e.message); }
// ★ (هـ5-ط، القرار 212) وبصمات كل موقعٍ آخر له ورقة اتجاه: الملف حاضرٌ ويُحمَّل في سياقٍ معزول ويحمل بصماتٍ (مئةٌ فأكثر)، وما يحقنه المانيفست منها في الجدول
for (const cf of [...new Set(Object.values(globalThis.CMLConst.RTL_COVERAGE || {}))].filter((f) => f !== "rtl-coverage.js")) {
  const used = (mf.content_scripts || []).some((cs) => (cs.js || []).includes(cf));
  if (!exists(cf)) { if (used) errs.push("ملف بصمات التغطية مفقود: " + cf); continue; }
  try {
    const box = { globalThis: null };
    box.globalThis = box;
    vm.runInNewContext(fs.readFileSync(path.join(EXT, cf), "utf8"), box, { timeout: 5000 });
    const n = box.CMLRtlCoverage && Array.isArray(box.CMLRtlCoverage.keys) ? box.CMLRtlCoverage.keys.length : 0;
    need(n >= 100, cf + ": بصمات التغطية أقل من المتوقع: " + n);
  } catch (e) { errs.push(cf + " لا يُحمَّل: " + e.message); }
}

// ---- كل مفتاح تخزينٍ في كود الإضافة مصنَّف (مراجعة كودكس ٢٣): مفتاحٌ بلا صنف لا تمسّه
// «إعادة الضبط» ولا يُعرف أهو بيانات المستخدم أم ذاكرةٌ مؤقتة — فيُمنع قبل أن يُشحن
{
  const C = globalThis.CMLConst;
  // localStorage صفحة الخيارات، لا chrome.storage: الموقع المختار، وإشارة تسليمه من النافذة لمرةٍ واحدة،
  // ★ (م5-1) والتبويب المختار (راحةٌ لكل مستخدم كالموقع المختار، لا إعداد: لا يدخل ملف الإعدادات ولا تمسّه «إعادة الضبط»)
  // ★ (م5-2) وما فتحه المستخدم من «المزيد» (cml_ui_more) كذلك
  const LOCAL_ONLY = new Set(["cml_ui_domain", "cml_ui_goto", "cml_ui_tab", "cml_ui_more"]);
  const bases = new Set(C.KEY_CLASSES.map((e) => e.k));
  const bad = new Set();
  for (const f of fs.readdirSync(EXT).filter((n) => n.endsWith(".js"))) {
    const src = fs.readFileSync(path.join(EXT, f), "utf8");
    for (const m of src.matchAll(/["'](cml_[a-z0-9_]+)["']/g)) {
      const k = m[1];
      if (LOCAL_ONLY.has(k) || bases.has(k) || C.CLOUD_KEYS.some((c) => k === c || (c.endsWith("_") && k.startsWith(c)))) continue;
      bad.add(k + " (" + f + ")");
    }
  }
  need(!bad.size, "مفاتيح تخزين بلا صنف في KEY_CLASSES: " + [...bad].join("، "));
  const kept = C.keysOf(["keep"]);
  need(!C.RESET_KEYS.some((k) => kept.includes(k)), "«إعادة الضبط» تمسّ مفتاحًا محفوظًا عمدًا");
  for (const v of Object.values(C.K)) {
    if (C.CLOUD_KEYS.includes(v)) continue;
    need(bases.has(v), "مفتاحٌ في K بلا صنف: " + v);
  }
}

// ---- قطع المتون (المرحلة ٢): كل قطعةٍ في فهرسها موجودةٌ وسليمة وقوالبها تُحلَّل، ولا ملفٌّ خارج الفهرس،
// ولا مجلدٌ لنطاقٍ بلا متون — والعامل لا يقرأ إلا ما في الفهرس ----
{
  await import(pathToFileURL(path.join(EXT, "cml-shared.js")).href);
  const SH = globalThis.CMLShared, root = path.join(EXT, "bodies");
  let files = 0, bytes = 0;
  if (fs.existsSync(root)) {
    for (const d of fs.readdirSync(root)) {
      const dom = DOMAINS.find((x) => x.id === d);
      need(dom && dom.meta && dom.meta.bodies, "قطع متونٍ لنطاقٍ بلا متون: " + d);
      const okLangs = new Set(JSON.parse(fs.readFileSync(path.join(EXT, "languages.json"), "utf8")).languages.map((l) => l.code));
      for (const lang of fs.readdirSync(path.join(root, d))) {
        need(okLangs.has(lang), `bodies/${d}/${lang}: لغةٌ غير مفعّلة`);
        const dir = path.join(root, d, lang);
        let idx = null;
        try { idx = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8")); } catch (e) { errs.push(`bodies/${d}/${lang}: فهرسٌ مفقود أو مختلّ`); continue; }
        need(idx.v === SH.BLOCK.V, `bodies/${d}/${lang}: إصدار التطبيع ${idx.v} والمحرّك ${SH.BLOCK.V}`);
        const listed = new Set(idx.shards || []);
        for (const f of fs.readdirSync(dir)) {
          if (f === "index.json") continue;
          need(f.endsWith(".json") && listed.has(f.slice(0, -5)), `bodies/${d}/${lang}/${f}: خارج الفهرس`);
        }
        for (const sh of listed) {
          const fp = path.join(dir, sh + ".json");
          if (!fs.existsSync(fp)) { errs.push(`bodies/${d}/${lang}/${sh}: في الفهرس ولا ملف`); continue; }
          let j = null;
          try { j = JSON.parse(fs.readFileSync(fp, "utf8")); } catch (e) { errs.push(`bodies/${d}/${lang}/${sh}: JSON مختلّ`); continue; }
          need(SH.shardOf(j.page) === sh, `bodies/${d}/${lang}/${sh}: اسم القطعة لا يطابق صفحتها`);
          // ★ (هـ4-ج، السؤال 134) ومدخل الموضع «بصمة#n/k» (2 ≤ k، n ≤ k) ولبصمته قيمةٌ عادية في القطعة نفسها
          const occBad = (k) => { const m = /^([0-9a-f]{16})#([1-9][0-9]?)\/([1-9][0-9]?)$/.exec(k);
            return !m || +m[3] < 2 || +m[2] > +m[3] || !Object.prototype.hasOwnProperty.call(j.blocks, m[1]); };
          const bad = Object.entries(j.blocks || {}).filter(([k, v]) => (!/^[0-9a-f]{16}$/.test(k) && occBad(k)) || typeof v !== "string" ||
            /[\u0590-\u05FF]/.test(v) || !SH.parseTemplate(v));
          need(!bad.length, `bodies/${d}/${lang}/${sh}: ${bad.length} قالبًا مختلًّا`);
          // علامات الإبقاء (S6-C): بصماتٌ فقط — لا نصّ — ولا تتداخل مع ترجمات القطعة نفسها
          if (j.keep !== undefined) {
            const kb = Array.isArray(j.keep) ? j.keep.filter((k) => typeof k !== "string" || !/^[0-9a-f]{16}$/.test(k) ||
              Object.prototype.hasOwnProperty.call(j.blocks || {}, k)) : [null];
            need(!kb.length, `bodies/${d}/${lang}/${sh}: علامات إبقاءٍ مختلّة (${kb.length})`);
          }
          files++; bytes += fs.statSync(fp).size;
        }
      }
    }
  }
  // ★ (S6-C) كل نطاقٍ بمتونٍ له فهرسٌ لكل لغةٍ مفعّلة (ولو فارغًا): العامل يطلبه لكل صفحةٍ من صفحاته، وغيابه
  // خطأُ ERR_FILE_NOT_FOUND في طرفية الإضافة (وثائق Claude Code قبل ترجمة متونها)
  const enabled = JSON.parse(fs.readFileSync(path.join(EXT, "languages.json"), "utf8")).languages.map((l) => l.code);
  for (const dom of DOMAINS.filter((x) => x.meta && x.meta.bodies)) {
    for (const lang of enabled) need(fs.existsSync(path.join(root, dom.id, lang, "index.json")), `bodies/${dom.id}/${lang}/index.json: فهرسٌ مفقود لنطاقٍ بمتون`);
  }
  if (files) console.log(`ℹ قطع المتون: ${files} ملفًا، ${(bytes / 1048576).toFixed(2)} م.ب`);
}

// ---- الخطوط العربية المحزومة (§٥.٤ من تصميم الخطوط): القفل والملفات والتراخيص وNOTICE والفهرس
// والمعايرة والمدى والانجراف عن لقطات المواقع — كلها في fonts.mjs لتعمل وحدها أيضًا (node fonts.mjs verify).
// المعلَّق (ما ينتظر المعايرة أو الفهرس) لا يُفشل البوابة في CI، ويُفشلها مع --release ----
let fontsSummary = "";
{
  const r = await verifyFonts({ release: RELEASE });
  for (const n of r.notes) console.log("ℹ الخطوط: " + n);
  for (const p of r.pending) console.log("⧗ الخطوط، معلَّق: " + p);
  for (const e of r.errors) errs.push("الخطوط: " + e);
  if (r.fonts !== undefined) {
    fontsSummary = ` | الخطوط: ${r.fonts}، ${(r.bytes / 1024).toFixed(1)} KiB` + (r.pending.length ? ` (${r.pending.length} فحوصٍ معلَّقة)` : "");
  }
}

// ---- ★ (م11-أ، الخطة 4.0.0 الصف 12) مزايا 4.0.0 كما تُحزم: مخطط الإعدادات، والاختصار، والجلب، والخطوط ----
// كل فحصٍ صغير برسالةٍ عربية تسمّي ما خالف. والمقصود عقد المزايا الملزم (RULES §12): من لم يفتح الإعدادات الجديدة لا يتغيّر عنده شيء،
// والترحيل من 3.0.0 لا يمسّ إعداداتها، وملف الإعدادات لا يعرف إلا مفاتيح المخطط، ولا جلب ولا خط من خارج القائمة المغلقة
let featSummary = "";
{
  const C = globalThis.CMLConst;
  const rows = Array.isArray(C.SETTINGS) ? C.SETTINGS : [];
  // ١) إصدار المخطط في الحزمة: تغييره قرارٌ يُتَّخذ هنا بالتصريح (ومعه الترحيل واستيراد الملفات الأقدم)
  need(C.SETTINGS_VERSION === 1, "إصدار مخطط الإعدادات في الحزمة ليس 1 (وجدت: " + C.SETTINGS_VERSION + ") — رفعه قرارٌ يُسجَّل هنا مع الترحيل والاستيراد");
  // ٢) افتراضيّ كل إعدادٍ جديد «لا تغيير»، وإعدادات 3.0.0 بافتراضيّها في 3.0.0؛ وإعدادٌ جديد بلا افتراضيٍّ معلَنٍ هنا لا يمرّ بالسهو
  const NOCHANGE = { scope: "both", size: 100, lh: 100, para: "site", align: "site", word: "site", width: 0, font: "ui", presets: [], theme: "system", composerDir: false };
  const OLD = { lang: null, enabled: true, rtl: true, chatrtl: true, rtlEngine: "v2", site: true, engineSite: null, uiFont: C.FONT_DEFAULT };
  const site0 = (C.shipped()[0] || {}).id;
  for (const s of rows) {
    const want = s.old ? OLD : NOCHANGE;
    if (!Object.prototype.hasOwnProperty.call(want, s.id)) { errs.push("إعدادٌ في المخطط بلا افتراضيٍّ «لا تغيير» معلَنٍ في بوابة الحزمة: " + s.id + " (" + s.k + ")"); continue; }
    need(JSON.stringify(s.d) === JSON.stringify(want[s.id]),
      "افتراضيّ الإعداد " + s.id + " ليس «لا تغيير»: " + JSON.stringify(s.d) + " والمنتظر " + JSON.stringify(want[s.id]));
    if (s.d !== null) {
      const key = s.per === "site" ? s.k + "." + site0 : s.k;
      need(JSON.stringify(C.settingValid(key, s.d)) === JSON.stringify(s.d), "افتراضيّ الإعداد " + s.id + " لا يقبله مدقّق المخطط نفسه");
    }
  }
  for (const id of [...Object.keys(NOCHANGE), ...Object.keys(OLD)]) need(rows.some((s) => s.id === id), "إعدادٌ منتظر غاب عن مخطط الإعدادات: " + id);
  need(C.readAtSite(C.readValues({})) === true, "قيم القراءة الافتراضية ليست «كما في الموقع» (readAtSite على readValues({}))");
  // ٣) الترحيل: تثبيتٌ جديد، وتخزين 3.0.0 بقيمٍ غير افتراضية — يكتب الإصدار وحده ولا يحذف شيئًا ولا يمسّ إعدادًا قديمًا
  const m0 = C.settingsMigrate({});
  need(JSON.stringify(m0.set) === JSON.stringify({ [C.K.SCHEMA]: C.SETTINGS_VERSION }) && m0.remove.length === 0,
    "ترحيل تثبيتٍ جديد يكتب غير إصدار المخطط أو يحذف شيئًا: " + JSON.stringify(m0));
  const old3 = { [C.K.ENABLED]: false, [C.K.RTL]: false, [C.K.CHATRTL]: false, [C.K.RTL_ENGINE]: "v1", [C.K.FONT]: C.FONT_SYSTEM,
                 [C.K.SITE_ON + "." + site0]: false, [C.K.ENGINE_SITE + "." + site0]: "v1" };
  const m3 = C.settingsMigrate(old3);
  need(JSON.stringify(m3.set) === JSON.stringify({ [C.K.SCHEMA]: C.SETTINGS_VERSION }) && m3.remove.length === 0,
    "الترحيل من تخزين 3.0.0 يمسّ إعداداتها (يكتب غير الإصدار أو يحذف): " + JSON.stringify(m3));
  // ٤) ملف الإعدادات: مفاتيح الاستيراد والتصدير (CFG_ORDER في options.js) هي مفاتيح المخطط بأعيانها إلا اللغة
  const optSrc = fs.readFileSync(path.join(EXT, "options.js"), "utf8");
  const om = /var CFG_ORDER = \[([^\]]*)\]/.exec(optSrc);
  const order = om ? [...om[1].matchAll(/"([A-Za-z]+)"/g)].map((x) => x[1]) : null;
  const ids = rows.map((s) => s.id).filter((id) => id !== "lang");
  need(!!order && order.length === ids.length && ids.every((id) => order.includes(id)),
    "مفاتيح ملف الإعدادات (CFG_ORDER في options.js) ليست مفاتيح المخطط بأعيانها إلا اللغة: " + JSON.stringify(order) + " | المخطط: " + JSON.stringify(ids));
  // ٥) الاختصار: الأمر الذي يستمع له العامل بلا مفتاحٍ مسبق ولا مفتاح تخزين (يحفظه المتصفح)
  need(!!C.SHORTCUT && C.SHORTCUT.command === "toggle-translation" && C.SHORTCUT.suggestedKey === null && C.SHORTCUT.store === "chrome.commands",
    "الاختصار في cml-const.js ليس الأمر toggle-translation بلا مفتاحٍ مسبق يحفظه المتصفح: " + JSON.stringify(C.SHORTCUT));
  // ٦) الجلب: قائمةٌ مغلقة بمواضعه في ملفات الإضافة. أربعةٌ إلى الشبكة منذ م10-أ (الورقة الحيّة في العامل، وحزم فحص الترجمة،
  //    وllms.txt، وأوراق فحص الاتجاه)، كلٌّ بـ credentials:"omit" وredirect:"error"؛ وواحدٌ من الحزمة بمتغيّر (فهرس المتون في الإعدادات).
  //    وما وسيطه الأول chrome.runtime.getURL(…) ملفٌّ من الحزمة. وجلبٌ جديد إلى الشبكة يضاف هنا بقرارٍ مكتوب، لا بالمرور الصامت
  const { maskJs } = await import("./fetch-gate.mjs");
  const NET = { "sw.js": ["url"], "engine.js": ["base + n", "location.origin + path", "u"], "options.js": ["url"] };
  const seen = {};
  let netN = 0;
  for (const f of fs.readdirSync(EXT).filter((n) => n.endsWith(".js"))) {
    const src = fs.readFileSync(path.join(EXT, f), "utf8");
    const m = maskJs(src);
    for (const hit of m.code.matchAll(/(?<![\w$])fetch\s*\(/g)) {
      const open = hit.index + hit[0].length - 1;
      let depth = 0, k = open, comma = -1;
      for (; k < m.code.length; k++) {
        const ch = m.code[k];
        if (ch === "(" || ch === "[" || ch === "{") depth++;
        else if (ch === ")" || ch === "]" || ch === "}") { depth--; if (depth === 0) break; }
        else if (ch === "," && depth === 1 && comma < 0) comma = k;
      }
      const arg0 = m.full.slice(open + 1, comma < 0 ? k : comma).trim(), rest = comma < 0 ? "" : m.full.slice(comma + 1, k);
      if (/^chrome\.runtime\.getURL\(/.test(arg0)) continue;
      const list = NET[f] || [];
      const tag = f + ": fetch(" + arg0 + ")";
      if (!list.includes(arg0) || seen[tag]) { errs.push("جلبٌ خارج القائمة المغلقة في الحزمة (أربعةٌ إلى الشبكة منذ م10-أ، وواحدٌ من الحزمة بمتغيّر): " + tag); continue; }
      seen[tag] = 1;
      need(/credentials\s*:\s*"omit"/.test(rest) && /redirect\s*:\s*"error"/.test(rest), "جلبٌ بلا credentials:\"omit\" وredirect:\"error\" معًا: " + tag);
      if (f !== "options.js") netN++;
    }
  }
  for (const [f, list] of Object.entries(NET)) for (const a of list) if (!seen[f + ": fetch(" + a + ")"]) console.log("ℹ الجلب: موضعٌ في القائمة المغلقة لم يُرَ (حُذف؟ فتُحدَّث القائمة): " + f + ": fetch(" + a + ")");
  need(netN <= 4, "الجلب إلى الشبكة أكثر من أربعة مواضع: " + netN);
  // ٧) الخطوط: الملفات الثلاثة المقفلة وحدها (fonts.lock.json)، ولا @font-face بعنوان (المحليّ وحده)، ولا خطٌّ من الشبكة في الكود
  // والقفل غائبٌ في تجهيزات الاختبار الذاتي وحدها (verifyFonts يحكم عليه)، فيُكتفى فيها بما لا يحتاجه؛ ومع --release غيابه خطأ
  const hasLock = fs.existsSync(LOCK_PATH);
  if (!hasLock) { if (RELEASE) errs.push("قفل الخطوط غائب، فلا تُطابَق خطوط الحزمة عليه: " + path.basename(LOCK_PATH)); else console.log("ℹ الخطوط: لا قفل هنا، فلا مطابقة لملفات الخطوط عليه"); }
  const lock = hasLock ? JSON.parse(fs.readFileSync(LOCK_PATH, "utf8")) : { fonts: [] };
  const locked = new Set((lock.fonts || []).map((x) => "fonts/" + x.id + ".woff2"));
  const fontFiles = [];
  (function walkF(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const fp = path.join(d, e.name);
      if (e.isDirectory()) { walkF(fp); continue; }
      if (/\.(woff2?|ttf|otf|eot)$/i.test(e.name)) fontFiles.push(path.relative(EXT, fp).split(path.sep).join("/"));
    }
  })(EXT);
  if (hasLock) {
    for (const ff of fontFiles) need(locked.has(ff), "ملف خطٍّ في الحزمة خارج القفل (الخطوط الثلاثة المقفلة وحدها): " + ff);
    need(locked.size === 3 && fontFiles.length === 3, "الخطوط في الحزمة ليست الثلاثة المقفلة: القفل " + locked.size + " والملفات " + fontFiles.length);
  }
  for (const f of fs.readdirSync(EXT).filter((n) => /\.(js|css|html)$/.test(n))) {
    const t = fs.readFileSync(path.join(EXT, f), "utf8");
    need(!/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(t), "عنوان خطوطٍ من الشبكة في " + f);
    if (f.endsWith(".css")) for (const ffb of t.matchAll(/@font-face\s*\{[^}]*\}/g)) need(!/url\s*\(/i.test(ffb[0]), "@font-face بعنوانٍ لا بخطٍّ محليّ في " + f);
  }
  featSummary = ` | المخطط ${C.SETTINGS_VERSION} بافتراضيٍّ «لا تغيير» | الجلب إلى الشبكة ${netN} | الخطوط المقفلة ${fontFiles.length}`;
}

// ---- لا ممنوعات داخل مجلد الإضافة (قاعدة قائمة السماح تحرس النشر — وهذه تحرس CI) ----
// المشي **تعاودي**: مسحُ المستوى الأعلى وحده كان يُمرِّر pem مدسوسًا في icons/ (جُرِّب)
const FORBIDDEN = [/\.pem$/i, /\.crx$/i, /HANDOFF/i, /claude-ALL-strings/i, /en-US\.json$/i, /STORE-LISTING/i];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const fp = path.join(d, e.name);
    if (e.isDirectory()) { walk(fp); continue; }
    need(!FORBIDDEN.some((re) => re.test(e.name)), "ملف ممنوع داخل الإضافة: " + path.relative(EXT, fp));
  }
})(EXT);

// ---- قاعدة سوار (siwar-lib.mjs): حيث قاعدة المصطلحات موجودة (مستودع التطوير) — لا يُلتزم من سوار إلا المقابل المعتمد ----
{
  const tb = path.join(GLOSSARY, "terms-base.json");
  if (fs.existsSync(tb)) {
    const base = JSON.parse(fs.readFileSync(tb, "utf8"));
    const adopted = loadAdopted();
    for (const v of siwarViolations(base, adopted)) errs.push(`قاعدة المصطلحات: مصدرٌ من سوار بزوجٍ ليس مقابلًا معتمدًا: ${v.term} ← ${v.code} ${v.entry || ""}`);
    for (const v of proseViolations(base, adopted)) errs.push(`قاعدة المصطلحات: ${v.term}.${v.field} تنسب إلى معجمٍ من سوار صياغةً ليست مقابلًا معتمدًا`);
    for (const f of docsCsvFiles()) {
      for (const v of siwarCsvViolations(fs.readFileSync(f, "utf8"), base, path.basename(f), adopted)) errs.push(`${v.file} صف ${v.row} (${v.term}): صياغةٌ من سوار ليست مقابلًا معتمدًا`);
    }
  }
}

// ---- ★ (ر8-ب) قائمتا المعاجم والمصادر في «حول» وREADME تطابقان ملف المصادر بندًا بندًا (check-sources.mjs): حيث الملف موجود
// (مستودع التطوير)، وفي المستودع العام يُصرَّح بالتخطّي ----
{
  const r = checkSources();
  if (r.skipped) console.log("ℹ قوائم المصادر: " + r.skipped);
  else {
    for (const n of r.notes) console.log("ℹ قوائم المصادر: " + n);
    for (const e of r.errors) errs.push("قوائم المصادر: " + e);
    if (!r.errors.length) console.log("ℹ قوائم المصادر: " + r.summary);
  }
}

if (errs.length) {
  console.error("✗ بوابة الحزمة أخفقت:");
  for (const e of errs) console.error("  - " + e);
  process.exit(1);
}
console.log(`✓ الحزمة سليمة${FINAL ? " للإصدار النهائي (لا نطاق قادم بمطابقة)" : RELEASE ? " للإصدار" : ""}: الإصدار ${mf.version} | صلاحيات [storage] | أمرٌ واحد بلا مفتاح | ${refs.length} ملفًا مُشارًا إليه كلها موجودة${fontsSummary}${featSummary}`);
