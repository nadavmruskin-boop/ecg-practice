(function () {
  "use strict";
  var L = ["א", "ב", "ג", "ד"];
  var EMBED = window.EMBED || null; // single-file build: {index, days:{id:day}, img:{key:dataURI}}
  var INDEX = [], LOADED = {}, LOADING = {}, FAILED = {}, indexState = "loading";
  function imgUrl(k) {
    if (EMBED && EMBED.img && EMBED.img[k]) return EMBED.img[k];
    // Day images are bare content hashes. A path (quiz crops, scenes) is already relative to phone/.
    if (k && (String(k).indexOf("/") >= 0 || String(k).indexOf("data:") === 0)) return k;
    return "data/img/" + k;
  }
  var KEY = "pp-practice-v1";
  var mem = null;
  function load() { try { var s = localStorage.getItem(KEY); return s ? JSON.parse(s) : { days: {} }; } catch (e) { return mem || { days: {} }; } }
  var store = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { mem = store; } }

  var app = document.getElementById("app");
  var PART_NAME = { ecg: "אק״ג", pharm: "פרמקולוגיה", bac: "מפת החיידקים" };
  var PART_LTR = { ecg: "א׳", pharm: "ב׳", bac: "ג׳" };

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function rich(s) { return String(s || "").split("**").map(function (p, i) { return i % 2 ? "<strong>" + esc(p) + "</strong>" : esc(p); }).join(""); }
  function getDay(id) { return LOADED[id]; }
  function ds(id) { if (!store.days[id]) store.days[id] = { a: {} }; return store.days[id]; }

  function items(d) {
    if (d._items) return d._items;
    var out = [];
    d.ecg.forEach(function (c, ci) { c.qs.forEach(function (q, qi) { out.push({ id: "e" + ci + "." + qi, part: "ecg", ci: ci, qi: qi, q: q, last: qi === c.qs.length - 1 }); }); });
    d.pharm.forEach(function (q, qi) { out.push({ id: "p" + qi, part: "pharm", qi: qi, q: q }); });
    (d.bac || []).forEach(function (q, qi) { out.push({ id: "b" + qi, part: "bac", qi: qi, q: q }); });
    d._items = out; return out;
  }
  function partItems(d, part) { return items(d).filter(function (i) { return i.part === part; }); }
  function parts(d) { return ["ecg", "pharm", "bac"].filter(function (p) { return partItems(d, p).length; }); }
  function ans(d, it) { return ds(d.id).a[it.id] || {}; }
  function isDone(d, it) { return !!ans(d, it).c; }
  function isRight(d, it) { var a = ans(d, it); return !!a.c && a.s === it.q.ans; }
  function stat(d, part) {
    var l = partItems(d, part), done = 0, ok = 0;
    l.forEach(function (it) { if (isDone(d, it)) { done++; if (isRight(d, it)) ok++; } });
    return { total: l.length, done: done, ok: ok };
  }
  function firstOpen(d, part) {
    var l = part ? partItems(d, part) : items(d);
    for (var i = 0; i < l.length; i++) if (!isDone(d, l[i])) return l[i];
    return null;
  }
  function anyProgress(d) { return items(d).some(function (it) { var a = ans(d, it); return a.c || a.s != null; }); }

  /* ---------- routing ---------- */
  var route = { s: "list", day: "" };
  function go(r, opts) {
    opts = opts || {};
    route = r;
    saveSketchyRoute();
    if (!opts.noPush) { try { history.pushState({ r: r }, ""); } catch (e) {} }
    closeViewer(true);
    render();
    if (!opts.keepScroll) window.scrollTo(0, 0);
  }
  window.addEventListener("popstate", function (e) {
    if (viewerOn()) { closeViewer(true); }
    if (e.state && e.state.r) { route = e.state.r; } else { route = { s: "list", day: "" }; }
    saveSketchyRoute();
    render(); window.scrollTo(0, 0);
  });

  /* ---------- pieces ---------- */
  var ICON = {
    home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    prev: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    zoom: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/></svg>',
    refresh: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
    ecg: '<svg viewBox="0 0 24 24"><path d="M2 12h5l2-6 4 12 2.5-6H22"/></svg>'
  };
  function header(o) {
    var homeLabel = o.homeAct === "home" ? "רשימת הימים" : o.homeAct === "quizzes" ? "שאלונים" : "מסך היום";
    return '<header class="top"><div class="top-row">' +
      (o.prev ? '<button class="ibtn" data-act="' + (o.prevAct || "prev") + '" aria-label="הקודם" ' + (o.prev === "off" ? "disabled" : "") + '>' + ICON.prev + '</button>' : '') +
      '<div class="ttl"><b>' + esc(o.title) + '</b>' + (o.sub || o.subHtml ? '<span>' + (o.subHtml || esc(o.sub)) + '</span>' : '') + '</div>' +
      (o.cnt ? '<div class="cnt" dir="ltr">' + esc(o.cnt) + '</div>' : '') +
      (o.right || '') + (o.nohome ? '' : '<button class="ibtn" data-act="' + (o.homeAct || "dayhome") + '" aria-label="' + homeLabel + '">' + ICON.home + '</button>') +
      '</div>' + (o.extra || '') + (o.pct != null ? '<div class="bar"><i style="width:' + Math.round(o.pct * 100) + '%"></i></div>' : '<div class="bar"></div>') + '</header>';
  }
  function fig(src, cap, capHtml) {
    var shown = capHtml || (cap ? esc(cap) : "");
    return '<div class="fig"><button class="figbtn" data-act="zoom" data-src="' + esc(src) + '" aria-label="הגדלת התמונה"><img src="' + esc(imgUrl(src)) + '" alt="' + esc(cap || "") + '"><span class="zoomtag">' + ICON.zoom + 'הגדל</span></button>' + (shown ? '<div class="sub">' + shown + '</div>' : '') + '</div>';
  }
  function block(t, txt) { return txt ? '<div class="blk"><div class="lbl">' + esc(t) + '</div><div class="body">' + esc(txt) + '</div></div>' : ""; }

  /* ---------- screens ---------- */
  function dayStat(e) {
    var a = (store.days[e.id] || { a: {} }).a, done = 0, ok = 0;
    Object.keys(a).forEach(function (k) { if (a[k].c) { done++; if (a[k].ok) ok++; } });
    return { done: done, ok: ok, total: e.n ? e.n.total : 0 };
  }
  function renderList() {
    var right = '<button class="ibtn" data-act="refresh" aria-label="רענן">' + ICON.refresh + '</button>';
    var h = header({ title: "תרגול בוקר", sub: INDEX.length ? INDEX.length + " ימים" : "", pct: null, nohome: true, right: right, extra: modeNav("daily") });
    var m = '<main class="nobar">';
    if (indexState === "loading") { m += '<div class="body">טוען את רשימת הימים…</div></main>'; app.innerHTML = h + m; return; }
    if (indexState === "offline") m += '<div class="note">אין חיבור כרגע. מוצגת הרשימה האחרונה שנשמרה.</div>';
    if (!INDEX.length) { m += '<div class="note">אין עדיין ימים להצגה.' + (indexState === "error" ? " לא הצלחתי לטעון את הרשימה. בדוק חיבור ורענן." : "") + '</div></main>'; app.innerHTML = h + m; return; }
    var cta = null, i, st;
    for (i = 0; i < INDEX.length; i++) { st = dayStat(INDEX[i]); if (st.done < st.total) { cta = { e: INDEX[i], st: st }; break; } }
    if (cta) m += '<button class="btn cta block" data-act="day" data-day="' + cta.e.id + '">' + (cta.st.done ? "המשך: " : "התחל: ") + esc(cta.e.title) + '</button>';
    else m += '<div class="note">סיימת את כל הימים. יום חדש יופיע כאן כשייווסף.</div>';
    m += '<h2 class="sec">כל הימים</h2>';
    INDEX.forEach(function (e) {
      var s2 = dayStat(e), chip, cls = "";
      if (!s2.done) chip = "חדש"; else if (s2.done < s2.total) chip = "בתהליך · " + s2.done + "/" + s2.total; else { chip = "הושלם · " + s2.ok + "/" + s2.total + " נכון"; cls = " done"; }
      m += '<button class="dayrow" data-act="day" data-day="' + e.id + '"><span class="dtxt"><b>' + esc(e.title) + '</b><span class="sub">' + esc(e.blurb || "") + '</span><span class="chip' + cls + '">' + chip + '</span><span class="mini"><i style="width:' + (s2.total ? Math.round(100 * s2.done / s2.total) : 0) + '%"></i></span></span></button>';
    });
    app.innerHTML = h + m + '</main>';
  }
  function renderStatus(id, msg, retry) {
    app.innerHTML = header({ title: "תרגול בוקר", homeAct: "home", pct: null }) + '<main class="nobar"><div class="body">' + esc(msg) + '</div>' + (retry ? '<button class="btn block" style="flex:none" data-act="retry" data-day="' + esc(id) + '">נסה שוב</button>' : '') + '</main>';
  }
  function renderDay() {
    var d = getDay(route.day);
    var cont = firstOpen(d), prog = anyProgress(d);
    var h = header({ title: "תרגול בוקר", sub: d.title, pct: null, homeAct: "home" });
    var m = '<main class="nobar"><div class="hero"><h1>' + esc(d.title) + '</h1><div class="sub">' + esc(d.blurb) + '</div></div>';
    if (cont) {
      m += '<button class="btn cta block" data-act="open" data-id="' + cont.id + '">' + (prog ? "המשך מאיפה שעצרת" : "התחל את התרגול") + '</button>';
    } else {
      m += '<button class="btn cta block" data-act="summary">לסיכום והציונים</button>';
    }
    parts(d).forEach(function (p) {
      var st = stat(d, p), pct = st.total ? st.done / st.total : 0, done = st.done === st.total;
      var sub = p === "ecg" ? d.ecg.length + " מקרים · 12 לידים · " + st.total + " שלבים" : st.total + " שאלות";
      var o = firstOpen(d, p) || partItems(d, p)[0];
      m += '<button class="part card" data-act="open" data-id="' + o.id + '"><span class="pi">' + PART_LTR[p] + '</span><span class="pt"><b>' + PART_NAME[p] + '</b><span>' + esc(sub) + '</span><span class="mini"><i style="width:' + Math.round(pct * 100) + '%"></i></span></span><span class="pm' + (done ? " done" : "") + '" dir="rtl">' + (st.done ? st.ok + "/" + st.done + " נכון" : "לא התחלת") + '</span></button>';
    });
    m += '<button class="part card" data-act="summary"><span class="pi">∑</span><span class="pt"><b>סיכום וציונים</b><span>ציון לכל חלק ורשימת טעויות</span></span></button>';
    if (prog) m += '<button class="linkbtn" data-act="reset">איפוס התקדמות ליום הזה</button>';
    app.innerHTML = h + m + '</main>';
  }

  function renderQ() {
    var d = getDay(route.day), l = items(d), idx = 0, i;
    for (i = 0; i < l.length; i++) if (l[i].id === route.id) idx = i;
    var it = l[idx], q = it.q, a = ans(d, it), checked = !!a.c, sel = a.s == null ? null : a.s;
    var pl = partItems(d, it.part), ppos = pl.indexOf(it);
    var title, sub, cnt;
    if (it.part === "ecg") {
      title = "אק״ג · מקרה " + (it.ci + 1) + "/" + d.ecg.length; sub = q.stage; cnt = (it.qi + 1) + "/" + d.ecg[it.ci].qs.length;
    } else { title = PART_NAME[it.part]; sub = q.stage; cnt = (ppos + 1) + "/" + pl.length; }
    var h = header({ title: title, sub: sub, cnt: cnt, pct: (ppos + (checked ? 1 : 0)) / pl.length, prev: idx === 0 ? "off" : "on" });
    var m = '<main>';
    if (it.part === "ecg") {
      var c = d.ecg[it.ci];
      m += '<button class="ecgcard" data-act="zoom" data-ecg="1" data-src="' + esc(c.asset) + '" aria-label="הגדלת האק״ג"><img src="' + esc(imgUrl(c.asset)) + '" alt="' + esc(c.alt) + '"><span class="zoomtag">' + ICON.zoom + 'הקש להגדלה</span></button>';
      m += '<details class="vig card"><summary>תיאור המקרה (הקש לפתיחה)</summary><div class="body">' + esc(c.vignette) + '</div><div class="sub" style="margin-top:8px">רשת: משבצת קטנה <bdi dir="ltr">40 ms</bdi>, גדולה <bdi dir="ltr">200 ms</bdi> (<bdi dir="ltr">25 mm/s</bdi>).</div></details>';
    }
    m += '<h1 class="stem" style="margin:0">' + esc(q.q) + '</h1><div class="opts" role="radiogroup">';
    q.opts.forEach(function (o, k) {
      var cls = "opt", tag = "";
      if (checked && k === q.ans) { cls += " ok"; tag = '<span class="tag">התשובה הנכונה</span>'; }
      else if (checked && k === sel) { cls += " bad"; tag = '<span class="tag">הבחירה שלך</span>'; }
      else if (!checked && k === sel) cls += " sel";
      m += '<button class="' + cls + '" role="radio" aria-checked="' + (k === sel) + '" data-act="pick" data-k="' + k + '"' + (checked ? " disabled" : "") + '><span class="let">' + L[k] + '</span><span class="otxt">' + esc(o.t) + tag + '</span></button>';
    });
    m += '</div>';
    if (checked) {
      var right = sel === q.ans;
      m += '<div class="fb" id="fb"><div class="verdict ' + (right ? "ok" : "bad") + '">' + (right ? "נכון ✓" : "לא נכון. התשובה הנכונה: " + L[q.ans]) + '</div>';
      if (it.part === "bac") {
        if (q.exp) m += '<div class="body rich">' + rich(q.exp) + '</div>';
      } else {
        m += block(it.part === "ecg" ? "הסבר פיזיולוגי" : "המנגנון (פיזיולוגיה קודם)", q.physio);
        if (it.part === "ecg") m += block("מה רואים באק״ג הזה", q.evidence);
        m += block(it.part === "ecg" ? "משמעות קלינית והצעד הבא" : "הנקודה הקלינית", q.clinical);
      }
      var w = "";
      q.opts.forEach(function (o, k) { if (k !== q.ans && o.why) w += '<div class="body"><b>' + L[k] + '.</b> ' + esc(o.why) + '</div>'; });
      if (w) m += '<div class="blk"><div class="lbl">למה כל אחת מהתשובות האחרות שגויה</div><div class="wrongs">' + w + '</div></div>';
      if (it.part !== "bac") m += block("טריק לזכירה", q.hook);
      if (it.part !== "ecg" && q.img) m += fig(q.img, q.cap);
      m += '</div>';
    }
    m += '</main>';
    var nextLabel = "הבא";
    if (it.part === "ecg" && it.last) nextLabel = "לסיכום המקרה";
    else if (!l[idx + 1]) nextLabel = "לסיכום היום";
    else if (l[idx + 1].part !== it.part && it.part !== "ecg") nextLabel = "לחלק " + PART_LTR[l[idx + 1].part] + ": " + PART_NAME[l[idx + 1].part];
    var bar = '<div class="bottom"><div class="bottom-in">' +
      '<button class="btn" data-act="' + (checked ? "next" : "check") + '"' + (!checked && sel === null ? " disabled" : "") + '>' + (checked ? nextLabel : "בדוק") + '</button>' +
      (it.part === "ecg" ? '<button class="btn sec" data-act="zoom" data-ecg="1" data-src="' + esc(d.ecg[it.ci].asset) + '" aria-label="פתח את האק״ג במסך מלא">' + ICON.ecg + 'אק״ג</button>' : '') +
      '</div></div>';
    app.innerHTML = h + m + bar;
  }

  function renderWrap() {
    var d = getDay(route.day), c = d.ecg[route.ci], ok = 0, n = c.qs.length;
    c.qs.forEach(function (q, qi) { var it = { id: "e" + route.ci + "." + qi }; var a = ans(d, it); if (a.c && a.s === q.ans) ok++; });
    var last = route.ci === d.ecg.length - 1;
    var h = header({ title: "אק״ג · מקרה " + (route.ci + 1) + "/" + d.ecg.length, sub: "סיכום המקרה", cnt: ok + "/" + n, pct: 1, prev: "on" });
    var m = '<main><div class="stem">ענית נכון על ' + ok + ' מתוך ' + n + ' שלבים במקרה זה.</div>' +
      '<button class="ecgcard" data-act="zoom" data-ecg="1" data-src="' + esc(c.asset) + '"><img src="' + esc(imgUrl(c.asset)) + '" alt="' + esc(c.alt) + '"><span class="zoomtag">' + ICON.zoom + 'הקש להגדלה</span></button>' +
      block("אבחנה", c.diagnosis) + block("מה לקחת מהמקרה", c.takeaway) + '<div class="sub">' + esc(c.source) + '</div></main>';
    var bar = '<div class="bottom"><div class="bottom-in"><button class="btn" data-act="after-wrap">' + (last ? "לחלק ב׳: פרמקולוגיה" : "למקרה הבא") + '</button></div></div>';
    app.innerHTML = h + m + bar;
  }

  function summaryText(d) {
    var parts_ = parts(d).map(function (p) { var s = stat(d, p); return PART_NAME[p] + ": " + s.ok + " מתוך " + s.total; });
    var t = "פתרתי\n" + d.title + " · " + parts_.join(" · ");
    var ms = missed(d); if (ms.length) t += "\nטעיתי: " + ms.map(function (x) { return x.name; }).join("; ");
    return t;
  }
  function missed(d) {
    var out = [];
    items(d).forEach(function (it) {
      if (isDone(d, it) && !isRight(d, it)) {
        var a = ans(d, it), q = it.q;
        var name = it.part === "ecg" ? d.ecg[it.ci].heading.replace(" מתוך " + d.ecg.length, "") + ", " + q.stage : PART_NAME[it.part] + " " + (it.qi + 1) + " (" + q.stage + ")";
        out.push({ it: it, name: name, right: L[q.ans] + ". " + q.opts[q.ans].t, mine: a.s != null ? L[a.s] + ". " + q.opts[a.s].t : "" });
      }
    });
    return out;
  }
  function renderSummary() {
    var d = getDay(route.day), all = items(d), answered = all.filter(function (it) { return isDone(d, it); }).length;
    var h = header({ title: "סיכום היום", sub: d.title, pct: answered / all.length, prev: null });
    var m = '<main class="nobar">';
    if (answered < all.length) m += '<div class="note">ענית על ' + answered + ' מתוך ' + all.length + ' שאלות. הציונים מתעדכנים תוך כדי.</div>';
    parts(d).forEach(function (p) {
      var s = stat(d, p), lines = "";
      if (p === "ecg") d.ecg.forEach(function (c, ci) { var ok = 0, dn = 0; c.qs.forEach(function (q, qi) { var a = ans(d, { id: "e" + ci + "." + qi }); if (a.c) { dn++; if (a.s === q.ans) ok++; } }); lines += '<div class="ln">' + esc(c.heading) + ': ' + ok + ' מתוך ' + c.qs.length + '</div>'; });
      m += '<div class="score card"><div class="nm">' + PART_NAME[p] + '</div><div class="big" dir="rtl">' + s.ok + ' <small>מתוך ' + s.total + '</small></div>' + lines + '<div class="mini"><i style="width:' + (s.total ? Math.round(100 * s.ok / s.total) : 0) + '%"></i></div></div>';
    });
    var ms = missed(d);
    if (ms.length) {
      m += '<h2 class="sec">לחזור עליהם (' + ms.length + ')</h2>';
      ms.forEach(function (x) {
        m += '<button class="miss card" data-act="open" data-id="' + x.it.id + '" style="text-align:right;width:100%;cursor:pointer;color:var(--text)"><span class="tg">' + esc(x.name) + '</span><span class="body"><b>הנכונה:</b> ' + esc(x.right) + '</span>' + (x.mine ? '<span class="sub"><b>בחרת:</b> ' + esc(x.mine) + '</span>' : '') + '</button>';
      });
    } else if (answered) m += '<div class="note">אין טעויות. כל הכבוד.</div>';
    m += '<div class="note">כשסיימת, כתוב בצ׳אט ״פתרתי״ (ואם תרצה, את שלושת הציונים ומה טעית).</div>';
    m += '<button class="btn block" style="flex:none" data-act="copy">העתק סיכום לצ׳אט</button>';
    m += '<button class="btn ghost block" style="flex:none" data-act="dayhome">למסך היום</button>';
    m += '<button class="linkbtn" data-act="reset">התחל מחדש</button></main>';
    app.innerHTML = h + m;
  }

  function fetchJson(url) { return fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function loadIndex(done) {
    if (EMBED) { INDEX = EMBED.index; LOADED = EMBED.days; indexState = "ok"; return done && done(); }
    fetchJson("data/days.json").then(function (j) {
      INDEX = j.days || []; indexState = "ok"; try { localStorage.setItem("pp-index", JSON.stringify(INDEX)); } catch (e) {}
    }).catch(function () {
      try { INDEX = JSON.parse(localStorage.getItem("pp-index")) || []; } catch (e) { INDEX = []; }
      indexState = INDEX.length ? "offline" : "error";
    }).then(function () { done && done(); });
  }
  function loadDay(id) {
    if (LOADING[id]) return; LOADING[id] = 1; delete FAILED[id];
    fetchJson("data/days/" + id + ".json").then(function (j) { LOADED[id] = j; }).catch(function () { FAILED[id] = 1; })
      .then(function () { LOADING[id] = 0; if (route.day === id || route.s === "list") render(); });
  }
  function render() {
    if (route.s === "list") { renderList(); document.title = "תרגול בוקר"; return; }
    if (route.s === "quizzes") { renderQuizList(); return; }
    if (route.s === "quiz") { renderQuiz(); return; }
    if (practice[route.s]) { practice[route.s].render(); return; }
    var d = getDay(route.day);
    if (!d) { if (FAILED[route.day]) renderStatus(route.day, "לא הצלחתי לטעון את היום הזה. כנראה אין חיבור, והוא עדיין לא נשמר במכשיר.", true); else { renderStatus(route.day, "טוען את התרגול…", false); loadDay(route.day); } return; }
    if (route.s === "day") renderDay();
    else if (route.s === "q") renderQ();
    else if (route.s === "wrap") renderWrap();
    else renderSummary();
    document.title = "תרגול בוקר · " + d.title;
  }

  /* ---------- actions ---------- */
  function toast(t) {
    var e = document.querySelector(".toast"); if (!e) { e = document.createElement("div"); e.className = "toast"; document.body.appendChild(e); }
    e.textContent = t; e.classList.add("on"); clearTimeout(e._t); e._t = setTimeout(function () { e.classList.remove("on"); }, 1800);
  }
  function openItem(d, it) { go({ s: "q", day: d.id, id: it.id }); }
  function nextAfter(d, it) {
    var l = items(d), idx = l.indexOf(it);
    if (it.part === "ecg" && it.last) return go({ s: "wrap", day: d.id, ci: it.ci });
    if (l[idx + 1]) return openItem(d, l[idx + 1]);
    go({ s: "sum", day: d.id });
  }
  function copyText(t) {
    function fallback() { var ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.focus(); ta.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) {} document.body.removeChild(ta); toast(ok ? "הסיכום הועתק" : "לא הצלחתי להעתיק"); }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { toast("הסיכום הועתק"); }, fallback); else fallback();
  }

  document.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("[data-act]") : null; if (!t || t.disabled) return;
    var act = t.getAttribute("data-act");
    if (act === "mode" || act === "quizzes" || act === "qopen" || act === "qpart" || act === "qpick" || act === "qnext" || act === "qprev" || act === "qgo" || act === "qreset" || act === "qrefresh" || act === "qretry" || act === "lawpick" || act === "lawgo" || act === "lawprev" || act === "lawnext" || act === "lawsum" || act === "lawback" || act === "lawreset" || act === "lawall" || act === "lawretry" || act === "lawmodewrong") {
      handleSketchy(act, t); return;
    }
    var d = getDay(route.day) || { id: route.day, ecg: [], pharm: [], bac: [] }, l = items(d);
    if (act === "home") { go({ s: "list", day: "" }); }
    else if (act === "dayhome") { go({ s: "day", day: d.id }); }
    else if (act === "refresh") { if (!EMBED) { LOADED = {}; FAILED = {}; } indexState = "loading"; render(); loadIndex(function () { render(); toast(indexState === "ok" ? "הרשימה עודכנה" : "אין חיבור"); }); }
    else if (act === "retry") { delete FAILED[t.getAttribute("data-day")]; render(); }
    else if (act === "day") { go({ s: "day", day: t.getAttribute("data-day") }); }
    else if (act === "open") { var it0 = l.filter(function (x) { return x.id === t.getAttribute("data-id"); })[0]; if (it0) openItem(d, it0); }
    else if (act === "summary") { go({ s: "sum", day: d.id }); }
    else if (act === "pick") {
      var it = l.filter(function (x) { return x.id === route.id; })[0], st = ds(d.id).a;
      if (st[it.id] && st[it.id].c) return;
      st[it.id] = { s: +t.getAttribute("data-k"), c: 0, ok: 0 }; save();
      var y = window.scrollY; render(); window.scrollTo(0, y);
    }
    else if (act === "check") {
      var it2 = l.filter(function (x) { return x.id === route.id; })[0], a2 = ds(d.id).a[it2.id];
      if (!a2 || a2.s == null) return; a2.c = 1; a2.ok = a2.s === it2.q.ans ? 1 : 0; save();
      var y2 = window.scrollY; render(); window.scrollTo(0, y2);
      var fb = document.querySelector(".opts"); if (fb) { try { fb.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e2) { fb.scrollIntoView(); } }
    }
    else if (act === "next") { var it3 = l.filter(function (x) { return x.id === route.id; })[0]; nextAfter(d, it3); }
    else if (act === "prev") {
      if (route.s === "wrap") { var c = d.ecg[route.ci]; var pid = "e" + route.ci + "." + (c.qs.length - 1); openItem(d, l.filter(function (x) { return x.id === pid; })[0]); }
      else { var ix = 0; l.forEach(function (x, i) { if (x.id === route.id) ix = i; }); var pv = l[ix - 1]; if (pv) openItem(d, pv); }
    }
    else if (act === "after-wrap") {
      var cc = route.ci, first = l.filter(function (x) { return x.part === "ecg" && x.ci === cc + 1 && x.qi === 0; })[0] || l.filter(function (x) { return x.part === "pharm" && x.qi === 0; })[0];
      if (first) openItem(d, first); else go({ s: "sum", day: d.id });
    }
    else if (act === "zoom") { openViewer(t.getAttribute("data-src"), t.getAttribute("data-ecg") === "1"); }
    else if (act === "copy") { copyText(summaryText(d)); }
    else if (act === "reset") { if (confirm("לאפס את כל התשובות של היום הזה?")) { delete store.days[d.id]; save(); go({ s: "day", day: d.id }); } }
    else if (act === "vclose") closeViewer();
    else if (act === "vrot") { V.rot = (V.rot + 90) % 360; V.z = 1; V.x = V.y = 0; layout(); }
    else if (act === "vin") zoomBy(1.6, null);
    else if (act === "vout") zoomBy(1 / 1.6, null);
  });

  /* ---------- image viewer: pinch-zoom, pan, rotate ---------- */
  var V = { el: null, img: null, stage: null, rot: 0, z: 1, x: 0, y: 0, iw: 1, ih: 1, fit: 1, pts: {}, n: 0, lastTap: 0, tapX: 0, tapY: 0, pinch: null };
  function viewerOn() { return !!(V.el && V.el.classList.contains("on")); }
  function ensureViewer() {
    if (V.el) return;
    var el = document.createElement("div"); el.className = "viewer"; el.id = "viewer";
    el.innerHTML = '<div class="vbar"><button data-act="vclose" aria-label="סגור">סגור ✕</button><span class="sp"></span><button data-act="vrot" aria-label="סובב">סובב ⟳</button><button data-act="vout" aria-label="הקטן">−</button><button data-act="vin" aria-label="הגדל">+</button></div><div class="vstage"><img alt=""></div><div class="vhint">צביטה להגדלה · גרירה להזזה · הקשה כפולה לזום</div>';
    document.body.appendChild(el);
    V.el = el; V.stage = el.querySelector(".vstage"); V.img = el.querySelector("img");
    var st = V.stage;
    st.addEventListener("pointerdown", pdown); st.addEventListener("pointermove", pmove);
    st.addEventListener("pointerup", pup); st.addEventListener("pointercancel", pup);
    st.addEventListener("wheel", function (e) { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, { x: e.clientX, y: e.clientY }); }, { passive: false });
    ["gesturestart", "gesturechange", "gestureend"].forEach(function (n) { el.addEventListener(n, function (e) { e.preventDefault(); }); });
    el.addEventListener("touchmove", function (e) { e.preventDefault(); }, { passive: false });
    window.addEventListener("resize", function () { if (viewerOn()) layout(); });
    window.addEventListener("orientationchange", function () { setTimeout(function () { if (viewerOn()) { autoRot(); layout(); } }, 200); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && viewerOn()) closeViewer(); });
  }
  function autoRot() {
    var vw = V.stage.clientWidth, vh = V.stage.clientHeight;
    V.rot = (V.auto && vh > vw * 1.05 && V.iw > V.ih * 1.15) ? 90 : 0; V.z = 1; V.x = V.y = 0;
  }
  function openViewer(key, auto) {
    ensureViewer(); V.auto = !!auto;
    V.el.classList.add("on"); document.documentElement.style.overflow = "hidden";
    var img = V.img; img.style.visibility = "hidden";
    function ready() { V.iw = img.naturalWidth || 1350; V.ih = img.naturalHeight || 900; img.style.width = V.iw + "px"; img.style.height = V.ih + "px"; autoRot(); layout(); img.style.visibility = "visible"; }
    img.onload = ready; img.src = imgUrl(key); if (img.complete && img.naturalWidth) ready();
  }
  function closeViewer(quiet) { if (V.el && V.el.classList.contains("on")) { V.el.classList.remove("on"); document.documentElement.style.overflow = ""; } }
  function clampPan() {
    var vw = V.stage.clientWidth, vh = V.stage.clientHeight, r = V.rot % 180 !== 0, ew = r ? V.ih : V.iw, eh = r ? V.iw : V.ih, s = V.fit * V.z;
    var mx = Math.max(0, (ew * s - vw) / 2), my = Math.max(0, (eh * s - vh) / 2);
    V.x = Math.max(-mx, Math.min(mx, V.x)); V.y = Math.max(-my, Math.min(my, V.y));
  }
  function layout() {
    var vw = V.stage.clientWidth, vh = V.stage.clientHeight, r = V.rot % 180 !== 0, ew = r ? V.ih : V.iw, eh = r ? V.iw : V.ih;
    V.fit = Math.min(vw / ew, vh / eh); clampPan();
    V.img.style.transform = "translate(-50%,-50%) translate(" + V.x + "px," + V.y + "px) rotate(" + V.rot + "deg) scale(" + (V.fit * V.z) + ")";
  }
  function zoomBy(f, pt) {
    var rect = V.stage.getBoundingClientRect(), cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    var px = pt ? pt.x - cx : 0, py = pt ? pt.y - cy : 0, z2 = Math.max(1, Math.min(10, V.z * f)), k = z2 / V.z;
    V.x = px - (px - V.x) * k; V.y = py - (py - V.y) * k; V.z = z2; layout();
  }
  function pdown(e) {
    try { V.stage.setPointerCapture(e.pointerId); } catch (err) {}
    V.pts[e.pointerId] = { x: e.clientX, y: e.clientY }; V.n = Object.keys(V.pts).length;
    if (V.n === 2) { var p = pair(); V.pinch = { d: p.d, z: V.z, mx: p.mx, my: p.my }; }
    if (V.n === 1) {
      var now = Date.now();
      if (now - V.lastTap < 320 && Math.abs(e.clientX - V.tapX) < 30 && Math.abs(e.clientY - V.tapY) < 30) {
        if (V.z > 1.2) { V.z = 1; V.x = V.y = 0; layout(); } else zoomBy(3 / V.z, { x: e.clientX, y: e.clientY });
        V.lastTap = 0;
      } else { V.lastTap = now; V.tapX = e.clientX; V.tapY = e.clientY; }
    }
  }
  function pair() {
    var k = Object.keys(V.pts), a = V.pts[k[0]], b = V.pts[k[1]];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
  function pmove(e) {
    var p0 = V.pts[e.pointerId]; if (!p0) return;
    if (V.n >= 2 && V.pinch) {
      V.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      var p = pair(), rect = V.stage.getBoundingClientRect(), cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      var z2 = Math.max(1, Math.min(10, V.pinch.z * p.d / V.pinch.d)), k = z2 / V.z;
      var px0 = V.pinch.mx - cx, py0 = V.pinch.my - cy, px = p.mx - cx, py = p.my - cy;
      // keep the content point that was under the previous midpoint under the new midpoint
      V.x = px - (px0 - V.x) * k; V.y = py - (py0 - V.y) * k; V.z = z2; V.pinch.mx = p.mx; V.pinch.my = p.my; V.pinch.d = p.d; V.pinch.z = z2;
      layout();
    } else if (V.n === 1) {
      V.x += e.clientX - p0.x; V.y += e.clientY - p0.y; V.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Math.abs(e.clientX - V.tapX) > 12 || Math.abs(e.clientY - V.tapY) > 12) V.lastTap = 0;
      layout();
    }
  }
  function pup(e) { delete V.pts[e.pointerId]; V.n = Object.keys(V.pts).length; V.pinch = null; if (V.n === 1) { var k = Object.keys(V.pts)[0]; /* continue panning with the remaining finger */ } }

  /* ---------- Sketchy quizzes ---------- */
  var QINDEX = [], qIndexState = "loading", QLOADED = {}, QLOADING = {}, QFAILED = {};
  var QKEY = "pp-sketchy-v1", qmem = null;
  function qload() { try { var s = localStorage.getItem(QKEY); return s ? JSON.parse(s) : { q: {} }; } catch (e) { return qmem || { q: {} }; } }
  var qstore = qload();
  function qsave() { try { localStorage.setItem(QKEY, JSON.stringify(qstore)); } catch (e) { qmem = qstore; } }
  function saveSketchyRoute() {
    var next = (route.s === "quiz" || route.s === "quizzes") ? { s: route.s, id: route.id || "", part: route.part || "", n: route.n || 0 } : null;
    if (JSON.stringify(qstore.resume || null) === JSON.stringify(next)) return;
    if (next) qstore.resume = next; else delete qstore.resume;
    qsave();
  }
  function qstate(id) {
    if (!qstore.q[id]) qstore.q[id] = { a: {}, cur: {}, last: null };
    if (!qstore.q[id].a) qstore.q[id].a = {};
    if (!qstore.q[id].cur) qstore.q[id].cur = {};
    return qstore.q[id];
  }
  function quizMeta(id) { for (var i = 0; i < QINDEX.length; i++) if (QINDEX[i].id === id) return QINDEX[i]; return null; }
  function quizPage(meta) { return (meta && (meta.page || meta.url)) || ""; }
  function quizBase(meta) { var f = (meta && meta.file) || "", i = f.lastIndexOf("/"); return i >= 0 ? f.slice(0, i + 1) : ""; }
  function assetUrl(meta, rel) {
    if (!rel) return "";
    if (/^(data:|https?:|\/)/.test(rel)) return rel;
    return quizBase(meta) + rel;
  }
  function partById(quiz, id) {
    if (!quiz) return null;
    for (var i = 0; i < quiz.parts.length; i++) if (quiz.parts[i].id === id) return quiz.parts[i];
    return null;
  }
  function questionByN(part, n) {
    if (!part) return null;
    n = +n;
    for (var i = 0; i < part.questions.length; i++) if (+part.questions[i].n === n) return part.questions[i];
    return null;
  }
  function lettersOf(quiz) { return (quiz && quiz.labels && quiz.labels.length) ? quiz.labels : L; }
  // Keep organism names, doses and numbers in one left-to-right run so punctuation stays attached.
  function he(s) {
    s = String(s == null ? "" : s);
    var parts = [], last = 0, re = /\(([^()]*)\)([.,:;!?]?)/g, m;
    while ((m = re.exec(s))) {
      var inner = m[1], punct = m[2] || "";
      if (!(/[\u0590-\u05FF]/.test(inner) && /[A-Za-z0-9]/.test(inner))) continue;
      if (m.index > last) parts.push(heRuns(s.slice(last, m.index)));
      parts.push('<bdi dir="rtl">(' + he(inner) + ')' + esc(punct) + '</bdi>');
      last = m.index + m[0].length;
    }
    if (last < s.length) parts.push(heRuns(s.slice(last)));
    return parts.join("");
  }
  function heRuns(s) {
    var out = "", i = 0;
    while (i < s.length) {
      var heb = /[\u0590-\u05FF]/.test(s.charAt(i));
      var j = i + 1;
      if (heb) {
        while (j < s.length && /[\u0590-\u05FF]/.test(s.charAt(j))) j++;
        out += esc(s.slice(i, j));
      } else {
        while (j < s.length && !/[\u0590-\u05FF]/.test(s.charAt(j))) j++;
        var chunk = s.slice(i, j);
        if (!/[A-Za-z0-9\u0370-\u03FF]/.test(chunk)) { out += esc(chunk); }
        else {
          var lead = (chunk.match(/^\s*/) || [""])[0];
          var trail = (chunk.match(/\s*$/) || [""])[0];
          var core = chunk.slice(lead.length, chunk.length - trail.length);
          var pre = "", post = "";
          // "(CAP)" stays one Latin token. A lone parenthesis belongs to the Hebrew around it.
          if (!(core.indexOf("(") >= 0 && core.indexOf(")") >= 0)) {
            if (core.charAt(0) === "(") { pre = "("; core = core.slice(1); }
            if (core.charAt(core.length - 1) === ")") { post = ")"; core = core.slice(0, -1); }
          }
          out += esc(lead) + esc(pre);
          if (core && /[A-Za-z0-9\u0370-\u03FF]/.test(core)) out += '<bdi dir="ltr">' + esc(core) + '</bdi>';
          else out += esc(core);
          out += esc(post) + esc(trail);
        }
      }
      i = j;
    }
    return out;
  }
  function blockH(t, plain) { return plain ? '<div class="blk"><div class="lbl">' + esc(t) + '</div><div class="body">' + he(plain) + '</div></div>' : ""; }
  function qAns(st, part, q) { return (q && st.a && st.a[part.id + "#" + q.n]) || {}; }
  function partStat(part, st) {
    var done = 0, ok = 0;
    part.questions.forEach(function (q) { var a = qAns(st, part, q); if (a.c) { done++; if (a.ok) ok++; } });
    return { total: part.questions.length, done: done, ok: ok };
  }
  function quizStat(quiz, st) {
    var done = 0, ok = 0, total = 0;
    quiz.parts.forEach(function (p) { var s = partStat(p, st); done += s.done; ok += s.ok; total += s.total; });
    return { total: total, done: done, ok: ok };
  }
  function firstOpenQ(quiz, st) {
    for (var i = 0; i < quiz.parts.length; i++) {
      var part = quiz.parts[i];
      for (var j = 0; j < part.questions.length; j++) {
        if (!qAns(st, part, part.questions[j]).c) return { part: part.id, n: part.questions[j].n };
      }
    }
    return null;
  }
  function tabBase(meta, part) { var tabs = (meta && meta.tabs) || {}; return tabs[part.id] || part.title; }
  function tabName(meta, part) { return tabBase(meta, part) + " (" + part.questions.length + ")"; }
  // A plus or slash is a real break in labels like חזה+נשימה+חום or Nafcillin/Oxacillin, so the word can wrap inside a narrow tab.
  function tabBtnHtml(meta, part) { return esc(tabName(meta, part)).replace(/\+/g, "+&#8203;").replace(/\//g, "/&#8203;"); }
  function remember(id, part, n) {
    var st = qstate(id);
    st.last = { part: part, n: n };
    if (part && part !== "sum") st.cur[part] = n;
    qsave();
  }
  function modeNav(active) {
    function b(id, label) {
      var on = active === id;
      return '<button class="mode' + (on ? " on" : "") + '" role="tab" aria-selected="' + on + '" data-act="mode" data-mode="' + id + '">' + label + '</button>';
    }
    return '<div class="modes" role="tablist">' + b("daily", "תרגול יומי") + b("sketchy", "שאלונים") + b("law", "משפט רפואי") + b("nippv", "רפואה דחופה") + '</div>';
  }
  function quizTabs(meta, quiz, active) {
    var h = '<div class="qtabs" role="tablist">';
    quiz.parts.forEach(function (part) {
      var on = active === part.id;
      h += '<button class="qtab' + (on ? " on" : "") + '" role="tab" aria-selected="' + on + '" data-act="qpart" data-part="' + esc(part.id) + '"><bdi dir="ltr">' + tabBtnHtml(meta, part) + '</bdi></button>';
    });
    h += '<button class="qtab' + (active === "sum" ? " on" : "") + '" role="tab" aria-selected="' + (active === "sum") + '" data-act="qpart" data-part="sum">סיכום</button></div>';
    return h;
  }
  function quizListStat(meta) {
    var st = qstore.q[meta.id], done = 0, ok = 0;
    if (st && st.a) Object.keys(st.a).forEach(function (k) { if (st.a[k] && st.a[k].c) { done++; if (st.a[k].ok) ok++; } });
    return { done: done, ok: ok, total: meta.n || 0 };
  }
  function renderQuizList() {
    var right = '<button class="ibtn" data-act="qrefresh" aria-label="רענן">' + ICON.refresh + '</button>';
    var sub = !QINDEX.length ? "" : (QINDEX.length === 1 ? "שאלון אחד" : QINDEX.length + " שאלונים");
    var h = header({ title: "שאלונים", sub: sub, pct: null, nohome: true, right: right, extra: modeNav("sketchy") });
    var m = '<main class="nobar">';
    if (qIndexState === "loading") { app.innerHTML = h + '<main class="nobar"><div class="body">טוען את השאלונים…</div></main>'; document.title = "שאלונים"; return; }
    if (qIndexState === "offline") m += '<div class="note">אין חיבור כרגע. מוצגת הרשימה האחרונה שנשמרה.</div>';
    if (!QINDEX.length) {
      m += '<div class="note">אין עדיין שאלונים.' + (qIndexState === "error" ? " לא הצלחתי לטעון את הרשימה. בדוק חיבור ורענן." : "") + '</div></main>';
      app.innerHTML = h + m; document.title = "שאלונים"; return;
    }
    var cta = null, i, stt;
    for (i = 0; i < QINDEX.length; i++) { stt = quizListStat(QINDEX[i]); if (!stt.total || stt.done < stt.total) { cta = QINDEX[i]; break; } }
    if (cta) {
      var cs = quizListStat(cta);
      m += '<button class="btn cta block" data-act="qopen" data-id="' + esc(cta.id) + '">' + (cs.done ? "המשך: " : "התחל: ") + esc(cta.title) + '</button>';
    } else m += '<div class="note">סיימת את כל השאלונים. שאלון חדש יופיע כאן כשייווסף.</div>';
    m += '<h2 class="sec">כל השאלונים</h2>';
    QINDEX.forEach(function (e) {
      var s2 = quizListStat(e), chip, cls = "";
      if (!s2.done) chip = s2.total ? "חדש · " + s2.total + " שאלות" : "חדש";
      else if (!s2.total || s2.done < s2.total) chip = "בתהליך · " + s2.done + (s2.total ? "/" + s2.total : "");
      else { chip = "הושלם · " + s2.ok + "/" + s2.total + " נכון"; cls = " done"; }
      var pct = s2.total ? Math.round(100 * s2.done / s2.total) : 0;
      m += '<button class="dayrow" data-act="qopen" data-id="' + esc(e.id) + '"><span class="dtxt"><b>' + esc(e.title) + '</b><span class="sub">' + esc(e.blurb || "") + '</span><span class="chip' + cls + '">' + chip + '</span><span class="mini"><i style="width:' + pct + '%"></i></span></span></button>';
    });
    app.innerHTML = h + m + '</main>';
    document.title = "שאלונים";
  }
  function loadQuizIndex(done) {
    if (EMBED && EMBED.quizzes) { QINDEX = EMBED.quizzes; qIndexState = "ok"; return done && done(); }
    fetchJson("data/quizzes.json").then(function (j) {
      QINDEX = j.quizzes || []; qIndexState = "ok";
      try { localStorage.setItem("pp-quizzes", JSON.stringify(QINDEX)); } catch (e) {}
    }).catch(function () {
      try { QINDEX = JSON.parse(localStorage.getItem("pp-quizzes")) || []; } catch (e) { QINDEX = []; }
      qIndexState = QINDEX.length ? "offline" : "error";
    }).then(function () { done && done(); });
  }
  function loadQuiz(id) {
    if (QLOADING[id] || QLOADED[id]) return;
    var meta = quizMeta(id);
    if (!meta || !meta.file) { QFAILED[id] = 1; return; }
    QLOADING[id] = 1; delete QFAILED[id];
    fetchJson(meta.file).then(function (j) { QLOADED[id] = j; }).catch(function () { QFAILED[id] = 1; })
      .then(function () { QLOADING[id] = 0; if (route.s === "quiz" && route.id === id) render(); });
  }
  function settleQuizRoute(quiz) {
    if (route.part === "sum") return;
    if (route.part && questionByN(partById(quiz, route.part), route.n)) return;
    var st = qstate(route.id), all = quizStat(quiz, st), last = st.last;
    if (all.total && all.done >= all.total) route.part = "sum";
    else if (last && last.part === "sum") route.part = "sum";
    else if (last && questionByN(partById(quiz, last.part), last.n)) { route.part = last.part; route.n = +last.n; }
    else {
      var open = firstOpenQ(quiz, st) || { part: quiz.parts[0].id, n: quiz.parts[0].questions[0].n };
      route.part = open.part; route.n = open.n;
    }
    saveSketchyRoute();
    try { history.replaceState({ r: route }, ""); } catch (e) {}
  }
  function renderQuizQ(meta, quiz) {
    var part = partById(quiz, route.part), q = questionByN(part, route.n), lets = lettersOf(quiz);
    var st = qstate(route.id), a = qAns(st, part, q), checked = !!a.c, sel = a.s == null ? null : +a.s;
    var idx = 0;
    part.questions.forEach(function (qq, i) { if (qq === q) idx = i; });
    var firstPart = quiz.parts[0] === part;
    var h = header({
      title: "סקצ׳י",
      subHtml: '<bdi dir="ltr">' + esc(tabBase(meta, part)) + '</bdi>',
      cnt: (idx + 1) + "/" + part.questions.length,
      pct: (idx + (checked ? 1 : 0)) / part.questions.length,
      prev: idx === 0 && firstPart ? "off" : "on",
      prevAct: "qprev",
      homeAct: "quizzes",
      extra: quizTabs(meta, quiz, part.id)
    });
    var m = '<main class="quiz"><h1 class="stem">' + he(q.q) + '</h1><div class="opts" role="radiogroup">';
    q.o.forEach(function (text, k) {
      var cls = "opt", tag = "";
      if (checked && k === q.a) { cls += " ok"; tag = '<span class="tag">התשובה הנכונה</span>'; }
      else if (checked && k === sel) { cls += " bad"; tag = '<span class="tag">הבחירה שלך</span>'; }
      m += '<button class="' + cls + '" role="radio" aria-checked="' + (k === sel) + '" data-act="qpick" data-k="' + k + '"' + (checked ? " disabled" : "") + '><span class="let">' + esc(lets[k] || "") + '</span><span class="otxt">' + he(text) + tag + '</span></button>';
    });
    m += '</div>';
    if (checked) {
      var right = sel === q.a;
      m += '<div class="fb" id="fb"><div class="verdict ' + (right ? "ok" : "bad") + '">' + (right ? "נכון ✓" : "לא נכון. התשובה הנכונה: " + (lets[q.a] || "")) + '</div>';
      m += blockH("שורה תחתונה", q.bl);
      m += blockH("מנגנון", q.mech);
      m += blockH("קליניקה", q.clin);
      var w = "";
      (q.why || []).forEach(function (why, k) { if (k !== q.a && why) w += '<div class="body"><b>' + esc(lets[k] || "") + '.</b> ' + he(why) + '</div>'; });
      if (w) m += '<div class="blk"><div class="lbl">למה שאר האפשרויות לא נכונות</div><div class="wrongs">' + w + '</div></div>';
      m += blockH("עוגן זיכרון", q.hook);
      if (q.note) m += '<div class="blk note-up"><div class="lbl">הערת עדכון קלינית</div><div class="body">' + he(q.note) + '</div></div>';
      var src = assetUrl(meta, q.image), cap = q.caption || q.cap || "";
      if (src) m += fig(src, cap, he(cap));
      var scene = assetUrl(meta, part.scene);
      if (scene && scene !== src) m += '<details class="vig card"><summary>הסצנה המלאה של הסרטון</summary>' + fig(scene, part.title, he(part.title)) + '</details>';
      m += '</div>';
    }
    m += '</main>';
    var lastQ = idx === part.questions.length - 1, lastPart = quiz.parts[quiz.parts.length - 1] === part, nextLabel = "השאלה הבאה";
    if (lastQ && lastPart) nextLabel = "לסיכום";
    else if (lastQ) nextLabel = "לחלק הבא";
    var sceneBtn = checked && part.scene ? '<button class="btn sec" data-act="zoom" data-src="' + esc(assetUrl(meta, part.scene)) + '">סצנה</button>' : "";
    var bar = '<div class="bottom"><div class="bottom-in"><button class="btn" data-act="qnext"' + (checked ? "" : " disabled") + '>' + (checked ? nextLabel : "בחר תשובה") + '</button>' + sceneBtn + '</div></div>';
    app.innerHTML = h + m + bar;
    document.title = "סקצ׳י · " + (meta.title || "");
  }
  function renderQuizSummary(meta, quiz) {
    var st = qstate(route.id), all = quizStat(quiz, st), lets = lettersOf(quiz);
    var h = header({
      title: "סיכום",
      sub: meta.title,
      pct: all.total ? all.done / all.total : 0,
      prev: "on",
      prevAct: "qprev",
      homeAct: "quizzes",
      extra: quizTabs(meta, quiz, "sum")
    });
    var m = '<main class="nobar quiz">';
    if (all.done < all.total) m += '<div class="note">ענית על ' + all.done + ' מתוך ' + all.total + ' שאלות. הציונים מתעדכנים תוך כדי.</div>';
    quiz.parts.forEach(function (part) {
      var s = partStat(part, st);
      m += '<div class="score card"><div class="nm"><bdi dir="ltr">' + esc(tabName(meta, part)) + '</bdi></div><div class="big" dir="rtl">' + s.ok + ' <small>מתוך ' + s.total + ' נכון</small></div>';
      if (s.done < s.total) m += '<div class="ln">ענית על ' + s.done + ' מתוך ' + s.total + '</div>';
      m += '<div class="mini"><i style="width:' + (s.total ? Math.round(100 * s.ok / s.total) : 0) + '%"></i></div></div>';
    });
    m += '<div class="score card"><div class="nm">סה״כ</div><div class="big" dir="rtl">' + all.ok + ' <small>מתוך ' + all.total + ' נכון</small></div><div class="mini"><i style="width:' + (all.total ? Math.round(100 * all.ok / all.total) : 0) + '%"></i></div></div>';
    var ms = [];
    quiz.parts.forEach(function (part) {
      part.questions.forEach(function (q) {
        var a = qAns(st, part, q);
        if (a.c && !a.ok) ms.push({ part: part, q: q, a: a });
      });
    });
    if (ms.length) {
      m += '<h2 class="sec">לחזור עליהם (' + ms.length + ')</h2>';
      ms.forEach(function (x) {
        var name = tabBase(meta, x.part) + " · שאלה " + x.q.n;
        var right = he((lets[x.q.a] || "") + ". " + x.q.o[x.q.a]);
        var mine = x.a.s != null ? he((lets[x.a.s] || "") + ". " + x.q.o[x.a.s]) : "";
        m += '<button class="miss card" data-act="qgo" data-part="' + esc(x.part.id) + '" data-n="' + x.q.n + '" style="text-align:right;width:100%;cursor:pointer;color:var(--text)"><span class="tg"><bdi dir="ltr">' + esc(name) + '</bdi></span><span class="body"><b>הנכונה:</b> ' + right + '</span>' + (mine ? '<span class="sub"><b>בחרת:</b> ' + mine + '</span>' : '') + '</button>';
      });
    } else if (all.total && all.done === all.total) m += '<div class="note">אין טעויות. כל הכבוד.</div>';
    var open = firstOpenQ(quiz, st);
    if (open) m += '<button class="btn cta block" style="flex:none" data-act="qgo" data-part="' + esc(open.part) + '" data-n="' + open.n + '">המשך מאיפה שעצרת</button>';
    m += '<button class="linkbtn" data-act="qreset">איפוס התקדמות בשאלון הזה</button></main>';
    app.innerHTML = h + m;
    document.title = "סיכום · " + (meta.title || "סקצ׳י");
  }
  function renderQuiz() {
    var meta = quizMeta(route.id);
    if (!meta && qIndexState === "loading") {
      app.innerHTML = header({ title: "שאלונים", pct: null, homeAct: "quizzes", extra: modeNav("sketchy") }) + '<main class="nobar"><div class="body">טוען את השאלון…</div></main>';
      document.title = "שאלונים";
      return;
    }
    if (!meta) {
      app.innerHTML = header({ title: "שאלונים", pct: null, homeAct: "quizzes" }) + '<main class="nobar"><div class="note">השאלון לא נמצא.</div><button class="btn block" style="flex:none" data-act="mode" data-mode="sketchy">לרשימת השאלונים</button></main>';
      document.title = "שאלונים";
      return;
    }
    if (quizPage(meta)) {
      route = { s: "quizzes", day: "", id: "", part: "", n: 0 };
      saveSketchyRoute();
      try { history.replaceState({ r: route }, ""); } catch (e) {}
      renderQuizList();
      return;
    }
    var quiz = QLOADED[route.id];
    if (!quiz) {
      if (QFAILED[route.id]) app.innerHTML = header({ title: meta.title, pct: null, homeAct: "quizzes" }) + '<main class="nobar"><div class="body">לא הצלחתי לטעון את השאלון. כנראה אין חיבור, והוא עדיין לא נשמר במכשיר.</div><button class="btn block" style="flex:none" data-act="qretry" data-id="' + esc(meta.id) + '">נסה שוב</button></main>';
      else { app.innerHTML = header({ title: meta.title, sub: "טוען…", pct: null, homeAct: "quizzes" }) + '<main class="nobar"><div class="body">טוען את השאלון…</div></main>'; loadQuiz(route.id); }
      document.title = meta.title;
      return;
    }
    settleQuizRoute(quiz);
    if (route.part === "sum") renderQuizSummary(meta, quiz);
    else renderQuizQ(meta, quiz);
  }
  function qStep(dir) {
    var quiz = QLOADED[route.id];
    if (!quiz) return;
    if (route.part === "sum") {
      if (dir < 0) {
        var last = quiz.parts[quiz.parts.length - 1], n0 = last.questions[last.questions.length - 1].n;
        remember(route.id, last.id, n0);
        go({ s: "quiz", id: route.id, part: last.id, n: n0 });
      }
      return;
    }
    var part = partById(quiz, route.part), idx = 0;
    part.questions.forEach(function (q, i) { if (+q.n === +route.n) idx = i; });
    var j = idx + dir;
    if (j >= 0 && j < part.questions.length) {
      var n2 = part.questions[j].n;
      remember(route.id, part.id, n2);
      go({ s: "quiz", id: route.id, part: part.id, n: n2 });
      return;
    }
    var pi = 0;
    quiz.parts.forEach(function (p, i) { if (p.id === part.id) pi = i; });
    if (dir > 0) {
      if (quiz.parts[pi + 1]) {
        var np = quiz.parts[pi + 1];
        remember(route.id, np.id, np.questions[0].n);
        go({ s: "quiz", id: route.id, part: np.id, n: np.questions[0].n });
      } else {
        remember(route.id, "sum", 0);
        go({ s: "quiz", id: route.id, part: "sum", n: 0 });
      }
    } else if (quiz.parts[pi - 1]) {
      var pp = quiz.parts[pi - 1], pn = pp.questions[pp.questions.length - 1].n;
      remember(route.id, pp.id, pn);
      go({ s: "quiz", id: route.id, part: pp.id, n: pn });
    }
  }
  function handleSketchy(act, t) {
    if (act === "mode") {
      var mode = t.getAttribute("data-mode");
      saveMainTab(mode === "sketchy" ? "sketchy" : practice[mode] ? mode : "daily");
      go(mode === "sketchy" ? { s: "quizzes" } : practice[mode] ? { s: mode } : { s: "list", day: "" });
      return;
    }
    if (act === "lawpick" || act === "lawgo" || act === "lawprev" || act === "lawnext" || act === "lawsum" || act === "lawback" || act === "lawreset" || act === "lawall" || act === "lawretry" || act === "lawmodewrong") {
      practice[route.s].handle(act, t); return;
    }
    if (act === "quizzes") { go({ s: "quizzes" }); return; }
    if (act === "qrefresh") {
      QLOADED = {}; QFAILED = {}; QLOADING = {}; qIndexState = "loading"; render();
      loadQuizIndex(function () { render(); toast(qIndexState === "ok" ? "הרשימה עודכנה" : "אין חיבור"); });
      return;
    }
    if (act === "qretry") {
      var idr = t.getAttribute("data-id") || route.id;
      delete QFAILED[idr]; delete QLOADED[idr]; QLOADING[idr] = 0; render();
      return;
    }
    if (act === "qopen") {
      var qid = t.getAttribute("data-id"), page = quizPage(quizMeta(qid));
      if (page) {
        route = { s: "quizzes", day: "", id: "", part: "", n: 0 };
        saveSketchyRoute();
        window.location.assign(page);
        return;
      }
      go({ s: "quiz", id: qid });
      return;
    }
    var quiz = QLOADED[route.id];
    if (act === "qreset") {
      if (!route.id) return;
      if (confirm("לאפס את כל התשובות בשאלון הזה?")) {
        delete qstore.q[route.id]; qsave();
        var p0 = quiz && quiz.parts[0];
        go(p0 ? { s: "quiz", id: route.id, part: p0.id, n: p0.questions[0].n } : { s: "quiz", id: route.id });
      }
      return;
    }
    if (!quiz) return;
    if (act === "qpart") {
      var pid = t.getAttribute("data-part");
      if (pid === "sum") { remember(route.id, "sum", 0); go({ s: "quiz", id: route.id, part: "sum", n: 0 }); return; }
      var part = partById(quiz, pid), st = qstate(route.id), n = st.cur && st.cur[pid];
      if (!n || !questionByN(part, n)) {
        n = part.questions[0].n;
        for (var i = 0; i < part.questions.length; i++) if (!qAns(st, part, part.questions[i]).c) { n = part.questions[i].n; break; }
      }
      remember(route.id, pid, n);
      go({ s: "quiz", id: route.id, part: pid, n: n });
    } else if (act === "qpick") {
      var part2 = partById(quiz, route.part), q2 = questionByN(part2, route.n), st2 = qstate(route.id);
      if (!q2 || qAns(st2, part2, q2).c) return;
      var k = +t.getAttribute("data-k");
      st2.a[part2.id + "#" + q2.n] = { s: k, c: 1, ok: k === q2.a ? 1 : 0 };
      st2.last = { part: part2.id, n: q2.n };
      st2.cur[part2.id] = q2.n;
      qsave();
      render();
      var fb = document.getElementById("fb");
      if (fb) { try { fb.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e2) { fb.scrollIntoView(); } }
    } else if (act === "qnext") {
      var part3 = partById(quiz, route.part), q3 = questionByN(part3, route.n);
      if (!q3 || !qAns(qstate(route.id), part3, q3).c) return;
      qStep(1);
    } else if (act === "qprev") qStep(-1);
    else if (act === "qgo") {
      var gp = t.getAttribute("data-part"), gn = +t.getAttribute("data-n");
      remember(route.id, gp, gn);
      go({ s: "quiz", id: route.id, part: gp, n: gn });
    }
  }

  /* ---------- topic quizzes: medical law and NIPPV ---------- */
  var TABKEY = "pp-main-tab";
  function saveMainTab(tab) { try { localStorage.setItem(TABKEY, tab); } catch (e) {} }
  var practice = {
    law: topicQuiz("law", "משפט רפואי", "medical-law", "pp-law-v1"),
    nippv: topicQuiz("nippv", "NIPPV", "nippv", "pp-nippv-v1")
  };
  function topicQuiz(tab, title, file, key) {

    var quiz = null, failed = 0, loading = 0;
    function loadProgress() {
      try {
        var s = JSON.parse(localStorage.getItem(key));
        if (s && s.a && typeof s.a === "object") {
          if (typeof s.cur !== "number") s.cur = 0;
          if (typeof s.topic !== "number") s.topic = -1;
          if (s.mode !== 1 && s.mode !== 2) s.mode = 0;
          return s;
        }
      } catch (e) {}
      return { a: {}, cur: 0, topic: -1, mode: 0, summary: false };
    }
    var state = loadProgress();
    function saveProgress() { try { localStorage.setItem(key, JSON.stringify(state)); } catch (e) {} }
    function lawHtml(s) {
      s = String(s == null ? "" : s);
      var re = /([A-Za-z]+|\d+[א-ת]{0,2}(?:\([א-ת\d]+\))*(?:–\d+[א-ת]{0,2}(?:\([א-ת\d]+\))*)?%?)/g;
      if (tab === "nippv") re = /(\d+%–\d+%|[A-Za-z0-9₂]+(?:[./–-][A-Za-z0-9₂]+)*[%°]?(?: (?:mmHg|LPM|cmH₂O|g\/dL))?)/g;
      var out = "", last = 0, m;
      while ((m = re.exec(s))) {
        if (m.index > last) out += esc(s.slice(last, m.index));
        out += '<bdi dir="ltr">' + esc(m[1]) + "</bdi>";
        last = m.index + m[0].length;
      }
      if (last < s.length) out += esc(s.slice(last));
      return out;
    }
    function lawAns(i) { return state.a[i]; }
    function lawCorrect(i) { return lawAns(i) === quiz.questions[i].ans; }
    function lawWrong(i) { return lawAns(i) != null && !lawCorrect(i); }
    function retrying(i) {
      return state.mode === 1 && state.retry && state.retry[i] && lawWrong(i);
    }
    function lawMatch(i) {
      var q = quiz.questions[i];
      if (state.topic >= 0 && q.topic !== state.topic) return false;
      if (state.mode === 1) return lawWrong(i);
      if (state.mode === 2) return lawAns(i) == null;
      return true;
    }
    function lawList() {
      var out = [], i;
      for (i = 0; i < quiz.questions.length; i++) if (i === state.cur || lawMatch(i)) out.push(i);
      return out;
    }
    function lawJumpFilter() {
      if (lawMatch(state.cur)) return;
      for (var i = 0; i < quiz.questions.length; i++) if (lawMatch(i)) { state.cur = i; return; }
    }
    function loadQuestions() {
      if (quiz || loading) return;
      loading = 1; failed = 0;
      fetchJson("data/" + file + ".json").then(function (j) { quiz = j; }).catch(function () { failed = 1; })
        .then(function () { loading = 0; if (route.s === tab) render(); });
    }
    function lawSection(title, text, accent) {
      return '<div class="blk' + (accent ? " card lawcard" : "") + '"><div class="lbl">' + esc(title) + '</div><div class="body">' + lawHtml(text) + "</div></div>";
    }
    function renderLaw() {
      saveMainTab(tab);
      var nav = modeNav(tab);
      if (!quiz) {
        var msg = tab === "nippv" ? (failed ? "טעינת הבוחן נכשלה." : "טוען את הבוחן…") : failed ? "לא הצלחתי לטעון את בוחן המשפט הרפואי." : "טוען את בוחן המשפט הרפואי…";
        app.innerHTML = header({ title: title, pct: null, nohome: true, extra: nav }) + '<main class="nobar"><div class="body">' + msg + "</div>" + (failed ? '<button class="btn block" data-act="lawretry">נסה שוב</button>' : "") + "</main>";
        document.title = title;
        if (!failed) loadQuestions();
        return;
      }
      if (state.cur < 0 || state.cur >= quiz.questions.length) state.cur = 0;
      var done = 0, hits = 0, i;
      for (i = 0; i < quiz.questions.length; i++) if (lawAns(i) != null) { done++; if (lawCorrect(i)) hits++; }
      var h = header({
        title: title,
        sub: quiz.title,
        cnt: (state.summary ? done : state.cur + 1) + "/" + quiz.questions.length,
        pct: done / quiz.questions.length,
        nohome: true,
        extra: nav
      });
      var m = '<main class="nobar law">';
      m += '<div class="lawscore"><span>' + lawHtml("נענו " + done + " מתוך " + quiz.questions.length) + '</span><span>' + lawHtml(hits + " נכונות" + (done ? " · " + Math.round(hits * 100 / done) + "%" : "")) + "</span></div>";
      if (state.summary) {
        m += '<h2 class="sec">סיכום לפי נושאים</h2>';
        m += '<button class="btn cta block" data-act="lawback">חזרה לתרגול</button>';
        var anyWrong = false;
        for (i = 0; i < quiz.questions.length; i++) if (lawWrong(i)) anyWrong = true;
        m += '<button class="btn block" data-act="lawmodewrong"' + (anyWrong ? "" : " disabled") + ">תרגל שוב את השאלות שטעיתי בהן</button>";
        m += '<button class="linkbtn" data-act="lawreset">איפוס בוחן</button>';
        quiz.topics.forEach(function (name, t) {
          var group = [], good = 0, bad = 0;
          quiz.questions.forEach(function (q, qi) { if (q.topic === t) { group.push(qi); if (lawCorrect(qi)) good++; else if (lawWrong(qi)) bad++; } });
          m += '<div class="lawtopic"><b>' + esc(name) + '</b><div class="sub">' + lawHtml(good + " נכונות · " + bad + " שגויות · " + (group.length - good - bad) + " ללא מענה") + '</div><div class="lawjumps">';
          group.forEach(function (qi) {
            var cls = lawWrong(qi) ? " bad" : lawCorrect(qi) ? " ok" : "";
            var state = lawWrong(qi) ? "שגויה" : lawCorrect(qi) ? "נכונה" : "פתוחה";
            m += '<button class="lawjump' + cls + '" data-act="lawgo" data-i="' + qi + '">' + lawHtml((qi + 1) + " · " + state + " · " + quiz.questions[qi].ref) + "</button>";
          });
          m += "</div></div>";
        });
        app.innerHTML = h + m + "</main>";
        document.title = title;
        return;
      }
      m += '<div class="lawfilters"><label>נושא<select data-act="lawtopic">';
      m += '<option value="-1"' + (state.topic < 0 ? " selected" : "") + ">הכול</option>";
      quiz.topics.forEach(function (name, t) { m += '<option value="' + t + '"' + (state.topic === t ? " selected" : "") + ">" + esc(name) + "</option>"; });
      m += '</select></label><label>מצב תרגול<select data-act="lawmode">';
      ["הכל", "רק שגויות", "רק שלא נענו"].forEach(function (label, mi) { m += '<option value="' + mi + '"' + (state.mode === mi ? " selected" : "") + ">" + label + "</option>"; });
      m += "</select></label></div>";
      m += '<div class="lawdots">';
      for (i = 0; i < quiz.questions.length; i++) {
        var avail = lawMatch(i) || i === state.cur;
        var cls2 = (i === state.cur ? " on" : "") + (lawCorrect(i) ? " ok" : lawWrong(i) ? " bad" : "");
        m += '<button class="lawdot' + cls2 + '" data-act="lawgo" data-i="' + i + '"' + (avail ? "" : " disabled") + ' aria-label="שאלה ' + (i + 1) + '">' + (i + 1) + "</button>";
      }
      m += "</div>";
      var list = lawList();
      var q = quiz.questions[state.cur];
      if (!lawMatch(state.cur) && list.length === 1 && !(tab === "nippv" && state.feedback === state.cur)) {
        m += '<div class="note">אין שאלות מתאימות לסינון הזה.</div><button class="btn block" data-act="lawall">לכל השאלות</button>';
      } else if (!q) {
        m += '<div class="note">אין שאלות מתאימות לסינון הזה.</div><button class="btn block" data-act="lawall">לכל השאלות</button>';
      } else {
        var picked = retrying(state.cur) ? null : lawAns(state.cur), shown = picked != null;
        m += '<div class="lawmeta"><span>' + esc(quiz.topics[q.topic]) + "</span><span>" + lawHtml("שאלה " + (state.cur + 1) + " מתוך " + quiz.questions.length) + "</span></div>";
        m += '<h1 class="stem">' + lawHtml(q.stem) + '</h1><div class="opts" role="radiogroup">';
        q.options.forEach(function (text, k) {
          var cls = "opt", tag = "";
          if (shown && k === q.ans) { cls += " ok"; tag = '<span class="tag">' + (k === picked ? "בחרת נכון" : "התשובה הנכונה") + "</span>"; }
          else if (shown && k === picked) { cls += " bad"; tag = '<span class="tag">בחירתך · תשובה שגויה</span>'; }
          m += '<button class="' + cls + '" role="radio" aria-checked="' + (k === picked) + '" data-act="lawpick" data-k="' + k + '"' + (shown ? " disabled" : "") + '><span class="let">' + L[k] + '</span><span class="otxt">' + lawHtml(text) + tag + "</span></button>";
        });
        m += "</div>";
        var pos = list.indexOf(state.cur);
        var prev = pos > 0 ? list[pos - 1] : null;
        var next = pos >= 0 && pos < list.length - 1 ? list[pos + 1] : null;
        m += '<div class="lawnav"><button class="btn sec" data-act="lawprev"' + (prev == null ? " disabled" : "") + '>השאלה הקודמת</button>';
        m += next != null ? '<button class="btn" data-act="lawnext">השאלה הבאה</button>' : '<button class="btn" data-act="lawsum">סיכום לפי נושאים</button>';
        m += "</div>";
        if (shown) {
          var right = picked === q.ans;
          m += '<div class="fb" id="fb"><div class="verdict ' + (right ? "ok" : "bad") + '">' + (right ? "נכון ✓" : "לא נכון. התשובה הנכונה: " + L[q.ans]) + "</div>";
          if (q.mechanism) {
            m += lawSection("השורה התחתונה", q.bottom + " · " + q.ref, true);
            m += lawSection("המנגנון", q.mechanism);
            if (q.img) m += fig(q.img, q.cap, lawHtml(q.cap));
          } else {
            m += lawSection("השורה התחתונה", "לפי החוק · " + q.ref + " · " + q.bottom, true);
            m += lawSection("העיקרון המשפטי", q.principle, false);
            m += lawSection("דוגמה קלינית", q.example, true);
          }
          var w = "";
          q.why.forEach(function (why, k) { if (why) w += '<div class="body"><b>' + L[k] + ".</b> " + lawHtml(why) + "</div>"; });
          if (w) m += '<div class="blk"><div class="lbl">למה שאר האפשרויות שגויות?</div><div class="wrongs">' + w + "</div></div>";
          m += lawSection("עוגן לזכירה", q.anchor, true);
          m += "</div>";
        }
        m += '<button class="linkbtn" data-act="lawsum">סיכום לפי נושאים</button>';
        m += '<button class="linkbtn" data-act="lawreset">איפוס בוחן</button>';
      }
      app.innerHTML = h + m + "</main>";
      document.title = title;
    }
    function handleLaw(act, t) {
      if (act === "lawretry") { failed = 0; quiz = null; render(); return; }
      if (!quiz && act !== "lawretry") return;
      if (act === "lawpick") {
        if (lawAns(state.cur) != null && !retrying(state.cur)) return;
        if (tab === "nippv") {
          state.feedback = state.cur;
          if (state.retry) delete state.retry[state.cur];
        }
        state.a[state.cur] = +t.getAttribute("data-k");
        saveProgress();
        render();
        var fb = document.getElementById("fb");
        if (fb) {
          fb.style.scrollMarginTop = (document.querySelector(".top").offsetHeight + 12) + "px";
          try { fb.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e2) { fb.scrollIntoView(); }
        }
        return;
      }
      if (act === "lawgo") {
        state.cur = +t.getAttribute("data-i");
        state.summary = false;
        saveProgress();
        go({ s: tab });
        return;
      }
      if (act === "lawprev" || act === "lawnext") {
        var list = lawList(), pos = list.indexOf(state.cur), ni = act === "lawnext" ? list[pos + 1] : list[pos - 1];
        if (ni == null) return;
        state.cur = ni;
        saveProgress();
        render();
        window.scrollTo(0, 0);
        return;
      }
      if (act === "lawsum") { state.summary = true; saveProgress(); render(); window.scrollTo(0, 0); return; }
      if (act === "lawback") { state.summary = false; saveProgress(); render(); return; }
      if (act === "lawall") { state.topic = -1; state.mode = 0; state.summary = false; saveProgress(); render(); return; }
      if (act === "lawmodewrong") {
        state.topic = -1;
        state.mode = 1;
        state.summary = false;
        if (tab === "nippv") {
          // Keep the recorded score until each missed question is answered again.
          state.retry = {};
          quiz.questions.forEach(function (_, i) { if (lawWrong(i)) state.retry[i] = true; });
        }
        lawJumpFilter();
        saveProgress();
        render();
        return;
      }
      if (act === "lawreset") {
        if (!confirm(tab === "law" ? "לאפס את כל התשובות במשפט רפואי?" : "לאפס את כל התשובות ב־NIPPV?")) return;
        state = { a: {}, cur: 0, topic: -1, mode: 0, summary: false };
        saveProgress();
        render();
        return;
      }
    }
    document.addEventListener("change", function (e) {
      var t = e.target; if (!t || !t.getAttribute || route.s !== tab || !quiz) return;
      var act = t.getAttribute("data-act");
      if (tab === "nippv" && (act === "lawtopic" || act === "lawmode")) delete state.feedback;
      if (act === "lawtopic") { state.topic = +t.value; lawJumpFilter(); saveProgress(); render(); }
      else if (act === "lawmode") { state.mode = +t.value; lawJumpFilter(); saveProgress(); render(); }
    });
    return { render: renderLaw, handle: handleLaw };
  }

  /* ---------- boot ---------- */
  function boot() {
    if (EMBED && INDEX.length === 1) route = { s: "day", day: INDEX[0].id };
    try { history.replaceState({ r: route }, ""); } catch (e) {}
    render();
  }
  var openQuizzes = !EMBED && location.hash === "#quizzes";
  var url = new URL(location.href);
  var openNippv = !EMBED && (url.hash === "#nippv" || url.searchParams.get("tab") === "nippv");
  var savedTab;
  try { savedTab = localStorage.getItem(TABKEY); } catch (e) {}
  if (openQuizzes) {
    route = { s: "quizzes", day: "", id: "", part: "", n: 0 };
    saveSketchyRoute();
  } else if (openNippv || (!EMBED && practice[savedTab])) {
    route = { s: openNippv ? "nippv" : savedTab, day: "", id: "", part: "", n: 0 };
  } else if (!EMBED && qstore.resume && (qstore.resume.s === "quiz" || qstore.resume.s === "quizzes")) {
    route = { s: qstore.resume.s, day: "", id: qstore.resume.id || "", part: qstore.resume.part || "", n: qstore.resume.n || 0 };
  }
  if (EMBED) { loadIndex(); loadQuizIndex(); boot(); }
  else {
    try {
      if (openQuizzes || url.hash === "#nippv") url.hash = "";
      if (openNippv && url.searchParams.get("tab") === "nippv") url.searchParams.delete("tab");
      history.replaceState({ r: route }, "", url);
    } catch (e) {}
    render();
    loadIndex(function () { render(); });
    loadQuizIndex(function () { if (route.s === "quizzes" || route.s === "quiz") render(); });
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden || EMBED) return;
    if (route.s === "list") loadIndex(function () { if (route.s === "list") render(); });
    if (route.s === "quizzes") loadQuizIndex(function () { if (route.s === "quizzes") render(); });
  });
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol) && window.__PWA) {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController || window.__ppReloading) return;
      window.__ppReloading = 1;
      window.location.reload();
    });
    navigator.serviceWorker.register("sw.js").then(function (reg) {
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden && reg.update) reg.update().catch(function () {});
      });
    }).catch(function () {});
  }
  window.__pp = { go: go, state: function () { return store; }, route: function () { return route; }, openViewer: openViewer, sketchy: function () { return qstore; } };
})();
