// merge-tagged.mjs — ★ (ت20-11-ج، ٢٣ جمادى الآخرة ١٤٤٨هـ — ملحق ت20-11 (ح)، القرارات 188 و189 و190) كاتب مدخلات الجدول "tagged" في ar.json من
// النهائي الرسمي، بجوار merge-icu.mjs. merge-icu يقطّع الرسالة الموسومة مقاطعَ (عقدة نصٍّ لكل مقطع) فيرفض أو يُمسك ما يوزّع فيه الرسمي الكلمات على
// الوسوم توزيعًا غير توزيع الإنجليزي (كلمةٌ تنتقل عبر حدّ الوسم، أو تلتصق أو تنفصل عنده)؛ وهذا يكتب لتلك الرسائل وحدها مدخلًا بالرسالة كاملة
// (الصيغة في cml-shared عند tagKeyOf)، وتبقى المقاطع لما سواها. ولا يمسّ الحرفيّ ولا الجموع ولا الأنماط.
//
// لكل رسالة: تُعدَّد الأحوال (كل فرعٍ لكل اختيار، ولكل جمع: 0 و1 و2 وكل ‎=N‎ أعدادًا ثابتة، والأقسام العربية few وmany وother رموزًا
// ‎{اسم:pl-<القسم>}‎ بأرقام قسمها وحدها، CAT_RE)، ويُعرض الإنجليزي مفتاحًا والرسمي قيمةً بالعلامات (‎⟦N⟧…⟦/N⟧‎، والشيفرة ذرّةً بنصّها)، ومتغيّرٌ
// بلا عدد رمزٌ مضيَّق: ‎{x:date}‎ لاسمٍ تاريخي، و‎{x:num}‎ لاسمٍ عددي، و‎{x:token}‎ لما يشبه قيمةَ مستخدم (USER_VALUE)، و‎{x:word}‎ لما سواه.
// ★ (هـ2-ب2، ٢٥ جمادى الآخرة ١٤٤٨هـ) و‎{x:time}‎ لـ‎{time}‎ و‎{relativeTime}‎ (TIME_NAME: تُعرَّب بآلة %R، res.R)، و‎{x:lit}‎ لمتغيّرٍ يُعلنه النهائي في الحقل
// lit أو ‎--lit=<file>‎ (قيمته نصُّ الموقع يُطلب مفتاحًا حرفيًّا في القاموس كـ%T، res.T). وكلاهما لا يطابق بلا مدخل، فلا يحرسهما حارس الخانة العامة
// (لا يكتبان إنجليزيًّا)، ويبقى فحص الانسكاب عليهما كما هو. والذهاب والإياب يعرض الرسمي بقيمتهما العربية كما يكتبها المحرّك (res.R وres.T).
// الرفض (يُسرد بسببه ولا يُكتب من الرسالة شيء):
//   tag-structure  عدد الوسوم أو ترتيبها أو أسماؤها تختلف بين الإنجليزي والرسمي في حال (لا نقل لعنصرٍ في الشجرة: خطر §٤-1)
//   code-body      نصُّ وسم شيفرة يتغيّر في الرسمي (الذرّة لا يُكتب فيها)
//   nodeless-slot  نصٌّ أو بياضٌ في الرسمي حيث لا نصَّ في الإنجليزي (لا عقدة تُكتب فيها، ولا تُنشأ عقدة أبدًا)
//   token          رمزٌ مكرّر أو جمعٌ ثالث أو حالٌ بلا مقطعٍ ثابت (taggedCheck)
//   cascade        مع ‎--catalog=<en-US.json>‎: مدخلٌ من الرسالة (رمزٌ يلتقط، أو مفتاحٌ ثابت) يطابق مفتاحَ رسالةٍ أخرى في الفهرس بإنجليزيٍّ غير إنجليزيّها
//                  (مفتاحها معروضًا بالقيم النموذجية كما يبنيه المحرّك): المدخل كان سيكتب عربيَّ هذه في تلك (خطر §٤-5)
//                  ★ (هـ2-أ، ٢٥ جمادى الآخرة ١٤٤٨هـ) والضحية المحمية لا تُعدّ انسكابًا: يُسأل الفهرس بعد الدمج (القائم والمرشّحون كلهم) عن مفتاح
//                  الضحية بالمرشّح وبدونه، فإن أعطى مدخلٌ ثابتٌ لها (حرفيُّ مفتاحٍ يُسأل قبل ذوات الرموز، أو ذو رموزٍ أخصّ يسبق بترتيب المفاتيح) النصَّ
//                  نفسه في الحالين فهي محمية؛ وإلا (لا مدخل لها فتأخذ المقاطع، أو يتغيّر نصّها) فهو انسكابٌ حقيقي. ويُعاد الفحص حتى يستقرّ المقبول
//   generic-slot   ★ (هـ2-أ) مع ‎--catalog‎: خانةٌ عامة (‎{x:word}‎ تأخذ أي نصٍّ إلى أربع كلمات) تلتقط من رسالةٍ أخرى في الكتالوج نصًّا إنجليزيًّا ثابتًا
//                  (لا قيمةَ متغيّرٍ فيها) ورسميُّ تلك الرسالة عربيٌّ في موضعه: فالخانة تأخذ نصَّ الموقع، وتكتبه بحروفه الإنجليزية داخل العربية في كل
//                  كتلةٍ من الإطار نفسه لا مدخل لها — ولو حمت الضحيةَ نفسها مدخلُها. إلا خانةً مُعلنةً بإنجليزيّها أو شيفرةً (‎--keep-en‎ أو الحقل keep):
//                  قيمة المستخدم واسم المنتج والنموذج. و‎{x:token}‎ قيمةُ مستخدمٍ باسمها (USER_VALUE) فهي مُعلنة بالاسم
//   conflict       مفتاحٌ واحد بقيمتين (من رسالتين أو مع مدخلٍ قائم)؛ والقائم يغلب
//   round-trip     الذهاب والإياب لا يعطي الرسمي (أدناه)
//   majority-tie   ★ (هـ2-أ) مفتاحٌ واحد بقيمتين أو أكثر من أحوال الجمع (العدد لا يظهر في الصفحة) بلا صيغةٍ أكثر
// قاعدة الأكثر لكل مفتاح (★ هـ2-أ، ت20-11-هـ §٩): إذا أعطت أحوالُ جمعٍ لا يظهر عددها في الصفحة مفتاحًا واحدًا بعربيّتين (كالمثنّى عند 2 وصيغة الجمع
// عند 3 فأكثر)، كُتب للمفتاح ما تستعمله أكثرُ عروضه الحية (أعداد الذهاب والإياب)، وعُدّ العرض الأقلّ في الذهاب والإياب موافقًا إن أعطى صيغةَ الأكثر
// (يُسرد في majority ولا يُرفض)؛ والتعادل يُرفض (majority-tie)، ومفتاحٌ تختلف أحواله في فرع اختيارٍ لا تشمله القاعدة
// الذهاب والإياب: كل عرضٍ للرسالة (0 1 2 3 10 11 100 1000 وكل ‎=N‎، وكل فرع) يُبنى مفتاحه كما يبنيه المحرّك من الصفحة (tagKeyOf على قالب extractBlock:
// البياض مطبَّع ولا مسافة في الطرفين) بالقيم نفسها، ويُطلب في فهرس الجدول بعد الدمج (taggedIndex وtaggedCompile وtaggedFind بنسخة Node من cml-shared،
// وtoolRes بـ patMaps القاموس)، ونصُّه الموصول (taggedJoin) يساوي الرسمي الموصول (الوسوم تسقط، والتشكيل والتطويل وعلامات الاتجاه لا تُعدّ).
//
//   node web/code/toolchain/merge-tagged.mjs --finals=<file.json> [--dict=<ar.json>] [--out=<مجلد>] [--write] [--alias=<alias.json>] [--catalog=<en-US.json>]
//        [--catalog-ar=<ar.json>] [--keep-en=<keep.json>]
//   ‎--finals‎: [{ "id": "...", "en": "<ICU الإنجليزي>", "ar": "<ICU الرسمي>", "keep"?: ["<متغيّر>"] }]؛ ‎--alias‎: { id: { "<جمع>": "<متغيّرٌ يحمل عدده>" } }
//   ‎--catalog-ar‎ (الافتراضي ar.json بجوار ‎--catalog‎): الرسمي لحارس الخانة العامة، وبدونه كل حرفٍ لاتيني تلتقطه خانةٌ عامة يُعدّ تسرّبًا؛
//   ‎--keep-en‎: { id: ["<متغيّر>"…] } أو { id: { "keep": […], "why": "…" } }: خاناتٌ تبقى بإنجليزيّها أو شيفرة (لا يفحصها الحارس)
//   ‎--lit‎ (★ هـ2-ب2): { id: ["<متغيّر>"…] } أو { id: { "lit": […], "why": "…" } }، أو الحقل lit في النهائي: خاناتٌ ‎{x:lit}‎ تُترجم بالقاموس
//   ‎--names‎ (★ هـ5-هـ): { id: ["<متغيّر>"…] } أو { id: { "names": […], "why": "…" } }، أو الحقل names في النهائي: خاناتٌ تحمل اسم شخصٍ أو مجموعة
//        (قد يكون كلماتٍ عدّة) تُكتب ‎{x:word}‎ وتُنسخ قيمتها كما هي، ولا يفحصها حارس الخانة العامة (قيمة مستخدم) ويفحصها الانسكاب
// التشغيل الجاف هو الافتراضي (لا كتابة إلا ‎--write‎)؛ الخروج 0 = لا رسالة مقبولة يخفق ذهابها وإيابها. والتفصيل في <out>/report.json (فيه نصوص).
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DICTS, EXT } from "./paths.mjs";
import { parseICU } from "./partial-english.mjs";

await import(pathToFileURL(path.join(EXT, "cml-shared.js")).href);
const SH = globalThis.CMLShared;
const argv = process.argv.slice(2);
const opt = (k) => { const a = argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.slice(k.length + 3) : null; };
const WRITE = argv.includes("--write");

// شيفرةٌ (ذرّةٌ لا يُكتب فيها): قائمة merge-icu، ومعها كل اسمٍ يبدأ بـcode أو pre أو kbd أو samp أو mono (نموذج الصفحة في tagdom) — الأوسع أسلم:
// الذرّة تشترط نصًّا هو هو، فوسمٌ يرسمه الموقع سطريًّا لا يخسر شيئًا بها
export const CODE_TAG = /^(?:code|kbd|pre|mono|monospace|cmd|command|path|file|filename|snippet|samp|tt)$|^(?:code|pre|kbd|samp|mono)/i;
export const USER_VALUE = /(?:name|path|e?mail|title|file|folder|dir|host|url|uri|query|search|text|prompt|message|content|comment|user|owner|repo|branch|project|org)s?$/i;
const NUMERIC_NAME = /^(count|n|num|number|total|amount|value|max|min|done|used|remaining|limit|size|index|position|step|steps|seats|credits|cost|price|percent|pct|days|hours|minutes|seconds)$|(?:Count|Number|Total|Max|Min|Value)$/;
const DATE_NAME = /(?:^date$|Date$|^date[A-Z]|At$|^expires|^until$|^since$)/;
const PROXY_RE = /^(?:n|n[A-Z0-9]\w*|formatted\w*|\w+Formatted)$/;
const PR = { en: new Intl.PluralRules("en-US"), ar: new Intl.PluralRules("ar") };
export const ROUND_NUMS = [0, 1, 2, 3, 10, 11, 100, 1000];
const CAT_REP = { few: [3, 4, 5, 6, 7, 8, 9, 10], many: [11, 12, 13, 20, 99], other: [100, 101, 102, 1000] };
export const SAMPLE = { num: "3", date: "Dec 5, 2026", token: "zqsample", word: "Zq Sample", time: "3:45 PM", lit: "Learn more", wday: "Monday" };
// ★ (هـ2-ب2) قيم الوقت في الذهاب والإياب: الساعة، والوقت النسبي الماضي بعددٍ ومفردًا، وكلمةٌ مغلقة (كلٌّ بقيمته العربية من res.R)
export const TIME_SAMPLES = ["3:45 PM", "2 days ago", "1 hour ago", "just now"];
const TIME_NAME = /^(?:time|relativeTime)$/;
const norm = (s) => String(s ?? "").replace(/[ً-ٰـ‎‏؜‪-‮⁦-⁩]/g, "").replace(/\s+/g, " ").trim();

// ★ (هـ2-ب3، ٢٥ جمادى الآخرة ١٤٤٨هـ) lit: الخانات المُعلنة — Set أسماءٍ (‎{x:lit}‎) أو Map اسمٍ ← نوعها ("lit" أو "wday": اسم يومٍ بـres.W، الحقل wday
// في النهائي أو ‎--wday=<file>‎ بصيغة ‎--lit‎)
export function argKind(name, lit) {
  if (lit && lit.has(name)) return typeof lit.get === "function" ? lit.get(name) : "lit";
  if (TIME_NAME.test(name)) return "time";
  if (DATE_NAME.test(name)) return "date";
  if (NUMERIC_NAME.test(name)) return "num";
  if (USER_VALUE.test(name)) return "token";
  return "word";
}
function collect(ast) {
  const pl = new Map(), sel = new Map(), args = new Set();
  (function walk(ns) {
    for (const n of ns) {
      if (n.t === "plural") { const s = pl.get(n.name) || new Set(); for (const k in n.opts) { if (k[0] === "=") s.add(+k.slice(1)); walk(n.opts[k]); } pl.set(n.name, s); }
      else if (n.t === "select") { const s = sel.get(n.name) || new Set(); for (const k in n.opts) { s.add(k); walk(n.opts[k]); } sel.set(n.name, s); }
      else if (n.t === "tag") walk(n.kids);
      else if (n.t === "arg") args.add(n.name);
    }
  })(ast);
  return { pl, sel, args };
}
// العرض بالعلامات في حالٍ واحد. v: { جمع: عددٌ أو {cat}، "§اختيار": فرع }؛ tokens: صيغة كل متغيّرٍ نصّي (رمزٌ أو قيمة)
// يُرجع {s, tags: [أسماء الوسوم بترتيبها], codes: [نصّ كل شيفرة]}
export function renderMarked(ast, v, loc, alias, tokens) {
  let s = "", id = 0; const tags = [], codes = [];
  const numOf = (name) => v[name];
  const show = (val, name) => (typeof val === "number" ? String(val) : val && val.cat ? "{" + name + ":pl-" + val.cat + "}" : String(val));
  (function walk(ns, pnum, pname, inCode) {
    for (const n of ns) {
      if (n.t === "text") s += n.v;
      else if (n.t === "pound") s += show(pnum, pname);
      else if (n.t === "arg") {
        const pa = alias && Object.entries(alias).find(([p, sh]) => sh === n.name);
        if (pa && v[pa[0]] !== undefined) s += show(v[pa[0]], pa[0]);
        else if (pname && PROXY_RE.test(n.name)) s += show(pnum, pname);
        else if (v[n.name] !== undefined) s += show(v[n.name], n.name);
        else s += tokens(n.name);
      } else if (n.t === "tag") {
        const my = ++id; tags.push(n.name);
        if (CODE_TAG.test(n.name || "")) {
          s += "⟦" + my + "⟧"; const st = s.length;
          walk(n.kids, pnum, pname, true);
          const body = s.slice(st).replace(/\s+/g, " ").trim();   // نصُّ الذرّة مطبَّعًا كما يقرؤه extractBlock
          s = s.slice(0, st) + body; codes.push(body);
          s += "⟦/" + my + "⟧";
        } else if (!n.kids.length) s += "⟦" + my + "/⟧";
        else { s += "⟦" + my + "⟧"; walk(n.kids, pnum, pname, inCode); s += "⟦/" + my + "⟧"; }
      } else if (n.t === "select") { const key = v["§" + n.name]; walk(n.opts[key] || n.opts.other || Object.values(n.opts)[0] || [], pnum, pname, inCode); }
      else if (n.t === "plural") {
        const val = numOf(n.name), num = typeof val === "number" ? val : val && val.rep !== undefined ? val.rep : 3, k = num - (n.offset || 0);
        const br = n.opts["=" + num] || n.opts[PR[loc].select(k)] || n.opts.other || [];
        walk(br, typeof val === "number" ? k : val, n.name, inCode);
      }
    }
  })(ast, 3, null, false);
  return { s, tags, codes };
}
// مفتاح الصفحة: البياض مسافةٌ واحدة، ولا مسافة في أول الكتلة ولا آخرها (extractBlock)، والشيفرة بنصّها مطبَّعًا
export function pageKey(s) {
  return String(s).replace(/\s+/g, " ").replace(/^ /, "").replace(/ $/, "");
}
function codeNorm(s) { return String(s); }   // نصُّ الذرّة مطبَّعٌ في renderMarked
function slots(s) { return String(s).split(/⟦\/?\d+\/?⟧/); }
// أحوال رسالة: [{v, key, value, renders:[قيمٌ للذهاب والإياب]}]
export function statesOf(en, ar, alias, lit) {
  let ea, aa;
  try { ea = parseICU(en); aa = parseICU(ar); } catch { return { why: "icu-parse" }; }
  const c = collect(ea), pls = [...c.pl.keys()];
  if (pls.length > 2) return { why: "token: more than two plurals" };
  const sels = [...c.sel.entries()];
  const branches = sels.length ? sels.reduce((acc, [nm, ks]) => acc.flatMap((b) => [...ks].map((k) => ({ ...b, ["§" + nm]: k }))), [{}]) : [{}];
  const plVals = (name) => {
    const eq = [...(c.pl.get(name) || [])];
    const lits = [...new Set([0, 1, 2, ...eq])];
    const cats = ["few", "many", "other"].map((cat) => { const rep = CAT_REP[cat].find((x) => !eq.includes(x)); return { cat, rep }; });
    return lits.concat(cats);
  };
  let combos = [{}];
  for (const p of pls) combos = combos.flatMap((cb) => plVals(p).map((x) => ({ ...cb, [p]: x })));
  const tokens = (name) => "{" + name + ":" + argKind(name, lit) + "}";
  const out = [];
  for (const b of branches) for (const cb of combos) {
    const v = { ...b, ...cb };
    const E = renderMarked(ea, v, "en", alias, tokens), A = renderMarked(aa, v, "ar", alias, tokens);
    if (E.tags.length !== A.tags.length || E.tags.some((t, i) => t !== A.tags[i])) return { why: "tag-structure" };
    const key = codeNorm(pageKey(E.s)), value = codeNorm(String(A.s).replace(/\s+/g, " ").trim());
    if (JSON.stringify(E.codes) !== JSON.stringify(A.codes)) return { why: "code-body" };
    const ks = slots(key), vs = slots(value);
    if (ks.length !== vs.length) return { why: "tag-structure" };
    for (let i = 0; i < ks.length; i++) if (ks[i] === "" && vs[i] !== "") return { why: "nodeless-slot" };
    const why = SH.taggedCheck(key, value);
    if (why) return { why: "token: " + why };
    out.push({ v, key, value });
  }
  // قيم الذهاب والإياب: الأعداد المعتادة وكل ‎=N‎ لكل فرع
  const renders = [];
  const nums = pls.length ? [...new Set([...ROUND_NUMS, ...pls.flatMap((p) => [...(c.pl.get(p) || [])])])] : [null];
  for (const b of branches) for (const n of nums) { const v = { ...b }; for (const p of pls) v[p] = n; renders.push(v); }
  // ★ (هـ2-أ، ٢٥ جمادى الآخرة ١٤٤٨هـ — ت20-11-هـ §٩) قاعدة الأكثر لكل مفتاح: العرض الحيّ بعددٍ n هو حالُ قسمه (العدد نفسه إن كان من الأعداد الثابتة،
  // وإلا قسمه العربي)، ووزن كل (مفتاح، قيمة) عددُ عروضه الحية. ومفتاحٌ له في الأحوال قيمتان أو أكثر في فرعٍ واحد يأخذ قيمةَ الأكثر وزنًا
  const toState = (b, n) => {
    const v = { ...b };
    for (const p of pls) {
      const vals = plVals(p);
      v[p] = vals.includes(n) ? n : vals.find((x) => typeof x === "object" && x.cat === PR.ar.select(n)) || vals.find((x) => typeof x === "object" && x.cat === "other");
    }
    return v;
  };
  const branchOf = (v) => Object.fromEntries(Object.entries(v).filter(([k]) => k[0] === "§"));
  const stateKeyOf = (v) => pageKey(renderMarked(ea, toState(branchOf(v), pls.length ? v[pls[0]] : null), "en", alias, tokens).s);
  const majority = {};
  if (pls.length) {
    const byKey = new Map();
    for (const s of out) { const g = byKey.get(s.key) || []; g.push(s); byKey.set(s.key, g); }
    const weight = new Map();
    for (const r of renders) {
      const sv = toState(branchOf(r), r[pls[0]]);
      const k = pageKey(renderMarked(ea, sv, "en", alias, tokens).s), val = String(renderMarked(aa, sv, "ar", alias, tokens).s).replace(/\s+/g, " ").trim();
      const w = weight.get(k) || new Map(); w.set(val, (w.get(val) || 0) + 1); weight.set(k, w);
    }
    for (const [k, g] of byKey) {
      const vals = [...new Set(g.map((x) => x.value))];
      if (vals.length < 2) continue;
      const br = new Set(g.map((x) => JSON.stringify(branchOf(x.v))));
      if (br.size > 1) continue;                       // فروع اختيارٍ مختلفة: خارج القاعدة (يبقى كما كان، ويحكم الذهاب والإياب)
      const w = weight.get(k) || new Map();
      const ranked = vals.map((x) => [x, w.get(x) || 0]).sort((a, b) => b[1] - a[1]);
      if (!ranked[0][1] || ranked[0][1] === ranked[1][1]) return { why: "majority-tie" };
      const maj = ranked[0][0];
      majority[k] = { value: maj, v: g.find((x) => x.value === maj).v, weight: ranked[0][1], of: ranked.reduce((a, x) => a + x[1], 0) };
      for (const x of g) x.value = maj;
    }
  }
  return { states: out, renders, ea, aa, majority, stateKeyOf, lit, time: [...c.args].some((a) => argKind(a, lit) === "time") };
}
// الذهاب والإياب لرسالة: المفتاح كما يبنيه المحرّك بالقيم الحقيقية ← الجدول ← الموصول = الرسمي الموصول
export function roundTrip(st, C, res, alias, notes) {
  const fails = [];
  const dateAr = (x) => x.replace(/Dec 5, 2026/g, "5 ديسمبر 2026");
  // ★ (هـ2-ب2) الإنجليزي بالقيمة النموذجية، والرسمي بقيمتها العربية كما يكتبها المحرّك: ‎{x:time}‎ بـres.R عند كل قيمةٍ من TIME_SAMPLES، و‎{x:lit}‎ بـres.T
  for (const ts of st.time ? TIME_SAMPLES : [SAMPLE.time]) {
  const vals = (name) => { const k = argKind(name, st.lit); return k === "time" ? ts : SAMPLE[k]; };
  const valsAr = (name) => {
    const k = argKind(name, st.lit), f = k === "time" ? res && res.R : k === "lit" ? res && res.T : k === "wday" ? res && res.W : null;
    if (!f) return SAMPLE[k];
    const x = f(k === "time" ? ts : SAMPLE[k]); // (هـ2-ب3) wday: اسم اليوم النموذجي بقيمته العربية من الجدول المغلق
    return typeof x === "string" ? x : "\u0000no-entry";
  };
  for (const v of st.renders) {
    const E = renderMarked(st.ea, v, "en", alias, vals), A = renderMarked(st.aa, v, "ar", alias, valsAr);
    const key = codeNorm(pageKey(E.s));
    const got = SH.taggedFind(C, key, res);
    // التاريخ: الصفحة إنجليزية فيكتب المحرّك اليوم والشهر العربي والسنة؛ والرسمي بالقيمة نفسها كذلك
    const off = dateAr(SH.taggedJoin(A.s));
    if (got === null) { fails.push({ v, why: "no-hit", key }); continue; }
    if (norm(SH.taggedJoin(got)) === norm(off)) continue;
    // ★ (هـ2-أ) قاعدة الأكثر: العرض الأقلّ لمفتاحٍ لا يظهر عدده يوافق إن أعطى صيغةَ الأكثر بالقيم نفسها
    const mk = st.majority && st.stateKeyOf ? st.stateKeyOf(v) : null, mj = mk && st.majority[mk];
    if (mj) {
      const offM = dateAr(SH.taggedJoin(renderMarked(st.aa, mj.v, "ar", alias, valsAr).s));
      if (norm(SH.taggedJoin(got)) === norm(offM)) { if (notes) notes.push({ v, form: "majority", weight: mj.weight + "/" + mj.of }); continue; }
    }
    fails.push({ v, why: "differs", got: SH.taggedJoin(got), off });
  }
  }
  return fails;
}

// ★ (هـ2-أ، ٢٥ جمادى الآخرة ١٤٤٨هـ — ت20-11-هـ §٩) الانسكاب يعرف مداخل الضحايا الثابتة. x: {f, st}؛ Call: الفهرس بالقائم والمرشّحين كلهم؛
// ownOf(c): فهرس القائم ومدخلات الضحية c نفسها إن كانت مرشّحةً (لا مدخلات المرشّحين الآخرين: مرشّحان بإطارٍ واحد كانا يحمي كلٌّ منهما الآخرَ عند
// ضحيةٍ لا مدخل لها، فيمرّان ويسكبان فيها — إصلاح المراجع المستقل في هـ2-أ). الضحية رسالةٌ أخرى في الكتالوج بإنجليزيٍّ آخر يطابق مفتاحَها مدخلٌ من x وحده؛ وهي محمية إن
// أعطاها الفهرس النصَّ نفسه بـx وبدونه (مدخلها الثابت يُسأل قبل ذوات الرموز، أو مدخلٌ أخصّ يسبق بترتيب المفاتيح، أو قيمةٌ واحدة)، وإلا فانسكابٌ حقيقي:
// لا مدخل لها (تأخذ المقاطع اليوم فيكتب x فيها عربيَّه) أو يتغيّر نصّها ⇒ {spill: معرّف الضحية أو null، shielded: [المحمية]}
export function cascadeOf(x, corpus, Call, ownOf, res) {
  const { f, st } = x;
  const Ci = SH.taggedCompile(SH.taggedIndex(Object.fromEntries(st.states.map((s) => [s.key, s.value]))));
  const shielded = [];
  for (const c of corpus) {
    if (c.id === f.id || c.en === f.en) continue;
    if (SH.taggedFind(Ci, c.key, res) === null) continue;
    const before = SH.taggedFind(ownOf(c), c.key, res), after = SH.taggedFind(Call, c.key, res);
    if (before === null || after === null || norm(SH.taggedJoin(after)) !== norm(SH.taggedJoin(before))) return { spill: c.id, shielded };
    shielded.push(c.id);
  }
  return { spill: null, shielded };
}
// ★ (هـ5-هـ، البند 4 (أ) من هـ5-ب) أحوال الرسالة الشقيقة في فحص الانسكاب وحارس الخانة العامة، كأحوال الذهاب والإياب (statesOf: renders): كل فرعٍ
// لكل اختيار، وكل عددٍ من ROUND_NUMS ومن ‎=N‎ لكل جمع (الجموع كلها بالعدد نفسه، كما يعرضها الذهاب والإياب)؛ ورسالةٌ بلا جمعٍ ولا اختيار حالٌ واحد
export function siblingStates(ast) {
  const c = collect(ast), pls = [...c.pl.keys()];
  const branches = [...c.sel.entries()].reduce((acc, [nm, ks]) => acc.flatMap((b) => [...ks].map((k) => ({ ...b, ["§" + nm]: k }))), [{}]);
  const nums = pls.length ? [...new Set([...ROUND_NUMS, ...pls.flatMap((p) => [...(c.pl.get(p) || [])])])] : [null];
  const out = [];
  for (const b of branches) for (const n of nums) { const v = { ...b }; for (const p of pls) v[p] = n; out.push(v); }
  return out;
}
// ★ (هـ2-أ) حارس الخانة العامة: لكل حالٍ ذي رموز، كل خانة ‎{x:word}‎ غير مُعلنة (keep: إنجليزيٌّ يبقى أو شيفرة) تُطابَق على مفاتيح الكتالوج كلها
// (محميةً أو لا: الإصابة دليلٌ على أن الخانة تأخذ نصَّ الموقع)، وما تلتقطه بعد حذف القيم النموذجية لمتغيّرات الضحية إن بقي فيه حرفٌ لاتيني ليس في
// رسميّها ⇒ {slot, id} (تسرّبٌ: نصٌّ إنجليزيٌّ داخل العربية حيث الرسمي عربي)، وإلا null. والرموز الأخرى مضيَّقة (num وdate وpl-*) أو قيمةُ مستخدم (token)
const SAMPLE_ORDER = [SAMPLE.date, SAMPLE.word, SAMPLE.token, SAMPLE.num, SAMPLE.time];
export function slotLeak(f, st, corpus, keep) {
  for (const s of st.states) {
    const idx = SH.taggedCompile(SH.taggedIndex({ [s.key]: s.value }));
    const e = idx && idx.typed[0];
    if (!e) continue;
    const gen = e.toks.map(([nm, kind], j) => (kind === "word" && !(keep && keep.has(nm)) ? j : -1)).filter((j) => j >= 0);
    if (!gen.length) continue;
    for (const c of corpus) {
      if (c.id === f.id || c.en === f.en) continue;
      const m = e.re.exec(c.key);
      if (!m) continue;
      for (const j of gen) {
        let raw = String(m[j + 1]);
        for (const x of c.samples || SAMPLE_ORDER) raw = raw.split(x).join(" ");
        for (const run of raw.match(/[A-Za-z][\w'’.-]*(?:\s+[\w'’.-]+)*/g) || []) if (!c.ar || !c.ar.includes(run.trim())) return { slot: e.toks[j][0], id: c.id };
      }
    }
  }
  return null;
}

async function main() {
  const finalsF = opt("finals");
  if (!finalsF) { console.error("usage: merge-tagged.mjs --finals=<file.json> [--dict=<ar.json>] [--out=<dir>] [--write] [--alias=<alias.json>] [--catalog=<en-US.json>] [--catalog-ar=<ar.json>] [--keep-en=<keep.json>] [--lit=<file>] [--wday=<file>] [--names=<file>]"); process.exit(2); }
  const dictF = opt("dict") || path.join(DICTS, "ar.json");
  const outDir = opt("out");
  const dict = JSON.parse(fs.readFileSync(dictF, "utf8"));
  const finals = JSON.parse(fs.readFileSync(finalsF, "utf8"));
  const ALIAS = opt("alias") ? JSON.parse(fs.readFileSync(opt("alias"), "utf8")) : {};
  const KEEP = opt("keep-en") ? JSON.parse(fs.readFileSync(opt("keep-en"), "utf8")) : {};
  const LIT = opt("lit") ? JSON.parse(fs.readFileSync(opt("lit"), "utf8")) : {};
  const WDAY = opt("wday") ? JSON.parse(fs.readFileSync(opt("wday"), "utf8")) : {};
  const NAMES = opt("names") ? JSON.parse(fs.readFileSync(opt("names"), "utf8")) : {};
  // ★ (هـ5-هـ، البند 4 (ب) من هـ5-ب) namesOf: خاناتٌ تحمل اسم شخصٍ أو مجموعة (قيمةُ مستخدمٍ قد تكون كلماتٍ عدّة: «Design Team»)، يُعلنها النهائي
  // في الحقل names أو ‎--names=<file>‎ بصيغة ‎--lit‎. نوعها يُختار بما تحمله لا باسمها: ‎{x:word}‎ (حتى أربعة رموز، شكل المحرّك القائم) بدل ‎{x:token}‎
  // الذي لا يأخذ إلا رمزًا واحدًا فيترك الرسالة إنجليزيةً كلها مع اسمٍ من كلمتين؛ وهي قيمة مستخدمٍ تُنسخ كما هي، فلا يفحصها حارس الخانة العامة
  // (كالمُعلنة بـkeep)، ويبقى عليها فحص الانسكاب والذهاب والإياب كما هما
  const namesOf = (f) => {
    const k = NAMES[f.id], a = Array.isArray(k) ? k : k && Array.isArray(k.names) ? k.names : [];
    return [...a, ...(Array.isArray(f.names) ? f.names : [])];
  };
  const litOf = (f) => {
    const k = LIT[f.id], a = Array.isArray(k) ? k : k && Array.isArray(k.lit) ? k.lit : [];
    const w = WDAY[f.id], b = Array.isArray(w) ? w : w && Array.isArray(w.wday) ? w.wday : [];
    const lits = [...a, ...(Array.isArray(f.lit) ? f.lit : [])], days = [...b, ...(Array.isArray(f.wday) ? f.wday : [])], names = namesOf(f);
    // ★ (هـ2-ب3) بلا اسم يومٍ ولا اسمٍ مُعلن يبقى Set كما كان؛ ومعهما Map بنوع كل خانة (اسمٌ في اثنين يُرفض في taggedCheck بالتكرار لا هنا)
    if (!days.length && !names.length) return new Set(lits);
    return new Map([...lits.map((n) => [n, "lit"]), ...names.map((n) => [n, "word"]), ...days.map((n) => [n, "wday"])]);
  };
  const keepOf = (f) => {
    const k = KEEP[f.id], a = Array.isArray(k) ? k : k && Array.isArray(k.keep) ? k.keep : [];
    return new Set([...a, ...(Array.isArray(f.keep) ? f.keep : []), ...namesOf(f)]);
  };
  const existing = dict.tagged || {};
  const res = SH.toolRes(dict.strings || {}, dict.patMaps, dict.plurals);
  const report = { finals: finals.length, accepted: [], refused: [], entries: 0, conflicts: [] };
  const add = {}, owner = {};
  const cand = [];
  for (const f of finals) {
    const st = statesOf(f.en, f.ar, ALIAS[f.id], litOf(f));
    if (st.why) { report.refused.push({ id: f.id, why: st.why }); continue; }
    let bad = null;
    for (const s of st.states) {
      if (Object.prototype.hasOwnProperty.call(existing, s.key) && existing[s.key] !== s.value) { bad = "conflict: existing entry"; break; }
      if (Object.prototype.hasOwnProperty.call(add, s.key) && add[s.key] !== s.value) { bad = "conflict: " + owner[s.key]; break; }
    }
    if (bad) { report.refused.push({ id: f.id, why: bad }); continue; }
    for (const s of st.states) { add[s.key] = s.value; owner[s.key] = owner[s.key] || f.id; }
    cand.push({ f, st });
  }
  // الانسكاب: كل رسالةٍ موسومة في الفهرس تُعرض مفتاحًا بالقيم النموذجية، ومدخلات المرشّح وحده تُسأل عنه أولًا
  // ★ (هـ2-أ، ٢٥ جمادى الآخرة ١٤٤٨هـ) ثم يُفرَّق الانسكاب الحقيقي من الضحية المحمية بمدخلها الثابت (cascadeOf)، ويُفحص حارس الخانة العامة (slotLeak)،
  // ويُعاد الانسكاب والذهاب والإياب على المقبول حتى يستقرّ: رسالةٌ تُرفض قد تكون هي حامية ضحيةٍ لغيرها
  let corpus = null;
  if (opt("catalog")) {
    const cat = JSON.parse(fs.readFileSync(opt("catalog"), "utf8"));
    const arF = opt("catalog-ar") || path.join(path.dirname(opt("catalog")), "ar.json");
    const catAr = fs.existsSync(arF) ? JSON.parse(fs.readFileSync(arF, "utf8")) : {};
    corpus = [];
    // ★ (هـ2-أ) كل رسالةٍ تُعرض مرّتين: بالقيم النموذجية، وبكلمةٍ واحدة في خانات word (قيمة الصفحة الحقيقية قد تكون كلمةً واحدة، فيلتقطها
    // رمزٌ لا تلتقط الكلمتين)، والمفتاح المكرّر يُعرض مرّة
    // ★ (هـ5-هـ، البند 4 (أ) من هـ5-ب) وكل حالٍ من أحوالها كما يعرضها ذهابها وإيابها (siblingStates): كل فرع اختيار، ولكل جمعٍ الأعدادُ ROUND_NUMS
    // وكل ‎=N‎ — كانت تُعرض بلا عدد (فرع other و«#» بلا قيمة)، فرسالةٌ شقيقة تلتقطها خانةُ المرشّح في حال المفرد (أو ‎=N‎) وحده لا يراها الفحص
    for (const [id, en] of Object.entries(cat)) {
      if (typeof en !== "string" || !/<[A-Za-z]/.test(en)) continue;
      let ea; try { ea = parseICU(en); } catch { continue; }   // ما لا يُحلَّل لا يُعرض
      let aa = null; try { if (typeof catAr[id] === "string") aa = parseICU(catAr[id]); } catch { aa = null; /* رسميٌّ لا يُحلَّل: كأنه غائب */ }
      const seen = new Set();
      for (const v of siblingStates(ea)) for (const smp of [SAMPLE, { ...SAMPLE, word: "Zq" }]) {
        const sv = (nm) => smp[argKind(nm)];
        try {
          const key = pageKey(renderMarked(ea, v, "en", null, sv).s);
          if (seen.has(key)) continue;
          seen.add(key);
          let ar = null;
          try { if (aa) ar = SH.taggedJoin(renderMarked(aa, v, "ar", null, sv).s); } catch { ar = null; }
          corpus.push({ id, en, key, ar, samples: [smp.date, smp.word, smp.token, smp.num, smp.time] });
        } catch { /* ما لا يُعرض لا يُعدّ */ }
      }
    }
    report.corpus = corpus.length;
    report.shielded = [];
    // حارس الخانة العامة: خاصيةٌ للمرشّح وحده (لا تتغيّر بغيره)، فتُفحص مرّةً واحدة
    for (let i = cand.length - 1; i >= 0; i--) {
      const { f, st } = cand[i];
      const leak = slotLeak(f, st, corpus, keepOf(f));
      if (leak) { report.refused.push({ id: f.id, why: "generic-slot: {" + leak.slot + "} ← " + leak.id }); cand.splice(i, 1); }
    }
  }
  const tableOf = (list, skip) => {
    const t = { ...existing };
    for (const x of list) if (x !== skip) for (const s of x.st.states) t[s.key] = s.value;
    return t;
  };
  let final = {};
  for (let round = 0; ; round++) {
    let changed = false;
    if (corpus) {
      const Call = SH.taggedCompile(SH.taggedIndex(tableOf(cand, null)));
      // ما «قبل» للضحية: القائم ومدخلاتها هي وحدها إن كانت مرشّحة (لا مدخلات مرشّحٍ آخر يطابقها بالإطار نفسه)
      const own = new Map();
      const ownOf = (c) => {
        if (!own.has(c.id)) own.set(c.id, SH.taggedCompile(SH.taggedIndex(tableOf(cand.filter((y) => y.f.id === c.id || y.f.en === c.en), null))));
        return own.get(c.id);
      };
      for (let i = cand.length - 1; i >= 0; i--) {
        const r = cascadeOf(cand[i], corpus, Call, ownOf, res);
        if (r.spill) { report.refused.push({ id: cand[i].f.id, why: "cascade: " + r.spill }); cand.splice(i, 1); changed = true; }
        else if (round === 0) for (const v of r.shielded) report.shielded.push({ id: cand[i].f.id, victim: v });
      }
      if (changed) continue;                  // الفهرس تغيّر: يُعاد الانسكاب على الباقي
    }
    // الفهرس بعد الدمج، ثم الذهاب والإياب لكل رسالةٍ مقبولة
    const C = SH.taggedCompile(SH.taggedIndex(tableOf(cand, null)));
    final = {};
    report.accepted = [];
    for (let i = cand.length - 1; i >= 0; i--) {
      const { f, st } = cand[i];
      const notes = [];
      const fails = roundTrip(st, C, res, ALIAS[f.id], notes);
      if (fails.length) { report.refused.push({ id: f.id, why: "round-trip", fails: fails.slice(0, 3) }); cand.splice(i, 1); changed = true; continue; }
      for (const s of st.states) final[s.key] = s.value;
      report.accepted.unshift({ id: f.id, entries: st.states.length, renders: st.renders.length, ...(notes.length ? { majority: notes.length } : {}) });
    }
    if (!changed) break;
  }
  // الذهاب والإياب مرّةً ثانية بالمقبول وحده (رسالةٌ مرفوضة لا تبقى مدخلاتها في الفهرس)
  const C2 = SH.taggedCompile(SH.taggedIndex({ ...existing, ...final }));
  let rtFail = 0;
  for (const { f, st } of cand) if (report.accepted.some((a) => a.id === f.id) && roundTrip(st, C2, res, ALIAS[f.id]).length) rtFail++;
  report.entries = Object.keys(final).length;
  report.roundTripFail = rtFail;
  console.log(`merge-tagged: ${finals.length} رسالة — مقبول ${report.accepted.length} (${report.entries} مدخلًا)، ومرفوض ${report.refused.length}؛ ذهابٌ وإيابٌ يخفق ${rtFail}`);
  const byWhy = {};
  for (const r of report.refused) { const k = r.why.split(":")[0]; byWhy[k] = (byWhy[k] || 0) + 1; }
  if (report.refused.length) console.log("  المرفوض بسببه: " + JSON.stringify(byWhy));
  if (outDir) { fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify({ ...report, added: final }, null, 1)); }
  if (WRITE && !rtFail) {
    const keys = Object.keys(final);
    if (keys.length) {
      dict.tagged = Object.fromEntries(Object.entries({ ...existing, ...final }).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
      fs.writeFileSync(dictF, JSON.stringify(dict, null, 2) + "\n", "utf8");
      console.log(`  كُتب ${keys.length} مدخلًا في ${path.basename(dictF)} (الجدول tagged: ${Object.keys(dict.tagged).length})`);
    }
  }
  process.exit(rtFail ? 1 : 0);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
