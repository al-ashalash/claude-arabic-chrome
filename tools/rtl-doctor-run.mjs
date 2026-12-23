// rtl-doctor-run.mjs — «فحص الاتجاه» بالإضافة الحقيقية على صفحات المواقع العامة، في السحابة (هـ5-ط، ٢٩ جمادى الآخرة ١٤٤٨هـ — القرار 212).
//
// لماذا: «فحص الاتجاه» (طبيب الاتجاه في engine.js) يجري في تبويب الموقع بضغطةٍ من صفحة الإعدادات، فلا يُقاس به موقعٌ إلا بيد المالك.
// هذه الأداة تقوده كما تقوده صفحة الإعدادات: كرومٌ بلا واجهة بملفٍّ مؤقتٍ جديد (لا اعتماد ولا تسجيل دخول)، والإضافة محمَّلةٌ من مجلدها
// (Extensions.loadUnpacked، كما يحمّلها rtl-audit)، وصفحة الإعدادات نفسها مفتوحة، ولكل صفحةٍ من العيّنة: تُفتح وتُنتظر ورقتها الحيّة، ثم يُكتب
// طلب الفحص (cml_rtldoc_request بنطاقه، في مساحة session كما تكتبه الإعدادات) ويُنتظر نتيجته في مفتاح نطاقه (cml_rtldoc_result.<النطاق>).
// العيّنة صفحات rtl-audit نفسها (DEFAULT_PAGES في rtl-audit.mjs، تُقرأ من نصّه: صفحةٌ بلا خطوات تفاعلية، والنطاقات المشحونة وحدها — القادم
// خاملٌ في الحزمة فلا فحص فيه)، أو ملفٌ بـ‎--pages=<JSON>‎.
// المخرج في ‎--out=<مجلد>‎ (إلزامي): ‎pages/<النطاق>-<الوسم>.json‎ لكل صفحة، و‎rtl-doctor-<النطاق>.json‎ و‎rtl-doctor-all.json‎ بشكل ملف المالك
// (‎_app، _kind "rtl-doctor"، domains‎)، ولكل موقعٍ اتحادُ ما لم يُغطَّ في صفحاته بلا تكرار (sel|prop|value)، و‎summary.json‎ بالأعداد وحدها.
// وفي النتائج محدِّداتُ الموقع وقيمُه (CSS الموقع): مكانها مستودع البيانات وحده، لا مستودع التطوير ولا تقرير.
//
//   CI=true node web/code/toolchain/rtl-doctor-run.mjs --out=<مجلد> [--domains=support,docs] [--only=<تعبير>] [--chrome=<مسار>]
//          [--ext=<مجلد الإضافة>] [--pages=<ملف JSON>] [--wait=<ثوانٍ لكل فحص، 60>] [--live-wait=<ثوانٍ للورقة الحيّة، 25>] [--plan] [--verbose]
//          [--snapshot]: المواقع ذات الورقة الحيّة بنسخةٍ مؤقتة من الإضافة (في مجلد النظام المؤقت، تُحذف عند الخروج) صفُّها فيها ‎live: false‎، فيقارن الفحص
//          ببصمات لقطتها المشحونة (الأساس snapshot): ما لم يُغطَّ هو انجراف اللقطة عن الموقع اليوم. والحال الملتزمة لا تتغيّر
// ‎--plan‎: يطبع العيّنة JSON ويخرج بلا كروم ولا شبكة. وكل رايةٍ مجهولة تُرفض بالخروج 2 قبل أي شيء (كـrtl-audit وrun-tests-cdp).
// لا يرسل شيئًا إلى أي جهة إلا طلبات الصفحات العامة نفسها وما تطلبه الإضافة منها (أوراقها العامة بلا اعتماد).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const KNOWN_OPTS = ["out", "domains", "only", "chrome", "ext", "pages", "wait", "live-wait"];
export const KNOWN_FLAGS = ["plan", "verbose", "snapshot"];

// الرايات: {ok, err, opt, flag} — رايةٌ مجهولة، أو ذات قيمةٍ بلا قيمة، أو وسيطٌ موضعي: خطأ
export function parseArgs(argv) {
  const opt = {}, flag = {};
  for (const a of argv) {
    const m = /^--([a-z][a-z-]*)(?:=(.*))?$/s.exec(a);
    if (!m) return { ok: false, err: "وسيطٌ غير معروف: " + a };
    if (m[2] !== undefined) {
      if (!KNOWN_OPTS.includes(m[1])) return { ok: false, err: "رايةٌ غير معروفة: " + a };
      if (m[2] === "") return { ok: false, err: "رايةٌ بلا قيمة: " + a };
      opt[m[1]] = m[2];
    } else {
      if (!KNOWN_FLAGS.includes(m[1])) return { ok: false, err: "رايةٌ غير معروفة: " + a };
      flag[m[1]] = true;
    }
  }
  if (!flag.plan && !opt.out) return { ok: false, err: "‎--out=<مجلد>‎ إلزامي" };
  for (const k of ["wait", "live-wait"]) if (opt[k] !== undefined && !(+opt[k] > 0)) return { ok: false, err: "قيمةٌ غير صالحة: --" + k + "=" + opt[k] };
  return { ok: true, opt, flag };
}

// صفحات rtl-audit (DEFAULT_PAGES ومعها COM_PAGES) من نصّه: ‎{ d: "…", tag: "…", url: <ثابتٌ أو ثابتٌ + "…" أو "…"> }‎، وما له steps يُترك
export function pagesFromAudit(src) {
  const consts = {};
  for (const m of src.matchAll(/(?:\bconst|,)\s*([A-Z]{1,3}) = "(https:\/\/[^"]+)"/g)) consts[m[1]] = m[2];
  const out = [];
  for (const m of src.matchAll(/\{ d: "([a-z]+)", tag: "([^"]+)", url: ([^,}]+?)\s*(,[^}]*)?\}/g)) {
    if (m[4] && /\bsteps:/.test(m[4])) continue;
    const ex = m[3].trim();
    let url = null, q;
    if ((q = /^"([^"]+)"$/.exec(ex))) url = q[1];
    else if ((q = /^([A-Z]{1,3})$/.exec(ex)) && consts[q[1]]) url = consts[q[1]];
    else if ((q = /^([A-Z]{1,3}) \+ "([^"]*)"$/.exec(ex)) && consts[q[1]]) url = consts[q[1]] + q[2];
    else if ((q = /^([A-Z]{1,3}) \+ COM_STATE\.\w+$/.exec(ex))) continue; // صفحات الحالات (ولها steps أصلًا)
    if (url && /^https:\/\//.test(url)) out.push({ d: m[1], tag: m[2], url });
  }
  return out;
}

// اتحاد نتائج صفحات موقعٍ واحد بشكل نتيجة الفحص: الأعداد الكلية أقصاها في صفحة (الأوراق المشتركة تتكرّر بين الصفحات فلا تُجمع)، وما لم يُغطَّ
// وما لا يُعكس اتحادٌ بلا تكرار، والمتعذّر والمتروك لمضيفه مجموعان، والأساس كل ما ظهر منه
// نسخة اللقطة (‎--snapshot‎): ‎live: true‎ الأولى بعد صفّ كل نطاقٍ مسمّى تصير ‎live: false‎ — ويُتحقّق بالجدول المحمَّل من النسخة نفسها
export function snapshotSource(src, doms) {
  for (const d of doms) {
    const at = src.indexOf('{ id: "' + d + '"'), lv = at < 0 ? -1 : src.indexOf("live: true", at);
    if (lv > 0) src = src.slice(0, lv) + "live: false" + src.slice(lv + "live: true".length);
  }
  return src;
}

// ★ (هـ5-ط2، ٢٩ جمادى الآخرة ١٤٤٨هـ) أساسٌ «live-stale»: أوراق الصفحة تبدّلت بعد بناء الورقة الحيّة (ورقةٌ كسولة ظهرت بعد التحميل)، فقارن الفحص
// ببصمات الأوراق الحاضرة تقريبًا حتى يُعاد البناء (engine.js). فالمشغّل ينتظر إعادة البناء (تتبدّل بصمة ‎#cml-live-rtl‎ في سمتها data-fp)
// ثم يطلب الفحص مرةً ثانية واحدة، ويأخذ نتيجتها إن تمّت؛ وفي الصفحة وفي الاتحاد يُكتب ما جرى (restale) فلا يُخفى أساسٌ بقي قديمًا
export function staleRetry(result) { return !!(result && result.status === "done" && result.basis === "live-stale"); }
export const LIVE_FP_EXPR = "(function(){var e=document.getElementById('cml-live-rtl');return e?e.getAttribute('data-fp'):null;})()";

export function mergeSite(results) {
  const ok = results.filter((r) => r && r.result && r.result.status === "done");
  const seenU = new Map(), seenF = new Map(), bases = new Set(), hosts = new Set();
  const M = { pages: results.length, done: ok.length, files: 0, rules: 0, physical: 0, covered: 0, failed: 0, skipped: 0, truncated: 0, seconds: 0 };
  for (const r of ok) {
    const x = r.result;
    for (const k of ["files", "rules", "physical", "covered"]) M[k] = Math.max(M[k], x[k] || 0);
    M.failed += x.failed || 0; M.skipped += x.skipped || 0; M.seconds += x.seconds || 0;
    if ((x.uncovered || 0) > (x.list || []).length) M.truncated++;
    if (x.basis) bases.add(x.basis);
    for (const h of x.skippedHosts || []) hosts.add(h);
    for (const u of x.list || []) {
      const k = u.sel + "\u0001" + u.prop + "\u0001" + u.value;
      if (!seenU.has(k)) seenU.set(k, { sel: u.sel, prop: u.prop, value: u.value, src: u.src, pages: [] }); // ★ (هـ5-ي3) ونوع مصدرها كما سمّاه الطبيب
      seenU.get(k).pages.push(r.tag);
    }
    for (const u of x.unflippable || []) {
      const k = u.sel + "\u0001" + u.prop + "\u0001" + u.reason;
      if (!seenF.has(k)) seenF.set(k, { sel: u.sel, prop: u.prop, reason: u.reason, src: u.src, pages: [] });
      seenF.get(k).pages.push(r.tag);
    }
  }
  M.restale = results.filter((r) => r && r.restale).length;   // (هـ5-ط2) صفحاتٌ أُعيد فحصها بعد live-stale
  M.stale = ok.filter((r) => r.result.basis === "live-stale").length;   // وما بقي أساسها live-stale بعد ذلك
  return Object.assign(M, {
    status: ok.length ? "done" : "error", uncovered: seenU.size, unflippableN: seenF.size, basis: [...bases].sort(),
    skippedHosts: [...hosts].sort(), list: [...seenU.values()], unflippable: [...seenF.values()],
    missing: results.filter((r) => !(r && r.result && r.result.status === "done")).map((r) => ({ tag: r.tag, why: r.why || (r.result && r.result.error) || "لا نتيجة" })),
  });
}

async function main() {
  const A = parseArgs(process.argv.slice(2));
  if (!A.ok) { console.error("✗ rtl-doctor-run.mjs: " + A.err + " — لم يُشغَّل شيء.\n  المعروفة بقيمة: " + KNOWN_OPTS.map((n) => "--" + n + "=").join(" ") + "\n  والمفردة: " + KNOWN_FLAGS.map((n) => "--" + n).join(" ")); process.exit(2); }
  const { opt, flag } = A;
  const { EXT: EXT0 } = await import(pathToFileURL(path.join(HERE, "paths.mjs")).href); // مجلد الإضافة في البنيتين (العمل والنشر)
  const EXT = path.resolve(opt.ext || EXT0);
  await import(pathToFileURL(path.join(EXT, "cml-const.js")).href);
  const C = globalThis.CMLConst;
  const served = (d) => !!C.domain(d) && !C.upcoming(d) && !!C.caps(d).rtlDoc.on;
  let pages = opt.pages ? JSON.parse(fs.readFileSync(opt.pages, "utf8")) : pagesFromAudit(fs.readFileSync(path.join(HERE, "rtl-audit.mjs"), "utf8"));
  const notServed = [...new Set(pages.map((p) => p.d))].filter((d) => !served(d));
  pages = pages.filter((p) => served(p.d) && !/^https:\/\/([^/]+\.)?claude\.ai\//.test(p.url)); // claude.ai: تسجيل الدخول وتحدّي Cloudflare — لا يُقاس هنا
  if (opt.domains) { const want = opt.domains.split(","); pages = pages.filter((p) => want.includes(p.d)); }
  if (opt.only) { const re = new RegExp(opt.only, "i"); pages = pages.filter((p) => re.test(p.tag) || re.test(p.url)); }
  if (flag.snapshot) pages = pages.filter((p) => !!(C.domain(p.d).meta || {}).live);
  if (flag.plan) { console.log(JSON.stringify({ pages, notServed, snapshot: !!flag.snapshot })); return; }
  if (!pages.length) { console.error("✗ لا صفحة في العيّنة بعد التصفية"); process.exit(2); }

  const { findChrome, launch, CHALLENGE_PROBE } = await import(pathToFileURL(path.join(HERE, "cdp-lib.mjs")).href);
  const exe = findChrome(opt.chrome || process.env.CHROME || "");
  if (!exe) { console.error("✗ لم أجد كروم — مرّر --chrome=<المسار> أو CHROME"); process.exit(2); }
  const OUT = path.resolve(opt.out);
  fs.mkdirSync(path.join(OUT, "pages"), { recursive: true });
  const WAIT = (+opt.wait || 60) * 1000, LIVE_WAIT = (+opt["live-wait"] || 25) * 1000;
  let EXT_RUN = EXT, snapDir = null;
  if (flag.snapshot) {
    const os = await import("node:os"), vm = await import("node:vm");
    snapDir = fs.mkdtempSync(path.join(os.tmpdir(), "cml-rtldoc-snap-"));
    process.on("exit", () => { try { fs.rmSync(snapDir, { recursive: true, force: true }); } catch {} });
    fs.cpSync(EXT, snapDir, { recursive: true });
    const doms = [...new Set(pages.map((p) => p.d))];
    const cf = path.join(snapDir, "cml-const.js");
    fs.writeFileSync(cf, snapshotSource(fs.readFileSync(cf, "utf8"), doms));
    const box = {}; box.globalThis = box; vm.runInNewContext(fs.readFileSync(cf, "utf8"), box);
    const still = doms.filter((d) => { const x = box.CMLConst && box.CMLConst.domain(d); return !x || (x.meta || {}).live !== false; });
    if (still.length) { console.error("✗ نسخة اللقطة: الورقة الحيّة ما زالت لـ" + still.join("، ")); process.exit(1); }
    EXT_RUN = snapDir;
    console.log("⚑ نسخة اللقطة: " + doms.join("، ") + " بلا ورقةٍ حيّة (live: false) — تُحذف عند الخروج");
  }
  const b = await launch({ chrome: exe, extraArgs: ["--enable-unsafe-extension-debugging", "--lang=en-US"] });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const T0 = Date.now();
  const byDom = {};
  try {
    const extId = (await b.send("Extensions.loadUnpacked", { path: EXT_RUN })).id;
    const opts = await b.openPage(`chrome-extension://${extId}/options.html`);
    await b.until(opts.sessionId, "!!(window.chrome && chrome.storage && document.readyState === 'complete')", 20000);
    console.log(`كروم: ${exe} | الإضافة: ${extId} | صفحات: ${pages.length}`);
    for (const p of pages) {
      const t0 = Date.now(), key = C.key(C.K.RTLDOC_RESULT, p.d);
      const rec = { d: p.d, tag: p.tag, url: p.url, result: null, why: "", wall: 0 };
      let pg = null;
      try {
        pg = await b.openPage(p.url);
        await b.until(pg.sessionId, "document.readyState === 'complete'", 45000);
        const ch = await b.evalIn(pg.sessionId, CHALLENGE_PROBE, 10000).catch(() => false);
        if (ch) throw new Error("صفحة تحقّق (Cloudflare) — لم تُقَس");
        const live = !flag.snapshot && !!(C.domain(p.d).meta || {}).live;
        // الورقة الحيّة تُبنى بعد ثانيةٍ من التحميل (applyLiveSheet) ثم تُطبَّق: الفحص بعدها يقارن بما طُبِّق فعلًا (الأساس live)
        const rtl = live
          ? await b.until(pg.sessionId, "document.documentElement.getAttribute('data-cml-rtl') === 'live' && document.documentElement.getAttribute('data-cml-rtl')", LIVE_WAIT)
          : await b.until(pg.sessionId, "document.documentElement.getAttribute('data-cml-rtl')", 15000);
        rec.rtl = rtl || (await b.evalIn(pg.sessionId, "document.documentElement.getAttribute('data-cml-rtl')", 5000).catch(() => null));
        await wait(1500);
        // طلب الفحص كما تكتبه الإعدادات، وانتظار نتيجته في مفتاح نطاقه
        const ask = async () => {
          const id = "run-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36);
          await b.evalIn(opts.sessionId, `new Promise(function (res) { chrome.storage.local.remove(${JSON.stringify(key)}, function () {
            var S = chrome.storage.session || chrome.storage.local;
            S.set({ cml_rtldoc_request: { d: ${JSON.stringify(p.d)}, kind: "rtldoc", at: Date.now(), id: ${JSON.stringify(id)} } }, function () { res(true); }); }); })`, 10000);
          const until = Date.now() + WAIT;
          while (Date.now() < until) {
            await wait(500);
            const r = await b.evalIn(opts.sessionId, `new Promise(function (res) { chrome.storage.local.get([${JSON.stringify(key)}], function (s) { res(s[${JSON.stringify(key)}] || null); }); })`, 10000).catch(() => null);
            if (r && r.status && r.status !== "running") return r;
          }
          return null;
        };
        const fpA = live ? await b.evalIn(pg.sessionId, LIVE_FP_EXPR, 5000).catch(() => null) : null;   // بصمة الورقة الحيّة عند الطلب الأول
        rec.result = await ask();
        if (!rec.result) rec.why = "لم تصل نتيجة الفحص في " + WAIT / 1000 + " ث";
        // (هـ5-ط2) live-stale: انتظار إعادة بناء الورقة الحيّة (تبدّل بصمتها)، ثم فحصٌ ثانٍ واحد
        if (live && staleRetry(rec.result)) {
          // أُعيد البناء أثناء الفحص الأول (تبدّلت البصمة منذ طلبه) فلا انتظار، وإلا انتظارُ تبدّلها حتى ‎--live-wait‎
          const rebuilt = !!(await b.until(pg.sessionId, `(function(){var f=${LIVE_FP_EXPR};return !!f && f !== ${JSON.stringify(fpA)};})()`, LIVE_WAIT));
          await wait(1500);
          const r2 = await ask();
          rec.restale = { rebuilt, basis: r2 && r2.status === "done" ? r2.basis : null, first: { uncovered: rec.result.uncovered, unflippable: (rec.result.unflippable || []).length } };
          if (r2 && r2.status === "done") rec.result = r2;
        }
      } catch (e) { rec.why = String(e && e.message || e).slice(0, 200); }
      finally { if (pg) { try { await b.closePage(pg.targetId); } catch {} } }
      rec.wall = Math.round((Date.now() - t0) / 1000);
      fs.writeFileSync(path.join(OUT, "pages", `${p.d}-${p.tag}.json`), JSON.stringify({ _app: "claude-mutarjim", _kind: "rtl-doctor", domain: p.d, tag: p.tag, url: p.url, rtl: rec.rtl || null, why: rec.why || undefined, restale: rec.restale, wall: rec.wall, result: rec.result }, null, 1));
      (byDom[p.d] = byDom[p.d] || []).push(rec);
      const x = rec.result;
      console.log(`${x && x.status === "done" ? "✓" : "✗"} ${p.d} ${p.tag} — ` + (x && x.status === "done"
        ? `${x.basis} ملفات ${x.files} قواعد ${x.rules} فيزيائي ${x.physical} مغطّى ${x.covered} غير مغطّى ${x.uncovered} متعذّر ${(x.unflippable || []).length} إخفاق ${x.failed} متروك ${x.skipped || 0}${rec.restale ? ` | أُعيد بعد live-stale: بُنيت ${rec.restale.rebuilt ? "نعم" : "لا"}` : ""} (${rec.wall}ث)`
        : (rec.why || (x && x.error) || "؟")));
    }
  } finally { await b.close(); }
  if (snapDir) { try { fs.rmSync(snapDir, { recursive: true, force: true }); } catch {} }
  const all = { _app: "claude-mutarjim", _kind: "rtl-doctor", _runner: "rtl-doctor-run.mjs", snapshot: !!flag.snapshot, at: new Date().toISOString(), domains: {} };
  const summary = { at: all.at, seconds: Math.round((Date.now() - T0) / 1000), notServed, domains: {} };
  for (const d of Object.keys(byDom)) {
    const m = mergeSite(byDom[d]);
    m.wall = byDom[d].reduce((s, r) => s + r.wall, 0);
    all.domains[d] = m;
    fs.writeFileSync(path.join(OUT, `rtl-doctor-${d}.json`), JSON.stringify({ _app: all._app, _kind: all._kind, domains: { [d]: m } }, null, 1));
    summary.domains[d] = { pages: m.pages, done: m.done, files: m.files, rules: m.rules, physical: m.physical, covered: m.covered, uncovered: m.uncovered,
      unflippable: m.unflippableN, basis: m.basis, restale: m.restale, stale: m.stale, failed: m.failed, skipped: m.skipped, skippedHosts: m.skippedHosts, truncated: m.truncated, wall: m.wall, missing: m.missing.length };
    console.log(`= ${d}: صفحات ${m.done}/${m.pages} | ملفات ${m.files} | قواعد ${m.rules} | فيزيائي ${m.physical} | مغطّى ${m.covered} | غير مغطّى (فريد) ${m.uncovered} | متعذّر (فريد) ${m.unflippableN} | الأساس ${m.basis.join("،") || "—"} (أُعيد ${m.restale}، بقي قديمًا ${m.stale}) | إخفاق ${m.failed} | متروك ${m.skipped} ${m.skippedHosts.join("،")} | ${m.wall}ث`);
  }
  fs.writeFileSync(path.join(OUT, "rtl-doctor-all.json"), JSON.stringify(all, null, 1));
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 1));
  const miss = Object.values(summary.domains).reduce((s, x) => s + x.missing, 0);
  console.log(miss ? `⚠ ${miss} صفحةً بلا نتيجة (مسمّاةٌ في missing)` : "✓ كل الصفحات فُحصت");
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((e) => { console.error("✗ " + (e && e.stack || e)); process.exit(1); });
}
