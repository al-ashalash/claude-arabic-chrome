// lh-guard.mjs — حارس انجراف أزواج ارتفاع السطر في متون المقالات (م3-3، ٢٥ جمادى الآخرة ١٤٤٨هـ؛ ما ورثته من M3-2 البند 2).
//
// لماذا: ضابط «ارتفاع السطر» في المقالات يضرب أساسًا هو ارتفاع الكتلة كما يكتبه الموقع (أزواج lhBase في READ_ART من engine.js: [محدِّد، أساس]).
// والأساس عددٌ مقيس من الموقع (1.53 و1.54 و1.65) أو متغيّرٌ من متغيّراته (text-sm وtext-xs). فإن غيّر الموقع قيمته صار 100٪ غير قيمة الموقع،
// ونزلت 105٪ عنها إن رفعها. فيقرأ الحارس لقطات أوراق المواقع (web/code/sitecss-legal وsitecss-docs وsitecss-code وsitecss-academy) ويحسم فيها
// ارتفاع السطر الذي يكتبه الموقع لكل زوج (القاعدة التي يقرّرها SPEC أدناه)، ويحسم أساس الزوج نفسه بمتغيّرات اللقطة نفسها (فأوراقنا تعمل في
// صفحة الموقع)، ويخرج 1 إن اختلفا، أو غابت قاعدة الموقع، أو جاء زوجٌ في المحرّك بلا حارس، أو حارسٌ بلا زوج.
// والحسم: «N%» ← N/100، والعدد بلا وحدة كما هو، و«calc(a / b)» ← a/b، و«Nrem» على قاعدةٍ حجمُ خطها «Mrem» ← N/M وإلا طولٌ بـrem يقارَن بطول،
// و«var(--x, fb)» بقيمة --x في اللقطة وإلا fb؛ و«--tw-leading» غائبٌ دائمًا (يكتبه صنف leading-* وحده، ولا تحمله الكتل التي يقصدها الزوج). ولا شبكة ولا كتابة.
//
//   node web/code/toolchain/lh-guard.mjs                 # المستودع الذي فيه الأداة
//   node web/code/toolchain/lh-guard.mjs --snaps=<مجلدٌ فيه sitecss-*> --engine=<engine.js>
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..", "..");

// النطاق ⇒ لقطته
export const SNAP = { legal: "sitecss-legal", docs: "sitecss-docs", code: "sitecss-code", academy: "sitecss-academy" };
// لكل زوجٍ قاعدةُ الموقع التي يحلّ محلّها أساسُه: محدِّدٌ في اللقطة (تعبيرٌ نمطي على المحدِّد بعد تقليم المسافات) يكتب line-height.
// وكل قاعدةٍ تطابق يجب أن تحسم إلى أساس الزوج، ولا بد من واحدةٍ على الأقل
export const SPEC = {
  legal: {
    ".post-text, .post-text > li": /^\.[\w-]+_body \.post-text$/,
    "[class*='caption-1']": /^\.[\w-]+_text-caption-1$/,
  },
  docs: { ".text-sm": /^\.text-sm$/, ".text-xs": /^\.text-xs$/ },
  academy: { ".text-sm": /^\.text-sm$/, ".text-xs": /^\.text-xs$/ },
  code: { "p.prose": /^#content-container p$/, ".text-sm": /^\.text-sm$/, ".text-xs": /^\.text-xs$/ },
};

// أزواج المحرّك كما هي: READ_TW وREAD_ART من engine.js في سياقٍ معزول
export function enginePairs(src) {
  const a = src.indexOf("var READ_TW = "), b = src.indexOf("function readArtSkip");
  if (a < 0 || b < 0 || b < a) throw new Error("لم أجد READ_TW وREAD_ART في engine.js");
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(src.slice(a, b) + "\n;this.__art = READ_ART;", ctx);
  const out = {};
  for (const [d, v] of Object.entries(ctx.__art)) if (v && Array.isArray(v.lh) && v.lh.length) out[d] = v.lh.map((x) => [String(x[0]), String(x[1])]);
  return out;
}

// القواعد المسطّحة من أوراق اللقطة: [{sel, decls}] (‎@media‎ وما أشبه: القواعد الداخلية وحدها)، ومتغيّراتها --x
function parseSnap(dir) {
  const rules = [], vars = new Map();
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".css")).sort()) {
    const css = fs.readFileSync(path.join(dir, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const decls = {};
      for (const d of m[2].split(";")) {
        const i = d.indexOf(":");
        if (i < 0) continue;
        const k = d.slice(0, i).trim(), v = d.slice(i + 1).trim().replace(/\s*!important$/, "");
        if (!k) continue;
        decls[k] = v;
        if (k.startsWith("--")) { if (!vars.has(k)) vars.set(k, new Set()); vars.get(k).add(v); }
      }
      const sels = m[1].split(",").map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean);
      rules.push({ sels, decls, file: f });
    }
  }
  return { rules, vars };
}

// الحسم إلى {k, n}: k «r» نسبةٌ من حجم خط الكتلة، و«rem» طولٌ بوحدة rem حين لا يُعرف حجم خط القاعدة بـrem (فيُقارَن طولًا بطول)؛
// أو null حين لا يُحسم (متغيّرٌ غائب، أو قيمٌ متعدّدة للمتغيّر في اللقطة، أو صيغةٌ أخرى)
export function resolveLh(v, vars, fontSize, depth = 0) {
  if (v == null || depth > 8) return null;
  const s = String(v).trim();
  const vm1 = s.match(/^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+))?\)$/);
  if (vm1) {
    const name = vm1[1], fb = vm1[2];
    if (name !== "--tw-leading" && vars.has(name)) {
      const set = vars.get(name);
      if (set.size !== 1) return null;
      return resolveLh([...set][0], vars, fontSize, depth + 1);
    }
    return fb == null ? null : resolveLh(fb, vars, fontSize, depth + 1);
  }
  let m;
  if ((m = s.match(/^calc\(\s*([\d.]+)\s*\/\s*([\d.]+)\s*\)$/))) return { k: "r", n: +m[1] / +m[2] };
  if ((m = s.match(/^([\d.]+)%$/))) return { k: "r", n: +m[1] / 100 };
  if (/^[\d.]+$/.test(s)) return { k: "r", n: +s };
  if ((m = s.match(/^([\d.]+)rem$/))) {
    const fm = String(fontSize || "").trim().match(/^([\d.]+)rem$/);
    return fm ? { k: "r", n: +m[1] / +fm[1] } : { k: "rem", n: +m[1] };
  }
  return null;
}
const near = (a, b) => !!a && !!b && a.k === b.k && Math.abs(a.n - b.n) < 1e-4;
const fmt = (x) => (!x ? "لا يُحسم" : String(Math.round(x.n * 10000) / 10000) + (x.k === "rem" ? "rem" : ""));

// الفحص كله: {rows: [{d, pair, base, site:[...], ok, why}], fails: [...]}
export function lhGuard({ snaps = path.join(ROOT, "web", "code"), engineSrc = fs.readFileSync(path.join(ROOT, "web", "user", "extension", "engine.js"), "utf8") } = {}) {
  const pairs = enginePairs(engineSrc), rows = [];
  for (const d of new Set([...Object.keys(pairs), ...Object.keys(SPEC)])) {
    const P = pairs[d] || [], S = SPEC[d] || {};
    for (const k of Object.keys(S)) if (!P.some((p) => p[0] === k)) rows.push({ d, pair: k, ok: false, why: "حارسٌ بلا زوجٍ في المحرّك (غيّر المحرّك أزواجه: حدّث SPEC)" });
    if (!P.length) continue;
    const dir = path.join(snaps, SNAP[d] || "-");
    if (!SNAP[d] || !fs.existsSync(dir)) { for (const [k] of P) rows.push({ d, pair: k, ok: false, why: "لا لقطة أوراقٍ للنطاق" }); continue; }
    const snap = parseSnap(dir);
    for (const [k, base] of P) {
      const re = S[k];
      if (!re) { rows.push({ d, pair: k, base, ok: false, why: "زوجٌ بلا حارس (أضفه إلى SPEC بقاعدة الموقع التي يحلّ محلّها)" }); continue; }
      const ours = resolveLh(base, snap.vars, null);
      const site = [];
      for (const r of snap.rules) if (r.decls["line-height"] != null && r.sels.some((s) => re.test(s)))
        site.push({ sel: r.sels.find((s) => re.test(s)), v: r.decls["line-height"], n: resolveLh(r.decls["line-height"], snap.vars, r.decls["font-size"]), file: r.file });
      const bad = site.filter((x) => !near(x.n, ours));
      const ok = ours != null && site.length > 0 && !bad.length;
      rows.push({ d, pair: k, base, ours, site, ok,
        why: ok ? "" : ours == null ? `أساس الزوج «${base}» لا يُحسم بمتغيّرات اللقطة (متغيّرٌ غائب): القاعدة تبطل فيرث الكتلة ارتفاع أبيها`
          : !site.length ? "قاعدة الموقع غائبة من اللقطة (غيّر الموقع بنيته؟)"
          : `الموقع يكتب ${bad.map((x) => `«${x.v}» (${fmt(x.n)}) في ${x.sel}`).join("، ")} والزوج يفترض ${fmt(ours)}` });
    }
  }
  return { rows, fails: rows.filter((r) => !r.ok) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const opt = (n) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : ""; };
  const args = {};
  if (opt("snaps")) args.snaps = path.resolve(opt("snaps"));
  if (opt("engine")) args.engineSrc = fs.readFileSync(path.resolve(opt("engine")), "utf8");
  const { rows, fails } = lhGuard(args);
  for (const r of rows) console.log(`${r.ok ? "✓" : "✗"} ${r.d} ${r.pair}${r.base ? " ← " + r.base : ""}${r.ok ? ` = ${fmt(r.ours)} في ${r.site.length} قاعدة` : " — " + r.why}`);
  console.log(fails.length ? `✗ حارس أزواج ارتفاع السطر: ${fails.length} من ${rows.length}` : `✓ حارس أزواج ارتفاع السطر: ${rows.length} من ${rows.length}`);
  process.exit(fails.length ? 1 : 0);
}
