/* cml-shared.js — النسخة الواحدة من المنطق الحرج المشترك (المرحلة ١ من خطة الإطلاق).
 *
 * لماذا: كانت makePattern منسوخة ثلاثًا (options.js واختبار القواعد وأداة التوليد)
 * وانحرفت النسختان فعلًا في ترتيب الحرّاس؛ وunescapeLiteral مكررة بين المحرك وسكربت
 * الحصاد بعقد «أبقِهما متطابقتين» اليدوي. أول تعديل يصيب نسخة دون أختها = علة صامتة
 * بالتعريف. قيدُ «الملف الواحد» غير قائم: المانيفست يقبل قائمة سكربتات.
 *
 * ثنائي الاستخدام كـ cml-const.js: كلاسيكي في المتصفح، ESM صالح في Node.
 * الاستثناء الوحيد: harvest-all-strings.js (سكربت لصقٍ في وحدة التحكم، ذاتي الاكتفاء
 * حكمًا) يحمل نسخة قسرية من unescapeLiteral — وحارس التطابق النصي في lint-dict.mjs
 * يجعل العقد آليًّا لا يدويًّا.
 *
 * ═══ العقود الأربعة الكبرى (JSDoc — توثيق المساهم الأول) ═══════════════════════
 *
 * @typedef {Object} CmlRule            قاعدة ذكية (نمط ديناميكي)
 * @property {string} en   النص الإنجليزي الأصلي بمتغيراته {name} — للتوثيق والفرز
 * @property {string} re   تعبير نمطي مصدره en: ثوابت مهروبة و(.+?) لكل متغير، بمرساتي ^$
 * @property {string} ar   القالب العربي: $1..$9 مجموعات، و%M/%W/%P/%C/%T رموز المحرك (fillPattern)
 *
 * @typedef {Object} CmlScanResult      نتيجة «تحديث المصدر — فحص الموقع»
 * @property {"running"|"done"|"error"|"cancelled"} status
 * @property {number} fetched   ملفات فُحصت فعلًا (الفاشلة لا تُحسب)
 * @property {number} [failed]  ملفات تعذّر جلبها — النتيجة ناقصة لا كاملة
 * @property {number} found     نصوص الكتالوج المقبولة بعد المرشحات
 * @property {number} [missing] غير المترجَم الحقيقي (قد يفوق المعروض عند القص بالسقف)
 * @property {number} [shown]   المعروض في القائمتين بعد القص
 * @property {string[]} [list]     غير المترجَم الثابت
 * @property {string[]} [varList]  غير المترجَم ذو المتغيرات
 * @property {boolean} [capped] قُصّت القائمتان عند SCAN_MAX_BYTES (★ ر29-ز: حدّ حجمٍ لا عدد، ولا حالة له اليوم)
 * @property {number} [omitted] ما بقي خارج القائمتين عند القصّ (يُقال في الإعدادات وملف «أمر الترجمة»)
 * @property {number} [omittedVars] ومنه ما فيه متغيّرات
 * @property {number} at        نبض آخر تحديث — غيابه أو تقادمه = فحص متعثر
 * @property {number} [seconds] زمن الفحص الكلي
 * @property {string} [error]
 *
 * @typedef {Object} CmlDictionary      حمولة globalThis.CLAUDE_L10N.dicts[lang]
 * @property {"rtl"|"ltr"} dir
 * @property {Object<string,string>} strings   إنجليزي ← عربي (مطابقة حرفية بعد trim)
 * @property {Object<string,{plural:string,forms:string[]}>} plurals  صيغ %d الست
 * @property {CmlRule[]} patterns  مرتبة بالتخصيص: الأطول ثابتًا أولًا — الترتيب دلالي!
 *
 * @typedef {Object} CmlExportFile      ملف التصدير/الاستيراد الموحد
 * @property {"claude-mutarjim"} _app
 * @property {"terms"|"source-bare"|"source-full"} _kind
 * @property {string} lang
 * @property {{en:string,ar:string}[]} terms
 * ═══════════════════════════════════════════════════════════════════════════════
 */
(function (g) {
  "use strict";

  var VAR_RE = /\{([A-Za-z_$][\w$]*)\}/g;
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  /**
   * فكُّ حرفيّة جافاسكربت فكًّا حقيقيًا. أدوات الحزم ترمّز كل محرف غير ASCII
   * (’ ← ’، terser يستعمل \xNN) — وبلا فكٍّ حقيقي يعمى الفحص عن فئة محارف
   * كاملة (نحو سُدس نصوص الواجهة — درس §7و المؤسِّس).
   * @param {string} lit النص كما ورد بين علامتي الاقتباس في الحزمة
   * @param {boolean} singleQuoted هل كان المحدِّد فاصلة عليا
   * @returns {string|null} النص المفكوك، أو null إن تعذّر (تجاهُل لا تشويه)
   */
  function unescapeLiteral(lit, singleQuoted) {
    if (lit == null) return null;
    // (١) \' هروب صحيح في الحرفية المفردة ولا يعرفه JSON
    var t = singleQuoted ? lit.replace(/\\'/g, "'") : lit;
    // (٢) \xNN هروب جافاسكربت لا يعرفه JSON — حوّله إلى \u00NN (وإلا سقطت é و× و·)
    t = t.replace(/\\x([0-9a-fA-F]{2})/g, "\\u00$1");
    // (٣) اهرب علامات الاقتباس العارية بتمريرة ذرّية: تبتلع كل هروب بأكمله أولًا،
    // فلا تُخدع بـ\" ولا بعلامتين متلاصقتين
    t = t.replace(/\\[\s\S]|"/g, function (x) { return x === '"' ? '\\"' : x; });
    try { return JSON.parse('"' + t + '"'); } catch (e) { return null; }
  }
  /**
   * ★ (ر29-ي) فكُّ حرفيّة القالب (`…`) بلا استيفاء — نُقلت من harvest-live.mjs (templateToQuoted) فصار للماسح وأداة الحصاد مصدرٌ واحد:
   * هروبُ ` و$ و' يُفكّ (JSON لا يعرفه) بتمريرةٍ ذرّية تبتلع كل هروبٍ بأكمله، ووصلُ السطر (\ ثم سطر) يُحذف كما في اللغة،
   * والأسطر الخام تصير \n والجدولة \t (JSON يرفض محارف التحكم الخام)، ثم يفكّ unescapeLiteral الباقي كحرفيّةٍ بعلامتي اقتباس.
   * والحرفية التي فيها ‎${‎ لا تصل إلى هنا: تعبير الماسح لا يطابقها (نصُّها يُبنى وقت التشغيل فلا مفتاح ثابتًا له).
   * @param {string} raw ما بين العلامتين المائلتين في الحزمة
   * @returns {string|null} النص المفكوك، أو null إن تعذّر
   */
  function unescapeTemplate(raw) {
    if (raw == null) return null;
    var q = String(raw).replace(/\r\n?/g, "\n")
      .replace(/\\([\s\S])/g, function (x, c) { return c === "`" || c === "$" || c === "'" ? c : c === "\n" ? "" : x; })
      .replace(/\n/g, "\\n").replace(/\t/g, "\\t");
    return unescapeLiteral(q, false);
  }

  /**
   * توليد قاعدة ذكية من زوج {en, ar} — أو null إن لم تصلح قاعدةً آمنة.
   * الفشل الآمن هو الرفض: القاعدة الخاطئة أسوأ من غياب الترجمة.
   * ترتيب الحُرّاس هنا هو المرجع الوحيد — النسخ الأخرى أُميتت عمدًا.
   * @param {string} en  النص الإنجليزي بمتغيراته {name}
   * @param {string} ar  الترجمة العربية بالمتغيرات نفسها
   * @param {{t?: string[]}} [opt]  (ر12) أسماء متغيّراتٍ التقاطُها مفتاحٌ حرفيٌّ في قاموس الموقع (‎%T<n>‎) — انظر dictVars
   * @returns {CmlRule|null}
   */
  // ★ (ر12، ٥ جمادى الأولى ١٤٤٨هـ — PLAN-3.0.0 E2) opt.t: متغيّراتٌ يُكتب لها ‎%T<n>‎ في العربية لا ‎$n‎ — المحرّك لا يقبل النمط إلا إن
  // كان التقاطها مفتاحًا حرفيًّا في قاموس الموقع النشط فيضع عربيته، وإلا لم يطابق فيبقى النصّ إنجليزيًّا كلّه (fillPattern). فالتقاطٌ كهذا
  // محدودٌ بالقاموس لا بشكله، والقاعدة: **قالبٌ متغيّراته كلُّها %T لا يُعدّ «عامًّا» لهذا السبب وحده** — فلا يُرفض لأنه محفوفٌ بمتغيّرين
  // ولا لقِصَر ثابته (ناتجه عربيٌّ كلّه: ثابتُ القالب وعربيةُ مفاتيحَ مراجَعة)، ويبقى ما يمسّ الأمان كما هو: سقف المتغيّرات، والمتلاصقان،
  // و‎$رقم‎، والمتغيّر المخترع، وثابتٌ غير فارغ. أما قالبٌ يخلط %T بمتغيّرٍ حرّ فتسري عليه الحرّاس كلها كما كانت: الحرّ يحمل الإنجليزية
  // إلى ناتجٍ عربي. وحكمُ ما يُعرَّب بالقالب (لا تعرَّب أسماءٌ يكتبها المستخدم ولا محتواه) للمراجع لا للمولّد. وبلا opt فالسلوك كما كان
  // ★ (مراجعة ر12) واسمٌ في opt.t غائبٌ من العربية يُرفض به الزوج كاسمٍ ليس في القالب: لا ‎%T‎ له في الناتج فلا يُطلب التقاطه في القاموس،
  // فهو التقاطٌ حرٌّ بلا حدّ — وكان «Next: {title}» بعربيةٍ أسقطت {title} يُقبل بالحرّاس المخفَّفة فيبتلع كل «Next: …» ويمحو ما بعده
  function dictVars(names, opt, ar) {
    var t = opt && opt.t;
    if (t === undefined || t === null) return [];
    if (!Array.isArray(t)) return null;
    for (var i = 0; i < t.length; i++) {
      if (typeof t[i] !== "string" || names.indexOf(t[i]) < 0 || String(ar).indexOf("{" + t[i] + "}") < 0) return null;
    }
    return t;
  }
  function allDict(names, tv) {
    if (!tv.length) return false;
    for (var i = 0; i < names.length; i++) if (tv.indexOf(names[i]) < 0) return false;
    return true;
  }
  function makePattern(en, ar, opt) {
    VAR_RE.lastIndex = 0;
    var names = [], m;
    while ((m = VAR_RE.exec(en))) names.push(m[1]);
    if (!names.length) return null;                 // لا متغيرات: مدخلة حرفية عادية
    if (names.length > 3) return null;              // سقف يكبح التراجع الأسّي

    // حارس ReDoS: متغيّران متلاصقان (أو بينهما بياض فقط) = (.+?)(.+?) = زمن أسّي
    if (/\}[\s ]*\{/.test(en)) return null;
    // حارس رمز القالب: $رقم في الترجمة يُقرأ مجموعة ملتقطة فيفسد الناتج
    if (/\$\d/.test(ar)) return null;
    var tv = dictVars(names, opt, ar);
    if (tv === null) return null;                   // (ر12) اسمٌ في opt.t ليس متغيّرًا في القالب، أو (مراجعة ر12) غائبٌ من العربية

    var literal = en.replace(VAR_RE, "").trim();
    if (allDict(names, tv)) {
      if (!literal) return null;                    // (ر12) قالبٌ كلُّه %T: الحرّاس العامة أدناه لا تنطبق — ويلزمه ثابت
    } else {
      if (literal.length < 6) return null;          // ثابت أقصر من أن يميّز
      if (!/[A-Za-z]{3}/.test(literal)) return null; // رموز بلا كلمات

      // الأهم: الموضع لا الطول — نمط محفوف بمتغيرين من الطرفين بلا مرساة
      // ("{a} of {b}" يطابق "Terms of Service")
      var t = en.trim();
      if (/^\{[A-Za-z_$][\w$]*\}/.test(t) && /\{[A-Za-z_$][\w$]*\}$/.test(t)) return null;
    }

    // كل متغير في العربية موجود في الإنجليزية (لا متغير مخترع)
    VAR_RE.lastIndex = 0;
    var arNames = [], m2;
    while ((m2 = VAR_RE.exec(ar))) arNames.push(m2[1]);
    for (var i = 0; i < arNames.length; i++) if (names.indexOf(arNames[i]) < 0) return null;

    var re = "^", idx = 0, mm;
    VAR_RE.lastIndex = 0;
    while ((mm = VAR_RE.exec(en))) {
      re += escapeRe(en.slice(idx, mm.index)) + "(.+?)";
      idx = mm.index + mm[0].length;
    }
    re += escapeRe(en.slice(idx)) + "$";

    var arOut = ar.replace(VAR_RE, function (whole, name) {
      var pos = names.indexOf(name);
      return pos < 0 ? whole : (tv.indexOf(name) >= 0 ? "%T" : "$") + (pos + 1);
    });

    try { new RegExp(re); } catch (e) { return null; }
    return { en: en, re: re, ar: arOut };
  }

  /* ---------- makePatternBounded: نمطٌ بالتقاطٍ محدود لما يرفضه makePattern (الشحن الجماعي وحده) ----------
   * لماذا (بوابة الشمول ١٤٤٨هـ): 841 نصًّا بمتغيّرات مترجمًا بقي إنجليزيًّا لأن makePattern يرفضه — ثابتُه أقصر
   * من أن يميّز («Add {name}»)، أو نمطه (.+?) يطابق مفاتيح حرفية («Added to {name}» يبتلع جملةً كاملة). والخطر
   * الحقيقي في الحالتين ابتلاعُ الالتقاط جملةً لا قيمة. فالالتقاط هنا **قيمةٌ لا جملة**: حتى أربعة رموزٍ بلا بياض
   * (اسم، رقم، عنوان، مسار — والنقطة داخل الرمز مسموحة: gitlab.example.com).
   * وتصادمُه مع مفتاحٍ حرفي لا يضرّ: الحرفيّ يسبق الأنماط في المحرّك. ويبقى ما يمسّ الأمان كما في makePattern:
   * سقف المتغيّرات، والمتلاصقان (ReDoS)، والمحفوف من الطرفين بلا مرساة، و$رقم، ومتغيّرٌ عربي مخترع.
   * الخطر الباقي نصٌّ إنجليزي غير مترجَم يطابق النمط فيخرج مختلطًا — وبوابة الشمول تفحصه على الحصاد كله. */
  var BOUNDED_CAP = "([^\\s]+(?:\\s[^\\s]+){0,3}?)";
  // متغيّرُ عدٍّ أو مقدار يلتقط رمزًا واحدًا فيه رقم («5»، «$20.00»، «75%»، «1,234») — لا كلمات: «{count} Premium»
  // كان يجعل «Claude for Enterprise Premium» «Claude for Enterprise من Premium». و‎delta‎ (٢١ ربيع الآخر ١٤٤٨هـ): «Up {delta}»
  // بالتقاطٍ نصّي حوّل تحية الصفحة الرئيسية «Up late, …?» إلى «ارتفاع late, …?» — وقيمته نسبةٌ منسَّقة
  var NUMERIC_VAR = /^(count|n|num|number|total|percent|pct|percentage|amount|size|limit|days?|hours?|minutes?|mins?|seconds?|secs?|weeks?|months?|years?|remaining|used|max|min|index|position|price|cost|credits?|seats?|tokens?|quantity|qty|value|delta)$/i;
  var NUMERIC_CAP = "([^\\s]*\\d[^\\s]*)";
  // (ر12) ومتغيّر %T (opt.t، كما في makePattern) يلتقط (.+?): حدُّه القاموس لا الشكل — عنوانُ درسٍ من خمس كلماتٍ يتجاوز أربعة رموز
  function makePatternBounded(en, ar, opt) {
    VAR_RE.lastIndex = 0;
    var names = [], m;
    var t = String(en).trim();
    while ((m = VAR_RE.exec(t))) names.push(m[1]);
    if (!names.length || names.length > 3) return null;
    if (/\}[\s\u00A0]*\{/.test(t)) return null;
    if (/\$\d/.test(ar)) return null;
    var tv = dictVars(names, opt, ar);
    if (tv === null) return null;
    var literal = t.replace(VAR_RE, "").trim();
    if (allDict(names, tv)) { if (!literal) return null; }
    else {
      if (!/[A-Za-z]{2}/.test(literal)) return null;
      if (/^\{[A-Za-z_$][\w$]*\}/.test(t) && /\{[A-Za-z_$][\w$]*\}$/.test(t)) return null;
    }
    VAR_RE.lastIndex = 0;
    var m2;
    while ((m2 = VAR_RE.exec(ar))) if (names.indexOf(m2[1]) < 0) return null;
    var re = "^", idx = 0, mm;
    VAR_RE.lastIndex = 0;
    while ((mm = VAR_RE.exec(t))) {
      re += escapeRe(t.slice(idx, mm.index)) + (tv.indexOf(mm[1]) >= 0 ? "(.+?)" : NUMERIC_VAR.test(mm[1]) ? NUMERIC_CAP : BOUNDED_CAP);
      idx = mm.index + mm[0].length;
    }
    re += escapeRe(t.slice(idx)) + "$";
    var arOut = String(ar).trim().replace(VAR_RE, function (whole, name) {
      var pos = names.indexOf(name);
      return pos < 0 ? whole : (tv.indexOf(name) >= 0 ? "%T" : "$") + (pos + 1);
    });
    try { new RegExp(re); } catch (e) { return null; }
    return { en: t, re: re, ar: arOut, b: 1 };
  }

  /** طول النص الثابت — معيار فرز التخصيص (الأطول أخصّ فيُجرَّب أولًا) */
  function patternLiteralLen(p) { return String(p && p.en || "").replace(/\{[^{}]*\}/g, "").length; }

  /**
   * فرز القواعد بالتخصيص فرزًا مستقرًا. المحرك يأخذ أول نمط يطابق — فإن سبق الأعمُّ
   * الأخصَّ ابتلع النص وأخرج ترجمة خاطئة (39 حالة قيست على المدونة قبل الفرز).
   * @param {CmlRule[]} pats
   * @returns {CmlRule[]} مصفوفة جديدة مرتبة
   */
  // ترتيب قواعد المستخدم القانوني: التخصيص ثم هوية القاعدة (re) — ترتيبٌ كلّيٌّ لا يتبع ترتيب
  // الإدراج، وهو نفسه sortRules في cml-sync.js، فلا يختلف جهازان في ترتيب المحتوى نفسه
  function sortUserRules(pats) {
    function rk(p) { return p && typeof p.re === "string" && p.re ? p.re : "~" + JSON.stringify(p === undefined ? null : p); }
    return pats.map(function (p, i) { return { p: p, k: rk(p), i: i }; })
      .sort(function (a, b) {
        return (patternLiteralLen(b.p) - patternLiteralLen(a.p)) || (a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i);
      })
      .map(function (x) { return x.p; });
  }
  function sortBySpecificity(pats) {
    return pats.map(function (p, i) { return { p: p, i: i }; })
      .sort(function (a, b) { return (patternLiteralLen(b.p) - patternLiteralLen(a.p)) || (a.i - b.i); })
      .map(function (x) { return x.p; });
  }

  /* ---------- فهرس الأنماط (٢١ ربيع الآخر ١٤٤٨هـ، توجيه المالك: لا سقف طولٍ يمنع تعريب نصّ موقع) ----------
   * كان نصٌّ فوق TEXT_MAX لا يُجرَّب عليه نمطٌ أصلًا، فالقالب الطويل لا يُترجم أبدًا. والسقف كان يحمي الأداء: كل نصٍّ
   * لاتينيٍّ غير مترجَم يُمسح عليه كلُّ نمطٍ يبدأ بمتغيّر (السلّة العامة) — ومسحُ تعبيرٍ مرتكز على نصٍّ طويل خطّيٌّ في طوله.
   * فالأداء الآن بالفهرسة لا بالإسقاط، والمطابقة كاملةٌ مرتكزة (^…$) كما كانت:
   *  ١) أول كلمةٍ ثابتة (patKey، كما كان في engine.js): النمط في سلّة كلمته؛
   *  ٢) وما بدأ بمتغيّر: في سلّة آخر محرفٍ من ذيله الثابت (patLiterals.suf)، وما لا ذيل ثابتًا له في سلّةٍ مفتوحة؛
   *  ٣) وقبل تشغيل أي تعبير: ثوابتُه اللازمة (بادئةٌ وذيلٌ ومقاطعُ وسطى بترتيبها) وأدنى طولٍ له — فحصٌ بـ indexOf
   *     خطّيٌّ رخيص يُسقط كلَّ نمطٍ لا يمكن أن يطابق، فنصٌّ طويلٌ لا يطابق شيئًا لا يُشغَّل عليه تعبيرٌ واحد غالبًا.
   * الترتيب (التخصيص، وأول مطابقٍ يفوز) محفوظ: الدمج بين السلال الثلاث بمؤشّراتٍ على الفهارس التصاعدية. */

  // المفتاح من **مصدر التعبير** لا من en: قاعدةٌ تبدأ بتناوبٍ (^(Jan|Feb|…)) يذكر en بديلًا واحدًا منها فيَضلّ الفهرس.
  // حروفٌ لاتينية تلي ^ مباشرةً، ولا تُعتمد إلا إذا قطع الحرفُ التالي الكلمةَ يقينًا (فراغ/ترقيم/\s/\b/نهاية) — وإلا
  // (? * + { | ( [ .) فلا مفتاح. (أُثبت التكافؤ مع المسح الخطي على الحصاد كله: صفر تعارض في 22,625 نصًّا.)
  function patKey(src) {
    var m = /^\^([A-Za-z]+)(.?)/.exec(String(src || ""));
    if (!m) return null;
    var next = m[2];
    if (next === "") return m[1];
    if (/[ ,.:;·-]/.test(next)) return m[1];
    if (next === "\\") { var nx = String(src).charAt(m[0].length); return (nx === "s" || nx === "b") ? m[1] : null; }
    return null;
  }
  // ثوابتُ نمطٍ مرتكزٍ من مصدر تعبيره: ما يلزم كلَّ نصٍّ يطابقه — {pre: بادئة، suf: ذيل، mids: مقاطع وسطى بترتيبها، min: أدنى طول}.
  // محافظ: ما لا يُفهم يقينًا (تناوبٌ في المستوى الأعلى، مرساةٌ في غير الطرفين، مرجعٌ خلفي، \p…) ⇒ null فيُجرَّب التعبير دائمًا.
  // والمحرفُ الثابت إذا تلاه مُكمِّم (? * + {n,m}) يُعدّ غير لازم.
  // ★ (هـ7، ١٣ رجب ١٤٤٨هـ) القراءة بمقاطع لا بمحرفٍ محرفٍ (كانت أكبر كلفةٍ في أول تمريرة: مصفوفةٌ بمحارف كل نمط، في 18,800 نمطٍ من قاموس claude.ai)،
  // والناتج هو هو: قورن بالصيغة السابقة في مصادر القواميس كلها و400 ألف مصدرٍ مولَّد (_startuptest.html يحمل الصيغة السابقة ويعيد المقارنة)
  var LIT_RUN = /[^\\[\](){}*+?|^$.]+/y;
  function patLiterals(src) {
    src = String(src == null ? "" : src);
    var n = src.length;
    if (n < 2 || src.charCodeAt(0) !== 94 || src.charCodeAt(n - 1) !== 36) return null; // ^ و$
    var bs = 0;
    for (var q = n - 2; q >= 0 && src.charCodeAt(q) === 92; q--) bs++;
    if (bs % 2) return null; // ‎\$‎ في الطرف محرفٌ مهروب لا مرساة
    // cnt عددُ الوحدات (محرفٌ ثابت أو غيره)، وstartLit أولُها ثابت، وlastLit آخرُها ثابت، وcur المقطع الثابت الجاري
    var end = n - 1, i = 1, runs = [], cur = "", cnt = 0, startLit = false, lastLit = false;
    function skipClass(j) { // j عند «[» ⇒ الموضع بعد «]» أو -1
      j++;
      if (src.charCodeAt(j) === 94) j++;
      if (src.charCodeAt(j) === 93) j++;
      while (j < end) { var c = src.charCodeAt(j); if (c === 92) j += 2; else if (c === 93) return j + 1; else j++; }
      return -1;
    }
    function lit(s) { if (!cnt) startLit = true; cnt += s.length; cur += s; lastLit = true; }
    function gap() { if (cur) runs.push(cur); cur = ""; cnt++; lastLit = false; }
    while (i < end) {
      LIT_RUN.lastIndex = i;
      var lm = LIT_RUN.exec(src);
      if (lm) { lit(lm[0]); i += lm[0].length; if (i >= end) break; }
      var c = src.charAt(i);
      if (c === "\\") {
        if (i + 1 >= end) return null;
        var e = src.charAt(i + 1);
        if (e === "u" && /^[0-9A-Fa-f]{4}$/.test(src.substr(i + 2, 4))) { lit(String.fromCharCode(parseInt(src.substr(i + 2, 4), 16))); i += 6; }
        else if (e === "x" && /^[0-9A-Fa-f]{2}$/.test(src.substr(i + 2, 2))) { lit(String.fromCharCode(parseInt(src.substr(i + 2, 2), 16))); i += 4; }
        else if (e === "n") { lit("\n"); i += 2; }
        else if (e === "t") { lit("\t"); i += 2; }
        else if (e === "r") { lit("\r"); i += 2; }
        else if (/[dDwWsSbB]/.test(e)) { gap(); i += 2; }
        else if (/[A-Za-z0-9]/.test(e)) return null;
        else { lit(e); i += 2; } // ترقيمٌ مهروب: \. \? \( \$ \/ \- …
      } else if (c === "[") {
        var j = skipClass(i);
        if (j < 0) return null;
        gap(); i = j;
      } else if (c === "(") {
        var depth = 0, k = i;
        for (; k < end; k++) {
          var ch = src.charCodeAt(k);
          if (ch === 92) { k++; continue; }
          if (ch === 91) { var jj = skipClass(k); if (jj < 0) return null; k = jj - 1; continue; }
          if (ch === 40) depth++;
          else if (ch === 41 && --depth === 0) break;
        }
        if (k >= end) return null;
        gap(); i = k + 1;
      } else if (c === "*" || c === "+" || c === "?" || c === "{") {
        var ql = 1;
        if (c === "{") { var qm = /^\{\d+(,\d*)?\}/.exec(src.slice(i, end)); if (!qm) return null; ql = qm[0].length; }
        if (!cnt) return null;
        if (lastLit) { // المحرف الثابت المكمَّم غير لازم: يخرج من مقطعه
          cur = cur.slice(0, -1);
          if (cnt === 1) startLit = false;
          if (cur) runs.push(cur);
          cur = ""; lastLit = false;
        }
        i += ql;
        if (src.charAt(i) === "?") i++;
      } else if (c === ".") { gap(); i++; }
      else return null; // | ^ $ ) ] }
    }
    if (cur) runs.push(cur);
    var pre = startLit ? runs.shift() : "";
    var suf = lastLit && runs.length ? runs.pop() : "";
    var min = pre.length + suf.length;
    for (var r = 0; r < runs.length; r++) min += runs[r].length;
    return { pre: pre, suf: suf, mids: runs, min: min };
  }
  // يمكن أن يطابق النمطُ ذو الثوابت L النصَّ s؟ (false يقينًا ⇒ لا يُشغَّل التعبير)
  function litMayMatch(L, s) {
    if (!L) return true;
    if (s.length < L.min) return false;
    if (L.pre && s.lastIndexOf(L.pre, 0) !== 0) return false;
    var lim = s.length - L.suf.length;
    if (L.suf && s.indexOf(L.suf, lim) !== lim) return false;
    var pos = L.pre.length;
    for (var i = 0; i < L.mids.length; i++) {
      var j = s.indexOf(L.mids[i], pos);
      if (j < 0 || j + L.mids[i].length > lim) return false;
      pos = j + L.mids[i].length;
    }
    return true;
  }
  // فهرسٌ لمصادر أنماطٍ مرتّبة (srcs[i] = re): find(text, fn, capMax) تستدعي fn(i) لكل نمطٍ مرشَّح بترتيب القائمة — ما لا
  // يمكن أن يطابق لا يُستدعى له — حتى تُرجع fn قيمةً صادقة فتُرجعها find (وإلا null).
  // capMax (اختياري): أقصى ما تلتقطه متغيّرات النمط من النص مجتمعةً (طولُ النص ناقصَ ثوابته اللازمة). القالبُ الطويل ثوابتُه
  // طويلةٌ فيمرّ، أما نمطٌ قصيرٌ عامّ («{a} or {b}.») فلا يبتلع فقرةً طويلةً لا تخصّه فيُخرجها مختلطة — والنصّ القصير
  // (≤ capMax) لا يمسّه هذا الشرط أصلًا. نمطٌ لا تُفهم ثوابته يُعدّ بلا ثوابت.
  // ★ (هـ7) وثوابتُ النمط ذي الكلمة الأولى لا تُقرأ إلا حين يُسأل عنه أول مرة (litOf): كان الفهرس يقرأ ثوابت الأنماط كلها عند أول بحث. وما بدأ
  // بمتغيّرٍ في سلّة آخر SUF_KEY محرفًا من ذيله (أو ذيله كلِّه إن قصر) لا آخر محرفٍ وحده، فيُسأل عن أقلّ. والترشيح شرطٌ لازمٌ في الحالين، والدمج
  // بالفهرس التصاعدي، فأول مطابقٍ يفوز هو هو
  var SUF_KEY = 4;
  function patternIndex(srcs) {
    var keyed = Object.create(null), bySuf = Object.create(null), open = [], lits = new Array(srcs.length), nsuf = 0;
    for (var i = 0; i < srcs.length; i++) {
      var k = patKey(srcs[i]);
      if (k !== null) { (keyed[k] = keyed[k] || []).push(i); continue; }
      var L = lits[i] = patLiterals(srcs[i]);
      if (L && L.suf) { var sk = L.suf.slice(-SUF_KEY); if (!bySuf[sk]) { bySuf[sk] = []; nsuf++; } bySuf[sk].push(i); }
      else open.push(i);
    }
    function litOf(i) { var L = lits[i]; return L === undefined ? (lits[i] = patLiterals(srcs[i])) : L; }
    function find(text, fn, capMax) {
      var cm = capMax > 0 ? capMax : Infinity, INF = Infinity, n = text.length;
      var km = /^([A-Za-z]+)/.exec(text), A = km && keyed[km[1]];
      var L = [], P = [], h, i;
      if (A) L.push(A);
      for (h = 1; h <= SUF_KEY && h <= n; h++) { var B = bySuf[text.slice(n - h)]; if (B) L.push(B); }
      if (open.length) L.push(open);
      for (h = 0; h < L.length; h++) P.push(0);
      for (;;) {
        i = INF; var w = -1;
        for (h = 0; h < L.length; h++) if (P[h] < L[h].length && L[h][P[h]] < i) { i = L[h][P[h]]; w = h; }
        if (w < 0) return null;
        P[w]++;
        var T = litOf(i);
        if (n - (T ? T.min : 0) > cm) continue; // O(1) أولًا: الطويل يسقط هنا قبل أي بحث
        if (!litMayMatch(T, text)) continue;
        var r = fn(i);
        if (r) return r;
      }
    }
    return { find: find, sizes: { keyed: Object.keys(keyed).length, suffix: nsuf, open: open.length } };
  }

  /* ---------- resolveDir: حاسمُ اتجاه فقرةٍ (المحادثة، وبـopt.ui مالكو الكتل في المواقع الأخرى) ---------- */
  // ★ (هـ5-ل، ٢ رجب ١٤٤٨هـ — إصلاح أ من دراسة رصف، project/study/RASF.md §٧.١) حكمُ ترتيب القراءة على قاعدة برنامج رصف (Rasf، رخصة MIT،
  // انظر NOTICE)، مكتوبةً بكودنا: (١) نصٌّ أولُ حرفٍ قويٍّ فيه عربيٌّ يُقرأ من اليمين، بلا أغلبية حروفٍ تقلبه («تثبيت Claude Code»)؛ (٢) وإلا
  // تُعدّ **الكلمات** لا الحروف، والكلمة اللاتينية ذات الحرف الكبير أو الرقم اسمٌ لا يُعدّ (Claude وPro وiPhone 17 Pro وAPI) إلا أن تليها كلمةٌ
  // لاتينية صغيرة الحروف فتُعدّ معها («Welcome to»)، والأكثر يحكم والتعادل لليسار؛ (٣) لا تُعدّ الرموز النائبة ولا الوسوم ولا العناوين والمسارات
  // والبريد وأسماء الملفات في أي موضع، ولا الشيفرة السطرية: المحرّك يمرّر نصّ الكتلة وكلُّ شيفرةٍ فيه محرفٌ واحد (DIR_CODE، dirText في
  // engine.js) كما يفعل qView في قوالبنا، والمكتوبة بين علامتي «`» كذلك؛ (٤) علامة اتجاهٍ قبل كل حرفٍ تحكم (قول الكاتب)، إلا علاماتنا نحن
  // (ltrMarks وparenPass: علامةٌ يليها رمزٌ من بادئتنا أو قوس) فلا تحكم؛ (٥) يبقى حكم مقاطع RLI قبلها؛ (٦) وnull لنصٍّ بلا حرفٍ قوي.
  // ★ حدّ الخيار (د) للسؤال 174، في المحادثة وحدها (لا مع opt.ui): نصٌّ أوله عربي وفيه DIR_EN_MIN كلمةً إنجليزية صغيرة الحروف فأكثر، وكلماته
  // الإنجليزية DIR_EN_RATIO أضعاف العربية فأكثر، جملةٌ إنجليزية أولها كلمةٌ عربية («مرحبا is how you say hello.») فتُقرأ من اليسار.
  // ★ ومبدأ الحذر باقٍ في الكتابة: يُرجع null متى وافق الحكمُ ما يعطيه dir="auto" نفسه (أول حرفٍ قويٍّ في النص كما يراه المتصفح، والشيفرة
  // فيه لاتينية)، فلا نكتب dir إلا حين نخالف المنصة. ومع opt.ui يُصرَّح بـrtl كما كان (سطوحٌ لا يكتب فيها بلغة الهدف غيرنا).
  var RTL_ONE = new RegExp("[\\u0590-\\u08FF\\uFB1D-\\uFDFF\\uFE70-\\uFEFF]");
  var LTR_ONE = new RegExp("[A-Za-z\\u00C0-\\u024F]");
  var DIR_LRM = String.fromCharCode(0x200E), DIR_RLM = String.fromCharCode(0x200F), DIR_ALM = String.fromCharCode(0x061C);
  var DIR_CODE = String.fromCharCode(1);   // مكانُ الشيفرة في نص الكتلة (dirText)، والمحرف نفسه في qView (PAR_CODE)
  var DIR_SKIP = String.fromCharCode(2);   // مكانُ المقطع التقني في نسخة العدّ
  var DIR_SKIP_ALL = new RegExp(DIR_SKIP, "g");
  // حدّ القراءة (R4) باقٍ 600: قِيس في هـ5-ل (زمن المعالج، الإصداران بالتناوب): على أطول 200 كتلةٍ من المتون نحو 6–15 ميكروثانية للكتلة،
  // وعلى نصٍّ لاتيني الأول طوله 4,200 محرف 28–32 عند 600 و93–107 عند 2,000 و193–217 عند 4,096؛ ولا جملة مؤلَّفة تحتاج أكثر من 600
  var DIR_SCAN = 600;
  var DIR_EN_MIN = 4, DIR_EN_RATIO = 3;    // حدّ الخيار (د) في المحادثة، مضبوطٌ في هـ5-ل (3 وضعفٌ تقلب «شغّل npm run build»)
  // المقاطع التقنية (R5، R6): لا تُعدّ ولا تحكم أينما وقعت
  var DIR_TECH = new RegExp([
    "`[^`\\n]*`",                                                     // شيفرةٌ مكتوبة بعلامتيها
    "</?[A-Za-z][\\w:.-]*(?:\\s[^<>]*)?/?>",                         // وسم
    "\\$?\\{\\{?[\\w.$#:,-]{1,60}\\}?\\}",                            // {name} و{{count}} و${value}
    "%(?:\\d{1,3}\\$)?[-+0#]{0,4}\\d{0,4}(?:\\.\\d{1,4})?(?:l{0,2}[sdifuxXcegEG]|@)(?![A-Za-z0-9])",   // %s و%1$s و%@
    "\\$[A-Za-z_][\\w.-]*",                                           // $VAR
    "[A-Za-z][A-Za-z0-9+.-]*://[^\\s<>\"']*",                         // عنوانٌ بمخطّط
    "www\\.[^\\s<>\"']+",
    "[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+",                               // بريد
    "@[\\w.-]+",                                                      // معرّف
    "[A-Za-z]:[\\\\/][^\\s<>\"'|]*",                                  // C:\…
    "[\\w.~-]*[/\\\\][^\\s<>\"'|]*",                                  // مسارٌ أو رمزٌ فيه شرطةٌ مائلة
    "[\\w-]+(?:\\.[\\w-]+)*\\.[A-Za-z][A-Za-z0-9]{1,5}(?![\\w])"      // claude.ai وindex.js وREADME.md
  ].join("|"), "g");
  // حرفٌ قويٌّ من اليسار: لاتيني أو يوناني أو كيريلي وحده. وما في نطاق العربية وليس حرفًا (الفاصلة «،» والأرقام الهندية) محايدٌ لا يُعدّ من اليسار
  // (كان يُعدّ: فـ«، أو» وأخواتها من قطع الواجهة صارت ltr، وفاصلةٌ عربية مفردة بين كلمتين تُعدّ كلمةً إنجليزية)
  var DIR_LETTER = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;
  // حرفٌ قويٌّ من اليمين: حرفٌ لا رقمٌ عربيٌّ هندي ولا فاصلة (رقمٌ عربي وفاصلةٌ عربية ليسا قويَّين في خوارزمية الاتجاه)، أو ترقيمٌ قويّ «؛» و«؟»
  var DIR_RTL = new RegExp("(?:(?=\\p{L})" + RTL_ONE.source + ")|[\\u061B\\u061D-\\u061F\\u066D\\u06D4]", "u");
  var DIR_NAME = /[A-Z\u00C0-\u00DE0-9\u0660-\u0669\u06F0-\u06F9]/;   // حرفٌ كبير أو رقمٌ في الكلمة: اسم (Claude وiPhone وS25)
  var DIR_ICU = /\{\s*[\w.]+\s*,\s*(?:plural|select|selectordinal|number|date|time)\b/;
  var DIR_ICU_ALL = /\{\s*[\w.]+\s*,\s*(?:plural|select|selectordinal|number|date|time)\b[^{}]*/g;
  var DIR_ICU_KEY = /(?:=\d+|[A-Za-z][\w-]*)\s*(?=\{)/g;
  var DIR_OURS = /[.#@~\/*+(\[\\]/;           // ما يلي علامةً كتبناها نحن (LTR_HEAD وparenPass)
  function firstStrong(s) {
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (RTL_ONE.test(c)) return "rtl";
      if (LTR_ONE.test(c)) return "ltr";
    }
    return null;
  }
  // ما يحكم به dir="auto" في كروم: أولُ قويٍّ في النص، والعلامتان قويّتان. ★ (مراجعة هـ5-ل) والشيفرة (DIR_CODE) قبل أول قويٍّ مجهولةٌ هنا: المتصفح
  // يقرأ نصّها، وقد يكون أولها عربيًّا (شيفرةٌ فيها نصٌّ عربي ثم «is the greeting string» تُعطي auto منه rtl والقاعدة ltr) أو بلا قويٍّ؛ فلا نتركها لـauto ونكتب الحكم
  function autoOf(s) {
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (c === DIR_CODE) return "code";
      if (c === DIR_LRM) return "ltr";
      if (c === DIR_RLM || c === DIR_ALM) return "rtl";
      if (DIR_RTL.test(c)) return "rtl";
      if (LTR_ONE.test(c)) return "ltr";
    }
    return null;
  }
  // مقاطعُ العزل من اليمين (RLI … PDI) غير المتداخلة — ما يلفّ به المحرّك ترجمتَه المختلطة
  var RLI_SEG = new RegExp("\\u2067[^\\u2066-\\u2069]*\\u2069", "g");
  // حكم رصف الخالص على نصٍّ: "rtl" أو "ltr" أو null (لا حرف قويًّا خارج المقاطع التقنية)، وopt.ui يُسقط حدّ المحادثة
  function readingOrder(text, opt) {
    var s = String(text).slice(0, DIR_SCAN);
    var skip = function (m) { return DIR_SKIP.repeat(m.length); };
    var v = s.replace(DIR_TECH, skip);
    // رسالة ICU (صيغ الجمع والاختيار) لا تُعرض كما هي: رأسها ومفاتيح فروعها ليست كلماتٍ («{count, plural, one {…} other {…}}»)
    if (v.indexOf("{") >= 0 && DIR_ICU.test(v)) v = v.replace(DIR_ICU_ALL, skip).replace(DIR_ICU_KEY, skip);
    // أول حرفٍ أو علامة خارج المقاطع التقنية وخارج ما بين محرف عزلٍ وخاتمته (R1)
    var first = null, mark = null, depth = 0, chat = !(opt && opt.ui);
    for (var i = 0; i < v.length && first === null; i++) {
      var c = v.charAt(i), k = c.charCodeAt(0);
      // ★ (مراجعة هـ5-ل، فحص الاتجاه: صنف الأكاديمية e262af4f4a91) في نصّنا ({ui:true}) العزلُ RLI…PDI هو ما يلفّ به المحرّك ترجمتَه المختلطة
      // (bidiWrap)، فما داخله عربيّتُنا لا مقطعٌ يُتخطّى: يُقرأ أولُ قويٍّ فيه كما يقرؤه الأساس وdir="auto" في كروم. كان تخطّيه يجعل بطاقةً أولُها
      // عنوانٌ مترجَمٌ معزول وبعده وصفٌ إنجليزيٌّ لم يُترجم تُحسب بأول لاتينيٍّ بعد العزل ثم بعدّ الكلمات ltr. وفي المحادثة يبقى التخطّي (R1)
      if (k >= 0x2066 && k <= 0x2069) {
        if (chat) { if (k === 0x2069) { if (depth) depth--; } else depth++; }
        continue;
      }
      if (depth) continue;
      if (c === DIR_LRM || c === DIR_RLM || c === DIR_ALM) {
        // علامتنا نحن (قبل رمز بادئةٍ أو قوس) لا تحكم (§٦.٢)؛ وعلامة الكاتب قبل كل حرفٍ تحكم (R3). وفي نصّنا ({ui:true}) العلامات كلها
        // علاماتنا (ltrMarks وltrDates): لا تحكم أبدًا (فحص الاتجاه، أكاديمية: عنوانٌ معزول ثم ‎«4 دروس» صار ltr)
        if (chat && mark === null && !DIR_OURS.test(s.charAt(i + 1))) mark = c === DIR_LRM ? "ltr" : "rtl";
        continue;
      }
      if (DIR_RTL.test(c)) first = "rtl";
      else if (DIR_LETTER.test(c)) first = "ltr";
    }
    if (first === null) return null;
    if (mark) return mark;
    if (first === "rtl" && !chat) return "rtl";
    // عدّ الكلمات (R2)
    var words = v.split(/\s+/), rtl = 0, ltr = 0, lower = 0, names = 0;
    for (var w = 0; w < words.length; w++) {
      var word = words[w], lead = null;
      for (var j = 0; j < word.length; j++) {
        var ch = word.charAt(j);
        if (DIR_RTL.test(ch)) { lead = "r"; break; }
        if (DIR_LETTER.test(ch)) { lead = "l"; break; }
      }
      if (lead === "r") { rtl++; names = 0; }
      else if (lead === "l") {
        if (DIR_NAME.test(word.replace(DIR_SKIP_ALL, ""))) names = 1;
        else { ltr += 1 + names; names = 0; if (!/^[-\u2013\u2014]/.test(word)) lower++; }   // وسيطٌ («-d» و«--save») لا يُعدّ كلمةً في الحدّ
      }
    }
    if (first === "rtl") return lower >= DIR_EN_MIN && ltr >= rtl * DIR_EN_RATIO ? "ltr" : "rtl";
    return rtl > ltr ? "rtl" : "ltr";
  }
  function resolveDir(text, opt) {
    if (!text) return null;
    var s = String(text).slice(0, DIR_SCAN);
    // ما قويُّه كلُّه داخل عزلٍ من اليمين: RTL (وما خرج عنه شيءٌ منه فللقاعدة بعدُ)
    if (s.indexOf("\u2067") !== -1 && firstStrong(s.replace(RLI_SEG, " ")) === null) return "rtl";
    var want = readingOrder(s, opt);
    // لا حرف قويّ خارج المقاطع التقنية ⇒ dir=auto يكفي؛ إلا في نصّنا ({ui:true}) وفيه من نطاق العربية شيء («،» و«/شهر» والأرقام الهندية): rtl كالأساس
    if (want === null) return opt && opt.ui && RTL_ONE.test(s) ? "rtl" : null;
    if (want === "rtl" && opt && opt.ui) return "rtl";
    return want === autoOf(s) ? null : want;        // ما يوافق المنصة لا نكتبه
  }

  // ★ (ر24-د2، مراجعة ر24-د F-05) ما يقبله «فحص الاتجاه» وفحص الحزم من روابط الصفحة: https وحدها، ومضيفُ الصفحة أو عائلتا claude.ai وanthropic.com.
  // وhttp لأصل الصفحة نفسه حين تكون الصفحة نفسها http لا غير — صفحات الاختبار المحلية (127.0.0.1)؛ ومواقع Claude كلها https فلا يُقبل فيها http أبدًا
  // (كان يُقبل http لكل مضيفٍ مسموح، بخلاف جلب عامل الخدمة hostOf الذي لا يقبل إلا https). يُرجع الرابط المطلق أو null.
  function scanUrlOk(u, loc) {
    try {
      var p = new URL(u, loc.href);
      if (p.protocol !== "https:" && !(p.protocol === "http:" && loc.protocol === "http:" && p.host === loc.host)) return null;
      var h = p.hostname;
      if (h === loc.hostname || /(^|\.)claude\.ai$/.test(h) || /(^|\.)anthropic\.com$/.test(h)) return p.href;
    } catch (e) {}
    return null;
  }

  // ★ تعديلٌ جزئي للتصحيحات (مراجعة كودكس، ١-٠ج): الصفحة ترسل «ماذا تغيّر» لا الكائن كله،
  // ويطبّقه العامل على قراءةٍ طازجة تحت قفل دفتر المزامنة — فلا تكتب صفحةٌ فوق دمجٍ وقع بين
  // قراءتها وكتابتها. وهو المعقِّم الواحد للحفظ والإضافة والاستيراد (حدود النص كحدود المزامنة،
  // والقاعدة تُبنى هنا من نصّيها بحارس makePattern نفسه)، ومسارُ الصفحة المباشر حين لا عامل.
  //   ops: {op:"set", k, v, cap?} | {op:"del", k, ifv?} | {op:"rule", en, ar, cap?} | {op:"unrule", re}
  //   cap: السقف يُطبَّق على الجديد (الاستيراد)؛ ifv: لا يُحذف إلا إن بقيت القيمة كما رآها المستخدم
  var LANG_OK = /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/;
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function badKey(k) { return k === "__proto__" || k === "constructor" || k === "prototype"; }
  function applyTermEdits(overrides, patterns, lang, ops, lim) {
    lim = lim || {};
    // ★ (ر29-ي، توجيه المالك) بلا حدّ طولٍ ما لم يمرّر المستدعي حدًّا (مساحة الفقرات تمرّر حدّها): كان الافتراض 300، وتصحيحُ نصِّ موقعٍ طويلٍ يُهمَل
    var textMax = lim.textMax > 0 ? lim.textMax : Infinity;
    var maxTerms = lim.maxTerms || Infinity, maxRules = lim.maxRules || Infinity;
    var root = {}, k0;
    var src = overrides && typeof overrides === "object" && !Array.isArray(overrides) ? overrides : {};
    // ★ (ر24-د2، مراجعة ر24-د) نسخُ المفاتيح المخزَّنة يتخطّى ‎__proto__‎ وconstructor وprototype (badKey، كما يرفضها «set»): مفتاحٌ ‎"__proto__"‎ مملوكٌ
    // في المخزَّن (JSON.parse يصنعه مملوكًا) كان يُسنَد إلى كائنٍ عاديّ فيبدّل نموذجه، فتُقرأ لغةٌ موروثة كأنها مخزَّنة وتُرقّى إلى مملوكة في أول تعديل
    for (k0 in src) if (hasOwn(src, k0) && !badKey(k0)) root[k0] = src[k0];
    var rep = { set: 0, del: 0, rule: 0, unrule: 0, capped: 0, skipped: 0 };
    var pats = Array.isArray(patterns) ? patterns.slice() : [];
    ops = Array.isArray(ops) ? ops : [];
    if (typeof lang !== "string" || !LANG_OK.test(lang)) {
      rep.skipped = ops.length;
      return { overrides: root, patterns: pats, ovChanged: false, patChanged: false, report: rep };
    }
    var cur = root[lang] && typeof root[lang] === "object" && !Array.isArray(root[lang]) ? root[lang] : {};
    var ov = {};
    for (k0 in cur) if (hasOwn(cur, k0) && !badKey(k0)) ov[k0] = cur[k0];
    var nTerms = Object.keys(ov).length, ovCh = false, patCh = false;
    for (var n = 0; n < ops.length; n++) {
      var o = ops[n];
      if (!o || typeof o !== "object") { rep.skipped++; continue; }
      if (o.op === "set") {
        var k = o.k, v = o.v;
        if (typeof k !== "string" || typeof v !== "string" || !k || !v || badKey(k) ||
            k.length > textMax || v.length > textMax * 2 || (lim.keyRe && !lim.keyRe.test(k))) { rep.skipped++; continue; }
        var isNew = !hasOwn(ov, k);
        if (isNew && o.cap && nTerms >= maxTerms) { rep.capped++; continue; }
        if (ov[k] !== v) { ov[k] = v; ovCh = true; }
        if (isNew) nTerms++;
        rep.set++;
      } else if (o.op === "del") {
        if (typeof o.k !== "string" || !hasOwn(ov, o.k)) continue;
        if (o.ifv !== undefined && ov[o.k] !== o.ifv) { rep.skipped++; continue; }
        delete ov[o.k]; nTerms--; ovCh = true; rep.del++;
      } else if (o.op === "rule") {
        if (typeof o.en !== "string" || typeof o.ar !== "string" ||
            o.en.length > textMax || o.ar.length > textMax * 2) { rep.skipped++; continue; }
        var p = makePattern(o.en, o.ar);
        if (!p) { rep.skipped++; continue; }
        var idx = -1;
        for (var i = 0; i < pats.length; i++) if (pats[i] && pats[i].re === p.re) { idx = i; break; }
        if (idx < 0 && o.cap && pats.length >= maxRules) { rep.capped++; continue; }
        if (idx >= 0) pats[idx] = p; else pats.push(p);
        patCh = true; rep.rule++;
      } else if (o.op === "unrule") {
        var n0 = pats.length;
        pats = pats.filter(function (x) { return !x || x.re !== o.re; });
        if (pats.length !== n0) { patCh = true; rep.unrule++; }
      } else rep.skipped++;
    }
    if (patCh) pats = sortUserRules(pats);
    root[lang] = ov;
    return { overrides: root, patterns: pats, ovChanged: ovCh, patChanged: patCh, report: rep };
  }

  // ★ قواعد ما يقرؤه المحرّك من الصفحة (١-٠د) — المصدر الواحد للمحرّك ولحاصد DOM: الحاصد
  // (harvest-dom.mjs، أداة بناءٍ على جهاز المطوّر) يحقن هذا الملف في الصفحة ويستدعي harvestDom،
  // فمفاتيحه هي ما يبحث عنه المحرّك حرفًا بحرف. والمحرّك نفسه لا يستدعي harvestDom أبدًا:
  // ما يقرؤه للمطابقة عابرٌ لا يُخزَّن ولا يُراكَم ولا يُرسَل.
  var DOM_RULES = {
    // عناصرُ لا يُقرأ ما تحتها (تقليم الممشى، والأب المباشر لعقدة النص)
    SKIP: { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEXTAREA: 1, CODE: 1, PRE: 1, KBD: 1, SAMP: 1 },
    // والسلف كله (شيفرةٌ ملفوفة في <span> داخل <pre><code>)
    SKIP_ANCESTOR: "script, style, noscript, textarea, code, pre, kbd, samp",
    ATTRS: ["placeholder", "aria-label", "title", "alt"],
    ATTR_SELECTOR: "[placeholder],[aria-label],[title],[alt]",
    // متن المحادثة في التطبيق (meta.chat) — لا يُقرأ ولا يُكتب
    // ★ (٢١ ربيع الآخر ١٤٤٨هـ) ومع رفع سقف الطول صار هذا الاستثناء الحمايةَ الوحيدة لنصّ المحادثة، فرُوجع على حزم claude.ai
    // اليوم: ‎.font-claude-message‎ لا أثر له فيها (0 من 2,656 حزمة)، وجواب Claude يُعرض في ‎[data-testid="assistant-message"]‎
    // ومتنُه Markdown بصنفٍ من ثلاثة: ‎standard-markdown‎ (المكتمل)، و‎progressive-markdown‎ (الجواب وهو يُبثّ)، و‎epitaxy-markdown‎
    // (العارض الجديد ومعاينة الملفات). فأُضيفت الثلاثة. (لا الحاوية كلّها: فيها شريط «نسخ/إعادة» ‎message-actions‎ وهو واجهة.)
    // ورسالة المستخدم ‎[data-testid="user-message"]‎ مشمولة، ومربع الكتابة قابلٌ للتحرير (isContentEditable) أو textarea.
    CHAT_ANCESTOR: ".prose, .font-claude-message, [data-testid*='user-message'], [data-testid*='message-content'], .standard-markdown, .progressive-markdown, .epitaxy-markdown",
  };
  // مفتاح البحث من نصٍّ خام: القصّ وحده؛ وما فرغ أو تجاوز السقف فلا مفتاح له. ★ (ر29-ي، توجيه المالك) وبلا سقفٍ ممرَّر فلا سقف (كان 300)
  function textKey(raw, max) {
    if (!raw) return null;
    var k = String(raw).trim();
    return !k || k.length > (max > 0 ? max : Infinity) ? null : k;
  }

  // ★ (ت14-هـ0ب، القرار 142) العدد بفاصلة الآلاف كما تكتبه الصفحة («1,000» و«12,345» و«1,000,000»): مداخل الجمع تلتقط أرقامًا وحدها (‎(\d+)‎)،
  // وكذلك أنماط أقسام الجمع العربية (CAT_RE في merge-icu)، فكان «1,000 sessions» يبقى إنجليزيًّا. degroupDigits يُرجع المفتاح بأعدادٍ بلا فاصلة
  // ({key, map}) أو null: عددٌ صحيحُ التجميع وحده (رقمٌ إلى ثلاثة ثم مجموعاتٌ من ثلاثة بالضبط)، لا يسبقه رقمٌ أو فاصلةٌ أو نقطة، ولا يليه رقمٌ
  // أو «,رقم» أو «.رقم» (فلا يُمسّ «1,00» ولا «1,0000» ولا «1,000.5» ولا قائمةٌ «1,2,3»). والمحرّك لا يطلبه إلا للجموع والأنماط بعد إخفاق النصّ
  // نفسه في السلسلة كلها، فلا يتغيّر حكم نصٍّ كان يُترجم؛ وregroupDigits يعيد كلَّ عددٍ في الناتج إلى صورته في الصفحة بترتيبه
  var GROUPED_RE = /(^|[^\d,.])(\d{1,3}(?:,\d{3})+)(?!\d|[,.]\d)/g;
  function degroupDigits(text) {
    var s = String(text || "");
    if (s.indexOf(",") < 0) return null;
    var map = [];
    var key = s.replace(GROUPED_RE, function (w, pre, num) { var plain = num.replace(/,/g, ""); map.push([plain, num]); return pre + plain; });
    return map.length ? { key: key, map: map } : null;
  }
  function regroupDigits(out, dg) {
    if (out === null || out === undefined || !dg) return out;
    var s = String(out), from = 0;
    for (var i = 0; i < dg.map.length; i++) {
      var plain = dg.map[i][0], grouped = dg.map[i][1], at = -1, j = from;
      while ((j = s.indexOf(plain, j)) >= 0) {
        if (!/\d/.test(s.charAt(j - 1) || "") && !/\d/.test(s.charAt(j + plain.length) || "")) { at = j; break; }
        j++;
      }
      if (at < 0) continue;                       // العربية تكتب العدد بغير أرقامه (صيغةٌ بلا عدد): يبقى ناتجها كما هو
      s = s.slice(0, at) + grouped + s.slice(at + plain.length);
      from = at + grouped.length;
    }
    return s;
  }

  // ★ (ر12) جداول رموز القالب المغلقة — نُقلت حرفًا بحرف من engine.js: الشهر (%M) واليوم (%W) وص/م (%P)، والأماكن (%C؛ غير الموجود يبقى
  // كما ورد). مصدرٌ واحدٌ للمحرّك وللأدوات (patternRes)، فنمطٌ بشهرٍ لا يعرفه الجدول لا يطابق عند هذا ولا تلك
  var PAT_MAPS = {
    M: { Jan: "يناير", January: "يناير", Feb: "فبراير", February: "فبراير", Mar: "مارس", March: "مارس", Apr: "أبريل", April: "أبريل", May: "مايو", Jun: "يونيو", June: "يونيو", Jul: "يوليو", July: "يوليو", Aug: "أغسطس", August: "أغسطس", Sep: "سبتمبر", Sept: "سبتمبر", September: "سبتمبر", Oct: "أكتوبر", October: "أكتوبر", Nov: "نوفمبر", November: "نوفمبر", Dec: "ديسمبر", December: "ديسمبر" },
    W: { Mon: "الاثنين", Monday: "الاثنين", Tue: "الثلاثاء", Tuesday: "الثلاثاء", Wed: "الأربعاء", Wednesday: "الأربعاء", Thu: "الخميس", Thursday: "الخميس", Fri: "الجمعة", Friday: "الجمعة", Sat: "السبت", Saturday: "السبت", Sun: "الأحد", Sunday: "الأحد" },
    P: { AM: "صباحًا", PM: "مساءً" },
    C: {
      Riyadh: "الرياض", Jeddah: "جدة", Jiddah: "جدة", Mecca: "مكة المكرمة", Makkah: "مكة المكرمة",
      Medina: "المدينة المنورة", Madinah: "المدينة المنورة", Dammam: "الدمام", Khobar: "الخبر",
      Dhahran: "الظهران", Buraydah: "بريدة", Buraidah: "بريدة", Unaizah: "عنيزة", Tabuk: "تبوك",
      Abha: "أبها", "Khamis Mushait": "خميس مشيط", Taif: "الطائف", "Ta'if": "الطائف",
      Hail: "حائل", "Ha'il": "حائل", Najran: "نجران", Jazan: "جازان", Yanbu: "ينبع",
      Jubail: "الجبيل", Qatif: "القطيف", Hofuf: "الهفوف", Sakaka: "سكاكا", Arar: "عرعر",
      "Al-Qassim": "القصيم", Qassim: "القصيم", "'Asir": "عسير", Asir: "عسير",
      "Al-Bahah": "الباحة", Bahah: "الباحة", "Al-Jawf": "الجوف", Jawf: "الجوف",
      "Eastern Province": "المنطقة الشرقية", "Northern Borders": "الحدود الشمالية",
    },
  };
  /* ---------- fillPattern: قالبُ نمطٍ طابق تعبيرُه ← الناتج، أو null (ر12، ٥ جمادى الأولى ١٤٤٨هـ — PLAN-3.0.0 E2) ----------
   * المصدر الواحد للمحرّك (tryPatterns) ولأدوات البناء والقياس (build وcross-check-patterns وcompleteness وharvest-live…)، فلا يختلف
   * حكمهما على نمط. رموز القالب:
   *   $n           الالتقاط n كما هو؛ وcap (اختياري — عنوان التبويب) التقاطٌ لا يقبله يُفشل النمط؛
   *   %M/%W/%P<n>  شهرٌ أو يومٌ أو ص/م من جدولٍ مغلق (res.M/W/P)، وما لا يُعرف يُفشل النمط فيُجرَّب التالي؛
   *   %C<n>        مكانٌ (res.C) يُعرَّب إن عُرف وإلا بقي كما ورد — لا يُفشل النمط؛
   *   %T<n>        ★ الالتقاط مفتاحٌ حرفيٌّ في قاموس الموقع النشط (res.T، litLookup) فتُوضع عربيته؛ وما ليس مفتاحًا يُفشل النمط كـ%M
   *                فيُجرَّب التالي، ويبقى النصّ إنجليزيًّا كلّه لا مختلطًا. ولا تداخل: لا يُطلب الالتقاط في الجموع ولا في الأنماط.
   *   %R<n>        ★ (هـ2-ب) وقتٌ أو وقتٌ نسبي بآلة المحرّك القائمة (res.R، timeGet): الساعة «h[:mm] AM|PM» (والمسافة قبل AM|PM عاديةٌ أو ضيقةٌ أو لا شيء، كأنماط الوقت القائمة) بجدول ص/م (%P)، و«N <وحدة> ago»
   *                بمدخل الجمع القائم في القاموس («%d day ago»…)، والكلمات المغلقة (just now وnow وtoday وyesterday) بمفتاحها الحرفي؛
   *                وما سوى ذلك، أو ما لا مدخل له، يُفشل النمط كـ%M فيبقى النصّ إنجليزيًّا كلّه. ولا عربية في المحرّك ولا نمطَ متداخل.
   * تمريرةٌ واحدة على القالب: ما يُوضع فيه (عربية مفتاحٍ، أو التقاطٌ خام) لا يُقرأ ثانيةً بحثًا عن رمز — عربيةٌ فيها «$20» أو «%M1» كانت
   * تُقرأ مجموعةً لو عُوِّضت الرموز تتابعًا كما كانت قبل %T (والنتيجة للرموز القديمة هي هي: قيمها جداولُ عربيةٌ ثابتة). */
  var PAT_TOKEN = /%([MWPCTR])(\d)|\$(\d)/g;
  function fillPattern(ar, m, res, cap) {
    res = res || {};
    var bad = false;
    var out = String(ar).replace(PAT_TOKEN, function (t, k, g, d) {
      if (d !== undefined) {
        var c = m[+d];
        if (c === undefined) return "";
        if (cap && !cap(c)) bad = true;
        return c;
      }
      var raw = m[+g], fn = res[k];
      if (k === "C") {
        if (raw === undefined) return "";
        var pv = typeof fn === "function" ? fn(raw) : undefined;
        return typeof pv === "string" ? pv : raw;
      }
      var v = typeof fn === "function" ? fn(raw) : undefined;
      if (typeof v !== "string") { bad = true; return t; }
      return v;
    });
    return bad ? null : out;
  }
  // ★ (ر12) %T: الالتقاط مفتاحٌ حرفيٌّ بتطبيع البحث الحرفي نفسه (textKey: القصّ وحده، بلا سقف طول) في جداولَ مرتّبة — المحرّك: تصحيحات
  // المستخدم ثم قاموس الموقع النشط، كسلسلة lookup الحرفية؛ والأدوات: القاموس وحده — بالملكية لا بالوراثة، وقيمةٌ غير نصّية لا تُعدّ
  function litLookup(tables, raw) {
    if (typeof raw !== "string") return undefined;
    var k = textKey(raw, Infinity);
    if (k === null) return undefined;
    for (var i = 0; i < tables.length; i++) {
      var t = tables[i];
      if (t && typeof t === "object" && hasOwn(t, k) && typeof t[k] === "string") return t[k];
    }
    return undefined;
  }
  // ★ (ر12) مُحلِّلات رموز القالب لـfillPattern، واحدةٌ للمحرّك وللأدوات: %M/%W/%P/%C من الجداول المغلقة (PAT_MAPS)، و%T في الجداول
  // الحرفية التي تُرجعها tables() — المحرّك: تصحيحات المستخدم ثم قاموس الموقع النشط؛ والأدوات (toolRes): قاموس النطاق وحده
  function mapGet(map) { return function (x) { return typeof x === "string" && hasOwn(map, x) ? map[x] : undefined; }; }
  // ★ (ت20-11-ب، ٢٣ جمادى الآخرة ١٤٤٨هـ) ص/م لكل قاموس: قاموسٌ يكتب في patMaps.P صيغتَي مفتاحَي الجدول المغلق (claude.ai: «ص» و«م» كما يكتبها
  // كتالوجه الرسمي) فتُستعمل في قاموسه وحده؛ والمفاتيح مفاتيح PAT_MAPS.P لا غير (الجدول يبقى مغلقًا: لا يطابق النمطُ بمفتاحٍ لا يعرفه)، وما لم
  // يكتبه القاموس، وكل قاموسٍ بلا patMaps (المواقع الأخرى)، يبقى على الجدول المشترك «صباحًا» و«مساءً». maps: كائنٌ أو دالةٌ تُرجعه (المحرّك)
  function periodGet(maps) {
    return function (x) {
      if (typeof x !== "string" || !hasOwn(PAT_MAPS.P, x)) return undefined;
      var m = typeof maps === "function" ? maps() : maps, o = m && typeof m === "object" ? m.P : null;
      return o && typeof o === "object" && hasOwn(o, x) && typeof o[x] === "string" && o[x] ? o[x] : PAT_MAPS.P[x];
    };
  }
  // ★ (هـ2-ب، ٢٥ جمادى الآخرة ١٤٤٨هـ) %R: قيمة خانة الوقت («Created {time}» و«Created {relativeTime}») تُعرَّب بآلة المحرّك القائمة لا بعربيةٍ
  // جديدة: الساعة بجدول ص/م (periodGet، كالنمط «$1:$2 %P3»)، والوقت النسبي الماضي بمدخل الجمع القائم (plural: tryPlural المحرّك، أو
  // pluralGet للأدوات)، والكلمات المغلقة بمفتاحها الحرفي. وما سوى هذه الأشكال المغلقة لا يُسأل عنه شيء: يُفشل النمط فيبقى النصّ إنجليزيًّا
  // كلّه لا مكسورًا (كان «{duration} ago» المحدود يأخذ «Created 2 days» قيمةً لمتغيّره). ولا مستقبل («in 2 days»): لا كلمات له في القاموس
  // ★ (هـ2-ب، المراجعة المستقلة) الساعة كما تكتبها أنماط الوقت القائمة («…at {time}»: ‎(\d{1,2}(?::\d{2})?)\s?(AM|PM)‎): الدقائق اختيارية،
  // وما قبل AM|PM مسافةٌ أو المسافة الضيقة غير الفاصلة التي يكتبها Intl في كروم (‎\s‎ تشملها) أو لا شيء — وكانت المسافة العادية وحدها
  var TIME_CLOCK = /^(\d{1,2}(?::\d{2})?)\s?(AM|PM)$/;
  var TIME_AGO = /^\d+ (?:second|minute|hour|day|week|month|year)s? ago$/;
  // ★ (هـ5-أ، ٢٦ جمادى الآخرة ١٤٤٨هـ) صيغة أداة التنكير للوحدة الواحدة («a day ago» و«an hour ago»): هي «1 <وحدة> ago» بعينها، فتُعرَّب بمدخل الجمع
  // القائم عند العدد 1 (لا عربية جديدة). والجدول مغلق: «a» للوحدات إلا الساعة، و«an» للساعة وحدها؛ و«a few seconds ago» وغيرها لا تطابق فيبقى النصّ كما كان
  var TIME_ART = /^(?:a (second|minute|day|week|month|year)|an (hour)) ago$/;
  var TIME_WORD = /^(?:just now|now|today|yesterday)$/;
  function timeGet(tables, maps, plural) {
    var P = periodGet(maps);
    return function (raw) {
      if (typeof raw !== "string") return undefined;
      var k = textKey(raw, Infinity), m;
      if (k === null) return undefined;
      if ((m = TIME_CLOCK.exec(k))) { var p = P(m[2]); return p === undefined ? undefined : m[1] + " " + p; }
      if (TIME_AGO.test(k)) { var v = typeof plural === "function" ? plural(k) : undefined; return typeof v === "string" && v ? v : undefined; }
      if ((m = TIME_ART.exec(k))) { var va = typeof plural === "function" ? plural("1 " + (m[1] || m[2]) + " ago") : undefined; return typeof va === "string" && va ? va : undefined; }
      // ★ (هـ2-ب3، ٢٥ جمادى الآخرة ١٤٤٨هـ) الكلمة المغلقة بمفتاحها، ثم بمفتاحها بالحرف الأول الكبير: «yesterday» داخل الجملة لا مفتاح له وله
      // «Yesterday» (وكانت قيمته تقع على النمط العامّ فتُرسم إنجليزيةً داخل العربية). المفتاحان من القاموس القائم، ولا عربية جديدة
      if (TIME_WORD.test(k)) { var t = tables(); if (!t) return undefined; var w = litLookup(t, k); return w !== undefined ? w : litLookup(t, k.charAt(0).toUpperCase() + k.slice(1)); }
      return undefined;
    };
  }
  // ★ (هـ2-ب) مدخل الجمع للأدوات بحكم المحرّك (engine.js tryPlural وpluralIndex): المفرد والجمع حول ‎%d‎، والصيغة بقواعد العربية
  // (zero one two few many other)، وما لا صيغة له فالأخيرة — للتحقق من %R في البناء والفحص والقياس، لا للمحرّك (له tryPlural)
  var PL_ORDER = ["zero", "one", "two", "few", "many", "other"];
  function pluralGet(plurals) {
    var list = [], pr = null;
    try { pr = new Intl.PluralRules("ar"); } catch (e) { pr = null; }
    for (var eng in plurals || {}) {
      if (!hasOwn(plurals, eng)) continue;
      var spec = plurals[eng] || {}, pats = [eng, spec.plural];
      for (var j = 0; j < 2; j++) {
        var pat = pats[j];
        if (!pat || typeof pat !== "string") continue;
        try { list.push({ re: new RegExp("^" + pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace("%d", "(\\d+)") + "$"), forms: spec.forms || [] }); } catch (e) {}
      }
    }
    return function (text) {
      for (var i = 0; i < list.length; i++) {
        var m = list[i].re.exec(text);
        if (!m) continue;
        var n = +m[1], cat = pr ? pr.select(n) : (n === 1 ? "one" : "other"), ix = PL_ORDER.indexOf(cat);
        if (ix < 0) ix = PL_ORDER.indexOf("other");
        var f = list[i].forms[ix];
        if (f === undefined) f = list[i].forms[list[i].forms.length - 1] || "";
        return f.replace("%d", n);
      }
      return undefined;
    };
  }
  function patternRes(tables, maps, plural) {
    return { M: mapGet(PAT_MAPS.M), W: mapGet(PAT_MAPS.W), P: periodGet(maps), C: mapGet(PAT_MAPS.C),
             T: function (raw) { var t = tables(); return t ? litLookup(t, raw) : undefined; },
             R: timeGet(tables, maps, plural) };
  }
  // للأدوات (البناء والفحص والقياس): حكمُ المحرّك نفسه على قاموس النطاق المشحون (لا تصحيحات مستخدم)؛ maps: patMaps القاموس إن كتبه؛
  // ★ (هـ2-ب) plurals: جموع القاموس (كائنها)، لـ%R بالوقت النسبي كما يحكم المحرّك — وبلاها لا يُعرَّب بـ%R إلا الساعة والكلمات المغلقة
  function toolRes(strings, maps, plurals) {
    return patternRes(function () { return [strings || {}]; }, maps, plurals ? pluralGet(plurals) : null);
  }
  // ★ (ر12) نمطٌ يعرّب النصّ حقًّا بحكم المحرّك: يطابق تعبيرُه ويقبل fillPattern رموزه ⇒ {m, out}، وإلا null (فيُجرَّب التالي)
  function patternApply(re, ar, s, res, cap) {
    var m = String(s).match(re);
    if (!m) return null;
    var out = fillPattern(ar, m, res, cap);
    return out === null ? null : { m: m, out: out };
  }
  // ★ (ر12) القيم الملتقطة التي يُظهرها الناتج خامًا: كل التقاطٍ إلا ما لا يستهلكه إلا %T (تحلّ محلّه عربية مفتاح) — لفحص الخلط في الأدوات
  function rawCaps(ar, m) {
    var raw = {}, tOnly = {}, x, R = /%([MWPCTR])(\d)|\$(\d)/g;
    while ((x = R.exec(String(ar)))) { if (x[3] !== undefined) raw[x[3]] = 1; else if (x[1] === "T" || x[1] === "R") tOnly[x[2]] = 1; }
    var out = [];
    for (var i = 1; i < m.length; i++) if (m[i] !== undefined && (raw[i] || !tOnly[i])) out.push(m[i]);
    return out;
  }
  // حارس المسار: routes = meta.routes للنطاق ({full, shell} بادئات، و{exact} مساراتٌ بعينها)؛ بلا routes فالنطاق كلّه كامل
  // ★ exact (وثائق Claude Code): المطابقة بالبادئة تضيف «/» ثم تقارن، فلا تجعل ‎/docs‎ كاملًا إلا وجعلت
  // ‎/docs/<locale>/…‎ كلها كاملة — والمساواةُ بعد نزع الشرطة الختامية تحصره فيه وحده (‎/docs‎ و‎/docs/‎)
  function trimSlash(p) { return String(p || "/").replace(/\/+$/, "") || "/"; }
  function routeMode(routes, pathname) {
    if (!routes) return "full";
    var path = String(pathname || "/") + "/", bare = trimSlash(pathname), i;
    for (i = 0; i < (routes.exact || []).length; i++) if (bare === trimSlash(routes.exact[i])) return "full";
    for (i = 0; i < (routes.shell || []).length; i++) if (path.indexOf(routes.shell[i]) === 0) return "shell";
    for (i = 0; i < (routes.full || []).length; i++) if (path.indexOf(routes.full[i]) === 0) return "full";
    return "inactive";
  }
  // ما يستثنيه حاصد DOM في صفحةٍ بحال حارسها (mode): المستثنى في النطاق كلّه (meta.skipSel — أجوبة مساعدٍ
  // مولَّدة) في كل مسار، ومحتوى المرجع (meta.shellSel) في مسار shell وحده — كما يستثنيهما المحرّك؛ وnull إن لا شيء
  // ★ (ر8-ج، ٣٠ ربيع الآخر ١٤٤٨هـ — مراجعة ر7-ب) ولافتات صدى العناوين (meta.echoSel) في كل مسار: نصُّها نصُّ عنوانٍ من المتن يكتبه المحرّك
  // (echoText) لا قاموس الواجهة، فلا يُحصد نصَّ واجهةٍ ناقصًا
  function harvestSkip(meta, mode) {
    var m = meta || {}, out = [];
    if (mode === "shell" && m.shellSel) out.push(m.shellSel);
    if (m.skipSel) out.push(m.skipSel);
    if (m.echoSel) out.push(m.echoSel);
    return out.length ? out.join(", ") : null;
  }
  // ★ (ر24-ج1، ١٠ جمادى الأولى ١٤٤٨هـ — بعد ر24-أ) صنفُ «ما تبقيه الشركة» ممّا يجمعه harvestSkip، بالجدول (meta.keepSel في cml-const.js): أجزاء keepSel،
  // وshellSel في مسار shell (محتوى الموقع الذي لا يُعرَّب في ذلك المسار)، وechoSel (صدى عنوانٍ من المتن يكتبه echoText). وما سواه في harvestSkip
  // محتوى مستخدم (blockProt)؛ وnull إن لا شيء
  function harvestKeep(meta, mode) {
    var m = meta || {}, out = [];
    if (mode === "shell" && m.shellSel) out.push(m.shellSel);
    if (m.keepSel) out.push(m.keepSel);
    if (m.echoSel) out.push(m.echoSel);
    return out.length ? out.join(", ") : null;
  }
  // أجزاء قائمة محدِّدات بالفاصلة في المستوى الأعلى (لا داخل :is() ولا ‎[…]‎ ولا نصٍّ منصَّص)، مقصوصةً
  function selParts(s) {
    var out = [], cur = "", depth = 0, q = null;
    s = String(s || "");
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === "\\") { cur += ch + s.charAt(i + 1); i++; continue; }
      if (q) { cur += ch; if (ch === q) q = null; continue; }
      if (ch === '"' || ch === "'") q = ch;
      else if (ch === "(" || ch === "[") depth++;
      else if (ch === ")" || ch === "]") depth--;
      else if (ch === "," && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  function closestSafe(el, sel) {
    if (el && el.nodeType !== 1) el = el.parentNode;
    if (!el || el.nodeType !== 1 || !el.closest) return false;
    try { return !!el.closest(sel); } catch (e) { return false; }
  }
  // حاصد DOM — يمشي كما يمشي walk في المحرّك (التقليم نفسه ثم شرط translable لكل عقدة نص،
  // والسمات لكل عنصرٍ خارج المحادثة) ويُرجع [{key, kind: "text"|"attr:<اسم>"}] بترتيب الوثيقة.
  // opts: {chat: استثناء المحادثة كما في نطاق التطبيق، max: سقف الطول (Infinity: المحرّك بلا سقف منذ ٢١ ربيع الآخر ١٤٤٨هـ)، skip: محدِّدٌ مستثنى كلّه
  //        (harvestSkip: محتوى المرجع في مسار shell، وmeta.skipSel في كل مسار — كما يستثنيهما المحرّك)}
  function harvestDom(root, opts) {
    opts = opts || {};
    // ★ (ر29-ي، توجيه المالك) opts.max بلا قيمة ⇒ بلا سقف طول (كان 300)
    var R = DOM_RULES, chat = !!opts.chat, max = opts.max > 0 ? opts.max : Infinity, skip = opts.skip || null, out = [];
    var doc = root && (root.ownerDocument || root);
    if (!root || !doc || !doc.createTreeWalker) return out;
    if (root.nodeType === 1 && chat && closestSafe(root, R.CHAT_ANCESTOR)) return out;
    var els = root.nodeType === 1 ? [root] : [];
    if (root.querySelectorAll) els = els.concat(Array.prototype.slice.call(root.querySelectorAll(R.ATTR_SELECTOR)));
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el.getAttribute || (chat && closestSafe(el, R.CHAT_ANCESTOR)) || (skip && closestSafe(el, skip))) continue;
      for (var a = 0; a < R.ATTRS.length; a++) {
        var ak = textKey(el.getAttribute(R.ATTRS[a]), max);
        if (ak) out.push({ key: ak, kind: "attr:" + R.ATTRS[a] });
      }
    }
    var NF = (doc.defaultView && doc.defaultView.NodeFilter) || { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 };
    var tw = doc.createTreeWalker(root, NF.SHOW_ELEMENT | NF.SHOW_TEXT, {
      acceptNode: function (n) {
        if (n.nodeType === 1) {
          if (R.SKIP[n.nodeName] || n.isContentEditable) return NF.FILTER_REJECT;
          try { if (chat && n.matches && n.matches(R.CHAT_ANCESTOR)) return NF.FILTER_REJECT; } catch (e) {}
          try { if (skip && n.matches && n.matches(skip)) return NF.FILTER_REJECT; } catch (e) {}
          return NF.FILTER_SKIP;
        }
        var p = n.parentNode;
        if (!p || R.SKIP[p.nodeName] || p.isContentEditable) return NF.FILTER_REJECT;
        return NF.FILTER_ACCEPT;
      },
    });
    var n;
    while ((n = tw.nextNode())) {
      var p = n.parentNode;
      if (closestSafe(p, R.SKIP_ANCESTOR) || p.isContentEditable || (chat && closestSafe(p, R.CHAT_ANCESTOR)) ||
          (skip && closestSafe(p, skip))) continue;
      var tk = textKey(n.nodeValue, max);
      if (tk) out.push({ key: tk, kind: "text" });
    }
    return out;
  }

  // ★★ وضع الكتلة (المرحلة ٢) — المتون بوحدة الفقرة. المصدر الواحد للمحرّك والحاصد وأدوات البناء.
  // الكتلة: أطول تتابعٍ من إخوةٍ سطريين (نصٌّ ووسومٌ سطرية «نظيفة») تحت أقرب سلفٍ غير سطري — فلكل
  // عقدة نصٍّ مالكٌ واحد (بندٌ فيه فقرة: الفقرة كتلة؛ ونصُّ البند قبل قائمته المتداخلة كتلةٌ أخرى).
  // القالب: نصُّ الكتلة بمسافاتٍ مطبَّعة، ووسومها عناصرُ نائبة مرقّمة بترتيب ظهورها:
  //   زوجية لما يُترجم محتواه: <aN>…</aN> رابط، <bN> غامق، <iN> مائل، <sN> سائرها
  //   ذرّية لا يُكتب داخلها: <cN>محتواها</cN> شيفرةٌ يراها المترجم وتُنسخ حرفيًّا، و<gN/> ما لا نصَّ فيه (صورة، سطر، أيقونة)
  // البصمة 64 بتًا (مساران ببذرتين) على «إصدار التطبيع + القالب» فهرسُ القاموس. والكتابة قيمٌ في عقد
  // النص القائمة فقط — لا إنشاء ولا حذف ولا نقل — فتبقى الروابط والشيفرة ومعالجات الأحداث وتوافق React.
  var BLOCK = {
    V: 1,
    PAIRED: { A: "a", B: "b", STRONG: "b", I: "i", EM: "i", SPAN: "s", U: "s", S: "s", SUP: "s", SUB: "s",
              MARK: "s", SMALL: "s", ABBR: "s", CITE: "s", Q: "s", DEL: "s", INS: "s", TIME: "s", DFN: "s",
              LABEL: "s", BUTTON: "s", BDI: "s", FONT: "s" },
    CODE: { CODE: 1, KBD: 1, SAMP: 1, VAR: 1 },
    EMPTY: { IMG: 1, BR: 1, WBR: 1, SVG: 1, MATH: 1, INPUT: 1, PICTURE: 1 },
    // ★ (ر24-أ، ٨ جمادى الأولى ١٤٤٨هـ — مراجعة Codex CX-003) لا سقف لطول القالب: كان MAX (4,000) يُسقط الكتلة الأطول بصمت من الترجمة
    // والحارس والحصاد والشمول معًا (كتلةٌ حيّة من 4,723 حرفًا في وثائق Claude Code). البحث بالبصمة جدولٌ لا مسح، والذاكرة ذاكرةُ
    // DOM الصفحة نفسها (لا تخزين للقوالب)، فلا حدّ إلا استثناء المحتوى بالمحدِّد (blockProt)
  };
  var PH_RE = /<(\/?)([abisgc])(\d{1,4})(\/?)>/g, PH_TEST = /<\/?[abisgc]\d{1,4}\/?>/;
  function tagOf(el) { return String(el.nodeName || "").toUpperCase(); }
  // ★★ (ر24-أ، ٨ جمادى الأولى ١٤٤٨هـ — مراجعة Codex CX-001) المحتوى المحميّ داخل التتابع. الممشى يرفض العنصر المستثنى، لكن
  // حدود الكتلة ونوع العنصر والاستخراج كانت تعود إلى التتابع كلّه فتقرأ ما فيه وتحصده: span[data-ask-view][contenteditable] في
  // فقرة أكاديمية دخل نصُّه القالبَ المحصود. فالحماية فحصٌ على العناصر وحدها (لا يُقرأ فيه نص) قبل أي قراءة: عنصرٌ يطابق مستثنى
  // النطاق (meta.skipSel وما يجمعه harvestSkip)، أو محدِّدات المحادثة (حيث تُستثنى)، أو قابلٌ للتحرير (isContentEditable، أو سمة
  // contenteditable بغير "false" — فالمستند غير المرسوم كـDOMParser لا يعرف isContentEditable). والتتابع الذي فيه عنصرٌ كهذا يُرفض كلّه:
  // لا مطابقة ولا بصمة ولا حصاد ولا عدّ ولا كتابة، ونصُّه المؤهَّل يبقى على أصله (لا ترجمة جزئية). ولا يُجعل المحميّ ذرّة <cN>: تقرأ نصّه.
  // blockProt(skip, chat) ← سياق الحماية P يُمرَّر إلى inlineKind وblockOwner وblockBounds وextractBlock (المحرّك والحاصد والحارس معًا)
  // ★★ (ر24-ج1، ١٠ جمادى الأولى ١٤٤٨هـ — بعد ر24-أ، القراران 107 و113) والرفض الكامل لمحتوى المستخدم وحده: ر24-أ رفض التتابع الذي فيه أيُّ عنصرٍ من
  // المستثنى، ومستثنى الوثائق العقدُ البرمجي الذي تبقيه الشركة إنجليزيًّا (STL_KEEP)، فبقي عنوان بطاقة المثال بجوار شارة الطريقة إنجليزيًّا في كل صفحة
  // طريقةٍ وكان يُعرَّب في 2.0.0. فالمستثنى صنفان بالجدول (keep: أجزاء harvestKeep من skip، حرفًا بحرف):
  //   محتوى المستخدم (P.sels: المحادثة حيث تُستثنى، وأجزاء skip التي ليست في keep — فما لم يُصنَّف محتوى مستخدمٍ احتياطًا — وقابلُ التحرير):
  //     يرفض التتابع كلَّه بلا قراءةٍ كما في ر24-أ؛
  //   ما تبقيه الشركة (P.keep): عنصرُه داخل التتابع ذرّةٌ معتمة (الشكل "k"): <cN>نصّها</cN> إن كان فيه نص وإلا <gN/> — لا يُكتب فيها أبدًا (ولا
  //     تبديلُ ترقيمٍ، punctAtoms)، وقراءتها جائزة لأنها نصُّ الشركة لا نصّ المستخدم. وما فيها من محتوى مستخدمٍ يجعلها "x" فيُرفض التتابع.
  //   والعنصر الذي يطابق الصنفين محتوى مستخدم. وkeep لا يوسّع المستثنى أبدًا: ما ليس من أجزاء skip منه يُتجاهل
  var CE_SEL = "[contenteditable]:not([contenteditable='false' i])";
  function blockProt(skip, chat, keep) {
    var sels = [], kept = [];
    if (chat) sels.push(DOM_RULES.CHAT_ANCESTOR);
    if (skip) {
      var kp = keep ? selParts(keep) : [], sp = selParts(skip), user = [], kk = [];
      for (var i = 0; i < sp.length; i++) (kp.indexOf(sp[i]) >= 0 ? kk : user).push(sp[i]);
      if (user.length) sels.push(user.join(", "));
      if (kk.length) kept.push(kk.join(", "));
    }
    return { sels: sels, keep: kept };
  }
  function editableEl(el) {
    if (el.isContentEditable) return true;
    var v = el.getAttribute ? el.getAttribute("contenteditable") : null;
    return v !== null && v !== undefined && String(v).toLowerCase() !== "false";
  }
  // العنصر نفسه محميّ؟
  function protEl(el, P) {
    if (!P || !el || el.nodeType !== 1) return false;
    if (editableEl(el)) return true;
    for (var i = 0; i < P.sels.length; i++) { try { if (el.matches && el.matches(P.sels[i])) return true; } catch (e) {} }
    return false;
  }
  // ★ (ر24-ج1) العنصر نفسه ممّا تبقيه الشركة؟ (بالعناصر وحدها)
  function keptEl(el, P) {
    if (!P || !P.keep || !el || el.nodeType !== 1) return false;
    for (var i = 0; i < P.keep.length; i++) { try { if (el.matches && el.matches(P.keep[i])) return true; } catch (e) {} }
    return false;
  }
  // هو أو سلفٌ له ممّا تبقيه الشركة؟ (جذر الحصاد: لا يُمشى ما كلُّه مستثنًى)
  function keptAbove(el, P) {
    if (!P || !P.keep || !el || el.nodeType !== 1) return false;
    for (var i = 0; i < P.keep.length; i++) { try { if (el.closest && el.closest(P.keep[i])) return true; } catch (e) {} }
    return false;
  }
  // فيه (تحته) عنصرٌ محميّ؟ — للذرّات (الشيفرة وما لا نصّ فيه) التي لا تُمشى أبناؤها بالنوع
  function protDesc(el, P) {
    if (!P || !el.querySelector) return false;
    try { if (el.querySelector(CE_SEL)) return true; } catch (e) {}
    for (var i = 0; i < P.sels.length; i++) { try { if (el.querySelector(P.sels[i])) return true; } catch (e) {} }
    return false;
  }
  // هو أو سلفٌ له محميّ؟ (المالك، وجذر الحصاد)
  function protAbove(el, P) {
    if (!P || !el || el.nodeType !== 1) return false;
    if (el.isContentEditable) return true;
    try { if (el.closest && el.closest(CE_SEL)) return true; } catch (e) {}
    for (var i = 0; i < P.sels.length; i++) { try { if (el.closest && el.closest(P.sels[i])) return true; } catch (e) {} }
    return false;
  }
  // شكل العنصر في التتابع بالعناصر وحدها (لا يُقرأ نص): null حدٌّ للكتلة (غير سطري، أو سطريٌّ في داخله ما ليس سطريًّا)، "x" محميّ (هو، أو
  // ذرّةٌ أو سطريٌّ فيه محميّ)، "k" ممّا تبقيه الشركة (ر24-ج1: ذرّةٌ معتمة، وما تحته لا يُمشى بالنوع)، "i" سطريّ. وحدود الكتلة ومالكها بالشكل وحده كما كانا بالنوع (النوع null هو الشكل null بعينه)
  // memo (اختياري): WeakMap لجولةٍ واحدة — قيمها {s: الشكل، k: النوع}
  function memoOf(memo, el) { var e = memo.get(el); if (!e) { e = {}; memo.set(el, e); } return e; }
  function shapeOf(el, memo, P) {
    if (memo) { var mv = memo.get(el); if (mv && mv.s !== undefined) return mv.s; }
    var t = tagOf(el), r;
    if (!BLOCK.CODE[t] && !BLOCK.EMPTY[t] && !BLOCK.PAIRED[t]) r = null;
    else if (protEl(el, P)) r = "x";
    else if (keptEl(el, P)) r = protDesc(el, P) ? "x" : "k";   // ★ (ر24-ج1) ذرّةٌ معتمة ما لم يكن فيها محتوى مستخدم
    else if (!BLOCK.PAIRED[t]) r = protDesc(el, P) ? "x" : "i";
    else {
      r = "i";
      for (var c = el.firstChild; c; c = c.nextSibling) {
        if (c.nodeType !== 1) continue;
        var k = shapeOf(c, memo, P);
        if (k === null) { r = null; break; }
        if (k === "x") r = "x";
      }
    }
    if (memo) memoOf(memo, el).s = r;
    return r;
  }
  // نوع العنصر داخل الكتلة: "p" زوجيٌّ نظيف، "c" شيفرة، "g" ذرّةٌ بلا نص، "x" محميّ (ر24-أ: لا يُقرأ ما فيه)؛ null حدٌّ للكتلة
  // (غير سطري، أو سطريٌّ في داخله ما ليس سطريًّا — بطاقةٌ داخل رابط مثلًا)
  // ★ «فيه نص» يُحكم بالأصل (rawOf) لا بالقيمة الحالية: عربيةٌ أفرغت رابطًا («the» تسقط) كانت تجعله
  // ذرّةً في الاستخراج التالي فيتغيّر القالب وتُستعاد الإنجليزية ثم تُعرَّب — تقاذفٌ بلا نهاية
  function hasText(el, rawOf) {
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { if (/\S/.test((rawOf ? rawOf(c) : c.nodeValue) || "")) return true; }
      else if (c.nodeType === 1 && hasText(c, rawOf)) return true;
    }
    return false;
  }
  // ★ وفيه حرفٌ أو رقم؟ (قِيس في الوثائق: أيقوناتٌ في <span> بمحرفٍ من المنطقة الخاصة، وفواصل «·») — ما لا
  // حرف فيه ولا رقم ذرّةٌ معتمة بمحتواها (<cN>) لا خانةُ نصٍّ تُكتب: ترجمةٌ تُسقط المحرف الخفيّ كانت تمحو الأيقونة
  var WORD_RE = /[\p{L}\p{N}]/u;
  function hasWord(el, rawOf) {
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { if (WORD_RE.test((rawOf ? rawOf(c) : c.nodeValue) || "")) return true; }
      else if (c.nodeType === 1 && hasWord(c, rawOf)) return true;
    }
    return false;
  }
  // memo (اختياري): WeakMap لجولةٍ واحدة لا يتغيّر فيها البناء — بدونها يُعاد حساب النوع لكل عقدة نصٍّ في
  // فقرةٍ طويلة فيصير العمل تربيعيًّا (مراجعة المرحلة ٢)
  // ★ (ر24-أ، CX-001) والشكل (بالعناصر وحدها) قبل النص: ما شكله null أو "x" لا يُقرأ منه شيء
  function inlineKind(el, rawOf, memo, P) {
    if (memo) { var mv = memo.get(el); if (mv && mv.k !== undefined) return mv.k; }
    var s = shapeOf(el, memo, P), t = tagOf(el), r;
    if (s === null || s === "x") r = s;
    // ★ (ر24-ج1) ما تبقيه الشركة ذرّةٌ لا خانة: <cN>نصّها</cN> بنصّها (كالشيفرة، تُنسخ ولا تُكتب) أو <gN/> بلا نص — والشيفرة والفارغ كما كانا قبل ر24-أ
    else if (s === "k") r = BLOCK.EMPTY[t] ? "g" : BLOCK.CODE[t] || hasText(el, rawOf) ? "c" : "g";
    else if (BLOCK.CODE[t]) r = "c";
    else if (BLOCK.EMPTY[t]) r = "g";
    else r = !hasText(el, rawOf) ? "g" : hasWord(el, rawOf) ? "p" : "c";
    if (memo) memoOf(memo, el).k = r;
    return r;
  }
  // موضع عقدة نصٍّ من كتلتها: {owner المالك غير السطري، top ابنُه الذي يحويها}؛ null داخل ذرّة
  // ★ (ر24-أ، CX-001) والمالك بالشكل وحده، ثم الفحص المسبق قبل أي قراءة: المالك أو سلفٌ له محميّ، أو في التتابع عنصرٌ محميّ (ومنه
  // ما يحوي العقدة نفسها) ⇒ {owner, top, prot: true} — التتابع مرفوضٌ كلّه، ولا يُقرأ من نصّه شيء. وبعده وحده يُنظر في الذرّات بالنص
  function blockOwner(node, rawOf, memo, P) {
    var top = node, p = node && node.parentNode, chain = [];
    while (p && p.nodeType === 1 && shapeOf(p, memo, P) !== null) { chain.push(p); top = p; p = p.parentNode; }
    if (!p || p.nodeType !== 1) return null;
    if (P && runProt(p, blockBounds(top, rawOf, memo, P), memo, P)) return { owner: p, top: top, prot: true };
    for (var i = 0; i < chain.length; i++) {
      var k = inlineKind(chain[i], rawOf, memo, P);
      if (k === "c" || k === "g") return null;
    }
    return { owner: p, top: top };
  }
  // التتابع [first..last] تحت المالك owner مرفوض؟ بالعناصر وحدها: المالك أو سلفٌ له محميّ، أو عنصرٌ في التتابع شكله "x"
  function runProt(owner, b, memo, P) {
    if (!P) return false;
    if (owner && protAbove(owner, P)) return true;
    for (var x = b.first; x; x = x.nextSibling) {
      if (x.nodeType === 1 && shapeOf(x, memo, P) === "x") return true;
      if (x === b.last) break;
    }
    return false;
  }
  // (بالشكل وحده: حدود الكتلة لا تقرأ نصًّا — والنوع null هو الشكل null بعينه، فالحدود كما كانت)
  function inRun(n, memo, P) { return n.nodeType === 3 || n.nodeType === 8 || (n.nodeType === 1 && shapeOf(n, memo, P) !== null); }
  function blockBounds(top, rawOf, memo, P) {
    var first = top, last = top, s;
    while ((s = first.previousSibling) && inRun(s, memo, P)) first = s;
    while ((s = last.nextSibling) && inRun(s, memo, P)) last = s;
    return { first: first, last: last };
  }
  function collapseWs(s) { return String(s).replace(/\s+/g, " "); }
  // نصُّ عنصرٍ كما textContent لكن بأصل كل عقدة (rawOf) — والحاصد (rawOf = القيمة) يرى textContent نفسه حرفًا بحرف
  function rawTextOf(el, rawOf) {
    var s = "";
    for (var c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) s += (rawOf ? rawOf(c) : c.nodeValue) || "";
      else if (c.nodeType === 1) s += rawTextOf(c, rawOf);
    }
    return s;
  }
  // ★ (S6-C، دليل الأسلوب §٩) علامةُ ترقيمٍ لاتينية منفردة يلفّها الموقع في عنصرٍ وحدها (<cN>,</cN> — قِيس في مقالتين من
  // مركز المساعدة) ذرّةٌ تُنسخ حرفيًّا فتبقى «,» لاتينيةً وسط جملةٍ عربية. تُبدَّل عند الكتابة بنظيرها العربي في عقدة نصّها
  // القائمة (لا إنشاء ولا حذف) إذا كُتبت الكتلة كلّها عربية، وتُستعاد مع الكتلة. وما كان شيفرةً حقيقية (code وkbd…) لا يُمسّ.
  var PUNCT_AR = { ",": "\u060C", ";": "\u061B", "?": "\u061F" };
  function punctAtoms(ex, rawOf) {
    var out = [];
    for (var i = 0; i < ex.toks.length; i++) {
      var t = ex.toks[i];
      if (t.t !== "a" || t.k !== "c" || !t.el || t.kept || !hasOwn(PUNCT_AR, t.body) || BLOCK.CODE[tagOf(t.el)]) continue;
      var tn = (function find(el) {
        for (var c = el.firstChild; c; c = c.nextSibling) {
          if (c.nodeType === 3 && ((rawOf ? rawOf(c) : c.nodeValue) || "").trim() === t.body) return c;
          if (c.nodeType === 1) { var f = find(c); if (f) return f; }
        }
        return null;
      })(t.el);
      if (tn) out.push([tn, PUNCT_AR[t.body]]);
    }
    return out;
  }
  // ★ (S6-C، المراجعة العدائية — ٢١ ربيع الآخر ١٤٤٨هـ) مقطعٌ لاتيني في طرفه محايدٌ داخل جملةٍ عربية يُرسم مقلوب الطرف:
  // «وC#» تُرسم «#C»، و«.NET Standard 2.0+،» تُرسم «+NET Standard 2.0.»، و«ملفات .docx» «docx.»، و«/status» «status/»
  // (المحايد بين لاتينيٍّ وعربي يأخذ اتجاه الفقرة RTL — قِيس في الوثائق 89 موضعًا وفي المساعدة 159 عند الكتابة).
  // علاجُ المترجمين في البيانات علامةُ LRM ملاصقة («.md»)؛ وهذه هي نفسها عند الكتابة في نصّ الترجمة (لا الذرّات):
  // بعد المحايدات الختامية [#+] لمقطعٍ لاتيني لا يليها حرفٌ لاتيني ولا رقم، وقبل البادئة [.#@~/] لمقطعٍ لاتيني بعد
  // مسافةٍ أو عربيٍّ أو قوسٍ فاتح (لا بعد لاتيني، ولا داخل عنوانٍ أو بريد: «https://» و«a@b.com» كما هما).
  // ما جاورته علامةٌ قائمة لا يُمسّ؛ والدالة متكافئة التكرار فالقيمة نفسها في كل جولة (والسجلّ يحفظ المكتوب)
  // ★ (ر6-هـ، ٣٠ ربيع الآخر ١٤٤٨هـ — الفحص الحيّ لـت4، R1) والمحايدات الختامية أيضًا [/[]\] (تركيبات المفاتيح «Cmd+/» و«Cmd+]» و«Cmd+[» و«Cmd+\»):
  // كانت العلامة تقع بعد «+» وحده فيبقى ما بعده محايدًا بين العلامة وما يليها من عربيٍّ أو قوسٍ فيأخذ اتجاه الفقرة، فيُرسم «/Cmd+» و«[Cmd+»
  // (والقوس يُعكس شكله أيضًا) — قِيس في 10 كتلٍ من المساعدة. فالذيل كلُّه («+/» و«+]») يُعلَّم بعلامةٍ واحدةٍ بعده، ومثله مقطعٌ ينتهي بـ«/» وحدها
  // (مسارٌ أو عنوان: «src/» و«claude.ai/code/») فلا تنتقل الشَّرطة إلى أوله. والقوس والشرطة المائلة العكسية في الذيل بعد «+» أو «#» وحدها (مفتاحٌ
  // في تركيبة): القوسان المتقابلان («[Enterprise].»، «[Claude app] →») تحسمهما قاعدة الأقواس (N0) قبل أي علامةٍ فلا يتغيّر رسمهما بها، فلا تُزاد
  // فيهما (كانت ستمسّ 30 كتلةً بلا أثرٍ مرئي). وذيلٌ من هذه يُعلَّم عند نهاية الوحدة وحدها: مسافةٌ يليها غيرُ حرفٍ لاتيني أو رقم (عربيٌّ أو قوس)،
  // أو آخرُ النص، أو ترقيمٌ ملاصقٌ يليه مسافةٌ أو آخرُ النص أو حرفٌ عربي («Cmd+/،»). فلا يُعلَّم:
  //   - ما يليه حرفٌ عربيٌّ ملاصق: «/» فاصلةٌ بين كلمتين («Claude/وحدة التحكّم» و«SSO/تسجيل الدخول») — العلامة تنقلها إلى الجانب الآخر؛
  //   - ولا داخل معرّفٍ أو مسار: «…/documents/{id}» و«projects/<project>/» (علامةٌ خفيّة فيما يُنسخ)؛
  //   - ولا ما يليه حرفٌ لاتيني أو رقم («TCP/IP»، «C++/CLI»).
  // والذيل من [#+] وحدها كما كان
  var LTR_AR_W = "\\u0620-\\u0669\\u066E-\\u06D3\\u06D5-\\u06FF";   // حرفٌ عربيٌّ أو حركةٌ أو رقمٌ عربي — لا «،» ولا «؛» ولا «؟»
  var LTR_TAIL = new RegExp("([A-Za-z](?:[A-Za-z0-9._\\-/ ]*[A-Za-z0-9])?)(?:" +
    "((?:[#+]+[\\/\\[\\]\\\\]|\\/)[#+\\/\\[\\]\\\\]*)(?![#+\\/\\[\\]\\\\\\u200E])(?=\\s+[^\\sA-Za-z0-9]|\\s*$|[^\\sA-Za-z0-9" + LTR_AR_W + "]+(?:\\s|$|[" + LTR_AR_W + "]))" +
    "|([#+]+)(?![#+\\/\\[\\]\\\\\\u200E])(?=\\s*(?:[^\\sA-Za-z0-9]|$)))", "g");
  // ★ (ر12-ب، ٥ جمادى الأولى ١٤٤٨هـ — الفحص الحيّ لـت8، L1 وL3) والبادئة أيضًا «*» (نمط الأذونات «*.Selected» كان يُرسم «Selected.*» —
  // المساعدة 964cdbc8c868070a)، بالشروط نفسها (لا بعد كلمةٍ لاتينية، ولا داخل مسارٍ تسبقه شرطة: «skills/*/SKILL.md» كما هو). و«+ » (زائدٌ
  // ثم مسافةٌ واحدة) قبل كلمةٍ لاتينية في أول الوحدة وحده — أول النص أو الخانة، أو بعد «» أو قوسٍ أو علامة تنصيص: لافتة الزرّ «+ Create» كانت
  // تُرسم «Create +» (كتلتان في ت8 و7 منشورة، و«انقر <b1>+ MCP Server</b1>» في الوثائق)، فالزائد ومسافته محايدان بين عربيٍّ ولاتيني يأخذان اتجاه
  // الفقرة. أما زائدٌ بعد كلمةٍ ومسافة فرابطٌ بين كلمتين لا بادئة: «المحادثة + Claude Code» (نوع مقعد، 34 كتلة) يُرسم الزائد فيه بين الكلمتين كما
  // يجب، والعلامة كانت ستنقله إلى طرف الاسم اللاتيني
  var LTR_HEAD = new RegExp("((?<=^|[\\s\\u0600-\\u06FF(\\u00AB\"'])(?<![A-Za-z0-9]\\s+)[.#@~/*]+|(?<=^|[(\\u00AB\"'])\\+ )(?=[A-Za-z])", "g");
  // ★ (هـ5-ل، ٢ رجب ١٤٤٨هـ — إصلاح ج من دراسة رصف، السؤال 176 (أ)) تاريخٌ رقميٌّ بشرطتين («2026-09-22» و«22-09-2026») أو وقتٌ بـAM/PM بعد حرفٍ
  // عربي في نصٍّ نكتبه نحن: قاعدة يونيكود W2 تجعل أرقامه بعد الحرف العربي أرقامًا عربية والشرطةَ بينها محايدةً تأخذ اتجاه الفقرة، فتنقلب أجزاؤه
  // («22-09-2026»)، والوقت يُرسم «AM 10:30». فتسبقه علامة LRM ملاصقة كعلاماتنا الأخرى فيُقرأ كما كُتب، وينظّفها النسخ كسائرها (القرار 112، ر24-هـ).
  // ولا يُعلَّم ما قبله حرفٌ لاتيني أو لا قويَّ قبله (يُرسم كما كُتب بلا علامة)، ولا جزءٌ من رمزٍ أطول، ولا «30-60-90» (لا سنة فيه)؛ والنسبة
  // والمبلغ والعدد ذو الإشارة والنطاق على يونيكود كما كانت (السؤال 176). متكافئةُ التكرار: لا علامة قبل ما تسبقه علامة
  var DATE_TOK = /(?:\d{4}-\d{1,2}-\d{1,2}(?:[T ]\d{1,2}:\d{2}(?::\d{2})?)?|\d{1,2}-\d{1,2}-\d{4}|\d{1,2}:\d{2}(?::\d{2})?\s?[AaPp]\.?[Mm]\.?(?![A-Za-z]))(?![\d-])/g;
  function ltrDates(s) {
    s = String(s);
    if (!/\d[-:]\d/.test(s) || !RTL_ONE.test(s)) return s;
    return s.replace(DATE_TOK, function (m, at, str) {
      var p = str.charAt(at - 1);
      if (p === String.fromCharCode(0x200E) || /[A-Za-z0-9_.\/:-]/.test(p)) return m;
      for (var k = at - 1; k >= 0; k--) {
        var c = str.charAt(k);
        if (RTL_ONE.test(c)) return String.fromCharCode(0x200E) + m;
        if (LTR_ONE.test(c) || /[\u200E\u200F\u2066-\u2069]/.test(c)) return m;
      }
      return m;
    });
  }
  function ltrMarks(s) {
    s = ltrDates(s);
    if (!/[#+.@~*\/\[\]\\]/.test(s) || !/[A-Za-z]/.test(s)) return s;
    // ★ (مراجعة ر12-ب، ٥ جمادى الأولى ١٤٤٨هـ) إلا بادئةً فيها «*» تقابلها «*» في آخر المقطع نفسه («*text*» و«**bold**» و«*.test.*»: طرفان
    // متناظران لا نمطُ أذونات): كلاهما محايدٌ يأخذ اتجاه الفقرة فيُرسمان متناظرَين كما يُقرآن، والعلامة قبل الأول وحده كانت تضمّه إلى المقطع دون
    // الآخر فيُرسم «**text» و«****bold». ولا قيمة كهذه في القواميس اليوم؛ و«*.Selected» و«*args» و«**/*.ts» تُعلَّم كما في ر12-ب
    return s.replace(LTR_TAIL, "$1$2$3\u200E").replace(LTR_HEAD, function (m, h, at, str) {
      return h.indexOf("*") >= 0 && /^[^\s*]*\*/.test(str.slice(at + h.length)) ? m : "\u200E" + h;
    });
  }
  // ★ (ر5، ٢٩ ربيع الآخر ١٤٤٨هـ — ملاحظة المالك ٢(ج)) قوسان في محتواهما حرفٌ لاتيني ولا حرف من اليمين داخل ترجمةٍ إلى لغةٍ من اليمين: «إدارة الهوية (SSO, JIT, SCIM)»
  // سليمةٌ على سطرٍ واحد، فإن التفّت داخل القوسين انكسرت: قاعدة الأقواس في خوارزمية الاتجاه (N0) تعطي القوسين اتجاه الفقرة متى كان أول حرفٍ قويٍّ
  // قبلهما من اليمين (أو رقمًا، أو بداية الفقرة) والمحتوى من اليسار، فيُرى في السطر الأول «SSO, JIT,)» وفي الثاني «(SCIM». والعلاج علامة LRM
  // ملاصقةٌ قبل القوس الفاتح وبعد المغلق (كما يفعل المترجمون في البيانات، وكـltrMarks): الحرف القوي قبل القوس من اليسار فيصير القوسان من اليسار
  // مع محتواهما، فتلتفّ الوحدة كما تلتفّ عبارةٌ لاتينية («(SSO, JIT,» ثم «SCIM)»)، ورسمُها على سطرٍ واحد هو رسمها بلا علامةٍ حرفًا.
  // ★ (ر5-ج، ٢٩ ربيع الآخر ١٤٤٨هـ — مراجعة ر5-أ F2) وما يليها رقمًا أوروبيًّا أو حرفًا لاتينيًّا (بعد مسافةٍ أو محايدات) كان ينضمّ إليها بعد
  // علامتها الختامية في وحدةٍ من اليسار (القاعدتان W7 وN1) فيقع على الجانب الآخر منها: «77 (uint8)». فتليها علامة RLM أيضًا: يصير
  // أقرب حرفٍ قويٍّ قبل التابع من اليمين، فيبقى التابع وحدةً مستقلة إلى يسار القوسين كما في رسمها بلا علامة («(uint8) 77»)، والقوسان
  // على حالهما (سياقهما علامة LRM قبلهما). ويُحسب ذلك في الجولة نفسها: ما بعد زوجٍ معلَّمٍ يرى علامتيه، فتبقى الدالة متكافئة التكرار.
  // وقِيس في كروم أن العزل (LRI…PDI) يصلح الأقواس كذلك، لكنه في ‎white-space: break-spaces‎ (متون Intercom) يُسقط فرصة الالتفاف قبله ويغيّر
  // ارتفاع السطر فتنقسم الروابط الطويلة («identit|y»)؛ والعلامة لا تغيّر التفافًا ولا ارتفاعًا في الأوضاع الثلاثة (normal وpre-wrap وbreak-spaces)،
  // ومنها محتوًى فيه أرقام («(Claude Opus 4)»: الرقم بعد اللاتيني لاتينيٌّ بقاعدة W7). ولا يُعلَّم غير ذلك:
  //   - قوسٌ أول حرفٍ قويٍّ قبله لاتيني («Claude (beta)»): القاعدة نفسها تضمّه إلى العبارة اللاتينية فلا ينكسر؛
  //   - قوسٌ ملتصقٌ بكلمةٍ في أحد طرفيه («f(x)»)، أو فيه حرفٌ من اليمين، أو لا حرف لاتينيًّا فيه («(25)»)، أو فيه علامة عزلٍ أو تضمين،
  //     أو معلَّمٌ قبلُ (فالدالة متكافئة التكرار).
  // وتفهم قوالب الكتل: الرموز النائبة محايدة، وذرّة الشيفرة ‎<cN>…</cN>‎ محايدةٌ كذلك في السياق — ★ (ر5-ج — مراجعة ر5-أ F1) كانت تُعدّ حرفًا
  // لاتينيًّا، والصفحة تعزلها (base.css: ‎code, kbd, samp { unicode-bidi: isolate }‎) فيراها السطر محايدًا وتنظر القاعدة N0 من ورائها إلى
  // الكلمة العربية: فقوسٌ لاتيني بعد شيفرةٍ سطرية («صيغة ‎<c1>xn--</c1>‎ (Punycode)») كان لا يُعلَّم وينكسر حين يلتفّ. ولا تُعدّ ملاصقةً لقوسٍ
  // بجانبها، وهي داخل القوسين محتوًى لاتيني (تُرسم من اليسار)، ولا يُعدّ قوسٌ داخلها، وتقع العلامات في خانات النص وحدها. ‎startRtl‎: بداية النص
  // بداية فقرةٍ من اليمين (الترجمة الملفوفة بـRLI، وقالب الكتلة المعرَّبة)، فقوسٌ لا حرف قويًّا قبله يُعلَّم؛ وإلا تُرك. المحرّك يستدعيها للغةٍ
  // من اليمين وحدها (bidiWrap وكتابات الكتل)
  var PAR_LRM = String.fromCharCode(0x200E), PAR_RLM = String.fromCharCode(0x200F), PAR_CODE = String.fromCharCode(1);
  var BIDI_CTL = new RegExp("[" + String.fromCharCode(0x202A) + "-" + String.fromCharCode(0x202E) + String.fromCharCode(0x2066) + "-" + String.fromCharCode(0x2069) + "]");
  var PAR_TOK = /<c(\d{1,4})>[\s\S]*?<\/c\1>|<\/?[abisg]\d{1,4}\/?>/g;
  var PAR_EN = /[0-9۰-۹]/;   // أرقامٌ أوروبية (EN): تصير من اليسار بعد علامة LRM (W7) — والعربية-الهندية (AN) لا
  // (ر12-ب) جولة الأقواس كما كانت حرفًا؛ وltrParens أدناه يُتبعها جولة علامتَي التنصيص «»
  function parenPass(s, startRtl) {
    s = String(s);
    if (s.indexOf("(") < 0 || !/[A-Za-z]/.test(s)) return s;
    // نسخةٌ بالطول نفسه: الشيفرة محرفٌ داخلي محايد (PAR_CODE) والرموز مسافات — فتُقرأ الأقواس والسياق منها وتُكتب العلامات في الأصل بالمواضع نفسها
    var view = s.replace(PAR_TOK, function (t) { return (/^<c/.test(t) ? PAR_CODE : " ").repeat(t.length); });
    var cuts = [], marks = {};   // marks[موضع]: آخر علامةٍ ستُكتب بعد زوجٍ معلَّمٍ في هذه الجولة ("L" أو "R") — يراها ما بعده
    view.replace(/\(([^()]*)\)/g, function (m, inner, at) {
      var end = at + m.length, before = view.charAt(at - 1), after = view.charAt(end);
      var codeOnly = !/[A-Za-z]/.test(inner);
      if (codeOnly && inner.indexOf(PAR_CODE) < 0) return m;
      // ★ (ر5-ج، المراجعة المستقلة — الصنف c944fede1d7c) والزوج الذي لا يحوي إلا عنصرًا واحدًا من نوع ‎<sN>‎ كالشيفرة في ذلك: الزرّ يُرسم inline-block
      // (وكروم يجعل ‎display:inline‎ في الزرّ كذلك) فهو ذرّةٌ محايدة لا يرى خطُّ الاتجاه نصَّها، فكان «وحدة استهلاك Claude (<s1>CCU</s1>)» في جدول
      // الأسعار يأخذ قوساه اتجاه الفقرة فينقلبان حول الزرّ وينكسران حين تلتفّ الخلية. والعنصر السطري العادي تحسم القاعدة N0 قوسيه من اليسار أصلًا
      // بعد لاتيني، فلا تغيّر العلامة رسمه في سطرٍ ولا التفاف
      var atomOnly = codeOnly || /^\s*<s(\d{1,4})>[^<]*<\/s\1>\s*$/.test(s.slice(at + 1, end - 1));
      if (RTL_ONE.test(inner) || BIDI_CTL.test(s.slice(at, end))) return m;
      if (before === PAR_LRM && after === PAR_LRM) return m;
      if (/[A-Za-z0-9_]/.test(before) || /[A-Za-z0-9_]/.test(after) || LTR_ONE.test(before) || LTR_ONE.test(after)) return m;
      var ctx = startRtl ? "R" : "";
      for (var i = at - 1; i >= 0; i--) {
        if (marks[i + 1]) { ctx = marks[i + 1]; break; }
        var c = view.charAt(i);
        if (LTR_ONE.test(c) || c === PAR_LRM) { ctx = "L"; break; }
        if (RTL_ONE.test(c) || /[0-9]/.test(c) || c === PAR_RLM) { ctx = "R"; break; }
      }
      if (ctx !== "R" && !(ctx === "L" && atomOnly)) return m;
      // التابع: أول حرفٍ قويٍّ أو رقمٍ بعد الزوج (المحايدات والشيفرة المعزولة تُتخطّى): "L" لاتينيٌّ أو رقمٌ أوروبي (أو علامة LRM)، و"R" من
      // اليمين، و"" لا شيء. ورقمٌ بإشارةٍ ملاصقة («-51») تابعٌ لاتيني تُعلَّم إشارته (sign)
      var fol = "", sign = -1, j = end;
      while (j < view.length && /\s/.test(view.charAt(j))) j++;
      var cont = view.charAt(j) === "," || view.charAt(j) === ";";
      for (; j < view.length; j++) {
        var f = view.charAt(j);
        if (f.charCodeAt(0) === 0x060C) continue;   // الفاصلة العربية محايدةٌ في خوارزمية الاتجاه (CS) وإن وقعت في مدى العربية
        if ((f === "-" || f === "+") && PAR_EN.test(view.charAt(j + 1))) { fol = "L"; sign = j; break; }
        if (LTR_ONE.test(f) || PAR_EN.test(f) || f === PAR_LRM) { fol = "L"; break; }
        if (RTL_ONE.test(f) || f === PAR_RLM) { fol = "R"; break; }
      }
      // ★ (ر5-ج) زوجٌ لا حرف قويًّا فيه غير الشيفرة المعزولة لا تحسمه القاعدة N0، فيأخذ القوسان اتجاه المحايدات حولهما: من اليسار إن كان
      // قبلهما وبعدهما لاتيني («Console (<c1>x</c1>) Code»)، وإلا اتجاه الفقرة من اليمين فينكسران حين تلتفّ الشيفرة — فيُعلَّم ما لم يكن تابعه لاتينيًّا.
      // ★ (المراجعة المستقلة) وهذا وحده يغيّر رسم السطر الواحد: تصير العبارة اللاتينية قبله معه وحدةً من اليسار («Claude Console (platform.claude.com)»)
      // كما تُرسم لو لم تُعزل الشيفرة، وكان القوسان بلا علامةٍ يقعان يسارها في ترتيب الفقرة («(platform.claude.com) Claude Console»)
      if (ctx === "L" && (fol === "L" || cont)) return m;
      // وتابعٌ لاتيني بعد زوجٍ معلَّم يلحقه RLM (F2 أعلاه)، إلا بعد فاصلةٍ أو فاصلةٍ منقوطة لاتينيتين: الجملة العربية تفصل بـ«،» و«؛» (الدليل)،
      // فاللاتينيتان استمرارُ عبارةٍ إنجليزية واحدة يبقى التابع فيها معه («(Yeoksam-dong), 41F, 152 Teheran-ro…»)
      var rlm = fol === "L" && !cont;
      if (!rlm) sign = -1;
      cuts.push([at, end, rlm, sign]);
      marks[end] = rlm ? "R" : "L";
      return m;
    });
    for (var k = cuts.length - 1; k >= 0; k--) {
      var cu = cuts[k];
      if (cu[3] >= 0) s = s.slice(0, cu[3]) + PAR_LRM + s.slice(cu[3]);
      s = s.slice(0, cu[0]) + PAR_LRM + s.slice(cu[0], cu[1]) + PAR_LRM + (cu[2] ? PAR_RLM : "") + s.slice(cu[1]);
    }
    return s;
  }
  // ★★ (ر12-ب، ٥ جمادى الأولى ١٤٤٨هـ — الفحص الحيّ لـت8، M1) علامتا التنصيص «» ليستا قوسين في خوارزمية الاتجاه (لا يضمّهما جدول الأقواس
  // المتزاوجة، فلا تحسمهما القاعدة N0 معًا): كلٌّ منهما محايدٌ يُحسم وحده بما حوله (N1 وN2). فإن اختلف حكماهما انكسر الزوج: «Open Claude» بعد
  // «Extensions > Claude >» في جملةٍ عربية تُحسم فاتحتُه L (بين لاتينيَّين) وخاتمتُه R (بين لاتينيٍّ وآخر الفقرة)، فتُرسم الخاتمة في أقصى اليسار
  // بعد النقطتين على 1366 وينقسم الزوج على 390 (المساعدة 204a268bcb7fc219، ومثلها منشورٌ في 0cc5ee260c060765). ومثله «GitHub «Enable…»» قبل
  // كلمةٍ عربية، و«Claude — «default»» قبل قوسٍ عربي، وعنوان بحثٍ لاتيني بين «» يليه «، 2023» (الرقم بعد اللاتيني لاتينيٌّ بالقاعدة W7)، و«إدارة
  // SSO» يليها «> «Reset Connection»» (خاتمتها بين لاتينيَّين). قِيس في كروم على أزواج القواميس كلها (4,798 زوجًا، وفي الأنماط بالتقاطٍ لاتيني):
  // 38 مكسورة في 36 قيمة (14 كتلة في الوثائق، و6 في المساعدة، و16 نصًّا ونمطًا في claude.ai)، وبعد العلامات 0، ولم ينكسر بها زوجٌ كان سليمًا.
  // فيُحكم كل زوجٍ بترتيبه كما تحكم N0 زوجَ أقواس، ومن زوجٍ مكسور تُضاف علامةٌ واحدة تجعل حكمَي علامتيه واحدًا:
  //   - محتوًى آخرُ قويٍّ فيه لاتيني بعد لاتيني (الفاتحة L والخاتمة R): علامة LRM بعد الخاتمة، فينضمّ الزوج إلى العبارة اللاتينية قبله كما ينضمّ
  //     إليها قوسٌ في موضعه (N0)، فيُرسم «Extensions > Claude > «Open Claude»» مسارًا واحدًا من اليسار؛
  //   - الفاتحة R والخاتمة L (آخرُ قويٍّ في المحتوى لاتينيٌّ يليه لاتيني أو رقمٌ صار لاتينيًّا): علامة RLM بعد الخاتمة، فيبقى الزوج للجملة العربية
  //     كما يبقى لها قوسٌ في موضعه، ويبقى التابع وحدةً بعده؛
  //   - محتوًى أوله لاتيني وآخره عربي بعد لاتيني (الفاتحة L والخاتمة R): علامة RLM قبل الفاتحة.
  // والزوج المتّفق لا يُمسّ: العربي المحتوى (3,367 زوجًا مقيسة لا تقع علامةٌ بجوار واحدٍ منها)، والمختلط المتّفق، واللاتيني بين عربيَّين (يُرسم سليمًا على سطره).
  // والحكم بنموذجٍ مختصر لخوارزمية الاتجاه في فقرةٍ من اليمين (bidiTypes): الحروف والعلامات قوية، والرقم الأوروبي لاتينيٌّ بعد لاتيني (W7) وإلا
  // من اليمين في أثره (W2 وN1)، والعربي-الهندي من اليمين، والأقواس المتزاوجة بحكم N0، والشيفرة المعزولة والرموز النائبة محايدة. ولا يُمسّ نصٌّ
  // فيه علامة عزلٍ أو تضمين، ولا يُستدعى إلا لفقرةٍ من اليمين (startRtl). والعلامات في خانات النص وحدها، والدالة متكافئة التكرار
  var Q_OPEN = String.fromCharCode(0xAB), Q_CLOSE = String.fromCharCode(0xBB), Q_ALM = String.fromCharCode(0x061C);
  var Q_TOK = /<c(\d{1,4})>[\s\S]*?<\/c\1>|<\/?[abisgc]\d{1,4}\/?>/g;
  var Q_PAIR = new RegExp(Q_OPEN + "([^" + Q_OPEN + Q_CLOSE + "]*)" + Q_CLOSE, "g");
  var Q_LETTER = new RegExp("\\p{L}", "u");
  var Q_BR_OPEN = "([{", Q_BR_CLOSE = ")]}";
  // نسخةٌ بالطول نفسه: الشيفرة (ومنها <cN/>) محرفٌ محايد، والرموز مسافات
  function qView(s) { return s.replace(Q_TOK, function (t) { return (/^<c/.test(t) ? PAR_CODE : " ").repeat(t.length); }); }
  // الأنواع المحلولة لمحارف النسخة في فقرةٍ من اليمين: "L" أو "R" لما يحسم المحايدات حوله، وnull للمحايد
  function bidiTypes(v) {
    var n = v.length, T = new Array(n), last = null, i, c, k;
    for (i = 0; i < n; i++) {
      c = v.charAt(i); k = c.charCodeAt(0); T[i] = null;
      if (c === PAR_LRM) T[i] = last = "L";
      else if (c === PAR_RLM || c === Q_ALM) T[i] = last = "R";
      else if ((k >= 0x0660 && k <= 0x0669) || k === 0x066B || k === 0x066C) T[i] = "R";                 // AN
      else if ((k >= 0x30 && k <= 0x39) || (k >= 0x06F0 && k <= 0x06F9)) T[i] = last === "L" ? "L" : "R";  // EN: W7، وإلا W2/N1
      else if (k === 0x060C || k === 0xFEFF || c === PAR_CODE) T[i] = null;                                // الفاصلة العربية (CS) وBOM والشيفرة
      else if (RTL_ONE.test(c)) T[i] = last = "R";
      else if (Q_LETTER.test(c)) T[i] = last = "L";
    }
    // N0: الأقواس المتزاوجة (BD16، بمكدسٍ سقفه 63) بترتيب فاتحاتها — فيها قويٌّ من اليمين ⇒ R؛ وإلا فيها لاتينيٌّ ⇒ سياقُها قبلها (L أو R،
    // والبداية من اليمين)؛ وبلا قويٍّ فيها تبقى محايدة
    var st = [], pairs = [], j, p;
    for (i = 0; i < n; i++) {
      c = v.charAt(i);
      if (Q_BR_OPEN.indexOf(c) >= 0) { if (st.length >= 63) break; st.push(i); }
      else if ((k = Q_BR_CLOSE.indexOf(c)) >= 0) {
        for (j = st.length - 1; j >= 0; j--) if (v.charAt(st[j]) === Q_BR_OPEN.charAt(k)) { pairs.push([st[j], i]); st.length = j; break; }
      }
    }
    pairs.sort(function (a, b) { return a[0] - b[0]; });
    for (p = 0; p < pairs.length; p++) {
      var o = pairs[p][0], z = pairs[p][1], hasL = false, hasR = false, ty = "R";
      for (i = o + 1; i < z; i++) { if (T[i] === "R") hasR = true; else if (T[i] === "L") hasL = true; }
      if (!hasL && !hasR) continue;
      if (!hasR) for (i = o - 1; i >= 0; i--) if (T[i]) { ty = T[i]; break; }
      T[o] = T[z] = ty;
    }
    return T;
  }
  // جولة علامتَي التنصيص: كل زوجٍ مكسور (الأيسر منطقيًّا أولًا) تُضاف له علامته، ثم يُعاد الحكم على النص كلّه — فزوجٌ بعده يرى علامته
  function quotePass(s) {
    for (var round = 0; round < 32; round++) {
      var v = qView(s), T = bidiTypes(v), m, fix = null, i;
      Q_PAIR.lastIndex = 0;
      while ((m = Q_PAIR.exec(v))) {
        var at = m.index, end = at + m[0].length, fi = null, la = null, prev = "R", next = "R";
        for (i = at + 1; i < end - 1; i++) if (T[i]) { if (!fi) fi = T[i]; la = T[i]; }
        if (!fi) continue;   // لا قويَّ في المحتوى: العلامتان وما بينهما محايدٌ واحد مع ما حوله، فتتّفقان
        for (i = at - 1; i >= 0; i--) if (T[i]) { prev = T[i]; break; }
        for (i = end; i < v.length; i++) if (T[i]) { next = T[i]; break; }
        var open = prev === fi ? fi : "R", close = la === next ? la : "R";
        if (open === close) continue;
        fix = open === "R" ? [end, PAR_RLM] : la === "L" ? [end, PAR_LRM] : [at, PAR_RLM];
        break;
      }
      if (!fix) break;
      s = s.slice(0, fix[0]) + fix[1] + s.slice(fix[0]);
    }
    return s;
  }
  // الأقواس (parenPass كما كانت) ثم علامتا التنصيص، وتُعاد الجولتان حتى لا تضيف إحداهما شيئًا: علامة RLM بعد خاتمةٍ يراها قوسٌ بعدها سياقًا من
  // اليمين فيُعلَّم (يلتفّ وحدةً)، وعلامات قوسٍ قبل زوجٍ يراها الزوج. ونصٌّ بلا «» ناتجُه ناتجُ parenPass حرفًا كما كان
  function ltrParens(s, startRtl) {
    var out = parenPass(s, startRtl);
    if (!startRtl || out.indexOf(Q_OPEN) < 0 || out.indexOf(Q_CLOSE) < 0 || !/[A-Za-z]/.test(out) || BIDI_CTL.test(out)) return out;
    for (var r = 0; r < 4; r++) {
      var q = quotePass(out);
      if (q === out) break;
      out = parenPass(q, startRtl);
    }
    return out;
  }
  // ★ (ر12-ب، ٥ جمادى الأولى ١٤٤٨هـ — الفحص الحيّ لـت8، L2) قالبُ كتلةٍ لاتينيٌّ كلُّه يُرسم في فقرةٍ من اليمين بترتيبه كما يُرسم في فقرةٍ من اليسار؟
  // كلُّ محرفٍ فيه غيرُ المسافات في طرفيه يُحسم L بنموذج bidiTypes: أوله حرفٌ لاتيني (لا رقمٌ ولا محايدٌ ولا قوس)، وآخره حرفٌ أو رقمٌ بعد لاتيني
  // أو قوسٌ تحسمه N0 لاتينيًّا («Claude Platform (API)»)، ولا ذرّة (شيفرةٌ أو أيقونة) في طرفيه، ولا حرف من اليمين ولا علامة عزلٍ أو تضمين.
  // فلا يُعدّ آمنًا ما ينتهي بنقطةٍ أو علامة تنصيص («Claude Code.» يُرسم «.Claude Code» في فقرةٍ من اليمين) ولا ما يبدأ برقمٍ أو قوس
  function ltrSafe(tpl) {
    var v = String(tpl).replace(Q_TOK, function (t) { return /^<[cg]/.test(t) ? PAR_CODE : ""; }).replace(/^\s+|\s+$/g, "");
    if (!v || !/[A-Za-z]/.test(v) || RTL_ONE.test(v) || BIDI_CTL.test(v) || v.indexOf(PAR_RLM) >= 0 || v.indexOf(Q_ALM) >= 0) return false;
    var T = bidiTypes(v), nextL = false, i;
    // من الآخر: المحايد آمنٌ إن كان بعده قويٌّ لاتيني (وقبله كذلك، يُفحص من الأول أدناه)
    var after = new Array(v.length);
    for (i = v.length - 1; i >= 0; i--) { after[i] = nextL; if (T[i]) nextL = T[i] === "L"; }
    var prevL = false;
    for (i = 0; i < v.length; i++) {
      if (T[i]) { if (T[i] !== "L") return false; prevL = true; continue; }
      if (!prevL || !after[i]) return false;
    }
    return true;
  }
  // ★ (ر12-ب، ٥ جمادى الأولى ١٤٤٨هـ — ت7 «للاتساق لاحقًا»، L4) نصوص الواجهة (المسار الواحد، bidiWrap) لا تمرّ بـltrMarks (قرار ت7: كانت ستغيّر
  // 87 قيمةً أخرى، منها علامةٌ داخل رمز اختصار)، فبقيت الشرطة المائلة في آخر مقطعٍ لاتيني تُرسم في أوله: «تستخدم تنسيق commands/ القديم» تُرسم
  // «/commands»، و«في bin/، لكن» «/bin»، وعنوانٌ ينتهي بـ«/» في آخر الجملة. فيُطبَّق عليها فرعُ «/» من ذيل LTR_TAIL وحده بشروطه نفسها: علامة
  // LRM بعد الشرطة عند نهاية الوحدة (مسافةٌ يليها غيرُ لاتيني، أو آخر النص، أو ترقيمٌ يليه ذلك)، لا ما يليه حرفٌ عربيٌّ ملاصق («Claude/وحدة
  // التحكّم») ولا داخل مسار («skills/*/SKILL.md») ولا بعد «+» أو «#». قِيس على قواميس الواجهة كلها: 4 قيمٍ تتغيّر، كلُّها هذا العيب
  var LTR_SLASH = new RegExp("([A-Za-z](?:[A-Za-z0-9._\\-/ ]*[A-Za-z0-9])?)(\\/[#+\\/\\[\\]\\\\]*)(?![#+\\/\\[\\]\\\\\\u200E])" +
    "(?=\\s+[^\\sA-Za-z0-9]|\\s*$|[^\\sA-Za-z0-9" + LTR_AR_W + "]+(?:\\s|$|[" + LTR_AR_W + "]))", "g");
  // ★ (مراجعة ر12-ب، ٥ جمادى الأولى ١٤٤٨هـ) إلا مقطعًا صدرُه شرطةٌ مائلة (أو «~/» و«./») لا حرفَ لاتينيًّا قبلها، بل كلمةٌ عربية أو أولُ النص:
  // «انقله إلى /usr/bin/ ثم» — صدرُه محايدٌ يأخذ اتجاه الفقرة كذيله فيُرسمان متناظرَين («/usr/bin/» كما يُقرأ)، والعلامة بعد الذيل وحده كانت
  // تضمّه إلى المقطع دون الصدر فيُرسم «usr/bin//» (ومنه مسارُ مجلدٍ يلتقطه نمطٌ من قيم المستخدم، كـ«عُثر على Git في $1»). فيبقى بلا علامة كما
  // كان. أما صدرٌ بعد حرفٍ لاتيني («Files: /usr/bin/» و«https://…/») فيُحسم لاتينيًّا مع ما قبله، فتُعلَّم شرطته الأخيرة؛ والأرقام بينهما تتبع
  // ما قبلها فتُتخطّى. ولا قيمة كهذه في قواميس الواجهة اليوم: القيم الأربع المتغيّرة كما هي
  function ltrSlash(s) {
    s = String(s);
    if (s.indexOf("/") < 0 || !/[A-Za-z]/.test(s)) return s;
    return s.replace(LTR_SLASH, function (m, a, b, at, str) {
      var h = at, k, c;
      while (h > 0 && "/~.".indexOf(str.charAt(h - 1)) >= 0) h--;
      if (h === at) return a + b + PAR_LRM;
      for (k = h - 1; k >= 0; k--) {
        c = str.charAt(k);
        if (/[A-Za-z]/.test(c)) return a + b + PAR_LRM;
        if (RTL_ONE.test(c)) return m;
      }
      return m;
    });
  }
  function tokStr(t) {
    if (t.t === "o") return "<" + t.k + t.id + ">";
    if (t.t === "c") return "</" + t.k + t.id + ">";
    return t.k === "c" ? "<c" + t.id + ">" + t.body + "</c" + t.id + ">" : "<g" + t.id + "/>";
  }
  // استخراج الكتلة [first..last]: {tpl, fp, toks, slots:[{nodes, raw}], lead, trail, single}.
  // الخانة: عقدُ النص بين عنصرين نائبين متتاليين (texts.length = toks.length + 1).
  // rawOf(عقدة) يعيد أصلها (المحرّك: الإنجليزيَّ لما كتبه هو؛ الحاصد: القيمة نفسها).
  // single: عقدة النص الوحيدة ذات المحتوى إن لم يكن في الكتلة غيرها ولا شيفرة (تُبحث في قاموس الواجهة أولًا).
  // group: صفُّ لافتاتٍ لا جملة — عنصران أو أكثر في المستوى الأعلى ولا نصَّ بينها (ألسنة «cURL/CLI/Python»،
  //        وسوم البطاقات): [عقدةُ كل بندٍ الوحيدة أو null]؛ إن لم تُترجم الكتلة كلّها عُرِّب كل بندٍ وحده.
  // null: لا حرف لاتيني خارج الشيفرة، أو نصٌّ يشبه عنصرًا نائبًا حرفيًّا، أو ★ (ر24-أ، CX-001) في التتابع عنصرٌ محميّ (P) — يُحكم
  // بالعناصر وحدها قبل قراءة أي نص. ★ (ر24-أ، CX-003) ولا سقف طول: كان الوسيط الرابع (max) سقفًا يُسقط الكتلة الطويلة كلّها.
  // التوقيع (first, last, rawOf, memo, P)؛ ورقمٌ في موضع memo (نداءٌ قديم بسقف) يُتجاهل
  function extractBlock(first, last, rawOf, memo, P) {
    rawOf = rawOf || function (t) { return t.nodeValue; };
    if (memo && typeof memo.get !== "function") { memo = null; P = null; }
    if (P && !Array.isArray(P.sels)) P = null;
    if (P) {
      for (var y = first; y; y = y.nextSibling) {
        if (y.nodeType === 1 && shapeOf(y, memo, P) === "x") return null;
        if (y === last) break;
      }
    }
    var slots = [{ nodes: [], raw: "" }], toks = [], n = 0, filled = [], code = false, depth = 0;
    // ★ صفّ لافتاتٍ «متراصّ» وحده (لا بياض بين بنوده ولا على أطرافها): جملةٌ موزّعةٌ على وسومٍ متجاورة
    // («<a>Contact Support</a><span> if you cannot sign in.</span>») ليست لافتات فلا يُعرَّب جزؤها وحده
    var free = false, items = [], item = null, iraw = [], loose = false, wsGap = false;
    function cut(tok) { toks.push(tok); slots.push({ nodes: [], raw: "" }); }
    function visit(x) {
      if (x.nodeType === 3) {
        var s = slots[slots.length - 1], r = rawOf(x) || "";
        s.nodes.push(x); s.raw += r;
        if (depth > 0 && iraw.length) iraw[iraw.length - 1] += r;
        else if (depth === 0 && !/\S/.test(r) && r && items.length) wsGap = true;
        if (/\S/.test(r)) { filled.push(x); if (depth === 0) free = true; else if (item) item.push(x); }
        return;
      }
      if (x.nodeType !== 1) return;
      var k = inlineKind(x, rawOf, memo, P), id = ++n;
      if (depth === 0) { if (wsGap) loose = true; wsGap = false; item = []; items.push(item); iraw.push(""); }
      if (k === "c") {
        // ★ (S6-C) محتوى الذرّة بأصلها (rawOf) لا بقيمتها الحالية: علامةُ ترقيمٍ منفردة في ذرّتها يبدّلها المحرّك عند الكتابة
        // («,» ← «،») فكانت قيمتها الجديدة تغيّر القالب والبصمة في الجولة التالية فتُستعاد الإنجليزية — تقاذف
        var body = collapseWs(rawTextOf(x, rawOf)).trim();
        if (WORD_RE.test(body)) code = true;   // شيفرةٌ حقيقية؛ أيقونةٌ أو فاصلٌ لا يمنع «العقدة الوحيدة»
        var tk = { t: "a", k: "c", id: id, body: body, el: x };
        if (P && shapeOf(x, memo, P) === "k") tk.kept = 1;   // ★ (ر24-ج1) ذرّةٌ ممّا تبقيه الشركة: لا يُبدَّل فيها شيء (punctAtoms)
        cut(tk);
        return;
      }
      if (k !== "p") { cut({ t: "a", k: "g", id: id }); return; }
      var L = BLOCK.PAIRED[tagOf(x)];
      cut({ t: "o", k: L, id: id });
      depth++;
      for (var c = x.firstChild; c; c = c.nextSibling) visit(c);
      depth--;
      cut({ t: "c", k: L, id: id });
    }
    for (var x = first; x; x = x.nextSibling) { visit(x); if (x === last) break; }
    var E = slots.length - 1, texts = [], i;
    for (i = 0; i <= E; i++) texts.push(collapseWs(slots[i].raw));
    texts[0] = texts[0].replace(/^ /, "");
    texts[E] = texts[E].replace(/ $/, "");
    var letters = false;
    for (i = 0; i <= E; i++) {
      if (PH_TEST.test(texts[i])) return null;
      if (/[A-Za-z]/.test(texts[i])) letters = true;
    }
    if (!letters) return null;
    var tpl = texts[0];
    for (i = 0; i < toks.length; i++) {
      if (toks[i].body && PH_TEST.test(toks[i].body)) return null;
      tpl += tokStr(toks[i]) + texts[i + 1];
    }
    return {
      tpl: tpl, fp: fp64("b" + BLOCK.V + "\n" + tpl), toks: toks, slots: slots, texts: texts,
      lead: /^\s*/.exec(slots[0].raw)[0], trail: /\s*$/.exec(slots[E].raw)[0],
      single: filled.length === 1 && !code ? filled[0] : null,
      // بندٌ من عقدةٍ واحدة ⇒ عقدته؛ بندٌ بعقدٍ عدّة فيها حروف ⇒ false (يحتاج ترجمةً ولا يُعرَّب وحده)؛ وإلا null
      group: !free && !loose && items.length >= 2 && !iraw.some(function (t) { return /^\s|\s$/.test(t); }) ? items.map(function (it) {
        if (it.length === 1) return it[0];
        return it.some(function (t) { return /[A-Za-z]/.test(rawOf(t) || ""); }) ? false : null;
      }) : null,
    };
  }
  // تحليل قالبٍ إلى {toks, texts}؛ null إن اختلّ (إغلاقٌ بلا فتح أو متقاطع، رقمٌ مكرّر، ذرّةٌ بغير صيغتها).
  // الشيفرة بصيغتين: الطويلة <cN>محتواها</cN> (المصدر) والقصيرة <cN/> (تُقبل في العربية)
  function parseTemplate(s) {
    s = String(s);
    var re = new RegExp(PH_RE.source, "g"), m, last = 0, texts = [], toks = [], stack = [], ids = {};
    while ((m = re.exec(s))) {
      var close = m[1] === "/", k = m[2], id = +m[3], self = m[4] === "/";
      if (close && self) return null;
      texts.push(s.slice(last, m.index));
      if (!close && ids[id]) return null;
      if (k === "c" && !close && !self) {
        var end = "</c" + m[3] + ">", e = s.indexOf(end, re.lastIndex);
        if (e < 0) return null;
        var body = s.slice(re.lastIndex, e);
        if (PH_TEST.test(body)) return null;
        ids[id] = 1; toks.push({ t: "a", k: "c", id: id, body: collapseWs(body).trim() });
        last = re.lastIndex = e + end.length;
        continue;
      }
      if (self) {
        if (k !== "g" && k !== "c") return null;
        ids[id] = 1; toks.push({ t: "a", k: k, id: id, body: null });
      } else if (!close) {
        if (k === "g" || k === "c") return null;
        ids[id] = 1; stack.push(k + id); toks.push({ t: "o", k: k, id: id });
      } else {
        if (stack.pop() !== k + id) return null;
        toks.push({ t: "c", k: k, id: id });
      }
      last = re.lastIndex;
    }
    if (stack.length) return null;
    texts.push(s.slice(last));
    return { toks: toks, texts: texts };
  }
  // ★ عقد قابلية التمثيل (مراجعة كودكس، المرحلة ٢): هل يُكتب القالب العربي ar في كتلةٍ رموزُها srcToks؟
  // الرموز نفسها عددًا وترتيبًا ونوعًا ورقمًا (فلا نقل ولا حذف ولا إنشاء لعنصر)، ومحتوى الشيفرة إن
  // ذُكر هو نفسه، ولا نصَّ في خانةٍ لا عقدة نصٍّ فيها (canHold(i)). يُرجع نصوص الخانات أو null.
  function fitTemplate(srcToks, ar, canHold) {
    var a = parseTemplate(ar);
    if (!a || a.toks.length !== srcToks.length) return null;
    for (var i = 0; i < srcToks.length; i++) {
      var x = srcToks[i], y = a.toks[i];
      if (x.t !== y.t || x.k !== y.k || x.id !== y.id) return null;
      if (x.k === "c" && y.body !== null && y.body !== x.body) return null;
    }
    for (var j = 0; j < a.texts.length; j++) if (/\S/.test(a.texts[j]) && !canHold(j)) return null;
    return a.texts;
  }
  // كتابات الكتلة: [[عقدة، قيمة]…] أو null إن لم يصلح القالب. الخانة كلها في أول عقدها وما بعدها
  // يُفرَّغ، ومسافةُ صدر الكتلة وعجزها الأصليتان تبقيان
  function blockWrites(ex, ar) {
    var texts = fitTemplate(ex.toks, ar, function (i) { return ex.slots[i].nodes.length > 0; });
    if (!texts) return null;
    var out = [], E = ex.slots.length - 1;
    for (var i = 0; i <= E; i++) {
      var nodes = ex.slots[i].nodes;
      if (!nodes.length) continue;
      var v = texts[i];
      if (i === 0) v = ex.lead + v.replace(/^\s+/, "");
      if (i === E) v = v.replace(/\s+$/, "") + ex.trail;
      out.push([nodes[0], v]);
      for (var j = 1; j < nodes.length; j++) out.push([nodes[j], ""]);
    }
    return out;
  }
  // تحقّقُ دفعةٍ بلا DOM (أدوات البناء): القالب العربي صالحٌ لمصدره؟ خانةٌ فارغةٌ في المصدر لا عقدة لها
  function checkBlock(src, ar) {
    var s = parseTemplate(src);
    if (!s) return "قالب المصدر مختلّ";
    if (!parseTemplate(ar)) return "رموز الترجمة مختلّة (رمزٌ بلا إغلاق، أو إغلاقٌ متقاطع، أو رقمٌ مكرّر)";
    var t = fitTemplate(s.toks, ar, function () { return true; });
    if (!t) return "الرموز لا تطابق الأصل عددًا أو ترتيبًا أو نوعًا — انسخها كما في الأصل وبترتيبها";
    for (var j = 0; j < t.length; j++) {
      if (!/\S/.test(t[j]) || s.texts[j] !== "") continue;
      if (j === 0) return "لا يُكتب نصٌّ قبل " + tokStr(s.toks[0]) + " لأن الأصل يبدأ به (لا موضع للنص هناك)";
      if (j === t.length - 1) return "لا يُكتب نصٌّ بعد " + tokStr(s.toks[j - 1]) + " لأن الأصل ينتهي به (لا موضع للنص هناك)";
      return "لا يُكتب نصٌّ بين " + tokStr(s.toks[j - 1]) + " و" + tokStr(s.toks[j]) + " لأنهما متلاصقان في الأصل";
    }
    return null;
  }
  // بصمة 64 بتًا: مساران 32 بتًا ببذرتين (خلطُ cyrb53) — 16 خانةً ست عشرية
  function fp64(str) {
    str = String(str);
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0, ch; i < str.length; i++) {
      ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
    h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
    h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ("0000000" + (h2 >>> 0).toString(16)).slice(-8) + ("0000000" + (h1 >>> 0).toString(16)).slice(-8);
  }
  function blockFp(tpl) { return fp64("b" + BLOCK.V + "\n" + tpl); }
  // ★★ (ت20-11-ج، ٢٣ جمادى الآخرة ١٤٤٨هـ — القرارات 188 و189 و190، ملحق ت20-11 (ح)) مدخل الرسالة الموسومة كاملة: الجدول "tagged" في ar.json.
  // رسائل claude.ai التي ينقل فيها الرسمي كلمةً عبر حدّ وسمٍ (من داخل <b> أو رابطٍ أو <code> إلى خارجه أو العكس) أو يلصق كلمتين أو يفصلهما عند الحدّ
  // لا يعطيها حرفيُّ المقطع (عقدة نصٍّ وحدها) دون أن يُسقط كلمةً أو يكرّرها في مقطعٍ آخر مشترك. فتُطلب الكتلة كلُّها (وضع الكتلة: blockOwner
  // وblockBounds وextractBlock بحماية blockProt قبل قراءة أي نص) بمفتاحٍ واحد، وتُكتب خانةٌ عربية لكل عقدة نص (لا innerHTML، ولا مساس بعنصرٍ ولا سمة).
  // الصيغة (ar.json ‏tagged: { "<المفتاح>": "<القيمة>" }):
  //   المفتاح: نصُّ الرسالة الإنجليزي كما تعرضه الصفحة، والوسوم علاماتٌ مرقّمة بترتيب ظهورها كما يرقّمها extractBlock: ‎⟦N⟧…⟦/N⟧‎ لعنصرٍ سطري،
  //     و‎⟦N⟧نصّها⟦/N⟧‎ لذرّة شيفرة (نصُّها ثابتٌ لا يُكتب، ويجب أن يبقى هو هو في القيمة)، و‎⟦N/⟧‎ لذرّةٍ بلا نص (أيقونة)؛ والمسافات مطبَّعة كما يطبّعها
  //     المحرّك (البياض مسافةٌ واحدة، ولا مسافة في أول الكتلة ولا آخرها) — فهو قالب extractBlock بلا حرف النوع (tagKeyOf).
  //   القيمة: العربية بالعلامات نفسها عددًا وترتيبًا، والمسافات على الحدّ منها هي؛ وخانةٌ فارغة تُكتب فراغًا (تبقى عقدتها).
  //   الرموز: خانةٌ تحمل متغيّرًا تُكتب ‎{اسم:num}‎ (عدد) و‎{اسم:date}‎ (تاريخ إنجليزي ← اليوم والشهر العربي والسنة) و‎{اسم:token}‎ (رمزٌ بلا بياض)
  //     و‎{اسم:word}‎ (حتى أربعة رموز) — رموز manual-patterns — و‎{اسم:pl-zero|pl-one|pl-two|pl-few|pl-many|pl-other}‎ لعدد جمعٍ داخل الرسالة بأرقام
  //     قسمه العربي وحدها (CAT_RE في merge-icu)؛ ولا التقاطٌ حرّ. وكل رمزٍ في القيمة رمزٌ في المفتاح باسمه ونوعه.
  //   ★ (هـ2-ب2، ٢٥ جمادى الآخرة ١٤٤٨هـ) ونوعان تُعرَّب قيمتهما ولا تُنسخ: ‎{اسم:time}‎ وقتٌ أو وقتٌ نسبيٌّ ماضٍ بآلة %R نفسها (res.R، timeGet:
  //     الساعة بص/م القاموس، و«N <وحدة> ago» بمدخل الجمع القائم، والكلمات المغلقة بمفتاحها الحرفي)، و‎{اسم:lit}‎ نصٌّ إلى ثمانية رموز يُطلب مفتاحًا
  //     حرفيًّا في القاموس كـ%T (res.T، litLookup). وما لا مدخل له لا يطابق به المدخلُ (يُجرَّب التالي، ثم المقاطع)، فلا تُكتب قيمةٌ إنجليزية داخل العربية.
  // البناء (build.mjs) يرفض المدخل المختلّ (taggedCheck) ويشحن فهرسًا في dictionary.js وحده (taggedIndex): البصمة للمفتاح الثابت، وقائمةً لذي الرموز،
  // ومقاطع المفاتيح الثابتة (frag) مرشِّحًا رخيصًا: لا تُستخرج كتلةٌ إلا لعقدةٍ نصُّها مقطعٌ من مفتاح.
  var TAG_MARK = /⟦(\/?)(\d{1,4})(\/?)⟧/g, TAG_TOKEN = /\{([A-Za-z_$][\w$]*):(num|date|token|word|time|lit|wday|pl-(?:zero|one|two|few|many|other))\}/g;
  var TAG_TOKEN_ANY = /\{[^{}\s]*:[^{}\s]*\}/;
  var TAG_CAT = {
    zero: "0", one: "1", two: "2",
    few: "(?:[3-9]|(?:[1-9]\\d*)?10|[1-9]\\d*0[3-9])",
    many: "(?:[1-9]\\d*)?(?:1[1-9]|[2-9]\\d)",
    other: "[1-9]\\d*0[0-2]",
  };
  var TAG_MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec";
  var TAG_SHAPE = {
    num: "(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)",
    date: "((?:" + TAG_MONTHS + ") \\d{1,2}(?:, \\d{4})?)",
    token: "([^\\s⟦⟧]+)",
    word: "([^\\s⟦⟧]+(?:\\s[^\\s⟦⟧]+){0,3}?)",
    // ★ (هـ2-ب2) أشكال %R المغلقة وحدها (TIME_CLOCK وTIME_AGO وTIME_WORD، ومعها صيغة أداة التنكير TIME_ART منذ هـ5-أ)، والبياض في المفتاح مسافةٌ واحدة؛ والقيمة تُعرَّب بـres.R. ومعها ساعة
    // الأربع والعشرين بلا حرف («15:45»، TAG_TIME24) تُكتب كما هي، والتاريخ بأسماء الشهور بآلة النوع date (اليوم والشهر العربي والسنة، res.M): كانت
    // ‎{time:word}‎ تنسخهما، فلا ينقص بالنوع الجديد ما كان يطابق، ولا تبقى قيمةٌ إنجليزية داخل العربية
    time: "(\\d{1,2}(?::\\d{2})?\\s?(?:AM|PM)|\\d{1,2}:\\d{2}(?::\\d{2})?|\\d+ (?:second|minute|hour|day|week|month|year)s? ago|a (?:second|minute|day|week|month|year) ago|an hour ago|just now|now|today|yesterday|(?:" + TAG_MONTHS + ") \\d{1,2}(?:, \\d{4})?)",
    // ★ (هـ2-ب2) نصٌّ إلى ثمانية رموز، والحارس مفتاحه في القاموس (res.T) لا شكله
    lit: "([^\\s⟦⟧]+(?:\\s[^\\s⟦⟧]+){0,7}?)",
    // ★ (هـ2-ب3، ٢٥ جمادى الآخرة ١٤٤٨هـ) اسم يومٍ من أيام الأسبوع بالجدول المغلق (PAT_MAPS.W، رمز القالب %W): يُعلنه النهائي في الحقل wday، والقيمة
    // تُعرَّب بـres.W، وما ليس اسم يومٍ فيه لا يطابق به المدخل — كانت ‎{day:word}‎ تنسخ اسم اليوم إنجليزيًّا داخل العربية
    wday: "(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Wed|Thu|Fri|Sat|Sun)",
  };
  var TAG_TIME24 = /^\d{1,2}:\d{2}(?::\d{2})?$/;
  // التاريخ الإنجليزي بأسماء الشهور ← اليوم والشهر العربي (res.M) والسنة، أو undefined (للنوعين date وtime)
  function tagDateAr(raw, res) {
    var d = /^(\S+) (\d{1,2})(?:, (\d{4}))?$/.exec(String(raw)), mo = d && res && typeof res.M === "function" ? res.M(d[1]) : undefined;
    return typeof mo === "string" ? d[2] + " " + mo + (d[3] ? " " + d[3] : "") : undefined;
  }
  // قالب extractBlock ← المفتاح: حرف النوع يسقط (الوسم في الكتالوج لا يعرف أيَّ عنصرٍ يرسمه الموقع)، والشيفرة بنصّها
  function tagKeyOf(tpl) {
    return String(tpl).replace(/<c(\d{1,4})>([\s\S]*?)<\/c\1>/g, "⟦$1⟧$2⟦/$1⟧").replace(PH_RE, function (m, cl, k, id, self) {
      return self ? "⟦" + id + "/⟧" : cl ? "⟦/" + id + "⟧" : "⟦" + id + "⟧";
    });
  }
  // تسلسل العلامات: [[نوع، رقم]…] ("o" فتح، "c" إغلاق، "a" ذرّة) أو null إن اختلّ (إغلاقٌ بلا فتح أو متقاطع، أو رقمٌ مكرّر، أو ترقيمٌ لا يتبع الظهور)
  function tagMarks(s) {
    var re = new RegExp(TAG_MARK.source, "g"), m, out = [], stack = [], seen = {}, next = 1;
    while ((m = re.exec(String(s)))) {
      var id = +m[2];
      if (m[1] && m[3]) return null;
      if (m[3]) { if (seen[id] || id !== next) return null; seen[id] = 1; next++; out.push(["a", id]); }
      else if (!m[1]) { if (seen[id] || id !== next) return null; seen[id] = 1; next++; stack.push(id); out.push(["o", id]); }
      else { if (stack.pop() !== id) return null; out.push(["c", id]); }
    }
    return stack.length ? null : out;
  }
  function tagTokens(s) {
    var re = new RegExp(TAG_TOKEN.source, "g"), m, out = [];
    while ((m = re.exec(String(s)))) out.push([m[1], m[2]]);
    return out;
  }
  // المقاطع الثابتة للمفتاح: نصُّ كل خانةٍ بلا رمز فيها حرف (مطبَّعًا كمفتاح العقدة) — مرشِّح المحرّك
  function taggedFrags(key) {
    var out = [];
    String(key).split(/⟦\/?\d{1,4}\/?⟧/).forEach(function (t) {
      t = t.replace(/\s+/g, " ").trim();
      if (t && /[A-Za-z]/.test(t) && !TAG_TOKEN_ANY.test(t) && out.indexOf(t) < 0) out.push(t);
    });
    return out;
  }
  // null: سليم؛ وإلا السبب
  function taggedCheck(key, value) {
    if (typeof key !== "string" || !key.trim()) return "مفتاحٌ فارغ";
    if (typeof value !== "string") return "قيمةٌ ليست نصًّا";
    if (key !== key.replace(/\s+/g, " ").replace(/^ /, "").replace(/ $/, "")) return "مفتاحٌ غير مطبَّع (بياضٌ مزدوج أو في الطرفين)";
    var a = tagMarks(key), b = tagMarks(value);
    if (!a) return "علامات المفتاح مختلّة";
    if (!a.length) return "مفتاحٌ بلا علامة";
    if (!b) return "علامات القيمة مختلّة";
    if (a.length !== b.length) return "عدد العلامات يختلف بين المفتاح والقيمة";
    for (var i = 0; i < a.length; i++) if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return "ترتيب العلامات يختلف بين المفتاح والقيمة";
    var strip = function (s) { return String(s).replace(new RegExp(TAG_TOKEN.source, "g"), ""); };
    if (TAG_TOKEN_ANY.test(strip(key)) || TAG_TOKEN_ANY.test(strip(value))) return "رمزٌ مجهول";
    // ★ (مراجع ت20-11-ج) متغيّرٌ بلا نوع (‎{name}‎ كما في ICU) لا يُقبل نصًّا حرفيًّا: كان يمرّ فلا يطابق أبدًا
    if (/\{[A-Za-z_$][\w$]*\}/.test(strip(key)) || /\{[A-Za-z_$][\w$]*\}/.test(strip(value))) return "متغيّرٌ بلا نوع";
    if (/[⟦⟧]/.test(key.replace(new RegExp(TAG_MARK.source, "g"), "")) || /[⟦⟧]/.test(value.replace(new RegExp(TAG_MARK.source, "g"), ""))) return "علامةٌ مختلّة";
    // ★ (ت20-15، الجزء الخامس) الرمز المكرّر في المفتاح باسمه ونوعه نفسيهما (كمضيفٍ يُذكر مرّتين في الرسالة) يُقبل: يُطابَق الثاني بإحالةٍ إلى الأول
    // (taggedCompile)، فلا تطابق الكتلة إلا إن كانت القيمتان واحدة. ويبقى مرفوضًا بنوعٍ آخر، وكلُّ تكرارٍ لرمز جمعٍ (pl-*)
    var kt = tagTokens(key), vt = tagTokens(value), kmap = {};
    for (var j = 0; j < kt.length; j++) {
      if (kmap[kt[j][0]] && (kmap[kt[j][0]] !== kt[j][1] || kt[j][1].indexOf("pl-") === 0)) return "رمزٌ مكرّر في المفتاح";
      kmap[kt[j][0]] = kt[j][1];
    }
    for (var k = 0; k < vt.length; k++) if (kmap[vt[k][0]] !== vt[k][1]) return "رمزٌ في القيمة ليس في المفتاح باسمه ونوعه";
    // ★ (هـ4-هـ) ومفتاحٌ بلا مقطعٍ ثابتٍ بحرف خارج الرموز يُقبل إن كان له مقطعٌ ثابتٌ طويل بين رمزين (taggedMid): هو مرشِّحه
    if (!taggedFrags(key).length && !taggedMid(key)) return "لا مقطعَ ثابتًا بحرفٍ في المفتاح (لا مرشِّح)";
    return null;
  }
  // ★ (ت20-11-د، قرار المنسّق (م)) مقاطع المرشِّح لكل مفتاح، تُختار هنا في البناء: أطول مقطعٍ ثابتٍ فيه وحده إن كان من أربعة أحرفٍ فأكثر؛ فلا تُستخرج
  // كتلةٌ لكلمةٍ قصيرةٍ شائعة من المفتاح (In وuse وand…) كانت تمرّ إلى blockOwner وextractBlock في كل دفعة. والكتلة تُطابق متى بلغ المرورُ عقدةَ ذلك
  // المقطع (يمرّ المحرّك على عقد الكتلة كلها)، وما كُتب قبلها بالحرفي يُعاد كتابته بالجدول. ومفتاحٌ مقاطعه كلها دون أربعة أحرف (0 من 262 عند
  // ت20-11-د) يبقى مرشِّحه مقاطعَه كلها كما كان. والعقدة الجديدة في كتلةٍ مكتوبة يمرّرها المحرّك بعضوية التتابع (tgRun)، لا بالمقطع.
  // ★ (ت20-15، الجزء الخامس) ولا يُختار المقطعُ الأطول إن كان بلا بياضٍ وفيه علامةُ شيفرة (مسارٌ أو ملفٌّ نقطيّ أو خيار: ‎~/.bashrc‎): فقد يكون
  // نصَّ ذرّة <code> لا يمرّ عليها المحرّك، فلا يبلغ المرورُ عقدتَه أبدًا ويموت المدخل. ومفتاحٌ مقاطعه كلها كذلك يبقى مرشِّحه مقاطعَه كلها
  var TAG_TRIG_MIN = 4, TAG_CODEY = /^(?=\S*(?:[\/\\~=_`]|\.[A-Za-z]|^-))\S+$/;
  function taggedTriggers(key) {
    var f = taggedFrags(key), best = "";
    f.forEach(function (x) { if (x.length > best.length && !TAG_CODEY.test(x)) best = x; });
    return best.length >= TAG_TRIG_MIN ? [best] : f;
  }
  // ★★ (هـ4-هـ، ٢٦ جمادى الآخرة ١٤٤٨هـ — بقايا هـ2-ب3) المرشِّح على مقطعٍ ثابتٍ بين رمزين (mid). مقطعُ المرشِّح عقدةُ نصٍّ نصُّها هو هو، فالخانة التي
  // فيها رمزٌ (‎" on {host} from asking … ask {host}’s …"‎) لا تعطي مرشِّحًا، فبقي للمفتاح الكلمةُ الأولى («Stop»: زرٌّ شائع يستخرج كتلته في كل دفعة)
  // أو لا شيء (‎"⟦1⟧{person} loses access⟦/1⟧, because they aren’t in {name}."‎ رفضه taggedCheck). فالمقطع الثابت الأطول داخل خانةٍ فيها رمز، إن بلغ
  // TAG_MID_MIN حرفًا وفيه حرف، يكون مرشِّح المفتاح حين لا مقطعَ ثابتًا له أو كان أطولُ مقاطعه دون TAG_MID_PREF: يحمله الفهرس في mid، ويسأل عنه المحرّك
  // بـtagMidHit (احتواءٌ في النص المطبَّع) لعقدةٍ ليس نصُّها مقطعًا في frag. وما سوى ذلك كما كان (مرشِّح المداخل القائمة الأخرى لا يتغيّر: 1 من 338)
  var TAG_MID_MIN = 12, TAG_MID_PREF = 8;
  function taggedMid(key) {
    var best = "", tok = new RegExp(TAG_TOKEN_ANY.source);
    String(key).split(/⟦\/?\d{1,4}\/?⟧/).forEach(function (t) {
      if (!tok.test(t)) return;
      t.split(new RegExp(TAG_TOKEN_ANY.source)).forEach(function (x) {
        x = x.replace(/\s+/g, " ").trim();
        if (x.length > best.length && /[A-Za-z]/.test(x)) best = x;
      });
    });
    return best.length >= TAG_MID_MIN ? best : "";
  }
  // مرشِّح المدخل في الفهرس: {frag: [مقاطع]} أو {mid: مقطع}
  function taggedTrigger(key) {
    var f = taggedTriggers(key), m = taggedMid(key), top = 0;
    f.forEach(function (x) { if (x.length > top) top = x.length; });
    return m && top < TAG_MID_PREF ? { frag: [], mid: m } : { frag: f, mid: "" };
  }
  // فهرس البناء: {v, fp: {بصمة: قيمة}, typed: [[مفتاح، قيمة]…], frag: {مقطع: 1}[, mid: {مقطع: 1}]} — frag مقاطع المرشِّح (taggedTriggers)،
  // وmid مقاطعه بين رمزين (taggedTrigger، هـ4-هـ)، ولا يُكتب الحقل إن لم يكن فيه شيء
  var TAG_V = 1;
  function taggedFp(key) { return fp64("t" + TAG_V + "\n" + key); }
  function taggedIndex(table) {
    var out = { v: TAG_V, fp: {}, typed: [], frag: {} };
    Object.keys(table || {}).sort().forEach(function (k) {
      var v = table[k];
      if (taggedCheck(k, v) !== null) return;
      if (tagTokens(k).length) out.typed.push([k, v]); else out.fp[taggedFp(k)] = v;
      var tr = taggedTrigger(k);
      tr.frag.forEach(function (f) { out.frag[f] = 1; });
      if (tr.mid) (out.mid || (out.mid = {}))[tr.mid] = 1;
    });
    return out;
  }
  // ★ (هـ7، ١٣ رجب ١٤٤٨هـ) مدخلٌ ذو رموز: تعبيرُه (re) ورموزُه (toks) تُبنى عند أول سؤالٍ عنه، ومعه نصُّه الثابت قبل أول رمزٍ وبعد آخر رمز (pre، suf):
  // مفتاحٌ لا يبدأ بالأول أو لا ينتهي بالثاني لا يُشغَّل عليه التعبير (taggedFind1). كانت التعابير كلها تُبنى في كل تحميلٍ وتُشغَّل على كل كتلةٍ مرشَّحة
  function TagTyped(k, v) {
    var m, rx = new RegExp(TAG_TOKEN.source, "g"), first = -1, last = 0;
    while ((m = rx.exec(k))) { if (first < 0) first = m.index; last = rx.lastIndex; }
    this.k = k; this.v = v; this.pre = first < 0 ? k : k.slice(0, first); this.suf = first < 0 ? "" : k.slice(last); this.c = null;
  }
  TagTyped.prototype.may = function (key) {
    return key.length >= this.pre.length + this.suf.length && key.lastIndexOf(this.pre, 0) === 0 &&
      (!this.suf || key.indexOf(this.suf, key.length - this.suf.length) === key.length - this.suf.length);
  };
  function tagTypedOf(e) {
    if (e.c) return e.c;
    var k = e.k, toks = [], re = "^", last = 0, m, rx = new RegExp(TAG_TOKEN.source, "g"), grp = {};
    while ((m = rx.exec(k))) {
      re += escapeRe(k.slice(last, m.index));
      // الرمز المكرّر (taggedCheck: الاسم والنوع نفسهما) إحالةٌ إلى مجموعة أوّل ظهورٍ له، لا مجموعةٌ جديدة: فتبقى toks[j] للمجموعة j+1
      // ★ (مراجع ت20-15، الجزء الخامس) الإحالة في مجموعةٍ غير ملتقِطة: فلا يلتصق بها رقمٌ حرفيٌّ بعدها (‎\\15‎ ← هروبٌ ثُماني بلا راية u، فلا تطابق أبدًا)
      if (hasOwn(grp, m[1])) re += "(?:\\" + grp[m[1]] + ")";
      else {
        re += m[2].indexOf("pl-") === 0 ? "(" + TAG_CAT[m[2].slice(3)] + ")" : TAG_SHAPE[m[2]];
        toks.push([m[1], m[2]]);
        grp[m[1]] = toks.length;
      }
      last = rx.lastIndex;
    }
    re += escapeRe(k.slice(last)) + "$";
    e.c = { re: null, toks: toks };
    try { e.c.re = new RegExp(re); } catch (x) {}
    return e.c;
  }
  Object.defineProperty(TagTyped.prototype, "re", { get: function () { return tagTypedOf(this).re; } });
  Object.defineProperty(TagTyped.prototype, "toks", { get: function () { return tagTypedOf(this).toks; } });
  // المداخل التي قد تطابق مفتاحًا بهذا المحرف الأول، بترتيبها: ما نصُّه الثابت يبدأ به وما يبدأ برمز. تُحفظ للمحرف
  function tagTypedFor(C, key) {
    var ch = key.charAt(0), by = C.by || (C.by = new Map()), l = by.get(ch);
    if (!l) { l = C.typed.filter(function (e) { return !e.pre || e.pre.charAt(0) === ch; }); by.set(ch, l); }
    return l;
  }
  // للمحرّك والأدوات: الفهرس المشحون ← {fp, typed: [{re, toks, v}], frag}
  function taggedCompile(idx) {
    if (!idx || typeof idx !== "object" || idx.v !== TAG_V) return null;
    var typed = (idx.typed || []).map(function (e) { return new TagTyped(e[0], e[1]); });
    var frag = Object.create(null);
    for (var f in idx.frag || {}) if (hasOwn(idx.frag, f)) frag[f] = 1;
    var mid = [];
    for (var g in idx.mid || {}) if (hasOwn(idx.mid, g) && g) mid.push(g);
    return { fp: idx.fp || {}, typed: typed, frag: frag, mid: mid };
  }
  function tagFrag(raw) { return String(raw || "").replace(/\s+/g, " ").trim(); }
  // ★ (هـ4-هـ) النص المطبَّع (tagFrag) يحتوي مقطعًا بين رمزين من الفهرس (mid)؟ لا شيء في الفهرس ⇒ false بلا عمل
  function tagMidHit(C, s) {
    var m = C && C.mid;
    if (!m || !m.length) return false;
    for (var i = 0; i < m.length; i++) if (s.length >= m[i].length && s.indexOf(m[i]) >= 0) return true;
    return false;
  }
  // المفتاح ← القيمة العربية بعلاماتها ورموزها معوَّضة، أو null. res: مُحلِّلات المحرّك (الشهر من res.M)
  // ★ (مراجع ت20-11-ج) العدد بفاصلة الآلاف كما تكتبه الصفحة («1,000 files»، ‎#‎ الجمع في en-US): رموز pl-* أرقامٌ وحدها، فكان المدخل يُخفق عند
  // 1,000 فأكثر فتعود الكتلة إلى المقاطع. فبعد إخفاق المفتاح نفسه يُطلب بأعدادٍ بلا فاصلة ويُعاد كل عددٍ في الناتج إلى صورته (القرار 142، degroupDigits)
  function taggedFind(C, key, res) {
    var r = taggedFind1(C, key, res);
    if (r !== null) return r;
    var dg = C ? degroupDigits(key) : null;
    return dg ? regroupDigits(taggedFind1(C, dg.key, res), dg) : null;
  }
  function taggedFind1(C, key, res) {
    if (!C) return null;
    var fk = taggedFp(key), fv = hasOwn(C.fp, fk) ? C.fp[fk] : undefined;
    if (typeof fv === "string") return fv;
    for (var i = 0, TY = tagTypedFor(C, key); i < TY.length; i++) {
      var e = TY[i], m = e.may(key) && e.re ? e.re.exec(key) : null;
      if (!m) continue;
      var vals = {}, bad = false;
      for (var j = 0; j < e.toks.length; j++) {
        var raw = m[j + 1], t = e.toks[j][1];
        if (t === "date") {
          var dv = tagDateAr(raw, res);
          if (typeof dv !== "string") { bad = true; break; }
          vals[e.toks[j][0]] = dv;
        } else if (t === "wday") {
          // ★ (هـ2-ب3) اسم اليوم بـres.W (الجدول المغلق نفسه لـ%W)؛ وما لا يعرفه الجدول لا يطابق به هذا المدخل
          var wv = res && typeof res.W === "function" ? res.W(raw) : undefined;
          if (typeof wv !== "string" || !wv) { bad = true; break; }
          vals[e.toks[j][0]] = wv;
        } else if (t === "time" || t === "lit") {
          // ★ (هـ2-ب2) الوقت بـres.R والنصّ بـres.T (مُحلِّلات المحرّك نفسها لـ%R و%T)؛ وما لا مدخل له لا يطابق به هذا المدخل
          var fn = res && typeof res[t === "time" ? "R" : "T"] === "function" ? res[t === "time" ? "R" : "T"] : null, tv = fn ? fn(raw) : undefined;
          if ((typeof tv !== "string" || !tv) && t === "time") tv = TAG_TIME24.test(raw) ? raw : tagDateAr(raw, res);
          if (typeof tv !== "string" || !tv) { bad = true; break; }
          vals[e.toks[j][0]] = tv;
        } else vals[e.toks[j][0]] = raw;
      }
      if (bad) continue;
      return e.v.replace(new RegExp(TAG_TOKEN.source, "g"), function (x, n) { return hasOwn(vals, n) ? vals[n] : x; });
    }
    return null;
  }
  // القيمة بعلاماتها ← قالب الكتلة بأنواع رموزها في الصفحة (extractBlock toks)، أو null إن لم تقابل علامةٌ رمزها
  function taggedTpl(toks, value) {
    var by = {};
    for (var i = 0; i < toks.length; i++) if (toks[i].t !== "c") by[toks[i].id] = toks[i];
    var bad = false;
    var out = String(value).replace(new RegExp(TAG_MARK.source, "g"), function (m, cl, id, self) {
      var t = by[+id];
      if (!t) { bad = true; return m; }
      if (self) { if (t.t !== "a") bad = true; return t.k === "c" ? "<c" + id + "/>" : "<g" + id + "/>"; }
      if (t.t === "a") { if (t.k !== "c") bad = true; return cl ? "</c" + id + ">" : "<c" + id + ">"; }
      return cl ? "</" + t.k + id + ">" : "<" + t.k + id + ">";
    });
    return bad ? null : out;
  }
  // كتابات الكتلة الموسومة: كـblockWrites، ويُرفض كذلك بياضٌ في خانةٍ لا عقدة فيها (كان يُسقط فتلتصق كلمتان) ⇒ [[عقدة، قيمة]…] أو null
  function taggedWrites(ex, tpl) {
    var texts = fitTemplate(ex.toks, tpl, function (i) { return ex.slots[i].nodes.length > 0; });
    if (!texts) return null;
    for (var j = 0; j < texts.length; j++) if (texts[j] !== "" && !ex.slots[j].nodes.length) return null;
    return blockWrites(ex, tpl);
  }
  // النص الموصول لقيمةٍ (أو مفتاح) كما تعرضه الصفحة بعد الكتابة: العلامات تسقط ونصُّ الشيفرة يبقى
  function taggedJoin(s) { return String(s).replace(new RegExp(TAG_MARK.source, "g"), ""); }
  // مفتاح الصفحة لقطعة المتون: مقالات Intercom ومجموعاتها برقمها (العنوان المقروء يتغيّر والرقم ثابت)،
  // وما سواها مسارها القانوني: بلا شرطةٍ ختامية، و«…/index» الختامية مسارُ أبيها.
  // ★ (مراجعة القيود لوثائق Claude Code، ١٦ ربيع الآخر ١٤٤٨هـ) فهرس llms.txt يذكر ‎/docs/en/whats-new/index‎ والموقع
  // (الرابط القانوني والشريط وخريطة الموقع) ‎/docs/en/whats-new‎ — فكانت متون الصفحة تُحصد بمفتاحٍ لا يطلبه المحرّك أبدًا.
  // والمفتاح واحدٌ للصفحة أيًّا كان العنوان الذي فُتحت به، في الحاصد والبناء والمحرّك والعامل (والمفتاح القانوني يعود نفسه)
  // ★ (S7-B، ٢١ ربيع الآخر ١٤٤٨هـ) meta.pageAlias: مساراتٌ عدّة لصفحةٍ واحدة — صفحات SDK في مرجع الوثائق (‎/docs/en/api/python/…‎
  // و‎…/http/…‎) نصوصُ ما نترجمه فيها نصوصُ الصفحة القانونية حرفًا بحرف، فمفتاحها مفتاحُها وقطعتها قطعتها (تعبيرٌ يتعذّر بناؤه يُتجاهل)
  function pageKey(meta, pathname) {
    var p = String(pathname || "/").replace(/\/+$/, "") || "/";
    if (meta && meta.intercom) {
      var m = /\/(articles|collections)\/(\d+)/.exec(p);
      if (m) return m[1].charAt(0) + "/" + m[2];
    }
    var al = meta && Array.isArray(meta.pageAlias) ? meta.pageAlias : [];
    for (var i = 0; i < al.length; i++) {
      if (!al[i] || typeof al[i].re !== "string") continue;
      try { p = p.replace(new RegExp(al[i].re), typeof al[i].to === "string" ? al[i].to : ""); } catch (e) {}
    }
    return p.replace(/\/index$/, "") || "/";
  }
  function shardOf(pk) { return fp64("page\n" + pk); }
  // حاصد الكتل: يمشي تحت body (meta.bodySel) كما يمشي المحرّك ويستخرج كل كتلةٍ مرّةً بالتطبيع نفسه.
  // يُرجع [{fp, tpl, single, group}] بترتيب الوثيقة؛ single: نصُّ عقدةٍ وحيدة (قاموس الواجهة يسبق فيه)،
  // group: نصوص بنود صفِّ اللافتات (تُعرَّب بندًا بندًا بقاموس الواجهة إن لم تُترجم الكتلة كلّها)
  // ★ (ر24-أ، ٨ جمادى الأولى ١٤٤٨هـ — مراجعة Codex) بلا سقف طول (CX-003: كان opts.max يُسقط ما فوق 4,000 فلا يدخل الحصاد ولا الشمول)،
  // وبالحماية نفسها التي يكتب بها المحرّك (CX-001): opts.chat (محدِّدات المحادثة، كحاصد DOM) وopts.skip، وقابل التحرير — جذرٌ تحت محميّ
  // يُترك كلّه، والعنصر المحميّ يُرفض قبل قراءة نصّه، وتتابعٌ فيه محميٌّ يُترك كلّه. فلا يُقرأ من المحميّ نصٌّ أبدًا
  // ★ (ر24-ج1) وopts.keep (SHARED.harvestKeep كالمحرّك): ما تبقيه الشركة من skip ذرّةٌ داخل التتابع لا رفضٌ له. وبلا keep فالمستثنى كلُّه محتوى مستخدم
  function harvestBlocks(doc, opts) {
    opts = opts || {};
    var R = DOM_RULES, skip = opts.skip || null, out = [], seen = new Set();
    if (!opts.body || !doc || !doc.querySelectorAll) return out;
    var P = blockProt(skip, !!opts.chat, opts.keep || null), memo = new WeakMap();
    var roots = Array.prototype.slice.call(doc.querySelectorAll(opts.body));
    var NF = (doc.defaultView && doc.defaultView.NodeFilter) || { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 };
    for (var r = 0; r < roots.length; r++) {
      if (protAbove(roots[r], P) || keptAbove(roots[r], P)) continue;
      var tw = doc.createTreeWalker(roots[r], NF.SHOW_ELEMENT | NF.SHOW_TEXT, {
        acceptNode: function (n) {
          if (n.nodeType === 1) {
            if (R.SKIP[n.nodeName] || protEl(n, P) || keptEl(n, P)) return NF.FILTER_REJECT;
            return NF.FILTER_SKIP;
          }
          var p = n.parentNode;
          if (!p || R.SKIP[p.nodeName] || p.isContentEditable) return NF.FILTER_REJECT;
          return /\S/.test(n.nodeValue || "") ? NF.FILTER_ACCEPT : NF.FILTER_REJECT;
        },
      });
      var n;
      while ((n = tw.nextNode())) {
        if (closestSafe(n.parentNode, R.SKIP_ANCESTOR) || (skip && closestSafe(n.parentNode, skip))) continue;
        var o = blockOwner(n, null, memo, P);
        if (!o || o.prot) continue;
        var b = blockBounds(o.top, null, memo, P);
        if (seen.has(b.first)) continue;
        seen.add(b.first);
        var ex = extractBlock(b.first, b.last, null, memo, P);
        // ★ (ر24-ج1) ومفتاحا single وgroup بلا سقف كالمحرّك (KEY_MAX = Infinity): كان 100,000 فعقدةٌ أطول تُصنَّف «للترجمة» والمحرّك يطلبها في قاموس الواجهة
        if (ex) out.push({ fp: ex.fp, tpl: ex.tpl, single: ex.single ? textKey(ex.single.nodeValue, Infinity) : null,
                           group: ex.group ? ex.group.map(function (t) { return t ? textKey(t.nodeValue, Infinity) : t; }) : null });
      }
    }
    return out;
  }

  // ═══ الخط العربي (DESIGN-fonts §٤.٢–٤.٦) — مشتركٌ بين وحدة الخط وعامل الخدمة وصفحة الإعدادات والبوابة ═══

  /**
   * اسم عائلة خطٍّ مطبَّعًا للمطابقة (م٣، ث١١): FontFace.family يعود منصَّصًا في Chrome 154 ("anthropic-sans")
   * ولو كُتب في CSS بلا تنصيص، وقد يعود بلا تنصيص في متصفحٍ آخر، فلا تكون المطابقة حرفية. تنزع طبقة التنصيص
   * الواحدة، وتفكّ هروب CSS (\" و\\ والست عشري)، وتصغّر الحروف الإنجليزية وحدها كما يطابق المتصفح العائلات
   * بلا حساسيةٍ لحالتها. تستعملها وحدة الخط وبوابة الانجراف (fonts.mjs verify) معًا. أما الاسم الذي يُعطى
   * لـ new FontFace فهو face.family كما عاد، لا هذا.
   * @param {string} s
   * @returns {string}
   */
  function normFamily(s) {
    var t = String(s == null ? "" : s).trim();
    var q0 = t.charAt(0), quoted = t.length >= 2 && (q0 === '"' || q0 === "'") && t.charAt(t.length - 1) === q0;
    if (quoted) t = t.slice(1, -1);
    t = t.replace(/\\(?:([0-9a-fA-F]{1,6})(?:\r\n|[ \t\n\r\f])?|(\r\n|[\n\r\f])|([\s\S]))/g, function (m, hex, nl, ch) {
      if (hex) {
        var cp = parseInt(hex, 16);
        return !cp || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? "�" : String.fromCodePoint(cp);
      }
      return nl ? "" : ch; // السطر المهروب داخل نصٍّ منصَّص استمرارٌ لا محرف
    });
    if (!quoted) t = t.replace(/\s+/g, " "); // الاسم غير المنصَّص معرِّفاتٌ بينها مسافةٌ واحدة
    return t.replace(/[A-Z]+/g, function (c) { return c.toLowerCase(); });
  }

  /**
   * نسخة base64 ← ArrayBuffer (§٤.٢ «الفكّ»): Uint8Array.fromBase64 حيث يوجد، وإلا حلقة atob. يُفكّ مرةً في
   * الإطار ويُعاد المخزن نفسه لكل الأوجه. يرمي عند نصٍّ غير صالح، والمستدعي يرفض النسخة (ث٧).
   * @param {string} b64
   * @returns {ArrayBuffer}
   */
  function b64ToBuf(b64) {
    if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(b64).buffer;
    var bin = atob(b64), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }

  /**
   * بايتات الملف ← نسخة base64 التي يكتبها عامل الخدمة في cml_font_data (§٤.٢). toBase64 حيث يوجد، وإلا
   * btoa على قطعٍ (فلا يتجاوز String.fromCharCode حدّ الوسائط).
   * @param {ArrayBuffer|ArrayBufferView} buf
   * @returns {string}
   */
  function bufToB64(buf) {
    var u = ArrayBuffer.isView(buf) ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : new Uint8Array(buf);
    if (typeof u.toBase64 === "function") return u.toBase64();
    var s = "", CH = 0x8000;
    for (var i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
    return btoa(s);
  }

  /**
   * واصفات وجهنا سوى الثلاثة المنسوخة من وجه الموقع وقت التشغيل (weight وstyle وstretch لا تُكتب هنا، §٤.٣):
   * المدى العربي وحده، وswap، ومقاييس المعايرة للدور (§٤.٦): size-adjust = s، وتجاوزا الصعود والنزول a وd
   * (صندوق العلامة مقسومًا على s)، وفجوة السطر صفر. والدور mono يأخذ قيم ui، ومدخلٌ بلا m (خط النظام) بلا
   * تجاوزات. وبها تُبنى وجوه المعاينة في صفحة الإعدادات أيضًا، فالمعاينة هي ما يُرسم في المواقع.
   * لا وجه بلا مدى عربي أبدًا (ث١): غيابه أو مقاييسُ غير عددية ترمي، والمستدعي لا يضيف شيئًا.
   * @param {{m?:Object}} entry مدخل الفهرس CMLConst.FONTS
   * @param {"ui"|"read"|"mono"} role
   * @returns {Object} واصفات FontFace
   */
  function fontFaceDesc(entry, role) {
    var C = g.CMLConst || {};
    if (!C.FONT_AR_RANGE) throw new Error("fontFaceDesc: FONT_AR_RANGE غائب");
    var d = { unicodeRange: C.FONT_AR_RANGE, display: "swap" };
    var ms = entry && entry.m, m = ms && (ms[role === "mono" ? "ui" : role] || ms.ui);
    if (m) {
      [m.s, m.a, m.d].forEach(function (v) {
        if (typeof v !== "number" || !isFinite(v)) throw new Error("fontFaceDesc: m." + role + " ليس {s, a, d} أعدادًا");
      });
      d.sizeAdjust = pct(m.s);
      d.ascentOverride = pct(m.a);
      d.descentOverride = pct(m.d);
      d.lineGapOverride = "0%";
    }
    return d;
  }
  function pct(x) { return +(x * 100).toFixed(4) + "%"; }

  g.CMLShared = {
    VAR_RE: VAR_RE,
    resolveDir: resolveDir,
    ltrDates: ltrDates,
    readingOrder: readingOrder, dirCode: DIR_CODE, dirScan: DIR_SCAN,   // (هـ5-ل) للمحرّك (dirText) وللاختبارات
    escapeRe: escapeRe,
    unescapeLiteral: unescapeLiteral,
    unescapeTemplate: unescapeTemplate,
    makePattern: makePattern,
    makePatternBounded: makePatternBounded,
    patternLiteralLen: patternLiteralLen,
    sortBySpecificity: sortBySpecificity,
    patKey: patKey,
    patLiterals: patLiterals,
    litMayMatch: litMayMatch,
    patternIndex: patternIndex,
    PAT_MAPS: PAT_MAPS,
    fillPattern: fillPattern,
    pluralGet: pluralGet,
    litLookup: litLookup,
    patternRes: patternRes,
    toolRes: toolRes,
    patternApply: patternApply,
    rawCaps: rawCaps,
    sortUserRules: sortUserRules,
    applyTermEdits: applyTermEdits,
    scanUrlOk: scanUrlOk,
    DOM_RULES: DOM_RULES,
    textKey: textKey,
    degroupDigits: degroupDigits,
    regroupDigits: regroupDigits,
    harvestDom: harvestDom,
    routeMode: routeMode,
    harvestSkip: harvestSkip,
    harvestKeep: harvestKeep,
    selParts: selParts,
    BLOCK: BLOCK,
    blockProt: blockProt,
    blockShape: shapeOf,
    protEl: protEl,
    keptEl: keptEl,
    protDesc: protDesc,
    protAbove: protAbove,
    inlineKind: inlineKind,
    blockOwner: blockOwner,
    blockBounds: blockBounds,
    extractBlock: extractBlock,
    parseTemplate: parseTemplate,
    fitTemplate: fitTemplate,
    blockWrites: blockWrites,
    punctAtoms: punctAtoms,
    PUNCT_AR: PUNCT_AR,
    ltrMarks: ltrMarks,
    ltrParens: ltrParens,
    ltrSafe: ltrSafe,
    ltrSlash: ltrSlash,
    checkBlock: checkBlock,
    fp64: fp64,
    blockFp: blockFp,
    pageKey: pageKey,
    shardOf: shardOf,
    harvestBlocks: harvestBlocks,
    normFamily: normFamily,
    b64ToBuf: b64ToBuf,
    bufToB64: bufToB64,
    fontFaceDesc: fontFaceDesc,
    tagKeyOf: tagKeyOf,
    tagMarks: tagMarks,
    taggedFrags: taggedFrags,
    taggedCheck: taggedCheck,
    taggedFp: taggedFp,
    taggedIndex: taggedIndex,
    taggedTriggers: taggedTriggers,
    taggedMid: taggedMid,
    taggedTrigger: taggedTrigger,
    tagMidHit: tagMidHit,
    taggedCompile: taggedCompile,
    tagFrag: tagFrag,
    taggedFind: taggedFind,
    taggedTpl: taggedTpl,
    taggedWrites: taggedWrites,
    taggedJoin: taggedJoin,
    TAG_CAT: TAG_CAT,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
