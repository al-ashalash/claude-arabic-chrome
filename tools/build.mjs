// build.mjs — assemble the browser extension's runtime data from the editable
// dictionary JSONs + languages.json. Produces:
//   user/extension/dictionary.js   (globalThis.CLAUDE_L10N — تطبيق claude.ai)
//   user/extension/dict-<نطاق>.js  (قاموس كل نطاقٍ آخر من جدول CMLConst.DOMAINS)
//   user/extension/languages.json  (enabled languages for the popup)
//   user/extension/bodies/<نطاق>/<لغة>/<قطعة>.json + index.json  (قطع المتون لكل صفحة — المرحلة ٢)
//   manifest.json: content_scripts من جدول النطاقات (المشحونة وحدها — manifest-entry.mjs)، وversion_name
// Run this after editing any user/dictionaries/*.json.  node build.mjs
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { resolveDirection } from "./direction.mjs";
import { LANGUAGES_JSON, DICTS, EXT, GLOSSARY } from "./paths.mjs";
import { latestBlocksHarvest, harvestDate } from "./domain-arg.mjs";
import { packageEntries } from "./manifest-entry.mjs";

// ── وسائط الإصدار تُتحقَّق **قبل** أي كتابة (مراجعة كودكس) ─────────────────────────
//   --set-version=X.Y.Z  إسنادٌ صريح (تكراره لا يغيّر شيئًا — هو ما يُستعمل عند الإصدار)
//   --bump=patch|minor|major  زيادةٌ نسبية (تكرارها يزيد مرة أخرى؛ للصيانة الفرعية)
//   نوعٌ مجهول أو رقمٌ غير صالح ⇒ خروجٌ قبل أن يُمسّ ملف (كان يُفسَّر patch صامتًا بعد
//   كتابة القاموس). --out=<مجلد>: مخرجات البناء هناك بدل مجلد الإضافة (بوابة الطزاجة).
const argSet = (process.argv.find((a) => a.startsWith("--set-version=")) || "").slice("--set-version=".length);
const bumpRaw = process.argv.find((a) => a.startsWith("--bump"));
let bumpKind = null;
if (bumpRaw) {
  bumpKind = (bumpRaw.split("=")[1] || process.argv[process.argv.indexOf(bumpRaw) + 1] || "").toLowerCase();
  if (!/^(patch|minor|major)$/.test(bumpKind)) { console.error(`! نوع --bump مجهول: «${bumpKind}» — المسموح patch|minor|major`); process.exit(1); }
}
if (argSet && !/^\d+\.\d+\.\d+$/.test(argSet)) { console.error(`! --set-version يطلب X.Y.Z: «${argSet}»`); process.exit(1); }
if (argSet && bumpKind) { console.error("! لا يُجمع --set-version و--bump"); process.exit(1); }
const OUT_ARG = (process.argv.find((a) => a.startsWith("--out=")) || "").slice("--out=".length);
const OUTDIR = OUT_ARG ? path.resolve(OUT_ARG) : EXT;
if (OUT_ARG) fs.mkdirSync(OUTDIR, { recursive: true });

const registry = JSON.parse(fs.readFileSync(LANGUAGES_JSON, "utf8"));
const enabled = registry.languages.filter((l) => l.enabled && !l.isBase);

// جدول النطاقات من المصدر الواحد (cml-const.js) — البناء يولّد قاموسًا لكل نطاق ومداخلَ
// المانيفست منه، فلا تنحرف قائمةٌ عن أختها
await import(pathToFileURL(path.join(EXT, "cml-const.js")).href);
const C = globalThis.CMLConst;

// ---- guard: a literal string that a pattern/plural already covers would SHADOW it.
// The engine tries strings first, so one date would render in the literal's style and
// every other date in the pattern's — silently inconsistent. Fail loudly instead.
function shadowGuard(d, label) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const res = [];
  // ★ (ر12، ٥ جمادى الأولى ١٤٤٨هـ — PLAN-3.0.0 E2) نمطٌ بـ%T (التقاطٌ مفتاحٌ حرفيٌّ في قاموس الموقع، cml-shared fillPattern) يُحكم عليه
  // كما يحكم المحرّك بالضبط: يظلّل مفتاحًا إن طابقه تعبيرُه **وكان كلُّ التقاطٍ %T فيه مفتاحًا** — وإلا فالمحرّك لا يطبّقه عليه أصلًا. فلا
  // يُستثنى %T استثناءً عامًّا كـb وlit، ولا يُرفض قالبٌ متغيّراته كلُّها %T لأنه «عامّ» لهذا السبب وحده (حدُّه القاموس؛ القاعدة في
  // cml-shared makePattern) — وحكمُ عمومه ومحتوى المستخدم فيه للمراجع لا للبناء. والحكمُ نفسه لنمطٍ بشهرٍ أو يومٍ أو ص/م (%M/%W/%P): مُحلِّلات
  // المحرّك نفسها (cml-shared patternRes)، وتعابيرها في القواميس قوائمُ مغلقة من مفاتيح جداولها فلا يتغيّر بها عدٌّ قائم
  const SH = globalThis.CMLShared, TRES = SH.toolRes(d.strings || {}, d.patMaps, d.plurals); // ★ (ت20-11-ج، (ك)) ص/م القاموس كما يعرضها المحرّك
  // الأنماط ذات الالتقاط المحدود (b)، والمعلَّمة lit (عنوانٌ حرّ الطول كعنوان المحادثة لا يُحدّ التقاطه)، تُستثنى: تصادمها مع مفتاحٍ حرفي مقبولٌ بقصد — «Add a card» نصٌّ مستقل في الموقع
  // لا مثيلٌ لقالب «Add {name}»، والحرفيّ يسبق الأنماط فيبقى كلٌّ بترجمته (makePatternBounded، بوابة الشمول ١٤٤٨هـ)
  for (const p of d.patterns || []) {
    if (p.b || p.lit) continue;
    try {
      const re = new RegExp(p.re), fill = /%[MWPTR]\d/.test(p.ar);
      res.push({ re, src: `pattern «${p.en}»`, hit: fill ? (k) => SH.patternApply(re, p.ar, k, TRES) !== null : null });
    } catch {}
  }
  for (const [en, spec] of Object.entries(d.plurals || {}))
    for (const pat of [en, spec.plural])
      if (pat) res.push({ re: new RegExp("^" + esc(pat).replace("%d", "(\\d+)") + "$"), src: `plural «${en}»` });
  const clashes = [];
  for (const k of Object.keys(d.strings || {})) {
    const hit = res.find((r) => (r.hit ? r.hit(k) : r.re.test(k)));
    if (hit) clashes.push(`   ${JSON.stringify(k)}  ← shadows ${hit.src}`);
  }
  if (clashes.length) {
    console.error(`\n! ${label}: ${clashes.length} literal string(s) shadow a pattern/plural:`);
    console.error(clashes.slice(0, 20).join("\n"));
    console.error("  Remove them from the dictionary — the pattern is the general, consistent form.\n");
    process.exit(1);
  }
}

// ★ (ت20-11-ج) حارس الجدول tagged: يرفض المدخل المختلّ (مفتاحٌ فارغ أو غير مطبَّع، علاماتٌ تختلف عددًا أو ترتيبًا بين المفتاح والقيمة، رمزٌ مجهول أو
// في القيمة وليس في المفتاح، مفتاحٌ بلا مقطعٍ ثابت)، وحرفٌ من النطاقين المحظورين في القيمة. وتقابلُ الجدول مع الحرفيّ والأنماط يسرده cross-check-patterns
function taggedGuard(d, label) {
  const SH = globalThis.CMLShared, FORBID = new RegExp("[" + String.fromCharCode(0x0590) + "-" + String.fromCharCode(0x05ff) + String.fromCharCode(0xfb1d) + "-" + String.fromCharCode(0xfb4f) + "]");
  const bad = [];
  for (const [k, v] of Object.entries(d.tagged || {})) {
    const why = SH.taggedCheck(k, v) || (FORBID.test(v) ? "حرفٌ محظور في القيمة" : null);
    if (why) bad.push(`   ${JSON.stringify(k).slice(0, 120)}  ← ${why}`);
  }
  if (bad.length) {
    console.error(`\n! ${label}: ${bad.length} مدخلًا مختلًّا في الجدول tagged:`);
    console.error(bad.slice(0, 20).join("\n"));
    process.exit(1);
  }
}

// ملف قاموس النطاق لكل لغة: التطبيق على اسمه القديم (ar.json)، والبقية <اللغة>-<النطاق>.json؛
// وقاموس نطاقٍ لم يُنشأ بعدُ فارغٌ لا خطأ (المحرّك يعمل عليه بسمات الاتجاه وحدها)
function dictFileFor(lang, domain) {
  if (domain.id === "app") return path.join(DICTS, lang.dictionary || `${lang.code}.json`);
  return path.join(DICTS, `${lang.code}-${domain.id}.json`);
}

// ★ (ر8-د، ١ جمادى الأولى ١٤٤٨هـ — N5) قاموس كتل النطاق يُقرأ مرّةً واحدة: يُعدّ هنا لحجم الترجمة، ويُقطَّع بعدُ قطعًا للصفحات
const BLOCKS_CACHE = new Map();
function readBlocks(src) {
  if (!BLOCKS_CACHE.has(src)) BLOCKS_CACHE.set(src, fs.existsSync(src) ? JSON.parse(fs.readFileSync(src, "utf8")) : null);
  return BLOCKS_CACHE.get(src);
}
// ★ (ر8-د — N5) حجم الترجمة لكل موقع يُحسب وقت البناء ويُشحن في قاموسه (dicts.<لغة>.counts)، فبطاقة القاموس تعرضه ولا تعدّ شيئًا:
//   strings: نصوص الواجهة المترجَمة (الحرفية التي تخالف ترجمتُها أصلَها — «Claude Code» ← «Claude Code» إبقاءٌ لا ترجمة)،
//   plurals وpatterns: قواعد الجمع والنصوص المتغيّرة، blocks: فقرات المقالات المشحونة في قطع الصفحات (shippedBlocks أدناه)،
//   words: الكلمات العربية (كل متتاليةٍ من حروف الخط العربي) في ترجمات النصوص الحرفية والفقرات. ولا تُعدّ فيها صيغ الجمع (ستُّ صيغٍ
//   لرسالةٍ واحدة) ولا قوالب الأنماط — وهذا منهج أرقام المنسّق نفسه (ملاحظات المالك N5: نحو 1.03 مليون كلمة في المواقع السبعة)
const AR_WORD = /\p{Script=Arabic}+/gu;
function arWords(s) { return typeof s === "string" ? (s.match(AR_WORD) || []).length : 0; }
// ★ (ر8-د، المراجعة — قرار المنسّق) فقرات المقالات المشحونة وحدها: ما تشير إليه صفحات قاموس الكتل (bd.pages) فتحمله قطعها أدناه،
// كلُّ بصمةٍ مرّةً واحدة وإن تكرّرت في صفحات. ومدخلٌ في blocks لا تشير إليه صفحةٌ لا يُشحن ولا يُرى في صفحة، فلا يُعدّ (يوم ١ جمادى
// الأولى: 1,601 مدخلًا — المساعدة 431، والخصوصية 30، والوثائق 1,140). وكلماتُ الفقرات من المشحون وحده كذلك
function shippedBlocks(bd) {
  const blocks = (bd && bd.blocks) || {}, out = new Set();
  for (const fps of Object.values((bd && bd.pages) || {})) {
    for (const fp of Array.isArray(fps) ? fps : []) if (Object.prototype.hasOwnProperty.call(blocks, fp)) out.add(fp);
  }
  return out;
}
function countsOf(d, bd) {
  const c = { strings: 0, plurals: Object.keys(d.plurals || {}).length, patterns: (d.patterns || []).length, blocks: 0, words: 0 };
  for (const [en, ar] of Object.entries(d.strings || {})) if (ar !== en) { c.strings++; c.words += arWords(ar); }
  if (bd) for (const fp of shippedBlocks(bd)) { c.blocks++; c.words += arWords(bd.blocks[fp]); }
  return c;
}
// ★ (ر8-د — N6) ما يبقى بالإنجليزية بقاعدة النطاق (أسماء المنتجات والنماذج، والرموز، والتعليمات البرمجية…) يُشحن نصوصًا وحدها — بلا
// أسبابها — في قاموس كل موقعٍ له فحصٌ في المتصفح (payload.keep)، فيعدّه الفحص مغطًّى لا «غير مترجَم». المصدر ملفات keep-en.json
// المتتبَّعة وحدها (التطبيق في جذر المسرد، وغيره في مجلده): البناء في test-build لا يرى إلا المتتبَّع، فلا يُقرأ _keep-en.generated.json
// وفي بنية المستودع العام (لا مجلد مسردٍ فيها أصلًا — make-release لا ينشره) تُؤخذ القائمة من قاموس النطاق المودَع نفسه، فيبقى البناء
// هناك مطابقًا لما شُحن (بوابة الطزاجة في ci.yml)؛ أما مجلد العمل ففيه المصدر المتتبَّع دائمًا، وملفٌّ غائبٌ فيه = لا قائمة
function committedKeep(domain) {
  try {
    const g = {};
    new Function("globalThis", fs.readFileSync(path.join(EXT, domain.dict), "utf8"))(g);
    const k = g.CLAUDE_L10N && g.CLAUDE_L10N.keep;
    return Array.isArray(k) && k.every((x) => typeof x === "string") ? k.slice() : null;
  } catch { return null; }
}
function keepOf(domain) {
  const caps = C.caps(domain.id);
  if (!caps || !caps.scan.on) return null;
  if (!fs.existsSync(GLOSSARY)) {
    const k = committedKeep(domain);
    if (k) console.log(`  ℹ ${domain.id}: keep من القاموس المودَع (لا مسرد في هذه البنية)`);
    return k;
  }
  const f = domain.id === "app" ? path.join(GLOSSARY, "keep-en.json") : path.join(GLOSSARY, domain.id, "keep-en.json");
  if (!fs.existsSync(f)) return null;
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  const out = new Set();
  for (const e of Array.isArray(j.keep) ? j.keep : []) {
    const en = e && typeof e.en === "string" ? e.en.replace(/\s+/g, " ").trim() : "";
    // ماسح حزم التطبيق لا يجمع نصًّا فيه «@» أصلًا (engine.js doScan)، فعناوين البريد المثالية في قائمته لا عمل لها، ولا تُشحن (لا بريد في الحزمة)
    if (!en || (caps.scan.kind === "app" && en.indexOf("@") >= 0)) continue;
    out.add(en);
  }
  return [...out].sort();
}

// ★ (ر15، ٦ جمادى الأولى ١٤٤٨هـ) شكل حارس المسار في كل نطاق قبل أي كتابة: مساراتُ exact بصيغة الحارس (تبدأ بشرطةٍ ولا تنتهي بها إلا الجذر)
// بلا تكرار، وبادئات full وshell بشرطتين (routeMode يضيف شرطةً إلى المسار ثم يقارن البادئة). وقائمة claude.com مولَّدة (com-routes.mjs في
// كتلة cml-const.js): مرتّبةٌ وعددُها عددُ COM_EXACT_META — فتعديلٌ باليد أو كتلةٌ مبتورة يوقف البناء لا يشحن حارسًا ناقصًا
function routesProblems(d) {
  const r = d.meta && d.meta.routes, bad = [];
  if (!r) return bad;
  const ex = r.exact || [], seen = new Set();
  for (const p of ex) {
    if (typeof p !== "string" || !/^\/[^\s?#]*$/.test(p) || (p.length > 1 && p.endsWith("/")) || /\/\//.test(p)) bad.push("exact: " + JSON.stringify(p));
    else if (seen.has(p)) bad.push("exact مكرّر: " + p);
    seen.add(p);
  }
  for (const k of ["full", "shell"]) for (const p of r[k] || [])
    if (typeof p !== "string" || !/^\/(?:[^\s?#]*\/)?$/.test(p)) bad.push(k + ": " + JSON.stringify(p));
  if (d.id === "com") {
    const meta = C.COM_EXACT_META || {};
    if (ex.some((p, i) => i && !(ex[i - 1] < p))) bad.push("exact غير مرتّب (القائمة مولَّدة: com-routes.mjs --write)");
    if (meta.exact !== ex.length) bad.push(`عدد exact ‏${ex.length} لا يطابق COM_EXACT_META.exact ‏${meta.exact} — الكتلة عُدّلت باليد أو بُترت`);
  }
  return bad;
}
for (const d of C.DOMAINS) {
  const bad = routesProblems(d);
  if (bad.length) { console.error(`! ${d.id}: حارس المسار مختلّ — ${bad.slice(0, 5).join("؛ ")}`); process.exit(1); }
}

const langs = [];
const totals = {};
const outputs = [];
for (const domain of C.DOMAINS) {
  const dicts = {};
  const dlangs = [];
  for (const lang of enabled) {
    const dictPath = dictFileFor(lang, domain);
    let d = { strings: {}, plurals: {}, patterns: [] };
    if (fs.existsSync(dictPath)) d = JSON.parse(fs.readFileSync(dictPath, "utf8"));
    else if (domain.id === "app") { console.warn(`! skip ${lang.code}: missing ${dictPath}`); continue; }
    shadowGuard(d, `${lang.code}/${domain.id}`);
    const dir = resolveDirection(lang.code, lang.direction || d._meta?.direction);
    const bd = domain.meta && domain.meta.bodies ? readBlocks(path.join(DICTS, `${lang.code}-${domain.id}.blocks.json`)) : null;
    const counts = countsOf(d, bd);
    dicts[lang.code] = {
      dir,
      strings: d.strings || {},
      plurals: d.plurals || {},
      patterns: d.patterns || [],
      counts,
    };
    // ★ (ت20-11-ب) ص/م لقاموسٍ يكتبها (claude.ai، cml-shared periodGet)؛ وقاموسٌ بلا patMaps يُبنى كما كان بايتًا ببايت
    if (d.patMaps) dicts[lang.code].patMaps = d.patMaps;
    // ★ (ت20-11-ج) مدخل الرسالة الموسومة كاملة (الجدول tagged؛ الصيغة في cml-shared عند tagKeyOf): فهرسٌ بالبصمة في قاموس الموقع الذي يكتبه وحده
    // (claude.ai اليوم)، وقاموسٌ بلا الجدول يُبنى كما كان بايتًا ببايت. والمدخل المختلّ يوقف البناء (taggedGuard)
    if (d.tagged && Object.keys(d.tagged).length) { taggedGuard(d, `${lang.code}/${domain.id}`); dicts[lang.code].tagged = globalThis.CMLShared.taggedIndex(d.tagged); }
    dlangs.push({ code: lang.code, endonym: lang.endonym, englishName: lang.englishName, direction: dir });
    totals[domain.id] = (totals[domain.id] || 0) + Object.keys(d.strings || {}).length;
    console.log(`+ ${domain.id}/${lang.code} (${dir}): ${Object.keys(d.strings || {}).length} strings` +
      ` · ${counts.strings} translated, ${counts.blocks} blocks, ${counts.words} Arabic words`);
  }
  if (domain.id === "app") langs.push(...dlangs);
  // هوية النطاق وسماته تُحقن في قاموسه نفسه: المحرّك يعرف نطاقه من قاموسه لا من المضيف
  const payload = { domain: domain.id, meta: domain.meta, default: registry.default || dlangs[0]?.code || "ar", langs: dlangs, dicts };
  const keep = keepOf(domain);
  if (keep) { payload.keep = keep; console.log(`  ${domain.id}: keep ${keep.length}`); }

  // ★ JSON.parse بدل الكائن الحرفي (المرحلة ٢): توصية V8 الموثقة للبيانات الكبيرة.
  // الإهراب: الشرطات المائلة ثم الفواصل العليا ثم U+2028/2029 احتياطًا.
  const jsonText = JSON.stringify(payload)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(new RegExp(String.fromCharCode(0x2028), "g"), "\\u2028")
    .replace(new RegExp(String.fromCharCode(0x2029), "g"), "\\u2029");
  const js =
    "/* AUTO-GENERATED by code/toolchain/build.mjs — do not edit by hand. */\n" +
    "/* مُولّد آليًّا — لا تُعدّله يدويًّا. عدّل user/dictionaries/*.json ثم أعد البناء. */\n" +
    "globalThis.CLAUDE_L10N = JSON.parse('" + jsonText + "');\n";
  fs.writeFileSync(path.join(OUTDIR, domain.dict), js, "utf8");
  outputs.push(domain.dict);
}
// ★ (ر20-أ، ١٢ جمادى الأولى ١٤٤٨هـ) قواميس أصناف المسار (لوحة المطوّرين في مدخل الوثائق: صفّ docs ‏classes في cml-const.js): <لغة>-<الصنف>.json ← ملف
// الصنف (dict-console.js) كقاموس أي موقع، بحارس الظلّ نفسه، وقاموسٌ لم يُنشأ فارغٌ لا خطأ. ويكتب حمولته في globalThis.CLAUDE_L10N_CLASSES[<الصنف>] لا في
// CLAUDE_L10N، فلا يمسّ قاموس النطاق إن حُقن معه. ولا يحقنه المانيفست ما دام الصنف قادمًا (contentScriptFor في manifest-entry.mjs)، فالصفحات لا تحمل منه بايتًا
for (const domain of C.DOMAINS) for (const cls of C.routeClasses(domain.id)) {
  const dicts = {}, dlangs = [];
  for (const lang of enabled) {
    const src = path.join(DICTS, `${lang.code}-${cls.id}.json`);
    const d = fs.existsSync(src) ? JSON.parse(fs.readFileSync(src, "utf8")) : { strings: {}, plurals: {}, patterns: [] };
    shadowGuard(d, `${lang.code}/${domain.id}/${cls.id}`);
    const dir = resolveDirection(lang.code, lang.direction || d._meta?.direction);
    const counts = countsOf(d, null);
    dicts[lang.code] = { dir, strings: d.strings || {}, plurals: d.plurals || {}, patterns: d.patterns || [], counts };
    dlangs.push({ code: lang.code, endonym: lang.endonym, englishName: lang.englishName, direction: dir });
    totals[domain.id + "/" + cls.id] = (totals[domain.id + "/" + cls.id] || 0) + Object.keys(d.strings || {}).length;
    console.log(`+ ${domain.id}/${cls.id}/${lang.code} (${dir}): ${Object.keys(d.strings || {}).length} strings · ${counts.strings} translated` +
      (C.classUpcoming(cls) ? " · قادم (لا يحقنه المانيفست)" : ""));
  }
  const payload = { domain: domain.id, routeClass: cls.id, meta: cls.meta || {}, default: registry.default || dlangs[0]?.code || "ar", langs: dlangs, dicts };
  const jsonText = JSON.stringify(payload).replace(/\\/g, "\\\\").replace(/'/g, "\\'")
    .replace(new RegExp(String.fromCharCode(0x2028), "g"), "\\u2028").replace(new RegExp(String.fromCharCode(0x2029), "g"), "\\u2029");
  fs.writeFileSync(path.join(OUTDIR, cls.dict),
    "/* AUTO-GENERATED by code/toolchain/build.mjs — do not edit by hand. */\n" +
    "/* مُولّد آليًّا — لا تُعدّله يدويًّا. عدّل user/dictionaries/*.json ثم أعد البناء. */\n" +
    "globalThis.CLAUDE_L10N_CLASSES = globalThis.CLAUDE_L10N_CLASSES || {};\n" +
    "globalThis.CLAUDE_L10N_CLASSES[" + JSON.stringify(cls.id) + "] = JSON.parse('" + jsonText + "');\n", "utf8");
  outputs.push(cls.dict);
}
fs.writeFileSync(path.join(OUTDIR, "languages.json"), JSON.stringify({ default: registry.default || langs[0]?.code || "ar", languages: langs }, null, 2) + "\n", "utf8");

// ★★ (المرحلة ٢) قطع المتون: قاموس كتل النطاق (<لغة>-<نطاق>.blocks.json) ← قطعةٌ لكل صفحة باسم
// CMLShared.shardOf(مفتاح الصفحة) وفهرسٌ بها، يقرؤها العامل من الحزمة نفسها. المجلد يُمحى ويُعاد (صفحةٌ
// حُذفت لا تبقى قطعتها). البوابة: كل قالبٍ عربي يُحلَّل سليمًا وكل بصمةٍ في صفحةٍ لها قيمة (العقد التام مع
// المصدر الإنجليزي فُحص في merge-blocks على المصادر الخاصة التي لا تُنشر)
await import(pathToFileURL(path.join(EXT, "cml-shared.js")).href);
const SH = globalThis.CMLShared;
let bodyFiles = 0, bodyBytes = 0;
// الشجرة كلها تُمحى مرّةً ثم تُبنى: قطعُ لغةٍ أو نطاقٍ أُطفئ لا تبقى في الحزمة
fs.rmSync(path.join(OUTDIR, "bodies"), { recursive: true, force: true });
for (const domain of C.DOMAINS) {
  if (!domain.meta || !domain.meta.bodies) continue;
  for (const lang of langs) {
    const src = path.join(DICTS, `${lang.code}-${domain.id}.blocks.json`);
    const dir = path.join(OUTDIR, "bodies", domain.id, lang.code);
    fs.rmSync(dir, { recursive: true, force: true });
    if (!fs.existsSync(src)) {
      // ★ (S6-C) نطاقٌ بمتونٍ ولا قاموس كتلٍ له بعد (وثائق Claude Code): فهرسٌ فارغ لا غياب. كان العامل يطلب
      // bodies/<نطاق>/<لغة>/index.json فيُسجَّل في طرفيته خطأ ERR_FILE_NOT_FOUND (والسلوك نفسه: لا قطعة)
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify({ v: SH.BLOCK.V, shards: [], pages: 0, harvested: 0, harvestedAt: null }), "utf8");
      outputs.push(`bodies/${domain.id}/${lang.code} (0)`);
      continue;
    }
    const bd = readBlocks(src);
    if (bd._meta && bd._meta.v !== SH.BLOCK.V) { console.error(`! ${path.basename(src)}: إصدار تطبيع ${bd._meta.v} والمحرّك ${SH.BLOCK.V}`); process.exit(1); }
    const blocks = bd.blocks || {};
    const badTpl = Object.entries(blocks).filter(([fp, ar]) => !/^[0-9a-f]{16}$/.test(fp) || typeof ar !== "string" ||
      /[\u0590-\u05FF]/.test(ar) || !SH.parseTemplate(ar));
    if (badTpl.length) { console.error(`! ${path.basename(src)}: ${badTpl.length} قالبًا مختلًّا — أوّلها ${badTpl[0][0]}`); process.exit(1); }
    fs.mkdirSync(dir, { recursive: true });
    const shards = [];
    // بمفتاح الصفحة القانوني (SHARED.pageKey — «…/index» مسارُ أبيها): القطعة باسم ما يطلبه المحرّك؛ ومفتاحان صارا واحدًا يُضمّان
    const byPk = new Map();
    for (const [pk0, fps0] of Object.entries(bd.pages || {})) {
      const k = SH.pageKey(domain.meta, pk0);
      byPk.set(k, [...new Set((byPk.get(k) || []).concat(fps0))]);
    }
    // ★ (S6-C) علامات الإبقاء بنطاق الصفحة (merge-blocks: keepPages) — بصماتٌ فقط، وصفحةٌ لا ترجمة فيها إلا علاماتٌ لها قطعتها
    const keepBy = new Map();
    for (const [pk0, fps0] of Object.entries(bd.keepPages || {})) {
      const k = SH.pageKey(domain.meta, pk0);
      keepBy.set(k, [...new Set((keepBy.get(k) || []).concat(fps0))].sort());
      if (!byPk.has(k)) byPk.set(k, []);
    }
    // ★ (هـ4-ج، السؤال 134 والقرار 209، وبصمة T4 ذات القيمتين) قيمٌ بنطاق الصفحة (pageBlocks: {مفتاح الصفحة: {مفتاح: عربية}}، RULES §12):
    // المفتاح بصمةٌ (قيمتها في قطعة هذه الصفحة وحدها بدل القيمة العامة) أو «بصمة#n/k» (الظهور n من k لها في متن الصفحة، يقرؤه المحرّك). والشرط:
    // البصمة محصودةٌ في الصفحة، ولها في القطعة قيمةٌ عادية (عامةٌ أو بنطاق الصفحة) يرجع إليها المحرّك، والقالب سليم؛ وإلا توقّف البناء.
    // وصفحةٌ لا قطعة لها (محجوبةٌ في الدمج) لا تُشحن قيمها، وتُعدّ
    const pageVals = new Map(), hvBy = new Map();
    let pvSkipped = 0;
    for (const [pk0, fps0] of Object.entries(bd.harvested || bd.pages || {})) {
      const k = SH.pageKey(domain.meta, pk0);
      hvBy.set(k, new Set([...(hvBy.get(k) || []), ...(Array.isArray(fps0) ? fps0 : [])]));
    }
    for (const [pk0, m] of Object.entries(bd.pageBlocks || {})) {
      const k = SH.pageKey(domain.meta, pk0);
      if (!m || typeof m !== "object" || Array.isArray(m)) { console.error(`! ${path.basename(src)}: pageBlocks[${pk0}] ليس كائنًا`); process.exit(1); }
      pageVals.set(k, Object.assign(pageVals.get(k) || {}, m));
    }
    const freshSet = new Set((Array.isArray(bd.freshPages) ? bd.freshPages : []).map((pk0) => SH.pageKey(domain.meta, pk0)));
    let trShards = 0;
    for (const [pk, fps] of byPk) {
      // ★ (ر13-ج، ٦ جمادى الأولى ١٤٤٨هـ) علامة الإبقاء في الصفحة تغلب ترجمة البصمة فيها (إبقاءٌ بنطاق الصفحة، keepOn في kept-as-is): لا تُشحن
      // ترجمتها في قطعة هذه الصفحة، وتبقى في قطع غيرها. وmerge-blocks لا يجمعهما في صفحةٍ أصلًا، فهذا للقاموس الذي جمعهما وحده
      const keep = (keepBy.get(pk) || []).filter((fp) => /^[0-9a-f]{16}$/.test(fp));
      const keepSet = new Set(keep);
      const part = {};
      for (const fp of fps) {
        if (keepSet.has(fp)) continue;
        if (!Object.prototype.hasOwnProperty.call(blocks, fp)) { console.error(`! ${path.basename(src)}: صفحة ${pk} تشير إلى بصمةٍ بلا قيمة ${fp}`); process.exit(1); }
        part[fp] = blocks[fp];
      }
      const pv = pageVals.get(pk);
      if (pv) {
        const occ = [];
        for (const [key, ar] of Object.entries(pv)) {
          const m = /^([0-9a-f]{16})(?:#([1-9][0-9]?)\/([1-9][0-9]?))?$/.exec(key);
          const why = !m ? "مفتاحٌ مختلّ" : m[2] && !(+m[3] >= 2 && +m[2] <= +m[3]) ? "موضعٌ خارج عدده" : !fps.includes(m[1]) && !(hvBy.get(pk) || new Set()).has(m[1]) ? "بصمةٌ غير محصودة في الصفحة" :
            keepSet.has(m[1]) ? "بصمةٌ عليها علامة إبقاءٍ في الصفحة" : typeof ar !== "string" || [...ar].some((ch) => { const c = ch.codePointAt(0); return c >= 0x0590 && c <= 0x05FF; }) || !SH.parseTemplate(ar) ? "قالبٌ مختلّ" : "";
          if (why) { console.error(`! ${path.basename(src)}: pageBlocks[${pk}] ${key}: ${why}`); process.exit(1); }
          if (m[2]) occ.push([key, m[1]]); else part[key] = ar;
        }
        for (const [key, fp] of occ) {
          if (!Object.prototype.hasOwnProperty.call(part, fp)) { console.error(`! ${path.basename(src)}: pageBlocks[${pk}] ${key}: مدخل موضعٍ بلا قيمةٍ عادية للبصمة`); process.exit(1); }
          part[key] = pv[key];
        }
      }
      const partN = Object.keys(part).length;
      if (!partN && !keep.length) continue;
      if (partN) trShards++;
      const name = SH.shardOf(pk);
      if (shards.includes(name)) { console.error(`! تعارض قطعتين على اسمٍ واحد (${pk})`); process.exit(1); }
      shards.push(name);
      // ★ (هـ4-ج، علامة R6) وصفحةٌ في freshPages (ليست في دفعةٍ من البيان): {fresh: 1} في قطعتها، فسبب حجبها «none»؛ ولا مفتاح في غيرها
      const sh0 = keep.length ? { page: pk, blocks: part, keep } : { page: pk, blocks: part };
      if (freshSet.has(pk)) sh0.fresh = 1;
      const txt = JSON.stringify(sh0);
      fs.writeFileSync(path.join(dir, name + ".json"), txt, "utf8");
      bodyFiles++; bodyBytes += Buffer.byteLength(txt);
    }
    for (const pk of pageVals.keys()) if (!shards.includes(SH.shardOf(pk))) pvSkipped++;
    if (pvSkipped) console.log(`  ${path.basename(src)}: قيمٌ بنطاق ${pvSkipped} صفحةً بلا قطعةٍ مشحونة لم تُشحن`);
    shards.sort();
    // ★ التغطية تُحسب وقت البناء وتُشحن في الفهرس (قرار المالك: لا جلب لخريطة الموقع من الإضافة):
    // pages = صفحاتٌ بمتونٍ معرَّبة، harvested = الصفحات المحصودة كلها، harvestedAt = تاريخ آخر حصاد
    // (من _meta إن كتبه الدمج، وإلا من اسم أحدث ملف حصاد blocks-YYYYMMDDTHHMM.json، وإلا null)
    const harvested = Object.keys(bd.harvested || bd.pages || {}).length;
    let harvestedAt = (bd._meta && typeof bd._meta.harvestedAt === "string") ? bd._meta.harvestedAt : null;
    // ★ (ر9-أ) merge-blocks يكتب التاريخ في _meta فيسافر مع القاموس إلى المستودع العام (لا حصاد فيه)؛ واسم أحدث حصادٍ في مجلد
    // العمل احتياطٌ لقاموسٍ أقدم بلا تاريخ (domain-arg.mjs: harvestDate)
    // ★ (ر13، ٥ جمادى الأولى ١٤٤٨هـ) لقاموسٍ فيه صفحاتٌ محصودة وحده: الهيكلُ الفارغ (ar-academy.blocks.json قبل أول دمج) لا حصاد فيه فلا تاريخ له،
    // وإلا كتب حصادٌ في مجلد العمل لم يُدمج بعد تاريخًا في فهرسٍ بلا صفحة («حصاد …» في سطر التغطية) وخالف بناءَ المستودع العام (لا مجلد عمل
    // فيه) فيسقط «البناء طازج» في make-release --self-check. وسائر القواميس فيها التاريخ أو صفحاتٌ محصودة، فلا يتغيّر بناؤها
    if (!harvestedAt && harvested) harvestedAt = harvestDate(latestBlocksHarvest(domain.id));
    // pages: الصفحات المعرَّبة وحدها (قطعةٌ فيها ترجمة) — قطعةُ علاماتِ إبقاءٍ وحدها لا تُعدّ صفحةً معرَّبة في سطر التغطية
    fs.writeFileSync(path.join(dir, "index.json"), JSON.stringify({ v: SH.BLOCK.V, shards, pages: trShards, harvested, harvestedAt }), "utf8");
    outputs.push(`bodies/${domain.id}/${lang.code} (${shards.length})`);
  }
}
if (bodyFiles) console.log(`قطع المتون: ${bodyFiles} ملفًا، ${(bodyBytes / 1024).toFixed(0)} ك.ب`);

console.log(`\nBuilt ${langs.length} language(s) × ${C.DOMAINS.length} domain(s) -> ${outputs.join(", ")}`);

// مداخل المانيفست من جدول النطاقات (manifest-entry.mjs: ترتيب السكربتات والأنماط الإلزامي، ومنه يضيف rtl-audit مدخل النطاق القادم إلى نسخته
// المشغَّلة). ★ (ر28-ب، ٢٠ جمادى الأولى ١٤٤٨هـ — السؤال 2 على افتراضه) المشحونة وحدها: النطاق القادم (claude.com وبوابة Anthropic) لا مدخل له
// في الحزمة، فلا يُعلن مضيفٌ لا تعمل فيه الإضافة شيئًا (ومضيفٌ جديد في تحديثٍ يعطّلها عند المستخدم حتى يوافق على الإذن)
const totalAll = Object.values(totals).reduce((a, n) => a + n, 0);
// ★ (ر9-أ، ٣ جمادى الأولى ١٤٤٨هـ) عدد العبارات في version_name («قاموس 40,219 عبارةً»): الرقم مجمَّع المراتب، والمعدود بعده بصيغته
// العربية بقاعدة arCount في options.js — والعدد مضافٌ إليه بعد «قاموس»: 1 ← «عبارة واحدة»، و2 ← «عبارتين»، وآخر رقمين 3–10 (ومعها
// الصفر) ← «عبارات»، و11–99 ← «عبارةً»، وما سواهما (المئات والألوف الصحيحة وما زاد عليها واحدًا أو اثنين) ← «عبارة». والتجميع بيدٍ
// لا بـtoLocaleString، فلا يتغيّر الناتج بمكتبة ICU في Node فيبقى البناء طازجًا في كل بيئة
function phrasesAr(n) {
  const ns = String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","), m = n % 100;
  if (n === 1) return "عبارة واحدة";
  if (n === 2) return "عبارتين";
  if (n === 0 || (m >= 3 && m <= 10)) return ns + " عبارات";
  if (m >= 11 && m <= 99) return ns + " عبارةً";
  return ns + " عبارة";
}

// --- الإصدار مفصول عن عدّاد القاموس (المرحلة ٠ من خطة الإطلاق) ---
// كان البناء يرفع manifest.version آليًا كلما تغيّر عدد المفردات، وقرارُ المالك تثبيتُ
// 1.0.0 حتى النشر الأول — فأُعيد الرقم يدويًا أربع مرات، وبناءٌ منسيّ واحد قبل الرفع
// كان سيشحن للمتجر رقمًا لا يمكن إنزاله. عمليةٌ يدوية تصحّح عمليةً آلية = عطل ينتظر النسيان.
// الآن: الرقم لا يُمسّ إلا بأمر صريح `--bump patch|minor|major`، وversion_name يُحدَّث
// دائمًا ليحمل عدد المفردات الصادق (فهو وصف لا هوية).
const manifestPath = path.join(EXT, "manifest.json");
if (fs.existsSync(manifestPath)) {
  const mf = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const total = totalAll;
  mf.content_scripts = packageEntries(C, EXT);

  if (argSet) {
    if (mf.version !== argSet) console.log(`↑ version -> ${argSet} (--set-version)`);
    mf.version = argSet;
  } else if (bumpKind) {
    const kind = bumpKind;
    const p = String(mf.version || "1.0.0").split(".").map((x) => parseInt(x, 10) || 0);
    while (p.length < 3) p.push(0);
    if (kind === "major") { p[0]++; p[1] = 0; p[2] = 0; }
    else if (kind === "minor") { p[1]++; p[2] = 0; }
    else p[2]++;
    mf.version = p.join(".");
    console.log(`↑ version -> ${mf.version} (--bump ${kind})`);
  }

  const newName = `${mf.version} — قاموس ${phrasesAr(total)}`;
  if (mf.version_name !== newName) {
    mf.version_name = newName;
    console.log(`  version_name -> ${newName}`);
  } else {
    console.log(`= version ${mf.version} (${total} strings)`);
  }
  fs.writeFileSync(path.join(OUTDIR, "manifest.json"), JSON.stringify(mf, null, 2) + "\n", "utf8");
}
