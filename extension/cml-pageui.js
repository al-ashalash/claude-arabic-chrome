/* cml-pageui.js — ما تتشاركه صفحتانا (صفحة الإعدادات والنافذة المنبثقة) من سمتهما وضوابط القراءة (4.0.0، م5-4؛ القرار 176: تصميم م0
   المعتمد، project/study/m0/DESIGN-SPEC.md §٤ و§٥؛ والسؤال 107 (أ): قيمٌ واحدة). يُحمَّل بعد cml-const.js في الصفحتين، ولا يُحقن في المواقع.
   - السمة (القرار 155): «النظام» افتراضيُّها بلا سمة على <html>، و«فاتح» و«داكن» data-theme، ونسختها في localStorage يقرؤها
     cml-theme.js أولَ <head> قبل الرسم. وتكتب صفحة الإعدادات وحدها cml_theme في التخزين؛ والنافذة تقرؤه وتتبعه.
   - ضوابط القراءة: كل ضابطٍ بمخططه في CMLConst.SETTINGS وحده (المدى والخطوة والحصر والافتراضي — لا ثوابت هنا)، في
     chrome.storage.local وحده. والافتراضي «كما في الموقع» يحذف المفتاح ولا يكتبه، ولا يُكتب شيءٌ عند الفتح، وما كتبته الصفحة ولم يُردّ
     بعدُ لا يرسمه مستمع التخزين (pend) فلا يرتدّ المنزلق أثناء السحب. وما كتبه غيرها يُعرض محصورًا ولا يُعاد كتابته.
     فالمفاتيح نفسها في الصفحتين: ما تغيّر في إحداهما تغيّر في الأخرى، ويبلغ المحادثة المفتوحة حيًّا من مستمع المحرّك (م1 وم2).
   تنسيقٌ وحده: لا يقرأ هذا نصّ صفحةٍ أو محادثة ولا يحفظه ولا يغيّره. */
(function (root) {
  "use strict";
  var C = root.CMLConst;
  if (!C || !C.SETTINGS) return;
  function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  // ── السمة ──
  // تعيد القيمة الصالحة ("system" لما سواها)، وتكتبها على <html> ونسختها في localStorage (راحةٌ لكل متصفح، لا إعدادٌ في التخزين)
  function theme(v) {
    v = C.settingValid(C.K.THEME, v) || "system";
    try {
      var cur = localStorage.getItem(C.K.THEME);
      if (v === "system") { if (cur !== null) localStorage.removeItem(C.K.THEME); }
      else if (cur !== v) localStorage.setItem(C.K.THEME, v);
    } catch (e) {}
    var h = document.documentElement;
    if (v === "system") h.removeAttribute("data-theme"); else h.setAttribute("data-theme", v);
    return v;
  }

  // ── القراءة ──
  var AT_SITE = "كما في الموقع";
  function def(id) { for (var i = 0; i < C.SETTINGS.length; i++) if (C.SETTINGS[i].id === id) return C.SETTINGS[i]; return null; }
  function pct(v) { return v + "٪"; }
  // ★ (م2-ب) منزلقٌ بدايته «كما في الموقع» خارج المدى (off في المخطط: حدّ عرض القراءة، DESIGN-SPEC §٤): مواضعه «كما في الموقع» ثم الأعلى
  // نزولًا بخطوته إلى الأدنى (1000 ثم 960 … 560 بكسل)، فقيمة المنزلق رقم الموضع لا البكسل، وقيمته تُقرأ «720 بكسل»
  function stops(s) { var out = [s.off]; for (var x = s.max; x >= s.min; x -= s.step) out.push(x); return out; }
  function listed(s) { return !!s && s.off !== undefined; }
  function idx(s, v) { var L = stops(s), i = L.indexOf(v); return i < 0 ? 0 : i; }
  // قيمة الإعداد من قيمة المنزلق (رقم الموضع في منزلق «كما في الموقع» أولًا، والعدد نفسه في غيره)
  function fromSlider(s, x) { x = Number(x); if (!listed(s)) return x; var L = stops(s); return L[Math.max(0, Math.min(L.length - 1, Math.round(x)))]; }
  function text(s, v) { return v === s.d ? AT_SITE : listed(s) ? v + " بكسل" : pct(v); }
  // موضع قيمةٍ على المسار من بدايته (اليمين): المقبض 18 بكسل يسير من 9 إلى العرض ناقص 9
  function at(s, v) {
    var p = listed(s) ? idx(s, v) / (stops(s).length - 1) : (v - s.min) / (s.max - s.min);
    return "calc(9px + (100% - 18px) * " + Math.max(0, Math.min(1, p)).toFixed(4) + ")";
  }
  // قيم الصفحة الجارية: الافتراضي حتى تُقرأ، وعدّاد ما كتبته ولم يُردّ
  function store() { return { v: C.readValues({}), pend: {} }; }
  // الكتابة بمخططها: القيمة المحصورة، أو حذف المفتاح إن ساوت الافتراضي. تعيد القيمة المكتوبة
  function write(st, id, v) {
    var s = def(id), x = C.settingValid(s.k, v);
    if (x === undefined) x = C.settingDefault(s.k);
    st.v[id] = x;
    st.pend[s.k] = (st.pend[s.k] || 0) + 1;
    var done = function () { void chrome.runtime.lastError; st.pend[s.k] = Math.max(0, (st.pend[s.k] || 1) - 1); };
    if (JSON.stringify(x) === JSON.stringify(s.d)) chrome.storage.local.remove(s.k, done);
    else { var o = {}; o[s.k] = x; chrome.storage.local.set(o, done); }
    return x;
  }
  // منزلقٌ من مخططه: المدى والخطوة والافتراضي، وعلامة «كما في الموقع» على المسار حين لا تكون في بدايته (حجم الخط: 100٪ على 90–150٪)،
  // والطرفان تحت المسار ومعهما العلامة إن أُعطي مكانهما (tk)
  function setupRange(el, s, tk) {
    if (listed(s)) {   // ★ (م2-ب) «كما في الموقع» بدايته، ثم المدى من أعلاه إلى أدناه: الطرفان «كما في الموقع» و«560 بكسل»
      el.min = "0"; el.max = String(stops(s).length - 1); el.step = "1"; el.value = String(idx(s, s.d));
      if (tk) {
        tk.textContent = "";
        var a0 = document.createElement("span"); a0.textContent = AT_SITE; tk.appendChild(a0);
        var b0 = document.createElement("span"); b0.textContent = text(s, s.min); tk.appendChild(b0);
      }
      return;
    }
    el.min = String(s.min); el.max = String(s.max); el.step = String(s.step); el.value = String(s.d);
    if (tk) {
      tk.textContent = "";
      var a = document.createElement("span"); a.textContent = s.min === s.d ? AT_SITE : pct(s.min); tk.appendChild(a);
      if (s.d !== s.min) { var m = document.createElement("span"); m.className = "mk"; m.textContent = AT_SITE; m.style.insetInlineStart = at(s, s.d); tk.appendChild(m); }
      var b = document.createElement("span"); b.textContent = pct(s.max); tk.appendChild(b);
    }
    if (s.d !== s.min) {
      var line = document.createElement("s"); line.className = "mk"; line.style.insetInlineStart = at(s, s.d);
      el.parentNode.insertBefore(line, el);
    }
  }
  // رسم قيمةٍ على منزلقها: القيمة، وما يقرؤه قارئ الشاشة، والجزء المقطوع، والشارة، ورابط الإعادة إن وُجد
  function renderRange(el, s, v, valEl, siteEl) {
    var x = listed(s) ? idx(s, v) : v;
    if (String(el.value) !== String(x)) el.value = String(x);
    var t = text(s, v);
    el.setAttribute("aria-valuetext", t);
    el.style.setProperty("--fill", at(s, v));
    if (valEl) valEl.textContent = t;
    if (siteEl) siteEl.classList.toggle("hidden", v === s.d);
  }
  // قراءة المفاتيح مرةً عند الفتح (لا كتابة)، ثم تتبّع ما يكتبه غير الصفحة؛ cb(live) بعد كل تغيّرٍ في القيم
  function follow(st, keys, cb) {
    chrome.storage.local.get(keys, function (r) {
      void chrome.runtime.lastError;
      var cur = C.readValues(r || {});
      keys.forEach(function (k) { var s = C.settingDef(k); if (!st.pend[k]) st.v[s.id] = cur[s.id]; });
      cb(false);
    });
    chrome.storage.onChanged.addListener(function (ch, area) {
      if (area !== "local" || !ch) return;
      var hit = false;
      keys.forEach(function (k) {
        if (!has(ch, k) || st.pend[k]) return;
        var s = C.settingDef(k), v = C.settingValid(k, ch[k].newValue);
        st.v[s.id] = v === undefined ? C.settingDefault(k) : v;
        hit = true;
      });
      if (hit) cb(true);
    });
  }
  root.CMLPageUI = { theme: theme, read: { AT_SITE: AT_SITE, def: def, pct: pct, text: text, at: at, store: store, write: write,
    setupRange: setupRange, renderRange: renderRange, follow: follow, stops: stops, fromSlider: fromSlider } };
})(this);
